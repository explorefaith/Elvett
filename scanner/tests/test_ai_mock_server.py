import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

from meowscan.ai import generate_ai_analysis
from meowscan.risk import normalize_policy


class MockProvider(BaseHTTPRequestHandler):
    """OpenAI-compatible endpoint: records requests and answers with a callable."""

    handler = staticmethod(lambda request: {"status": 200, "body": {}})
    requests = []

    def log_message(self, format, *args):
        return

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length)
        request = {
            "path": self.path,
            "headers": {key.lower(): value for key, value in self.headers.items()},
            "body": json.loads(raw.decode("utf-8") or "{}"),
        }
        type(self).requests.append(request)
        response = type(self).handler(request)
        body = json.dumps(response.get("body", {})).encode("utf-8")
        self.send_response(response.get("status", 200))
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def completion_content(report: dict, model: str = "mock/model") -> dict:
    return {
        "model": model,
        "choices": [{"message": {"content": json.dumps(report)}}],
        "usage": {"prompt_tokens": 120, "completion_tokens": 80, "total_tokens": 200, "cost": 0.00042},
    }


def echo_model(report: dict):
    """Handler that answers with ``report`` under whatever model was requested."""
    return lambda request: {"status": 200, "body": completion_content(report, request["body"]["model"])}


def valid_report(risk_assessment="clean", behaviors=None) -> dict:
    return {
        "summary": "The app references runtime code loading; review whether it is needed.",
        "risk_assessment": risk_assessment,
        "risk_summary": "Runtime code loading is referenced by the app's own classes.",
        "suspicious_behaviors": behaviors or [],
        "findings": [{
            "finding_ref": "SEC-API-DYNAMIC-CODE",
            "explanation": "DexClassLoader is used in the bytecode, which can load code at runtime.",
            "developer_impact": "Unverified downloaded code could change app behaviour.",
            "remediation_steps": ["Remove DexClassLoader or verify downloaded plugin signatures."],
            "code_example": {"language": "dart", "code": "// Avoid runtime DEX loading in Flutter apps."},
        }],
        "general_recommendations": ["Re-test the release after removing dynamic loading."],
    }


SUSPICIOUS_BEHAVIOR = [{
    "behavior": "Loads executable code at runtime",
    "reason": "The snippets show DexClassLoader->loadClass referenced from the app package.",
    "evidence_ref": "SEC-API-DYNAMIC-CODE",
}]


class FakeAIStore:
    """Minimal stand-in for SupabaseDB: usage log, response cache and RPC."""

    def __init__(self, rpc_rows=None, rpc_error=None):
        self.usage = []
        self.cache = {}
        self.rpc_rows = rpc_rows
        self.rpc_error = rpc_error
        self.rpc_calls = []

    def rpc(self, name, params):
        self.rpc_calls.append((name, params))
        if self.rpc_error:
            raise self.rpc_error
        return self.rpc_rows if self.rpc_rows is not None else []

    def select(self, table, params=None):
        return []

    def maybe_single(self, table, params):
        key = str((params or {}).get("input_hash", "")).replace("eq.", "")
        if table == "ai_response_cache" and key in self.cache:
            return {"input_hash": key, "model": "mock/model", "response": self.cache[key]}
        return None

    def insert(self, table, rows):
        self.usage.append(rows)
        return []

    def upsert(self, table, rows, on_conflict):
        if table == "ai_response_cache":
            self.cache[rows["input_hash"]] = rows["response"]
        return []


class SecondProvider(MockProvider):
    requests = []


class ProviderServer:
    def __init__(self, handler_class=MockProvider):
        self.server = HTTPServer(("127.0.0.1", 0), handler_class)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    @property
    def base_url(self):
        return f"http://127.0.0.1:{self.port}/v1"

    def close(self):
        self.server.shutdown()
        self.server.server_close()


class AIIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ProviderServer()

    @classmethod
    def tearDownClass(cls):
        cls.server.close()

    def scan_data(self):
        return {
            "findings": [
                {
                    "finding_ref": "SEC-API-DYNAMIC-CODE",
                    "severity": "high",
                    "category": "api_usage",
                    "title": "Dynamic code loading API is used",
                    "description": "DexClassLoader is referenced.",
                    "component": "Lcom/example/Foo;",
                    "confidence": "medium",
                    "detection_source": "static_dex_analysis",
                    "remediation": "Remove DexClassLoader.",
                    "evidence": {"references": [{"class": "Lcom/example/Foo;", "methods": ["Ldalvik/system/DexClassLoader->loadClass"]}]},
                }
            ],
            "apk_info": {"package_name": "com.example.demo", "technologies": ["flutter"], "signature_present": True},
            "summary": {"finding_counts": {"high": 1}},
            "api_analysis": {
                "categories": {
                    "dynamic_code": {
                        "id": "dynamic_code",
                        "label": "Dynamic code loading",
                        "sensitivity": "high",
                        "used": True,
                        "references": [{"class": "Lcom/example/Foo;", "methods": ["Ldalvik/system/DexClassLoader->loadClass"]}],
                        "string_hits": ["dalvik.system.DexClassLoader"],
                        "matched_classes": ["Lcom/example/Foo;"],
                    },
                    "sms": {"id": "sms", "label": "SMS", "used": False, "references": [], "string_hits": []},
                },
                "co_occurrences": [{"class": "Lcom/example/Foo;", "sensitive_categories": ["dynamic_code"]}],
            },
            "permission_analysis": [],
            "trackers": [],
            "endpoints": [],
            "dynamic_analysis": {"status": "inconclusive", "reason": "disabled", "observations": {}},
            "risk_score": 14,
            "decision": "manual_review",
            "static_status": "completed",
        }

    def setUp(self):
        self.env_keys = (
            "OPENROUTER_API_KEY", "OPENROUTER_BASE_URL", "OPENROUTER_MODEL",
            "OPENROUTER_FALLBACK_MODELS", "OPENROUTER_DAILY_LIMIT", "OPENROUTER_TIMEOUT_SECONDS",
            "AI_PROVIDER_ENCRYPTION_KEY", "VERIFICATION_INTERNAL_SECRET",
        )
        self.env_backup = {key: os.environ.get(key) for key in self.env_keys}
        os.environ["OPENROUTER_API_KEY"] = "env-key"
        os.environ["OPENROUTER_BASE_URL"] = self.server.base_url
        os.environ["OPENROUTER_MODEL"] = "mock/model"
        os.environ["OPENROUTER_FALLBACK_MODELS"] = ""
        os.environ["OPENROUTER_DAILY_LIMIT"] = "100"
        for key in ("AI_PROVIDER_ENCRYPTION_KEY", "VERIFICATION_INTERNAL_SECRET"):
            os.environ.pop(key, None)
        MockProvider.requests = []
        MockProvider.handler = staticmethod(echo_model(valid_report()))

    def tearDown(self):
        for key, value in self.env_backup.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value

    def use_env_provider(self):
        # Admin providers come from the DB; without a secret the env fallback is used.
        return FakeAIStore()

    def test_valid_ai_response_is_validated_logged_and_cached(self):
        store = self.use_env_provider()
        result = generate_ai_analysis(store, "sub-1", "scan-1", self.scan_data(), normalize_policy(None))
        self.assertEqual(result["ai_report_status"], "validated")
        self.assertEqual(result["model"], "mock/model")
        self.assertEqual(result["ai_report"]["findings"][0]["finding_ref"], "SEC-API-DYNAMIC-CODE")
        self.assertEqual(result["risk_assessment"], "clean")
        self.assertEqual(len(store.usage), 1)
        usage = store.usage[0]
        self.assertEqual(usage["status"], "success")
        self.assertEqual(usage["total_tokens"], 200)
        self.assertEqual(usage["prompt_tokens"], 120)
        self.assertAlmostEqual(float(usage["cost_usd"]), 0.00042)
        self.assertEqual(len(store.cache), 1)

        # The outbound payload carries the suspicious code snippets, never raw secrets.
        sent = MockProvider.requests[0]["body"]["messages"][1]["content"]
        payload = json.loads(sent)
        self.assertEqual(payload["schema_version"], "2")
        self.assertEqual(payload["suspicious_code_snippets"][0]["class_references"][0]["class"], "Lcom/example/Foo;")

        # Second call uses the cache and logs a cached usage event.
        result2 = generate_ai_analysis(store, "sub-1", "scan-1", self.scan_data(), normalize_policy(None))
        self.assertEqual(result2["ai_report_status"], "validated")
        self.assertEqual(len(store.usage), 2)
        self.assertEqual(store.usage[1]["status"], "cached")
        self.assertTrue(store.usage[1]["cache_hit"])

    def test_fabricated_location_rejected_and_falls_back(self):
        fabricated = valid_report("clean")
        fabricated["summary"] = "In MainActivity.kt:42 the app loads code."
        fabricated["findings"][0]["explanation"] = "At MainActivity.kt:42 DexClassLoader is used."
        MockProvider.handler = staticmethod(lambda request: {"status": 200, "body": completion_content(fabricated)})
        store = self.use_env_provider()
        result = generate_ai_analysis(store, "sub-2", "scan-2", self.scan_data(), normalize_policy(None))
        self.assertIsNone(result["ai_report"])
        self.assertEqual(result["ai_report_status"], "fallback_deterministic")
        self.assertIn("fabricated", result["error"].lower())
        self.assertTrue(all(row["status"] == "failed" for row in store.usage))

    def test_suspicious_verdict_is_preserved_for_manual_review_routing(self):
        MockProvider.handler = staticmethod(echo_model(valid_report("suspicious", SUSPICIOUS_BEHAVIOR)))
        result = generate_ai_analysis(self.use_env_provider(), "sub-3", "scan-3", self.scan_data(), normalize_policy(None))
        self.assertEqual(result["ai_report_status"], "validated")
        self.assertEqual(result["risk_assessment"], "suspicious")
        self.assertEqual(result["ai_report"]["suspicious_behaviors"][0]["evidence_ref"], "SEC-API-DYNAMIC-CODE")

    def test_unevidenced_suspicious_verdict_is_rejected(self):
        MockProvider.handler = staticmethod(echo_model(valid_report("malicious", [])))
        result = generate_ai_analysis(self.use_env_provider(), "sub-4", "scan-4", self.scan_data(), normalize_policy(None))
        self.assertIsNone(result["ai_report"])
        self.assertEqual(result["ai_report_status"], "fallback_deterministic")
        self.assertIn("evidenced suspicious_behavior", result["error"])

    def test_admin_providers_override_env_with_key_model_and_headers(self):
        # The DB RPC returns enabled providers ordered by priority; the disabled
        # lowest-priority row must never be contacted.
        store = FakeAIStore(rpc_rows=[
            {"id": "p-1", "name": "Admin One", "base_url": self.server.base_url, "model_id": "admin/model-1",
             "api_key": "admin-key-1", "enabled": True, "priority": 10, "extra_headers": {"X-Custom": "yes"},
             "timeout_seconds": 20},
            {"id": "p-2", "name": "Backup", "base_url": "http://127.0.0.1:9/v1", "model_id": "backup/model",
             "api_key": "admin-key-2", "enabled": True, "priority": 50, "extra_headers": {}, "timeout_seconds": 30},
        ])
        os.environ["VERIFICATION_INTERNAL_SECRET"] = "internal-secret-value"
        result = generate_ai_analysis(store, "sub-5", "scan-5", self.scan_data(), normalize_policy(None))
        self.assertEqual(store.rpc_calls[0][0], "list_ai_providers")
        self.assertEqual(store.rpc_calls[0][1], {"p_secret": "internal-secret-value", "p_include_key": True})
        self.assertEqual(result["ai_report_status"], "validated")
        self.assertEqual(result["provider"], "Admin One")
        self.assertEqual(result["model"], "admin/model-1")
        self.assertEqual(len(MockProvider.requests), 1)
        request = MockProvider.requests[0]
        self.assertEqual(request["path"], "/v1/chat/completions")
        self.assertEqual(request["headers"]["authorization"], "Bearer admin-key-1")
        self.assertEqual(request["headers"]["x-custom"], "yes")
        self.assertEqual(request["body"]["model"], "admin/model-1")

    def test_admin_provider_failure_falls_through_to_next_admin_provider(self):
        MockProvider.handler = staticmethod(lambda request: {"status": 500, "body": {"error": "upstream"}})
        SecondProvider.handler = staticmethod(echo_model(valid_report()))
        second = ProviderServer(SecondProvider)
        try:
            store = FakeAIStore(rpc_rows=[
                {"id": "p-1", "name": "Broken", "base_url": self.server.base_url, "model_id": "broken/model",
                 "api_key": "k1", "enabled": True, "priority": 10, "extra_headers": {}, "timeout_seconds": 20},
                {"id": "p-2", "name": "Working", "base_url": second.base_url, "model_id": "working/model",
                 "api_key": "k2", "enabled": True, "priority": 20, "extra_headers": {}, "timeout_seconds": 20},
            ])
            os.environ["AI_PROVIDER_ENCRYPTION_KEY"] = "provider-secret"
            result = generate_ai_analysis(store, "sub-6", "scan-6", self.scan_data(), normalize_policy(None))
            self.assertEqual(result["ai_report_status"], "validated")
            self.assertEqual(result["provider"], "Working")
            statuses = [(row["provider"], row["status"]) for row in store.usage]
            self.assertEqual(statuses[0], ("Broken", "failed"))
            self.assertEqual(statuses[-1], ("Working", "success"))
            self.assertEqual(len(MockProvider.requests), 2)  # retried once, then moved on
            self.assertEqual(SecondProvider.requests[0]["headers"]["authorization"], "Bearer k2")
        finally:
            second.close()

    def test_db_provider_errors_fall_back_to_env_provider(self):
        store = FakeAIStore(rpc_error=RuntimeError("PostgREST down"))
        os.environ["VERIFICATION_INTERNAL_SECRET"] = "internal-secret-value"
        result = generate_ai_analysis(store, "sub-7", "scan-7", self.scan_data(), normalize_policy(None))
        self.assertEqual(result["ai_report_status"], "validated")
        self.assertEqual(result["provider"], "openrouter")
        self.assertEqual(MockProvider.requests[0]["headers"]["authorization"], "Bearer env-key")

    def test_no_provider_configured_is_deterministic_fallback(self):
        previous = os.environ.pop("OPENROUTER_API_KEY", None)
        try:
            result = generate_ai_analysis(self.use_env_provider(), "sub-8", None, self.scan_data(), normalize_policy(None))
            self.assertIsNone(result["ai_report"])
            self.assertEqual(result["ai_report_status"], "fallback_deterministic")
        finally:
            if previous is not None:
                os.environ["OPENROUTER_API_KEY"] = previous


if __name__ == "__main__":
    unittest.main()
