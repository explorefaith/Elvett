"""Fetch and cache GitHub metadata for every repository in ``catalog.json``.

For each repository the script stores the repository record, its releases (with
APK assets and GitHub's SHA-256 digests), the owner's public profile and the
rendered README. Everything is cached under ``.cache/`` so re-runs only ask for
what is missing and the whole catalogue fits comfortably inside one hour of the
authenticated API budget.

Usage::

    GITHUB_TOKEN=$(gh auth token) python3 -I tools/marketplace/fetch_github.py
"""
from __future__ import annotations

import argparse
import concurrent.futures as futures
import http.client
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _common import (  # noqa: E402
    HERE,
    USER_AGENT,
    cache_path,
    clean_text,
    github_cache_file,
    http_open,
    load_json,
    repo_from_url,
    save_json,
    with_retries,
)

API = "https://api.github.com"
README_NAMES = ("README.md", "readme.md", "README.MD", "Readme.md", "README.rst", "README.txt", "README")
MAX_README_BYTES = 600_000


class GitHubClient:
    """Small rate-limit-aware client that mirrors every response into the cache."""

    def __init__(self, token: str):
        self._token = token
        self._lock = threading.Lock()
        self._pause_until = 0.0
        self.calls = 0

    def _headers(self, raw: bool = False) -> dict:
        return {
            "Authorization": f"Bearer {self._token}",
            "Accept": "application/vnd.github.raw+json" if raw else "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }

    def _wait_for_budget(self) -> None:
        while True:
            with self._lock:
                wait = self._pause_until - time.time()
            if wait <= 0:
                return
            time.sleep(min(wait, 20) + 0.5)

    def _note_rate_limit(self, headers) -> None:
        try:
            remaining = int(headers.get("X-RateLimit-Remaining", "9999"))
        except (TypeError, ValueError):
            return
        if remaining > 40:
            return
        try:
            reset = int(headers.get("X-RateLimit-Reset", "0"))
        except (TypeError, ValueError):
            reset = int(time.time()) + 60
        with self._lock:
            self._pause_until = max(self._pause_until, reset + 2)

    def rate_limit(self) -> dict:
        with http_open(f"{API}/rate_limit", headers=self._headers(), timeout=60) as response:
            data = json.load(response)
        core = data.get("resources", {}).get("core", {})
        return {"remaining": int(core.get("remaining", 0)), "reset": int(core.get("reset", 0))}

    def get(self, path: str, raw: bool = False):
        """Return the cached response for an API path, fetching it when needed."""
        cache_file = github_cache_file("raw" if raw else "api", f"{path}?{'raw' if raw else 'json'}")
        cached = load_json(cache_file)
        if cached is not None:
            return cached

        last_error = None
        for attempt in range(8):
            self._wait_for_budget()
            request_headers = self._headers(raw)
            try:
                with http_open(f"{API}{path}", headers=request_headers, timeout=90) as response:
                    payload = response.read(MAX_README_BYTES) if raw else json.load(response)
                    if raw:
                        payload = payload.decode("utf-8", "replace")
                    self._note_rate_limit(response.headers)
                with self._lock:
                    self.calls += 1
                result = {"ok": True, "data": payload}
                save_json(cache_file, result)
                return result
            except urllib.error.HTTPError as err:
                err.read()
                self._note_rate_limit(err.headers)
                if err.code == 404:
                    result = {"ok": False, "status": 404}
                    save_json(cache_file, result)
                    return result
                if err.code in (403, 429):
                    retry_after = err.headers.get("Retry-After")
                    delay = int(retry_after) if retry_after else 20 * (attempt + 1)
                    with self._lock:
                        self._pause_until = max(self._pause_until, time.time() + delay)
                    last_error = err
                    continue
                if err.code >= 500:
                    time.sleep(3 * (attempt + 1))
                    last_error = err
                    continue
                result = {"ok": False, "status": err.code}
                save_json(cache_file, result)
                return result
            except (
                urllib.error.URLError,
                TimeoutError,
                ConnectionError,
                OSError,
                http.client.HTTPException,
                ValueError,
            ) as err:
                last_error = err
                time.sleep(2 * (attempt + 1))

        print(f"  ! giving up on {path}: {last_error}", file=sys.stderr)
        return {"ok": False, "status": "error"}


def run_pool(label: str, fn, items, workers: int) -> list:
    started = time.time()
    results = []
    done = 0
    def guarded(item):
        try:
            return fn(item)
        except Exception as err:  # one broken resource must not abort the catalogue
            print(f"  ! {label}: {item}: {err.__class__.__name__}: {err}", file=sys.stderr, flush=True)
            return None

    with futures.ThreadPoolExecutor(max_workers=workers) as pool:
        for result in pool.map(guarded, items):
            results.append(result)
            done += 1
            if done % 100 == 0 or done == len(items):
                print(f"  {label}: {done}/{len(items)} ({time.time() - started:.0f}s)", file=sys.stderr, flush=True)
    return results


def fetch_repo(client: GitHubClient, full_name: str):
    response = client.get(f"/repos/{full_name}")
    data = response.get("data") if response.get("ok") else None
    return full_name, data, None if response.get("ok") else response.get("status")


def fetch_readme(full_name: str):
    """Download the README from raw.githubusercontent.com (no API budget needed)."""
    cache_file = github_cache_file("readme", full_name)
    cached = load_json(cache_file)
    if cached is not None:
        return cached
    result = {"ok": False, "name": None, "text": "", "status": None}

    def attempt(name: str):
        url = f"https://raw.githubusercontent.com/{full_name}/HEAD/{urllib.parse.quote(name)}"
        with http_open(url, timeout=60) as response:
            return name, response.read(MAX_README_BYTES)

    for name in README_NAMES:
        try:
            found, payload = with_retries(lambda name=name: attempt(name), full_name, retries=3)
        except urllib.error.HTTPError as err:
            err.read()
            result["status"] = err.code
            if err.code == 404:
                continue
            break
        except Exception as err:  # network failure: fall through to the API fallback
            result["status"] = str(err)
            break
        result = {"ok": True, "name": found, "text": payload.decode("utf-8", "replace"), "status": 200}
        break

    save_json(cache_file, result)
    return result


def fetch_readme_via_api(client: GitHubClient, full_name: str):
    cache_file = github_cache_file("readme", full_name)
    response = client.get(f"/repos/{full_name}/readme", raw=True)
    if not response.get("ok"):
        return
    payload = response.get("data")
    text = payload.decode("utf-8", "replace") if isinstance(payload, (bytes, bytearray)) else str(payload)
    save_json(cache_file, {"ok": True, "name": "README (API)", "text": text[:MAX_README_BYTES], "status": 200})


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--catalog", default=os.path.join(HERE, "catalog.json"))
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument(
        "--extra-repo",
        action="append",
        default=[],
        metavar="OWNER/REPO",
        help="additional repository to fetch (for example apps already listed before the catalogue import)",
    )
    args = parser.parse_args()

    token = os.environ.get("GITHUB_TOKEN")
    if not token:
        print("GITHUB_TOKEN is required (for example: GITHUB_TOKEN=$(gh auth token))", file=sys.stderr)
        return 2

    catalog = load_json(args.catalog, default=[])
    repos = {repo for entry in catalog if (repo := repo_from_url(entry.get("release")))}
    repos.update(args.extra_repo)
    repos = sorted(repos, key=str.lower)
    client = GitHubClient(token)

    budget = client.rate_limit()
    needed = len(repos) * 2 + 40
    print(f"{len(repos)} repositories; API budget {budget['remaining']} remaining, ~{needed} needed", file=sys.stderr)
    if budget["remaining"] < needed:
        wait = max(budget["reset"] - time.time(), 0) + 5
        print(f"waiting {wait / 60:.1f} minutes for the rate limit to reset", file=sys.stderr)
        time.sleep(wait)

    print("repositories", file=sys.stderr)
    fetched = run_pool("repo", lambda name: fetch_repo(client, name), repos, args.workers)

    owners = {}
    canonical = {}
    unavailable = []
    for requested, data, status in fetched:
        if not data:
            unavailable.append((requested, status))
            continue
        full_name = data["full_name"]
        canonical[requested] = full_name
        owner = (data.get("owner") or {}).get("login")
        if owner:
            owners.setdefault(owner.lower(), owner)

    # Repositories that were renamed or transferred are cached under the name
    # the catalogue used; mirror the record under its canonical name as well.
    for requested, full_name in canonical.items():
        if requested != full_name:
            record = load_json(github_cache_file("api", f"/repos/{requested}?json"))
            if record is not None:
                save_json(github_cache_file("api", f"/repos/{full_name}?json"), record)

    print("releases and owners", file=sys.stderr)
    run_pool("releases", lambda name: client.get(f"/repos/{name}/releases?per_page=100"), list(canonical.values()), args.workers)
    run_pool("owners", lambda login: client.get(f"/users/{login}"), sorted(owners.values(), key=str.lower), args.workers)

    print("READMEs", file=sys.stderr)
    readmes = run_pool("readme", fetch_readme, list(canonical.values()), max(args.workers, 12))
    missing = [name for name, result in zip(canonical.values(), readmes) if not result.get("ok")]
    if missing:
        print(f"README fallback via API for {len(missing)} repositories", file=sys.stderr)
        run_pool("readme-api", lambda name: fetch_readme_via_api(client, name), missing, args.workers)

    summary = {
        "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "repositories": len(repos),
        "resolved": len(canonical),
        "owners": len(owners),
        "unavailable": unavailable,
        "canonical": canonical,
    }
    save_json(cache_path("github-summary.json"), summary)
    print(json.dumps({"repositories": len(repos), "resolved": len(canonical), "owners": len(owners), "unavailable": len(unavailable)}))
    for name, status in unavailable:
        print(f"  unavailable: {name} ({status})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
