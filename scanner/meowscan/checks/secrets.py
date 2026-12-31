"""Hardcoded secret detection with strict redaction.

Raw secret values are never returned, logged, stored or included in evidence.
Only a masked preview, a short SHA-256 fingerprint and the pattern identifier
are retained.
"""

from __future__ import annotations

import hashlib
import math
import re
from typing import Any, Callable

PLACEHOLDER_VALUES = {
    "password", "passwd", "secret", "changeme", "change_me", "example", "sample", "test",
    "null", "none", "true", "false", "undefined", "your_api_key", "your-api-key",
    "xxx", "xxxxxxxx", "todo", "placeholder", "default", "empty", "123456", "12345678",
    "apikey", "api_key", "token", "access_token", "client_secret", "private_key",
}


def shannon_entropy(value: str) -> float:
    if not value:
        return 0.0
    counts: dict[str, int] = {}
    for char in value:
        counts[char] = counts.get(char, 0) + 1
    length = len(value)
    return -sum((count / length) * math.log2(count / length) for count in counts.values())


def _looks_placeholder(value: str) -> bool:
    lowered = value.strip().lower()
    if len(lowered) < 6:
        return True
    if lowered in PLACEHOLDER_VALUES:
        return True
    for marker in ("your_", "your-", "<", ">", "example", "changeme", "placeholder", "xxxx", "todo", "dummy", "${", "{{"):
        if marker in lowered:
            return True
    if len(set(lowered)) <= 2:
        return True
    return False


def _generic_validator(value: str) -> bool:
    if _looks_placeholder(value):
        return False
    if re.match(r"^(?:https?|content)://", value, re.IGNORECASE):
        return False
    if re.match(r"^[A-Za-z_][A-Za-z0-9_.]*$", value) and "." in value and len(value) < 24:
        # Likely a class name, resource key or package identifier.
        return False
    return shannon_entropy(value) >= 3.4 and len(value) >= 12


def _always_valid(value: str) -> bool:
    return bool(value) and not _looks_placeholder(value) and len(value) >= 8


PATTERNS: list[dict[str, Any]] = [
    {
        "id": "private_key_block",
        "regex": re.compile(r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----", re.IGNORECASE),
        "severity": "critical",
        "confidence": "high",
        "title": "Embedded private key",
        "remediation": "Remove private keys from the app bundle immediately, revoke or rotate the key, and keep signing and server keys in secure secrets management outside the repository.",
        "validator": _always_valid,
        "mask_override": "[REDACTED PRIVATE KEY]",
    },
    {
        "id": "signing_keystore_password",
        "regex": re.compile(r"(?:storePassword|keyPassword|keystorePassword|KEYSTORE_PASSWORD|KEY_PASSWORD)\s*[:=]\s*['\"]([^'\"\s]{6,})['\"]", re.IGNORECASE),
        "severity": "critical",
        "confidence": "high",
        "title": "Embedded signing keystore password",
        "remediation": "Remove signing passwords from the APK and repository, rotate the keystore credentials and inject them from CI secrets at build time.",
        "validator": _always_valid,
    },
    {
        "id": "aws_access_key_id",
        "regex": re.compile(r"\b((?:AKIA|ASIA)[0-9A-Z]{16})\b"),
        "severity": "high",
        "confidence": "high",
        "title": "AWS access key ID",
        "remediation": "Revoke the exposed AWS access key, rotate credentials, remove hardcoded keys from the app and use short-lived credentials from a backend service.",
        "validator": _always_valid,
    },
    {
        "id": "aws_secret_access_key",
        "regex": re.compile(r"aws[_-]?secret[_-]?(?:access)?[_-]?key\s*[:=]\s*['\"]?([A-Za-z0-9/+=]{40})['\"]?", re.IGNORECASE),
        "severity": "critical",
        "confidence": "high",
        "title": "AWS secret access key",
        "remediation": "Revoke and rotate the AWS secret access key immediately. Never ship cloud credentials in a client app.",
        "validator": _always_valid,
    },
    {
        "id": "google_api_key",
        "regex": re.compile(r"\b(AIza[0-9A-Za-z_-]{35})\b"),
        "severity": "medium",
        "confidence": "high",
        "title": "Google API key",
        "remediation": "Restrict the Google API key by package name, SHA-1 certificate fingerprint and API in Google Cloud Console, and do not reuse it for server-side services.",
        "validator": _always_valid,
    },
    {
        "id": "google_oauth_client_secret",
        "regex": re.compile(r"\b(GOCSPX-[A-Za-z0-9_-]{28})\b"),
        "severity": "high",
        "confidence": "high",
        "title": "Google OAuth client secret",
        "remediation": "Rotate the OAuth client secret and move the authorization flow to a backend using PKCE for public clients.",
        "validator": _always_valid,
    },
    {
        "id": "github_token",
        "regex": re.compile(r"\b((?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,}))\b"),
        "severity": "high",
        "confidence": "high",
        "title": "GitHub token",
        "remediation": "Revoke the GitHub token immediately, rotate it, and remove it from the client bundle and git history.",
        "validator": _always_valid,
    },
    {
        "id": "slack_token",
        "regex": re.compile(r"\b(xox[baprs]-[0-9A-Za-z-]{10,})\b"),
        "severity": "high",
        "confidence": "high",
        "title": "Slack token",
        "remediation": "Revoke the Slack token and rotate it. Slack tokens must never be shipped in an Android app.",
        "validator": _always_valid,
    },
    {
        "id": "stripe_live_key",
        "regex": re.compile(r"\b((?:sk|rk)_live_[0-9A-Za-z]{16,})\b"),
        "severity": "critical",
        "confidence": "high",
        "title": "Stripe live secret key",
        "remediation": "Roll the Stripe live key immediately and move all secret-key operations behind your backend.",
        "validator": _always_valid,
    },
    {
        "id": "sendgrid_key",
        "regex": re.compile(r"\b(SG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43})\b"),
        "severity": "high",
        "confidence": "high",
        "title": "SendGrid API key",
        "remediation": "Revoke the SendGrid API key and send email only from a backend service.",
        "validator": _always_valid,
    },
    {
        "id": "database_connection_string",
        "regex": re.compile(r"\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|mssql)://[^:\s'\"<>]+:[^@\s'\"<>]+@[^\s'\"<>]+", re.IGNORECASE),
        "severity": "high",
        "confidence": "high",
        "title": "Database connection string with credentials",
        "remediation": "Rotate the database password, remove the connection string from the app, and access the database only through a backend API with least privilege.",
        "validator": _always_valid,
    },
    {
        "id": "azure_storage_key",
        "regex": re.compile(r"AccountKey=([A-Za-z0-9+/=]{40,})", re.IGNORECASE),
        "severity": "high",
        "confidence": "high",
        "title": "Azure storage account key",
        "remediation": "Rotate the Azure storage key and use short-lived SAS tokens issued by your backend or Azure AD authentication.",
        "validator": _always_valid,
    },
    {
        "id": "cloudinary_secret",
        "regex": re.compile(r"cloudinary://[^:\s]+:[^@\s]+@[^\s'\"<>]+", re.IGNORECASE),
        "severity": "high",
        "confidence": "high",
        "title": "Cloudinary URL with API secret",
        "remediation": "Rotate the Cloudinary API secret and generate signed uploads on your backend.",
        "validator": _always_valid,
    },
    {
        "id": "jwt_token",
        "regex": re.compile(r"\b(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b"),
        "severity": "low",
        "confidence": "medium",
        "title": "Embedded JSON Web Token",
        "remediation": "Remove hardcoded JWTs and obtain user tokens at runtime from your authentication flow.",
        "validator": _always_valid,
    },
    {
        "id": "generic_secret_assignment",
        "regex": re.compile(
            r"(?i)(?:api[_-]?key|apikey|secret[_-]?key|client[_-]?secret|access[_-]?token|auth[_-]?token|private[_-]?key|password|passwd)\s*[:=]\s*[\"']([^\"'\s]{8,200})[\"']"
        ),
        "severity": "medium",
        "confidence": "medium",
        "title": "Hardcoded secret or credential value",
        "remediation": "Remove hardcoded credentials from the client bundle, rotate the value, and retrieve secrets from your backend when needed.",
        "validator": _generic_validator,
    },
]

SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}


def _mask(value: str, pattern: dict[str, Any]) -> str:
    if pattern.get("mask_override"):
        return str(pattern["mask_override"])
    if len(value) <= 8:
        return value[:2] + "…"
    return f"{value[:4]}…{value[-2:]}"


def _fingerprint(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8", errors="replace")).hexdigest()[:16]


_PEM_BLOCK_RE = re.compile(
    r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----.*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)",
    re.DOTALL,
)


def redact_secrets(text: str) -> str:
    """Best-effort scrub of secret-like substrings before text leaves the scanner.

    Used on evidence sent to external AI providers. Unlike detection above this
    is deliberately over-broad: anything matching a secret pattern is replaced,
    without waiting for the validator to confirm it. Whole PEM private key
    blocks are removed, not just their header line.
    """
    def _replace(match: re.Match[str]) -> str:
        matched = match.group(1) if match.lastindex else match.group(0)
        return "[REDACTED]" if matched else match.group(0)

    text = _PEM_BLOCK_RE.sub("[REDACTED PRIVATE KEY]", text)
    for pattern in PATTERNS:
        try:
            text = pattern["regex"].sub(_replace, text)
        except Exception:
            continue
    return text


def scan_strings_for_secrets(
    dex_strings: list[str],
    resource_strings: list[str],
    class_strings: dict[str, list[str]] | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    string_components: dict[str, str] = {}
    for class_name, values in (class_strings or {}).items():
        for value in values:
            string_components.setdefault(value, class_name)

    candidates: list[tuple[str, str | None, str]] = []  # value, component, source
    for value in dex_strings:
        if isinstance(value, str) and 6 <= len(value) <= 2000:
            candidates.append((value, string_components.get(value), "dex_string"))
    for value in resource_strings:
        if isinstance(value, str) and 6 <= len(value) <= 3000:
            candidates.append((value, None, "resource_or_asset"))

    detected: list[dict[str, Any]] = []
    seen: set[str] = set()
    for value, component, source in candidates[:250_000]:
        for pattern in PATTERNS:
            try:
                matches = list(pattern["regex"].finditer(value))
            except Exception:
                continue
            if not matches:
                continue
            for match in matches[:5]:
                matched_value = match.group(1) if match.lastindex else match.group(0)
                if not matched_value or len(matched_value) > 400:
                    continue
                try:
                    if not pattern["validator"](matched_value):
                        continue
                except Exception:
                    continue
                fingerprint = _fingerprint(matched_value)
                dedupe_key = f"{pattern['id']}:{fingerprint}"
                if dedupe_key in seen:
                    continue
                seen.add(dedupe_key)
                detected.append({
                    "pattern": pattern["id"],
                    "title": pattern["title"],
                    "severity": pattern["severity"],
                    "confidence": pattern["confidence"],
                    "masked_value": _mask(matched_value, pattern),
                    "fingerprint": fingerprint,
                    "source": source,
                    "component": component,
                    "value_length": len(matched_value),
                    "remediation": pattern["remediation"],
                })
                if len(detected) >= 120:
                    break
            if len(detected) >= 120:
                break
        if len(detected) >= 120:
            break

    detected.sort(key=lambda item: (SEVERITY_ORDER.get(item["severity"], 9), item["pattern"]))
    findings: list[dict[str, Any]] = []
    for severity, ref, title, description, remediation in (
        (
            "critical",
            "SEC-SECRETS-CRITICAL",
            "Critical secret material embedded in the APK",
            "A private key or signing credential was found inside the application bundle. These values are extractable by anyone who downloads the APK and can compromise infrastructure or release signing.",
            "Remove the secret material from the app and repository, rotate every exposed credential or key immediately, and load secrets only from a secure backend or CI secret store.",
        ),
        (
            "high",
            "SEC-SECRETS-HIGH",
            "Hardcoded credentials or tokens embedded in the APK",
            "Provider tokens or database credentials were found inside the app bundle. Any user can extract them and access the associated service.",
            "Revoke and rotate each credential, remove it from the client, and proxy privileged operations through a backend service.",
        ),
        (
            "medium",
            "SEC-SECRETS-MEDIUM",
            "Hardcoded API keys or sensitive configuration values found",
            "API keys or sensitive values are embedded in the application. Client-side keys are always extractable; ensure they are restricted to the app and not reused for privileged services.",
            "Restrict each key in the provider console (package name, signing certificate, API scope), rotate it if it grants sensitive access, and keep server secrets out of the APK.",
        ),
        (
            "low",
            "SEC-SECRETS-LOW",
            "Embedded token-like value detected",
            "A value matching a token pattern was found in application strings. Review whether it is a real credential.",
            "Remove embedded tokens and retrieve them at runtime after authentication.",
        ),
    ):
        items = [item for item in detected if item["severity"] == severity]
        if not items:
            continue
        findings.append({
            "finding_ref": ref,
            "severity": severity,
            "category": "hardcoded_secrets",
            "title": title,
            "description": description,
            "evidence": {
                "count": len(items),
                "items": [
                    {
                        "pattern": item["pattern"],
                        "masked_value": item["masked_value"],
                        "fingerprint": item["fingerprint"],
                        "source": item["source"],
                        "component": item["component"],
                        "value_length": item["value_length"],
                        "confidence": item["confidence"],
                    }
                    for item in items[:25]
                ],
                "note": "Raw secret values are redacted and never stored in reports, logs or emails.",
            },
            "confidence": "high" if severity in ("critical", "high") else "medium",
            "component": next((item["component"] for item in items if item["component"]), "APK strings/resources"),
            "remediation": remediation,
            "detection_source": "static_secret_patterns",
        })
    return detected, findings
