# CINEMAN / iPMAN TV — Feature Inventory

Inspected commit: `baa76e10c6a9f65b0793ce107eb2536b60a700b5`
Inspection date: 2026-12-29.

Statuses: **IMPLEMENTED + VERIFIED**, **IMPLEMENTED, NOT VERIFIED**, **PARTIAL**, **PROTOTYPE / EXPERIMENTAL**, **DOCUMENTED / PLANNED**, **DISABLED / FEATURE-FLAGGED**, **BROKEN / REGRESSED**, **UNKNOWN**. A source file or passing compile alone is not runtime verification.

## 1. Cinema and shared application

| Capability | Status | Evidence and limitations |
|---|---|---|
| Unified app shell, profiles, Home/Search/Library tabs | IMPLEMENTED, NOT VERIFIED | `AppGate.kt`, `MainAppContent.kt`, `MainTabsDestination.kt`; current Android unit CI passes, but full device UI journey was not run. |
| Navigation 3 route graph | IMPLEMENTED, NOT VERIFIED | `navigation/Routes.kt`; tabs, details, streams, player, Live TV and settings routes exist. Web URL routing is separate and not on `main`. |
| TMDB metadata/catalogue native | IMPLEMENTED, NOT VERIFIED | `features/tmdb/`, catalogue/detail/search packages. Live TMDB responses and account-independent failures were not comprehensively tested. |
| TMDB web catalogue and no-key state | IMPLEMENTED + VERIFIED (smoke scope) | `CinemaOs.tsx`; current-main Playwright CI passed the no-key rendering path. Full catalogue playback was not tested. |
| Native Cinema source search | IMPLEMENTED, NOT VERIFIED | `StreamSearchSessions.kt`, `PlayerStreamsRepository.kt`, addon/plugin/debrid/cloud targets. Provider rights and live result quality were not audited. |
| 17 native JVM Cinema providers | IMPLEMENTED, NOT VERIFIED | `jvmSharedMain/.../NativeCinemaSources.jvm.kt`; shared by Android and desktop. iOS actual returns an empty list. No comprehensive live provider test was run. |
| Addon/Stremio-compatible web playback | IMPLEMENTED, NOT VERIFIED | `CinemaPlayback.tsx`, `ipman.cinema.addons.v1`; requires explicit provider connection or Worker configuration. |
| Debrid/cloud libraries and credentials | IMPLEMENTED, NOT VERIFIED | `features/debrid/`, `features/cloud/`; platform credential storage exists. Live account flows were not tested. |
| Trakt/Simkl/MDBList tracking and watch progress | IMPLEMENTED, NOT VERIFIED | `features/trakt/`, `simkl/`, `mdblist/`, `watchprogress/`; profile-scoped local and remote implementations exist. Live sync was not tested. |
| Downloads, Usenet, music, party, sports, anime, notifications | UNKNOWN (not deeply traced) | Source packages exist under `features/`; this reconnaissance did not establish complete user journeys or runtime health. |

## 2. Playback and persistence

| Capability | Status | Evidence and limitations |
|---|---|---|
| Shared player handoff | IMPLEMENTED, NOT VERIFIED | `PlayerLaunchStore`, `PlayerRoute`, `PlayerDestination.kt`; Live TV and Cinema converge here. |
| Android ExoPlayer and libmpv | IMPLEMENTED, NOT VERIFIED | `PlayerEngine.android.kt`, engine resolver and track helpers. Current APK build passes; ARM64 runtime playback is not certified. |
| Android automatic engine selection | IMPLEMENTED, NOT VERIFIED | `AutoPlaybackEngineResolver.kt`: RTMP to libmpv, HDR/Dolby Vision to ExoPlayer, anime rules, ClearKey HLS constraints. Unit coverage exists but device matrix is unverified. |
| Desktop player and native bridges | IMPLEMENTED, NOT VERIFIED | `PlayerEngine.desktop.kt`, `player/desktop/`, vendored compose-media-player. Full desktop CI compiles but currently has one Live TV classifier failure. |
| iOS player | IMPLEMENTED, NOT VERIFIED | `PlayerEngine.ios.kt`; no current iOS CI/run evidence and no native Cinema providers. |
| Playback position, audio/subtitle state, history | IMPLEMENTED, NOT VERIFIED | Player runtime state and watch-progress repositories implement these contracts. Device lifecycle/persistence tests were not comprehensively run. |
| Profile-scoped persistence and Supabase sync | IMPLEMENTED, NOT VERIFIED | `ProfileRepository.kt`, `CinemaPrefs`, `WatchProgressRepository.kt`; live sync/lock/pin flows unverified. |
| Live TV playback telemetry | PARTIAL | In-memory capacity-200 telemetry and progress events exist. No production caller of `endCurrentSession()` was found, so automatic session completion remains incomplete. |
| CINEMAN SHIELD | DOCUMENTED / PLANNED | Not started. This pack is reconnaissance only. |

## 3. Live TV

| Capability | Status | Evidence and limitations |
|---|---|---|
| Bundled channel catalogue | IMPLEMENTED + VERIFIED (data integrity only) | Native and web snapshots are byte-identical JSON: 5,943 channels, 160 verified-live IDs, 40 offline IDs. This does not prove sources work. |
| Remote snapshot refresh | IMPLEMENTED, NOT VERIFIED | Six-hour TTL and GitHub raw snapshot fallback in native/web catalogue code. Live refresh failure behavior was not tested. |
| M3U parsing and file/URL import | IMPLEMENTED + VERIFIED (unit/smoke scope) | Native parser and web `PlaylistImport.tsx`; web Vitest and current-main Playwright playlist tests pass. |
| Channel search/filter/favorites/recent | IMPLEMENTED, NOT VERIFIED | Native `LiveTvScreen.kt` and web `App.tsx`; profile-scoped native persistence exists. Full UI journey not run. |
| HLS web playback | IMPLEMENTED + VERIFIED (local fixture scope) | HLS.js preferred with MSE, native fallback; current-main Playwright local HLS/TTFF test passes. External channel playback is not certified. |
| Native Live TV player launch | IMPLEMENTED, NOT VERIFIED | `LiveTvPlayerLaunch.kt` -> shared player. Android smoke test uses a hardcoded HLS URL, not the complete coordinator path. |
| Source adapters and health ranking | IMPLEMENTED, NOT VERIFIED | Snapshot and playlist-alternate adapters, `StreamRouter`, source health and route cache. End-to-end failover was not device-tested. |
| Bounded stream validation | IMPLEMENTED, NOT VERIFIED | 4-second ranged probe with 2,048-byte limit; manifest/content classification. It is not proof of decoder playback. |
| Regional source selection | PARTIAL | Explicit authorized endpoint configuration only in Kotlin and TypeScript. No global VPN/proxy/routing fleet exists or should be inferred. |
| Playback failure classification | BROKEN / REGRESSED on `main` | Generic HTTP/timeout matchers precede specific manifest/segment/stall contexts. Current-main CI fails expected `SEGMENT_ERROR` vs `HTTP_404`. PR #17 contains a fix but is unmerged. |
| Recovery coordinator lifecycle | PARTIAL / NEEDS REVIEW | Generation guard and three-attempt bound exist, but current `main` does not consistently honor `retryable`/`permanent` or finish all telemetry sessions. PR #17 changes are unmerged. |
| Full catalogue health monitoring | DOCUMENTED / PLANNED | Snapshot flags and a 12-channel probe exist; no efficient full-catalogue health database/audit report was found. Current probe passed 9/12 while CI stayed green. |
| Android TV Leanback package contract | IMPLEMENTED + VERIFIED (package only) | Current-main CI verifies Leanback launcher declaration and ARM64 native libraries. TV runtime launch/playback remains unverified. |
| Android mobile instrumentation | BROKEN / REGRESSED in current CI | APK builds, but emulator install fails with package-manager NPE before instrumentation. |
| Nigerian network / multi-region playback tests | UNKNOWN | No current evidence. Do not claim global or regional availability. |

## 4. Provider infrastructure and deployment

| Capability | Status | Evidence and limitations |
|---|---|---|
| JVM provider service | IMPLEMENTED + VERIFIED (health/auth scope) | Live Render `/health` returns 200; direct provider registry without auth returns 401. Full provider fan-out was not run. |
| Cloudflare Worker gateway | IMPLEMENTED + VERIFIED (health/registry scope) | Production/staging health return 200; production native provider list returns 17. Deployed source provenance and abuse controls were not fully verified. |
| Web production build target | IMPLEMENTED + VERIFIED (CI scope) | CI asserts the expected Worker URL in the bundle. The Render preview itself is deployed from an older commit. |
| Render web preview | PARTIAL / STALE relative to `main` | HTTP 200 and expected Worker URL, but latest deploy `260a826e0` lacks current `main` Live TV recovery/routing changes. |
| Global streaming network / user VPN elimination | DOCUMENTED / PLANNED | No such infrastructure was found. Only explicit regional endpoint selection exists. Do not substitute a VPN, open proxy, geo-evasion, or credential circumvention. |
| Desktop release workflow | IMPLEMENTED, NOT VERIFIED | Manual macOS/Windows packaging workflow exists; no current run or signed release evidence. |
| Production custom domain / rollback | UNKNOWN | Not established from repository or service metadata. |

## 5. Open work not present on `main`

| PR | Content | Delivery caveat |
|---|---|---|
| [#17](https://github.com/remRADAR/cineman/pull/17) | Live TV classifier/coordinator/router fixes and tests | Open. Contains PR #16 commit `19ae9a16`, so it also carries web URL-router changes. Several checks were still running at inspection. |
| [#16](https://github.com/remRADAR/cineman/pull/16) | Web URL router with tab/channel/title deep links | Open and not on `main`. |
| [#15](https://github.com/remRADAR/cineman/pull/15) | Removes superseded Live TV sidebar/channels CSS overrides | Open and not on `main`. |

Do not treat any open PR as merged behavior. Before changing PR #17, decide whether PR #16 should land first or be removed from PR #17's history; preserve unrelated work.
