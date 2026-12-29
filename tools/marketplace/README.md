# MeowPack marketplace pipeline

The scripts in this directory build and publish the MeowPack catalogue: every
listed app is a real open-source Android project whose release APK was
inspected, whose developer is a real GitHub account, and whose listing text
comes from the project's own store metadata or README. Demo statistics and
sample reviews are generated deterministically and kept apart from real
activity in the database.

Nothing here writes to the database except `seed/seed.mjs apply`.

## Pipeline

Run from the repository root with Python in isolated mode (`-I`). Every step
caches what it fetches under `.cache/` (ignored by git), so re-runs are cheap.

| Step | Command | What it does |
| --- | --- | --- |
| 1 | `python3 -I tools/marketplace/fetch_github.py` | Repository metadata, owner profiles and READMEs for every catalogue entry (GitHub REST API). |
| 2 | `python3 -I tools/marketplace/inspect_apks.py` | Picks the best APK asset of each project's latest stable release and reads the package name, version, SDK levels, ABIs and permissions out of the APK with HTTP range requests. Nothing is downloaded in full. |
| 3 | `python3 -I tools/marketplace/fetch_store_metadata.py` | Each project's own listing: fastlane metadata (`title`, `short_description`, `full_description`, changelog) and F-Droid metadata. |
| 4 | `python3 -I tools/marketplace/hash_apks.py` | Streams the APKs GitHub publishes without a digest to compute their SHA-256 (MeowPack refuses to install a release it cannot verify). |
| 5 | `python3 -I tools/marketplace/build_manifest.py` | Builds `.cache/marketplace-manifest.json` (719 apps, 633 developers, 31 categories, 356 tags) and validates it. |
| 6 | `cd tools/marketplace/seed && npm install` (once) | Installs the `pg` driver. |
| 7 | `node tools/marketplace/seed/seed.mjs export` | Writes a snapshot of the current rows to `.cache/existing.json`. |
| 8 | `node tools/marketplace/seed/seed.mjs apply --dry-run` | Runs the whole import and rolls it back, printing what would change. |
| 9 | `node tools/marketplace/seed/seed.mjs apply` | Applies the manifest in one transaction. |
| 10 | `node tools/marketplace/seed/seed.mjs verify` | Read-only integrity report. |
| 11 | `python3 -I tools/marketplace/verify_api.py` | Checks the published catalogue through the same anonymous API the app uses, including a sample of APK download links. |

Database connection: `POSTGRES_URL` from the environment or `.env.local`.
Supabase's pooler presents a TLS chain signed by its own root, which Node's
public store does not carry, so `seed.mjs` relaxes chain verification for
Supabase hosts (traffic stays encrypted). Point `SUPABASE_CA_CERT` at
Supabase's root certificate to verify the chain fully.

Migrations live in `supabase/migrations/`:

* `20261226001000_meowpack_demo_marketplace.sql` – demo columns, `demo_reviews`,
  payload with tags and favourite count, reviews RPC returning both kinds.
* `20261226002000_meowpack_listing_meta.sql` – `listing_meta`, `marketplace_categories`,
  recency-aware discovery.
* `20261227000300_meowpack_listing_details.sql` – tag names in the payload,
  `get_application`, distinct `popular` / `most_downloaded` orderings, search
  over tags and features.
* `20261227000400_meowpack_trending.sql`, `20261227000500_meowpack_trending_order.sql`
  – Trending ranks recently-updated listings with traction, newest first.

Push them with `supabase db push --db-url "$POSTGRES_URL_NON_POOLING" --include-all`.

## What is guaranteed

* **Existing listings are never deleted or duplicated.** Rows are matched by
  id, package name, repository or slug. A pre-existing listing only gains what
  it was missing (features, tags, demo data, an empty media field); its id,
  package name, uploaded APK version, descriptions and images stay as they
  were. A seed row that matches a listing with a different Android package
  aborts the run.
* **One transaction.** Any error rolls the whole import back.
* **Idempotent.** Listings created by the pipeline are refreshed from the
  manifest on every run; re-running changes nothing that is already correct.
* **Demo data is separate and labelled.** Sample numbers live in
  `demo_downloads`, `demo_favourites`, `demo_rating`, `demo_rating_count`
  (range: 300–1,500 downloads, 70–200 favourites, 4.0–5.0 rating) with
  `is_demo_listing = true` and `listing_meta.stats_source = "demo-seed"`.
  Sample reviews live in `demo_reviews` with `is_demo = true`. Real reviews,
  download events and wishlists are never written to. The app combines both
  only for display and marks them "Sample".
* **Nothing invented about people.** Developer name, avatar, profile URL and
  account type come from the real GitHub account; nothing is ever generated or
  substituted. If a project has no verified APK release it is skipped.
* **Provenance.** `listing_meta` records where the package name, checksum,
  description, features and statistics came from (APK inspection, store
  listing, README, GitHub description, or `demo-seed`).

## Text rules

* Sources in order: hand-curated `overrides.json` → fastlane/F-Droid store
  metadata → README → GitHub description.
* Only English text is used. A README or store description in another language
  is skipped and the next source is used.
* Feature bullets reject contributor instructions, credits, changelogs, file
  paths/URLs, truncated fragments and marketing filler. When a project yields
  fewer than four clean features, the list is completed with facts read from
  the APK (licence, minimum Android version, architectures, download size).
* Sample reviews are assembled from sentence pools by a per-app seeded random
  generator: 4–7 reviews per listing, a star mix that follows the listing's
  rating, distinct invented reviewer names, DiceBear avatars, and sentences
  that only mention the app's own features through grammar-safe patterns.
  Topics are tracked so a review never praises and complains about the same
  thing. The generator lives in `content.py` and `build_manifest.py`.

## The manifest

`.cache/marketplace-manifest.json`:

```json
{
  "manifest_version": 1,
  "categories": [{"slug", "name", "app_type", "description", "keywords", "sort_order"}],
  "tags": [{"slug", "name"}],
  "developers": [{"github_username", "slug", "name", "avatar_url", "description", "website", "github_profile_url", "existing"}],
  "apps": [{"repo", "slug", "package_name", "category", "short_description", "description", "features", "tags",
             "version_name", "version_code", "min_sdk", "sha256", "apk_download_url", "icon_url",
             "screenshots", "is_featured", "is_editor_pick", "demo", "demo_reviews", "listing_meta"}],
  "skipped": [{"repo", "reason"}]
}
```

Apps in `skipped` are not published: 96 projects have no APK attached to a
GitHub release, 17 entries point at the same repository as another listing,
and 2 forks ship the same Android package as a listing that is already
included.
