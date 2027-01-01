# Agent notes — Elvett / MeowPack

Keep agent context small (free-tier requests are capped at 4 MB total conversation size).

## Never read or grep blindly

These directories are regenerable or machine-generated and can be hundreds of MB:

- `build/`, `.dart_tool/` — Flutter/Dart build output (`*.apk`, `*.dill`, `*.so`)
- `tools/marketplace/.cache/` — ~430 MB of GitHub API JSON (single files up to 6 MB)
- `web/node_modules/`, `worker/node_modules/`, `web/dist/`
- `.cloud-attachments/`, `.zcode/`, `.git/`

When searching, exclude them explicitly, e.g.:

```sh
rg --glob '!tools/marketplace/.cache/**' --glob '!build/**' --glob '!**/node_modules/**' -n pattern
```

## Working rules

- Do not `cat` / `Read` whole files over ~200 KB or minified JSON. Use `head`, `grep -n`, `jq` filters, or `Read` with `offset`/`limit`.
- Use the Explore / general-purpose subagent for broad searches so large file contents stay out of the main conversation.
- Do not paste large logs, full diffs, or binary/base64 data into chat. Summarize.
- Browser/UI checks: screenshots stay in history and are re-sent every turn. Do them in a short, dedicated session and avoid more than ~8–10 screenshots per session.
- Start a new session (or `/compact`) after a long debugging phase.

## Repo layout

- `lib/`, `android/`, `assets/`, `test/` — Flutter app
- `web/` — Vite + React + TypeScript storefront (`npm test` / `npm run build`)
- `worker/` — Cloudflare Worker
- `scanner/` — Python scanner
- `supabase/migrations/` — Postgres/Supabase migrations
- `tools/marketplace/` — catalog build scripts (outputs in `.cache/`, ignored)
