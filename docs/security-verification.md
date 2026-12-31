# MeowPack Automated APK Security Verification

Backend-only verification and publishing pipeline. The existing website UI,
routes, components and Flutter app are unchanged (the only frontend additions
are the OTP sign-up / forgot-password flows in the developer portal); the
existing `POST /api/developer` contract is preserved (publish/sync/publish-build
still return the same response keys, now with `status: "processing"` because the
listing is verified before publication).

## Components

| Path | Role |
| --- | --- |
| `supabase/migrations/20261231000100_meowpack_security_verification.sql` | Verification tables, RPCs, RLS, policy seed, private storage bucket |
| `supabase/migrations/20270101000100_meowpack_ai_providers_otp.sql` | `email_otps`, `ai_provider_config` (pgcrypto-encrypted keys) + RPCs, nullable artifact `storage_path` |
| `web/server/` | SSRF-safe GitHub release fetch, artifact bookkeeping, risk/decision engine, SMTP/Resend email + OTP templates, report renderer, finalize/publish |
| `web/api/verification.ts` | Signed internal finalize callback + admin list/decision/revoke actions + AI provider management |
| `web/api/auth.ts` | OTP flows: sign-up, resend, password reset, passwordless sign-in, sensitive-action and email-change confirmation |
| `web/api/report.ts` | Server-rendered tokenised security report page |
| `web/api/developer.ts` | Existing developer studio API, now queues verification instead of publishing immediately |
| `scanner/` | Isolated Python scanning engine (stdlib APK/AXML/DEX parsing), GitHub asset downloader, AI review, dynamic analysis driver/agent, queue worker |
| `.github/workflows/security-scanner.yml` | Static scanning worker + artifact cleanup on GitHub Actions |

## Lifecycle

1. `publish` / `publish-build` / `sync-release` validates the release with the
   existing API contract, creates/updates the listing as `pending_review` (or
   keeps the current published version live for `sync-release`), records the
   artifact location and inserts a `verification_submissions` +
   `verification_jobs` row. It never publishes directly.
2. The Python worker claims the job, fetches the APK, re-checks its SHA-256,
   runs static analysis, optional isolated dynamic analysis, deterministic risk
   scoring, remediation guides and the AI suspicious-code review, writes
   results, and calls `POST /api/verification` with an HMAC signature.
3. `finalizeSubmission` recomputes the decision from stored findings + active
   policy, applies the AI advisory hold, re-verifies the APK hash and GitHub
   release asset metadata (or studio build record), then:
   - **APPROVED** → publishes the listing / applies the new version / uploads
     studio build APK to public `app-releases`, records the decision, mints a
     private report token and emails the developer.
   - **REJECTED / ACTION_REQUIRED** → keeps the listing unpublished (or keeps
     the previous live version for an update), records blocking findings, emails
     remediation steps + private report link.
   - **MANUAL_REVIEW** → keeps the listing private, records reasons, emails the
     developer, and exposes the submission through admin-only actions.
   Never publishes on failed/inconclusive scans, missing artifacts, changed
   hashes or changed release metadata.

## Where the APK lives (no Supabase Storage upload)

APKs are never copied into Supabase Storage for verification, so the Free
plan's 50 MB upload cap no longer rejects large releases:

| Submission kind | `storage_bucket` | How the worker gets the bytes |
| --- | --- | --- |
| GitHub release (`github_apk`) | `github` (marker, `storage_path` is null) | Downloads `source_url` directly from GitHub through an SSRF-guarded downloader (HTTPS + GitHub host allow-list, public-IP DNS check, every redirect re-validated, strict byte cap) and verifies the SHA-256 against the submission |
| Studio web-to-APK build (`web_build_apk`) | `apk-build-artifacts` | Reads the private object the build worker already uploaded; verified in place |

The publishing engine does the same before an approval is applied: it re-reads
the bytes (GitHub download or storage read), re-hashes them, and re-checks the
GitHub release metadata. A build whose artifact is still under verification
cannot be deleted or rebuilt from the studio.

## AI suspicious-code review

Instead of the APK binary, the scanner sends the AI a sanitised JSON payload:
the deterministic findings, permission/privacy analysis, trackers, endpoint
hosts, and **suspicious code snippets** (sensitive API class/method references,
sensitive-category co-occurrences, exported components). Every string is
secret-scrubbed with the scanner's own secret patterns before it leaves the
host, and raw secrets, personal data and URLs are never included.

The AI answer is treated as untrusted: it must match a strict schema
(`risk_assessment`: `clean` | `suspicious` | `malicious` | `inconclusive`,
`risk_summary`, `suspicious_behaviors[]` each citing an existing finding
reference, per-finding explanations and remediation). A `suspicious`/`malicious`
verdict without an evidenced behaviour, an unknown finding reference, or an
invented file path/line number is rejected and the pipeline falls back to the
deterministic report.

Decision routing (AI never publishes and never overrides a rejection):

| Deterministic decision | AI verdict | Result |
| --- | --- | --- |
| approved | clean / inconclusive / no AI | **published** (after hash + release re-verification) |
| approved | suspicious / malicious | **manual_review** — a human must confirm the behaviour |
| manual_review / rejected | any | unchanged |

Responses are cached by payload hash and usage is logged in `ai_usage_logs`
with a daily request cap.

### Multiple OpenAI-compatible providers

Admins can register any number of OpenAI-compatible platforms (OpenRouter,
Groq, Together, OpenAI, local gateways…) with a base URL, API key, model ID,
priority, timeout and optional extra headers. Keys are stored with
`pgp_sym_encrypt` in `ai_provider_config`; only the last four characters are
ever shown. The worker tries enabled providers by priority and falls back to the
`OPENROUTER_*` environment provider when none is configured.

## Required environment variables

Vercel project (website backend):

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Existing Supabase configuration |
| `SITE_URL` | Public site origin used for report links |
| `VERIFICATION_INTERNAL_SECRET` | 32+ random chars; HMAC for worker → finalize and dynamic agent |
| `ADMIN_EMAILS` | Comma-separated Supabase account emails allowed to call admin actions and manage AI providers |
| `AI_PROVIDER_ENCRYPTION_KEY` | Encrypts admin-managed AI provider keys; identical on Vercel, the scanner worker and GitHub Actions (falls back to `VERIFICATION_INTERNAL_SECRET`) |
| `SMTP_USER`, `SMTP_APP_PASSWORD` | Preferred email delivery: any SMTP account with an app password (Gmail: dedicated account + 2-Step Verification + App password). Sends OTP codes and verification notices |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_FROM` | Optional SMTP overrides (defaults: `smtp.gmail.com`, `465`, implicit TLS, `MeowPack <SMTP_USER>`) |
| `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` | Fallback email delivery when SMTP credentials are unset (missing key logs `skipped`, pipeline continues) |
| `OTP_HASH_SECRET` | Optional dedicated HMAC secret for OTP codes and action tokens (falls back to `VERIFICATION_INTERNAL_SECRET`) |
| `GITHUB_TOKEN` | Optional GitHub API token (rate limits / release metadata) |
| `GITHUB_WORKER_TOKEN`, `GITHUB_WORKER_REPO` | Optional `repository_dispatch` wake-up for the scanner workflow |
| `REPORT_RATE_LIMIT_SALT` | Optional salt for report page rate-limit hashing |
| `MAX_APK_MB` | Optional maximum APK size (default 80) |

Scanner worker (isolated host / GitHub Actions secrets): see
`scanner/.env.example`. It needs `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`SITE_URL`, `VERIFICATION_INTERNAL_SECRET` and `AI_PROVIDER_ENCRYPTION_KEY`;
dynamic analysis and `apksigner` are optional.

## One-time codes (OTP)

`POST /api/auth` (JSON) implements email one-time codes on top of Supabase Auth:

| Action | Input | Behaviour |
| --- | --- | --- |
| `signup` | `email`, `password`, `display_name` | Creates the account via a Supabase `signup` link, e-mails the generated code (templates rendered by the website, delivered over SMTP/Resend) |
| `signup-resend` | `email` | Re-sends the sign-up code for an unconfirmed account |
| `password-reset-send` | `email` | Always answers the same way whether or not the account exists |
| `password-reset-complete` | `email`, `code`, `password` | Verifies the recovery code and sets the new password |
| `login-send` / `login-verify` | `email` (+ `code`) | Passwordless sign-in, returns session tokens |
| `sensitive-action-send` / `-verify` | authenticated | Returns a short-lived HMAC-signed verification token |
| `email-change-send` / `-verify` | authenticated | Confirms the new address before switching it |

Codes are 6 digits, valid for 10 minutes, stored only as HMAC hashes in
`email_otps` (5 attempts, rate-limited per IP and per e-mail via
`consume_rate_limit`) and logged in `notification_logs`.

Until `SMTP_*` (or `RESEND_API_KEY`) is configured, sign-up, sign-up resend,
password reset and passwordless sign-in automatically fall back to Supabase
Auth's own built-in emails so those flows keep working; Supabase's mailer has a
low hourly quota (429 `over_email_send_rate_limit`), so the app-password mailer
should be configured for real traffic. The branded templates take over as soon
as the credentials exist — no code change needed. Sensitive-action and
email-change codes have no built-in equivalent and require the mailer.

## Admin review API

`POST /api/verification` with `Authorization: Bearer <supabase-access-token>`
for an account in `ADMIN_EMAILS`:

```json
{ "action": "admin-list", "status": "manual_review" }
{ "action": "admin-decision", "submissionId": "<uuid>", "decision": "approved" | "rejected", "reason": "..." }
{ "action": "admin-revoke-report", "reportRef": "rep_..." }
{ "action": "ai-providers-list" }
{ "action": "ai-provider-save", "name": "Groq", "base_url": "https://api.groq.com/openai/v1", "model_id": "llama-3.3-70b-versatile", "api_key": "...", "priority": 10, "timeout_seconds": 45, "extra_headers": {}, "enabled": true }
{ "action": "ai-provider-save", "id": "<provider uuid>", "name": "Groq", "base_url": "https://api.groq.com/openai/v1", "model_id": "...", "priority": 20 }
{ "action": "ai-provider-test", "id": "<provider uuid>" }
{ "action": "ai-provider-delete", "id": "<provider uuid>" }
```

Provider base URLs must be public `https://` endpoints that resolve to public
addresses (private/local hosts and `Authorization` extra headers are rejected,
and the connection test is DNS-pinned and never follows redirects).
`finalize` requires `X-MeowPack-Timestamp` and
`X-MeowPack-Signature: sha256=<hex hmac of "${timestamp}.${rawBody}">` and is
used only by the scanner worker.

## Report access

Reports are never public. `GET /api/report?token=<raw>` validates a SHA-256
token hash stored in `security_reports`, checks expiry/revocation/status,
rate-limits per IP+token via `consume_rate_limit`, sends
`Cache-Control: no-store` and a strict CSP/noindex headers, and escapes all
rendered fields. Raw tokens exist only in the developer email.

## Deployment

1. Apply both migrations in order (`supabase db push` or run each SQL file
   once; they are idempotent and transactional).
2. Deploy the website (`web/`) to Vercel with the required environment
   variables.
3. Deploy/run the scanner worker (Docker image in `scanner/`, or GitHub Actions
   workflow) with `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
   `SITE_URL`, `VERIFICATION_INTERNAL_SECRET` and `AI_PROVIDER_ENCRYPTION_KEY`.
4. Add AI providers with `ai-provider-save` (or set `OPENROUTER_API_KEY` as a
   fallback) and verify each with `ai-provider-test`.
5. For automated dynamic coverage, set up the isolated Android analysis host
   described in `scanner/README.md`, set `DYNAMIC_ANALYSIS_ENABLED=1` (and
   `DYNAMIC_MODE=external` + `DYNAMIC_ANALYZER_URL` for the two-host setup), and
   keep `decision.require_dynamic_analysis` enabled in the policy.
6. Schedule `python3 -m meowscan.worker --cleanup` to purge expired artifact
   records (already included in the GitHub Actions workflow).

## Tests

```bash
cd web && npm test && npx tsc --noEmit && npm run build
cd scanner && python3 -m unittest discover -s tests -t . -v
```

## Verification notes and limitations

- Dynamic analysis must run on an isolated emulator or dedicated host; the
  GitHub Actions worker runs static analysis only, so releases go to manual
  review when the policy requires dynamic coverage. Without a provider the AI
  step falls back safely to the deterministic report.
- Email is delivered over SMTP (Gmail app password) when configured, else
  Resend, else each notification is logged as `skipped` instead of failing the
  pipeline.
- APK signing cryptographic verification uses `apksigner` when installed
  (including auto-discovery from `ANDROID_HOME` build-tools); otherwise
  certificate fingerprints are extracted and the result is explicitly marked
  unverified.
- The legacy private `verification-artifacts` bucket is still cleaned up by
  the worker, but new submissions no longer write to it. The plan's storage
  upload cap still applies to the studio build worker's own upload.
- Existing production rows and storage buckets are preserved. Legacy drafts
  without an approved verification cannot be published via
  `set-listing-status` until they pass verification.
