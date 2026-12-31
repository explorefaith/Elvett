# MeowPack Security Scanner Worker

Isolated Python scanning engine for MeowPack's automated APK security
verification pipeline. Uses only the Python 3.11+ standard library.

It runs **outside Vercel Functions** on a dedicated Linux VPS/container (or the
GitHub Actions workflow in this repository) and talks to the existing Supabase
PostgreSQL database through the service role and the website's signed internal
verification endpoint.

## Pipeline

```
developer submits in existing website studio (web/api/developer.ts)
  └─ validates release/APK, stores app as pending_review, records the artifact
     location (GitHub asset URL or the studio build object — no APK copy is
     uploaded to Supabase Storage), inserts verification_submissions
     + verification_jobs (queued), emails "submission received"
          │
          ▼  (poll / repository_dispatch security-scan-queued)
scanner/meowscan/worker.py
  claim_verification_job (FOR UPDATE SKIP LOCKED, retries, dead-letter)
  ├─ fetch APK bytes: GitHub release → SSRF-guarded direct download from the
  │  verified asset URL; studio build → private apk-build-artifacts object
  ├─ verify SHA-256 against submission + artifact record
  ├─ static analysis: binary AndroidManifest, DEX bytecode, permissions,
  │  exported components, sensitive APIs, trackers/SDKs, secrets (redacted),
  │  endpoints, signing certificates, archive integrity
  ├─ dynamic analysis (optional, isolated emulator/agent; unavailable => INCONCLUSIVE)
  ├─ deterministic risk score + policy decision
  ├─ deterministic remediation guides
  ├─ AI suspicious-code review: sanitized findings + suspicious code snippets to
  │  admin-configured OpenAI-compatible providers (validated, cached, usage logged)
  └─ persist findings/scan/report/guides, then call POST /api/verification
     (HMAC-signed) -> finalize & publish / reject / manual_review + email
```

Publication is performed only by `web/server/finalize.ts`, after re-downloading
or re-reading the APK and re-verifying its hash, the GitHub release metadata
(or studio build record), and the active policy. A scan error, timeout or
inconclusive analysis can never publish an app automatically, and an AI
`suspicious`/`malicious` verdict holds an otherwise approved release for
`manual_review`.

## Run locally

```bash
cd scanner
cp .env.example .env        # fill SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SITE_URL, VERIFICATION_INTERNAL_SECRET
python3 -m meowscan.worker  # long-running poller
# or drain queued jobs once and exit:
WORKER_DRAIN=1 python3 -m meowscan.worker
# delete expired private APK artifacts:
python3 -m meowscan.worker --cleanup
```

Local CLI scan without Supabase (never executes the APK):

```bash
cd scanner
python3 -m meowscan.cli scan --apk /path/to/app.apk --summary
python3 -m meowscan.cli scan --apk /path/to/app.apk --metadata app.json --out report.json
```

## Tests

```bash
cd scanner
python3 -m unittest discover -s tests -t . -v
```

Tests build synthetic, harmless APK/AXML/DEX fixtures in memory and verify
parsers, redaction, risk scoring, AI validation, signature extraction and the
dynamic observation parser.

## Dynamic analysis host

Dynamic analysis runs only on a dedicated Linux host with Android SDK,
emulator, an AVD and `adb`; it must never run on the website backend. Setup:

1. Install Android command-line tools, `platform-tools`, `emulator`, a system
   image and build-tools (for `apksigner`). Set `ANDROID_HOME`, `ANDROID_SDK_ROOT`,
   `ANDROID_AVD_HOME`, `APKSIGNER_PATH`, `ADB_PATH`.
2. Create a disposable AVD, e.g. `avdmanager create avd -n meowpack-analysis -k "system-images;android-34;google_apis;x86_64"` (or a plain AOSP image).
3. Lock down networking at the host/container level (no route to production
   networks or credentials). Optionally set `DYNAMIC_PROXY_HOST/PORT` to route
   emulator traffic through a controlled proxy and `DYNAMIC_PROXY_LOG_PATH` so
   the worker can read captured hosts.
4. Set `DYNAMIC_ANALYSIS_ENABLED=1` and run `python3 -m meowscan.worker`.
   Each analysis starts a fresh `-no-window -no-snapshot -wipe-data -read-only`
   emulator, installs the APK, exercises it for `DYNAMIC_RUN_SECONDS`, collects
   logcat / granted permissions / `/proc/net` connections, then kills the
   emulator and deletes its temp directory in `finally`.

For a two-host setup (recommended), start the agent on the analysis host:

```bash
VERIFICATION_INTERNAL_SECRET=... DYNAMIC_AGENT_HOST=10.0.0.20 DYNAMIC_AGENT_PORT=8787 \
  python3 -m meowscan.dynamic_agent
```

and configure the worker with `DYNAMIC_MODE=external`,
`DYNAMIC_ANALYZER_URL=http://10.0.0.20:8787`, `DYNAMIC_ANALYSIS_ENABLED=1`.
Requests are HMAC-signed with `VERIFICATION_INTERNAL_SECRET` and the agent runs
one analysis at a time.

If dynamic analysis is disabled, unavailable or fails, the scan is marked
`INCONCLUSIVE`. With the default policy (`decision.require_dynamic_analysis =
true`), the submission goes to `manual_review` rather than being approved.

## AI suspicious-code review (multiple OpenAI-compatible providers)

The APK binary is never sent to any AI service. The worker sends a sanitized
JSON payload: deterministic findings, permission/privacy analysis, trackers,
endpoint hosts and **suspicious code snippets** (sensitive API class/method
references, sensitive-category co-occurrences, exported components). Every
outbound string is secret-scrubbed with the scanner's own secret patterns
(no APK, no secrets, no developer email, URL query strings stripped).

Providers are configured by administrators at runtime (any number of
OpenAI-compatible platforms with base URL, API key and model id, stored
encrypted in `ai_provider_config`). The worker loads them through the
`list_ai_providers` RPC using `AI_PROVIDER_ENCRYPTION_KEY` (must match the
website backend value; falls back to `VERIFICATION_INTERNAL_SECRET`) and tries
them in priority order. When no enabled admin provider exists it falls back to
the `OPENROUTER_*` variables (any OpenAI-compatible endpoint works).

AI output is parsed as strict JSON, validated against a schema
(`risk_assessment`, `risk_summary`, evidenced `suspicious_behaviors`,
per-finding explanations), rejected if it mentions unknown findings, unevidenced
suspicion or fabricated file/line numbers, cached in `ai_response_cache`, and
usage/cost/tokens are logged to `ai_usage_logs`.

Decision routing: AI never publishes or overrides a rejection. An AI
`suspicious`/`malicious` verdict turns an otherwise **approved** result into
`manual_review`; all other decisions are unchanged. If every provider is
missing, rate-limited or returns invalid output, deterministic findings and
guides are preserved and `ai_report_status` is set to `fallback_deterministic`.

## Policy tuning

The active row in `security_policy_config` controls:

- `risk_score.weights` / `confidence_multipliers` / `approved_max` / `reject_min`
- `decision.reject_on_critical`, `reject_score_at_or_above`,
  `manual_review_on_high`, `require_dynamic_analysis`, `require_signature`,
  `require_static_complete`
- `blocked_domains` (administrator-maintained malicious-domain blocklist)
- `report.token_ttl_hours`, `report.rate_limit_per_hour`

Update policy by inserting a new version row and marking it active (the website
finalizer and scanner both read the highest active version):

```sql
update public.security_policy_config set active = false where name = 'default';
insert into public.security_policy_config (name, version, policy, active)
select 'default', max(version) + 1, policy, true from public.security_policy_config where name = 'default';
-- then edit policy jsonb on the new row as needed
```

## Security notes

- The APK is only downloaded into memory (GitHub release assets are fetched
  directly from GitHub through an HTTPS, host-allow-listed, public-IP,
  redirect-revalidated, size-capped downloader) and parsed as bytes; it is never
  executed by the website backend or static worker. Dynamic execution is
  confined to the isolated emulator host.
- All raw secret values are redacted at detection time; only masked previews
  and truncated SHA-256 fingerprints are stored/reported/emailed. Evidence sent
  to AI providers is scrubbed again with the same patterns before leaving the
  host.
- Archive reads are bounded (entry count, per-entry size, compression ratio,
  DEX totals) to resist zip bombs and malformed APKs.
- Queue operations are idempotent; findings/reports/guides are replaced per
  scan on retry, and stale worker leases are recovered by
  `recover_stale_verification_jobs`.
- New submissions do not write APK copies to Supabase Storage. Legacy
  `verification-artifacts` objects still expire after 30 days; run `--cleanup`
  on a schedule to delete them and mark expired artifact records.
