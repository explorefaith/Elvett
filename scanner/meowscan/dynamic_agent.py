"""Isolated dynamic-analysis HTTP agent.

Runs on the dedicated Android analysis host only. It accepts a signed APK
upload from the verification worker, executes the disposable emulator driver
and returns neutral observations. It never forwards host environment secrets
to the emulator and enforces a single concurrent analysis.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any

from .dynamic import DynamicConfig, run_dynamic_analysis

MAX_BODY_BYTES = 100 * 1024 * 1024
PACKAGE_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$")
ANALYSIS_LOCK = threading.Lock()


def _verify_signature(secret: str, timestamp: str, package: str, body: bytes, signature: str) -> bool:
    if not secret or not timestamp or not signature:
        return False
    try:
        ts = int(timestamp)
    except ValueError:
        return False
    if abs(int(time.time()) - ts) > 600:
        return False
    body_hash = hashlib.sha256(body).hexdigest()
    expected = hmac.new(
        secret.encode("utf-8"),
        f"{timestamp}.{package}.{body_hash}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature.strip().lower())


class DynamicAgentHandler(BaseHTTPRequestHandler):
    server_version = "MeowPackDynamicAgent/1.0"

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        # Keep logs free of request details/secrets.
        print(f"[dynamic-agent] {self.address_string()} {format % args}", flush=True)

    def _send(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/health":
            self._send(200, {"ok": True, "busy": ANALYSIS_LOCK.locked()})
            return
        self._send(404, {"error": "Not found"})

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/analyze":
            self._send(404, {"error": "Not found"})
            return
        secret = os.environ.get("VERIFICATION_INTERNAL_SECRET", "")
        timestamp = self.headers.get("X-MeowPack-Timestamp", "")
        package = self.headers.get("X-MeowPack-Package", "")
        signature = self.headers.get("X-MeowPack-Signature", "")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY_BYTES:
            self._send(413, {"error": "Invalid payload size."})
            return
        body = self.rfile.read(length)
        if not PACKAGE_RE.match(package):
            self._send(400, {"error": "Invalid package name."})
            return
        if not _verify_signature(secret, timestamp, package, body, signature):
            self._send(401, {"error": "Invalid signature."})
            return
        if not ANALYSIS_LOCK.acquire(blocking=False):
            self._send(429, {"error": "Dynamic analyzer is busy."})
            return
        temp_dir = None
        try:
            temp_dir = tempfile.mkdtemp(prefix="meowpack-agent-")
            apk_path = os.path.join(temp_dir, "submission.apk")
            with open(apk_path, "wb") as handle:
                handle.write(body)
            config = DynamicConfig.from_env()
            # The agent is the isolated host; only the worker enables dynamic mode,
            # but the agent should always run the local driver when invoked.
            config.enabled = True
            config.mode = "local"
            result = run_dynamic_analysis(apk_path, body, package, config)
            self._send(200, result)
        except Exception as error:  # noqa: BLE001
            self._send(200, {"status": "inconclusive", "reason": f"Agent error: {error}", "observations": {}})
        finally:
            ANALYSIS_LOCK.release()
            if temp_dir:
                import shutil

                shutil.rmtree(temp_dir, ignore_errors=True)


def main() -> None:
    host = os.environ.get("DYNAMIC_AGENT_HOST", "127.0.0.1")
    port = int(os.environ.get("DYNAMIC_AGENT_PORT", "8787"))
    if not os.environ.get("VERIFICATION_INTERNAL_SECRET"):
        raise SystemExit("VERIFICATION_INTERNAL_SECRET is required for the dynamic analysis agent.")
    server = HTTPServer((host, port), DynamicAgentHandler)
    print(f"[dynamic-agent] listening on {host}:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
