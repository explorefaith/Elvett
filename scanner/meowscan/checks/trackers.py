"""Third-party SDK and tracker fingerprinting against a maintainable database."""

from __future__ import annotations

import json
from collections import Counter
from functools import lru_cache
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

STANDARD_PREFIXES = (
    "Ljava/", "Ljavax/", "Landroid/", "Landroidx/", "Lkotlin/", "Lkotlinx/", "Ldalvik/",
    "Lorg/json/", "Lorg/xml/", "Lorg/w3c/", "Lorg/apache/", "Lcom/android/internal/",
)


@lru_cache(maxsize=1)
def load_trackers() -> list[dict[str, Any]]:
    with (DATA_DIR / "trackers.json").open("r", encoding="utf-8") as handle:
        return json.load(handle)


def run_tracker_detection(dex: dict[str, Any], facts: dict[str, Any], app_package: str = "") -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[str]]:
    defined_classes: list[str] = dex.get("class_names", []) or []
    referenced_classes = [
        str(ref).split("->", 1)[0]
        for ref in (dex.get("method_refs", []) or [])
        if "->" in str(ref)
    ]
    class_names: list[str] = sorted(set(defined_classes) | set(referenced_classes))
    declared = set(facts.get("permissions", []) or [])
    detected: list[dict[str, Any]] = []
    findings: list[dict[str, Any]] = []
    matched_classes_all: set[str] = set()

    for tracker in load_trackers():
        prefixes = tracker.get("class_prefixes", [])
        matched = [name for name in class_names if any(name.startswith(prefix) for prefix in prefixes)]
        if not matched:
            continue
        matched_classes_all.update(matched)
        distinct_classes = len(set(matched))
        confidence = "high" if distinct_classes >= 3 else "medium"
        permissions = sorted(set(tracker.get("associated_permissions", [])) & declared)
        record = {
            "id": tracker["id"],
            "name": tracker["name"],
            "publisher": tracker.get("publisher", ""),
            "category": tracker.get("category", "library"),
            "confidence": confidence,
            "class_count": distinct_classes,
            "evidence": {
                "matched_prefixes": [
                    prefix for prefix in prefixes if any(name.startswith(prefix) for name in matched)
                ],
                "classes": sorted(set(matched))[:10],
            },
            "associated_permissions": permissions,
            "capabilities": tracker.get("capabilities", []),
        }
        detected.append(record)
        findings.append({
            "finding_ref": f"SEC-SDK-{tracker['id'].upper().replace('-', '_')}",
            "severity": "info",
            "category": "tracker_sdk",
            "title": f"Third-party SDK detected: {tracker['name']}",
            "description": (
                f"{tracker['name']} ({tracker.get('publisher', 'unknown publisher')}) is a {tracker.get('category', 'library')} SDK. "
                "Presence of an analytics or advertising SDK is not malware, but its data collection should be disclosed in the privacy policy."
            ),
            "evidence": record["evidence"] | {"class_count": distinct_classes, "associated_permissions": permissions},
            "confidence": confidence,
            "component": matched[0] if matched else None,
            "remediation": (
                "Keep the SDK updated, review its data-collection settings (consent mode / test mode for ads), disclose it in your privacy policy, "
                "and remove it if it is no longer needed."
            ),
            "detection_source": "tracker_signature_database",
        })

    # Unrecognised third-party top-level packages (informational only).
    app_descriptor_prefix = ""
    if app_package:
        app_descriptor_prefix = "L" + app_package.replace(".", "/") + "/"
    package_counts: Counter[str] = Counter()
    for name in class_names:
        if any(name.startswith(prefix) for prefix in STANDARD_PREFIXES):
            continue
        if app_descriptor_prefix and name.startswith(app_descriptor_prefix):
            continue
        body = name[1:] if name.startswith("L") else name
        parts = body.split("/")
        if len(parts) >= 2:
            package_counts["/".join(parts[:2])] += 1
    unrecognized = [
        {"package": f"L{pkg};", "class_count": count}
        for pkg, count in package_counts.most_common(25)
        if count >= 2
    ]
    return detected, findings, [item["package"] for item in unrecognized]
