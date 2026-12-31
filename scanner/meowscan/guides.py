"""Deterministic developer remediation guide generator.

Guides are derived only from verified findings. They never invent file paths or
line numbers; when a location is only known at manifest, resource or bytecode
level the guide says so explicitly.
"""

from __future__ import annotations

from typing import Any


def detect_language(technology: list[str] | None) -> str:
    tech = {str(item).lower() for item in (technology or [])}
    if "flutter" in tech:
        return "dart"
    if "react_native" in tech:
        return "generic"
    return "kotlin"


def _category_steps(finding: dict[str, Any], language: str) -> tuple[list[str], list[dict[str, str]], list[str]]:
    category = str(finding.get("category", ""))
    ref = str(finding.get("finding_ref", ""))
    is_flutter = language == "dart"
    steps: list[str] = []
    examples: list[dict[str, str]] = []
    best: list[str] = []

    if category == "hardcoded_secrets":
        steps = [
            "Treat every value listed in the evidence as exposed and revoke or rotate it in the provider console immediately.",
            "Remove the literal from source code, assets, Flutter config files and any bundled templates.",
            "Move privileged operations to a backend API that holds the real secret in secure server-side configuration.",
            "If a client key genuinely must exist (for example a restricted maps key), restrict it by package name, signing certificate SHA-256 and API scope.",
            "Invalidate old builds or tokens that may already contain the leaked value, then rebuild and resubmit.",
        ]
        if is_flutter:
            examples.append({
                "title": "Fetch runtime configuration from your backend instead of bundling it",
                "language": "dart",
                "code": "// Do not ship secrets in Dart/Flutter assets or --dart-define values.\nfinal response = await http.get(Uri.parse('https://api.example.com/config'));\n// The backend attaches the secret server-side; the app only receives public config.",
            })
        else:
            examples.append({
                "title": "Load secrets from a backend, not the APK",
                "language": "kotlin",
                "code": "// Keep server secrets out of BuildConfig and resources.\n// Call your authenticated backend and receive only the data the client needs.\nval response = httpClient.get(\"https://api.example.com/config\") // do not hardcode API keys here",
            })
        best = [
            "Store server secrets in a secret manager or CI secret store, never in the repository.",
            "Use short-lived, scoped tokens for client-to-backend authentication.",
            "Add secret scanning to CI so a leaked key blocks the pull request.",
        ]
    elif category == "permissions":
        steps = [
            "Review the permission list in the report and identify which user-visible feature requires each permission.",
            "Remove every permission that is not essential from AndroidManifest.xml / your Flutter app configuration.",
            "Request remaining dangerous permissions at the moment of use and handle denial gracefully.",
            "Explain the purpose in-app and in your privacy policy before requesting access.",
            "Rebuild the release APK and resubmit it for verification.",
        ]
        if is_flutter:
            examples.append({
                "title": "Request a permission only when the feature is used",
                "language": "dart",
                "code": "final status = await Permission.camera.request();\nif (status.isGranted) {\n  // open the camera feature\n} else {\n  // show an explanation and keep the app usable without the permission\n}",
            })
        else:
            examples.append({
                "title": "Request a runtime permission just before use",
                "language": "kotlin",
                "code": "if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {\n    requestPermissionLauncher.launch(Manifest.permission.CAMERA)\n} else {\n    openCameraFeature()\n}",
            })
        examples.append({
            "title": "Remove unnecessary permissions from the manifest",
            "language": "xml",
            "code": "<!-- <uses-permission android:name=\"android.permission.READ_SMS\" /> -->",
        })
        best = [
            "Prefer scoped APIs: photo picker, contact picker, coarse location, media store.",
            "Avoid background location unless tracking is the core disclosed feature.",
            "Do not request permissions on first launch without context.",
        ]
    elif category == "manifest":
        steps = [
            "Open AndroidManifest.xml (or the Flutter Android manifest) and locate the component or flag named in the finding.",
            "For exported components, set android:exported=\"false\" unless another app must access it; otherwise protect it with a signature-level custom permission.",
            "For debuggable builds, ensure release builds use debuggable=false.",
            "For cleartext traffic, set android:usesCleartextTraffic=\"false\" and migrate endpoints to HTTPS.",
            "Rebuild a signed release APK, publish a new GitHub Release and resubmit for verification.",
        ]
        examples.append({
            "title": "Secure an exported component",
            "language": "xml",
            "code": "<receiver\n    android:name=\".MyReceiver\"\n    android:exported=\"false\" />",
        })
        examples.append({
            "title": "Disable cleartext traffic",
            "language": "xml",
            "code": "<application\n    android:usesCleartextTraffic=\"false\"\n    android:debuggable=\"false\" />",
        })
        best = [
            "Validate every intent action, extra and deep-link parameter received by exported components.",
            "Use signature-level permissions for internal IPC.",
            "Keep accessibility services and overlays out of apps that do not genuinely need them.",
        ]
    elif category == "network_endpoints":
        steps = [
            "Locate the endpoint strings in your code, configuration, Flutter assets or embedded SDK configuration using the evidence provided.",
            "Replace http:// and ws:// URLs with https:// and wss:// endpoints that present valid certificates.",
            "Remove endpoints on the blocked-domain policy list and audit who added them.",
            "Enforce TLS with a network security configuration and avoid hardcoded IP addresses.",
            "Rebuild and resubmit the release.",
        ]
        if is_flutter:
            examples.append({
                "title": "Use HTTPS URLs",
                "language": "dart",
                "code": "final endpoint = Uri.parse('https://api.example.com/v1/data');\n// Never use http:// for production traffic.",
            })
        else:
            examples.append({
                "title": "Use HTTPS URLs",
                "language": "kotlin",
                "code": "val endpoint = \"https://api.example.com/v1/data\" // HTTPS only",
            })
        best = [
            "Do not disable certificate validation or trust user-installed CAs in release builds.",
            "Keep malware/blocklist checks in CI so an SDK cannot silently add blocked domains.",
        ]
    elif category == "api_usage":
        steps = [
            "Review the classes named in the evidence. The finding was identified at the DEX bytecode level; no source line number is available unless you inspect those classes in your project.",
            "Confirm that each sensitive API is required by a documented user-facing feature.",
            "If the API is unused (for example left in an old plugin or removed feature), delete the code or dependency.",
            "If the API is needed, keep the data local, minimise collection and obtain explicit user consent before transmitting it.",
            "For runtime code loading, remove DexClassLoader or verify downloaded plugins with a signature before loading.",
            "Rebuild and resubmit the release.",
        ]
        if is_flutter:
            examples.append({
                "title": "Keep sensitive operations user-triggered",
                "language": "dart",
                "code": "// Only read contacts/location/audio after an explicit user action\n// and only use the data for the visible feature.",
            })
        else:
            examples.append({
                "title": "Keep sensitive operations user-triggered",
                "language": "kotlin",
                "code": "// Only query contacts/location/audio after an explicit user action\n// and only use the data for the visible feature.",
            })
        best = [
            "Prefer platform pickers and scoped APIs over broad permissions.",
            "Never transmit contacts, SMS, call logs, clipboard or location without consent and disclosure.",
        ]
    elif category == "signing":
        steps = [
            "Build the release with a valid signing configuration (Flutter: configure signingConfigs in android/app/build.gradle; Android: use your release keystore).",
            "Verify the APK with apksigner before uploading it.",
            "Never share your keystore or passwords in the repository; inject them from CI secrets.",
            "Publish the signed APK as a GitHub Release asset and resubmit.",
        ]
        examples.append({
            "title": "Verify the signed release APK",
            "language": "bash",
            "code": "apksigner verify --verbose --print-certs app-release.apk",
        })
        best = ["Use APK Signature Scheme v2/v3 signing.", "Back up the release keystore securely; losing it blocks updates."]
    else:
        steps = [
            "Review the finding description and evidence in this report.",
            "Identify the component or behaviour described; no fabricated source location is provided when only bytecode or manifest evidence exists.",
            "Apply the recommended remediation.",
            "Rebuild a signed release APK and resubmit it for verification.",
        ]
        best = ["Keep dependencies updated and remove unused libraries.", "Test the release build after applying fixes."]

    return steps, examples, best


def build_remediation_guides(findings: list[dict[str, Any]], technology: list[str] | None, package_name: str = "") -> list[dict[str, Any]]:
    language = detect_language(technology)
    is_flutter = language == "dart"
    guides: list[dict[str, Any]] = []
    for finding in findings:
        severity = str(finding.get("severity", "info"))
        if severity == "info":
            continue
        steps, examples, best = _category_steps(finding, language)
        rebuild_steps = (
            [
                "Update the Flutter/Dart code and Android manifest as required.",
                "Run `flutter clean` and `flutter pub get`.",
                "Build a signed release with `flutter build apk --release` (or `flutter build appbundle --release`).",
            ]
            if is_flutter
            else [
                "Update the Android project code and manifest as required.",
                "Run `./gradlew clean`.",
                "Build a signed release with `./gradlew assembleRelease` (or `bundleRelease`).",
            ]
        )
        republish_steps = [
            "Increment the Android versionCode in your project and rebuild.",
            "Create a new GitHub Release tag with the corrected signed .apk attached (or rebuild in the MeowPack Web-to-APK Studio).",
            "Make sure the release is public and owned by your linked GitHub account.",
        ]
        resubmit_steps = [
            "Open the MeowPack developer studio with your developer account.",
            "Submit the new GitHub Release URL or publish the new studio build for the same listing.",
            "Wait for the automated verification email and review the new private report if any findings remain.",
        ]
        component = finding.get("component") or None
        level_note = (
            f"Identified at the manifest/resource level in component {component}."
            if category_is_manifest(finding)
            else (
                f"Identified at the DEX bytecode level in {component}; exact source file and line numbers cannot be determined from the APK alone."
                if component
                else "Identified from static analysis of the APK; no exact source location is available."
            )
        )
        guides.append({
            "finding_ref": str(finding.get("finding_ref")),
            "title": str(finding.get("title") or "Remediation guide"),
            "severity": severity,
            "what_detected": str(finding.get("description") or ""),
            "why_it_matters": str(finding.get("remediation") or "Resolving this finding improves the security posture of your app."),
            "affected_component": component,
            "evidence": finding.get("evidence") or {},
            "why_problematic": level_note,
            "steps": steps,
            "code_examples": examples,
            "best_practices": best,
            "rebuild_steps": rebuild_steps,
            "republish_steps": republish_steps,
            "resubmit_steps": resubmit_steps,
            "language": language,
            "source": "deterministic",
        })
    return guides


def category_is_manifest(finding: dict[str, Any]) -> bool:
    category = str(finding.get("category", ""))
    if category == "manifest":
        return True
    if category in ("hardcoded_secrets", "network_endpoints", "permissions"):
        return True
    return False
