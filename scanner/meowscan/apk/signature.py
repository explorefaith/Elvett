"""APK signing scheme inspection and certificate fingerprint extraction.

Supports v1 (JAR/PKCS#7), v2 and v3 APK Signing Block certificate extraction.
Cryptographic verification is delegated to Android's apksigner when it is
available in the isolated scanner environment; otherwise the result is
explicitly marked unverified rather than assumed valid.
"""

from __future__ import annotations

import hashlib
import os
import re
import shutil
import struct
import subprocess
from typing import Any

APK_SIG_BLOCK_MAGIC = b"APK Sig Block 42"
V2_BLOCK_ID = 0x7109871A
V3_BLOCK_ID = 0xF05368C0
V31_BLOCK_ID = 0x1B93AD61
MAX_CERT_BYTES = 128 * 1024


def _der_tlv(data: bytes, offset: int) -> tuple[int, int, int, int] | None:
    """Return (tag, content_start, content_len, next_offset) or None."""
    if offset < 0 or offset + 2 > len(data):
        return None
    tag = data[offset]
    pos = offset + 1
    first_len = data[pos]
    pos += 1
    if first_len < 0x80:
        length = first_len
    elif first_len == 0x80:
        return None  # indefinite length unsupported
    else:
        count = first_len & 0x7F
        if count > 4 or pos + count > len(data):
            return None
        length = int.from_bytes(data[pos : pos + count], "big")
        pos += count
    if length < 0 or pos + length > len(data):
        return None
    return tag, pos, length, pos + length


def _der_children(data: bytes, start: int, length: int) -> list[tuple[int, int, int, int, int]]:
    """Return list of (offset, tag, content_start, content_len, end)."""
    children = []
    pos = start
    end = start + length
    guard = 0
    while pos < end and guard < 10_000:
        guard += 1
        tlv = _der_tlv(data, pos)
        if tlv is None:
            break
        tag, content_start, content_len, next_offset = tlv
        if next_offset > end:
            break
        children.append((pos, tag, content_start, content_len, next_offset))
        pos = next_offset
    return children


def extract_pkcs7_certificates(der: bytes) -> list[bytes]:
    """Extract DER certificates from a PKCS#7 SignedData structure."""
    top = _der_tlv(der, 0)
    if top is None or top[0] != 0x30:
        return []
    _, content_start, content_len, _ = top
    content_children = _der_children(der, content_start, content_len)
    signed_data_span = None
    for child in content_children:
        if child[1] == 0xA0:
            inner = _der_children(der, child[2], child[3])
            for inner_child in inner:
                if inner_child[1] == 0x30:
                    signed_data_span = inner_child
                    break
            break
    if signed_data_span is None:
        return []
    _, _, sd_start, sd_len, _ = signed_data_span
    certs: list[bytes] = []
    for child in _der_children(der, sd_start, sd_len):
        if child[1] == 0xA0:
            # Unsigned attribute tag is also context-specific; certificates are
            # a constructed [0] IMPLICIT SET OF CertificateChoices.
            for cert in _der_children(der, child[2], child[3]):
                if cert[1] == 0x30 and cert[4] - cert[0] <= MAX_CERT_BYTES:
                    certs.append(der[cert[0] : cert[4]])
            if certs:
                break
    return certs


def _read_u32(data: bytes, offset: int) -> int | None:
    if offset < 0 or offset + 4 > len(data):
        return None
    return struct.unpack_from("<I", data, offset)[0]


def _read_u64(data: bytes, offset: int) -> int | None:
    if offset < 0 or offset + 8 > len(data):
        return None
    return struct.unpack_from("<Q", data, offset)[0]


def _length_prefixed(data: bytes, offset: int) -> tuple[bytes, int] | None:
    length = _read_u32(data, offset)
    if length is None or length > len(data) or offset + 4 + length > len(data):
        return None
    return data[offset + 4 : offset + 4 + length], offset + 4 + length


def _parse_v2_certificates(value: bytes) -> list[bytes]:
    certs: list[bytes] = []
    signers_blob, _ = _length_prefixed(value, 0)
    if signers_blob is None:
        return certs
    pos = 0
    guard = 0
    while pos < len(signers_blob) and guard < 128:
        guard += 1
        signer_result = _length_prefixed(signers_blob, pos)
        if signer_result is None:
            break
        signer, pos = signer_result
        signed_data_result = _length_prefixed(signer, 0)
        if signed_data_result is None:
            continue
        signed_data, _ = signed_data_result
        cursor = 0
        digests_result = _length_prefixed(signed_data, cursor)
        if digests_result is None:
            continue
        _, cursor = digests_result
        certs_result = _length_prefixed(signed_data, cursor)
        if certs_result is None:
            continue
        certs_blob, _ = certs_result
        inner_pos = 0
        inner_guard = 0
        while inner_pos < len(certs_blob) and inner_guard < 64:
            inner_guard += 1
            cert_result = _length_prefixed(certs_blob, inner_pos)
            if cert_result is None:
                break
            cert, inner_pos = cert_result
            if 0 < len(cert) <= MAX_CERT_BYTES:
                certs.append(cert)
    return certs


def parse_apk_signing_block(apk_bytes: bytes) -> dict[str, Any]:
    result: dict[str, Any] = {
        "v2": False,
        "v3": False,
        "v3_1": False,
        "certificates": [],
        "error": None,
    }
    data = apk_bytes
    search_start = max(0, len(data) - 65557)
    eocd = data.rfind(b"PK\x05\x06", search_start)
    if eocd < 0 or eocd + 22 > len(data):
        result["error"] = "EOCD record not found."
        return result
    cd_offset = _read_u32(data, eocd + 16)
    if cd_offset is None or cd_offset < 24 or cd_offset > len(data):
        result["error"] = "Central directory offset is invalid."
        return result
    tail = data[cd_offset - 24 : cd_offset]
    if len(tail) != 24 or tail[8:] != APK_SIG_BLOCK_MAGIC:
        result["error"] = "APK Signing Block magic not found."
        return result
    size2 = _read_u64(data, cd_offset - 24)
    if size2 is None or size2 < 24 or size2 > len(data):
        result["error"] = "APK Signing Block size is invalid."
        return result
    block_start = cd_offset - (size2 + 8)
    if block_start < 0:
        result["error"] = "APK Signing Block start is invalid."
        return result
    size1 = _read_u64(data, block_start)
    if size1 != size2:
        result["error"] = "APK Signing Block sizes disagree."
        return result
    pos = block_start + 8
    pairs_end = cd_offset - 24
    guard = 0
    while pos + 12 <= pairs_end and guard < 1024:
        guard += 1
        pair_len = _read_u64(data, pos)
        if pair_len is None or pair_len < 4 or pair_len > pairs_end - pos:
            break
        pair_id = _read_u32(data, pos + 8)
        value = data[pos + 12 : pos + 8 + pair_len]
        if pair_id == V2_BLOCK_ID:
            result["v2"] = True
            result["certificates"].extend(_parse_v2_certificates(value))
        elif pair_id == V3_BLOCK_ID:
            result["v3"] = True
            result["certificates"].extend(_parse_v2_certificates(value))
        elif pair_id == V31_BLOCK_ID:
            result["v3_1"] = True
            result["certificates"].extend(_parse_v2_certificates(value))
        pos += 8 + pair_len
    return result


def _find_apksigner() -> str | None:
    explicit = os.environ.get("APKSIGNER_PATH", "").strip()
    if explicit and os.path.isfile(explicit) and os.access(explicit, os.X_OK):
        return explicit
    found = shutil.which("apksigner")
    if found:
        return found
    candidates: list[str] = []
    for root in (
        os.environ.get("ANDROID_HOME", ""),
        os.environ.get("ANDROID_SDK_ROOT", ""),
        os.path.expanduser("~/Android/Sdk"),
    ):
        if not root:
            continue
        build_tools = os.path.join(root, "build-tools")
        if os.path.isdir(build_tools):
            for version in sorted(os.listdir(build_tools), reverse=True):
                candidate = os.path.join(build_tools, version, "apksigner")
                if os.path.isfile(candidate) and os.access(candidate, os.X_OK):
                    candidates.append(candidate)
    return candidates[0] if candidates else None


def analyze_signature(apk_bytes: bytes, apk_path: str | None, v1_signature_files: list[str], v1_reader) -> dict[str, Any]:
    schemes = {"v1": False, "v2": False, "v3": False, "v3_1": False}
    certificates: list[bytes] = []
    notes: list[str] = []

    v1_has_sf = any(name.upper().endswith(".SF") for name in v1_signature_files)
    v1_has_block = any(
        name.upper().endswith((".RSA", ".DSA", ".EC")) for name in v1_signature_files
    )
    if v1_has_block:
        schemes["v1"] = True
        if not v1_has_sf:
            notes.append("v1 signature block exists without a matching .SF manifest file.")
        for name in v1_signature_files:
            if not name.upper().endswith((".RSA", ".DSA", ".EC")):
                continue
            try:
                blob = v1_reader(name)
            except Exception:
                continue
            if not blob or len(blob) > 2 * 1024 * 1024:
                continue
            certificates.extend(extract_pkcs7_certificates(blob))

    block = parse_apk_signing_block(apk_bytes)
    if block.get("v2"):
        schemes["v2"] = True
    if block.get("v3"):
        schemes["v3"] = True
    if block.get("v3_1"):
        schemes["v3_1"] = True
    if block.get("certificates"):
        certificates.extend(block["certificates"])
    elif not schemes["v2"] and not schemes["v3"] and not schemes["v1"] and block.get("error"):
        notes.append(block["error"])

    unique_certs: list[bytes] = []
    seen: set[str] = set()
    for cert in certificates:
        digest = hashlib.sha256(cert).hexdigest()
        if digest not in seen and 32 < len(cert) <= MAX_CERT_BYTES:
            seen.add(digest)
            unique_certs.append(cert)

    apksigner_path = _find_apksigner()
    apksigner_result: dict[str, Any] = {"available": False, "verified": None, "output": "", "errors": []}
    if apksigner_path and apk_path:
        apksigner_result["available"] = True
        try:
            completed = subprocess.run(
                [apksigner_path, "verify", "--verbose", "--print-certs", apk_path],
                capture_output=True,
                text=True,
                timeout=90,
                check=False,
            )
            output = (completed.stdout or "") + "\n" + (completed.stderr or "")
            apksigner_result["output"] = output[:4000]
            apksigner_result["verified"] = completed.returncode == 0
            if completed.returncode != 0:
                apksigner_result["errors"].append("apksigner reported an invalid or incomplete signature.")
        except Exception as error:
            apksigner_result["errors"].append(f"apksigner could not run: {error}")
            apksigner_result["verified"] = None

    fingerprints = [hashlib.sha256(cert).hexdigest() for cert in unique_certs]
    colon_fingerprints = [":".join(fp[i : i + 2] for i in range(0, len(fp), 2)).upper() for fp in fingerprints]

    present = any(schemes.values())
    signature_valid = apksigner_result["verified"] if apksigner_result["available"] else None
    if not present:
        verification_note = "No APK signature scheme was detected."
    elif signature_valid is True:
        verification_note = "APK signature verified with apksigner."
    elif signature_valid is False:
        verification_note = "apksigner reported that the APK signature is invalid."
    else:
        verification_note = (
            "Signature scheme(s) detected and certificates extracted, but cryptographic "
            "verification was not available (apksigner not installed on the scanner)."
        )

    return {
        "present": present,
        "schemes": schemes,
        "certificate_sha256": fingerprints,
        "certificate_fingerprint": colon_fingerprints,
        "certificate_count": len(unique_certs),
        "signature_valid": signature_valid,
        "apksigner": apksigner_result,
        "verification_note": verification_note,
        "notes": notes,
    }
