"""Permission risk analysis with context and code evidence.

A permission is never treated as proof of malicious intent. Findings are
grouped to keep the deterministic risk score proportionate; per-permission
details are stored in ``permission_analysis`` for the report.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

DANGEROUS_CLASSIFICATIONS = {"high", "critical"}
SPECIAL_PERMISSIONS = {
    "android.permission.SYSTEM_ALERT_WINDOW",
    "android.permission.BIND_ACCESSIBILITY_SERVICE",
    "android.permission.REQUEST_INSTALL_PACKAGES",
    "android.permission.MANAGE_EXTERNAL_STORAGE",
    "android.permission.ACCESS_BACKGROUND_LOCATION",
    "android.permission.PACKAGE_USAGE_STATS",
    "android.permission.QUERY_ALL_PACKAGES",
    "android.permission.READ_SMS",
    "android.permission.RECEIVE_SMS",
    "android.permission.SEND_SMS",
    "android.permission.READ_CALL_LOG",
    "android.permission.WRITE_CALL_LOG",
    "android.permission.READ_CONTACTS",
    "android.permission.WRITE_CONTACTS",
    "android.permission.RECORD_AUDIO",
    "android.permission.CAMERA",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.READ_PHONE_STATE",
}

PERMISSION_TO_API_CATEGORY = {
    "android.permission.READ_CONTACTS": "contacts",
    "android.permission.WRITE_CONTACTS": "contacts",
    "android.permission.READ_SMS": "sms",
    "android.permission.RECEIVE_SMS": "sms",
    "android.permission.SEND_SMS": "sms",
    "android.permission.READ_CALL_LOG": "call_log",
    "android.permission.WRITE_CALL_LOG": "call_log",
    "android.permission.ACCESS_FINE_LOCATION": "location",
    "android.permission.ACCESS_COARSE_LOCATION": "location",
    "android.permission.ACCESS_BACKGROUND_LOCATION": "location",
    "android.permission.RECORD_AUDIO": "microphone",
    "android.permission.CAMERA": "camera",
    "android.permission.READ_PHONE_STATE": "device_ids",
    "android.permission.READ_MEDIA_IMAGES": "file_system",
    "android.permission.READ_MEDIA_VIDEO": "file_system",
    "android.permission.READ_MEDIA_AUDIO": "file_system",
    "android.permission.READ_EXTERNAL_STORAGE": "file_system",
    "android.permission.WRITE_EXTERNAL_STORAGE": "file_system",
    "android.permission.MANAGE_EXTERNAL_STORAGE": "file_system",
}

HIGH_RISK_COMBO_SENSITIVE = {
    "android.permission.READ_SMS",
    "android.permission.RECEIVE_SMS",
    "android.permission.SEND_SMS",
    "android.permission.READ_CALL_LOG",
    "android.permission.WRITE_CALL_LOG",
    "android.permission.READ_CONTACTS",
    "android.permission.WRITE_CONTACTS",
}
HIGH_RISK_COMBO_CAPABILITY = {
    "android.permission.BIND_ACCESSIBILITY_SERVICE",
    "android.permission.SYSTEM_ALERT_WINDOW",
    "android.permission.REQUEST_INSTALL_PACKAGES",
}
SENSITIVE_GROUP = {
    "android.permission.READ_SMS",
    "android.permission.RECEIVE_SMS",
    "android.permission.SEND_SMS",
    "android.permission.READ_CALL_LOG",
    "android.permission.WRITE_CALL_LOG",
    "android.permission.READ_CONTACTS",
    "android.permission.WRITE_CONTACTS",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.ACCESS_BACKGROUND_LOCATION",
    "android.permission.RECORD_AUDIO",
    "android.permission.CAMERA",
    "android.permission.READ_PHONE_STATE",
}


@lru_cache(maxsize=1)
def load_permissions() -> dict[str, dict[str, Any]]:
    with (DATA_DIR / "permissions.json").open("r", encoding="utf-8") as handle:
        return json.load(handle)


def _normalize_permission(name: str) -> str:
    return name.strip()


def _related_code_for_permission(permission: str, api_analysis: dict[str, Any]) -> list[dict[str, Any]]:
    category_id = PERMISSION_TO_API_CATEGORY.get(permission)
    if not category_id:
        return []
    category = (api_analysis.get("categories") or {}).get(category_id) or {}
    if not category.get("used"):
        return []
    evidence = []
    for reference in (category.get("references") or [])[:3]:
        evidence.append({"class": reference.get("class"), "methods": reference.get("methods", [])[:3]})
    return evidence


def _finding(ref: str, severity: str, title: str, description: str, evidence: dict[str, Any], confidence: str, remediation: str) -> dict[str, Any]:
    return {
        "finding_ref": ref,
        "severity": severity,
        "category": "permissions",
        "title": title,
        "description": description,
        "evidence": evidence,
        "confidence": confidence,
        "component": "AndroidManifest.xml",
        "remediation": remediation,
        "detection_source": "static_permission_analysis",
    }


def run_permission_analysis(
    facts: dict[str, Any],
    api_analysis: dict[str, Any],
    app_context: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    permission_data = load_permissions()
    context = app_context or {}
    context_text = " ".join(
        str(value or "")
        for value in (
            context.get("name"),
            context.get("short_description"),
            context.get("description"),
            context.get("category_slug"),
            context.get("category"),
            facts.get("application", {}).get("label"),
        )
    ).lower()

    analysis: list[dict[str, Any]] = []
    declared = sorted(set(facts.get("permissions", []) or []))
    for raw_name in declared:
        name = _normalize_permission(raw_name)
        info = permission_data.get(name)
        if info:
            risk = info.get("risk", "medium")
            why = info.get("why", "")
            remediation = info.get("remediation", "")
            keywords = info.get("keywords", [])
        else:
            risk = "low"
            why = "Standard Android permission; review whether the app actually uses the capability."
            remediation = "Remove the permission if no feature requires it and keep the requested permission set minimal."
            keywords = []
        matched_keywords = [keyword for keyword in keywords if keyword and keyword.lower() in context_text]
        potentially_excessive = risk in DANGEROUS_CLASSIFICATIONS and not matched_keywords
        related_code = _related_code_for_permission(name, api_analysis)
        analysis.append({
            "permission": name,
            "risk_classification": risk,
            "why_the_app_might_need_it": why,
            "potentially_excessive": potentially_excessive,
            "context_keywords_found": matched_keywords[:5],
            "related_code_evidence": related_code,
            "recommended_remediation": remediation,
        })

    findings: list[dict[str, Any]] = []
    special_excessive = [p for p in analysis if p["permission"] in SPECIAL_PERMISSIONS and p["potentially_excessive"]]
    special_aligned = [p for p in analysis if p["permission"] in SPECIAL_PERMISSIONS and not p["potentially_excessive"]]
    dangerous_excessive = [
        p for p in analysis
        if p["permission"] not in SPECIAL_PERMISSIONS and p["risk_classification"] in DANGEROUS_CLASSIFICATIONS and p["potentially_excessive"]
    ]
    dangerous_aligned = [
        p for p in analysis
        if p["permission"] not in SPECIAL_PERMISSIONS and p["risk_classification"] in DANGEROUS_CLASSIFICATIONS and not p["potentially_excessive"]
    ]

    def compact(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return [
            {
                "permission": entry["permission"],
                "risk_classification": entry["risk_classification"],
                "potentially_excessive": entry["potentially_excessive"],
                "why_the_app_might_need_it": entry["why_the_app_might_need_it"],
                "related_code_evidence": entry["related_code_evidence"],
                "recommended_remediation": entry["recommended_remediation"],
            }
            for entry in entries[:30]
        ]

    if special_excessive:
        findings.append(_finding(
            "SEC-PERM-EXCESSIVE-SPECIAL",
            "high",
            "High-risk special permissions are not explained by the listing",
            "The app requests special or highly sensitive Android permissions that do not match its declared name, description or category. This does not prove malicious intent, but these capabilities need human review and clear justification.",
            {
                "permissions": compact(special_excessive),
                "count": len(special_excessive),
                "declared_functionality": context_text[:400],
            },
            "medium",
            "Remove permissions that are not required for a documented user-facing feature. Request each permission at the moment of use and explain the purpose in-app and in your privacy policy.",
        ))
    if special_aligned:
        findings.append(_finding(
            "SEC-PERM-ALIGNED-SPECIAL",
            "medium",
            "Sensitive special permissions declared",
            "The app requests special permissions that are consistent with the declared functionality but still carry meaningful privacy or security risk.",
            {"permissions": compact(special_aligned), "count": len(special_aligned)},
            "medium",
            "Keep each permission scoped to the feature that needs it, request it at runtime, and document the data handling in your privacy policy.",
        ))
    if dangerous_excessive:
        findings.append(_finding(
            "SEC-PERM-EXCESSIVE-DANGEROUS",
            "medium",
            "Dangerous permissions are not clearly needed by the listing",
            "The app requests dangerous permissions that are not mentioned by its declared functionality. Review whether each permission is genuinely necessary.",
            {"permissions": compact(dangerous_excessive), "count": len(dangerous_excessive)},
            "medium",
            "Remove unnecessary dangerous permissions and prefer scoped APIs such as the system photo picker, contact picker or coarse location.",
        ))
    if dangerous_aligned:
        findings.append(_finding(
            "SEC-PERM-DECLARED-DANGEROUS",
            "low",
            "Dangerous permissions declared",
            "Sensitive permissions are declared and appear aligned with the app's described purpose. This is an informational risk observation, not a malware indicator.",
            {"permissions": compact(dangerous_aligned), "count": len(dangerous_aligned)},
            "high",
            "Continue to request permissions at runtime, degrade gracefully when denied, and minimise data collection.",
        ))

    # Combination rules — contextual, never based on one permission alone.
    declared_set = set(declared)
    has_internet = "android.permission.INTERNET" in declared_set
    combo_sensitive = sorted(declared_set & HIGH_RISK_COMBO_SENSITIVE)
    combo_capability = sorted(declared_set & HIGH_RISK_COMBO_CAPABILITY)
    if has_internet and combo_sensitive and combo_capability:
        findings.append(_finding(
            "SEC-PERM-COMBO-HIGH-RISK",
            "high",
            "High-risk capability combination declared",
            "The app combines access to private data (SMS, call log or contacts), network access and an overlay, accessibility or package-install capability. While each permission can be legitimate, this combination enables invasive data collection or UI abuse and needs manual review.",
            {
                "sensitive_permissions": combo_sensitive,
                "capability_permissions": combo_capability,
                "internet": True,
            },
            "medium",
            "Remove any capability that is not core to the app. Explain the exact user benefit, request consent just before use, and never read or act on other apps' data.",
        ))
    sensitive_present = sorted(declared_set & SENSITIVE_GROUP)
    if has_internet and len(sensitive_present) >= 4:
        findings.append(_finding(
            "SEC-PERM-COMBO-MANY-SENSITIVE",
            "medium",
            "Multiple sensitive permissions combined with network access",
            "The app requests several sensitive permissions together with INTERNET access. This is common for feature-rich apps, but data flows should be reviewed for minimisation and consent.",
            {"sensitive_permissions": sensitive_present, "internet": True},
            "medium",
            "Audit what data each permission enables, avoid uploading contacts/location/audio without explicit consent, and disclose third-party SDKs in your privacy policy.",
        ))

    return analysis, findings
