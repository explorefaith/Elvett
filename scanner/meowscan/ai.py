"""OpenAI-compatible AI integration for advisory explanation and suspicious-code review.

Providers are configured by administrators in ``ai_provider_config`` (multiple
OpenAI-compatible base URLs, API keys and model IDs with priority/fallback).
Only sanitized structured findings and suspicious code/evidence snippets are
sent — never the APK binary, raw secrets or personal data. AI output is treated
as untrusted: it is schema-validated, checked for fabricated locations or
unknown finding references, cached, and stored separately from raw scanner
results.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlsplit

from .checks.secrets import redact_secrets
from .db import DBError, SupabaseDB

DEFAULT_OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
AI_SCHEMA_VERSION = "2"
FINDING_REF_RE = re.compile(r"\bSEC-[A-Z0-9][A-Z0-9_-]{2,}\b")
FABRICATED_LOCATION_RE = re.compile(
    r"(?:\.(?:kt|kts|java|dart|xml|gradle|json|js|ts|mjs)):\d+|\bline\s+\d+\b",
    re.IGNORECASE,
)
DEFAULT_MODELS = [
    "meta-llama/llama-3.3-70b-instruct:free",
    "google/gemma-3-27b-it:free",
    "mistralai/mistral-small-3.2-24b-instruct:free",
]
BLOCKED_AI_KEYS = {
    "masked_value", "secret", "raw", "value", "token", "password", "api_key", "private_key",
    "email", "developer_email", "storage_path", "path", "file_path", "source_url", "url",
}
BLOCKED_AI_KEY_FRAGMENTS = ("secret", "password", "token", "credential", "private")
RISK_ASSESSMENTS = ("clean", "suspicious", "malicious", "inconclusive")


def _sanitize_value(value: Any, depth: int = 0) -> Any:
    if depth > 5:
        return "[truncated]"
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, str):
        return redact_secrets(value)[:600]
    if isinstance(value, list):
        return [_sanitize_value(item, depth + 1) for item in value[:25]]
    if isinstance(value, dict):
        output: dict[str, Any] = {}
        count = 0
        for key, item in value.items():
            if count >= 30:
                break
            lowered = str(key).lower()
            if lowered in BLOCKED_AI_KEYS or any(fragment in lowered for fragment in BLOCKED_AI_KEY_FRAGMENTS):
                continue
            output[str(key)] = _sanitize_value(item, depth + 1)
            count += 1
        return output
    return None


def _safe_url(url: str) -> str:
    try:
        parts = urlsplit(url)
        if parts.scheme and parts.hostname:
            port = f":{parts.port}" if parts.port else ""
            return f"{parts.scheme}://{parts.hostname}{port}"
    except Exception:
        pass
    return "[invalid-url]"


def _clean(text: Any, limit: int) -> str:
    """Secret-scrubbed, length-capped text for the outbound AI payload."""
    return redact_secrets(str(text or ""))[:limit]


def _build_suspicious_snippets(scan_data: dict[str, Any]) -> list[dict[str, Any]]:
    snippets: list[dict[str, Any]] = []
    api = scan_data.get("api_analysis") if isinstance(scan_data.get("api_analysis"), dict) else {}
    categories = api.get("categories") if isinstance(api.get("categories"), dict) else {}
    for cid, entry in list(categories.items())[:20]:
        if not isinstance(entry, dict) or not entry.get("used"):
            continue
        refs = []
        for ref in (entry.get("references") or [])[:6]:
            if not isinstance(ref, dict):
                continue
            methods = [_clean(method, 220) for method in (ref.get("methods") or [])[:8] if method]
            if methods:
                refs.append({"class": _clean(ref.get("class"), 200), "methods": methods})
        strings = [_clean(item, 200) for item in (entry.get("string_hits") or [])[:6] if isinstance(item, str)]
        matched_classes = [_clean(item, 200) for item in (entry.get("matched_classes") or [])[:6] if isinstance(item, str)]
        if refs or strings or matched_classes:
            snippets.append({
                "category": cid,
                "label": entry.get("label"),
                "sensitivity": entry.get("sensitivity"),
                "class_references": refs,
                "matched_classes": matched_classes,
                "strings": strings,
            })
    for occurrence in (api.get("co_occurrences") or [])[:20]:
        if isinstance(occurrence, dict):
            snippets.append({
                "category": "co_occurrence",
                "class": _clean(occurrence.get("class"), 200),
                "sensitive_categories": [str(item) for item in (occurrence.get("sensitive_categories") or [])[:10]],
            })
    manifest = scan_data.get("manifest_analysis") if isinstance(scan_data.get("manifest_analysis"), dict) else {}
    manifest_summary = manifest.get("summary") if isinstance(manifest.get("summary"), dict) else {}
    for component in (manifest_summary.get("exported_components") or [])[:30]:
        if isinstance(component, dict):
            snippets.append({
                "category": "exported_component",
                "type": component.get("type"),
                "name": _clean(component.get("name"), 200),
            })
    return snippets[:90]


def build_ai_payload(scan_data: dict[str, Any], policy: dict[str, Any]) -> dict[str, Any]:
    findings = []
    for finding in scan_data.get("findings", []):
        evidence = _sanitize_value(finding.get("evidence") or {})
        if finding.get("category") == "hardcoded_secrets" and isinstance(evidence, dict):
            items = evidence.get("items")
            if isinstance(items, list):
                evidence["items"] = [
                    {
                        "pattern": item.get("pattern"),
                        "fingerprint": item.get("fingerprint"),
                        "source": item.get("source"),
                        "confidence": item.get("confidence"),
                    }
                    for item in items
                    if isinstance(item, dict)
                ]
        findings.append({
            "finding_ref": finding.get("finding_ref"),
            "severity": finding.get("severity"),
            "category": finding.get("category"),
            "title": _clean(finding.get("title"), 300),
            "description": _clean(finding.get("description"), 1200),
            "component": _clean(finding.get("component"), 200),
            "confidence": finding.get("confidence"),
            "detection_source": finding.get("detection_source"),
            "remediation": _clean(finding.get("remediation"), 1200),
            "evidence": evidence,
        })
    apk_info = scan_data.get("apk_info") or {}
    summary = scan_data.get("summary") or {}
    dynamic = scan_data.get("dynamic_analysis") or {}
    endpoints = [
        {"scheme": item.get("scheme"), "host": item.get("host"), "host_kind": item.get("host_kind"), "is_blocked": item.get("is_blocked")}
        for item in (scan_data.get("endpoints") or [])[:80]
        if isinstance(item, dict)
    ]
    permissions = [
        {
            "permission": item.get("permission"),
            "risk_classification": item.get("risk_classification"),
            "potentially_excessive": item.get("potentially_excessive"),
            "why_the_app_might_need_it": item.get("why_the_app_might_need_it"),
        }
        for item in (scan_data.get("permission_analysis") or [])[:80]
        if isinstance(item, dict)
    ]
    dynamic_summary = {
        "status": dynamic.get("status"),
        "reason": dynamic.get("reason"),
        "note": dynamic.get("note"),
        "observation_counts": {
            "outbound_connections": len((dynamic.get("observations") or {}).get("outbound_connections") or []),
            "dns_hosts": len((dynamic.get("observations") or {}).get("dns_hosts") or []),
            "permission_events": len((dynamic.get("observations") or {}).get("permission_events") or []),
            "crashes": len((dynamic.get("observations") or {}).get("crashes") or []),
            "background_activity": len((dynamic.get("observations") or {}).get("background_activity") or []),
        },
    }
    return {
        "schema_version": AI_SCHEMA_VERSION,
        "application": {
            "package_name": apk_info.get("package_name"),
            "version_name": apk_info.get("version_name"),
            "target_sdk": apk_info.get("target_sdk"),
            "technologies": apk_info.get("technologies") or [],
            "signature_present": apk_info.get("signature_present"),
        },
        "policy": {
            "version": policy.get("version"),
            "decision_rules": {
                "reject_on_critical": (policy.get("decision") or {}).get("reject_on_critical"),
                "manual_review_on_high": (policy.get("decision") or {}).get("manual_review_on_high"),
            },
            "risk_score": scan_data.get("risk_score"),
            "decision": scan_data.get("decision"),
        },
        "summary": {
            "static_status": scan_data.get("static_status"),
            "dynamic_status": dynamic.get("status"),
            "finding_counts": summary.get("finding_counts"),
        },
        "findings": findings,
        "suspicious_code_snippets": _build_suspicious_snippets(scan_data),
        "permissions": permissions,
        "trackers": [
            {"name": item.get("name"), "publisher": item.get("publisher"), "category": item.get("category"), "confidence": item.get("confidence")}
            for item in (scan_data.get("trackers") or [])[:40]
            if isinstance(item, dict)
        ],
        "endpoints": endpoints,
        "dynamic": dynamic_summary,
    }


def _extract_json(content: str) -> dict[str, Any] | None:
    text = content.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)
    try:
        value = json.loads(text)
        return value if isinstance(value, dict) else None
    except ValueError:
        pass
    start = text.find("{")
    end = text.rfind("}")
    if start >= 0 and end > start:
        try:
            value = json.loads(text[start : end + 1])
            return value if isinstance(value, dict) else None
        except ValueError:
            return None
    return None


def _text_fields(report: dict[str, Any]) -> list[str]:
    fields: list[str] = []
    for key in ("summary", "risk_summary"):
        if isinstance(report.get(key), str):
            fields.append(report[key])
    for item in report.get("findings") or []:
        if isinstance(item, dict):
            for key in ("explanation", "developer_impact"):
                if isinstance(item.get(key), str):
                    fields.append(item[key])
            for step in item.get("remediation_steps") or []:
                if isinstance(step, str):
                    fields.append(step)
            example = item.get("code_example")
            if isinstance(example, dict) and isinstance(example.get("code"), str):
                fields.append(example["code"])
    for behavior in report.get("suspicious_behaviors") or []:
        if isinstance(behavior, dict):
            for key in ("behavior", "reason"):
                if isinstance(behavior.get(key), str):
                    fields.append(behavior[key])
    for item in report.get("general_recommendations") or []:
        if isinstance(item, str):
            fields.append(item)
    return fields


def validate_ai_report(payload: Any, allowed_refs: dict[str, str]) -> tuple[dict[str, Any] | None, list[str]]:
    errors: list[str] = []
    if not isinstance(payload, dict):
        return None, ["AI response is not a JSON object."]
    summary = payload.get("summary")
    if not isinstance(summary, str) or not (10 <= len(summary.strip()) <= 4000):
        errors.append("summary must be a string between 10 and 4000 characters.")
        summary = ""
    risk_assessment = payload.get("risk_assessment")
    if not isinstance(risk_assessment, str) or risk_assessment not in RISK_ASSESSMENTS:
        errors.append("risk_assessment must be one of clean, suspicious, malicious, inconclusive.")
        risk_assessment = "inconclusive"
    risk_summary = payload.get("risk_summary")
    if not isinstance(risk_summary, str) or not (5 <= len(risk_summary.strip()) <= 2000):
        errors.append("risk_summary must be a string between 5 and 2000 characters.")
        risk_summary = ""

    raw_behaviors = payload.get("suspicious_behaviors")
    clean_behaviors: list[dict[str, Any]] = []
    if isinstance(raw_behaviors, list):
        for item in raw_behaviors[:20]:
            if not isinstance(item, dict):
                errors.append("Each suspicious_behavior must be an object.")
                continue
            behavior = item.get("behavior")
            reason = item.get("reason")
            ref = item.get("evidence_ref")
            if not isinstance(behavior, str) or not (5 <= len(behavior.strip()) <= 500):
                errors.append("suspicious_behavior.behavior is invalid.")
                continue
            if not isinstance(reason, str) or not (5 <= len(reason.strip()) <= 1000):
                errors.append("suspicious_behavior.reason is invalid.")
                continue
            if not isinstance(ref, str) or ref not in allowed_refs:
                errors.append(f"Unknown evidence_ref: {ref!r}")
                continue
            clean_behaviors.append({
                "behavior": behavior.strip()[:500],
                "reason": reason.strip()[:1000],
                "evidence_ref": ref,
            })
    elif raw_behaviors is not None:
        errors.append("suspicious_behaviors must be a list.")
    if risk_assessment in ("suspicious", "malicious") and not clean_behaviors:
        errors.append("suspicious/malicious risk_assessment requires at least one evidenced suspicious_behavior.")

    raw_findings = payload.get("findings")
    if not isinstance(raw_findings, list):
        errors.append("findings must be a list.")
        raw_findings = []
    if len(raw_findings) > 100:
        errors.append("Too many finding explanations returned.")
        raw_findings = raw_findings[:100]

    normalized_findings: list[dict[str, Any]] = []
    seen: set[str] = set()
    for item in raw_findings:
        if not isinstance(item, dict):
            errors.append("Each finding explanation must be an object.")
            continue
        ref = item.get("finding_ref")
        if not isinstance(ref, str) or ref not in allowed_refs:
            errors.append(f"Unknown finding_ref: {ref!r}")
            continue
        if ref in seen:
            errors.append(f"Duplicate explanation for {ref}.")
            continue
        seen.add(ref)
        explanation = item.get("explanation")
        impact = item.get("developer_impact")
        steps = item.get("remediation_steps")
        if not isinstance(explanation, str) or not (10 <= len(explanation.strip()) <= 2500):
            errors.append(f"{ref}: explanation is invalid.")
            continue
        if not isinstance(impact, str) or not (5 <= len(impact.strip()) <= 1500):
            errors.append(f"{ref}: developer_impact is invalid.")
            continue
        if not isinstance(steps, list):
            steps = []
        clean_steps = [step.strip() for step in steps if isinstance(step, str) and step.strip()][:10]
        if not clean_steps:
            errors.append(f"{ref}: remediation_steps must contain at least one step.")
            continue
        if any(len(step) > 600 for step in clean_steps):
            errors.append(f"{ref}: remediation step is too long.")
            continue
        code_example = item.get("code_example")
        clean_example = None
        if code_example is not None:
            if not isinstance(code_example, dict):
                errors.append(f"{ref}: code_example must be an object or null.")
                continue
            language = code_example.get("language")
            code = code_example.get("code")
            if (
                not isinstance(language, str)
                or not re.match(r"^[A-Za-z0-9_+#.-]{1,24}$", language)
                or not isinstance(code, str)
                or not (1 <= len(code.strip()) <= 4000)
            ):
                errors.append(f"{ref}: code_example is invalid.")
                continue
            clean_example = {"language": language, "code": code.strip()[:4000]}
        normalized_findings.append({
            "finding_ref": ref,
            "explanation": explanation.strip()[:2500],
            "developer_impact": impact.strip()[:1500],
            "remediation_steps": clean_steps,
            "code_example": clean_example,
        })

    recommendations = payload.get("general_recommendations")
    clean_recommendations: list[str] = []
    if isinstance(recommendations, list):
        clean_recommendations = [item.strip()[:500] for item in recommendations if isinstance(item, str) and item.strip()][:10]

    normalized = {
        "summary": summary.strip()[:4000],
        "risk_assessment": risk_assessment,
        "risk_summary": risk_summary.strip()[:2000],
        "suspicious_behaviors": clean_behaviors,
        "findings": normalized_findings,
        "general_recommendations": clean_recommendations,
    }

    # Reject fabricated source locations and references to non-existent findings.
    for text in _text_fields(normalized):
        if FABRICATED_LOCATION_RE.search(text):
            errors.append("AI output contains a fabricated file path/line number.")
            break
        unknown = False
        for token in FINDING_REF_RE.findall(text):
            if token not in allowed_refs:
                errors.append(f"AI output references unknown finding {token}.")
                unknown = True
                break
        if unknown:
            break

    if errors:
        return None, errors
    return normalized, []


def _models_from_env() -> list[str]:
    models: list[str] = []
    primary = os.environ.get("OPENROUTER_MODEL", "").strip()
    if primary:
        models.append(primary)
    fallbacks = os.environ.get("OPENROUTER_FALLBACK_MODELS", "")
    for item in fallbacks.split(","):
        item = item.strip()
        if item and item not in models:
            models.append(item)
    if not models:
        models = list(DEFAULT_MODELS)
    return models[:6]


def _normalize_base_url(base_url: str) -> str:
    return str(base_url or "").strip().rstrip("/")


def _completion_endpoint(base_url: str) -> str:
    base = _normalize_base_url(base_url)
    if re.search(r"/chat/completions$", base, re.IGNORECASE):
        return base
    return f"{base}/chat/completions"


def _load_providers(db: Any) -> list[dict[str, Any]]:
    providers: list[dict[str, Any]] = []
    secret = os.environ.get("AI_PROVIDER_ENCRYPTION_KEY", "").strip() or os.environ.get("VERIFICATION_INTERNAL_SECRET", "").strip()
    if db is not None and hasattr(db, "rpc") and secret:
        try:
            rows = db.rpc("list_ai_providers", {"p_secret": secret, "p_include_key": True})
            if isinstance(rows, list):
                for row in rows:
                    if not isinstance(row, dict) or not row.get("enabled"):
                        continue
                    base_url = _normalize_base_url(str(row.get("base_url") or ""))
                    model_id = str(row.get("model_id") or "").strip()
                    api_key = str(row.get("api_key") or "").strip()
                    if not base_url or not model_id or not api_key:
                        continue
                    extra = row.get("extra_headers") if isinstance(row.get("extra_headers"), dict) else {}
                    providers.append({
                        "provider_id": row.get("id"),
                        "name": str(row.get("name") or "admin-provider"),
                        "base_url": base_url,
                        "model_id": model_id,
                        "api_key": api_key,
                        "extra_headers": {str(k): str(v) for k, v in extra.items() if isinstance(k, str) and isinstance(v, (str, int, float))},
                        "timeout_seconds": max(5, min(180, int(row.get("timeout_seconds") or 45))),
                        "source": "admin",
                    })
        except Exception as error:  # noqa: BLE001
            print(json.dumps({"level": "warning", "event": "ai_provider_db_load_failed", "error": str(error)[:300]}))
    if providers:
        return providers
    api_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not api_key:
        return []
    base_url = _normalize_base_url(os.environ.get("OPENROUTER_BASE_URL", DEFAULT_OPENROUTER_BASE_URL))
    try:
        timeout = max(10, min(120, int(os.environ.get("OPENROUTER_TIMEOUT_SECONDS", "45"))))
    except ValueError:
        timeout = 45
    extra = {"HTTP-Referer": os.environ.get("SITE_URL", "https://meowpack.vercel.app"), "X-Title": "MeowPack Security Verification"}
    for index, model in enumerate(_models_from_env()):
        providers.append({
            "provider_id": None,
            "name": "openrouter" if index == 0 else f"openrouter-fallback-{index}",
            "base_url": base_url,
            "model_id": model,
            "api_key": api_key,
            "extra_headers": extra,
            "timeout_seconds": timeout,
            "source": "env",
        })
    return providers


def _call_provider(provider: dict[str, Any], messages: list[dict[str, str]]) -> dict[str, Any]:
    timeout = max(5, min(180, int(provider.get("timeout_seconds") or 45)))
    request_body = {
        "model": provider.get("model_id"),
        "messages": messages,
        "temperature": 0.1,
        "max_tokens": 2200,
    }
    headers = {
        "Authorization": f"Bearer {provider.get('api_key')}",
        "Content-Type": "application/json",
        "User-Agent": "MeowPack-Security-Scanner/1.0",
    }
    for key, value in (provider.get("extra_headers") or {}).items():
        headers[str(key)] = str(value)
    request = urllib.request.Request(
        _completion_endpoint(str(provider.get("base_url") or DEFAULT_OPENROUTER_BASE_URL)),
        data=json.dumps(request_body).encode("utf-8"),
        method="POST",
        headers=headers,
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            payload = json.loads(response.read(2_000_000).decode("utf-8"))
        choices = payload.get("choices") or []
        content = ""
        if choices and isinstance(choices[0], dict):
            message = choices[0].get("message") or {}
            if isinstance(message, dict):
                content = str(message.get("content") or "")
        usage = payload.get("usage") if isinstance(payload.get("usage"), dict) else {}
        return {"ok": True, "content": content, "usage": usage, "model": payload.get("model") or provider.get("model_id")}
    except urllib.error.HTTPError as error:
        try:
            body = error.read(1200).decode("utf-8", errors="replace") if error.fp else ""
        finally:
            error.close()
        return {"ok": False, "status": error.code, "error": f"Provider HTTP {error.code}: {body[:300]}", "retry": error.code in (408, 429) or error.code >= 500}
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as error:
        return {"ok": False, "error": f"Provider request failed: {error}", "retry": True}


def _log_usage(
    db: SupabaseDB,
    submission_id: str | None,
    scan_id: str | None,
    provider_name: str,
    model: str | None,
    request_hash: str,
    usage: dict[str, Any],
    latency_ms: int | None,
    status: str,
    cache_hit: bool = False,
    error: str | None = None,
) -> None:
    def _int(value: Any) -> int:
        try:
            return int(value) if value is not None else 0
        except (TypeError, ValueError):
            return 0

    try:
        cost = usage.get("cost") if isinstance(usage, dict) else None
        try:
            cost_value = max(0.0, float(cost)) if cost is not None else 0.0
        except (TypeError, ValueError):
            cost_value = 0.0
        db.insert("ai_usage_logs", {
            "submission_id": submission_id,
            "scan_id": scan_id,
            "provider": (provider_name or "openrouter")[:60],
            "model": model,
            "request_hash": request_hash,
            "prompt_tokens": _int(usage.get("prompt_tokens")) if isinstance(usage, dict) else 0,
            "completion_tokens": _int(usage.get("completion_tokens")) if isinstance(usage, dict) else 0,
            "total_tokens": _int(usage.get("total_tokens")) if isinstance(usage, dict) else 0,
            "cost_usd": min(cost_value, 1000.0),
            "latency_ms": latency_ms,
            "status": status,
            "cache_hit": cache_hit,
            "error": (error or "")[:500] or None,
        })
    except Exception:
        # Usage logging must never break verification.
        pass


def _daily_request_count(db: SupabaseDB) -> int:
    day_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
    rows = db.select("ai_usage_logs", {
        "select": "id",
        "created_at": f"gte.{day_start}",
        "status": "eq.success",
        "limit": "5000",
    })
    return len(rows)


SYSTEM_PROMPT = (
    "You are a defensive Android application security assistant for MeowPack. "
    "You receive deterministic scanner findings and suspicious code/evidence snippets as JSON and review them for the developer. "
    "STRICT RULES: "
    "1) Return ONLY a JSON object matching the requested schema. "
    "2) Only discuss finding_ref values present in the input; never invent findings, code, file paths, source file names, or line numbers. "
    "3) Base every suspicious_behaviour on the provided findings/snippets and cite an existing finding_ref in evidence_ref. "
    "4) Do not claim an app is malware or safe without concrete evidence from the provided snippets. If evidence is incomplete, use risk_assessment inconclusive. "
    "5) Do not override the deterministic decision or risk score. "
    "6) Code examples must match the detected technology (Dart/Flutter when technologies includes flutter, otherwise Kotlin unless XML/manifest is appropriate). "
    "7) Never output secrets, tokens, credentials, or masked secret values. "
    "8) Judge whether the suspicious code patterns look like legitimate app behaviour, risky-but-legitimate behaviour (manual review), or clearly malicious behaviour based strictly on the snippets. "
    "Required JSON schema: {\"summary\": string, \"risk_assessment\": \"clean\" | \"suspicious\" | \"malicious\" | \"inconclusive\", \"risk_summary\": string, \"suspicious_behaviors\": [{\"behavior\": string, \"reason\": string, \"evidence_ref\": string}], \"findings\": [{\"finding_ref\": string, \"explanation\": string, \"developer_impact\": string, \"remediation_steps\": [string], \"code_example\": {\"language\": string, \"code\": string} | null}], \"general_recommendations\": [string]}. "
    "suspicious_behaviors must be non-empty when risk_assessment is suspicious or malicious. Cover every high/critical/medium/low finding in findings."
)


def generate_ai_analysis(
    db: SupabaseDB,
    submission_id: str | None,
    scan_id: str | None,
    scan_data: dict[str, Any],
    policy: dict[str, Any],
) -> dict[str, Any]:
    providers = _load_providers(db)
    if not providers:
        return {"ai_report": None, "ai_report_status": "fallback_deterministic", "model": None, "provider": None, "error": "No AI provider is configured."}

    payload = build_ai_payload(scan_data, policy)
    allowed_refs = {
        str(finding.get("finding_ref")): str(finding.get("severity"))
        for finding in payload.get("findings", [])
        if finding.get("finding_ref")
    }
    if not allowed_refs:
        return {"ai_report": None, "ai_report_status": "fallback_deterministic", "model": None, "provider": None, "error": "No findings to explain."}

    provider_signature = [
        {"name": p.get("name"), "base_url": p.get("base_url"), "model_id": p.get("model_id")}
        for p in providers
    ]
    canonical = json.dumps({"payload": payload, "providers": provider_signature, "schema": AI_SCHEMA_VERSION}, sort_keys=True, separators=(",", ":"))
    input_hash = hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    try:
        daily_limit = int(os.environ.get("AI_DAILY_LIMIT") or os.environ.get("OPENROUTER_DAILY_LIMIT", "100"))
    except ValueError:
        daily_limit = 100
    try:
        if _daily_request_count(db) >= daily_limit:
            _log_usage(db, submission_id, scan_id, "limit", None, input_hash, {}, 0, "skipped", error="Daily AI request limit reached.")
            return {"ai_report": None, "ai_report_status": "fallback_deterministic", "model": None, "provider": None, "error": "Daily AI request limit reached."}
    except Exception:
        pass

    try:
        cached = db.maybe_single("ai_response_cache", {
            "input_hash": f"eq.{input_hash}",
            "expires_at": f"gt.{datetime.now(timezone.utc).isoformat()}",
        })
        if cached and isinstance(cached.get("response"), dict):
            validated, errors = validate_ai_report(cached["response"], allowed_refs)
            if validated:
                _log_usage(db, submission_id, scan_id, "cache", cached.get("model"), input_hash, {}, 0, "cached", cache_hit=True)
                return {"ai_report": validated, "ai_report_status": "validated", "model": cached.get("model"), "provider": "cache", "error": None}
    except Exception:
        pass

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": json.dumps(payload, ensure_ascii=False, separators=(",", ":"))},
    ]
    last_error = "No AI provider attempted."
    for provider in providers:
        provider_name = str(provider.get("name") or "provider")
        for attempt in range(2):
            started = time.monotonic()
            result = _call_provider(provider, messages)
            latency_ms = int((time.monotonic() - started) * 1000)
            usage = result.get("usage") if isinstance(result.get("usage"), dict) else {}
            if result.get("ok"):
                parsed = _extract_json(str(result.get("content") or ""))
                validated, errors = validate_ai_report(parsed, allowed_refs)
                if not validated:
                    last_error = "; ".join(errors)[:400]
                    _log_usage(db, submission_id, scan_id, provider_name, result.get("model") or provider.get("model_id"), input_hash, usage, latency_ms, "failed", error=last_error)
                    break
                _log_usage(db, submission_id, scan_id, provider_name, result.get("model") or provider.get("model_id"), input_hash, usage, latency_ms, "success")
                try:
                    expires = datetime.fromtimestamp(time.time() + 14 * 24 * 3600, tz=timezone.utc).isoformat()
                    db.upsert("ai_response_cache", {
                        "input_hash": input_hash,
                        "provider": provider_name,
                        "model": result.get("model") or provider.get("model_id"),
                        "response": validated,
                        "expires_at": expires,
                    }, on_conflict="input_hash")
                except DBError:
                    pass
                return {
                    "ai_report": validated,
                    "ai_report_status": "validated",
                    "model": result.get("model") or provider.get("model_id"),
                    "provider": provider_name,
                    "risk_assessment": validated.get("risk_assessment"),
                    "error": None,
                }
            last_error = str(result.get("error") or "Unknown AI provider error")[:400]
            _log_usage(db, submission_id, scan_id, provider_name, provider.get("model_id"), input_hash, usage, latency_ms, "failed", error=last_error)
            if not result.get("retry"):
                break
            time.sleep(1 + attempt * 2)
    return {"ai_report": None, "ai_report_status": "fallback_deterministic", "model": None, "provider": None, "error": last_error}
