"""Sensitive Android/DEX API usage detection with class-level evidence."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
SENSITIVE_DATA_CATEGORIES = {"contacts", "sms", "call_log", "location", "microphone", "camera", "clipboard", "device_ids", "file_system"}
MAX_EVIDENCE_PER_CATEGORY = 6
MAX_METHODS_PER_CLASS = 5


@lru_cache(maxsize=1)
def load_api_categories() -> list[dict[str, Any]]:
    with (DATA_DIR / "sensitive_apis.json").open("r", encoding="utf-8") as handle:
        return json.load(handle)


def _finding(ref: str, severity: str, title: str, description: str, evidence: dict[str, Any], confidence: str, component: str | None, remediation: str) -> dict[str, Any]:
    return {
        "finding_ref": ref,
        "severity": severity,
        "category": "api_usage",
        "title": title,
        "description": description,
        "evidence": evidence,
        "confidence": confidence,
        "component": component,
        "remediation": remediation,
        "detection_source": "static_dex_analysis",
    }


def run_api_analysis(dex: dict[str, Any], facts: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    categories = load_api_categories()
    class_method_refs: dict[str, list[str]] = dex.get("class_method_refs", {}) or {}
    class_names = dex.get("class_names", []) or []
    strings = dex.get("strings", []) or []
    declared = set(facts.get("permissions", []) or [])

    analysis_categories: dict[str, Any] = {}
    findings: list[dict[str, Any]] = []
    class_categories: dict[str, set[str]] = {}

    for category in categories:
        cid = category["id"]
        patterns = category.get("patterns", [])
        refs_by_class: dict[str, list[str]] = {}
        string_hits: list[str] = []
        class_hits: list[str] = []
        total = 0
        matched_patterns: set[str] = set()
        for pattern in patterns:
            for class_name in class_names:
                if pattern in class_name:
                    class_hits.append(class_name)
                    total += 1
                    matched_patterns.add(pattern)
            for class_name, refs in class_method_refs.items():
                for ref in refs:
                    if pattern in ref:
                        bucket = refs_by_class.setdefault(class_name, [])
                        if ref not in bucket and len(bucket) < MAX_METHODS_PER_CLASS:
                            bucket.append(ref)
                            total += 1
                            matched_patterns.add(pattern)
                        class_categories.setdefault(class_name, set()).add(cid)
            if cid in ("sms", "contacts", "call_log", "device_ids"):
                for text in strings:
                    if pattern in text and len(string_hits) < 10 and text not in string_hits:
                        string_hits.append(text[:200])
                        matched_patterns.add(pattern)
        used = total > 0 or bool(string_hits)
        declared_hints = [p for p in category.get("permissions", []) if p in declared]
        references = [
            {"class": class_name, "methods": methods}
            for class_name, methods in list(refs_by_class.items())[:MAX_EVIDENCE_PER_CATEGORY]
        ]
        entry = {
            "id": cid,
            "label": category["label"],
            "description": category["description"],
            "sensitivity": category.get("sensitivity", "low"),
            "used": used,
            "matched_patterns": sorted(matched_patterns)[:10],
            "declared_permission_hints": declared_hints,
            "references": references,
            "reference_count": total,
            "string_hits": string_hits[:10],
            "matched_classes": class_hits[:10],
        }
        analysis_categories[cid] = entry

        if not used:
            continue
        top_component = references[0]["class"] if references else (class_hits[0] if class_hits else None)

        if cid == "dynamic_code":
            findings.append(_finding(
                "SEC-API-DYNAMIC-CODE",
                "high",
                "Dynamic code loading API is used",
                "The app references Dalvik class-loader APIs that can load executable code at runtime outside the published APK. If this is not a plugin framework you control, it is a serious supply-chain risk.",
                {"patterns": entry["matched_patterns"], "references": references, "matched_classes": entry["matched_classes"]},
                "medium",
                top_component,
                "Remove runtime DEX loading or restrict it to signed, verified plugin packages downloaded over HTTPS. Google Play policy also limits dynamic code loading.",
            ))
        elif cid == "sms" and any("SmsManager" in m for ref in references for m in ref["methods"]):
            findings.append(_finding(
                "SEC-API-SMS-SEND",
                "medium",
                "SMS sending API is referenced",
                "SmsManager methods are referenced in the DEX code. Sending SMS can incur charges or be abused for premium-rate fraud if triggered silently.",
                {"references": references, "declared_permissions": declared_hints},
                "medium",
                top_component,
                "Only send SMS after an explicit user confirmation, show the destination and message content, and remove the feature if messaging is not core to the app.",
            ))
        elif category.get("sensitivity") == "high":
            findings.append(_finding(
                f"SEC-API-{cid.upper()}",
                "low",
                f"Sensitive API usage: {category['label']}",
                f"{category['description']} The API is referenced in bytecode; this is an observation, not proof of malicious behaviour. Review whether the declared functionality needs it.",
                {
                    "patterns": entry["matched_patterns"],
                    "references": references,
                    "matched_classes": entry["matched_classes"],
                    "declared_permissions": declared_hints,
                    "string_hits": entry["string_hits"],
                },
                "medium",
                top_component,
                f"Confirm that {category['label'].lower()} is required for a user-visible feature and minimise collection, retention and transmission of the data.",
            ))
        elif category.get("sensitivity") == "medium" and cid in ("device_ids", "file_system", "background", "network"):
            severity = "low" if cid == "device_ids" else "info"
            findings.append(_finding(
                f"SEC-API-{cid.upper()}",
                severity,
                f"API usage observed: {category['label']}",
                f"{category['description']} This is contextual evidence only; many ordinary apps use this capability.",
                {
                    "patterns": entry["matched_patterns"],
                    "references": references,
                    "declared_permissions": declared_hints,
                },
                "medium",
                top_component,
                "Keep usage limited to declared functionality and avoid transmitting identifiers or file data without user consent.",
            ))

        if cid in SENSITIVE_DATA_CATEGORIES and category.get("permissions") and not declared_hints and cid != "file_system":
            findings.append(_finding(
                f"SEC-API-{cid.upper()}-NO-PERMISSION",
                "low",
                f"{category['label']} referenced without its usual permission",
                "The bytecode references this capability, but the manifest does not declare the matching permission. The call may fail at runtime or the permission may be requested dynamically or be hidden.",
                {"category": cid, "references": references, "expected_permissions": category.get("permissions", [])},
                "low",
                top_component,
                "Verify the code path and remove unused sensitive API references. Declare permissions explicitly when the feature is real.",
            ))

    # Co-occurrence: sensitive data API plus network API in the same class.
    co_occurrences = []
    sensitive_hits: list[dict[str, Any]] = []
    network_categories = {"network"}
    for class_name, cats in class_categories.items():
        sensitive = sorted(c for c in cats if c in SENSITIVE_DATA_CATEGORIES)
        if sensitive and cats & network_categories:
            co_occurrences.append({"class": class_name, "sensitive_categories": sensitive})
            if len(sensitive_hits) < 12:
                refs = class_method_refs.get(class_name, [])
                sensitive_hits.append({
                    "class": class_name,
                    "categories": sensitive,
                    "methods": [r for r in refs if any(c in r for c in ("HttpURLConnection", "Socket", "okhttp", "retrofit", "URL", "Contacts", "Sms", "CallLog", "Location", "MediaRecorder", "AudioRecord", "Camera", "Clipboard", "Telephony", "File", "MediaStore"))][:8]
                    or refs[:8],
                })
    if co_occurrences:
        findings.append(_finding(
            "SEC-API-SENSITIVE-NETWORK",
            "medium",
            "Sensitive data API and network access appear in the same class",
            "One or more classes reference both a sensitive data capability and a network API. This pattern is consistent with collecting and transmitting data (including legitimate analytics), but it requires review to confirm the data flow is disclosed and necessary.",
            {"classes": co_occurrences[:20], "count": len(co_occurrences)},
            "medium",
            co_occurrences[0]["class"],
            "Review each class that both reads sensitive data and performs network requests. Ensure data minimisation, encryption, user consent and privacy-policy disclosure for any transmission.",
        ))

    # Permissions declared without any observed API usage (informational only).
    permission_to_categories = {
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
    }
    permissions_without_api = [
        permission for permission, category in permission_to_categories.items()
        if permission in declared and not analysis_categories.get(category, {}).get("used")
    ]

    analysis = {
        "categories": analysis_categories,
        "co_occurrences": co_occurrences,
        "permissions_without_api_evidence": sorted(permissions_without_api),
        "class_count": len(class_names),
        "classes_with_sensitive_apis": sorted(class_categories.keys())[:200],
    }
    return analysis, findings
