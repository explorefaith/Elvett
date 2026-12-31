"""Synthetic, harmless APK/AXML/DEX fixture builders for scanner tests.

Only used to exercise the parsers; nothing here executes any code.
"""

from __future__ import annotations

import io
import struct
import zipfile
from typing import Any


def _align4(data: bytearray) -> None:
    while len(data) % 4:
        data.append(0)


def _uleb(value: int) -> bytes:
    out = bytearray()
    while True:
        byte = value & 0x7F
        value >>= 7
        if value:
            out.append(byte | 0x80)
        else:
            out.append(byte)
            return bytes(out)


def _utf8_len(value: int) -> bytes:
    if value < 0x80:
        return bytes([value])
    return bytes([(value >> 8) | 0x80, value & 0xFF])


def _collect_element_strings(node: tuple[str, dict[str, Any], list[Any]], out: list[str]) -> None:
    name, attrs, children = node
    if name not in out:
        out.append(name)
    for key, value in attrs.items():
        if key not in out:
            out.append(key)
        if isinstance(value, str) and value not in out:
            out.append(value)
    for child in children:
        _collect_element_strings(child, out)


def build_axml(root: tuple[str, dict[str, Any], list[Any]]) -> bytes:
    strings: list[str] = []
    _collect_element_strings(root, strings)
    index = {value: idx for idx, value in enumerate(strings)}

    encoded = []
    for value in strings:
        raw = value.encode("utf-8")
        encoded.append(_utf8_len(len(value)) + _utf8_len(len(raw)) + raw + b"\x00")
    offsets = []
    cursor = 0
    for item in encoded:
        offsets.append(cursor)
        cursor += len(item)
    strings_start = 28 + 4 * len(strings)
    pool_body = b"".join(struct.pack("<I", offset) for offset in offsets) + b"".join(encoded)
    pool_size = 28 + len(pool_body)
    pool = struct.pack(
        "<HHIIIIII",
        0x0001, 28, pool_size, len(strings), 0, 0x100, strings_start, 0,
    ) + pool_body

    chunks: list[bytes] = [pool]

    def start_element(name: str, attrs: dict[str, Any]) -> bytes:
        attr_chunks = bytearray()
        count = 0
        for key, value in attrs.items():
            name_idx = index[key]
            if isinstance(value, bool):
                attr_chunks += struct.pack(
                    "<IIIHBBI", 0xFFFFFFFF, name_idx, 0xFFFFFFFF, 8, 0, 0x12, 0xFFFFFFFF if value else 0
                )
            elif isinstance(value, int):
                attr_chunks += struct.pack(
                    "<IIIHBBI", 0xFFFFFFFF, name_idx, 0xFFFFFFFF, 8, 0, 0x10, value & 0xFFFFFFFF
                )
            else:
                string_idx = index[str(value)]
                attr_chunks += struct.pack("<IIIHBBI", 0xFFFFFFFF, name_idx, string_idx, 8, 0, 0x03, string_idx)
            count += 1
        body = struct.pack(
            "<IIHHHHHH",
            0xFFFFFFFF, index[name], 20, 20, count, 0, 0, 0,
        )
        size = 16 + len(body) + len(attr_chunks)
        header = struct.pack("<HHIII", 0x0102, 16, size, 1, 0xFFFFFFFF)
        return header + body + bytes(attr_chunks)

    def end_element(name: str) -> bytes:
        return struct.pack("<HHIIIII", 0x0103, 16, 24, 1, 0xFFFFFFFF, 0xFFFFFFFF, index[name])

    def walk(node: tuple[str, dict[str, Any], list[Any]]) -> None:
        name, attrs, children = node
        chunks.append(start_element(name, attrs))
        for child in children:
            walk(child)
        chunks.append(end_element(name))

    walk(root)
    body = b"".join(chunks)
    total = 8 + len(body)
    header = struct.pack("<HHI", 0x0003, 8, total)
    data = bytearray(header + body)
    _align4(data)
    return bytes(data)


def build_dex(class_specs: list[dict[str, Any]]) -> bytes:
    """Build a minimal DEX with one method per class.

    class_specs: [{"name": "Lcom/example/App;", "strings": [...], "invokes": [(class_desc, method_name), ...]}]
    """
    strings: list[str] = ["V"]

    def add_string(value: str) -> int:
        if value not in strings:
            strings.append(value)
        return strings.index(value)

    types: list[str] = ["V"]

    def add_type(desc: str) -> int:
        add_string(desc)
        if desc not in types:
            types.append(desc)
        return types.index(desc)

    for spec in class_specs:
        add_string(spec["name"])
        add_type(spec["name"])
        for value in spec.get("strings", []):
            add_string(value)
        for class_desc, method_name in spec.get("invokes", []):
            add_string(method_name)
            add_type(class_desc)
    add_string("onCreate")
    add_string("V")

    proto_idx = 0
    protos = [(add_string("V"), add_type("V"), 0)]

    methods: list[tuple[int, int, int]] = []  # class_type_idx, proto_idx, name_idx
    method_index_by_ref: dict[tuple[str, str], int] = {}

    def method_index(class_desc: str, method_name: str) -> int:
        key = (class_desc, method_name)
        if key in method_index_by_ref:
            return method_index_by_ref[key]
        idx = len(methods)
        methods.append((add_type(class_desc), proto_idx, add_string(method_name)))
        method_index_by_ref[key] = idx
        return idx

    class_entries = []
    for spec in class_specs:
        own_method_idx = method_index(spec["name"], "onCreate")
        for class_desc, method_name in spec.get("invokes", []):
            method_index(class_desc, method_name)
        class_entries.append((spec, own_method_idx))

    # Build data section first.
    data = bytearray()
    header_size = 0x70
    string_ids_off = header_size
    type_ids_off = string_ids_off + 4 * len(strings)
    proto_ids_off = type_ids_off + 4 * len(types)
    method_ids_off = proto_ids_off + 12 * len(protos)
    class_defs_off = method_ids_off + 8 * len(methods)
    data_off = (class_defs_off + 32 * len(class_specs) + 3) & ~3

    string_offsets = []
    for value in strings:
        string_offsets.append(data_off + len(data))
        raw = value.encode("utf-8")
        data += _uleb(len(value)) + raw + b"\x00"
    while (data_off + len(data)) % 4:
        data.append(0)

    code_offsets: dict[int, int] = {}
    for spec, own_method_idx in class_entries:
        insns: list[int] = []
        for text in spec.get("strings", []):
            insns.extend([0x001A, add_string(text)])
        for class_desc, method_name in spec.get("invokes", []):
            target_idx = method_index(class_desc, method_name)
            insns.extend([0x0071, target_idx, 0])
        insns.append(0x000E)
        code_offsets[own_method_idx] = data_off + len(data)
        header = struct.pack(
            "<HHHHII",
            1, 0, 2, 0, 0, len(insns),
        )
        data += header + b"".join(struct.pack("<H", unit) for unit in insns)

    class_data_offsets: dict[int, int] = {}
    for class_pos, (spec, own_method_idx) in enumerate(class_entries):
        class_data_offsets[class_pos] = data_off + len(data)
        data += _uleb(0) + _uleb(0) + _uleb(1) + _uleb(0)
        data += _uleb(own_method_idx) + _uleb(1) + _uleb(code_offsets[own_method_idx])

    # Tables.
    string_ids = b"".join(struct.pack("<I", offset) for offset in string_offsets)
    type_ids = b"".join(struct.pack("<I", add_string(desc)) for desc in types)
    proto_table = b"".join(struct.pack("<III", shorty, ret, 0) for shorty, ret, _ in protos)
    method_table = b"".join(struct.pack("<HHI", cls, proto, name) for cls, proto, name in methods)
    class_defs = bytearray()
    for class_pos, (spec, _) in enumerate(class_entries):
        class_idx = add_type(spec["name"])
        class_defs += struct.pack(
            "<IIIIIIII",
            class_idx, 1, 0xFFFFFFFF, 0, 0xFFFFFFFF, 0, class_data_offsets[class_pos], 0,
        )
    file_size = data_off + len(data)
    header = bytearray(header_size)
    header[0:8] = b"dex\n035\x00"
    struct.pack_into("<I", header, 32, file_size)
    struct.pack_into("<I", header, 36, header_size)
    struct.pack_into("<I", header, 40, 0x12345678)
    struct.pack_into("<I", header, 56, len(strings))
    struct.pack_into("<I", header, 60, string_ids_off)
    struct.pack_into("<I", header, 64, len(types))
    struct.pack_into("<I", header, 68, type_ids_off)
    struct.pack_into("<I", header, 72, len(protos))
    struct.pack_into("<I", header, 76, proto_ids_off)
    struct.pack_into("<I", header, 80, 0)
    struct.pack_into("<I", header, 84, 0)
    struct.pack_into("<I", header, 88, len(methods))
    struct.pack_into("<I", header, 92, method_ids_off)
    struct.pack_into("<I", header, 96, len(class_specs))
    struct.pack_into("<I", header, 100, class_defs_off)
    tables = string_ids + type_ids + proto_table + method_table + bytes(class_defs)
    padding = b"\x00" * (data_off - (class_defs_off + len(class_defs)))
    return bytes(header) + tables + padding + bytes(data)


def build_apk(
    manifest: tuple[str, dict[str, Any], list[Any]],
    dex: bytes | None = None,
    extra_files: dict[str, bytes] | None = None,
) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("AndroidManifest.xml", build_axml(manifest))
        archive.writestr("classes.dex", dex if dex is not None else build_dex([{"name": "Lcom/example/App;", "strings": ["hello"], "invokes": []}]))
        for name, data in (extra_files or {}).items():
            archive.writestr(name, data)
    return buffer.getvalue()


def build_signed_apk_with_v2_block(apk_bytes: bytes, certificates: list[bytes]) -> bytes:
    """Wrap an existing APK with a synthetic v2 APK Signing Block containing certs."""
    eocd_pos = apk_bytes.rfind(b"PK\x05\x06")
    if eocd_pos < 0:
        raise ValueError("APK is missing EOCD")
    cd_offset = struct.unpack_from("<I", apk_bytes, eocd_pos + 16)[0]
    prefix = apk_bytes[:cd_offset]
    suffix = apk_bytes[cd_offset:]

    def lp(payload: bytes) -> bytes:
        return struct.pack("<I", len(payload)) + payload

    certs_blob = b"".join(lp(cert) for cert in certificates)
    signed_data = lp(b"") + lp(certs_blob) + lp(b"")
    signer = lp(signed_data) + lp(b"") + lp(b"")
    signers = lp(signer)
    v2_value = lp(signers)
    pair = struct.pack("<QI", 4 + len(v2_value), 0x7109871A) + v2_value
    block_size = len(pair) + 8 + 16
    block = struct.pack("<Q", block_size) + pair + struct.pack("<Q", block_size) + b"APK Sig Block 42"
    new_cd_offset = len(prefix) + len(block)
    new_suffix = bytearray(suffix)
    eocd_in_suffix = eocd_pos - cd_offset
    struct.pack_into("<I", new_suffix, eocd_in_suffix + 16, new_cd_offset)
    return prefix + block + bytes(new_suffix)
