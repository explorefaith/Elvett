"""Shared helpers for the MeowPack marketplace seed tooling.

Standard library only, so every script can run under ``python3 -I`` while it
reads catalogue data and GitHub responses that were downloaded from elsewhere.
"""
from __future__ import annotations

import concurrent.futures as futures
import hashlib
import http.client
import json
import os
import re
import time
import unicodedata
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE_DIR = os.path.join(HERE, ".cache")
USER_AGENT = "meowpack-marketplace-seed (+https://github.com/explorefaith/MeowPack)"

# Transient network failures are retried with a short backoff.
RETRIES = 5


def load_json(path, default=None):
    """Read a JSON file, returning ``default`` when it does not exist."""
    try:
        with open(path, "r", encoding="utf-8") as handle:
            return json.load(handle)
    except FileNotFoundError:
        return default


def save_json(path, data):
    """Write JSON atomically so a interrupted run never leaves a half file."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.tmp.{os.getpid()}.{time.monotonic_ns()}"
    with open(tmp, "w", encoding="utf-8") as handle:
        json.dump(data, handle, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def cache_path(*parts):
    return os.path.join(CACHE_DIR, *parts)


def cache_key(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:32]


def github_cache_file(kind, identifier):
    """Stable cache location for one GitHub API resource."""
    safe = re.sub(r"[^A-Za-z0-9._-]+", "__", identifier)[:96]
    return cache_path("github", f"{kind}-{safe}-{cache_key(identifier)}.json")


def repo_from_url(url):
    """Extract ``owner/repo`` from any GitHub repository URL."""
    match = re.match(r"https?://(?:www\.)?github\.com/([^/\s#?]+)/([^/\s#?]+)", url or "", re.I)
    if not match:
        return None
    return f"{match.group(1)}/{match.group(2)}"


def clean_text(value, limit=None):
    """Normalise whitespace and drop control characters from untrusted text."""
    if not value:
        return ""
    value = unicodedata.normalize("NFC", str(value))
    value = "".join(ch for ch in value if ch in "\n\t" or unicodedata.category(ch)[0] != "C")
    value = re.sub(r"[ \t\r\f\v\u00a0\u200b]+", " ", value)
    value = re.sub(r" *\n *", "\n", value)
    value = re.sub(r"\n{3,}", "\n\n", value)
    value = value.strip()
    if limit is not None and len(value) > limit:
        value = value[:limit].rstrip()
    return value


def truncate_words(text, limit):
    """Cut prose at a word boundary and mark it with an ellipsis."""
    text = clean_text(text, limit=None).replace("\n", " ")
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0].rstrip(" ,;:.-")
    return f"{cut}\u2026"


def slugify(text):
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-zA-Z0-9]+", "-", text).strip("-").lower()


def sha256_hex(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# Android ABIs that can appear as ``lib/<abi>/`` folders inside an APK.
KNOWN_ABIS = ("arm64-v8a", "armeabi-v7a", "armeabi", "x86_64", "x86", "x86_32", "riscv64", "mips64", "mips")


def asset_rank(name: str) -> tuple:
    """Sort key for APK assets: universal builds first, then modern 64-bit ones."""
    lowered = (name or "").lower()
    arch = 90
    if "universal" in lowered:
        arch = 0
    elif "arm64" in lowered or "aarch64" in lowered:
        arch = 10
    elif "armeabi-v7a" in lowered or "armeabi_v7a" in lowered:
        arch = 20
    elif "armeabi" in lowered:
        arch = 25
    elif "x86_64" in lowered or "x64" in lowered or "amd64" in lowered:
        arch = 30
    elif "x86" in lowered or "x32" in lowered or "i386" in lowered:
        arch = 40
    elif "riscv64" in lowered:
        arch = 50
    flags = 0
    if any(word in lowered for word in ("debug", "test", "unsigned", "unaligned", "nosign", "minapi")):
        flags = 20
    if "release" in lowered:
        flags -= 2
    return (flags, arch, len(lowered), lowered)


def choose_release(releases):
    """Pick the newest non-draft release that ships an APK, with its ranked assets.

    Stable releases win over pre-releases; only when a project publishes no
    stable APK at all is a pre-release considered.
    """
    if not isinstance(releases, list):
        return None, None
    stable, preview = [], []
    for release in releases:
        if not isinstance(release, dict) or release.get("draft"):
            continue
        assets = [a for a in (release.get("assets") or []) if str(a.get("name") or "").lower().endswith(".apk")]
        if not assets:
            continue
        assets = sorted(assets, key=lambda a: asset_rank(str(a.get("name") or "")))
        (preview if release.get("prerelease") else stable).append((release, assets))
    pool = stable or preview
    if not pool:
        return None, None
    pool.sort(key=lambda item: str(item[0].get("published_at") or item[0].get("created_at") or ""), reverse=True)
    return pool[0]


def http_open(url, *, method="GET", headers=None, timeout=60):
    """Open a URL with the tool's user agent; raises urllib errors to the caller."""
    request = urllib.request.Request(url, method=method)
    request.add_header("User-Agent", USER_AGENT)
    for key, value in (headers or {}).items():
        request.add_header(key, value)
    return urllib.request.urlopen(request, timeout=timeout)


def with_retries(action, label, retries=RETRIES):
    """Run ``action`` again after transient network failures."""
    last = None
    for attempt in range(retries):
        try:
            return action()
        except urllib.error.HTTPError as err:
            # Definitive answers (404, 410) are not worth another attempt.
            if err.code in (400, 401, 403, 404, 410, 451):
                raise
            last = err
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError, http.client.HTTPException) as err:
            last = err
        if attempt + 1 < retries:
            time.sleep(1.5 * (attempt + 1))
    raise last


# Statuses that usually mean "this host dislikes bots", not "the link is dead".
UNCERTAIN_STATUSES = (403, 405, 406, 429, 500, 502, 503, 504)


def check_url(url: str) -> dict:
    """Check that a media or policy URL resolves; the answer is cached.

    HEAD is tried first and a one-byte GET confirms hosts that refuse HEAD.
    ``unknown`` marks hosts that blocked the check, so callers can keep a
    catalogue-provided link instead of dropping it on a bot block.
    """
    cache_file = cache_path("media", f"{cache_key(url)}.json")
    cached = load_json(cache_file)
    if cached is not None:
        return cached

    result = {"ok": False, "status": None, "unknown": False, "content_type": None}
    try:
        with http_open(url, method="HEAD", timeout=30) as response:
            result.update(ok=True, status=response.status, content_type=response.headers.get("Content-Type"))
    except urllib.error.HTTPError as err:
        err.read()
        if err.code in UNCERTAIN_STATUSES:
            try:
                with http_open(url, headers={"Range": "bytes=0-0"}, timeout=30) as response:
                    result.update(ok=True, status=response.status, content_type=response.headers.get("Content-Type"))
            except urllib.error.HTTPError as inner:
                inner.read()
                result.update(status=inner.code, unknown=inner.code in (403, 429, 500, 502, 503, 504))
            except Exception as inner:
                result.update(status=str(inner)[:60], unknown=True)
        else:
            result["status"] = err.code
    except Exception as err:
        try:
            with http_open(url, headers={"Range": "bytes=0-0"}, timeout=30) as response:
                result.update(ok=True, status=response.status, content_type=response.headers.get("Content-Type"))
        except Exception as inner:
            result["status"] = str(inner)[:60]
    save_json(cache_file, result)
    return result


def check_urls(urls, workers: int = 12) -> dict:
    """Check many URLs concurrently; returns ``url -> result``."""
    unique = sorted(set(url for url in urls if url))
    with futures.ThreadPoolExecutor(max_workers=workers) as pool:
        return dict(zip(unique, pool.map(check_url, unique)))


def is_image(result: dict) -> bool:
    return bool(result.get("ok")) and str(result.get("content_type") or "").lower().startswith("image/")
