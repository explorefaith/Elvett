"""Minimal, defensive Android binary XML (AXML) parser.

Extracts the manifest tree needed for permission, component and flag analysis.
It deliberately avoids executing anything and bounds every table read so a
malformed APK cannot crash or exhaust the scanning worker.
"""

from __future__ import annotations

import struct
from dataclasses import dataclass, field
from typing import Any

RES_XML_TYPE = 0x0003
RES_STRING_POOL_TYPE = 0x0001
RES_XML_RESOURCE_MAP_TYPE = 0x0180
RES_XML_START_NAMESPACE_TYPE = 0x0100
RES_XML_END_NAMESPACE_TYPE = 0x0101
RES_XML_START_ELEMENT_TYPE = 0x0102
RES_XML_END_ELEMENT_TYPE = 0x0103
RES_XML_CDATA_TYPE = 0x0104

UTF8_FLAG = 0x100

TYPE_NULL = 0x00
TYPE_REFERENCE = 0x01
TYPE_ATTRIBUTE = 0x02
TYPE_STRING = 0x03
TYPE_FLOAT = 0x04
TYPE_DIMENSION = 0x05
TYPE_FRACTION = 0x06
TYPE_INT_DEC = 0x10
TYPE_INT_HEX = 0x11
TYPE_INT_BOOLEAN = 0x12

MAX_STRINGS = 200_000
MAX_CHUNKS = 1_000_000
MAX_DEPTH = 128


class AxmlError(Exception):
    pass


@dataclass
class Element:
    name: str
    attributes: dict[str, Any] = field(default_factory=dict)
    children: list["Element"] = field(default_factory=list)
    parent: "Element | None" = None
    line: int = 0

    def iter(self):
        yield self
        for child in self.children:
            yield from child.iter()

    def find_children(self, name: str) -> list["Element"]:
        return [child for child in self.children if child.name == name]

    def find(self, name: str) -> "Element | None":
        for child in self.children:
            if child.name == name:
                return child
        return None


def _u16(data: bytes, offset: int) -> int:
    return struct.unpack_from("<H", data, offset)[0]


def _u32(data: bytes, offset: int) -> int:
    return struct.unpack_from("<I", data, offset)[0]


def _decode_length8(data: bytes, offset: int, end: int) -> tuple[int, int]:
    if offset >= end:
        raise AxmlError("Truncated UTF-8 length")
    value = data[offset]
    offset += 1
    if value & 0x80:
        if offset >= end:
            raise AxmlError("Truncated UTF-8 length")
        value = ((value & 0x7F) << 8) | data[offset]
        offset += 1
    return value, offset


def _decode_length16(data: bytes, offset: int, end: int) -> tuple[int, int]:
    if offset + 2 > end:
        raise AxmlError("Truncated UTF-16 length")
    value = _u16(data, offset)
    offset += 2
    if value & 0x8000:
        if offset + 2 > end:
            raise AxmlError("Truncated UTF-16 length")
        value = ((value & 0x7FFF) << 16) | _u16(data, offset)
        offset += 2
    return value, offset


def parse_string_pool(data: bytes, chunk_start: int, chunk_size: int) -> list[str]:
    header_size = _u16(data, chunk_start + 2)
    if header_size < 28:
        raise AxmlError("Invalid string pool header")
    end = min(len(data), chunk_start + chunk_size)
    string_count = _u32(data, chunk_start + 8)
    style_count = _u32(data, chunk_start + 12)
    flags = _u32(data, chunk_start + 16)
    strings_start = _u32(data, chunk_start + 20)
    if string_count > MAX_STRINGS:
        raise AxmlError("String pool too large")
    offsets_start = chunk_start + header_size
    offsets_end = offsets_start + string_count * 4
    if offsets_end > end:
        raise AxmlError("String offsets exceed chunk")
    strings_base = chunk_start + strings_start
    if strings_base > end:
        raise AxmlError("String data exceeds chunk")
    is_utf8 = bool(flags & UTF8_FLAG)
    result: list[str] = []
    for index in range(string_count):
        rel = _u32(data, offsets_start + index * 4)
        pos = strings_base + rel
        if pos >= end:
            result.append("")
            continue
        try:
            if is_utf8:
                _, pos = _decode_length8(data, pos, end)
                byte_len, pos = _decode_length8(data, pos, end)
                byte_len = min(byte_len, max(0, end - pos))
                raw = data[pos : pos + byte_len]
                result.append(raw.decode("utf-8", errors="replace"))
            else:
                char_len, pos = _decode_length16(data, pos, end)
                byte_len = min(char_len * 2, max(0, end - pos))
                raw = data[pos : pos + byte_len]
                result.append(raw.decode("utf-16-le", errors="replace"))
        except Exception:
            result.append("")
    return result


def _typed_value(data: bytes, value_type: int, value_data: int, strings: list[str]) -> Any:
    if value_type == TYPE_STRING:
        if 0 <= value_data < len(strings):
            return strings[value_data]
        return ""
    if value_type == TYPE_INT_BOOLEAN:
        return value_data != 0
    if value_type in (TYPE_INT_DEC, TYPE_INT_HEX):
        if value_data >= 0x80000000:
            return value_data - 0x100000000
        return value_data
    if value_type == TYPE_REFERENCE:
        return f"@0x{value_data:08x}"
    if value_type == TYPE_ATTRIBUTE:
        return f"?0x{value_data:08x}"
    if value_type == TYPE_FLOAT:
        try:
            return struct.unpack("<f", struct.pack("<I", value_data))[0]
        except Exception:
            return value_data
    if value_type == TYPE_NULL:
        return None
    return f"0x{value_data:08x}"


def parse_axml(data: bytes) -> Element:
    if len(data) < 8:
        raise AxmlError("XML document is too small")
    root_type = _u16(data, 0)
    root_header = _u16(data, 2)
    root_size = _u32(data, 4)
    if root_type != RES_XML_TYPE:
        raise AxmlError("Not an Android binary XML document")
    if root_header < 8 or root_size > len(data) and root_size < 8:
        raise AxmlError("Invalid AXML header")
    end = min(len(data), root_size if root_size >= 8 else len(data))
    strings: list[str] = []
    stack: list[Element] = []
    root: Element | None = None
    offset = root_header
    chunks = 0
    while offset + 8 <= end:
        chunks += 1
        if chunks > MAX_CHUNKS:
            raise AxmlError("Too many XML chunks")
        chunk_type = _u16(data, offset)
        header_size = _u16(data, offset + 2)
        chunk_size = _u32(data, offset + 4)
        if chunk_size < 8:
            raise AxmlError("Invalid chunk size")
        if offset + chunk_size > end:
            # Truncated final chunk: stop safely if we already have a tree.
            break
        if chunk_type == RES_STRING_POOL_TYPE:
            strings = parse_string_pool(data, offset, chunk_size)
        elif chunk_type == RES_XML_START_ELEMENT_TYPE:
            if header_size < 16:
                raise AxmlError("Invalid start element header")
            line_number = _u32(data, offset + 8)
            body = offset + header_size
            if body + 20 > offset + chunk_size:
                raise AxmlError("Truncated start element")
            ns_idx = _u32(data, body)
            name_idx = _u32(data, body + 4)
            attr_start = _u16(data, body + 8)
            attr_size = _u16(data, body + 10)
            attr_count = _u16(data, body + 12)
            if attr_size < 20:
                attr_size = 20
            name = strings[name_idx] if name_idx < len(strings) else ""
            element = Element(name=name, line=line_number)
            if ns_idx < len(strings) and strings[ns_idx]:
                element.attributes["__namespace"] = strings[ns_idx]
            attr_base = body + attr_start
            for index in range(min(attr_count, 4096)):
                pos = attr_base + index * attr_size
                if pos + 20 > offset + chunk_size:
                    break
                attr_ns = _u32(data, pos)
                attr_name = _u32(data, pos + 4)
                raw_value = _u32(data, pos + 8)
                value_size = _u16(data, pos + 12)
                if value_size < 8:
                    value_size = 8
                value_type = data[pos + 15]
                value_data = _u32(data, pos + 16)
                attr_key = strings[attr_name] if attr_name < len(strings) else f"attr_{attr_name}"
                if attr_key == "":
                    attr_key = f"attr_{attr_name}"
                if value_type == TYPE_STRING:
                    value = strings[value_data] if value_data < len(strings) else ""
                elif raw_value != 0xFFFFFFFF and raw_value < len(strings):
                    if value_type in (TYPE_INT_BOOLEAN, TYPE_INT_DEC, TYPE_INT_HEX, TYPE_REFERENCE):
                        value = _typed_value(data, value_type, value_data, strings)
                    else:
                        value = strings[raw_value]
                else:
                    value = _typed_value(data, value_type, value_data, strings)
                if attr_ns != 0xFFFFFFFF and attr_ns < len(strings) and strings[attr_ns]:
                    element.attributes[f"{strings[attr_ns]}:{attr_key}"] = value
                element.attributes[attr_key] = value
            if stack:
                parent = stack[-1]
                if len(stack) >= MAX_DEPTH:
                    raise AxmlError("XML nesting too deep")
                element.parent = parent
                parent.children.append(element)
            elif root is None:
                root = element
            stack.append(element)
        elif chunk_type == RES_XML_END_ELEMENT_TYPE:
            if stack:
                stack.pop()
        offset += chunk_size
    if root is None:
        raise AxmlError("No root element found")
    return root


def attr_bool(element: Element, name: str, default: bool = False) -> bool:
    value = element.attributes.get(name, default)
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    if isinstance(value, str):
        lowered = value.strip().lower()
        if lowered in ("true", "1", "-1"):
            return True
        if lowered in ("false", "0"):
            return False
    return default


def attr_int(element: Element, name: str, default: int = 0) -> int:
    value = element.attributes.get(name, default)
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, int):
        return value
    if isinstance(value, str):
        try:
            text = value.strip()
            if text.startswith("@0x"):
                return int(text[3:], 16)
            return int(text, 0)
        except Exception:
            return default
    return default


def attr_str(element: Element, name: str, default: str = "") -> str:
    value = element.attributes.get(name, default)
    if value is None:
        return default
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value)
