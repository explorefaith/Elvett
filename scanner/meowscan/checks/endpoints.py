"""Network endpoint extraction and neutral classification."""

from __future__ import annotations

import ipaddress
import re
from typing import Any

URL_RE = re.compile(r"\b((?:https?|wss?)://[^\s\"'<>\\{}|^`]+)", re.IGNORECASE)
IPV4_RE = re.compile(r"^\d{1,3}(?:\.\d{1,3}){3}$")
IGNORED_HOSTS = {
    "www.w3.org", "schemas.android.com", "ns.adobe.com", "www.apple.com", "purl.org",
    "xml.org", "java.sun.com", "apache.org", "www.apache.org", "developers.google.com",
    "schemas.xmlsoap.org", "www.w3.org", "json-schema.org",
}
SHORTENER_HOSTS = {
    "bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly", "rebrand.ly",
    "cutt.ly", "shorturl.at", "rb.gy",
}


def _trim_url(value: str) -> str:
    return value.rstrip(".,;:!?)]}'\"`")


def _host_kind(host: str) -> str:
    lowered = host.lower().strip("[]")
    if lowered in ("localhost", "127.0.0.1", "::1"):
        return "localhost"
    try:
        address = ipaddress.ip_address(lowered)
        if address.is_loopback or address.is_private or address.is_link_local or address.is_reserved:
            return "private_ip"
        return "public_ip"
    except ValueError:
        return "domain"


def extract_endpoints(strings: list[str], blocked_domains: list[str]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    blocked = {domain.strip().lower().lstrip(".") for domain in blocked_domains if isinstance(domain, str) and domain.strip()}
    endpoints: list[dict[str, Any]] = []
    seen: set[str] = set()
    for text in strings:
        if not isinstance(text, str) or "://" not in text or len(text) > 4000:
            continue
        for match in URL_RE.finditer(text):
            url = _trim_url(match.group(1))
            if not url or len(url) > 2048 or url in seen:
                continue
            try:
                from urllib.parse import urlparse

                parsed = urlparse(url)
                host = (parsed.hostname or "").lower()
                if not host or host in IGNORED_HOSTS or host.endswith(".w3.org"):
                    continue
                scheme = (parsed.scheme or "").lower()
                port = parsed.port
                path = parsed.path or ""
                port_suffix = f":{port}" if port and port not in (80, 443) else ""
                sanitized_url = f"{scheme}://{host}{port_suffix}{path}"[:500]
                has_query = bool(parsed.query or parsed.fragment)
            except Exception:
                continue
            if sanitized_url in seen:
                continue
            seen.add(sanitized_url)
            kind = _host_kind(host)
            is_blocked = bool(blocked) and any(host == d or host.endswith("." + d) for d in blocked)
            endpoints.append({
                "url": sanitized_url,
                "scheme": scheme,
                "host": host[:253],
                "port": port,
                "has_query": has_query,
                "host_kind": kind,
                "is_ip_literal": bool(IPV4_RE.match(host)) or kind in ("public_ip", "private_ip") or ":" in host,
                "is_shortener": host in SHORTENER_HOSTS,
                "is_blocked": is_blocked,
                "uses_cleartext": scheme in ("http", "ws"),
            })
            if len(endpoints) >= 300:
                break
        if len(endpoints) >= 300:
            break

    findings: list[dict[str, Any]] = []

    blocked_items = [item for item in endpoints if item["is_blocked"]]
    if blocked_items:
        findings.append({
            "finding_ref": "SEC-NET-BLOCKED-DOMAIN",
            "severity": "critical",
            "category": "network_endpoints",
            "title": "Known blocked domain referenced by the app",
            "description": "The APK references one or more domains on the administrator-maintained blocked-domain policy list.",
            "evidence": {"endpoints": [{"url": item["url"], "host": item["host"]} for item in blocked_items[:20]], "count": len(blocked_items)},
            "confidence": "high",
            "component": blocked_items[0]["host"],
            "remediation": "Remove the blocked endpoint immediately, audit the code that calls it, and contact the MeowPack security team if it was added by a third-party SDK.",
            "detection_source": "static_endpoint_policy",
        })

    cleartext = [item for item in endpoints if item["uses_cleartext"] and item["host_kind"] in ("domain", "public_ip")]
    if cleartext:
        findings.append({
            "finding_ref": "SEC-NET-HTTP",
            "severity": "medium",
            "category": "network_endpoints",
            "title": "Insecure HTTP or WebSocket endpoints embedded",
            "description": "The app contains unencrypted http:// or ws:// endpoints. Traffic to these hosts can be intercepted or modified.",
            "evidence": {"endpoints": [{"url": item["url"], "host": item["host"], "scheme": item["scheme"]} for item in cleartext[:30]], "count": len(cleartext)},
            "confidence": "high",
            "component": cleartext[0]["host"],
            "remediation": "Migrate endpoints to HTTPS/WSS, remove hardcoded cleartext URLs and enforce TLS in your network security configuration.",
            "detection_source": "static_endpoint_analysis",
        })

    ip_endpoints = [item for item in endpoints if item["is_ip_literal"] and item["host_kind"] == "public_ip"]
    if ip_endpoints:
        findings.append({
            "finding_ref": "SEC-NET-IP",
            "severity": "low",
            "category": "network_endpoints",
            "title": "Hardcoded IP address endpoints embedded",
            "description": "The app connects to hardcoded public IP addresses. This is not inherently malicious, but it bypasses DNS-based rotation and makes infrastructure ownership harder to verify.",
            "evidence": {"endpoints": [{"url": item["url"], "host": item["host"]} for item in ip_endpoints[:20]], "count": len(ip_endpoints)},
            "confidence": "medium",
            "component": ip_endpoints[0]["host"],
            "remediation": "Use stable HTTPS domain names with valid certificates instead of hardcoded IP addresses.",
            "detection_source": "static_endpoint_analysis",
        })

    shorteners = [item for item in endpoints if item["is_shortener"]]
    if shorteners:
        findings.append({
            "finding_ref": "SEC-NET-SHORTENER",
            "severity": "info",
            "category": "network_endpoints",
            "title": "URL shortener or redirect endpoint present",
            "description": "The app references a URL shortener domain. Verify where redirects lead and avoid using shorteners for API or download flows.",
            "evidence": {"endpoints": [{"url": item["url"], "host": item["host"]} for item in shorteners[:10]]},
            "confidence": "medium",
            "component": shorteners[0]["host"],
            "remediation": "Replace shortener links with direct HTTPS destinations you control.",
            "detection_source": "static_endpoint_analysis",
        })

    return endpoints, findings
