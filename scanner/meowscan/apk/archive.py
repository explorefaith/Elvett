"""Safe, bounded APK archive inspection.

APK bytes are read into memory by the worker (never executed), hashed and
opened as a ZIP archive. Every entry read is bounded by uncompressed size and
archive-bomb heuristics; manifest and DEX bytes are parsed by the sibling
modules.
"""

from __future__ import annotations

import io
import re
import zipfile
from typing import Any

from .axml import parse_axml
from .dex import parse_dexes
from .signature import analyze_signature

MAX_ENTRIES = 25_000
MAX_MANIFEST_BYTES = 8 * 1024 * 1024
MAX_DEX_BYTES_PER_FILE = 24 * 1024 * 1024
MAX_DEX_TOTAL_BYTES = 96 * 1024 * 1024
MAX_RESOURCE_BYTES = 24 * 1024 * 1024
MAX_ASSET_FILE_BYTES = 1024 * 1024
MAX_ASSET_TOTAL_BYTES = 12 * 1024 * 1024
MAX_ASSET_FILES = 400
MAX_STRINGS_FROM_BYTES = 60_000
ASCII_STRING_RE = re.compile(rb"[\x20-\x7e]{5,}")
UTF16_STRING_RE = re.compile(rb"(?:[\x20-\x7e]\x00){5,}")
DEX_NAME_RE = re.compile(r"^classes\d*\.dex$", re.IGNORECASE)

SENSITIVE_ASSET_SUFFIXES = (
    ".json", ".xml", ".txt", ".js", ".mjs", ".html", ".htm", ".properties",
    ".yaml", ".yml", ".env", ".cfg", ".ini", ".csv", ".md", ".gradle", ".kts",
)


class ArchiveError(Exception):
    pass


def _read_capped(zf: zipfile.ZipFile, info: zipfile.ZipInfo, cap: int) -> bytes:
    with zf.open(info, "r") as handle:
        data = handle.read(cap + 1)
    if len(data) > cap:
        raise ArchiveError(f"Entry {info.filename} exceeds the size cap.")
    return data


def extract_printable_strings(raw: bytes, limit: int = MAX_STRINGS_FROM_BYTES) -> list[str]:
    found: list[str] = []
    seen: set[str] = set()
    for match in ASCII_STRING_RE.finditer(raw):
        text = match.group(0).decode("latin-1", errors="replace").strip()
        if 5 <= len(text) <= 2000 and text not in seen:
            seen.add(text)
            found.append(text)
            if len(found) >= limit:
                return found
    for match in UTF16_STRING_RE.finditer(raw):
        text = match.group(0).decode("utf-16-le", errors="replace").strip()
        if 5 <= len(text) <= 2000 and text not in seen:
            seen.add(text)
            found.append(text)
            if len(found) >= limit:
                return found
    return found


def analyze_archive(apk_bytes: bytes, apk_path: str | None = None) -> dict[str, Any]:
    if len(apk_bytes) < 22 or apk_bytes[:2] != b"PK":
        raise ArchiveError("The file is not a ZIP/APK archive.")
    errors: list[str] = []
    warnings: list[str] = []
    try:
        zf = zipfile.ZipFile(io.BytesIO(apk_bytes), "r")
    except Exception as error:
        raise ArchiveError(f"The APK archive could not be opened: {error}")

    with zf:
        infos = zf.infolist()
        if len(infos) > MAX_ENTRIES:
            raise ArchiveError("The APK archive has too many entries.")
        names = [info.filename for info in infos]
        duplicate_names = len(names) - len(set(names))
        traversal_entries = []
        encrypted_entries = []
        total_uncompressed = 0
        suspicious_ratio = []
        for info in infos:
            name = info.filename
            parts = name.replace("\\", "/").split("/")
            if name.startswith("/") or "\\" in name or ".." in parts:
                traversal_entries.append(name[:200])
            if info.flag_bits & 0x1:
                encrypted_entries.append(name[:200])
            total_uncompressed += max(0, info.file_size)
            if info.file_size > 20 * 1024 * 1024 and info.compress_size > 0 and info.file_size / max(1, info.compress_size) > 250:
                suspicious_ratio.append(name[:200])
        if traversal_entries:
            warnings.append("Archive contains unsafe path entries.")
        if duplicate_names:
            warnings.append("Archive contains duplicate entry names.")
        if encrypted_entries:
            warnings.append("Archive contains encrypted entries.")
        if suspicious_ratio:
            warnings.append("Archive contains very high compression ratio entries.")
        if total_uncompressed > 600 * 1024 * 1024:
            warnings.append("Archive expands to an unusually large size.")

        info_by_name = {info.filename: info for info in infos}
        manifest_info = info_by_name.get("AndroidManifest.xml")
        if manifest_info is None:
            raise ArchiveError("AndroidManifest.xml is missing from the APK.")
        if manifest_info.file_size > MAX_MANIFEST_BYTES:
            raise ArchiveError("AndroidManifest.xml is too large.")
        manifest_bytes = _read_capped(zf, manifest_info, MAX_MANIFEST_BYTES)
        manifest_tree = None
        manifest_error = None
        try:
            manifest_tree = parse_axml(manifest_bytes)
        except Exception as error:
            manifest_error = str(error)
            errors.append(f"AndroidManifest.xml could not be parsed: {error}")

        dex_files: list[tuple[str, bytes]] = []
        dex_total = 0
        dex_skipped = []
        for info in infos:
            if not DEX_NAME_RE.match(info.filename):
                continue
            if info.file_size > MAX_DEX_BYTES_PER_FILE:
                dex_skipped.append(info.filename)
                warnings.append(f"{info.filename} was skipped because it is too large.")
                continue
            if dex_total + info.file_size > MAX_DEX_TOTAL_BYTES:
                dex_skipped.append(info.filename)
                warnings.append("Remaining DEX files were skipped to respect the analysis budget.")
                break
            try:
                blob = _read_capped(zf, info, MAX_DEX_BYTES_PER_FILE)
            except Exception as error:
                errors.append(f"{info.filename} could not be read: {error}")
                continue
            dex_total += len(blob)
            dex_files.append((info.filename, blob))
        dex_result = parse_dexes(dex_files) if dex_files else {
            "dex_count": 0, "dex_labels": [], "class_names": [], "method_refs": [],
            "class_method_refs": {}, "class_strings": {}, "strings": [], "strings_truncated": False, "errors": [],
        }
        if dex_result.get("errors"):
            errors.extend(dex_result["errors"][:10])

        resource_strings: list[str] = []
        seen_resource_strings: set[str] = set()
        asset_files_scanned = 0
        asset_bytes_total = 0
        asset_names: list[str] = []

        def add_strings(values: list[str]) -> None:
            for value in values:
                if value not in seen_resource_strings and len(resource_strings) < MAX_STRINGS_FROM_BYTES:
                    seen_resource_strings.add(value)
                    resource_strings.append(value)

        if "resources.arsc" in info_by_name:
            info = info_by_name["resources.arsc"]
            if info.file_size <= MAX_RESOURCE_BYTES:
                try:
                    resource_strings.extend(extract_printable_strings(_read_capped(zf, info, MAX_RESOURCE_BYTES)))
                    seen_resource_strings = set(resource_strings)
                except Exception as error:
                    errors.append(f"resources.arsc could not be read: {error}")
            else:
                warnings.append("resources.arsc exceeds the resource scanning limit.")

        for info in infos:
            name = info.filename
            lower = name.lower()
            is_asset_text = lower.startswith("assets/") and (
                lower.endswith(SENSITIVE_ASSET_SUFFIXES) or "." not in lower.rsplit("/", 1)[-1]
            )
            is_raw_resource = lower.startswith("res/raw/") or lower.startswith("res/xml/")
            if not (is_asset_text or is_raw_resource):
                continue
            if asset_files_scanned >= MAX_ASSET_FILES or asset_bytes_total >= MAX_ASSET_TOTAL_BYTES:
                break
            if info.file_size > MAX_ASSET_FILE_BYTES:
                continue
            try:
                blob = _read_capped(zf, info, MAX_ASSET_FILE_BYTES)
            except Exception:
                continue
            asset_files_scanned += 1
            asset_bytes_total += len(blob)
            asset_names.append(name[:200])
            add_strings(extract_printable_strings(blob, limit=4000))

        v1_files = [
            name for name in names
            if name.upper().startswith("META-INF/") and name.upper().endswith((".RSA", ".DSA", ".EC", ".SF"))
        ]

        def v1_reader(name: str) -> bytes:
            info = info_by_name.get(name)
            if info is None or info.file_size > 2 * 1024 * 1024:
                return b""
            return _read_capped(zf, info, 2 * 1024 * 1024)

        signature = analyze_signature(apk_bytes, apk_path, v1_files, v1_reader)

        abis = sorted({
            match.group(1)
            for name in names
            if (match := re.match(r"^lib/([^/]+)/[^/]+\.so$", name))
        })
        native_libs = [name for name in names if name.startswith("lib/") and name.endswith(".so")][:200]
        has_flutter = (
            any(name == "lib/libflutter.so" or name.endswith("/libflutter.so") for name in names)
            or any(name.startswith("assets/flutter_assets/") for name in names)
            or any("io/flutter/" in cls for cls in dex_result.get("class_names", [])[:5000])
        )
        has_react_native = any(name == "lib/libreactnativejni.so" for name in names) or any(
            "com/facebook/react/" in cls for cls in dex_result.get("class_names", [])[:5000]
        )
        has_unity = any(name == "lib/libunity.so" or name == "lib/libil2cpp.so" for name in names)
        has_webview = any(
            any("Landroid/webkit/WebView" in ref for ref in refs)
            for refs in dex_result.get("class_method_refs", {}).values()
        ) or any("Landroid/webkit/WebView" in s for s in dex_result.get("strings", []))

    return {
        "manifest_tree": manifest_tree,
        "manifest_error": manifest_error,
        "dex": dex_result,
        "resource_strings": resource_strings,
        "asset_files": asset_names,
        "signature": signature,
        "zip": {
            "entry_count": len(infos),
            "total_uncompressed_bytes": total_uncompressed,
            "duplicate_names": duplicate_names,
            "traversal_entries": traversal_entries[:20],
            "encrypted_entries": encrypted_entries[:20],
            "suspicious_ratio_entries": suspicious_ratio[:20],
            "dex_skipped": dex_skipped,
            "has_manifest": True,
        },
        "native": {
            "abis": abis,
            "native_libs": native_libs,
            "technologies": [
                name
                for name, present in (
                    ("flutter", has_flutter),
                    ("react_native", has_react_native),
                    ("unity", has_unity),
                    ("webview", has_webview),
                )
                if present
            ],
        },
        "warnings": warnings,
        "errors": errors,
    }
