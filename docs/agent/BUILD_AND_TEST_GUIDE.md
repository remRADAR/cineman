# CINEMAN / iPMAN TV — Build, Test, CI, and Release Guide

Inspected commit: `baa76e10c6a9f65b0793ce107eb2536b60a700b5`
Inspection date: 2026-12-29. **PASS** below means the command/run was actually observed successful; **NOT RUN** means no current evidence was obtained.

## 1. Prerequisites

| Scope | Required/observed toolchain |
|---|---|
| Gradle | Wrapper **9.4.1**; use `./gradlew`, not an assumed system Gradle |
| Android/desktop CI Java | Temurin **21** |
| Provider-service Java | **17+** |
| Android SDK in CI | platform `android-37.0` or `android-37.1`; build-tools `37.0.0`; mobile emulator uses Android 35 x86_64 |
| Web CI | Node **20**, `npm ci` with `web/package-lock.json` |
| Stream probe | Node **22** in the Android TV workflow |
| Desktop native build | `pkg-config`, GStreamer development packages, mpv, WebKitGTK, GTK, X11 and related packages; CI installs these with `sudo apt-get` |
| Device runtime | Android TV playback requires an ARM64 device/emulator; production APK default ABI is `arm64-v8a` |

Initialize submodules only when a build actually needs them:

```bash
git submodule update --init --recursive
```

The inspection checkout had both submodules uninitialized. Checked-in AARs and prebuilt native assets may satisfy other build paths, but a clean full build must be tested with submodules initialized.

For local non-secret configuration, CI uses an empty `local.properties`. Do not commit real SDK paths, generated runtime configuration, tokens, or signing properties.

## 2. Web

```bash
cd web
npm ci
npm run typecheck
npm test
npm run build
npm run e2e
```

`npm run e2e` expects a production build. Playwright starts `npm run preview -- --port 4173 --strictPort --host 127.0.0.1` automatically through `playwright.config.ts`; use `npx playwright install --with-deps chromium` on a new Linux runner.

CI builds with:

```bash
VITE_PROVIDER_API_URL=https://ipman-provider-engine.radarcharts-cache.workers.dev npm run build
```

The workflow then verifies that the bundle contains that Worker URL. Never put the provider-service API key in a `VITE_*` variable.

### Observed local result on inspected commit

- `npm run typecheck` — **PASS**.
- `npm test -- --run` — **PASS**, 8 test files / 40 tests.
- `npm run build` — **PASS**; Vite warned that the main JS chunk exceeds 500 kB.

### Observed current-main CI

Run [52407578468](https://github.com/remRADAR/cineman/actions/runs/52407578468): **PASS** for typecheck, Vitest, build, Worker URL assertion, Chromium installation, and `npm run e2e`.

## 3. Shared desktop / Live TV tests

Canonical CI commands:

```bash
./gradlew :composeApp:desktopTest --no-daemon --tests "com.nuvio.app.features.livetv.*"
./gradlew :composeApp:desktopTest --no-daemon
```

Run them on a Linux host with the native dependencies listed above. The workflows create an empty `local.properties` before running.

### Current-main CI result

Run [52407578441](https://github.com/remRADAR/cineman/actions/runs/52407578441): **FAIL**.

- Focused Live TV: 55 tests completed, 1 failed.
- Full desktop: 2,425 tests completed, 1 failed, 11 skipped.
- Both fail `PlaybackRecoveryTest.classifiesHttpStatusesAndRegionalRestrictions`: expected `SEGMENT_ERROR`, actual `HTTP_404`.

A provider-service-only Gradle property exists for constrained environments (`-PipmanProviderServiceOnly=true`), but it changes module inclusion and is not a substitute for the canonical full CI commands. Earlier sandbox attempts without native packages or with excessive Kotlin heaps failed; do not report those attempts as product test failures or passes.

## 4. Android build and unit tests

```bash
./gradlew :androidApp:assembleFullDebug --no-daemon --stacktrace
./gradlew :androidApp:testFullDebugUnitTest --no-daemon --stacktrace
```

Current-main run [52407578517](https://github.com/remRADAR/cineman/actions/runs/52407578517): **PASS** for both jobs.

TV/package contract build:

```bash
./gradlew -PandroidDebugTestAbis=arm64-v8a,x86_64 \
  :androidApp:assembleFullDebug :androidApp:assembleFullDebugAndroidTest --stacktrace
```

The workflow copies artifacts to `apk/` and checks:

- `android.intent.category.LEANBACK_LAUNCHER`;
- `android.software.leanback`;
- `lib/arm64-v8a/` native library entries.

Do not remove the production ARM64 requirement to accommodate an x86 hosted emulator. Current-main run [52407578541](https://github.com/remRADAR/cineman/actions/runs/52407578541) passed APK build and manifest/ARM64 validation but failed the separate mobile emulator job.

## 5. Android mobile emulator / instrumentation

The workflow creates an Android 35 `google_apis;x86_64` AVD, boots with software acceleration when KVM is unavailable, waits for boot and input service, then runs the equivalent of:

```bash
adb install <full-debug.apk>
adb install <full-debug-androidTest.apk>
adb shell am instrument -w -r \
  -e class com.nuvio.android.LiveTvHlsPlaybackSmokeTest \
  <test-application-id>/androidx.test.runner.AndroidJUnitRunner
```

Current-main result: **FAIL before instrumentation**. `adb install` hit `PackageManagerInternal.freeStorage(...)` null-pointer exception after an approximately nine-minute emulator boot. The app APK had built successfully. No current-main mobile instrumentation pass is claimed.

Any future retry must capture emulator state, package-manager readiness, install output, and logcat. A retry must not hide a genuine application installation failure.

## 6. Provider service and Worker

Compile/package the service as CI does:

```bash
./gradlew -PipmanProviderServiceOnly=true \
  :provider-service:compileKotlin :provider-service:installDist --no-daemon
```

Run locally with Java 17+ and a server-side key:

```bash
export IPMAN_PROVIDER_API_KEY='<local-test-key>'
./gradlew :provider-service:run
```

Endpoints:

```text
GET /health
GET /v1/providers
GET /v1/streams?tmdbId=550&type=movie
GET /v1/streams?tmdbId=1399&type=tv&season=1&episode=1
```

Authenticated endpoints accept `Authorization: Bearer <key>` or `X-API-Key: <key>`. The service binds `0.0.0.0:8787` by default; use loopback-only exposure for local development.

Worker smoke test:

```bash
cd provider-engine
node smoke-test.mjs
```

Read `provider-engine/README.md` before deploying. Keep `NATIVE_PROVIDER_SERVICE_API_KEY` as a Worker secret and do not bind a production custom domain as part of staging.

### Observed live checks

- Render `/health` — **PASS**, HTTP 200 `ok:true`.
- Direct unauthenticated `/v1/providers` — **PASS as a negative security check**, HTTP 401.
- Worker `/health` production and staging — **PASS**, HTTP 200.
- Worker `/v1/native/providers` — **PASS**, 17 unique providers returned.
- Full authenticated provider fan-out/playback — **NOT RUN** during reconnaissance.

## 7. Stream source probe

```bash
node scripts/verify-ipman-streams.mjs
```

The script samples only 12 channels marked verified-live in the remote snapshot. For HLS it checks master manifest, variant playlist, and first media segment; it does not decode video/audio. It exits successfully when at least one sample passes, even if others fail.

Current-main CI result: **9/12 reachable**; Red Bull TV, ABC News Live, and 2GB (1080p) failed with variant HTTP 404. The job passed because 9 sources passed. This is not a catalogue-wide health audit or end-to-end playback certification.

## 8. CI trigger map

| Workflow | Important triggers | Validation |
|---|---|---|
| `android-validation.yml` | Android/App paths, PRs | Full debug APK and unit tests |
| `android-tv-restream-validation.yml` | Android/App/Gradle paths, PRs, schedule `17 */6 * * *` | APK, TV manifest/ARM64, mobile emulator, 12-source probe |
| `livetv-native-validation.yml` | Live TV source/tests, Gradle, workflow | Focused Live TV and full desktop tests |
| `native-provider-service.yml` | Provider/service/Worker paths | Compile, auth, providers, Worker forwarding, Docker, live integration |
| `web-build.yml` | `web/**`, workflow | Typecheck, Vitest, build, Worker URL, Playwright |
| `cinemaos-desktop-release.yml` | Manual `workflow_dispatch` | Unsigned macOS/Windows packages and optional GitHub release |

No current-main run was established for `native-provider-service.yml` or the manual desktop release workflow during this inspection.

## 9. Desktop release

Manual workflow: `.github/workflows/cinemaos-desktop-release.yml`.

It uses JDK 25, upstream LFS URL `https://github.com/NuvioMedia/NuvioDesktop.git`, and produces unsigned macOS arm64/x86_64 DMGs and Windows x64 MSI files. It can optionally publish a GitHub release with `SHA256SUMS`. Signing/notarization and rollback were not tested. Helper scripts include `scripts/build-macos-release-dmgs.sh` and `scripts/build-ios-ipa.sh`.

## 10. Deployment and rollback

Render service/static-site metadata and health endpoints were inspected read-only. The JVM service's latest listed deploy is live at `d331bab49870597ef7ef19251ef805e64df60e2f`; its provider directories match inspected `main`. The web preview's latest listed deploy is `260a826e0b8c157bbe02826460ef4b197821f717` and is behind current `main` for `web/`.

**NOT VERIFIED:** production custom domain, approved promotion process, deployment rollback, Android store rollout, or current desktop release artifacts. Do not infer them from a healthy preview endpoint.
