"""SSRF-conscious GitHub release asset downloader (stdlib only).

Used when a submission is verified from a public GitHub release so the full
APK never needs to be stored in Supabase Storage. Only HTTPS GitHub hosts are
allowed, every redirect target is re-validated, DNS results must be public,
and the response is bounded by a strict byte limit.
"""

from __future__ import annotations

import http.client
import ipaddress
import socket
import ssl
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

ALLOWED_HOSTS = {
    "github.com",
    "www.github.com",
    "api.github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "github-releases.githubusercontent.com",
    "codeload.github.com",
}
USER_AGENT = "MeowPack-Release-Verifier/1.0"


class GithubDownloadError(Exception):
    def __init__(self, message: str, transient: bool = False):
        super().__init__(message)
        self.transient = transient


def _is_public_address(address: str, family: int) -> bool:
    if family == socket.AF_INET6:
        ip = ipaddress.IPv6Address(address)
        mapped = ip.ipv4_mapped
        if mapped is not None:
            ip = mapped
        return ip.is_global and not (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast)
    try:
        ip = ipaddress.IPv4Address(address)
    except ValueError:
        return False
    return ip.is_global and not (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified)


def validate_github_url(raw: str) -> urllib.parse.ParseResult:
    try:
        parsed = urllib.parse.urlparse(str(raw or "").strip())
    except Exception as error:
        raise GithubDownloadError(f"Invalid GitHub asset URL: {error}") from error
    if parsed.scheme != "https":
        raise GithubDownloadError("GitHub asset URL must use https://.")
    if parsed.username or parsed.password:
        raise GithubDownloadError("GitHub asset URL must not include credentials.")
    try:
        port = parsed.port
    except ValueError as error:
        raise GithubDownloadError("GitHub asset URL has an invalid port.") from error
    if port not in (None, 443):
        raise GithubDownloadError("GitHub asset URL must use the standard HTTPS port.")
    host = (parsed.hostname or "").lower()
    if host not in ALLOWED_HOSTS:
        raise GithubDownloadError("Download host is not an allowed GitHub asset host.")
    if not parsed.path or not parsed.path.startswith("/"):
        raise GithubDownloadError("GitHub asset URL is missing a path.")
    return parsed


def _resolve_public_host(host: str) -> None:
    try:
        results = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except socket.gaierror as error:
        raise GithubDownloadError(f"Could not resolve {host}: {error}", transient=True) from error
    if not results:
        raise GithubDownloadError(f"Could not resolve {host}.", transient=True)
    for family, _socktype, _proto, _canonname, sockaddr in results:
        address = sockaddr[0]
        if not _is_public_address(str(address), family):
            raise GithubDownloadError("GitHub asset host resolved to a non-public network address.")


class _ValidatedRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[override]
        parsed = validate_github_url(newurl)
        _resolve_public_host(parsed.hostname or "")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def download_github_asset(url: str, max_bytes: int = 110 * 1024 * 1024, timeout: int = 45) -> bytes:
    parsed = validate_github_url(url)
    _resolve_public_host(parsed.hostname or "")
    opener = urllib.request.build_opener(_ValidatedRedirectHandler())
    request = urllib.request.Request(
        parsed.geturl(),
        method="GET",
        headers={"User-Agent": USER_AGENT, "Accept": "application/octet-stream"},
    )
    try:
        with opener.open(request, timeout=timeout) as response:
            status = getattr(response, "status", 200)
            if status < 200 or status >= 300:
                raise GithubDownloadError(f"GitHub returned HTTP {status}.", transient=status >= 500 or status == 429)
            content_length = response.headers.get("Content-Length")
            if content_length and content_length.isdigit() and int(content_length) > max_bytes:
                raise GithubDownloadError("The GitHub APK is larger than the allowed limit.")
            chunks: list[bytes] = []
            total = 0
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    raise GithubDownloadError("The GitHub APK is larger than the allowed limit.")
                chunks.append(chunk)
            return b"".join(chunks)
    except GithubDownloadError:
        raise
    except urllib.error.HTTPError as error:
        raise GithubDownloadError(f"GitHub returned HTTP {error.code}.", transient=error.code >= 500 or error.code == 429) from error
    except (urllib.error.URLError, TimeoutError, OSError, http.client.HTTPException, ssl.SSLError) as error:
        raise GithubDownloadError(f"Could not download the APK from GitHub: {error}", transient=True) from error
