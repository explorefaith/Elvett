"""Deterministic risk scoring and decision policy (mirrors web/server/risk.ts).

Python computes the same score and preliminary decision so scan records and
reports are consistent; the website backend recomputes the authoritative
decision during finalisation from stored findings and the active policy.
"""

from __future__ import annotations

import math
from typing import Any

DEFAULT_POLICY: dict[str, Any] = {
    "version": 1,
    "max_apk_size_mb": 80,
    "risk_score": {
        "approved_max": 24,
        "reject_min": 60,
        "weights": {"critical": 40, "high": 20, "medium": 8, "low": 2, "info": 0},
        "confidence_multipliers": {"high": 1.0, "medium": 0.7, "low": 0.4},
    },
    "decision": {
        "reject_on_critical": True,
        "reject_score_at_or_above": 60,
        "manual_review_on_high": True,
        "require_dynamic_analysis": True,
        "require_signature": True,
        "require_static_complete": True,
        "allow_failed_scan_publication": False,
    },
    "blocked_domains": [],
    "report": {"token_ttl_hours": 168, "rate_limit_per_hour": 60},
}


def _number(value: Any, fallback: float) -> float:
    if isinstance(value, bool):
        return fallback
    if isinstance(value, (int, float)) and math.isfinite(value):
        return float(value)
    return fallback


def _bool(value: Any, fallback: bool) -> bool:
    return value if isinstance(value, bool) else fallback


def normalize_policy(raw: Any) -> dict[str, Any]:
    source = raw if isinstance(raw, dict) else {}
    risk = source.get("risk_score") if isinstance(source.get("risk_score"), dict) else {}
    weights = risk.get("weights") if isinstance(risk.get("weights"), dict) else {}
    multipliers = risk.get("confidence_multipliers") if isinstance(risk.get("confidence_multipliers"), dict) else {}
    decision = source.get("decision") if isinstance(source.get("decision"), dict) else {}
    report = source.get("report") if isinstance(source.get("report"), dict) else {}
    default = DEFAULT_POLICY

    blocked = source.get("blocked_domains")
    blocked_domains = []
    if isinstance(blocked, list):
        blocked_domains = [item.strip().lower() for item in blocked if isinstance(item, str) and item.strip()][:200]

    return {
        "version": max(1, int(_number(source.get("version"), default["version"]))),
        "max_apk_size_mb": min(200, max(1, _number(source.get("max_apk_size_mb"), default["max_apk_size_mb"]))),
        "risk_score": {
            "approved_max": min(100, max(0, _number(risk.get("approved_max"), default["risk_score"]["approved_max"]))),
            "reject_min": min(100, max(0, _number(risk.get("reject_min"), default["risk_score"]["reject_min"]))),
            "weights": {
                key: _number(weights.get(key), default["risk_score"]["weights"][key])
                for key in ("critical", "high", "medium", "low", "info")
            },
            "confidence_multipliers": {
                key: _number(multipliers.get(key), default["risk_score"]["confidence_multipliers"][key])
                for key in ("high", "medium", "low")
            },
        },
        "decision": {
            "reject_on_critical": _bool(decision.get("reject_on_critical"), default["decision"]["reject_on_critical"]),
            "reject_score_at_or_above": min(
                100,
                max(0, _number(decision.get("reject_score_at_or_above"), default["decision"]["reject_score_at_or_above"])),
            ),
            "manual_review_on_high": _bool(decision.get("manual_review_on_high"), default["decision"]["manual_review_on_high"]),
            "require_dynamic_analysis": _bool(decision.get("require_dynamic_analysis"), default["decision"]["require_dynamic_analysis"]),
            "require_signature": _bool(decision.get("require_signature"), default["decision"]["require_signature"]),
            "require_static_complete": _bool(decision.get("require_static_complete"), default["decision"]["require_static_complete"]),
            "allow_failed_scan_publication": _bool(decision.get("allow_failed_scan_publication"), default["decision"]["allow_failed_scan_publication"]),
        },
        "blocked_domains": blocked_domains,
        "report": {
            "token_ttl_hours": min(720, max(1, _number(report.get("token_ttl_hours"), default["report"]["token_ttl_hours"]))),
            "rate_limit_per_hour": min(1000, max(1, _number(report.get("rate_limit_per_hour"), default["report"]["rate_limit_per_hour"]))),
        },
    }


def compute_risk_score(findings: list[dict[str, Any]], policy: dict[str, Any]) -> int:
    weights = policy["risk_score"]["weights"]
    multipliers = policy["risk_score"]["confidence_multipliers"]
    total = 0.0
    for finding in findings:
        if finding.get("resolved"):
            continue
        weight = _number(weights.get(str(finding.get("severity", "info"))), 0)
        multiplier = _number(multipliers.get(str(finding.get("confidence", "medium"))), 1.0)
        total += weight * multiplier
    return min(100, max(0, int(math.floor(total + 0.5))))


def decide_submission(
    findings: list[dict[str, Any]],
    scan_state: dict[str, Any],
    policy: dict[str, Any],
    signature_present: bool | None = None,
) -> dict[str, Any]:
    risk_score = compute_risk_score(findings, policy)
    reasons: list[str] = []
    blocking_refs: list[str] = []
    unresolved = [finding for finding in findings if not finding.get("resolved")]
    decision_cfg = policy["decision"]

    status = str(scan_state.get("status", ""))
    static_status = str(scan_state.get("static_status", ""))
    dynamic_status = str(scan_state.get("dynamic_status", ""))

    # Confirmed critical findings reject even if runtime analysis is unavailable.
    critical = [finding for finding in unresolved if finding.get("severity") == "critical"]
    if critical:
        blocking_refs.extend(str(finding.get("finding_ref")) for finding in critical)
        if decision_cfg.get("reject_on_critical"):
            refs = ", ".join(str(finding.get("finding_ref")) for finding in critical)
            reasons.append(f"Blocking critical findings: {refs}.")
            return {"decision": "rejected", "risk_score": risk_score, "reasons": reasons, "blocking_finding_refs": blocking_refs}
        reasons.append("Critical findings require human review.")
        return {"decision": "manual_review", "risk_score": risk_score, "reasons": reasons, "blocking_finding_refs": blocking_refs}

    if risk_score >= _number(decision_cfg.get("reject_score_at_or_above"), 60):
        reasons.append(f"Risk score {risk_score} meets or exceeds the rejection threshold.")
        return {"decision": "rejected", "risk_score": risk_score, "reasons": reasons, "blocking_finding_refs": blocking_refs}

    if status == "failed" or static_status == "failed":
        reasons.append("The security scan did not complete successfully.")
        return {"decision": "manual_review", "risk_score": risk_score, "reasons": reasons, "blocking_finding_refs": blocking_refs}
    if decision_cfg.get("require_static_complete") and static_status != "completed":
        reasons.append("Static analysis did not complete in full.")
        return {"decision": "manual_review", "risk_score": risk_score, "reasons": reasons, "blocking_finding_refs": blocking_refs}
    if decision_cfg.get("require_dynamic_analysis") and dynamic_status != "completed":
        reasons.append("Dynamic analysis was inconclusive or unavailable.")
        return {"decision": "manual_review", "risk_score": risk_score, "reasons": reasons, "blocking_finding_refs": blocking_refs}
    if status != "completed":
        reasons.append("The verification result was incomplete.")
        return {"decision": "manual_review", "risk_score": risk_score, "reasons": reasons, "blocking_finding_refs": blocking_refs}

    high = [finding for finding in unresolved if finding.get("severity") == "high"]
    if high and decision_cfg.get("manual_review_on_high"):
        refs = ", ".join(str(finding.get("finding_ref")) for finding in high)
        reasons.append(f"High-severity findings require human review: {refs}.")
        return {"decision": "manual_review", "risk_score": risk_score, "reasons": reasons, "blocking_finding_refs": blocking_refs}

    if decision_cfg.get("require_signature") and not signature_present:
        reasons.append("The policy requires a verifiable APK signature.")
        return {"decision": "manual_review", "risk_score": risk_score, "reasons": reasons, "blocking_finding_refs": blocking_refs}

    if risk_score > _number(policy["risk_score"].get("approved_max"), 24):
        reasons.append(f"Risk score {risk_score} is above the automatic approval ceiling.")
        return {"decision": "manual_review", "risk_score": risk_score, "reasons": reasons, "blocking_finding_refs": blocking_refs}

    reasons.append("No blocking findings; all required verification checks passed.")
    return {"decision": "approved", "risk_score": risk_score, "reasons": reasons, "blocking_finding_refs": blocking_refs}
