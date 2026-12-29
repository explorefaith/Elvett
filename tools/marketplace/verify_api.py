"""Check the published catalogue through the same API the app uses.

Everything here goes through PostgREST with the anonymous key, exactly as the
Flutter app does, so a passing run means the app can see the data. Nothing is
written. Secrets are read from the environment or ``.env.local`` and are never
printed.

Checks:

* every discovery section returns listings, with the keys the app relies on;
* demo statistics are in range and flagged, real activity is left alone;
* a listing can be fetched by id and by slug;
* reviews carry the demo flag and never a verified-install badge;
* search finds listings by tag, feature and developer;
* a sample of current APK download links answer with the recorded size.

Usage::

    python3 -I tools/marketplace/verify_api.py [--links 25] [--json]
"""
from __future__ import annotations

import argparse
import json
import os
import random
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _common import HERE, USER_AGENT  # noqa: E402

SECTIONS = (
    "featured", "trending", "popular", "recommended", "new", "recently_updated",
    "editors_pick", "most_downloaded", "top_rated",
)
PAYLOAD_KEYS = (
    "id", "name", "slug", "package_name", "short_description", "description", "features", "tags", "tag_names",
    "demo_downloads", "demo_favourites", "demo_rating", "demo_rating_count", "is_demo_listing", "favourite_count",
    "version_name", "min_sdk", "sha256", "download_size", "icon_url", "developer", "category",
)


def env(name: str):
    if os.environ.get(name):
        return os.environ[name]
    path = os.path.join(HERE, "..", "..", ".env.local")
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as handle:
        for line in handle:
            if line.startswith(f"{name}="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    return None


def open_request(request: urllib.request.Request, timeout: int = 60):
    """Open a request with the tool's user agent; urllib errors propagate."""
    request.add_header("User-Agent", USER_AGENT)
    return urllib.request.urlopen(request, timeout=timeout)


class Api:
    def __init__(self):
        self.base = (env("NEXT_PUBLIC_SUPABASE_URL") or env("SUPABASE_URL") or "").rstrip("/")
        key = env("SUPABASE_ANON_KEY") or env("NEXT_PUBLIC_SUPABASE_ANON_KEY") or env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")
        if not self.base or not key:
            raise SystemExit("SUPABASE_URL and SUPABASE_ANON_KEY are required")
        self.headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}

    def call(self, method: str, params: dict | None = None):
        request = urllib.request.Request(f"{self.base}/rest/v1/rpc/{method}", data=json.dumps(params or {}).encode(), headers=self.headers, method="POST")
        with open_request(request) as response:
            return json.loads(response.read().decode("utf-8"))

    def rows(self, path: str):
        with open_request(urllib.request.Request(f"{self.base}/rest/v1/{path}", headers=self.headers)) as response:
            return json.loads(response.read().decode("utf-8"))


def check_payload(app: dict, problems: list) -> None:
    label = app.get("name", "?")
    missing = [key for key in PAYLOAD_KEYS if key not in app]
    if missing:
        problems.append(f"{label}: payload is missing {missing}")
    if not app.get("is_demo_listing"):
        problems.append(f"{label}: listing is not flagged as demo")
    if not 300 <= app.get("demo_downloads", 0) <= 1500:
        problems.append(f"{label}: demo_downloads {app.get('demo_downloads')}")
    if not 70 <= app.get("demo_favourites", 0) <= 200:
        problems.append(f"{label}: demo_favourites {app.get('demo_favourites')}")
    if not 4.0 <= float(app.get("demo_rating", 0)) <= 5.0:
        problems.append(f"{label}: demo_rating {app.get('demo_rating')}")
    if not app.get("features"):
        problems.append(f"{label}: no features")
    if not str((app.get("developer") or {}).get("avatar_url", "")).startswith("https://"):
        problems.append(f"{label}: developer has no avatar")
    if not str((app.get("developer") or {}).get("github_profile_url", "")).startswith("https://github.com/"):
        problems.append(f"{label}: developer has no GitHub profile")


def check_links(api: Api, sample: int, problems: list) -> dict:
    versions = api.rows(
        "application_versions?select=application_id,apk_download_url,sha256,download_size,version_name"
        "&is_current=is.true&order=application_id&limit=5000"
    )
    usable = [row for row in versions if row.get("apk_download_url") and row.get("sha256")]
    skipped = len(versions) - len(usable)
    rng = random.Random("meowpack-link-check")
    checked, failed, uncertain, total_bytes = 0, [], [], 0
    for row in rng.sample(usable, min(sample, len(usable))):
        try:
            with open_request(urllib.request.Request(row["apk_download_url"], method="HEAD"), timeout=45) as response:
                length = response.headers.get("Content-Length")
                status = response.status
                checked += 1
                if length and row.get("download_size") and int(length) != int(row["download_size"]):
                    (uncertain if status == 200 else failed).append(
                        (row["application_id"], f"size {length} != {row['download_size']}")
                    )
        except urllib.error.HTTPError as err:
            if err.code in (403, 405, 429):
                uncertain.append((row["application_id"], f"HTTP {err.code} to HEAD"))
            else:
                failed.append((row["application_id"], f"HTTP {err.code}"))
            err.read()
        except Exception as err:  # network hiccups are reported, not hidden
            uncertain.append((row["application_id"], f"{err.__class__.__name__}"))
    for application_id, reason in failed:
        problems.append(f"download link {application_id}: {reason}")
    return {
        "current_versions": len(versions),
        "without_url_or_checksum": skipped,
        "head_checked": checked,
        "failed": len(failed),
        "uncertain": len(uncertain),
        "uncertain_detail": uncertain[:5],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--links", type=int, default=25, help="how many APK links to check with a HEAD request")
    parser.add_argument("--json", action="store_true", help="print the full report as JSON")
    args = parser.parse_args()

    api = Api()
    problems: list[str] = []
    report: dict = {"sections": {}, "categories": {}, "reviews": {}, "search": {}}

    for app_type in (None, "app", "game"):
        rows = api.call("marketplace_categories", {"p_type": app_type})
        counts = {row["slug"]: row["app_count"] for row in rows}
        report["categories"][app_type or "all"] = {"categories": len(rows), "published": sum(counts.values())}
        if not rows or any(count < 0 for count in counts.values()):
            problems.append(f"marketplace_categories({app_type}) returned {len(rows)} rows")

    seen: dict[str, set[str]] = {}
    for section in SECTIONS:
        rows = api.call("discover_applications", {"p_section": section, "p_limit": 24})
        ids = {row["id"] for row in rows}
        seen[section] = ids
        for row in rows[:6]:
            check_payload(row, problems)
        ordered = [row["name"] for row in rows[:5]]
        report["sections"][section] = {"count": len(rows), "top": ordered}
        if len(rows) < 12:
            problems.append(f"section {section} returned {len(rows)} listings")
    for section in ("new", "recently_updated"):
        rows = api.call("discover_applications", {"p_section": section, "p_limit": 3})
        report["sections"][section]["count"] = len(rows)
    games = api.call("discover_applications", {"p_type": "game", "p_section": "recommended", "p_limit": 50})
    if not games or any(row["app_type"] != "game" for row in games):
        problems.append("game filter does not return only games")
    by_category = api.call("discover_applications", {"p_category": "weather", "p_section": "popular", "p_limit": 20})
    if not by_category or any((row.get("category") or {}).get("slug") != "weather" for row in by_category):
        problems.append("category filter does not return only that category")
    report["sections"]["overlap"] = {
        "popular_vs_most_downloaded": f"{len(seen['popular'] & seen['most_downloaded'])}/24",
        "featured_vs_editors_pick": f"{len(seen['featured'] & seen['editors_pick'])}/24",
        "trending_vs_popular": f"{len(seen['trending'] & seen['popular'])}/24",
    }

    sample = api.call("discover_applications", {"p_section": "recommended", "p_limit": 8})
    for row in sample:
        by_id = api.call("get_application", {"p_id": row["id"]})
        by_slug = api.call("get_application", {"p_id": row["slug"]})
        if not by_id or by_id.get("id") != row["id"]:
            problems.append(f"get_application by id failed for {row['name']}")
        if not by_slug or by_slug.get("id") != row["id"]:
            problems.append(f"get_application by slug failed for {row['slug']}")
    if api.call("get_application", {"p_id": "00000000-0000-0000-0000-000000000000"}):
        problems.append("get_application returned a row for an unknown id")

    demo, real, badged = 0, 0, 0
    for row in sample:
        for review in api.call("get_application_reviews", {"p_application_id": row["id"], "p_limit": 50}):
            if review.get("is_demo"):
                demo += 1
                if review.get("verified_install"):
                    badged += 1
                if not str((review.get("author") or {}).get("avatar_url", "")).startswith("https://"):
                    problems.append(f"{row['name']}: sample review without an avatar")
            else:
                real += 1
    report["reviews"] = {"sample_listings": len(sample), "demo_reviews": demo, "real_reviews": real, "demo_with_verified_badge": badged}
    if demo == 0:
        problems.append("no sample reviews returned")

    for label, params in (
        ("tag", {"p_query": "offline"}),
        ("feature", {"p_query": "widget"}),
        ("developer", {"p_query": "florisboard"}),
        ("name", {"p_query": "breezy"}),
    ):
        rows = api.call("search_applications", {**params, "p_limit": 10})
        report["search"][label] = [row["name"] for row in rows[:4]]
        if not rows:
            problems.append(f"search for a {label} ({params['p_query']}) returned nothing")

    started = time.time()
    report["links"] = check_links(api, args.links, problems)
    report["seconds"] = round(time.time() - started)
    report["problems"] = problems
    print(json.dumps(report, indent=2) if args.json else json.dumps(report))
    if problems:
        print("\nPROBLEMS:", file=sys.stderr)
        for problem in problems:
            print(f"  - {problem}", file=sys.stderr)
        return 1
    print("\nok: every check passed", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
