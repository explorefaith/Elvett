"""Static APK analysis orchestrator."""

from __future__ import annotations

from typing import Any

from .apk.archive import ArchiveError, analyze_archive
from .checks.apis import run_api_analysis
from .checks.endpoints import extract_endpoints
from .checks.manifest import extract_manifest_facts, run_manifest_checks
from .checks.permissions import run_permission_analysis
from .checks.secrets import scan_strings_for_secrets
from .checks.trackers import run_tracker_detection

SEVERITY_RANK = {"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}


def _signature_findings(signature: dict[str, Any]) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    schemes = signature.get("schemes") or {}
    if not signature.get("present"):
        findings.append({
            "finding_ref": "SEC-SIGN-UNSIGNED",
            "severity": "medium",
            "category": "signing",
            "title": "APK is not signed",
            "description": "No APK signature scheme (v1/v2/v3) was detected. Unsigned builds cannot be verified as coming from the developer and cannot be installed as normal updates by most devices.",
            "evidence": {"schemes": schemes, "note": signature.get("verification_note")},
            "confidence": "high",
            "component": "META-INF / APK Signing Block",
            "remediation": "Build and publish a signed release APK (configure signingConfigs for Flutter/Android and keep your keystore secure).",
            "detection_source": "static_signature_analysis",
        })
    elif signature.get("signature_valid") is False:
        findings.append({
            "finding_ref": "SEC-SIGN-INVALID",
            "severity": "high",
            "category": "signing",
            "title": "APK signature verification failed",
            "description": "Android's apksigner reported that the APK signature is invalid or incomplete. The APK may have been modified after signing.",
            "evidence": {
                "schemes": schemes,
                "certificate_fingerprints": signature.get("certificate_fingerprint", [])[:5],
                "apksigner_errors": (signature.get("apksigner") or {}).get("errors", []),
            },
            "confidence": "high",
            "component": "APK Signing Block",
            "remediation": "Rebuild and sign the release APK from a clean checkout, do not modify the APK after signing, and verify it with apksigner before publishing.",
            "detection_source": "static_signature_analysis",
        })
    elif signature.get("signature_valid") is None:
        findings.append({
            "finding_ref": "SEC-SIGN-UNVERIFIED",
            "severity": "info",
            "category": "signing",
            "title": "APK signature could not be cryptographically verified",
            "description": "Signature schemes were detected and certificates extracted, but apksigner was not available on the scanner host for full cryptographic verification.",
            "evidence": {
                "schemes": schemes,
                "certificate_fingerprints": signature.get("certificate_fingerprint", [])[:5],
                "note": signature.get("verification_note"),
            },
            "confidence": "high",
            "component": "APK Signing Block",
            "remediation": "No action is required from the developer; install apksigner on the scanner host or rely on an approved infrastructure environment for full verification.",
            "detection_source": "static_signature_analysis",
        })
    if signature.get("present") and schemes.get("v1") and not (schemes.get("v2") or schemes.get("v3")):
        findings.append({
            "finding_ref": "SEC-SIGN-V1-ONLY",
            "severity": "low",
            "category": "signing",
            "title": "APK uses only legacy v1 signing",
            "description": "Only the JAR (v1) signature scheme was detected. Android 7+ supports APK Signature Scheme v2/v3 which protects the whole APK and is required for newer target SDK levels.",
            "evidence": {"schemes": schemes},
            "confidence": "high",
            "component": "META-INF",
            "remediation": "Sign with APK Signature Scheme v2/v3 (enabled by default in modern Android Gradle Plugin / Flutter release builds).",
            "detection_source": "static_signature_analysis",
        })
    return findings


def run_static_scan(
    apk_bytes: bytes,
    apk_path: str | None,
    context: dict[str, Any],
    policy: dict[str, Any],
) -> dict[str, Any]:
    archive = analyze_archive(apk_bytes, apk_path)
    metadata = context.get("metadata") or {}
    expected_package = context.get("expected_package")
    expected_version_code = context.get("expected_version_code")

    findings: list[dict[str, Any]] = []
    static_status = "completed"
    manifest_tree = archive.get("manifest_tree")
    manifest_error = archive.get("manifest_error")
    facts: dict[str, Any] = {}
    permission_analysis: list[dict[str, Any]] = []
    api_analysis: dict[str, Any] = {}
    trackers: list[dict[str, Any]] = []
    unrecognized_packages: list[str] = []
    secrets: list[dict[str, Any]] = []
    endpoints: list[dict[str, Any]] = []
    dex = archive.get("dex", {}) or {}
    signature = archive.get("signature", {}) or {}

    if manifest_tree is None:
        static_status = "failed"
        findings.append({
            "finding_ref": "SEC-APK-MANIFEST-UNREADABLE",
            "severity": "high",
            "category": "integrity",
            "title": "AndroidManifest.xml could not be parsed",
            "description": "The APK manifest is malformed or uses an unsupported format. The app cannot be verified reliably.",
            "evidence": {"error": manifest_error, "manifest_present": bool(archive.get("zip", {}).get("has_manifest"))},
            "confidence": "high",
            "component": "AndroidManifest.xml",
            "remediation": "Rebuild the APK with the standard Android/Flutter toolchain and do not modify the compiled manifest.",
            "detection_source": "static_archive_analysis",
        })
    else:
        facts = extract_manifest_facts(manifest_tree)
        findings.extend(run_manifest_checks(facts))
        if expected_package and facts.get("package") and facts["package"] != expected_package:
            findings.append({
                "finding_ref": "SEC-APK-PACKAGE-MISMATCH",
                "severity": "critical",
                "category": "integrity",
                "title": "APK package name does not match the submission",
                "description": f"The scanned manifest declares {facts.get('package')} but the submission recorded {expected_package}. The APK does not match the verified release metadata.",
                "evidence": {"expected_package": expected_package, "actual_package": facts.get("package")},
                "confidence": "high",
                "component": "AndroidManifest.xml",
                "remediation": "Publish the APK that matches your declared release metadata and resubmit the release.",
                "detection_source": "static_archive_analysis",
            })
        if expected_version_code and facts.get("version_code") and int(facts["version_code"]) != int(expected_version_code):
            findings.append({
                "finding_ref": "SEC-APK-VERSION-MISMATCH",
                "severity": "high",
                "category": "integrity",
                "title": "APK version code does not match the submission",
                "description": f"The scanned manifest declares versionCode {facts.get('version_code')} but the submission recorded {expected_version_code}.",
                "evidence": {"expected_version_code": expected_version_code, "actual_version_code": facts.get("version_code")},
                "confidence": "high",
                "component": "AndroidManifest.xml",
                "remediation": "Publish the APK that matches the release version metadata and resubmit.",
                "detection_source": "static_archive_analysis",
            })

    zip_info = archive.get("zip", {}) or {}
    if zip_info.get("traversal_entries"):
        findings.append({
            "finding_ref": "SEC-APK-ARCHIVE-PATH",
            "severity": "high",
            "category": "integrity",
            "title": "APK contains unsafe archive paths",
            "description": "The archive contains entries with absolute paths, parent-directory traversal or backslashes. This is characteristic of a malformed or maliciously crafted package.",
            "evidence": {"entries": zip_info.get("traversal_entries", [])[:20]},
            "confidence": "high",
            "component": "APK archive",
            "remediation": "Rebuild the APK using the standard toolchain from a clean project; never repack third-party APKs manually.",
            "detection_source": "static_archive_analysis",
        })
        static_status = "partial" if static_status == "completed" else static_status
    if zip_info.get("encrypted_entries"):
        findings.append({
            "finding_ref": "SEC-APK-ENCRYPTED-ENTRIES",
            "severity": "high",
            "category": "integrity",
            "title": "APK contains encrypted archive entries",
            "description": "Encrypted ZIP entries inside an APK are abnormal and can hide code or resources from static inspection.",
            "evidence": {"entries": zip_info.get("encrypted_entries", [])[:20]},
            "confidence": "high",
            "component": "APK archive",
            "remediation": "Repack or rebuild the APK without encrypted entries.",
            "detection_source": "static_archive_analysis",
        })
        static_status = "partial" if static_status == "completed" else static_status
    if zip_info.get("duplicate_names") or zip_info.get("suspicious_ratio_entries"):
        findings.append({
            "finding_ref": "SEC-APK-ARCHIVE-ANOMALY",
            "severity": "medium",
            "category": "integrity",
            "title": "APK archive has duplicate or unusually compressed entries",
            "description": "Duplicate entry names or extreme compression ratios can be used to confuse parsers or perform archive-bomb attacks.",
            "evidence": {
                "duplicate_names": zip_info.get("duplicate_names"),
                "suspicious_ratio_entries": zip_info.get("suspicious_ratio_entries", [])[:10],
            },
            "confidence": "medium",
            "component": "APK archive",
            "remediation": "Rebuild the APK with standard tools and verify the contents of large/duplicate entries.",
            "detection_source": "static_archive_analysis",
        })
    if zip_info.get("dex_skipped"):
        static_status = "partial" if static_status == "completed" else static_status
        findings.append({
            "finding_ref": "SEC-APK-DEX-SKIPPED",
            "severity": "medium",
            "category": "integrity",
            "title": "Some DEX files exceeded the analysis budget",
            "description": "One or more DEX files were too large to scan completely, so the static coverage is partial.",
            "evidence": {"skipped": zip_info.get("dex_skipped", [])[:10]},
            "confidence": "high",
            "component": "DEX files",
            "remediation": "If the app has unusually large DEX files, review them manually or contact MeowPack support.",
            "detection_source": "static_archive_analysis",
        })
    if dex.get("errors"):
        if static_status == "completed":
            static_status = "partial"
        findings.append({
            "finding_ref": "SEC-APK-DEX-ERRORS",
            "severity": "medium",
            "category": "integrity",
            "title": "Some DEX parsing errors occurred",
            "description": "Parts of the DEX bytecode could not be parsed, which may indicate an obfuscated, malformed or truncated package.",
            "evidence": {"errors": dex.get("errors", [])[:10], "dex_count": dex.get("dex_count", 0)},
            "confidence": "medium",
            "component": "DEX files",
            "remediation": "Rebuild the release with a standard Android/Flutter toolchain and review any bytecode tampering or protection tools.",
            "detection_source": "static_archive_analysis",
        })
    if dex.get("dex_count", 0) == 0 and archive.get("manifest_error") is None:
        if static_status == "completed":
            static_status = "partial"
        findings.append({
            "finding_ref": "SEC-APK-NO-DEX",
            "severity": "medium",
            "category": "integrity",
            "title": "No DEX bytecode was found",
            "description": "The APK does not contain classes.dex or another DEX file. A normal Android application includes bytecode; verify the archive is complete.",
            "evidence": {"dex_count": 0},
            "confidence": "medium",
            "component": "classes.dex",
            "remediation": "Rebuild the APK and confirm classes.dex is present before publishing.",
            "detection_source": "static_archive_analysis",
        })

    findings.extend(_signature_findings(signature))

    if facts:
        api_analysis, api_findings = run_api_analysis(dex, facts)
        permission_analysis, permission_findings = run_permission_analysis(facts, api_analysis, metadata)
        findings.extend(permission_findings)
        findings.extend(api_findings)
        trackers, tracker_findings, unrecognized_packages = run_tracker_detection(
            dex, facts, facts.get("package") or str(expected_package or "")
        )
        findings.extend(tracker_findings)
    else:
        api_analysis, api_findings = run_api_analysis(dex, {"permissions": []})
        findings.extend(api_findings)
        trackers, tracker_findings, unrecognized_packages = run_tracker_detection(
            dex, {"permissions": []}, str(expected_package or "")
        )
        findings.extend(tracker_findings)

    dex_strings = dex.get("strings", []) or []
    resource_strings = archive.get("resource_strings", []) or []
    secrets, secret_findings = scan_strings_for_secrets(dex_strings, resource_strings, dex.get("class_strings", {}))
    findings.extend(secret_findings)

    endpoints, endpoint_findings = extract_endpoints(
        dex_strings + resource_strings,
        policy.get("blocked_domains", []) if isinstance(policy, dict) else [],
    )
    findings.extend(endpoint_findings)

    # Deduplicate findings by deterministic reference, keeping the highest severity.
    merged: dict[str, dict[str, Any]] = {}
    for finding in findings:
        ref = str(finding.get("finding_ref"))
        current = merged.get(ref)
        if current is None or SEVERITY_RANK.get(str(finding.get("severity")), 9) < SEVERITY_RANK.get(str(current.get("severity")), 9):
            merged[ref] = finding
    final_findings = sorted(merged.values(), key=lambda item: (SEVERITY_RANK.get(str(item.get("severity")), 9), str(item.get("finding_ref"))))

    components = (facts.get("components") or {}) if facts else {}
    exported_components = [
        {"type": kind, "name": component.get("name")}
        for kind, group in components.items()
        for component in group
        if component.get("exported") and component.get("enabled", True)
    ]
    application = facts.get("application", {}) if facts else {}
    apk_info = {
        "package_name": facts.get("package") or str(expected_package or ""),
        "version_name": facts.get("version_name") or "",
        "version_code": facts.get("version_code") or 0,
        "min_sdk": facts.get("min_sdk"),
        "target_sdk": facts.get("target_sdk"),
        "permissions": facts.get("permissions", []) if facts else [],
        "architectures": (archive.get("native") or {}).get("abis", []),
        "size": len(apk_bytes),
        "sha256": "",
        "certificate_sha256": (signature.get("certificate_sha256") or [])[:5],
        "certificate_fingerprint": (signature.get("certificate_fingerprint") or [])[:5],
        "signature_present": bool(signature.get("present")),
        "signature_valid": signature.get("signature_valid"),
        "signature_schemes": signature.get("schemes") or {},
        "technologies": (archive.get("native") or {}).get("technologies", []),
        "dex_count": dex.get("dex_count", 0),
        "class_count": len(dex.get("class_names", []) or []),
        "debuggable": bool(application.get("debuggable")),
    }
    manifest_analysis = {
        "facts": facts,
        "summary": {
            "package": facts.get("package") if facts else None,
            "target_sdk": facts.get("target_sdk") if facts else None,
            "min_sdk": facts.get("min_sdk") if facts else None,
            "permission_count": len(facts.get("permissions", [])) if facts else 0,
            "declared_permission_count": len(facts.get("declared_permissions", [])) if facts else 0,
            "component_counts": {kind: len(group) for kind, group in components.items()} if facts else {},
            "exported_component_count": len(exported_components),
            "exported_components": exported_components[:100],
            "debuggable": bool(application.get("debuggable")),
            "allow_backup": bool(application.get("allow_backup")),
            "uses_cleartext_traffic": bool(application.get("uses_cleartext_traffic")),
            "accessibility_services": [
                service.get("name")
                for service in (components.get("services") or [])
                if service.get("accessibility_service")
            ],
        },
    }
    summary = {
        "static_status": static_status,
        "zip": zip_info,
        "signature_present": bool(signature.get("present")),
        "signature_valid": signature.get("signature_valid"),
        "signature_schemes": signature.get("schemes") or {},
        "technologies": apk_info["technologies"],
        "warnings": archive.get("warnings", []),
        "errors": archive.get("errors", []),
        "finding_counts": {
            severity: sum(1 for finding in final_findings if finding.get("severity") == severity)
            for severity in ("critical", "high", "medium", "low", "info")
        },
    }

    return {
        "apk_info": apk_info,
        "manifest_analysis": manifest_analysis,
        "permission_analysis": permission_analysis,
        "api_analysis": api_analysis,
        "trackers": trackers,
        "unrecognized_sdk_packages": unrecognized_packages,
        "secrets": secrets,
        "endpoints": endpoints,
        "signature": {
            "present": signature.get("present"),
            "schemes": signature.get("schemes"),
            "certificate_sha256": (signature.get("certificate_sha256") or [])[:5],
            "certificate_fingerprint": (signature.get("certificate_fingerprint") or [])[:5],
            "signature_valid": signature.get("signature_valid"),
            "verification_note": signature.get("verification_note"),
        },
        "zip": zip_info,
        "warnings": archive.get("warnings", []),
        "errors": archive.get("errors", []),
        "findings": final_findings,
        "static_status": static_status,
        "summary": summary,
    }
