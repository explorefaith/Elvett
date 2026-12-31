"""Durable verification worker: claim job -> scan APK -> explain -> finalize.

Runs on an isolated Linux VPS/container (never inside Vercel Functions). The
website backend owns submission and publication; this process talks to
PostgreSQL/Supabase through the service role and calls the signed internal
finalize endpoint after writing deterministic results.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import shutil
import signal
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

from .ai import generate_ai_analysis
from .apk.archive import ArchiveError
from .db import DBError, SupabaseDB
from .dynamic import DynamicConfig, run_dynamic_analysis
from .engine import run_static_scan
from .github_download import GithubDownloadError, download_github_asset
from .guides import build_remediation_guides
from .risk import compute_risk_score, decide_submission, normalize_policy

SCANNER_VERSION = "1.0.0"
SEVERITY_RANK = {"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}

logging.basicConfig(level=logging.INFO, format="%(message)s", stream=sys.stderr)


def log_event(level: str, event: str, **fields: Any) -> None:
    payload = {
        "ts": datetime.now(timezone.utc).isoformat(),
        "level": level,
        "event": event,
    }
    for key, value in fields.items():
        if value is not None:
            payload[key] = value
    getattr(logging, level.lower(), logging.info)(json.dumps(payload, default=str))


class PermanentJobError(Exception):
    pass


class TransientJobError(Exception):
    pass


class ScanTimeoutError(Exception):
    pass


@dataclass
class WorkerConfig:
    supabase_url: str
    service_key: str
    worker_id: str
    poll_ms: int
    drain: bool
    stale_minutes: int
    scan_timeout_s: int
    site_url: str
    internal_secret: str
    dynamic: DynamicConfig
    artifact_max_mb: int = 120

    @classmethod
    def from_env(cls) -> "WorkerConfig":
        def env_int(name: str, default: int) -> int:
            try:
                return int(os.environ.get(name, str(default)))
            except ValueError:
                return default

        return cls(
            supabase_url=os.environ.get("SUPABASE_URL", "").rstrip("/"),
            service_key=os.environ.get("SUPABASE_SERVICE_ROLE_KEY", ""),
            worker_id=os.environ.get("WORKER_ID", "meowpack-security-scanner"),
            poll_ms=max(250, env_int("WORKER_POLL_MS", 2000)),
            drain=os.environ.get("WORKER_DRAIN", "").strip().lower() in ("1", "true", "yes"),
            stale_minutes=max(5, env_int("WORKER_STALE_MINUTES", 45)),
            scan_timeout_s=max(30, env_int("SCAN_TIMEOUT_SECONDS", 300)),
            site_url=(os.environ.get("SITE_URL") or "https://meowpack.vercel.app").rstrip("/"),
            internal_secret=os.environ.get("VERIFICATION_INTERNAL_SECRET", ""),
            dynamic=DynamicConfig.from_env(),
            artifact_max_mb=max(20, env_int("MAX_APK_MB", 120)),
        )


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _run_with_timeout(func: Callable[[], Any], seconds: int, label: str) -> Any:
    if not hasattr(signal, "SIGALRM"):
        return func()

    def _handler(_signum: int, _frame: Any) -> None:
        raise ScanTimeoutError(f"{label} timed out after {seconds}s")

    old_handler = signal.signal(signal.SIGALRM, _handler)
    signal.alarm(max(1, int(seconds)))
    try:
        return func()
    finally:
        signal.alarm(0)
        signal.signal(signal.SIGALRM, old_handler)


def _dedupe_findings(findings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    merged: dict[str, dict[str, Any]] = {}
    for finding in findings:
        ref = str(finding.get("finding_ref"))
        current = merged.get(ref)
        if current is None or SEVERITY_RANK.get(str(finding.get("severity")), 9) < SEVERITY_RANK.get(str(current.get("severity")), 9):
            merged[ref] = finding
    return sorted(merged.values(), key=lambda item: (SEVERITY_RANK.get(str(item.get("severity")), 9), str(item.get("finding_ref"))))


def _finding_counts(findings: list[dict[str, Any]]) -> dict[str, int]:
    return {
        severity: sum(1 for finding in findings if finding.get("severity") == severity)
        for severity in ("critical", "high", "medium", "low", "info")
    }


def _load_policy(db: SupabaseDB) -> dict[str, Any]:
    row = db.maybe_single("security_policy_config", {"active": "eq.true", "order": "version.desc"})
    policy = normalize_policy(row.get("policy") if row else None)
    if row and isinstance(row.get("version"), int):
        policy["version"] = row["version"]
    return policy


def _ensure_scan_row(db: SupabaseDB, submission: dict[str, Any]) -> dict[str, Any]:
    existing = db.maybe_single("security_scans", {"submission_id": f"eq.{submission['id']}"})
    if existing:
        return existing
    scan_ref = "scan_" + str(submission["id"]).replace("-", "")[:20]
    rows = db.insert("security_scans", {
        "submission_id": submission["id"],
        "application_id": submission.get("application_id"),
        "scan_ref": scan_ref,
        "apk_sha256": str(submission.get("apk_sha256") or "0" * 64).lower(),
        "scanner_version": SCANNER_VERSION,
        "status": "running",
        "started_at": _now_iso(),
    })
    return rows[0]


def _report_ref(submission: dict[str, Any]) -> str:
    return "rep_" + str(submission["id"]).replace("-", "")[:20]


def _summary_text(decision: str, risk_score: int, findings: list[dict[str, Any]], reasons: list[str], dynamic_status: str) -> str:
    counts = _finding_counts(findings)
    parts = ", ".join(f"{count} {severity}" for severity, count in counts.items() if count)
    base = (
        "Automated verification found no blocking security issues."
        if decision == "approved"
        else "Automated verification found blocking issues that must be fixed before publication."
        if decision == "rejected"
        else "Automated verification could not approve this release automatically."
    )
    dynamic_note = "" if dynamic_status == "completed" else f" Dynamic analysis: {dynamic_status}."
    return f"{base} Risk score: {risk_score}/100.{(' Findings: ' + parts + '.') if parts else ''}{dynamic_note}{(' ' + ' '.join(reasons)) if reasons else ''}".strip()


def _persist_scan(
    db: SupabaseDB,
    submission: dict[str, Any],
    scan: dict[str, Any],
    static_result: dict[str, Any],
    dynamic_result: dict[str, Any],
    findings: list[dict[str, Any]],
    decision_result: dict[str, Any],
    overall_status: str,
    guides: list[dict[str, Any]],
    ai_result: dict[str, Any],
    summary_text: str,
) -> dict[str, Any]:
    scan_id = str(scan["id"])
    submission_id = str(submission["id"])
    now = _now_iso()

    db.delete("security_findings", {"scan_id": f"eq.{scan_id}"})
    finding_rows = []
    for finding in findings:
        finding_rows.append({
            "scan_id": scan_id,
            "submission_id": submission_id,
            "finding_ref": finding["finding_ref"],
            "severity": finding["severity"],
            "category": finding["category"],
            "title": finding["title"],
            "description": finding["description"],
            "evidence": finding.get("evidence") or {},
            "confidence": finding.get("confidence", "medium"),
            "component": finding.get("component"),
            "remediation": finding.get("remediation", ""),
            "detection_source": finding.get("detection_source", "static_analysis"),
        })
    inserted_findings = db.insert("security_findings", finding_rows) if finding_rows else []
    finding_id_by_ref = {str(row.get("finding_ref")): row.get("id") for row in inserted_findings}

    deterministic_report = {
        "generated_by": "meowscan",
        "scanner_version": SCANNER_VERSION,
        "generated_at": now,
        "status": overall_status,
        "decision": decision_result["decision"],
        "risk_score": decision_result["risk_score"],
        "reasons": decision_result["reasons"],
        "finding_counts": _finding_counts(findings),
        "static_status": static_result.get("static_status"),
        "dynamic_status": dynamic_result.get("status"),
        "dynamic_note": dynamic_result.get("note"),
        "apk_info": static_result.get("apk_info"),
        "manifest_summary": (static_result.get("manifest_analysis") or {}).get("summary"),
        "summary": static_result.get("summary"),
    }

    report = db.maybe_single("security_reports", {"submission_id": f"eq.{submission_id}"})
    if not report:
        rows = db.insert("security_reports", {
            "submission_id": submission_id,
            "scan_id": scan_id,
            "report_ref": _report_ref(submission),
            "status": "draft",
            "decision": decision_result["decision"],
            "risk_score": decision_result["risk_score"],
            "summary": summary_text,
            "deterministic_report": deterministic_report,
            "ai_report": ai_result.get("ai_report"),
            "ai_report_status": ai_result.get("ai_report_status"),
            "generated_at": now,
        })
        report = rows[0]
    else:
        db.update("security_reports", {"id": f"eq.{report['id']}"}, {
            "scan_id": scan_id,
            "status": "draft",
            "decision": decision_result["decision"],
            "risk_score": decision_result["risk_score"],
            "summary": summary_text,
            "deterministic_report": deterministic_report,
            "ai_report": ai_result.get("ai_report"),
            "ai_report_status": ai_result.get("ai_report_status"),
        })
    report_id = str(report["id"])

    db.delete("remediation_guides", {"submission_id": f"eq.{submission_id}"})
    if guides:
        guide_rows = []
        for guide in guides:
            guide_rows.append({
                "report_id": report_id,
                "submission_id": submission_id,
                "finding_id": finding_id_by_ref.get(str(guide.get("finding_ref"))),
                "finding_ref": guide["finding_ref"],
                "title": guide["title"],
                "severity": guide["severity"],
                "what_detected": guide["what_detected"],
                "why_it_matters": guide["why_it_matters"],
                "affected_component": guide.get("affected_component"),
                "evidence": guide.get("evidence") or {},
                "why_problematic": guide["why_problematic"],
                "steps": guide.get("steps") or [],
                "code_examples": guide.get("code_examples") or [],
                "best_practices": guide.get("best_practices") or [],
                "rebuild_steps": guide.get("rebuild_steps") or [],
                "republish_steps": guide.get("republish_steps") or [],
                "resubmit_steps": guide.get("resubmit_steps") or [],
                "language": guide.get("language", "generic"),
                "source": "deterministic",
            })
        db.insert("remediation_guides", guide_rows)

    db.update("security_scans", {"id": f"eq.{scan_id}"}, {
        "status": overall_status,
        "static_status": static_result.get("static_status"),
        "dynamic_status": dynamic_result.get("status"),
        "risk_score": decision_result["risk_score"],
        "decision": decision_result["decision"],
        "policy_version": static_result.get("policy_version"),
        "apk_info": static_result.get("apk_info") or {},
        "manifest_analysis": static_result.get("manifest_analysis") or {},
        "permission_analysis": static_result.get("permission_analysis") or [],
        "api_analysis": static_result.get("api_analysis") or {},
        "trackers": {
            "detected": static_result.get("trackers") or [],
            "unrecognized_packages": static_result.get("unrecognized_sdk_packages") or [],
        },
        "secrets": static_result.get("secrets") or [],
        "endpoints": static_result.get("endpoints") or [],
        "dynamic_analysis": {
            "status": dynamic_result.get("status"),
            "reason": dynamic_result.get("reason"),
            "observations": dynamic_result.get("observations") or {},
            "duration_ms": dynamic_result.get("duration_ms"),
            "note": dynamic_result.get("note"),
        },
        "summary": {
            **(static_result.get("summary") or {}),
            "dynamic_status": dynamic_result.get("status"),
            "decision_reasons": decision_result["reasons"],
            "risk_score": decision_result["risk_score"],
            "decision": decision_result["decision"],
        },
        "error_message": None,
        "completed_at": now,
    })
    db.update("verification_submissions", {"id": f"eq.{submission_id}"}, {
        "status": "scan_complete",
        "risk_score": decision_result["risk_score"],
        "decision": decision_result["decision"],
        "policy_version": static_result.get("policy_version"),
    })
    return {"report_id": report_id, "scan_id": scan_id, "finding_id_by_ref": finding_id_by_ref}


def _call_finalize(config: WorkerConfig, submission_id: str, attempts: int = 3) -> dict[str, Any]:
    if not config.internal_secret or len(config.internal_secret) < 32:
        raise TransientJobError("VERIFICATION_INTERNAL_SECRET is missing or too short.")
    body = json.dumps({"action": "finalize", "submissionId": submission_id}, separators=(",", ":"))
    last_error = "Finalize callback failed."
    for attempt in range(attempts):
        timestamp = str(int(time.time()))
        signature = hmac.new(
            config.internal_secret.encode("utf-8"),
            f"{timestamp}.{body}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        request = urllib.request.Request(
            f"{config.site_url}/api/verification",
            data=body.encode("utf-8"),
            method="POST",
            headers={
                "Content-Type": "application/json",
                "X-MeowPack-Timestamp": timestamp,
                "X-MeowPack-Signature": f"sha256={signature}",
                "User-Agent": "MeowPack-Security-Scanner/1.0",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                payload = json.loads(response.read().decode("utf-8"))
            if isinstance(payload, dict) and payload.get("ok"):
                return payload
            last_error = str(payload.get("error") or "Finalize endpoint rejected the request.")[:400] if isinstance(payload, dict) else "Invalid finalize response."
        except urllib.error.HTTPError as error:
            detail = error.read(1000).decode("utf-8", errors="replace") if error.fp else ""
            last_error = f"Finalize HTTP {error.code}: {detail[:300]}"
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as error:
            last_error = f"Finalize request failed: {error}"
        if attempt < attempts - 1:
            time.sleep(2 + attempt * 3)
    raise TransientJobError(last_error)


def _fail_scan_and_finalize(
    db: SupabaseDB,
    config: WorkerConfig,
    job: dict[str, Any],
    submission: dict[str, Any],
    scan: dict[str, Any],
    error_message: str,
) -> None:
    now = _now_iso()
    db.update("security_scans", {"id": f"eq.{scan['id']}"}, {
        "status": "failed",
        "static_status": "failed",
        "error_message": error_message[:1000],
        "completed_at": now,
    })
    db.update("verification_submissions", {"id": f"eq.{submission['id']}"}, {
        "status": "failed",
        "decision_reason": error_message[:1000],
        "completed_at": now,
    })
    try:
        payload = _call_finalize(config, str(submission["id"]), attempts=2)
        db.update("verification_jobs", {"id": f"eq.{job['id']}"}, {
            "status": "completed",
            "result": payload.get("result") if isinstance(payload, dict) else {},
            "last_error": error_message[:1000],
            "lease_expires_at": None,
            "completed_at": now,
        })
    except Exception as finalize_error:  # noqa: BLE001
        db.update("verification_jobs", {"id": f"eq.{job['id']}"}, {
            "status": "dead_letter",
            "last_error": f"{error_message[:500]} | {finalize_error}"[:1000],
            "lease_expires_at": None,
            "completed_at": now,
        })


def _record_job_failure(
    db: SupabaseDB,
    config: WorkerConfig,
    job: dict[str, Any],
    submission: dict[str, Any],
    scan: dict[str, Any] | None,
    message: str,
) -> None:
    """Retry transient failures with backoff; dead-letter permanently exhausted jobs."""
    attempts = int(job.get("attempts") or 1)
    max_attempts = int(job.get("max_attempts") or 3)
    if attempts < max_attempts:
        delay_seconds = min(1800, 60 * (2 ** (attempts - 1)))
        available_at = (datetime.now(timezone.utc) + timedelta(seconds=delay_seconds)).isoformat()
        try:
            db.update("verification_jobs", {"id": f"eq.{job['id']}"}, {
                "status": "queued",
                "available_at": available_at,
                "lease_expires_at": None,
                "last_error": message[:1000],
            })
        except Exception:
            pass
        return
    try:
        db.update("verification_jobs", {"id": f"eq.{job['id']}"}, {
            "status": "dead_letter",
            "last_error": message[:1000],
            "lease_expires_at": None,
            "completed_at": _now_iso(),
        })
    except Exception:
        pass
    if scan is not None:
        _fail_scan_and_finalize(db, config, job, submission, scan, message)
    else:
        try:
            db.update("verification_submissions", {"id": f"eq.{submission['id']}"}, {
                "status": "failed",
                "decision_reason": message[:1000],
                "completed_at": _now_iso(),
            })
        except Exception:
            pass


def process_job(db: SupabaseDB, job: dict[str, Any], config: WorkerConfig) -> None:
    submission_id = str(job.get("submission_id") or "")
    correlation_id = job.get("correlation_id")
    submission = db.maybe_single("verification_submissions", {"id": f"eq.{submission_id}"})
    if not submission:
        try:
            db.update("verification_jobs", {"id": f"eq.{job['id']}"}, {
                "status": "dead_letter",
                "last_error": "Submission row is missing.",
                "completed_at": _now_iso(),
            })
        except Exception:
            pass
        return
    if submission.get("status") == "cancelled":
        db.update("verification_jobs", {"id": f"eq.{job['id']}"}, {
            "status": "cancelled",
            "completed_at": _now_iso(),
            "lease_expires_at": None,
        })
        return
    if submission.get("status") in ("approved", "rejected", "manual_review"):
        db.update("verification_jobs", {"id": f"eq.{job['id']}"}, {
            "status": "completed",
            "result": {"decision": submission.get("decision"), "alreadyFinalized": True},
            "lease_expires_at": None,
            "completed_at": _now_iso(),
        })
        return

    scan: dict[str, Any] | None = None
    scan_id: str | None = None
    tmpdir: str | None = None
    try:
        policy = _load_policy(db)
        scan = _ensure_scan_row(db, submission)
        scan_id = str(scan["id"])
        log_event("info", "job_started", submission_id=submission_id, submission_ref=submission.get("submission_ref"), scan_id=scan_id, correlation_id=correlation_id)

        # Resume an already-completed scan (for example when a previous finalize callback failed).
        if submission.get("status") == "scan_complete" and scan.get("status") in ("completed", "partial", "inconclusive", "failed"):
            try:
                payload = _call_finalize(config, submission_id)
                db.update("verification_jobs", {"id": f"eq.{job['id']}"}, {
                    "status": "completed",
                    "result": payload.get("result") if isinstance(payload, dict) else {},
                    "lease_expires_at": None,
                    "completed_at": _now_iso(),
                })
                log_event("info", "job_finalized", submission_id=submission_id, scan_id=scan_id, correlation_id=correlation_id)
                return
            except Exception as error:  # noqa: BLE001
                raise TransientJobError(str(error)) from error

        tmpdir = tempfile.mkdtemp(prefix="meowpack-scan-")
        apk_path = os.path.join(tmpdir, "submission.apk")

        artifact = db.maybe_single("app_release_artifacts", {"submission_id": f"eq.{submission_id}"})
        if not artifact:
            raise PermanentJobError("The APK artifact record is missing.")
        expected_sha = str(submission.get("apk_sha256") or "").lower()
        if len(expected_sha) != 64 or str(artifact.get("sha256", "")).lower() != expected_sha:
            raise PermanentJobError("The artifact checksum does not match the submission.")
        max_bytes = min(config.artifact_max_mb, int(policy["max_apk_size_mb"])) * 1024 * 1024
        db.update("security_scans", {"id": f"eq.{scan_id}"}, {
            "status": "running",
            "started_at": _now_iso(),
            "completed_at": None,
            "error_message": None,
        })
        storage_bucket = str(artifact.get("storage_bucket") or "verification-artifacts")
        storage_path = str(artifact.get("storage_path") or "")
        if storage_bucket == "github" or not storage_path:
            source_url = str(artifact.get("source_url") or "")
            if not source_url:
                raise PermanentJobError("The submission is missing its GitHub asset URL.")
            try:
                apk_bytes = download_github_asset(source_url, max_bytes=max_bytes, timeout=max(30, config.scan_timeout_s))
            except GithubDownloadError as error:
                if error.transient:
                    raise TransientJobError(f"Could not download the APK from GitHub: {error}") from error
                raise PermanentJobError(str(error)) from error
        else:
            try:
                apk_bytes = db.download_storage(storage_bucket, storage_path, max_bytes=max_bytes)
            except DBError as error:
                raise TransientJobError(f"Could not download the APK artifact: {error}") from error
        if not apk_bytes:
            raise PermanentJobError("The stored APK artifact is empty.")
        if len(apk_bytes) > max_bytes:
            raise PermanentJobError("The APK is larger than the policy limit.")
        actual_sha = _sha256(apk_bytes)
        if not hmac.compare_digest(actual_sha, expected_sha):
            raise PermanentJobError("The stored APK hash does not match the submitted checksum.")
        if artifact.get("sha256") and not hmac.compare_digest(actual_sha, str(artifact["sha256"]).lower()):
            raise PermanentJobError("The stored APK hash does not match the artifact record.")

        with open(apk_path, "wb") as handle:
            handle.write(apk_bytes)
        try:
            os.chmod(apk_path, 0o600)
        except OSError:
            pass

        context = {
            "expected_package": submission.get("package_name"),
            "expected_version_code": submission.get("version_code"),
            "metadata": submission.get("metadata") or {},
        }
        try:
            static_result = _run_with_timeout(
                lambda: run_static_scan(apk_bytes, apk_path, context, policy),
                config.scan_timeout_s,
                "Static analysis",
            )
        except ArchiveError as error:
            raise PermanentJobError(str(error)) from error
        except ScanTimeoutError as error:
            raise TransientJobError(str(error)) from error
        static_result["apk_info"]["sha256"] = actual_sha
        static_result["policy_version"] = policy["version"]

        try:
            dynamic_result = _run_with_timeout(
                lambda: run_dynamic_analysis(apk_path, apk_bytes, str(static_result["apk_info"].get("package_name") or ""), config.dynamic),
                max(60, config.dynamic.boot_timeout_s + config.dynamic.install_timeout_s + config.dynamic.run_seconds + 60),
                "Dynamic analysis",
            )
        except Exception as error:  # noqa: BLE001
            dynamic_result = {
                "status": "inconclusive",
                "reason": f"Dynamic analysis could not run: {error}",
                "observations": {},
                "duration_ms": None,
                "findings": [],
                "note": "Absence of observed suspicious runtime activity is not proof that an application is safe.",
            }

        static_findings = list(static_result.get("findings") or [])
        dynamic_findings = list(dynamic_result.get("findings") or [])
        findings = _dedupe_findings(static_findings + dynamic_findings)
        counts = _finding_counts(findings)
        static_result.setdefault("summary", {})["finding_counts"] = counts

        static_status = str(static_result.get("static_status") or "failed")
        dynamic_status = str(dynamic_result.get("status") or "inconclusive")
        dynamic_required = bool((policy.get("decision") or {}).get("require_dynamic_analysis"))
        if static_status == "failed":
            overall_status = "failed"
        elif static_status == "partial":
            overall_status = "partial"
        elif dynamic_status == "completed" or not dynamic_required:
            overall_status = "completed"
        else:
            overall_status = "inconclusive"

        signature_present = bool((static_result.get("summary") or {}).get("signature_present"))
        decision_result = decide_submission(
            findings,
            {"status": overall_status, "static_status": static_status, "dynamic_status": dynamic_status},
            policy,
            signature_present=signature_present,
        )
        risk_score = compute_risk_score(findings, policy)
        decision_result["risk_score"] = risk_score

        summary_text = _summary_text(
            decision_result["decision"],
            risk_score,
            findings,
            decision_result["reasons"],
            dynamic_status,
        )
        scan_data_for_ai = {
            **static_result,
            "findings": findings,
            "risk_score": risk_score,
            "decision": decision_result["decision"],
            "static_status": static_status,
            "dynamic_analysis": {
                "status": dynamic_status,
                "reason": dynamic_result.get("reason"),
                "observations": dynamic_result.get("observations") or {},
                "note": dynamic_result.get("note"),
            },
        }
        try:
            ai_result = generate_ai_analysis(db, submission_id, scan_id, scan_data_for_ai, policy)
        except Exception as error:  # noqa: BLE001
            ai_result = {"ai_report": None, "ai_report_status": "fallback_deterministic", "model": None, "error": str(error)[:300]}

        guides = build_remediation_guides(
            findings,
            (static_result.get("apk_info") or {}).get("technologies") or [],
            str((static_result.get("apk_info") or {}).get("package_name") or ""),
        )
        _persist_scan(
            db, submission, scan, static_result, dynamic_result, findings, decision_result,
            overall_status, guides, ai_result, summary_text,
        )
        log_event(
            "info", "scan_persisted",
            submission_id=submission_id, scan_id=scan_id, status=overall_status,
            decision=decision_result["decision"], risk_score=risk_score,
            findings=len(findings), ai_status=ai_result.get("ai_report_status"),
            correlation_id=correlation_id,
        )

        payload = _call_finalize(config, submission_id)
        db.update("verification_jobs", {"id": f"eq.{job['id']}"}, {
            "status": "completed",
            "result": payload.get("result") if isinstance(payload, dict) else {},
            "last_error": None,
            "lease_expires_at": None,
            "completed_at": _now_iso(),
        })
        log_event("info", "job_completed", submission_id=submission_id, scan_id=scan_id, correlation_id=correlation_id)
    except PermanentJobError as error:
        log_event("error", "job_permanent_failure", submission_id=submission_id, scan_id=scan_id, error=str(error)[:400], correlation_id=correlation_id)
        _record_job_failure(db, config, job, submission, scan, str(error))
    except TransientJobError as error:
        log_event("warning", "job_transient_failure", submission_id=submission_id, scan_id=scan_id, attempts=int(job.get("attempts") or 1), max_attempts=int(job.get("max_attempts") or 3), error=str(error)[:400], correlation_id=correlation_id)
        _record_job_failure(db, config, job, submission, scan, str(error))
    except Exception as error:  # noqa: BLE001
        log_event("error", "job_unexpected_failure", submission_id=submission_id, scan_id=scan_id, error=str(error)[:500], correlation_id=correlation_id)
        _record_job_failure(db, config, job, submission, scan, f"Unexpected scanner error: {error}")
    finally:
        if tmpdir:
            shutil.rmtree(tmpdir, ignore_errors=True)


def cleanup_expired_artifacts(db: SupabaseDB, limit: int = 100) -> int:
    now = _now_iso()
    rows = db.select("app_release_artifacts", {
        "deleted_at": "is.null",
        "expires_at": f"lt.{now}",
        "order": "expires_at.asc",
        "limit": str(limit),
    })
    if not rows:
        return 0
    removed = 0
    # Only legacy private verification-artifacts objects are owned by this
    # pipeline. GitHub artifacts have no stored object, and studio build
    # artifacts stay in the existing apk-build-artifacts bucket.
    storage_rows = [
        row for row in rows
        if str(row.get("storage_bucket") or "verification-artifacts") == "verification-artifacts" and row.get("storage_path")
    ]
    if storage_rows:
        paths = [str(row.get("storage_path")) for row in storage_rows]
        try:
            db.delete_storage("verification-artifacts", paths)
            removed = len(paths)
        except Exception as error:  # noqa: BLE001
            log_event("warning", "cleanup_storage_failed", bucket="verification-artifacts", error=str(error)[:300])
            return 0
    db.update("app_release_artifacts", {"id": f"in.({','.join(str(row['id']) for row in rows)})"}, {"deleted_at": now})
    return removed


def run_worker(config: WorkerConfig | None = None, max_iterations: int | None = None) -> int:
    cfg = config or WorkerConfig.from_env()
    if not cfg.supabase_url or not cfg.service_key:
        raise SystemExit("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.")
    db = SupabaseDB(cfg.supabase_url, cfg.service_key)
    log_event("info", "worker_starting", worker_id=cfg.worker_id, drain=cfg.drain, dynamic_enabled=cfg.dynamic.enabled, dynamic_mode=cfg.dynamic.mode)
    try:
        recovered = db.rpc("recover_stale_verification_jobs", {"p_timeout_minutes": cfg.stale_minutes})
        if recovered:
            log_event("warning", "recovered_stale_jobs", count=recovered)
    except Exception as error:  # noqa: BLE001
        log_event("warning", "recover_stale_failed", error=str(error)[:300])
    last_recover = time.monotonic()
    iterations = 0
    while True:
        iterations += 1
        if max_iterations is not None and iterations > max_iterations:
            return 0
        try:
            claimed = db.rpc("claim_verification_job", {"p_worker_id": cfg.worker_id, "p_lease_minutes": max(30, cfg.stale_minutes)})
            jobs = claimed if isinstance(claimed, list) else ([claimed] if claimed else [])
        except Exception as error:  # noqa: BLE001
            log_event("error", "claim_failed", error=str(error)[:400])
            jobs = []
        if jobs:
            for job in jobs:
                try:
                    process_job(db, job, cfg)
                except Exception as error:  # noqa: BLE001 - never let one job kill the daemon
                    log_event("error", "job_loop_error", job_id=job.get("id"), error=str(error)[:400])
            continue
        if cfg.drain:
            log_event("info", "worker_drained", worker_id=cfg.worker_id)
            return 0
        if time.monotonic() - last_recover > 300:
            last_recover = time.monotonic()
            try:
                recovered = db.rpc("recover_stale_verification_jobs", {"p_timeout_minutes": cfg.stale_minutes})
                if recovered:
                    log_event("warning", "recovered_stale_jobs", count=recovered)
            except Exception:
                pass
        time.sleep(cfg.poll_ms / 1000.0)


def main() -> None:
    import sys

    if "--cleanup" in sys.argv[1:]:
        cfg = WorkerConfig.from_env()
        db = SupabaseDB(cfg.supabase_url, cfg.service_key)
        removed = cleanup_expired_artifacts(db)
        print(json.dumps({"cleanup_removed": removed}))
        return
    run_worker()


if __name__ == "__main__":
    main()
