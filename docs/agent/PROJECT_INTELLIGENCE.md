# CINEMAN / iPMAN TV — Project Intelligence

Inspection date: **2026-12-29 (UTC)**
Source commit: **`baa76e10c6a9f65b0793ce107eb2536b60a700b5`** (`origin/main`)
Documentation branch: `vibe/project-core-intelligence-80c6fc`
Repository: https://github.com/remRADAR/cineman

Evidence labels: **VERIFIED FACT** = source, metadata, test, or runtime output; **OBSERVED** = visible in code/configuration without runtime proof; **INFERENCE** = reasoned interpretation; **UNKNOWN** = evidence unavailable; **STALE** = historical statement contradicted or not revalidated.

## 1. Canonical project brief

- **Product:** iPMAN TV, one combined entertainment application with on-demand Cinema and Live TV. The repository description is “The real iPMan Network”; the root Gradle project is still named `Nuvio`; Android namespace is `com.nuvio.android`, application ID is `com.ipman.tv`, and debug application ID is `com.ipman.tv.debug`. These are compatibility identifiers, not instructions to rename the product. **VERIFIED FACT:** `README.md`, `settings.gradle.kts`, `androidApp/build.gradle.kts`.
- **Repository:** public, not a fork, default branch `main`, GPL-3.0, created 2026-12-24T17:52:21Z. Only remote observed: `origin https://github.com/remRADAR/cineman.git`. **VERIFIED FACT:** GitHub metadata and `git remote -v`.
- **Checkout limit:** the inspection checkout is shallow (`git rev-parse --is-shallow-repository` returned `true`). Full first-commit and upstream lineage are therefore **UNKNOWN**. NuvioMedia/NuvioDesktop, MPVKit, quickjs-kt, and usenet-engine references are provenance leads, not proof of fork lineage. **VERIFIED FACT:** `.gitmodules`, `native/usenet/engine-source.json`, `.github/workflows/cinemaos-desktop-release.yml`.
- **Current product state:** substantial Cinema, Live TV, player, provider-service, web, Android TV, and test code exists. It is not accurate to describe the whole system as production-verified: current `main` has red Live TV native CI and a failed Android mobile emulator job. **VERIFIED FACT:** Actions runs 52407578441 and 52407578541.

## 2. Product journeys and route graph

### Native/shared application

1. App entry: `MainActivity.kt` / platform `App()` -> profile gate and `MainAppContent.kt`.
2. Main tabs: Home, Search, Library, Profile; `LiveTvRoute` is a separate full-screen Navigation 3 destination. Detail, stream, and player routes are defined in `navigation/Routes.kt`. **OBSERVED:** `MainTabsDestination.kt`, `MainAppContent.kt`, `navigation/Routes.kt`.
3. Cinema: catalogue/detail -> `StreamRoute` source search -> `PlayerRoute(launchId)` -> platform player. Source search combines addons/plugins, debrid/cloud sources, and `NativeCinemaSources`. **OBSERVED:** `MainAppContent.kt`, `StreamDestination.kt`, `PlayerDestination.kt`, `features/streams/StreamSearchSessions.kt`, `features/player/PlayerStreamsRepository.kt`.
4. Live TV: `LiveTvScreen.onPlay` -> `LiveTvPlaybackCoordinator.select` -> `StreamRouter`/`HttpStreamValidator` -> record history -> `PlayerLaunchStore` -> `PlayerRoute`. **OBSERVED:** `MainAppContent.kt:744-755,1765-1775`.
5. Android TV entry: launcher icon with `LAUNCHER` and `LEANBACK_LAUNCHER`; Leanback feature is optional in the manifest. Deep-link schemes are `cinemaos`, `nuvio`, and `stremio`, plus HTTPS callback hosts `cinemaos.live` and `nuvio.tv`. **VERIFIED FACT:** `androidApp/src/main/AndroidManifest.xml`.

### Web application

- `web/src/App.tsx` defaults to the `livetv` tab and switches between `CinemaOs` and Live TV. It loads the bundled snapshot, merges imported playlists, filters channels, and launches HLS.js or native video through `ZapSessionGuard`, `StreamRouter`, and `PlaybackRecoveryController`. **OBSERVED:** `App.tsx`, `components/Player.tsx`.
- Cinema uses TMDB when `VITE_TMDB_API_KEY` is present and renders a no-key state otherwise. Cinema playback supports explicitly connected Stremio-compatible addons and, when `VITE_PROVIDER_API_URL` is set, Worker manifest/resolve/native-stream endpoints. **OBSERVED:** `components/CinemaOs.tsx`, `components/CinemaPlayback.tsx`.
- **Not on current `main`:** the URL router/deep-link implementation is in open PR #16 (`19ae9a16`). Open PR #17 currently contains that commit as well as its Live TV fixes; this coupling must be resolved deliberately before merging either PR. **VERIFIED FACT:** PR #16/#17 commit and file lists.

## 3. System context

```mermaid
flowchart LR
  A[Android TV / mobile] --> B[composeApp shared UI and domain]
  D[Desktop] --> B
  I[iOS source sets] --> B
  W[React web] --> X[Web catalogue, router, recovery]
  B --> P[Platform player: ExoPlayer, libmpv, desktop/iOS engines]
  X --> HP[HLS.js or native video]
  B --> R[Live TV repository and stream router]
  X --> R2[Web provider adapters and stream router]
  R --> S[Channel snapshot and M3U playlists]
  X --> S2[Bundled snapshot and localStorage playlists]
  B --> N[TMDB, Trakt, Simkl, MDBList, Supabase]
  X --> N2[TMDB and optional provider API]
  R2 --> C[Cloudflare Worker]
  C --> J[JVM provider-service on Render]
  B --> J2[Direct native provider implementations]
  J --> V[Third-party provider endpoints]
  J2 --> V
  P --> V
  HP --> V
```

**OBSERVED:** module boundaries above. Third-party provider availability, authorization, and playback were not comprehensively tested.

## 4. Stack with exact evidence

| Layer | Observed version / technology | Evidence |
|---|---|---|
| Gradle | wrapper **9.4.1**, Kotlin DSL | `gradle/wrapper/gradle-wrapper.properties` |
| Android build | AGP **9.2.0**; compile SDK **37**, target **36**, min **24** | `gradle/libs.versions.toml`, `androidApp/build.gradle.kts` |
| Kotlin / UI | Kotlin **2.5.0**; Compose Multiplatform **1.13.0**; Material3 **1.13.0** | `gradle/libs.versions.toml` |
| CI Java | JDK **21** for Android/desktop; JDK **17** for provider-service | Android and Live TV workflows; `native-provider-service.yml` |
| Networking / serialization | coroutines **1.10.2**, serialization **1.10.0**, Ktor **3.4.1**, OkHttp used in Android/JVM source sets | version catalog; `composeApp/build.gradle.kts` |
| Media | Media3 **1.11.2** in catalog, ExoPlayer HLS/DASH/SmoothStreaming/RTSP, libmpv/`mpv-android-lib` **0.2.2**, vendored player bridges | version catalog; `PlayerEngine.android.kt`; `desktopMain` |
| Backend / profiling | Supabase **3.4.1**, Sentry **8.47.0** Android / **8.52.0** desktop | version catalog; generated runtime-config task |
| Web | React/React DOM **^18.3.1**, hls.js **^1.5.17**, Vite **^5.4.11**, TypeScript **^5.6.3**, Vitest **^2.1.8**, Playwright **^1.66.1** | `web/package.json`; lockfile resolves Vite 5.4.21 and Vitest 2.1.9 |
| Provider service | Java 17+, JDK `HttpServer`, fixed 12-thread pool, Docker Temurin 17 | `provider-service/ProviderServiceMain.kt`, `Dockerfile` |
| Edge gateway | Cloudflare Worker ES module | `provider-engine/worker.js`, `wrangler.toml` |
| Native Usenet | Go engine distributed as prebuilt `.so` child-process executables for four ABIs; source not embedded | `native/usenet/README.md`, `prebuilt/manifest.json` |

Persistence is platform storage plus profile-scoped repositories; Supabase PostgREST/RPC and Storage are used for profiles, avatars, and progress sync. Live TV web playlists use localStorage; native Live TV uses `CinemaPrefs` keys prefixed with the active profile ID. **OBSERVED:** `ProfileRepository.kt`, `WatchProgressRepository.kt`, `LiveTvRepository.kt`, `web/src/lib/playlists.ts`.

## 5. Critical data flows and state ownership

### Live TV native

`LiveTvChannel` -> snapshot/M3U repository -> provider adapters -> `StreamRouter` health ranking -> bounded `HttpStreamValidator` probe -> `LiveTvPlaybackCoordinator` recovery -> `PlayerLaunch` -> shared player.

- Snapshot: bundled `files/channels-snapshot.json`, remote GitHub snapshot fallback, six-hour refresh. Parsed bundled JSON contains **5,943 channels**, **160** IDs marked verified-live, and **40** offline IDs. These flags are catalogue metadata, **not proof of current playback**. **VERIFIED FACT:** JSON parse of native and web copies; the files are byte-identical.
- M3U parser supports `EXTINF`, quoted attributes, `EXTVLCOPT` User-Agent/Referer/Origin, HTTP/HTTPS/RTMP, and playlist-scoped stable IDs. **OBSERVED:** `M3uPlaylistParser.kt`.
- Validator uses a bounded ranged GET, 4,000 ms timeout and 2,048-byte probe limit; it intentionally does not download a full stream. **OBSERVED:** `HttpStreamValidator.kt`.
- Router defaults include four sources/channel, two attempts/source, bounded exponential backoff, and five-minute route cache. Coordinator has three recovery attempts. **OBSERVED:** `StreamRouter.kt`, `LiveTvPlaybackCoordinator.kt`.
- `ZapSessionGuard` uses generation tokens so stale preparation cannot overwrite a newer selection. **OBSERVED:** `ZapSessionGuard.kt` and web `zapGuard.ts`.

### Cinema native

TMDB/metadata -> detail -> stream search across configured providers -> stream selection -> `PlayerLaunchStore` -> shared player. Android engine selection supports Auto, ExoPlayer, and libmpv; RTMP and several ClearKey HLS cases force libmpv or ExoPlayer as appropriate. Desktop and iOS have separate player implementations. **OBSERVED:** `AutoPlaybackEngineResolver.kt`, `PlayerEngine.android.kt`, `PlayerEngine.desktop.kt`, `PlayerEngine.ios.kt`.

### Provider gateway

Web/native client -> Cloudflare Worker `/v1/manifest`, `/v1/resolve`, `/v1/native/providers`, `/v1/native/streams` -> authenticated JVM service -> provider implementations. Worker secrets remain server-side; JVM service accepts Bearer or `X-API-Key`. **OBSERVED:** `provider-engine/worker.js`, `provider-service/ProviderServiceMain.kt`.

## 6. Integrations and configuration names

Configuration names only; no secret values were read or recorded.

| Integration | Configuration / authentication | State |
|---|---|---|
| TMDB | `VITE_TMDB_API_KEY` web; generated native runtime config | Implemented; live catalogue not comprehensively verified |
| Supabase | generated Supabase URL/anon configuration; PostgREST/RPC/Storage | Implemented; live account sync unverified |
| Trakt / Simkl / MDBList | account tokens in platform integration stores | Implemented; live sync unverified |
| Sentry | `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` for Android release; desktop release secrets | Configured; runtime reporting unverified |
| Cloudflare Worker | `NATIVE_PROVIDER_SERVICE_URL`, `NATIVE_PROVIDER_SERVICE_API_KEY`, `ALLOWED_ORIGINS` | Live health and provider list verified; deployed source provenance unknown |
| Render JVM service | `IPMAN_PROVIDER_API_KEY`, optional `PORT` | Live `/health` verified; direct unauthenticated `/v1/providers` returns 401 |
| Web provider gateway | `VITE_PROVIDER_API_URL` | CI bundle assertion verified; deployed preview uses an older web commit |
| Desktop release | `TMDB_API_KEY`, `SPORTS_ADDON_URL`, `SPORTS_BRIDGE_ADDON_URL`, `NUVIO_SUPABASE_URL`, `NUVIO_SUPABASE_ANON_KEY`, `NUVIO_SUPABASE_FALLBACK_URL` | Manual workflow only; no current run established |
| Android signing | `NUVIO_RELEASE_STORE_FILE`, `NUVIO_RELEASE_STORE_PASSWORD`, `NUVIO_RELEASE_KEY_ALIAS`, `NUVIO_RELEASE_KEY_PASSWORD` | Names only; release signing not tested |

## 7. Deployment topology verified at inspection

Read-only Cloudflare/Render connector queries and unauthenticated health requests produced:

| Resource | Verified state |
|---|---|
| Render `ipman` JVM service | `https://ipman-g72g.onrender.com`, Docker, free plan, Singapore, `/health` returned HTTP 200 `ok:true`; latest listed deploy `dep-dcpa8i02206s73bpbmug` is `live` at commit `d331bab49870597ef7ef19251ef805e64df60e2f`. `provider-service/` and `provider-engine/` have no diff between that commit and inspected `main`. |
| Cloudflare `ipman-provider-engine` | Worker exists; `https://ipman-provider-engine.radarcharts-cache.workers.dev/health` returned HTTP 200; `/v1/native/providers` returned 17 unique providers. Staging Worker health also returned 200. |
| Render `ipman-tv-preview` | `https://ipman-tv-preview.onrender.com` returned HTTP 200 and its bundle references the expected Worker URL. Latest live deploy is commit `260a826e0b8c157bbe02826460ef4b197821f717`, not inspected `main`; `web/` differs afterward by Live TV recovery/routing files. **The preview is not proof of current `main` web behavior.** |
| Older `remRADAR/iPMan` static previews | `ipman-preview` and `ipman-cinemaos-preview` returned HTTP 200. They belong to the upstream-looking repository and are not canonical deployments of this checkout. |

No production custom domain, release promotion, rollback runbook, Android store rollout, or current desktop release was verified. **UNKNOWN.**

## 8. Current verification snapshot

| Scope | Result at inspected commit |
|---|---|
| Local web on `baa76e10c` | **PASS:** `npm run typecheck`; **PASS:** 8 Vitest files / 40 tests; **PASS:** production build. |
| Current `main` web CI run 52407578468 | **PASS:** typecheck, unit tests, build, Worker bundle assertion, Playwright install and `npm run e2e`. |
| Current `main` Android CI run 52407578517 | **PASS:** full debug build and unit tests. |
| Current `main` Live TV native CI run 52407578441 | **FAIL:** focused 55 tests / 1 failure; full desktop 2,425 tests / 1 failure / 11 skipped. Both fail `PlaybackRecoveryTest`: expected `SEGMENT_ERROR`, got `HTTP_404`. |
| Current `main` Android TV workflow run 52407578541 | **PARTIAL/FAIL:** APK build, Leanback/ARM64 validation, and source probe passed; mobile emulator install failed with `PackageManagerInternal.freeStorage(...)` NPE. Probe reached 9/12 sampled sources; three variant playlists returned 404. |
| Device playback | **NOT RUN:** no ARM64 Android TV device/emulator or Nigerian network test evidence. A manifest/segment probe is not decoder playback. |

## 9. Security, privacy, and rights boundaries

- Keep provider API keys, signing material, Supabase service credentials, and signed stream URLs server-side or in platform secret storage. Vite/TMDB and Supabase anon values are public client configuration by design; do not confuse them with server secrets. **OBSERVED:** generated runtime config and Worker/service documentation.
- Do not bypass DRM, authentication, subscriptions, geographic licensing, anti-abuse controls, or provider rate limits. Regional routing only selects explicitly configured authorized endpoints; it is not a VPN/proxy system. **OBSERVED:** `RegionalRouting.kt`, `web/src/lib/regionalRouting.ts`.
- The Worker README explicitly states CORS is not authentication and broad public rollout needs rate limiting and abuse monitoring. Direct JVM service authentication was verified with a 401 response. **VERIFIED FACT:** `provider-engine/README.md`, runtime request.
- Android manifest declares `android:usesCleartextTraffic="true"` and `android:largeHeap="true"`; these are review items, not a formal security finding. **OBSERVED:** `androidApp/src/main/AndroidManifest.xml`.
- This reconnaissance was not a formal security audit. No credentials were printed, no production data was changed, and no deployment/permission action was performed.

## 10. Product invariants and recommended next steps

Preserve: combined Cinema + Live TV identity; approved iPMAN branding/assets; catalogue/provider behavior; player lifecycle and position; audio/subtitle state; history and profile-scoped persistence; Android TV D-pad focus and remote back behavior; mobile touch and responsive scaling; optional safely degradable external routing; provider rights and rate limits.

Recommended order:

1. Land or rebuild the classifier/coordinator correction without accidentally coupling PR #16's router commit; restore green focused and full desktop CI.
2. Make Android mobile emulator installation reliable with diagnostics/retry that cannot mask a real app install failure; test on an ARM64 TV device/emulator.
3. Replace the 12-channel probe with an efficient, rate-limited catalogue health audit and report per-channel evidence.
4. Align the Render web preview deployment branch/commit with an approved `main` release before calling it production.
5. Complete telemetry session termination and Kotlin/web classifier parity tests.
6. Verify upstream lineage, submodule/license obligations, iOS builds, deployment rollback, and provider authorization before expanding integrations.

## Agent Entry Brief

Start from `docs/agent/PROJECT_MAP.md` and `FEATURE_INVENTORY.md`. Confirm the inspected commit or revalidate time-sensitive facts. The smallest safe next change is the Live TV failure-classification/recovery correction with focused Kotlin and web tests, while preserving the existing player/navigation architecture. Do not start CINEMAN SHIELD from guesses: its asset, route, player, CI, and security boundaries are mapped here but several runtime paths remain unverified.
