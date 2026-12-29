# MeowPack Web-to-APK build worker

This service turns an uploaded web project ZIP into a real signed Android APK.
It is deliberately **not** a Vercel/serverless function: it runs Android SDK,
JDK and Gradle in an isolated workspace with a wall-clock timeout, and talks to
Supabase through a database-backed job queue.

## Pipeline

```
website (web/)               Supabase                    worker (this folder)
────────────────             ────────                    ────────────────────
upload ZIP ──signed URL──▶  apk-build-uploads
prepare-build / start-build ▶ apk_build_jobs (queued)
                             ◀── claim_apk_build_job ─── poll queue
                                                         extract (safe ZIP)
                                                         analyze project
                                                         generate WebView wrapper
                                                         Gradle assembleRelease
                                                         zipalign + apksigner
                                                         validate manifest/APK
store signed APK ◀────────  apk-build-artifacts ◀────── upload
signed download URL ◀──────  job result / logs / progress
publish-build ───────────▶  app-releases (public) + applications/versions
```

* Each job gets a fresh temporary workspace under `BUILD_WORKSPACE_ROOT`,
  removed in a `finally` block after the APK is uploaded.
* Uploaded JavaScript/HTML is **never executed** on the website, API or worker.
  It is copied into `app/src/main/assets/www` and served inside the generated
  app from a private WebView-only origin (`https://appassets.meowpack.local`)
  intercepted in memory by `MainActivity.java`.
* Generated APKs are signed with `apksigner` (v2/v3), aligned with `zipalign`
  and verified by the worker before upload.

## Requirements

* Node.js 20+ (this repo develops against Node 26)
* JDK 17+ (`JAVA_HOME`)
* Android SDK (`ANDROID_HOME` / `ANDROID_SDK_ROOT`) with a platform (35) and
  build-tools containing `aapt2`/`aapt`, `zipalign` and `apksigner`.
* Gradle is downloaded by the generated project's wrapper (Gradle 8.9) and
  Android Gradle Plugin 8.7.3 dependencies are cached in `~/.gradle`.

## Configuration

Copy `.env.example` to `.env` and fill in:

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | Service-role key for queue, private buckets and artifact upload. Never expose to the browser. |
| `WORKER_ID` | Name recorded on claimed jobs. |
| `WORKER_CONCURRENCY` | Jobs processed in parallel (keep `1` on small hosts). |
| `WORKER_POLL_MS` | Queue poll interval. |
| `WORKER_STALE_MINUTES` | Running jobs older than this are marked failed by recovery. |
| `BUILD_TIMEOUT_MS` | Hard timeout for one Gradle build (default 10 min). |
| `BUILD_WORKSPACE_ROOT` | Temp workspace parent directory. |
| `ANDROID_HOME` / `JAVA_HOME` | Toolchain locations. |
| `GRADLE_ARGS` | Optional extra Gradle flags, e.g. `--offline` on pre-warmed hosts. |
| `ELVETT_APK_KEYSTORE_BASE64` | Base64-encoded PKCS12/JKS release keystore. Recommended for production. |
| `ELVETT_APK_KEYSTORE_PATH` | Alternative path to a keystore file on the worker host. |
| `ELVETT_APK_KEYSTORE_PASSWORD` | Keystore password (required with the two options above). |
| `ELVETT_APK_KEY_ALIAS` | Key alias (default `elvett`, kept for existing signing keys). |
| `ELVETT_APK_KEY_PASSWORD` | Key password if different from the store password. |
| `WORKER_KEY_DIR` | Where the fallback development keystore is kept (default `.keys`, mode 700). |

If no production keystore is configured, the worker generates a persistent
development keystore in `WORKER_KEY_DIR` (private key + password file chmod
600) so local builds are still properly signed. **Replace it with a managed
production key before publishing real apps**, and back that key up: Android
requires the same key to upgrade an installed package.

Never commit `.env`, `.keys/`, keystores or passwords. They are ignored by git.

## Run locally

```bash
cd worker
npm install
npm start
```

Start one or more processes to scale; the queue uses
`FOR UPDATE SKIP LOCKED`, so each job is claimed by exactly one worker.

### Local build without Supabase

The exact build engine can be exercised from the CLI:

```bash
node src/cli.mjs \
  --zip /path/to/project.zip \
  --config /path/to/config.json \
  --icon /path/to/icon.png \
  --splash /path/to/splash.png \
  --out ./out
```

`config.json` uses the same fields as the studio: `name`, `packageName`,
`versionName`, `versionCode`, `developerName`, `description`, `themeColor`,
`backgroundColor`, `orientation` (`portrait|landscape|auto`), `fullscreen`,
`statusBarVisible`, `navBarBehavior` (`visible|hidden|immersive`),
`internetPermission`, `keepScreenAwake`, `showSplash`.

## Hosted runner on GitHub Actions (MeowPack production)

MeowPack's production builds run on GitHub Actions using
`.github/workflows/apk-worker.yml`:

* `web/api/studio.ts` queues a job and sends a `repository_dispatch`
  (`apk-build-queued`) event to GitHub using `GITHUB_WORKER_TOKEN` (set in
  Vercel production env).
* The workflow starts an Ubuntu runner with JDK 17, Android SDK platform 35,
  build-tools 35 and Node 22, restores the Gradle cache, then runs the worker
  with `WORKER_DRAIN=1` so it drains queued jobs and exits.
* A `*/5 * * * *` schedule is kept as a fallback if a dispatch is ever missed.
* Required repository secrets:
  `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
  `ELVETT_APK_KEYSTORE_BASE64`, `ELVETT_APK_KEYSTORE_PASSWORD`,
  `ELVETT_APK_KEY_ALIAS`, `ELVETT_APK_KEY_PASSWORD`.
* The production keystore is kept outside the repository; do not lose it or
  previously published apps cannot receive upgrades.

No inbound ports are needed for this runner. The optional `PORT` health server
(`GET /health`) is only for container hosts such as Render.

## Docker

```bash
docker build -t meowpack-apk-worker worker
docker run --rm --env-file worker/.env \
  -v meowpack-worker-keys:/var/lib/meowpack-worker/keys \
  meowpack-apk-worker
```

The image includes OpenJDK 17, Android SDK platform 35 and build-tools 35,
runs as a non-root user and exposes no inbound ports. Use a volume for
`WORKER_KEY_DIR` only in development; production keys should be injected from a
secret manager via `ELVETT_APK_KEYSTORE_BASE64`.

## Security checks

* **Zip Slip**: absolute paths, drive letters, `..`, backslashes, NUL bytes and
  symlink entries are rejected before writing.
* **Archive bombs**: max 5000 entries, 250 MB uncompressed, 25 MB per file and
  a 200× compression-ratio cap; streamed byte counters enforce limits during
  extraction as well.
* **Isolation**: each build has its own temporary directory; Gradle runs with
  `--no-daemon` and is killed as a process group on timeout. Uploaded code is
  never executed.
* **Signing**: private keys stay on the worker; passwords are passed to
  `apksigner` through environment variables, never logs or command lines.
* **Validation**: package name, version name/code, min/target SDK, permissions,
  launchable activity, entry asset, signature files and SHA-256 are verified
  on the signed APK before it is stored.
* **Ownership**: every studio API action checks the authenticated developer
  owns the job; artifacts are served only through short-lived signed URLs.

## Project analysis

The worker (and a matching browser-side check in `web/src/lib/studio.ts`)
reports the selected HTML entry point, CSS/JS, local assets, external
dependencies and domains, missing/broken local references, and unsupported web
APIs (geolocation, camera/mic, WebUSB/Bluetooth/Serial/HID/NFC, WebXR, Web
Notifications, Payment Request, SharedArrayBuffer, Service Worker, Node APIs).
Unsupported features are explained clearly and **left unchanged** in the
project files.

## Extending to other output formats

`src/build.mjs` is the orchestrator and delegates to small modules:
`archive.mjs`, `analyze.mjs`, `android.mjs`, `gradle.mjs`, `signing.mjs` and
`validate-apk.mjs`. `prepareAndroidProject` and the template under
`template/android` isolate the Android-specific wrapper. Additional targets
(e.g. a PWA bundle or desktop wrapper) can be added as another preparation +
build adapter behind the same job queue/reporting contract.
