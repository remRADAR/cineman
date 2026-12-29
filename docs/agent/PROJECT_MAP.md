# CINEMAN / iPMAN TV — Repository and Subsystem Map

Inspected commit: `baa76e10c6a9f65b0793ce107eb2536b60a700b5`
Inspection date: 2026-12-29. Labels follow `PROJECT_INTELLIGENCE.md`.

## 1. Root map

| Path | Responsibility | Key contents |
|---|---|---|
| `composeApp/` | Shared Compose Multiplatform application and platform source sets | 1,035 `commonMain` Kotlin files; Android, desktop, iOS, JVM-shared, full-common code |
| `androidApp/` | Android application entry, flavors, manifests, signing, TV/mobile contract | `com.ipman.tv`; full/playstore; Leanback and deep links |
| `provider-service/` | Authenticated JVM provider API | JDK `HttpServer`, Docker, provider endpoints |
| `provider-engine/` | Cloudflare Worker gateway | `worker.js`, `wrangler.toml`, smoke test |
| `web/` | Separate React/Vite/TypeScript application | Cinema, Live TV, HLS player, catalogues, recovery, Playwright |
| `native/usenet/` | Native Usenet engine packaging and licenses | Four prebuilt ABI assets, SHA-256 manifest, license texts |
| `vendor/compose-media-player/` | Vendored multiplatform player implementations/bridges | Android/JVM/iOS/web/wasm and native desktop bridges |
| `MPVKit/`, `vendor/quickjs-kt/` | Git submodules | Both uninitialized in the inspection checkout |
| `gradle/` | Version catalog and wrapper | Gradle 9.4.1; exact dependency versions |
| `.github/workflows/` | CI and desktop release | Six workflows listed below |
| `scripts/` | Release, platform, asset, and stream-probe automation | Includes `verify-ipman-streams.mjs` |
| `docs/` | Contracts, ADRs, design, historical CI reports | Several documents are stale; see known-issues register |
| `assets/`, `web/public/`, Compose/Android resources | Branding and application assets | iPMAN logos, icons, backgrounds, fonts, snapshots, HLS fixtures |

**VERIFIED FACT:** counts are file counts, not test execution counts. No `AGENTS.md`, `CLAUDE.md`, `CONTEXT.md`, or `CONTRIBUTING.md` was found in the inspection.

## 2. Gradle module and source-set boundaries

- Always included: `:composeApp`, `:provider-service`.
- Unless `-PipmanProviderServiceOnly=true`: `:androidApp`, `:desktopSentry`, `:baselineprofile`.
- Non-Windows: vendored `:composeMediaPlayer` at `vendor/compose-media-player/mediaplayer`.
- `jvmSharedMain` is compiled into **both Android and desktop**, not Android alone. It contains the 17 native Cinema scraper implementations. iOS returns no native Cinema providers. **VERIFIED FACT:** `composeApp/build.gradle.kts` source-set wiring and both `NativeCinemaSources` actual implementations.
- Android flavors: `full`, `playstore`; default ABI filter `arm64-v8a`; CI debug property adds `x86_64` for hosted tests. Version source: `iosApp/Configuration/Version.xcconfig`.

## 3. Shared application map

Root package: `composeApp/src/commonMain/kotlin/com/nuvio/app/`.

| Area | Important files / packages | Ownership |
|---|---|---|
| Entry/navigation | `App.kt`, `AppGate.kt`, `MainAppContent.kt`, `MainTabsDestination.kt`, `navigation/Routes.kt`, `NuvioNavigator.kt` | Profile gate, tabs, route graph, playback handoff |
| Design system | `core/ui/`, `AppShellComponents.kt`, `CinemaOsSplash.kt` | `NuvioTheme`, tokens, navigation chrome, focus and responsive layout |
| Cinema metadata | `features/tmdb/`, `features/catalog/`, `features/details/`, `features/home/`, `features/search/` | TMDB metadata, discovery, details, home sections |
| Cinema sources | `features/streams/`, `features/addons/`, `features/plugins/`, `features/debrid/`, `features/cloud/` | Addon/plugin/debrid/cloud/native source search and stream models |
| Native Cinema providers | `features/streams/NativeCinemaSources.kt`, `jvmSharedMain/.../NativeCinemaSources.jvm.kt`, `features/streams/cinema/` | 17 JVM scrapers; iOS empty actual |
| Player | `features/player/`, platform `PlayerEngine.*` | `PlayerLaunchStore`, source fallback, track state, ExoPlayer/libmpv/desktop/iOS engines |
| Live TV | `features/livetv/` | Catalogue, parser, screen, launch mapping |
| Live TV streaming | `features/livetv/streaming/` | Coordinator, router, validator, classifiers, regional routing, telemetry |
| Profiles/persistence | `features/profiles/`, `core/`, platform storage implementations | Profile-scoped state and Supabase sync |
| Tracking/progress | `features/trakt/`, `features/simkl/`, `features/mdblist/`, `features/watchprogress/`, `features/watched/` | Remote/local watch state, history, ratings, libraries |
| Other implemented areas | `features/downloads/`, `features/usenet/`, `features/music/`, `features/party/`, `features/sports/`, `features/anime/`, `features/notifications/` | Present in source; not deeply runtime-verified in this reconnaissance |

## 4. Live TV file map

`composeApp/src/commonMain/kotlin/com/nuvio/app/features/livetv/`:

- `LiveTvChannel.kt`: channel identity and metadata.
- `LiveTvRepository.kt`: profile-scoped channels, playlists, favorites, history, snapshot state.
- `M3uPlaylistParser.kt`: M3U ingestion and header extraction.
- `DefaultLiveTvChannels.kt`: fallback/default catalogue data.
- `LiveTvScreen.kt`, `LiveTvLayout.kt`: search, filters, import, channel UI.
- `LiveTvPlayerLaunch.kt`: maps channel to shared `PlayerLaunch` with `contentType = "live"`.
- `streaming/LiveTvPlaybackCoordinator.kt`: selection, recovery bound, session telemetry.
- `streaming/StreamRouter.kt`: candidate ranking, health, caching, backoff.
- `streaming/HttpStreamValidator.kt`: bounded HTTP/HTTPS probe.
- `streaming/ProviderAdapters.kt`: snapshot and playlist-alternate sources.
- `streaming/RegionalRouting.kt`: explicitly configured authorized endpoints only.
- `streaming/PlaybackFailure.kt`: failure kinds and retry/permanent flags; current classifier order is defective.
- `streaming/ZapSessionGuard.kt`: generation-based stale selection cancellation.
- `streaming/PlaybackTelemetry.kt`, `PlaybackProgressTracker.kt`, `LiveTvPlaybackEvents.kt`: in-memory session/progress contracts.

Web equivalents are under `web/src/lib/`: `catalogue.ts`, `m3u.ts`, `playlists.ts`, `providerAdapters.ts`, `regionalRouting.ts`, `streamRouter.ts`, `playbackRecovery.ts`, `zapGuard.ts`, `telemetry.ts`.

## 5. Player and platform map

| Platform | Entry and engine files | Contract |
|---|---|---|
| Android | `androidApp/src/main/AndroidManifest.xml`; `composeApp/src/androidMain/.../MainActivity.kt`; `features/player/PlayerEngine.android.kt` | ExoPlayer and libmpv surfaces, track selection, clear-key/HLS routing, TV/mobile shared UI |
| Android TV | `androidApp/src/main/AndroidManifest.xml` | Leanback launcher, optional Leanback/touch features, deep links, media foreground service |
| Desktop | `features/player/PlayerEngine.desktop.kt`, `player/desktop/` | libmpv/native bridge and fallback player; Linux/macOS/Windows packaging tasks |
| iOS | `features/player/PlayerEngine.ios.kt`, `NativeCinemaSources.kt` | iOS player; no native Cinema scrapers; no current CI evidence |
| Web | `web/src/components/Player.tsx`, `lib/playback.ts` | HLS.js when MSE is supported, native video fallback, 15-second startup timer |

`PlayerLaunchStore` is the handoff between source selection and the full-screen player. Preserve its launch ID lifecycle and the previous playback state until a new source is ready.

## 6. Backend and edge map

### `provider-service/`

- `ProviderServiceMain.kt`: routes, validation, authentication, thread pool, timeouts, security headers.
- Endpoints: `GET /health`, `GET /v1/providers`, `GET /v1/streams?tmdbId=...&type=movie|tv` with optional season/episode.
- `Dockerfile`: Temurin 17, port 8787, bounded Gradle/Kotlin heaps.
- `README.md`: run/deployment contract and production caveat.

### `provider-engine/`

- `worker.js`: CORS, request validation, provider forwarding, native provider proxy endpoints.
- `wrangler.toml`: Worker name `ipman-provider-engine`, compatibility date `2025-01-01`, Render upstream configuration.
- `smoke-test.mjs`: service/Worker smoke checks.
- `README.md`: staging boundary; CORS is not authentication and public rollout needs abuse controls.

## 7. Web map

- `src/App.tsx`: tab state, catalogue loading, channel selection and recovery orchestration.
- `src/components/CinemaOs.tsx`: TMDB catalogue and no-key state.
- `src/components/CinemaPlayback.tsx`: addon/Worker provider playback.
- `src/components/Player.tsx`: HLS.js/native video element.
- `src/components/PlaylistImport.tsx`: file/URL M3U import.
- `src/components/PlaybackBar.tsx`: playback status/control surface.
- `src/lib/`: catalogue, parser, router, recovery, telemetry, TMDB and tests.
- `public/`: iPMAN branding, fonts, icons, manifest/service worker, identical 5,943-channel snapshot, local HLS fixtures.
- `e2e/smoke.spec.ts`: branding/responsive grid, local HLS playback/TTFF, playlist persistence/invalid input, Cinema no-key rendering.

## 8. Android map

- `androidApp/build.gradle.kts`: application IDs, flavors, ABI filters, version and signing configuration.
- `androidApp/src/main/AndroidManifest.xml`: permissions, Leanback, deep links, services/receivers.
- `androidApp/src/full/AndroidManifest.xml`: adds `REQUEST_INSTALL_PACKAGES`.
- `androidApp/src/playstore/AndroidManifest.xml`: removes selected foreground-service/media-playback components.
- `composeApp/src/androidMain/kotlin/com/nuvio/app/MainActivity.kt`: platform initialization and Compose entry.
- `NuvioApplication.kt`: image decoding, networking/DNS/interceptors, account service.
- `LiveTvHlsPlaybackSmokeTest.kt`: hardcoded HLS URL, up to 60-second ready wait, ExoPlayer release. It is not full coordinator/channel-catalogue coverage.

## 9. Assets and branding

Canonical web references are in `web/index.html` and `web/public/manifest.webmanifest`: `ipman-cinema-favicon.svg`, `ipman-logo-clean.svg`, `ipman-logo.png`, `ipman-tv-background.svg`, JetBrains Sans fonts, icons, and manifest. Shared/Android resource candidates include `ipman_icon.xml`, `ipman_wordmark.xml`, `leanback_banner.xml`, app-icon/wordmark color variants, and splash logos. **OBSERVED:** existence and references; do not rename/remove them without a branding decision. Some old CinemaOS/Nuvio identifiers remain in code/comments and are migration clues, not permission to rebrand.

## 10. Tests, native dependencies, and generated state

- Test source counts by filename: `commonTest` 296, `desktopTest` 45, `androidHostTest` 126, `androidFullHostTest` 6, `web/src` 8, `androidApp/src` 9. These are not executed-test totals.
- Submodules `MPVKit` and `vendor/quickjs-kt` are uninitialized. Android also uses checked-in AARs under `composeApp/libs/`; desktop uses native bridge/runtime tasks.
- Usenet prebuilt assets and licenses are checked in; engine source is downloaded from a pinned upstream commit/release rather than embedded.
- Ignored/local state includes `.gradle/`, `build/`, `composeApp/build/`, `local.properties`, `web/node_modules/`, `web/dist/`, and `web/tsconfig.tsbuildinfo`. Never commit generated runtime config or `local.properties`.

## 11. Documentation and automation map

- Preservation contract: `docs/routecore/CINEMA-INTEGRATION.md`. Its referenced `docs/routecore/ARCHITECTURE.md` is absent.
- Historical/stale: `docs/adr/0001-web-platform-strategy.md`, `web/README.md`, `docs/IPMAN_PLAYBACK_TELEMETRY_DESIGN.md`, `docs/IPMAN_NATIVE_MIGRATION_PLAN.md`, and CI repair reports.
- Current automation: six workflows under `.github/workflows/`; release/helper scripts under `scripts/`; stream sample probe `scripts/verify-ipman-streams.mjs`.
- Knowledge pack: this `docs/agent/` set is the continuity entry point.
