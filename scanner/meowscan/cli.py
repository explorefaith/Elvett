"""Local command-line scan for development and harmless test APKs.

This runs the same deterministic static engine without Supabase and prints a
JSON summary. It never executes the APK and never prints raw secret values.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

from .engine import run_static_scan
from .guides import build_remediation_guides
from .risk import decide_submission, normalize_policy


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="meowscan", description="MeowPack APK static security scanner")
    subparsers = parser.add_subparsers(dest="command", required=True)
    scan_parser = subparsers.add_parser("scan", help="scan a local APK")
    scan_parser.add_argument("--apk", required=True, help="path to the APK file")
    scan_parser.add_argument("--metadata", help="optional JSON file with app metadata (name, description, category_slug)")
    scan_parser.add_argument("--policy", help="optional JSON file overriding the default policy")
    scan_parser.add_argument("--out", help="write the JSON report to this path instead of stdout")
    scan_parser.add_argument("--summary", action="store_true", help="print a short human-readable summary")
    args = parser.parse_args(argv)

    if args.command != "scan":
        parser.print_help()
        return 2
    apk_path = Path(args.apk)
    if not apk_path.is_file():
        print(f"APK not found: {apk_path}", file=sys.stderr)
        return 2
    apk_bytes = apk_path.read_bytes()
    metadata: dict[str, Any] = {}
    if args.metadata:
        metadata = json.loads(Path(args.metadata).read_text(encoding="utf-8"))
    policy = normalize_policy(json.loads(Path(args.policy).read_text(encoding="utf-8")) if args.policy else None)
    result = run_static_scan(apk_bytes, str(apk_path), {"metadata": metadata}, policy)
    dynamic_result = {
        "status": "skipped" if not policy["decision"]["require_dynamic_analysis"] else "inconclusive",
        "reason": "Dynamic analysis is not run by the local CLI.",
        "observations": {},
        "findings": [],
        "note": "Absence of observed suspicious runtime activity is not proof that an application is safe.",
    }
    findings = result["findings"]
    static_status = result["static_status"]
    dynamic_status = dynamic_result["status"] if dynamic_result["status"] != "skipped" else "inconclusive"
    if static_status == "failed":
        overall_status = "failed"
    elif static_status == "partial":
        overall_status = "partial"
    elif not policy["decision"]["require_dynamic_analysis"]:
        overall_status = "completed"
    else:
        overall_status = "inconclusive"
    decision_result = decide_submission(
        findings,
        {"status": overall_status, "static_status": static_status, "dynamic_status": dynamic_status},
        policy,
        signature_present=bool(result["summary"].get("signature_present")),
    )
    guides = build_remediation_guides(findings, result["apk_info"].get("technologies") or [], result["apk_info"].get("package_name") or "")
    output = {
        "sha256": hashlib.sha256(apk_bytes).hexdigest(),
        "size": len(apk_bytes),
        "policy": policy,
        "scan_status": overall_status,
        "static_status": static_status,
        "dynamic": dynamic_result,
        "risk_score": decision_result["risk_score"],
        "decision": decision_result["decision"],
        "reasons": decision_result["reasons"],
        "apk_info": result["apk_info"],
        "summary": result["summary"],
        "findings": findings,
        "permission_analysis": result["permission_analysis"],
        "api_analysis": result["api_analysis"],
        "trackers": result["trackers"],
        "secrets": result["secrets"],
        "endpoints": result["endpoints"],
        "guides": guides,
    }
    serialized = json.dumps(output, indent=2, default=str)
    if args.out:
        Path(args.out).write_text(serialized, encoding="utf-8")
    if args.summary:
        counts = result["summary"].get("finding_counts", {})
        print(f"Risk score: {decision_result['risk_score']}/100  Decision: {decision_result['decision']}")
        print(f"Status: {overall_status} (static={static_status}, dynamic={dynamic_status})")
        print("Findings: " + ", ".join(f"{key}={value}" for key, value in counts.items()))
        for finding in findings:
            print(f"- [{finding['severity'].upper()}] {finding['finding_ref']}: {finding['title']}")
        if not args.out:
            print("(use --out to save the full JSON report)")
    elif not args.out:
        print(serialized)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
