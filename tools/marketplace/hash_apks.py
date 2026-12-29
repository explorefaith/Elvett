"""Compute SHA-256 for release APKs that GitHub publishes without a digest.

MeowPack refuses to install a release it cannot verify, so every listed APK
needs a checksum. GitHub attaches a digest to most newer assets; for the rest
this script streams the asset once (nothing is stored on disk) and records the
hash next to the other APK facts under ``.cache/apk/``. A size mismatch between
the streamed bytes and the asset metadata aborts the attempt.

Usage::

    python3 -I tools/marketplace/hash_apks.py [--workers 6]
"""
from __future__ import annotations

import argparse
import concurrent.futures as futures
import hashlib
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _common import cache_path, http_open, load_json, save_json  # noqa: E402

CHUNK_BYTES = 1 << 20
MAX_WORKERS = 6


def stream_sha256(url: str):
    digest, total = hashlib.sha256(), 0
    with http_open(url, timeout=120) as response:
        while True:
            chunk = response.read(CHUNK_BYTES)
            if not chunk:
                break
            digest.update(chunk)
            total += len(chunk)
    return digest.hexdigest(), total


def hash_asset(result: dict) -> dict:
    cache_file = cache_path("apk", f"{result.get('asset_id') or result.get('asset')}.json")
    cached = load_json(cache_file) or result
    if str(cached.get("digest") or "").startswith("sha256:"):
        return cached
    last = None
    for attempt in range(4):
        try:
            checksum, total = stream_sha256(result["url"])
            if total != cached.get("size"):
                raise ValueError(f"streamed {total} bytes, asset is {cached.get('size')}")
            cached["digest"] = f"sha256:{checksum}"
            cached["digest_source"] = "computed"
            save_json(cache_file, cached)
            return cached
        except Exception as err:  # transient network failures get another attempt
            last = err
            time.sleep(5 * (attempt + 1))
    cached["digest_error"] = f"{last.__class__.__name__}: {last}"
    save_json(cache_file, cached)
    return cached


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()

    summary = load_json(cache_path("apk-summary.json"), default={}) or {}
    pending = [
        result for result in summary.get("results") or []
        if result.get("ok") and not str(result.get("digest") or "").startswith("sha256:")
    ]
    total_bytes = sum(result.get("size") or 0 for result in pending)
    print(f"hashing {len(pending)} APKs ({total_bytes / 1e6:.0f} MB)", file=sys.stderr)
    started = done = 0
    failures = []
    with futures.ThreadPoolExecutor(max_workers=min(args.workers, MAX_WORKERS)) as pool:
        for result in pool.map(hash_asset, pending):
            done += 1
            if result.get("digest_error"):
                failures.append((result.get("repo"), result["digest_error"]))
            if done % 10 == 0 or done == len(pending):
                print(f"  {done}/{len(pending)} ({time.time() - started:.0f}s)", file=sys.stderr, flush=True)
    print(json.dumps({"hashed": len(pending) - len(failures), "failed": len(failures)}))
    for repo, reason in failures:
        print(f"  failed: {repo}: {reason}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
