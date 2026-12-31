"""Minimal stdlib Supabase REST / Storage client for the scanner worker."""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any


class DBError(Exception):
    def __init__(self, message: str, status: int | None = None, transient: bool = False):
        super().__init__(message)
        self.status = status
        self.transient = transient


class SupabaseDB:
    def __init__(self, url: str, service_key: str, timeout: int = 30):
        self.url = url.rstrip("/")
        self.key = service_key
        self.timeout = timeout
        self.headers = {
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "MeowPack-Security-Scanner/1.0",
        }

    def _request(
        self,
        method: str,
        path: str,
        params: dict[str, Any] | None = None,
        body: Any = None,
        headers: dict[str, str] | None = None,
        timeout: int | None = None,
        expect_binary: bool = False,
        retries: int = 3,
    ) -> Any:
        query = ""
        if params:
            encoded = urllib.parse.urlencode({key: str(value) for key, value in params.items() if value is not None})
            if encoded:
                query = f"?{encoded}"
        url = f"{self.url}{path}{query}"
        data = None
        request_headers = dict(self.headers)
        if headers:
            request_headers.update(headers)
        if body is not None:
            if isinstance(body, (bytes, bytearray)):
                data = bytes(body)
            else:
                data = json.dumps(body).encode("utf-8")
        last_error: Exception | None = None
        for attempt in range(retries):
            request = urllib.request.Request(url, data=data, method=method, headers=request_headers)
            try:
                with urllib.request.urlopen(request, timeout=timeout or self.timeout) as response:
                    raw = response.read()
                    if expect_binary:
                        return raw
                    if not raw:
                        return None
                    try:
                        return json.loads(raw.decode("utf-8"))
                    except ValueError:
                        return raw.decode("utf-8", errors="replace")
            except urllib.error.HTTPError as error:
                raw = error.read(2000) if error.fp else b""
                detail = raw.decode("utf-8", errors="replace")[:400]
                transient = error.code in (408, 429) or error.code >= 500
                last_error = DBError(f"Supabase {method} {path} failed ({error.code}): {detail}", error.code, transient)
                if not transient:
                    raise last_error
            except (urllib.error.URLError, TimeoutError, OSError) as error:
                last_error = DBError(f"Supabase request failed: {error}", None, True)
            if attempt < retries - 1:
                time.sleep(0.5 * (2**attempt))
        if isinstance(last_error, DBError):
            raise last_error
        raise DBError(f"Supabase request failed: {last_error}", None, True)

    def select(self, table: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        base = {"select": "*"}
        if params:
            base.update(params)
        result = self._request("GET", f"/rest/v1/{table}", base)
        return result if isinstance(result, list) else []

    def maybe_single(self, table: str, params: dict[str, Any]) -> dict[str, Any] | None:
        params = dict(params)
        params.setdefault("select", "*")
        params["limit"] = 1
        rows = self.select(table, params)
        return rows[0] if rows else None

    def insert(self, table: str, rows: list[dict[str, Any]] | dict[str, Any], on_conflict: str | None = None) -> list[dict[str, Any]]:
        params = {"on_conflict": on_conflict} if on_conflict else None
        headers = {"Prefer": "return=representation"}
        result = self._request("POST", f"/rest/v1/{table}", params, body=rows, headers=headers)
        return result if isinstance(result, list) else []

    def upsert(self, table: str, rows: list[dict[str, Any]] | dict[str, Any], on_conflict: str) -> list[dict[str, Any]]:
        headers = {"Prefer": "resolution=merge-duplicates,return=representation"}
        result = self._request("POST", f"/rest/v1/{table}", {"on_conflict": on_conflict}, body=rows, headers=headers)
        return result if isinstance(result, list) else []

    def update(self, table: str, filters: dict[str, Any], values: dict[str, Any]) -> list[dict[str, Any]]:
        headers = {"Prefer": "return=representation"}
        result = self._request("PATCH", f"/rest/v1/{table}", filters, body=values, headers=headers)
        return result if isinstance(result, list) else []

    def delete(self, table: str, filters: dict[str, Any]) -> list[dict[str, Any]]:
        headers = {"Prefer": "return=representation"}
        result = self._request("DELETE", f"/rest/v1/{table}", filters, headers=headers)
        return result if isinstance(result, list) else []

    def rpc(self, function: str, args: dict[str, Any] | None = None) -> Any:
        return self._request("POST", f"/rest/v1/rpc/{function}", body=args or {})

    def download_storage(self, bucket: str, path: str, max_bytes: int = 120 * 1024 * 1024) -> bytes:
        encoded_path = urllib.parse.quote(path, safe="/")
        request_headers = {
            "apikey": self.key,
            "Authorization": f"Bearer {self.key}",
            "User-Agent": "MeowPack-Security-Scanner/1.0",
        }
        request = urllib.request.Request(
            f"{self.url}/storage/v1/object/{bucket}/{encoded_path}",
            method="GET",
            headers=request_headers,
        )
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                content_length = int(response.headers.get("Content-Length") or 0)
                if content_length > max_bytes:
                    raise DBError("Stored APK exceeds the configured size limit.", 413, False)
                chunks = []
                total = 0
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > max_bytes:
                        raise DBError("Stored APK exceeds the configured size limit.", 413, False)
                    chunks.append(chunk)
                return b"".join(chunks)
        except urllib.error.HTTPError as error:
            raise DBError(f"Storage download failed ({error.code}).", error.code, error.code >= 500 or error.code == 429)
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            raise DBError(f"Storage download failed: {error}", None, True)

    def delete_storage(self, bucket: str, paths: list[str]) -> Any:
        request_headers = {
            "apikey": self.key,
            "Authorization": f"Bearer {self.key}",
            "Content-Type": "application/json",
            "User-Agent": "MeowPack-Security-Scanner/1.0",
        }
        request = urllib.request.Request(
            f"{self.url}/storage/v1/object/{bucket}",
            data=json.dumps({"prefixes": paths}).encode("utf-8"),
            method="DELETE",
            headers=request_headers,
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            raise DBError(f"Storage delete failed ({error.code}).", error.code, error.code >= 500)
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            raise DBError(f"Storage delete failed: {error}", None, True)
