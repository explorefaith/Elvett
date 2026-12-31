"""Defensive Dalvik executable (DEX) metadata and call-reference parser.

This is intentionally read-only and bounded: it parses string/type/method
tables and walks method bytecode only to record invoke targets and string
constants for evidence. It never executes code from the APK.
"""

from __future__ import annotations

import struct
from typing import Any

MAX_STRINGS = 300_000
MAX_CLASSES = 60_000
MAX_METHOD_REFS = 400_000
MAX_CODE_UNITS_PER_DEX = 80_000_000
MAX_CLASS_REFS = 400
MAX_CLASS_STRINGS = 400

INVOKE_OPCODES = set(range(0x6E, 0x73)) | set(range(0x74, 0x79)) | {0xFA, 0xFB}
CONST_STRING = 0x1A
CONST_STRING_JUMBO = 0x1B


def _width_table() -> list[int]:
    widths = [1] * 256
    two = [
        0x02, 0x05, 0x08, 0x13, 0x15, 0x16, 0x19, 0x1A, 0x1C, 0x1F, 0x20, 0x22, 0x23,
        0x29, 0x2D, 0x2E, 0x2F, 0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38,
        0x39, 0x3A, 0x3B, 0x3C, 0x3D, 0xFE, 0xFF,
    ]
    for op in two:
        widths[op] = 2
    for op in range(0x44, 0x6E):
        widths[op] = 2
    for op in range(0x90, 0xB0):
        widths[op] = 2
    for op in range(0xD0, 0xE3):
        widths[op] = 2
    three = [0x03, 0x06, 0x09, 0x14, 0x17, 0x1B, 0x24, 0x25, 0x26, 0x2A, 0x2B, 0x2C, 0xFC, 0xFD]
    for op in three:
        widths[op] = 3
    for op in range(0x6E, 0x73):
        widths[op] = 3
    for op in range(0x74, 0x79):
        widths[op] = 3
    widths[0xFA] = 4
    widths[0xFB] = 4
    widths[0x18] = 5
    return widths


WIDTHS = _width_table()


class DexError(Exception):
    pass


def _read_u32(data: bytes, offset: int) -> int:
    if offset < 0 or offset + 4 > len(data):
        raise DexError("DEX read out of bounds")
    return struct.unpack_from("<I", data, offset)[0]


def _read_u16(data: bytes, offset: int) -> int:
    if offset < 0 or offset + 2 > len(data):
        raise DexError("DEX read out of bounds")
    return struct.unpack_from("<H", data, offset)[0]


def _read_uleb(data: bytes, offset: int) -> tuple[int, int]:
    result = 0
    shift = 0
    for _ in range(5):
        if offset >= len(data):
            raise DexError("Truncated uleb128")
        byte = data[offset]
        offset += 1
        result |= (byte & 0x7F) << shift
        if not (byte & 0x80):
            return result, offset
        shift += 7
    return result, offset


class DexFile:
    def __init__(self, data: bytes, label: str = "classes.dex"):
        if len(data) < 0x70:
            raise DexError("DEX header is too small")
        magic = data[:4]
        if magic != b"dex\n":
            raise DexError("Not a DEX file")
        self.data = data
        self.label = label
        self.header_size = _read_u32(data, 36)
        self.endian_tag = _read_u32(data, 40)
        if self.endian_tag != 0x12345678:
            raise DexError("Unsupported DEX endianness")
        self.strings: list[str] = []
        self.types: list[str] = []
        self.methods: list[tuple[str, str, str]] = []  # class descriptor, name, proto-ish return
        self.class_names: list[str] = []
        self.class_method_refs: dict[str, set[str]] = {}
        self.class_strings: dict[str, set[str]] = {}
        self.global_refs: set[str] = set()
        self._parse()

    def _string_at(self, offset: int) -> str:
        _, pos = _read_uleb(self.data, offset)
        end = self.data.find(b"\x00", pos)
        if end < 0:
            end = min(len(self.data), pos + 65535)
        raw = self.data[pos:end]
        return raw.decode("utf-8", errors="replace")

    def _parse(self) -> None:
        data = self.data
        size_limit = min(len(data), _read_u32(data, 32) or len(data))
        if size_limit <= 0:
            size_limit = len(data)
        string_count = _read_u32(data, 56)
        string_off = _read_u32(data, 60)
        type_count = _read_u32(data, 64)
        type_off = _read_u32(data, 68)
        proto_count = _read_u32(data, 72)
        proto_off = _read_u32(data, 76)
        method_count = _read_u32(data, 88)
        method_off = _read_u32(data, 92)
        class_count = _read_u32(data, 96)
        class_off = _read_u32(data, 100)
        if string_count > MAX_STRINGS:
            raise DexError("DEX string table too large")
        if method_count > MAX_METHOD_REFS:
            raise DexError("DEX method table too large")
        if class_count > MAX_CLASSES:
            raise DexError("DEX class table too large")
        if string_off + string_count * 4 > len(data) or type_off + type_count * 4 > len(data):
            raise DexError("DEX tables exceed file")

        for index in range(string_count):
            off = _read_u32(data, string_off + index * 4)
            if off >= len(data):
                self.strings.append("")
            else:
                try:
                    self.strings.append(self._string_at(off))
                except Exception:
                    self.strings.append("")

        for index in range(type_count):
            idx = _read_u32(data, type_off + index * 4)
            self.types.append(self.strings[idx] if idx < len(self.strings) else "")

        proto_returns: list[str] = []
        if proto_count and proto_off + proto_count * 12 <= len(data):
            for index in range(proto_count):
                base = proto_off + index * 12
                return_type_idx = _read_u32(data, base + 4)
                proto_returns.append(self.types[return_type_idx] if return_type_idx < len(self.types) else "")
        else:
            proto_returns = []

        for index in range(method_count):
            base = method_off + index * 8
            if base + 8 > len(data):
                break
            class_idx = _read_u16(data, base)
            proto_idx = _read_u16(data, base + 2)
            name_idx = _read_u32(data, base + 4)
            class_type = self.types[class_idx] if class_idx < len(self.types) else "L?;"
            name = self.strings[name_idx] if name_idx < len(self.strings) else ""
            ret = proto_returns[proto_idx] if proto_idx < len(proto_returns) else ""
            self.methods.append((class_type, name, ret))

        units_scanned = 0
        for index in range(class_count):
            base = class_off + index * 32
            if base + 32 > len(data):
                break
            class_idx = _read_u32(data, base)
            class_name = self.types[class_idx] if class_idx < len(self.types) else f"Lclass_{index};"
            class_data_off = _read_u32(data, base + 24)
            self.class_names.append(class_name)
            refs = self.class_method_refs.setdefault(class_name, set())
            strings_here = self.class_strings.setdefault(class_name, set())
            if not class_data_off or class_data_off >= len(data):
                continue
            try:
                pos = class_data_off
                static_fields, pos = _read_uleb(data, pos)
                instance_fields, pos = _read_uleb(data, pos)
                direct_methods, pos = _read_uleb(data, pos)
                virtual_methods, pos = _read_uleb(data, pos)
                for _ in range(min(static_fields, 100_000) + min(instance_fields, 100_000)):
                    _, pos = _read_uleb(data, pos)
                    _, pos = _read_uleb(data, pos)
                method_total = min(direct_methods, 100_000) + min(virtual_methods, 100_000)
                method_idx = 0
                for _ in range(method_total):
                    diff, pos = _read_uleb(data, pos)
                    method_idx += diff
                    _, pos = _read_uleb(data, pos)
                    code_off, pos = _read_uleb(data, pos)
                    if not code_off or code_off + 16 > len(data):
                        continue
                    insns_size = _read_u32(data, code_off + 12)
                    if insns_size <= 0 or code_off + 16 + insns_size * 2 > len(data):
                        continue
                    if units_scanned + insns_size > MAX_CODE_UNITS_PER_DEX:
                        break
                    units_scanned += insns_size
                    self._scan_code(code_off + 16, insns_size, refs, strings_here)
            except Exception:
                # A malformed class entry should not abort the rest of the DEX.
                continue

    def _scan_code(self, start: int, insns_size: int, refs: set[str], strings_here: set[str]) -> None:
        data = self.data
        i = 0
        while i < insns_size:
            unit = _read_u16(data, start + i * 2)
            opcode = unit & 0xFF
            width = WIDTHS[opcode]
            if opcode in INVOKE_OPCODES and i + 1 < insns_size:
                method_idx = _read_u16(data, start + (i + 1) * 2)
                if method_idx < len(self.methods):
                    cls, name, ret = self.methods[method_idx]
                    ref = f"{cls}->{name}"
                    self.global_refs.add(ref)
                    if len(refs) < MAX_CLASS_REFS:
                        refs.add(ref)
            elif opcode == CONST_STRING and i + 1 < insns_size:
                str_idx = _read_u16(data, start + (i + 1) * 2)
                if str_idx < len(self.strings) and len(strings_here) < MAX_CLASS_STRINGS:
                    strings_here.add(self.strings[str_idx])
            elif opcode == CONST_STRING_JUMBO and i + 2 < insns_size:
                str_idx = _read_u16(data, start + (i + 1) * 2) | (_read_u16(data, start + (i + 2) * 2) << 16)
                if str_idx < len(self.strings) and len(strings_here) < MAX_CLASS_STRINGS:
                    strings_here.add(self.strings[str_idx])
            i += max(1, width)


def parse_dexes(entries: list[tuple[str, bytes]]) -> dict[str, Any]:
    """Parse every classes*.dex entry and merge results."""
    all_strings: set[str] = set()
    class_names: list[str] = []
    class_refs: dict[str, list[str]] = {}
    class_strings: dict[str, list[str]] = {}
    global_refs: set[str] = set()
    dex_labels: list[str] = []
    errors: list[str] = []
    truncated = False

    for label, data in entries:
        dex_labels.append(label)
        try:
            dex = DexFile(data, label)
        except Exception as error:
            errors.append(f"{label}: {error}")
            continue
        if len(all_strings) < MAX_STRINGS:
            all_strings.update(dex.strings)
        else:
            truncated = True
        class_names.extend(dex.class_names)
        for name, refs in dex.class_method_refs.items():
            if refs:
                bucket = set(class_refs.get(name, []))
                bucket.update(refs)
                class_refs[name] = sorted(bucket)[:MAX_CLASS_REFS]
        for name, strings in dex.class_strings.items():
            if strings:
                bucket = set(class_strings.get(name, []))
                bucket.update(strings)
                class_strings[name] = sorted(bucket)[:MAX_CLASS_STRINGS]
        if len(global_refs) < MAX_METHOD_REFS:
            global_refs.update(dex.global_refs)
        else:
            truncated = True

    return {
        "dex_count": len(dex_labels),
        "dex_labels": dex_labels,
        "class_names": sorted(set(class_names)),
        "method_refs": sorted(global_refs),
        "class_method_refs": class_refs,
        "class_strings": class_strings,
        "strings": sorted(all_strings),
        "strings_truncated": truncated,
        "errors": errors,
    }
