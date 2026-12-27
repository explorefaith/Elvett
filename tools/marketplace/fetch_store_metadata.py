"""Fetch each project's own store metadata.

Two public sources describe apps in their developer's own words:

* fastlane metadata in the repository (``fastlane/metadata/android/en-US/``):
  the store listing text, its short description and per-version changelogs;
* F-Droid's data repository (``metadata/<package>.yml``): website, author,
  licence and, for some apps, a long description.

Both are cached under ``.cache/store/`` and read by ``build_manifest.py``.
Nothing here guesses: when a source is missing the builder falls back to the
next one.

Usage::

    python3 -I tools/marketplace/fetch_store_metadata.py [--workers 10]
"""
from __future__ import annotations

import argparse
import concurrent.futures as futures
import json
import os
import re
import sys
import time
import urllib.error

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _common import cache_path, http_open, load_json, save_json, with_retries  # noqa: E402

FASTLANE = "https://raw.githubusercontent.com/{repo}/HEAD/fastlane/metadata/android/en-US/{file}"
FDROID = "https://gitlab.com/fdroid/fdroiddata/-/raw/master/metadata/{package}.yml"
FASTLANE_FILES = ("title.txt", "full_description.txt", "short_description.txt")
MAX_BYTES = 200_000


def fetch_text(url: str):
    def action():
        with http_open(url, timeout=45) as response:
            return response.read(MAX_BYTES).decode("utf-8", "replace")

    try:
        return with_retries(action, url, retries=3).strip()
    except urllib.error.HTTPError as err:
        err.read()
        return None
    except Exception:
        return None


def fetch_store(item):
    """Load one app's store metadata, fetching only the pieces not cached yet."""
    repo, package, version_code = item
    cache_file = cache_path("store", f"{re.sub(r'[^A-Za-z0-9._-]+', '__', repo.lower())}.json")
    cached = load_json(cache_file)
    record = dict(cached) if isinstance(cached, dict) else {"repo": repo, "package": package}
    fresh = cached is None
    for name in FASTLANE_FILES:
        if name not in record:
            record[name] = fetch_text(FASTLANE.format(repo=repo, file=name))
            fresh = True
    if "changelog" not in record:
        changelog = None
        if isinstance(version_code, int):
            for name in (f"changelogs/{version_code}.txt", "changelogs/default.txt"):
                changelog = fetch_text(FASTLANE.format(repo=repo, file=name))
                if changelog:
                    record["changelog_source"] = name
                    break
        record["changelog"] = changelog
        fresh = True
    if "fdroid" not in record:
        record["fdroid"] = fetch_text(FDROID.format(package=package)) if package else None
        fresh = True
    if fresh:
        record["fetched_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        save_json(cache_file, record)
    return record


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--workers", type=int, default=10)
    args = parser.parse_args()

    summary = load_json(cache_path("github-summary.json"), default={}) or {}
    apk = load_json(cache_path("apk-summary.json"), default={}) or {}
    items = []
    for result in apk.get("results") or []:
        if not result.get("ok"):
            continue
        repo = summary.get("canonical", {}).get(result["repo"]) or result["repo"]
        items.append((repo, result.get("package"), result.get("version_code")))
    print(f"fetching store metadata for {len(items)} apps", file=sys.stderr)
    hits = {"title.txt": 0, "full_description.txt": 0, "short_description.txt": 0, "changelog": 0, "fdroid": 0}
    started, done = time.time(), 0
    with futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for record in pool.map(fetch_store, items):
            done += 1
            for key in hits:
                hits[key] += bool(record.get(key))
            if done % 100 == 0 or done == len(items):
                print(f"  {done}/{len(items)} ({time.time() - started:.0f}s) {hits}", file=sys.stderr, flush=True)
    print(json.dumps({"apps": len(items), **hits}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
