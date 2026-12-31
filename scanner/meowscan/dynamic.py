"""Dynamic APK analysis on a disposable, isolated Android emulator.

Dynamic analysis only runs when explicitly enabled on an isolated Linux VPS or
dedicated analysis host (never on the website backend). The driver launches a
fresh no-window emulator with wipe-data, installs the APK, exercises it for a
bounded window, collects logcat / permission / network observations, and tears
everything down in a finally block. Any unavailable or failed step results in
an INCONCLUSIVE status rather than PASSED.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import shutil
import struct
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any

PACKAGE_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$")
SANITIZE_RE = re.compile(r"(?i)\b(token|password|secret|api[_-]?key|authorization|cookie)\b\s*[:=]\s*\S+")
PERMISSION_LINE_RE = re.compile(r"android\.permission\.[A-Z0-9_]+")


def _env_bool(name: str, default: bool = False) -> bool:
    value = os.environ.get(name)
    if value is None:
        return default
    return value.strip().lower() in ("1", "true", "yes", "on")


def _env_int(name: str, default: int) -> int:
    try:
        value = int(os.environ.get(name, str(default)))
        return value if value > 0 else default
    except ValueError:
        return default


@dataclass
class DynamicConfig:
    enabled: bool
    mode: str
    runner_url: str
    shared_secret: str
    avd_name: str
    emulator_path: str
    adb_path: str
    port: int
    boot_timeout_s: int
    install_timeout_s: int
    run_seconds: int
    command_timeout_s: int
    proxy: str
    proxy_log_path: str

    @classmethod
    def from_env(cls) -> "DynamicConfig":
        return cls(
            enabled=_env_bool("DYNAMIC_ANALYSIS_ENABLED", False),
            mode=(os.environ.get("DYNAMIC_MODE") or "local").strip().lower(),
            runner_url=(os.environ.get("DYNAMIC_ANALYZER_URL") or "").rstrip("/"),
            shared_secret=os.environ.get("VERIFICATION_INTERNAL_SECRET", ""),
            avd_name=(os.environ.get("DYNAMIC_AVD_NAME") or "").strip(),
            emulator_path=os.environ.get("ANDROID_EMULATOR_PATH", "emulator"),
            adb_path=os.environ.get("ADB_PATH", "adb"),
            port=_env_int("DYNAMIC_EMULATOR_PORT", 5554),
            boot_timeout_s=_env_int("DYNAMIC_BOOT_TIMEOUT_SECONDS", 180),
            install_timeout_s=_env_int("DYNAMIC_INSTALL_TIMEOUT_SECONDS", 120),
            run_seconds=min(_env_int("DYNAMIC_RUN_SECONDS", 20), 180),
            command_timeout_s=min(_env_int("DYNAMIC_COMMAND_TIMEOUT_SECONDS", 30), 120),
            proxy=(os.environ.get("DYNAMIC_PROXY") or "").strip(),
            proxy_log_path=(os.environ.get("DYNAMIC_PROXY_LOG_PATH") or "").strip(),
        )


def _sanitize_log_line(line: str, limit: int = 300) -> str:
    cleaned = SANITIZE_RE.sub(lambda match: f"{match.group(1)}=[REDACTED]", line)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:limit]


def _run(command: list[str], timeout: int) -> tuple[int, str, str]:
    try:
        completed = subprocess.run(command, capture_output=True, text=True, timeout=timeout, check=False)
        return completed.returncode, (completed.stdout or "")[:2_000_000], (completed.stderr or "")[:20_000]
    except subprocess.TimeoutExpired:
        return 124, "", "command timed out"
    except OSError as error:
        return 127, "", str(error)


def _isolated_environment() -> dict[str, str]:
    """Remove host secrets from the emulator/adb subprocess environment."""
    safe_keys = {
        "PATH", "HOME", "LANG", "LC_ALL", "ANDROID_HOME", "ANDROID_SDK_ROOT", "ANDROID_AVD_HOME",
        "JAVA_HOME", "DISPLAY", "TMPDIR", "USER", "LOGNAME",
    }
    env = {key: value for key, value in os.environ.items() if key in safe_keys}
    env["ANDROID_EMULATOR_USE_SYSTEM_LIBS"] = "1"
    return env


def _parse_proc_net(raw: str) -> list[dict[str, Any]]:
    connections: list[dict[str, Any]] = []
    seen: set[str] = set()
    for line in raw.splitlines()[1:]:
        parts = line.split()
        if len(parts) < 4:
            continue
        local_hex, remote_hex, state = parts[1], parts[2], parts[3]
        if ":" not in remote_hex:
            continue
        remote_addr_hex, remote_port_hex = remote_hex.rsplit(":", 1)
        try:
            remote_port = int(remote_port_hex, 16)
        except ValueError:
            continue
        if remote_port == 0:
            continue
        ip = "unknown"
        if len(remote_addr_hex) == 8:
            packed = bytes.fromhex(remote_addr_hex)
            ip = ".".join(str(byte) for byte in reversed(packed))
        elif len(remote_addr_hex) == 32:
            words = [remote_addr_hex[i : i + 8] for i in range(0, 32, 8)]
            raw_bytes = b"".join(bytes.fromhex(word)[::-1] for word in words)
            ip = ":".join(f"{raw_bytes[i]:02x}{raw_bytes[i+1]:02x}" for i in range(0, 16, 2))
            parts = ip.split(":")
            if len(parts) == 8 and parts[:5] == ["0000"] * 5 and parts[5] == "ffff":
                high = int(parts[6], 16)
                low = int(parts[7], 16)
                ip = f"{high >> 8}.{high & 255}.{low >> 8}.{low & 255}"
        key = f"{ip}:{remote_port}"
        if key in seen:
            continue
        seen.add(key)
        connections.append({"remote_host": ip, "remote_port": remote_port, "state": state})
        if len(connections) >= 100:
            break
    return connections


def _parse_proxy_log(path: str) -> dict[str, Any]:
    result: dict[str, Any] = {"hosts": [], "urls": [], "available": False}
    if not path or not os.path.isfile(path):
        return result
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as handle:
            raw = handle.read(1024 * 1024)
    except OSError:
        return result
    hosts: list[str] = []
    urls: list[str] = []
    host_re = re.compile(r"https?://([A-Za-z0-9._-]+)")
    for line in raw.splitlines():
        for match in host_re.finditer(line):
            host = match.group(1).lower()
            if host not in hosts:
                hosts.append(host)
            if len(urls) < 100:
                urls.append(_sanitize_log_line(match.group(0).rstrip(".,;"), 200))
        if len(hosts) >= 100:
            break
    result.update({"hosts": hosts, "urls": urls[:100], "available": True})
    return result


def parse_observations(logcat: str, dumpsys: str, proc_net: str, proxy_log_path: str = "") -> dict[str, Any]:
    relevant_lines: list[str] = []
    crash_lines: list[str] = []
    permission_lines: list[str] = []
    clipboard_lines: list[str] = []
    background_lines: list[str] = []
    for line in logcat.splitlines():
        lowered = line.lower()
        if "fatal exception" in lowered or "androidruntime" in lowered and "caused by" in lowered:
            if len(crash_lines) < 20:
                crash_lines.append(_sanitize_log_line(line))
        if "permission" in lowered and ("request" in lowered or "grant" in lowered or "denied" in lowered):
            if len(permission_lines) < 40:
                permission_lines.append(_sanitize_log_line(line))
        if "clipboard" in lowered:
            if len(clipboard_lines) < 20:
                clipboard_lines.append(_sanitize_log_line(line))
        if any(marker in lowered for marker in ("start proc", "service", "job scheduler", "jobscheduler", "alarmmanager")):
            if len(background_lines) < 40:
                background_lines.append(_sanitize_log_line(line))
        if any(marker in lowered for marker in ("http://", "https://", "socket", "connect", "network", "file", "permission")):
            if len(relevant_lines) < 150:
                relevant_lines.append(_sanitize_log_line(line))

    permissions_granted: list[str] = []
    in_granted_section = False
    for line in dumpsys.splitlines():
        stripped = line.strip()
        if stripped.startswith("runtime permissions:") or stripped.startswith("install permissions:"):
            in_granted_section = True
        if in_granted_section and "granted=true" in stripped:
            match = PERMISSION_LINE_RE.search(stripped)
            if match and match.group(0) not in permissions_granted:
                permissions_granted.append(match.group(0))
    connections = _parse_proc_net(proc_net)
    proxy = _parse_proxy_log(proxy_log_path)
    return {
        "outbound_connections": connections,
        "dns_hosts": proxy["hosts"],
        "proxy_urls": proxy["urls"],
        "proxy_log_available": proxy["available"],
        "permissions_granted": permissions_granted[:80],
        "permission_events": permission_lines,
        "clipboard_events": clipboard_lines,
        "background_activity": background_lines,
        "crashes": crash_lines,
        "interesting_log_lines": relevant_lines,
        "logcat_line_count": len(logcat.splitlines()),
    }


def _dynamic_findings(observations: dict[str, Any], status: str, reason: str = "") -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    if status != "completed":
        findings.append({
            "finding_ref": "SEC-DYN-INCONCLUSIVE",
            "severity": "info",
            "category": "dynamic_analysis",
            "title": "Dynamic analysis was inconclusive",
            "description": f"Runtime analysis did not complete: {reason or 'the isolated emulator was unavailable'}. Static findings remain valid; the lack of dynamic evidence must not be treated as proof of safety.",
            "evidence": {"status": status, "reason": reason},
            "confidence": "high",
            "component": "Dynamic sandbox",
            "remediation": "No developer action is required unless the release is held for manual review. Ensure the isolated analysis host is available for full runtime verification.",
            "detection_source": "dynamic_analysis",
        })
        return findings
    cleartext = [
        connection for connection in observations.get("outbound_connections", [])
        if connection.get("remote_port") == 80
    ]
    if cleartext:
        findings.append({
            "finding_ref": "SEC-DYN-CLEARTEXT-CONNECTION",
            "severity": "low",
            "category": "dynamic_analysis",
            "title": "Cleartext outbound connection observed at runtime",
            "description": "The app opened a connection to a remote host on port 80 during the observation window.",
            "evidence": {"connections": cleartext[:10]},
            "confidence": "low",
            "component": "Runtime network",
            "remediation": "Use HTTPS (port 443) for all network traffic and remove cleartext URLs.",
            "detection_source": "dynamic_analysis",
        })
    if observations.get("crashes"):
        findings.append({
            "finding_ref": "SEC-DYN-CRASH",
            "severity": "low",
            "category": "dynamic_analysis",
            "title": "Application crashed during dynamic analysis",
            "description": "Logcat recorded an unhandled exception during the observation window. Crashes may reduce available telemetry or indicate a broken release build.",
            "evidence": {"crashes": observations.get("crashes", [])[:5]},
            "confidence": "medium",
            "component": "Runtime process",
            "remediation": "Review crash logs and test the release build on a clean emulator/device before resubmitting.",
            "detection_source": "dynamic_analysis",
        })
    if observations.get("permission_events"):
        findings.append({
            "finding_ref": "SEC-DYN-PERMISSIONS",
            "severity": "info",
            "category": "dynamic_analysis",
            "title": "Runtime permission activity observed",
            "description": "Permission requests or grants were logged while the app was exercised. Permission events are informational context.",
            "evidence": {"events": observations.get("permission_events", [])[:10], "granted": observations.get("permissions_granted", [])[:20]},
            "confidence": "low",
            "component": "Runtime permissions",
            "remediation": "Request sensitive permissions only when the user triggers the relevant feature.",
            "detection_source": "dynamic_analysis",
        })
    if observations.get("background_activity"):
        findings.append({
            "finding_ref": "SEC-DYN-BACKGROUND",
            "severity": "info",
            "category": "dynamic_analysis",
            "title": "Background component activity observed",
            "description": "Services, jobs or alarms were mentioned in logcat during the run. This is informational; review whether background work is expected.",
            "evidence": {"events": observations.get("background_activity", [])[:10]},
            "confidence": "low",
            "component": "Runtime background",
            "remediation": "Avoid background work that is not user-visible or necessary, and prefer WorkManager with clear scheduling.",
            "detection_source": "dynamic_analysis",
        })
    return findings


def _external_dynamic_analysis(apk_bytes: bytes, package_name: str, config: DynamicConfig) -> dict[str, Any]:
    if not config.runner_url:
        return {"status": "inconclusive", "reason": "Dynamic analyzer URL is not configured.", "observations": {}}
    if not config.shared_secret:
        return {"status": "inconclusive", "reason": "VERIFICATION_INTERNAL_SECRET is missing for runner authentication.", "observations": {}}
    timestamp = str(int(time.time()))
    body_hash = hashlib.sha256(apk_bytes).hexdigest()
    signature = hmac.new(
        config.shared_secret.encode("utf-8"),
        f"{timestamp}.{package_name}.{body_hash}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    request = urllib.request.Request(
        f"{config.runner_url}/analyze",
        data=apk_bytes,
        method="POST",
        headers={
            "Content-Type": "application/vnd.android.package-archive",
            "X-MeowPack-Timestamp": timestamp,
            "X-MeowPack-Package": package_name,
            "X-MeowPack-Signature": signature,
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=min(600, config.boot_timeout_s + config.install_timeout_s + config.run_seconds + 120)) as response:
            raw = response.read(4_000_000)
        payload = json.loads(raw.decode("utf-8"))
        if not isinstance(payload, dict):
            return {"status": "inconclusive", "reason": "Runner returned an invalid response.", "observations": {}}
        status = payload.get("status")
        if status not in ("completed", "inconclusive"):
            status = "inconclusive"
        return {
            "status": status,
            "reason": str(payload.get("reason") or ""),
            "observations": payload.get("observations") if isinstance(payload.get("observations"), dict) else {},
            "duration_ms": payload.get("duration_ms"),
        }
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as error:
        return {"status": "inconclusive", "reason": f"Dynamic analyzer request failed: {error}", "observations": {}}


def _local_dynamic_analysis(apk_path: str, package_name: str, config: DynamicConfig) -> dict[str, Any]:
    if not config.enabled:
        return {"status": "inconclusive", "reason": "Dynamic analysis is disabled in this environment.", "observations": {}}
    if not config.avd_name:
        return {"status": "inconclusive", "reason": "DYNAMIC_AVD_NAME is not configured.", "observations": {}}
    emulator_bin = shutil.which(config.emulator_path) or (config.emulator_path if os.path.isfile(config.emulator_path) else None)
    adb_bin = shutil.which(config.adb_path) or (config.adb_path if os.path.isfile(config.adb_path) else None)
    if not emulator_bin or not adb_bin:
        return {"status": "inconclusive", "reason": "Android emulator/adb binaries are not installed on the analysis host.", "observations": {}}
    if not PACKAGE_RE.match(package_name or ""):
        return {"status": "inconclusive", "reason": "A valid package name is required to launch the app.", "observations": {}}
    if not os.path.isfile(apk_path):
        return {"status": "inconclusive", "reason": "APK file is missing.", "observations": {}}

    serial = f"emulator-{config.port}"
    env = _isolated_environment()
    emulator_process = None
    started = time.monotonic()
    observations: dict[str, Any] = {}
    notes: list[str] = []
    tmpdir = tempfile.mkdtemp(prefix="meowpack-dynamic-")

    def adb(arguments: list[str], timeout: int | None = None) -> tuple[int, str, str]:
        return _run([adb_bin, "-s", serial, *arguments], timeout or config.command_timeout_s)

    try:
        emulator_command = [
            emulator_bin, "-avd", config.avd_name,
            "-no-window", "-no-audio", "-no-boot-anim", "-no-snapshot", "-wipe-data", "-read-only",
            "-gpu", "swiftshader_indirect", "-no-metrics", "-port", str(config.port),
        ]
        if config.proxy:
            emulator_command.extend(["-http-proxy", config.proxy])
        emulator_process = subprocess.Popen(
            emulator_command,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            stdin=subprocess.DEVNULL,
            env=env,
            cwd=tmpdir,
            start_new_session=True,
        )

        booted = False
        boot_deadline = time.monotonic() + config.boot_timeout_s
        while time.monotonic() < boot_deadline:
            if emulator_process.poll() is not None:
                notes.append(f"emulator exited early with code {emulator_process.returncode}")
                break
            code, out, _ = adb(["shell", "getprop", "sys.boot_completed"], timeout=10)
            if code == 0 and out.strip() == "1":
                booted = True
                break
            time.sleep(3)
        if not booted:
            return {"status": "inconclusive", "reason": "The isolated emulator did not finish booting.", "observations": {}}

        if os.environ.get("DYNAMIC_PROXY_HOST") and os.environ.get("DYNAMIC_PROXY_PORT"):
            proxy = f"{os.environ['DYNAMIC_PROXY_HOST']}:{os.environ['DYNAMIC_PROXY_PORT']}"
            adb(["shell", "settings", "put", "global", "http_proxy", proxy], timeout=15)

        install_code, install_out, install_err = adb(["install", "-r", "-t", apk_path], timeout=config.install_timeout_s)
        if install_code != 0 or "Failure" in install_out or "failed" in install_out.lower():
            return {
                "status": "inconclusive",
                "reason": f"APK installation failed in the sandbox: {(install_out or install_err)[:200]}",
                "observations": {},
            }

        adb(["logcat", "-c"], timeout=15)
        launch_code, launch_out, launch_err = adb(
            ["shell", "monkey", "-p", package_name, "-c", "android.intent.category.LAUNCHER", "1"],
            timeout=30,
        )
        if launch_code != 0:
            launch_code, launch_out, launch_err = adb(
                ["shell", "monkey", "-p", package_name, "1"],
                timeout=30,
            )
        if launch_code != 0:
            notes.append(f"launch command returned {launch_code}")

        process_seen = False
        deadline = time.monotonic() + config.run_seconds
        while time.monotonic() < deadline:
            code, out, _ = adb(["shell", "pidof", package_name], timeout=10)
            if code == 0 and out.strip():
                process_seen = True
            time.sleep(2)

        log_code, logcat, _ = adb(["logcat", "-d", "-v", "brief"], timeout=30)
        dump_code, dumpsys, _ = adb(["shell", "dumpsys", "package", package_name], timeout=30)
        tcp_code, proc_net_tcp, _ = adb(["shell", "cat", "/proc/net/tcp"], timeout=15)
        tcp6_code, proc_net_tcp6, _ = adb(["shell", "cat", "/proc/net/tcp6"], timeout=15)
        observations = parse_observations(
            logcat if log_code == 0 else "",
            dumpsys if dump_code == 0 else "",
            (proc_net_tcp if tcp_code == 0 else "") + "\n" + (proc_net_tcp6 if tcp6_code == 0 else ""),
            config.proxy_log_path,
        )
        observations["package_seen"] = process_seen
        observations["launch_output"] = _sanitize_log_line(launch_out or launch_err, 200)
        observations["notes"] = notes
        elapsed = int((time.monotonic() - started) * 1000)
        return {"status": "completed", "reason": "", "observations": observations, "duration_ms": elapsed}
    except Exception as error:  # noqa: BLE001 - dynamic failures must stay inconclusive
        return {"status": "inconclusive", "reason": f"Dynamic analysis error: {error}", "observations": observations}
    finally:
        try:
            adb(["shell", "settings", "put", "global", "http_proxy", ":0"], timeout=10)
        except Exception:
            pass
        try:
            adb(["emu", "kill"], timeout=15)
        except Exception:
            pass
        if emulator_process is not None:
            try:
                emulator_process.terminate()
                emulator_process.wait(timeout=10)
            except Exception:
                try:
                    emulator_process.kill()
                except Exception:
                    pass
        shutil.rmtree(tmpdir, ignore_errors=True)


def run_dynamic_analysis(
    apk_path: str,
    apk_bytes: bytes,
    package_name: str,
    config: DynamicConfig | None = None,
) -> dict[str, Any]:
    cfg = config or DynamicConfig.from_env()
    if not cfg.enabled:
        result = {"status": "inconclusive", "reason": "Dynamic analysis is disabled in this environment.", "observations": {}}
    elif cfg.mode == "external" or cfg.runner_url:
        result = _external_dynamic_analysis(apk_bytes, package_name, cfg)
    else:
        result = _local_dynamic_analysis(apk_path, package_name, cfg)
    status = result.get("status")
    if status not in ("completed", "inconclusive"):
        status = "inconclusive"
    observations = result.get("observations") if isinstance(result.get("observations"), dict) else {}
    reason = str(result.get("reason") or "")
    findings = _dynamic_findings(observations, status, reason)
    return {
        "status": status,
        "reason": reason,
        "observations": observations,
        "duration_ms": result.get("duration_ms"),
        "findings": findings,
        "note": "Absence of observed suspicious runtime activity is not proof that an application is safe.",
    }
