"""Inspect release APKs remotely and record the real Android manifest facts.

The package name, versionCode, SDK requirements and permissions live inside
``AndroidManifest.xml`` near the start of an APK. GitHub's asset CDN honours
HTTP range requests, so the ZIP central directory at the end of the file and
the manifest entry can be fetched on their own — a few hundred kilobytes per
app instead of the whole APK — and the binary XML is decoded here. When the
inspection fails the manifest builder falls back to clearly-flagged defaults.

Usage::

    python3 -I tools/marketplace/inspect_apks.py [--workers 10] [--only OWNER/REPO ...]
"""
from __future__ import annotations

import argparse
import concurrent.futures as futures
import json
import os
import re
import struct
import sys
import time
import urllib.error
import urllib.request
import zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _common import (  # noqa: E402
    HERE,
    KNOWN_ABIS,
    USER_AGENT,
    cache_path,
    choose_release,
    github_cache_file,
    load_json,
    repo_from_url,
    save_json,
    with_retries,
)

TAIL_BYTES = 256 * 1024
MAX_TAIL_BYTES = 4 * 1024 * 1024
MAX_DIRECTORY_BYTES = 16 * 1024 * 1024
MAX_MANIFEST_BYTES = 6 * 1024 * 1024

EOCD_SIGNATURE = b"PK\x05\x06"
CENTRAL_SIGNATURE = b"PK\x01\x02"
LOCAL_SIGNATURE = b"PK\x03\x04"


class ApkError(Exception):
    """The asset could not be inspected; the caller records the reason."""


class RangeIgnored(Exception):
    """The host answered a range request with the whole file."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Stops after the first hop so the signed CDN URL can be reused."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def resolve_download_url(url: str) -> str:
    """Follow GitHub's release redirect once and return the asset CDN URL."""
    request = urllib.request.Request(url)
    request.add_header("User-Agent", USER_AGENT)
    opener = urllib.request.build_opener(_NoRedirect)
    try:
        with opener.open(request, timeout=60) as response:
            return response.geturl()
    except urllib.error.HTTPError as err:
        err.read()
        if err.code in (301, 302, 303, 307, 308) and err.headers.get("Location"):
            return err.headers["Location"]
        raise ApkError(f"HTTP {err.code}") from err
    except Exception as err:
        raise ApkError(str(err)) from err


def fetch_range(url: str, length: int, start: int, end: int) -> tuple[str, bytes]:
    """Fetch ``bytes=start-end`` (exactly ``length`` bytes); returns (Content-Range, data).

    The asset CDN does not accept suffix ranges, so callers always pass an
    explicit start obtained from a 1-byte probe.
    """

    def action():
        request = urllib.request.Request(url)
        request.add_header("User-Agent", USER_AGENT)
        request.add_header("Range", f"bytes={start}-{end}")
        request.add_header("Accept-Encoding", "identity")
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                if response.status != 206:
                    raise RangeIgnored(f"status {response.status}")
                return response.headers.get("Content-Range", ""), response.read(length)
        except urllib.error.HTTPError as err:
            err.read()
            raise

    try:
        return with_retries(action, url, retries=4)
    except RangeIgnored:
        raise
    except urllib.error.HTTPError as err:
        raise ApkError(f"HTTP {err.code}") from err
    except Exception as err:  # network failures after retries
        raise ApkError(str(err)) from err


def total_from_content_range(value: str) -> int:
    match = re.search(r"/(\d+)$", value or "")
    if not match:
        raise ApkError("missing Content-Range total")
    return int(match.group(1))


def locate_central_directory(cdn_url: str) -> tuple[int, int, int, int, bytes, int, int]:
    """Return (total, cd_offset, cd_size, entries, tail, tail_start, shift)."""
    content_range, _probe = fetch_range(cdn_url, 1, 0, 0)
    total = total_from_content_range(content_range)
    tail_len = min(TAIL_BYTES, total)
    while True:
        content_range, tail = fetch_range(cdn_url, tail_len, total - tail_len, total - 1)
        tail_start = total - len(tail)
        index = tail.rfind(EOCD_SIGNATURE)
        if index < 0:
            if tail_len >= min(MAX_TAIL_BYTES, total):
                raise ApkError("no end-of-central-directory record")
            tail_len = min(tail_len * 4, total)
            continue
        try:
            fields = struct.unpack_from("<IHHHHIIH", tail, index)
        except struct.error as err:
            raise ApkError("truncated end-of-central-directory record") from err
        _, _, _, _, entries, cd_size, cd_offset, _ = fields
        if 0xFFFFFFFF in (cd_size, cd_offset) or entries == 0xFFFF:
            locator = index - 20
            if locator < 0:
                raise ApkError("truncated ZIP64 locator")
            if tail[locator : locator + 4] != b"PK\x06\x07":
                raise ApkError("missing ZIP64 locator")
            eocd64_offset = struct.unpack_from("<IIQI", tail, locator)[2]
            _, record = fetch_range(cdn_url, 56, eocd64_offset, eocd64_offset + 55)
            zip64 = struct.unpack_from("<IQHHIIQQQQ", record, 0)
            entries, cd_size, cd_offset = zip64[7], zip64[8], zip64[9]
        if cd_size > MAX_DIRECTORY_BYTES:
            raise ApkError("central directory too large")
        # Some archives carry data ahead of the ZIP; measure and absorb the shift.
        shift = (tail_start + index) - (cd_offset + cd_size)
        return total, cd_offset + shift, cd_size, entries, tail, tail_start, shift

def parse_central_directory(data: bytes) -> list[dict]:
    entries = []
    pos = 0
    while pos + 46 <= len(data) and data[pos : pos + 4] == CENTRAL_SIGNATURE:
        fields = struct.unpack_from("<IHHHHHHIIIHHHHHII", data, pos)
        method, comp_size, uncomp_size = fields[4], fields[8], fields[9]
        name_len, extra_len, comment_len = fields[10], fields[11], fields[12]
        local_offset = fields[16]
        name_start = pos + 46
        name = data[name_start : name_start + name_len].decode("utf-8", "replace")
        extra = data[name_start + name_len : name_start + name_len + extra_len]
        cursor = 0
        while cursor + 4 <= len(extra):
            header_id, size = struct.unpack_from("<HH", extra, cursor)
            body = extra[cursor + 4 : cursor + 4 + size]
            cursor += 4 + size
            if header_id == 0x0001:  # ZIP64 extended information
                used = 0
                for index, current in enumerate((uncomp_size, comp_size, local_offset)):
                    if current == 0xFFFFFFFF and used + 8 <= len(body):
                        value = struct.unpack_from("<Q", body, used)[0]
                        used += 8
                        if index == 0:
                            uncomp_size = value
                        elif index == 1:
                            comp_size = value
                        else:
                            local_offset = value
        entries.append({"name": name, "method": method, "compressed": comp_size, "size": uncomp_size, "offset": local_offset})
        pos = name_start + name_len + extra_len + comment_len
    return entries


def parse_string_pool(buf: bytes, pos: int) -> list[str]:
    string_count, _style_count, flags, strings_start, _styles_start = struct.unpack_from("<IIIII", buf, pos + 8)
    offsets = struct.unpack_from(f"<{string_count}I", buf, pos + 28)
    base = pos + strings_start
    utf8 = bool(flags & 0x100)
    strings = []
    for offset in offsets:
        cursor = base + offset
        if utf8:
            length = buf[cursor]
            cursor += 1
            if length & 0x80:
                length = ((length & 0x7F) << 8) | buf[cursor]
                cursor += 1
            byte_length = buf[cursor]
            cursor += 1
            if byte_length & 0x80:
                byte_length = ((byte_length & 0x7F) << 8) | buf[cursor]
                cursor += 1
            strings.append(buf[cursor : cursor + byte_length].decode("utf-8", "replace"))
        else:
            length = struct.unpack_from("<H", buf, cursor)[0]
            cursor += 2
            if length & 0x8000:
                length = ((length & 0x7FFF) << 16) | struct.unpack_from("<H", buf, cursor)[0]
                cursor += 2
            strings.append(buf[cursor : cursor + 2 * length].decode("utf-16-le", "replace"))
    return strings


def attribute_value(strings: list[str], raw: int, data_type: int, data: int):
    if raw != 0xFFFFFFFF and raw < len(strings):
        return strings[raw]
    if data_type == 0x03:  # TYPE_STRING
        return strings[data] if data < len(strings) else None
    if data_type in (0x10, 0x11):  # TYPE_INT_DEC / TYPE_INT_HEX
        return struct.unpack("<i", struct.pack("<I", data))[0]
    if data_type == 0x12:  # TYPE_INT_BOOLEAN
        return data != 0
    return None


def parse_manifest(buf: bytes) -> dict:
    """Decode the facts MeowPack needs from compiled AndroidManifest.xml."""
    if len(buf) < 8 or struct.unpack_from("<H", buf, 0)[0] != 0x0003:
        raise ApkError("not a binary XML document")
    strings: list[str] = []
    result = {"package": None, "version_code": None, "version_name": None, "min_sdk": None, "target_sdk": None,
              "compile_sdk": None, "permissions": []}
    pos = struct.unpack_from("<H", buf, 2)[0]
    while pos + 8 <= len(buf):
        chunk_type, header_size, chunk_size = struct.unpack_from("<HHI", buf, pos)
        if chunk_size < 8 or pos + chunk_size > len(buf):
            break
        if chunk_type == 0x0001:  # RES_STRING_POOL_TYPE
            strings = parse_string_pool(buf, pos)
        elif chunk_type == 0x0102:  # RES_XML_TYPE_START_ELEMENT
            try:
                ext = pos + header_size
                name = strings[struct.unpack_from("<I", buf, ext + 4)[0]]
                attribute_start, attribute_size, attribute_count = struct.unpack_from("<HHH", buf, ext + 8)
                attrs = {}
                cursor = ext + attribute_start
                stride = attribute_size or 20
                for _ in range(attribute_count):
                    _ns, attr_name, raw = struct.unpack_from("<III", buf, cursor)
                    size, _res0, data_type, data = struct.unpack_from("<HBBI", buf, cursor + 12)
                    if size != 8:
                        raise ApkError("unexpected attribute value size")
                    key = strings[attr_name] if attr_name < len(strings) else str(attr_name)
                    attrs[key] = attribute_value(strings, raw, data_type, data)
                    cursor += stride
            except (struct.error, IndexError):
                pass
            if name == "manifest":
                result["package"] = attrs.get("package")
                result["version_code"] = attrs.get("versionCode")
                result["version_name"] = attrs.get("versionName")
                result["compile_sdk"] = attrs.get("compileSdkVersion")
            elif name == "uses-sdk":
                result["min_sdk"] = attrs.get("minSdkVersion")
                result["target_sdk"] = attrs.get("targetSdkVersion")
            elif name.startswith("uses-permission"):
                permission = attrs.get("name")
                if isinstance(permission, str) and permission not in result["permissions"]:
                    result["permissions"].append(permission)
        pos += chunk_size
    return result


def inspect_asset(url: str) -> dict:
    cdn_url = resolve_download_url(url)
    total, cd_offset, cd_size, _entries, tail, tail_start, shift = locate_central_directory(cdn_url)
    if cd_offset < tail_start:
        _, directory = fetch_range(cdn_url, cd_size, cd_offset, cd_offset + cd_size - 1)
    else:
        directory = tail[cd_offset - tail_start : cd_offset - tail_start + cd_size]
    entries = parse_central_directory(directory)
    manifest = next((entry for entry in entries if entry["name"] == "AndroidManifest.xml"), None)
    if manifest is None:
        raise ApkError("no AndroidManifest.xml (not an APK)")
    if manifest["compressed"] > MAX_MANIFEST_BYTES:
        raise ApkError("manifest unexpectedly large")
    local = manifest["offset"] + shift
    header_len = min(8192, total - local)
    _, header = fetch_range(cdn_url, header_len, local, local + header_len - 1)
    if header[:4] != LOCAL_SIGNATURE:
        raise ApkError("bad local header")
    name_len, extra_len = struct.unpack_from("<HH", header, 26)
    data_start = local + 30 + name_len + extra_len
    _, payload = fetch_range(cdn_url, manifest["compressed"], data_start, data_start + manifest["compressed"] - 1)
    if manifest["method"] == 8:
        payload = zlib.decompress(payload, -15)
    elif manifest["method"] != 0:
        raise ApkError("unsupported compression")
    facts = parse_manifest(payload)
    if not facts.get("package"):
        raise ApkError("package name missing from manifest")
    abis = sorted({m.group(1) for entry in entries if (m := re.match(r"lib/([^/]+)/[^/]+\.so$", entry["name"]))})
    facts["abis"] = [abi for abi in abis if abi in KNOWN_ABIS]
    facts["files"] = len(entries)
    return facts


def inspect_repo(full_name: str, extra: dict | None = None) -> dict:
    releases = load_json(github_cache_file("api", f"/repos/{full_name}/releases?per_page=100?json"))
    data = releases.get("data") if releases else None
    release, assets = choose_release(data)
    if release is None:
        return {"repo": full_name, "ok": False, "reason": "no release with an APK asset"}
    asset = assets[0]
    cache_file = cache_path("apk", f"{asset.get('id') or asset.get('name')}.json")
    cached = load_json(cache_file)
    if cached is not None:
        return {"repo": full_name, **cached}
    url = asset["browser_download_url"]
    started = time.time()
    try:
        facts = inspect_asset(url)
        result = {"ok": True, **facts}
    except (ApkError, RangeIgnored, struct.error, zlib.error) as err:
        result = {"ok": False, "reason": str(err) or err.__class__.__name__}
    except Exception as err:  # never let one bad asset abort the whole run
        result = {"ok": False, "reason": f"{err.__class__.__name__}: {err}"}
    result.update({
        "asset_id": asset.get("id"),
        "asset": asset.get("name"),
        "url": url,
        "size": asset.get("size"),
        "digest": asset.get("digest"),
        "tag": release.get("tag_name"),
        "release_id": release.get("id"),
        "published_at": release.get("published_at"),
        "prerelease": bool(release.get("prerelease")),
        "html_url": release.get("html_url"),
        "seconds": round(time.time() - started, 2),
    })
    save_json(cache_file, result)
    return {"repo": full_name, **result}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--workers", type=int, default=10)
    parser.add_argument("--only", action="append", default=[], metavar="OWNER/REPO")
    args = parser.parse_args()

    summary = load_json(cache_path("github-summary.json"), default={})
    repos = list((summary.get("canonical") or {}).values()) or [
        repo for entry in (load_json(os.path.join(HERE, "catalog.json"), default=[])) if (repo := repo_from_url(entry.get("release")))
    ]
    if args.only:
        wanted = {name.lower() for name in args.only}
        repos = [repo for repo in repos if repo.lower() in wanted]

    print(f"inspecting APKs for {len(repos)} repositories", file=sys.stderr)
    results = []
    started = time.time()
    with futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for result in pool.map(inspect_repo, repos):
            results.append(result)
            done = len(results)
            if done % 50 == 0 or done == len(repos):
                ok = sum(1 for item in results if item.get("ok"))
                print(f"  {done}/{len(repos)} ok={ok} ({time.time() - started:.0f}s)", file=sys.stderr, flush=True)

    ok = [item for item in results if item.get("ok")]
    failed = [item for item in results if not item.get("ok")]
    # A targeted --only run must not replace the full catalogue summary.
    summary_file = cache_path("apk-summary.json" if not args.only else "apk-summary-partial.json")
    save_json(summary_file, {"fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "results": results})
    print(json.dumps({"inspected": len(results), "ok": len(ok), "failed": len(failed)}))
    reasons = {}
    for item in failed:
        key = re.sub(r"HTTP \d+", "HTTP nnn", str(item.get("reason")))[:60]
        reasons[key] = reasons.get(key, 0) + 1
    for reason, count in sorted(reasons.items(), key=lambda pair: -pair[1])[:15]:
        print(f"  {count:4d}  {reason}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
