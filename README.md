# MeowPack

A friendly, considered marketplace for Android apps and games. MeowPack gathers
reviewed listings, traceable GitHub releases, and a native Web-to-APK Studio in
one sky-blue cat-panda package.

- Website: [meowpack.vercel.app](https://meowpack.vercel.app)
- Android releases: [github.com/explorefaith/MeowPack/releases](https://github.com/explorefaith/MeowPack/releases)
- Source: [github.com/explorefaith/MeowPack](https://github.com/explorefaith/MeowPack)

[![GitHub release](https://img.shields.io/github/v/release/explorefaith/MeowPack?display_name=tag)](https://github.com/explorefaith/MeowPack/releases)
[![License: check repository](https://img.shields.io/badge/license-see%20repository-1F6FE0)](https://github.com/explorefaith/MeowPack)

## Brand

| Token | Light | Dark |
| --- | --- | --- |
| Background | `#CFEEFF` | `#14245F` |
| Primary | `#1F6FE0` | `#5B9BFF` |
| Navy / text | `#14245F` | `#F2F7FF` |
| Surface | `#FFFFFF` | `#1B2F6B` |
| Soft pink accent | `#F7BFCE` | `#F7BFCE` |

The cat-panda mascot lives in `assets/brand/` and `web/public/`.

## Repository layout

| Path | What it is |
| --- | --- |
| `lib/`, `android/`, `assets/`, `test/` | Flutter Android app |
| `web/` | Marketing site, developer portal, Web-to-APK Studio UI, Vercel API routes |
| `worker/` | Isolated APK build worker + Android wrapper template |
| `supabase/migrations/` | Database schema (migration files are never renamed) |
| `tools/marketplace/` | Catalog/import tooling |

## Build and test

```bash
# Android app
flutter pub get
flutter analyze
flutter test
flutter build apk --release

# Website
cd web && npm ci && npm run build

# APK worker
cd worker && npm ci && npm test
```

## Signing and compatibility

These identifiers are intentionally kept from before the rebrand so existing
users keep updates, sign-ins, downloads and saved data:

- Android application ID, namespace and native channel: `com.elvett.app`
- Deep link scheme: `elvett://app`
- SharedPreferences / download keys and notification channel IDs (`elvett_*`)
- Worker signing env vars (`ELVETT_APK_*`, `ELVETT_SIGN_*`) and existing keystores
- Supabase migration filenames

## License

Fonts are licensed under the SIL Open Font License; see `licenses/`. Other
project licensing follows the repository owner's terms.
