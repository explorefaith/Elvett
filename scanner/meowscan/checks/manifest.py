"""AndroidManifest analysis and manifest findings."""

from __future__ import annotations

import hashlib
from typing import Any

from ..apk.axml import Element, attr_bool, attr_int, attr_str

COMPONENT_TAGS = ("activity", "activity-alias", "service", "receiver", "provider")

FOREGROUND_SERVICE_TYPES = {
    1: "dataSync",
    2: "mediaPlayback",
    4: "phoneCall",
    8: "location",
    16: "connectedDevice",
    32: "mediaProjection",
    64: "camera",
    128: "microphone",
    256: "mediaProcessing",
    512: "health",
    1024: "remoteMessaging",
    2048: "systemExempted",
    4096: "shortService",
}

SENSITIVE_FOREGROUND_TYPES = {"location", "camera", "microphone", "mediaProjection"}


def _short_hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8", errors="replace")).hexdigest()[:8]


def _parse_intent_filter(element: Element) -> dict[str, Any]:
    actions = []
    categories = []
    data = []
    for child in element.children:
        if child.name == "action":
            name = attr_str(child, "name")
            if name:
                actions.append(name)
        elif child.name == "category":
            name = attr_str(child, "name")
            if name:
                categories.append(name)
        elif child.name == "data":
            entry = {
                key: value
                for key, value in (
                    ("scheme", attr_str(child, "scheme")),
                    ("host", attr_str(child, "host")),
                    ("port", attr_str(child, "port")),
                    ("path", attr_str(child, "path")),
                    ("pathPrefix", attr_str(child, "pathPrefix")),
                    ("mimeType", attr_str(child, "mimeType")),
                )
                if value
            }
            if entry:
                data.append(entry)
    return {"actions": actions, "categories": categories, "data": data}


def _parse_meta_data(element: Element) -> list[dict[str, str]]:
    items = []
    for child in element.children:
        if child.name != "meta-data":
            continue
        name = attr_str(child, "name")
        if not name:
            continue
        entry = {"name": name}
        if "value" in child.attributes:
            entry["value"] = attr_str(child, "value")
        resource = child.attributes.get("resource")
        if resource is not None:
            entry["resource"] = str(resource)
        items.append(entry)
    return items


def _foreground_types(value: Any) -> list[str]:
    if isinstance(value, int):
        return [name for bit, name in FOREGROUND_SERVICE_TYPES.items() if value & bit]
    if isinstance(value, str):
        text = value.strip()
        if text.isdigit():
            return _foreground_types(int(text))
        if text.startswith("0x"):
            try:
                return _foreground_types(int(text, 16))
            except ValueError:
                pass
        if text:
            return [part.strip() for part in text.split("|") if part.strip()]
    return []


def _component_info(element: Element, app_permission: str, target_sdk: int) -> dict[str, Any]:
    tag = element.name
    name = attr_str(element, "name")
    intent_filters = [_parse_intent_filter(child) for child in element.children if child.name == "intent-filter"]
    has_intent_filter = bool(intent_filters)
    exported_explicit = "exported" in element.attributes
    if exported_explicit:
        exported = attr_bool(element, "exported")
    elif tag == "provider":
        exported = False
    else:
        exported = has_intent_filter
    permission = attr_str(element, "permission") or app_permission
    read_permission = attr_str(element, "readPermission")
    write_permission = attr_str(element, "writePermission")
    foreground_types = _foreground_types(element.attributes.get("foregroundServiceType"))
    meta_data = _parse_meta_data(element)
    actions = [action for intent_filter in intent_filters for action in intent_filter["actions"]]
    accessibility = False
    if tag == "service":
        if permission == "android.permission.BIND_ACCESSIBILITY_SERVICE":
            accessibility = True
        if any("accessibilityservice.AccessibilityService" in action for action in actions):
            accessibility = True
        if any(item["name"] == "android.accessibilityservice" for item in meta_data):
            accessibility = True
    return {
        "type": tag,
        "name": name,
        "exported": exported,
        "exported_explicit": exported_explicit,
        "intent_filters": intent_filters,
        "permission": permission,
        "read_permission": read_permission,
        "write_permission": write_permission,
        "grant_uri_permissions": attr_bool(element, "grantUriPermissions"),
        "foreground_service_types": foreground_types,
        "meta_data": meta_data,
        "accessibility_service": accessibility,
        "enabled": attr_bool(element, "enabled", True),
        "label": attr_str(element, "label"),
        "actions": actions,
    }


def extract_manifest_facts(tree: Element) -> dict[str, Any]:
    if tree.name != "manifest":
        # Some malformed manifests wrap the real manifest; search for a manifest child.
        found = next((element for element in tree.iter() if element.name == "manifest"), None)
        if found is not None:
            tree = found
    package = attr_str(tree, "package")
    version_code = attr_int(tree, "versionCode", 0)
    version_name = attr_str(tree, "versionName")

    min_sdk = None
    target_sdk = None
    uses_sdk = tree.find("uses-sdk")
    if uses_sdk is not None:
        min_sdk = attr_int(uses_sdk, "minSdkVersion", 0) or None
        target_sdk = attr_int(uses_sdk, "targetSdkVersion", 0) or None
        if isinstance(uses_sdk.attributes.get("minSdkVersion"), str) and not str(uses_sdk.attributes.get("minSdkVersion")).isdigit():
            min_sdk = None
        if isinstance(uses_sdk.attributes.get("targetSdkVersion"), str) and not str(uses_sdk.attributes.get("targetSdkVersion")).isdigit():
            target_sdk = None
    if target_sdk is None:
        target_sdk = min_sdk or 1

    permissions: list[str] = []
    for child in tree.children:
        if child.name in ("uses-permission", "uses-permission-sdk-23", "uses-permission-sdk-m"):
            name = attr_str(child, "name")
            if name and name not in permissions:
                permissions.append(name)

    declared_permissions = []
    for child in tree.find_children("permission"):
        name = attr_str(child, "name")
        if name:
            declared_permissions.append({
                "name": name,
                "protection_level": attr_int(child, "protectionLevel", 0),
            })

    uses_features = []
    for child in tree.find_children("uses-feature"):
        name = attr_str(child, "name")
        if name:
            uses_features.append({
                "name": name,
                "required": attr_bool(child, "required", True),
                "gl_es_version": attr_int(child, "glEsVersion", 0) or None,
            })

    application = tree.find("application")
    app_permission = ""
    app_facts: dict[str, Any] = {}
    components_out: dict[str, list[dict[str, Any]]] = {
        "activities": [],
        "services": [],
        "receivers": [],
        "providers": [],
    }
    key_by_tag = {
        "activity": "activities",
        "activity-alias": "activities",
        "service": "services",
        "receiver": "receivers",
        "provider": "providers",
    }
    if application is not None:
        app_permission = attr_str(application, "permission")
        app_facts = {
            "name": attr_str(application, "name"),
            "label": attr_str(application, "label"),
            "permission": app_permission,
            "debuggable": attr_bool(application, "debuggable"),
            "allow_backup": attr_bool(application, "allowBackup", True),
            "uses_cleartext_traffic": attr_bool(application, "usesCleartextTraffic", target_sdk < 28),
            "uses_cleartext_traffic_explicit": "usesCleartextTraffic" in application.attributes,
            "network_security_config": attr_str(application, "networkSecurityConfig"),
            "full_backup_content": attr_str(application, "fullBackupContent"),
            "data_extraction_rules": attr_str(application, "dataExtractionRules"),
            "request_legacy_external_storage": attr_bool(application, "requestLegacyExternalStorage"),
            "extract_native_libs": attr_bool(application, "extractNativeLibs", True),
            "test_only": attr_bool(application, "testOnly"),
        }
        for child in application.children:
            key = key_by_tag.get(child.name)
            if key:
                components_out[key].append(_component_info(child, app_permission, target_sdk))

    return {
        "package": package,
        "version_code": version_code,
        "version_name": version_name,
        "min_sdk": min_sdk,
        "target_sdk": target_sdk,
        "permissions": permissions,
        "declared_permissions": declared_permissions,
        "uses_features": uses_features,
        "application": app_facts,
        "components": components_out,
    }


def _finding(
    ref: str,
    severity: str,
    title: str,
    description: str,
    evidence: dict[str, Any],
    *,
    confidence: str = "high",
    component: str | None = None,
    remediation: str = "",
) -> dict[str, Any]:
    return {
        "finding_ref": ref,
        "severity": severity,
        "category": "manifest",
        "title": title,
        "description": description,
        "evidence": evidence,
        "confidence": confidence,
        "component": component,
        "remediation": remediation,
        "detection_source": "static_manifest",
    }


def run_manifest_checks(facts: dict[str, Any]) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    app = facts.get("application", {})
    target_sdk = int(facts.get("target_sdk") or 1)

    if facts.get("version_code", 0) <= 0:
        findings.append(_finding(
            "SEC-MANIFEST-VERSION",
            "medium",
            "Manifest has an invalid version code",
            "The manifest does not declare a positive versionCode, which prevents reliable updates and release tracking.",
            {"version_code": facts.get("version_code")},
            remediation="Set a positive integer versionCode (and increment it for every release) in your Android or Flutter build configuration.",
        ))

    if app.get("debuggable"):
        findings.append(_finding(
            "SEC-MANIFEST-DEBUGGABLE",
            "medium",
            "Application is marked debuggable",
            "android:debuggable=\"true\" lets anyone with ADB access attach a debugger, inspect memory and modify app behaviour.",
            {"attribute": "android:debuggable", "value": True},
            remediation="Remove android:debuggable=\"true\" (or build with debuggable=false) in every release build.",
        ))

    if app.get("allow_backup") and not app.get("data_extraction_rules") and not app.get("full_backup_content"):
        findings.append(_finding(
            "SEC-MANIFEST-BACKUP",
            "low",
            "Application backup is enabled without rules",
            "android:allowBackup=\"true\" allows app data to be copied through Android backup mechanisms. Consider disabling backup or restricting it with backup rules for sensitive data.",
            {"attribute": "android:allowBackup", "value": True},
            confidence="medium",
            remediation="Set android:allowBackup=\"false\" or provide android:fullBackupContent / android:dataExtractionRules that exclude credentials and personal data.",
        ))

    if app.get("uses_cleartext_traffic"):
        if app.get("uses_cleartext_traffic_explicit"):
            findings.append(_finding(
                "SEC-MANIFEST-CLEARTEXT",
                "medium",
                "Cleartext network traffic is allowed",
                "android:usesCleartextTraffic=\"true\" permits unencrypted HTTP connections, exposing data to interception.",
                {"attribute": "android:usesCleartextTraffic", "value": True},
                remediation="Remove usesCleartextTraffic=\"true\" and migrate all endpoints to HTTPS. Use a network security config to restrict exceptions only to local development hosts.",
            ))
        elif target_sdk < 28:
            findings.append(_finding(
                "SEC-MANIFEST-CLEARTEXT-DEFAULT",
                "low",
                "Cleartext traffic is permitted by default",
                f"With targetSdkVersion {target_sdk} (< 28), Android allows cleartext HTTP unless explicitly disabled.",
                {"target_sdk": target_sdk, "attribute": "android:usesCleartextTraffic", "default": True},
                remediation="Raise targetSdkVersion to 28+ and set android:usesCleartextTraffic=\"false\" or use a network security config.",
            ))

    if app.get("request_legacy_external_storage"):
        findings.append(_finding(
            "SEC-MANIFEST-LEGACY-STORAGE",
            "low",
            "Legacy external storage is requested",
            "android:requestLegacyExternalStorage=\"true\" opts out of scoped storage and broadens file access on Android 10.",
            {"attribute": "android:requestLegacyExternalStorage", "value": True},
            remediation="Migrate to scoped storage and remove requestLegacyExternalStorage.",
        ))

    if app.get("network_security_config"):
        findings.append(_finding(
            "SEC-MANIFEST-NETWORK-CONFIG",
            "info",
            "Custom network security configuration is present",
            "The app declares a networkSecurityConfig resource. Review it to ensure cleartext exceptions and user-installed CA trust are limited.",
            {"attribute": "android:networkSecurityConfig", "value": app.get("network_security_config")},
            confidence="low",
            remediation="Restrict cleartextTrafficPermitted to specific development domains and keep trust-anchors at system defaults for release builds.",
        ))

    # Exported components, grouped per type to keep risk scoring meaningful.
    components = facts.get("components", {})
    providers = [c for c in components.get("providers", []) if c.get("enabled", True) and c.get("exported")]
    unprotected_providers = [c for c in providers if not (c.get("permission") or c.get("read_permission") or c.get("write_permission"))]
    if unprotected_providers:
        findings.append(_finding(
            "SEC-MANIFEST-EXPORTED-PROVIDER",
            "high",
            "Unprotected exported content provider",
            "One or more content providers are exported without a permission. Other installed apps may query or modify their data.",
            {
                "providers": [
                    {"name": c["name"], "permission": c.get("permission"), "read": c.get("read_permission"), "write": c.get("write_permission"), "grant_uri_permissions": c.get("grant_uri_permissions")}
                    for c in unprotected_providers[:20]
                ],
                "count": len(unprotected_providers),
            },
            component=unprotected_providers[0].get("name"),
            remediation="Set android:exported=\"false\" unless another app must access the provider, or protect it with a signature-level custom permission and restrict grantUriPermissions.",
        ))
    protected_providers = [c for c in providers if c not in unprotected_providers]
    if protected_providers:
        findings.append(_finding(
            "SEC-MANIFEST-EXPORTED-PROVIDER-PROTECTED",
            "info",
            "Exported content provider protected by permission",
            "Exported content providers declare a permission. Verify it uses protectionLevel signature for internal access.",
            {"providers": [{"name": c["name"], "permission": c.get("permission"), "read": c.get("read_permission"), "write": c.get("write_permission")} for c in protected_providers[:20]]},
            confidence="medium",
            remediation="Use a signature-level permission (protectionLevel=\"signature\") or set exported=\"false\".",
        ))

    receivers = [c for c in components.get("receivers", []) if c.get("enabled", True) and c.get("exported")]
    unprotected_receivers = [c for c in receivers if not c.get("permission")]
    if unprotected_receivers:
        findings.append(_finding(
            "SEC-MANIFEST-EXPORTED-RECEIVER",
            "high",
            "Unprotected exported broadcast receiver",
            "One or more broadcast receivers are exported without a permission, allowing other apps to invoke them with arbitrary intents.",
            {
                "receivers": [{"name": c["name"], "actions": c.get("actions", []), "intent_filter_count": len(c.get("intent_filters", []))} for c in unprotected_receivers[:20]],
                "count": len(unprotected_receivers),
            },
            component=unprotected_receivers[0].get("name"),
            remediation="Set android:exported=\"false\" for receivers that only handle internal broadcasts, or require a signature-level permission. Validate all intent extras and actions.",
        ))

    services_exported = [c for c in components.get("services", []) if c.get("enabled", True) and c.get("exported")]
    unprotected_services = [c for c in services_exported if not c.get("permission") and not c.get("accessibility_service")]
    if unprotected_services:
        findings.append(_finding(
            "SEC-MANIFEST-EXPORTED-SERVICE",
            "high",
            "Unprotected exported service",
            "One or more services are exported without a permission, so other apps may start or bind to them.",
            {
                "services": [{"name": c["name"], "actions": c.get("actions", []), "foreground_service_types": c.get("foreground_service_types", [])} for c in unprotected_services[:20]],
                "count": len(unprotected_services),
            },
            component=unprotected_services[0].get("name"),
            remediation="Set android:exported=\"false\" unless another app must bind to the service, or protect it with a custom signature permission.",
        ))

    activities = [c for c in components.get("activities", []) if c.get("enabled", True) and c.get("exported")]
    unprotected_activities = [c for c in activities if not c.get("permission")]
    if unprotected_activities:
        findings.append(_finding(
            "SEC-MANIFEST-EXPORTED-ACTIVITY",
            "medium",
            "Exported activity reachable by other apps",
            "One or more activities are exported without a permission. Exported activities can be launched by any installed app and may expose private screens or deep-link parameters.",
            {
                "activities": [{"name": c["name"], "actions": c.get("actions", []), "explicit": c.get("exported_explicit")} for c in unprotected_activities[:20]],
                "count": len(unprotected_activities),
            },
            confidence="medium",
            component=unprotected_activities[0].get("name"),
            remediation="Set android:exported=\"false\" unless the activity is a required launcher or deep-link entry, and validate all incoming intent data and caller identity.",
        ))

    accessibility_services = [c for c in components.get("services", []) if c.get("accessibility_service")]
    if accessibility_services:
        findings.append(_finding(
            "SEC-MANIFEST-ACCESSIBILITY",
            "high",
            "Accessibility service is declared",
            "The app declares an accessibility service. Accessibility APIs can read screen content and perform actions in other apps, so they are a high-risk capability requiring strong justification and user disclosure.",
            {
                "services": [{"name": c["name"], "actions": c.get("actions", []), "permission": c.get("permission")} for c in accessibility_services[:10]],
            },
            component=accessibility_services[0].get("name"),
            remediation="Remove the accessibility service unless it is the core accessibility feature. Explain the capability in-app, never use it to read credentials or automate other apps, and restrict it to the minimum events.",
        ))

    sensitive_foreground = [
        c for c in components.get("services", [])
        if c.get("enabled", True) and any(t in SENSITIVE_FOREGROUND_TYPES for t in c.get("foreground_service_types", []))
    ]
    if sensitive_foreground:
        findings.append(_finding(
            "SEC-MANIFEST-FOREGROUND-SERVICE",
            "medium",
            "Foreground service uses a sensitive capability",
            "A foreground service declares camera, microphone, location or mediaProjection types. Confirm the service only runs for an active user-visible feature.",
            {
                "services": [{"name": c["name"], "types": c.get("foreground_service_types")} for c in sensitive_foreground[:20]],
            },
            confidence="medium",
            component=sensitive_foreground[0].get("name"),
            remediation="Restrict foreground service types to the narrowest needed value, start the service only from user actions, and stop it when the task completes.",
        ))

    if facts.get("declared_permissions"):
        normal = [p for p in facts["declared_permissions"] if p.get("protection_level", 0) in (0, 1)]
        exported_using_normal = []
        for group in components.values():
            for component in group:
                if component.get("exported") and component.get("permission") in {p["name"] for p in normal}:
                    exported_using_normal.append({"component": component.get("name"), "permission": component.get("permission")})
        if exported_using_normal:
            findings.append(_finding(
                "SEC-MANIFEST-WEAK-PERMISSION",
                "medium",
                "Exported component uses a normal-protection permission",
                "A custom permission with protectionLevel normal/0 does not restrict access meaningfully; any app can request it.",
                {"components": exported_using_normal[:20]},
                confidence="medium",
                remediation="Use protectionLevel=\"signature\" for custom permissions protecting internal components.",
            ))

    return findings
