import hashlib
import json
import struct
import unittest

from meowscan.ai import build_ai_payload, validate_ai_report
from meowscan.apk.archive import analyze_archive
from meowscan.apk.axml import parse_axml
from meowscan.apk.dex import parse_dexes
from meowscan.apk.signature import analyze_signature, extract_pkcs7_certificates, parse_apk_signing_block
from meowscan.checks.apis import run_api_analysis
from meowscan.checks.endpoints import extract_endpoints
from meowscan.checks.manifest import extract_manifest_facts, run_manifest_checks
from meowscan.checks.permissions import run_permission_analysis
from meowscan.checks.secrets import scan_strings_for_secrets
from meowscan.checks.trackers import run_tracker_detection
from meowscan.dynamic import parse_observations, run_dynamic_analysis, _dynamic_findings
from meowscan.engine import run_static_scan
from meowscan.guides import build_remediation_guides
from meowscan.risk import DEFAULT_POLICY, compute_risk_score, decide_submission, normalize_policy

from .support import build_apk, build_axml, build_dex, build_signed_apk_with_v2_block


def sample_manifest():
    return (
        "manifest",
        {"package": "com.example.demo", "versionCode": 7, "versionName": "1.2.3"},
        [
            ("uses-sdk", {"minSdkVersion": 24, "targetSdkVersion": 33}, []),
            ("uses-permission", {"name": "android.permission.INTERNET"}, []),
            ("uses-permission", {"name": "android.permission.READ_SMS"}, []),
            ("uses-permission", {"name": "android.permission.CAMERA"}, []),
            ("uses-permission", {"name": "android.permission.SYSTEM_ALERT_WINDOW"}, []),
            (
                "application",
                {"debuggable": True, "usesCleartextTraffic": True, "allowBackup": True},
                [
                    (
                        "activity",
                        {"name": ".MainActivity", "exported": True},
                        [
                            (
                                "intent-filter",
                                {},
                                [
                                    ("action", {"name": "android.intent.action.MAIN"}, []),
                                    ("category", {"name": "android.intent.category.LAUNCHER"}, []),
                                ],
                            )
                        ],
                    ),
                    (
                        "receiver",
                        {"name": ".BootReceiver", "exported": True},
                        [("intent-filter", {}, [("action", {"name": "android.intent.action.BOOT_COMPLETED"}, [])])],
                    ),
                    (
                        "service",
                        {"name": ".AccessibilityHelper", "exported": True, "permission": "android.permission.BIND_ACCESSIBILITY_SERVICE"},
                        [("intent-filter", {}, [("action", {"name": "android.accessibilityservice.AccessibilityService"}, [])])],
                    ),
                ],
            ),
        ],
    )


def sample_dex():
    return build_dex([
        {
            "name": "Lcom/example/demo/MainActivity;",
            "strings": [
                "AIzaSyA1234567890abcdefghijklmnopqrstuv",  # fake Google-style key for pattern test
                "https://api.example.com/v1/data",
                "http://insecure.example.org/upload",
                "mongodb://admin:supersecretpassword@db.prod-app.net:27017/app",
            ],
            "invokes": [
                ("Landroid/provider/ContactsContract$CommonDataKinds$Phone", "CONTENT_URI"),
                ("Landroid/telephony/SmsManager", "sendTextMessage"),
                ("Ljava/net/HttpURLConnection", "getInputStream"),
                ("Landroid/telephony/TelephonyManager", "getImei"),
                ("Landroid/content/ClipboardManager", "getPrimaryClip"),
                ("Ldalvik/system/DexClassLoader", "loadClass"),
                ("Lcom/mixpanel/android/mpmetrics/MixpanelAPI", "track"),
                ("Lcom/mixpanel/android/mpmetrics/MixpanelAPI$People", "identify"),
                ("Lcom/mixpanel/android/mpmetrics/Metrics", "log"),
            ],
        }
    ])


class AxmlDexTests(unittest.TestCase):
    def test_axml_roundtrip_and_manifest_facts(self):
        tree = parse_axml(build_axml(sample_manifest()))
        self.assertEqual(tree.name, "manifest")
        facts = extract_manifest_facts(tree)
        self.assertEqual(facts["package"], "com.example.demo")
        self.assertEqual(facts["version_code"], 7)
        self.assertEqual(facts["version_name"], "1.2.3")
        self.assertEqual(facts["min_sdk"], 24)
        self.assertEqual(facts["target_sdk"], 33)
        self.assertIn("android.permission.READ_SMS", facts["permissions"])
        self.assertTrue(facts["application"]["debuggable"])
        self.assertTrue(facts["application"]["uses_cleartext_traffic"])
        activities = facts["components"]["activities"]
        self.assertEqual(activities[0]["name"], ".MainActivity")
        self.assertTrue(activities[0]["exported"])
        receivers = facts["components"]["receivers"]
        self.assertTrue(receivers[0]["exported"])
        services = facts["components"]["services"]
        self.assertTrue(services[0]["accessibility_service"])
        findings = run_manifest_checks(facts)
        refs = {finding["finding_ref"]: finding for finding in findings}
        self.assertIn("SEC-MANIFEST-DEBUGGABLE", refs)
        self.assertIn("SEC-MANIFEST-CLEARTEXT", refs)
        self.assertIn("SEC-MANIFEST-EXPORTED-RECEIVER", refs)
        self.assertIn("SEC-MANIFEST-ACCESSIBILITY", refs)
        self.assertEqual(refs["SEC-MANIFEST-EXPORTED-RECEIVER"]["severity"], "high")

    def test_dex_invoke_and_string_extraction(self):
        parsed = parse_dexes([("classes.dex", sample_dex())])
        self.assertEqual(parsed["dex_count"], 1)
        self.assertIn("Lcom/example/demo/MainActivity;", parsed["class_names"])
        refs = parsed["class_method_refs"]["Lcom/example/demo/MainActivity;"]
        self.assertIn("Landroid/telephony/SmsManager->sendTextMessage", refs)
        self.assertIn("Ljava/net/HttpURLConnection->getInputStream", refs)
        self.assertIn("https://api.example.com/v1/data", parsed["strings"])
        self.assertEqual(parsed["errors"], [])

    def test_api_analysis_and_cooccurrence(self):
        parsed = parse_dexes([("classes.dex", sample_dex())])
        analysis, findings = run_api_analysis(parsed, {"permissions": ["android.permission.READ_SMS", "android.permission.INTERNET"]})
        self.assertTrue(analysis["categories"]["contacts"]["used"])
        self.assertTrue(analysis["categories"]["network"]["used"])
        self.assertTrue(analysis["categories"]["dynamic_code"]["used"])
        self.assertTrue(analysis["co_occurrences"])
        refs = {finding["finding_ref"] for finding in findings}
        self.assertIn("SEC-API-DYNAMIC-CODE", refs)
        self.assertIn("SEC-API-SENSITIVE-NETWORK", refs)
        self.assertIn("SEC-API-SMS-SEND", refs)
        # Observation findings must not label the app as malware.
        for finding in findings:
            self.assertNotIn("malware detected", finding["description"].lower())


class PermissionSecretEndpointTests(unittest.TestCase):
    def test_permission_analysis_context(self):
        facts = extract_manifest_facts(parse_axml(build_axml(sample_manifest())))
        analysis, findings = run_permission_analysis(
            facts,
            {"categories": {}},
            {"name": "Demo", "description": "A simple demo app", "category_slug": "tools"},
        )
        by_permission = {item["permission"]: item for item in analysis}
        self.assertTrue(by_permission["android.permission.READ_SMS"]["potentially_excessive"])
        self.assertEqual(by_permission["android.permission.SYSTEM_ALERT_WINDOW"]["risk_classification"], "critical")
        refs = {finding["finding_ref"] for finding in findings}
        self.assertIn("SEC-PERM-EXCESSIVE-SPECIAL", refs)
        # Permissions alone never produce critical findings that auto-reject.
        self.assertFalse(any(finding["severity"] == "critical" for finding in findings))

    def test_secret_detection_redacts_values(self):
        secrets, findings = scan_strings_for_secrets(
            [
                "AIzaSyA1234567890abcdefghijklmnopqrstuv",
                "mongodb://admin:supersecretpassword@db.prod-app.net:27017/app",
                "aws_secret_access_key = aB3dE6fG9hJ2kL5mN8pQ1rS4tU7vW0xY3zA6bC9d",
                "-----BEGIN PRIVATE KEY-----",
                "password: 'changeme'",
            ],
            [],
            {},
        )
        serialized = json.dumps({"secrets": secrets, "findings": findings})
        self.assertNotIn("supersecretpassword", serialized)
        self.assertNotIn("aB3dE6fG9hJ2kL5mN8pQ1rS4tU7vW0xY3zA6bC9d", serialized)
        self.assertNotIn("AIzaSyA1234567890abcdefghijklmnopqrstuv", serialized)
        self.assertNotIn("BEGIN PRIVATE KEY-----", json.dumps(secrets))
        patterns = {item["pattern"] for item in secrets}
        self.assertIn("google_api_key", patterns)
        self.assertIn("database_connection_string", patterns)
        self.assertIn("aws_secret_access_key", patterns)
        self.assertIn("private_key_block", patterns)
        self.assertNotIn("signing_keystore_password", patterns)
        refs = {finding["finding_ref"] for finding in findings}
        self.assertIn("SEC-SECRETS-CRITICAL", refs)
        self.assertIn("SEC-SECRETS-HIGH", refs)

    def test_endpoint_extraction_and_blocked_domains(self):
        endpoints, findings = extract_endpoints(
            [
                "https://api.example.com/v1/data?token=abc",
                "http://insecure.example.org/upload",
                "https://evil.example.net/payload",
                "https://www.w3.org/2000/svg",
                "wss://socket.example.com/ws",
            ],
            ["evil.example.net"],
        )
        hosts = {item["host"] for item in endpoints}
        self.assertIn("api.example.com", hosts)
        self.assertIn("insecure.example.org", hosts)
        self.assertNotIn("www.w3.org", hosts)
        refs = {finding["finding_ref"]: finding for finding in findings}
        self.assertIn("SEC-NET-BLOCKED-DOMAIN", refs)
        self.assertEqual(refs["SEC-NET-BLOCKED-DOMAIN"]["severity"], "critical")
        self.assertIn("SEC-NET-HTTP", refs)

    def test_tracker_detection_is_informational(self):
        parsed = parse_dexes([("classes.dex", sample_dex())])
        detected, findings, unrecognized = run_tracker_detection(parsed, {"permissions": ["android.permission.INTERNET"]}, "com.example.demo")
        names = {item["id"] for item in detected}
        self.assertIn("mixpanel", names)
        mixpanel = next(item for item in detected if item["id"] == "mixpanel")
        self.assertEqual(mixpanel["confidence"], "high")
        self.assertTrue(all(finding["severity"] == "info" for finding in findings))
        self.assertIsInstance(unrecognized, list)


class SignatureTests(unittest.TestCase):
    def test_v2_signing_block_certificate_extraction(self):
        cert = b"\x30\x82\x00\x20" + b"fake-certificate-bytes-for-test" * 4
        apk = build_apk(sample_manifest(), sample_dex())
        signed = build_signed_apk_with_v2_block(apk, [cert])
        block = parse_apk_signing_block(signed)
        self.assertTrue(block["v2"])
        self.assertEqual(len(block["certificates"]), 1)
        self.assertEqual(block["certificates"][0], cert)
        signature = analyze_signature(signed, None, [], lambda name: b"")
        self.assertTrue(signature["present"])
        self.assertIn(hashlib.sha256(cert).hexdigest(), signature["certificate_sha256"])
        unsigned = analyze_signature(apk, None, [], lambda name: b"")
        self.assertFalse(unsigned["present"])

    def test_pkcs7_certificate_extraction(self):
        def tlv(tag, content):
            length = len(content)
            if length < 0x80:
                length_bytes = bytes([length])
            else:
                encoded = length.to_bytes((length.bit_length() + 7) // 8, "big")
                length_bytes = bytes([0x80 | len(encoded)]) + encoded
            return bytes([tag]) + length_bytes + content

        cert = tlv(0x30, tlv(0x02, b"\x01") + tlv(0x30, b"\x05"))
        certs_set = tlv(0xA0, cert)
        signed_data = tlv(0x30, tlv(0x02, b"\x01") + tlv(0x31, b"") + tlv(0x30, b"") + certs_set)
        content_info = tlv(0x30, tlv(0x06, b"\x2a\x86\x48\x86\xf7\x0d\x01\x07\x02") + tlv(0xA0, signed_data))
        extracted = extract_pkcs7_certificates(content_info)
        self.assertEqual(extracted, [cert])


class EngineAndRiskTests(unittest.TestCase):
    def test_full_static_scan_findings_and_redaction(self):
        apk = build_apk(
            sample_manifest(),
            sample_dex(),
            {
                "assets/config.json": '{"endpoint": "http://asset.example.org/api", "note": "debug"}',
                "lib/arm64-v8a/libflutter.so": b"fake",
            },
        )
        policy = normalize_policy({"version": 2, "blocked_domains": ["evil.example.net"]})
        result = run_static_scan(apk, None, {"expected_package": "com.example.demo", "expected_version_code": 7, "metadata": {"name": "Demo", "description": "A simple demo app", "category_slug": "tools"}}, policy)
        self.assertEqual(result["apk_info"]["package_name"], "com.example.demo")
        self.assertEqual(result["apk_info"]["version_code"], 7)
        self.assertIn("flutter", result["apk_info"]["technologies"])
        self.assertEqual(result["static_status"], "completed")
        refs = {finding["finding_ref"] for finding in result["findings"]}
        self.assertIn("SEC-MANIFEST-DEBUGGABLE", refs)
        self.assertIn("SEC-PERM-EXCESSIVE-SPECIAL", refs)
        self.assertIn("SEC-API-DYNAMIC-CODE", refs)
        self.assertIn("SEC-SDK-MIXPANEL", refs)
        self.assertIn("SEC-SECRETS-HIGH", refs)
        self.assertIn("SEC-NET-HTTP", refs)
        self.assertIn("SEC-SIGN-UNSIGNED", refs)
        serialized = json.dumps(result, default=str)
        self.assertNotIn("supersecretpassword", serialized)
        self.assertNotIn("aB3dE6fG9hJ2kL5mN8pQ1rS4tU7vW0xY3zA6bC9d", serialized)
        self.assertNotIn("AIzaSyA1234567890", serialized)

    def test_package_mismatch_is_critical(self):
        apk = build_apk(sample_manifest(), sample_dex())
        result = run_static_scan(apk, None, {"expected_package": "com.other.app", "expected_version_code": 7}, DEFAULT_POLICY)
        refs = {finding["finding_ref"]: finding for finding in result["findings"]}
        self.assertEqual(refs["SEC-APK-PACKAGE-MISMATCH"]["severity"], "critical")

    def test_risk_scoring_and_decisions(self):
        policy = normalize_policy({"decision": {"require_dynamic_analysis": False, "require_signature": False}})
        state = {"status": "completed", "static_status": "completed", "dynamic_status": "skipped"}
        self.assertEqual(compute_risk_score([], policy), 0)
        score = compute_risk_score([
            {"severity": "high", "confidence": "medium"},
            {"severity": "medium", "confidence": "high"},
        ], policy)
        self.assertEqual(score, 14 + 8)
        approved = decide_submission([{"finding_ref": "SEC-X", "severity": "low", "confidence": "low"}], state, policy)
        self.assertEqual(approved["decision"], "approved")
        critical = decide_submission([{"finding_ref": "SEC-CRIT", "severity": "critical", "confidence": "high"}], state, policy)
        self.assertEqual(critical["decision"], "rejected")
        self.assertIn("SEC-CRIT", critical["blocking_finding_refs"])
        high = decide_submission([{"finding_ref": "SEC-HIGH", "severity": "high", "confidence": "medium"}], state, policy)
        self.assertEqual(high["decision"], "manual_review")
        critical_inconclusive = decide_submission(
            [{"finding_ref": "SEC-CRIT", "severity": "critical", "confidence": "high"}],
            {"status": "inconclusive", "static_status": "completed", "dynamic_status": "inconclusive"},
            policy,
        )
        self.assertEqual(critical_inconclusive["decision"], "rejected")
        failed = decide_submission([], {"status": "failed", "static_status": "failed", "dynamic_status": "skipped"}, policy)
        self.assertEqual(failed["decision"], "manual_review")
        incomplete = decide_submission([], {"status": "incomplete", "static_status": "partial", "dynamic_status": "completed"}, policy)
        self.assertEqual(incomplete["decision"], "manual_review")

    def test_risk_scoring_matches_typescript_expectations(self):
        policy = normalize_policy(None)
        # Scoring is deterministic and identical to web/server/risk.ts weights.
        findings = [
            {"severity": "critical", "confidence": "medium"},
            {"severity": "high", "confidence": "low"},
            {"severity": "medium", "confidence": "medium"},
            {"severity": "low", "confidence": "high"},
            {"severity": "info", "confidence": "high"},
        ]
        # 40*0.7 + 20*0.4 + 8*0.7 + 2*1.0 = 28 + 8 + 5.6 + 2 = 43.6 -> 44
        self.assertEqual(compute_risk_score(findings, policy), 44)

    def test_guides_never_invent_line_numbers(self):
        findings = [
            {
                "finding_ref": "SEC-API-DYNAMIC-CODE",
                "severity": "high",
                "category": "api_usage",
                "title": "Dynamic code loading API is used",
                "description": "desc",
                "evidence": {"classes": [{"class": "Lcom/example/Foo;"}]},
                "component": "Lcom/example/Foo;",
                "remediation": "remove",
            }
        ]
        guides = build_remediation_guides(findings, ["flutter"], "com.example.demo")
        self.assertEqual(len(guides), 1)
        guide = guides[0]
        self.assertEqual(guide["language"], "dart")
        self.assertIn("bytecode", guide["why_problematic"].lower())
        serialized = json.dumps(guide)
        self.assertIsNone(__import__("re").search(r"\.(?:dart|kt|java):\d+", serialized))
        self.assertTrue(guide["rebuild_steps"])
        self.assertTrue(guide["resubmit_steps"])

    def test_ai_validation_and_redaction(self):
        allowed = {"SEC-API-DYNAMIC-CODE": "high", "SEC-MANIFEST-DEBUGGABLE": "medium"}
        valid = {
            "summary": "The scanner found one dynamic code loading pattern and a debug flag.",
            "risk_assessment": "suspicious",
            "risk_summary": "Runtime code loading without a visible plugin framework needs a human check.",
            "suspicious_behaviors": [
                {
                    "behavior": "Loads executable code at runtime",
                    "reason": "The snippets reference DexClassLoader->loadClass in the app's own classes.",
                    "evidence_ref": "SEC-API-DYNAMIC-CODE",
                }
            ],
            "findings": [
                {
                    "finding_ref": "SEC-API-DYNAMIC-CODE",
                    "explanation": "The bytecode references DexClassLoader, which can load code at runtime.",
                    "developer_impact": "An attacker could replace downloaded code if it is not verified.",
                    "remediation_steps": ["Remove DexClassLoader or verify plugin signatures before loading."],
                    "code_example": {"language": "dart", "code": "// Avoid runtime code loading."},
                }
            ],
            "general_recommendations": ["Build release variants without debuggable=true."],
        }
        report, errors = validate_ai_report(valid, allowed)
        self.assertEqual(errors, [])
        self.assertEqual(report["findings"][0]["finding_ref"], "SEC-API-DYNAMIC-CODE")
        self.assertEqual(report["risk_assessment"], "suspicious")
        self.assertEqual(report["suspicious_behaviors"][0]["evidence_ref"], "SEC-API-DYNAMIC-CODE")

        # A suspicious/malicious verdict must be backed by an evidenced behaviour.
        unevidenced = json.loads(json.dumps(valid))
        unevidenced["suspicious_behaviors"] = []
        report, errors = validate_ai_report(unevidenced, allowed)
        self.assertIsNone(report)
        self.assertTrue(any("at least one" in error for error in errors))

        unknown_evidence = json.loads(json.dumps(valid))
        unknown_evidence["suspicious_behaviors"][0]["evidence_ref"] = "SEC-API-FAKE"
        report, errors = validate_ai_report(unknown_evidence, allowed)
        self.assertIsNone(report)
        self.assertTrue(any("Unknown evidence_ref" in error for error in errors))

        bad_verdict = json.loads(json.dumps(valid))
        bad_verdict["risk_assessment"] = "definitely_malware"
        report, errors = validate_ai_report(bad_verdict, allowed)
        self.assertIsNone(report)
        self.assertTrue(any("risk_assessment" in error for error in errors))

        clean = json.loads(json.dumps(valid))
        clean["risk_assessment"] = "clean"
        clean["suspicious_behaviors"] = []
        report, errors = validate_ai_report(clean, allowed)
        self.assertEqual(errors, [])
        self.assertEqual(report["suspicious_behaviors"], [])

        fabricated = json.loads(json.dumps(valid))
        fabricated["findings"][0]["explanation"] = "In MainActivity.kt:42 you use DexClassLoader."
        report, errors = validate_ai_report(fabricated, allowed)
        self.assertIsNone(report)
        self.assertTrue(any("fabricated" in error.lower() for error in errors))

        unknown_ref = json.loads(json.dumps(valid))
        unknown_ref["findings"][0]["explanation"] = "See SEC-API-FAKE for details."
        report, errors = validate_ai_report(unknown_ref, allowed)
        self.assertIsNone(report)
        self.assertTrue(any("unknown finding" in error.lower() for error in errors))

        payload = build_ai_payload(
            {
                "findings": [
                    {
                        "finding_ref": "SEC-SECRETS-HIGH",
                        "severity": "high",
                        "category": "hardcoded_secrets",
                        "title": "Secrets",
                        "description": "desc",
                        "evidence": {"items": [{"pattern": "aws", "masked_value": "AKIA…ZZ", "fingerprint": "abcdef", "source": "dex_string"}], "secret": "raw-value"},
                        "remediation": "rotate",
                    }
                ],
                "apk_info": {"package_name": "com.example.demo", "technologies": ["flutter"]},
                "endpoints": [{"url": "https://api.example.com/path?token=secret", "scheme": "https", "host": "api.example.com"}],
                "summary": {"finding_counts": {"high": 1}},
            },
            DEFAULT_POLICY,
        )
        serialized = json.dumps(payload)
        self.assertNotIn("raw-value", serialized)
        self.assertNotIn("AKIA…ZZ", serialized)
        self.assertNotIn("token=secret", serialized)


class DynamicTests(unittest.TestCase):
    def test_disabled_dynamic_is_inconclusive(self):
        result = run_dynamic_analysis("/nonexistent.apk", b"PK\x03\x04", "com.example.demo", config=None)
        # Default environment has dynamic disabled -> inconclusive, never passed.
        if result["status"] != "completed":
            self.assertEqual(result["status"], "inconclusive")
            refs = {finding["finding_ref"] for finding in result["findings"]}
            self.assertIn("SEC-DYN-INCONCLUSIVE", refs)
            self.assertIn("not proof", result["note"].lower())

    def test_proc_net_parsing_and_observations(self):
        raw = """  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 0100007F:1F90 0100007F:1F91 01 00000000:00000000 00:00000000 00000000     0        0 1
   1: 00000000:0000 08080808:0050 01 00000000:00000000 00:00000000 00000000     0        0 2
"""
        observations = parse_observations(
            "FATAL EXCEPTION: main\nRequested permission android.permission.CAMERA\nClipboard read by app\n",
            "runtime permissions:\n  android.permission.CAMERA: granted=true",
            raw,
            "",
        )
        self.assertEqual(observations["outbound_connections"][1]["remote_host"], "8.8.8.8")
        self.assertEqual(observations["outbound_connections"][1]["remote_port"], 80)
        self.assertIn("android.permission.CAMERA", observations["permissions_granted"])
        self.assertTrue(observations["crashes"])
        findings = _dynamic_findings(observations, "completed")
        refs = {finding["finding_ref"] for finding in findings}
        self.assertIn("SEC-DYN-CLEARTEXT-CONNECTION", refs)
        self.assertIn("SEC-DYN-CRASH", refs)

    def test_dynamic_completed_without_activity_has_no_suspicious_finding(self):
        findings = _dynamic_findings({}, "completed")
        self.assertEqual(findings, [])


class ArchiveTests(unittest.TestCase):
    def test_archive_bounds_and_manifest_required(self):
        apk = build_apk(sample_manifest(), sample_dex())
        analysis = analyze_archive(apk, None)
        self.assertIsNotNone(analysis["manifest_tree"])
        self.assertGreaterEqual(analysis["dex"]["dex_count"], 1)

    def test_analyze_archive_rejects_non_apk(self):
        from meowscan.apk.archive import ArchiveError

        with self.assertRaises(ArchiveError):
            analyze_archive(b"not a zip")


if __name__ == "__main__":
    unittest.main()
