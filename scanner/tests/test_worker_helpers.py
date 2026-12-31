import os
import time
import unittest

from meowscan.ai import generate_ai_analysis
from meowscan.worker import (
    ScanTimeoutError,
    _dedupe_findings,
    _run_with_timeout,
    _summary_text,
    cleanup_expired_artifacts,
)


class FakeDB:
    def __init__(self, rows):
        self.rows = rows
        self.deleted = []
        self.updated = []

    def select(self, table, params=None):
        return list(self.rows)

    def delete_storage(self, bucket, paths):
        self.deleted.append((bucket, list(paths)))

    def update(self, table, filters, values):
        self.updated.append((table, filters, values))
        return []


class WorkerHelperTests(unittest.TestCase):
    def test_dedupe_keeps_highest_severity_per_ref(self):
        findings = [
            {"finding_ref": "SEC-A", "severity": "low"},
            {"finding_ref": "SEC-A", "severity": "high"},
            {"finding_ref": "SEC-B", "severity": "medium"},
        ]
        result = _dedupe_findings(findings)
        self.assertEqual([item["finding_ref"] for item in result], ["SEC-A", "SEC-B"])
        self.assertEqual(result[0]["severity"], "high")

    def test_summary_text_mentions_decision_score_and_dynamic(self):
        text = _summary_text(
            "manual_review",
            32,
            [{"severity": "high"}, {"severity": "medium"}],
            ["Dynamic analysis was inconclusive or unavailable."],
            "inconclusive",
        )
        self.assertIn("could not approve", text)
        self.assertIn("32/100", text)
        self.assertIn("1 high", text)
        self.assertIn("Dynamic analysis: inconclusive", text)

    def test_run_with_timeout_returns_and_times_out(self):
        self.assertEqual(_run_with_timeout(lambda: 42, 2, "test"), 42)
        with self.assertRaises(ScanTimeoutError):
            _run_with_timeout(lambda: time.sleep(2), 1, "test")

    def test_cleanup_expired_artifacts_deletes_storage_and_marks_rows(self):
        db = FakeDB([
            {"id": "a1", "storage_bucket": "verification-artifacts", "storage_path": "dev/1/source.apk"},
            {"id": "a2", "storage_bucket": "verification-artifacts", "storage_path": "dev/2/source.apk"},
        ])
        removed = cleanup_expired_artifacts(db)
        self.assertEqual(removed, 2)
        self.assertEqual(db.deleted[0][0], "verification-artifacts")
        self.assertEqual(set(db.deleted[0][1]), {"dev/1/source.apk", "dev/2/source.apk"})
        self.assertEqual(db.updated[0][0], "app_release_artifacts")
        self.assertIn("deleted_at", db.updated[0][2])

    def test_ai_falls_back_without_api_key(self):
        previous = os.environ.pop("OPENROUTER_API_KEY", None)
        try:
            result = generate_ai_analysis(object(), None, None, {"findings": [{"finding_ref": "SEC-X"}]}, {})
            self.assertIsNone(result["ai_report"])
            self.assertEqual(result["ai_report_status"], "fallback_deterministic")
        finally:
            if previous is not None:
                os.environ["OPENROUTER_API_KEY"] = previous


if __name__ == "__main__":
    unittest.main()
