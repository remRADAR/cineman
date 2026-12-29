# CINEMAN / iPMAN TV — Known Issues, Risks, and Decisions

Inspected commit: `baa76e10c6a9f65b0793ce107eb2536b60a700b5`
Inspection date: 2026-12-29.

Severity reflects potential product/release impact; likelihood reflects evidence confidence, not a measured probability. “Release blocker” is scoped to the named release path.

## 1. Risk register

| ID | Severity / likelihood | Issue and evidence | Status / verified workaround | Next investigation | Release blocker |
|---|---|---|---|---|---|
| K-01 | High / confirmed | **Live TV classifier precedence is wrong on `main`.** `PlaybackFailure.kt` checks HTTP statuses and generic timeout before manifest/segment/stall contexts. Current-main focused and full desktop CI both fail `PlaybackRecoveryTest`: expected `SEGMENT_ERROR`, got `HTTP_404`. | Open PR #17 contains a correction; it is not merged behavior. | Land a narrow classifier fix with Kotlin and TypeScript parity tests; rerun focused and full desktop CI. | Yes, for Live TV/native release |
| K-02 | High / code-confirmed | **Recovery does not fully honor failure permanence and session lifecycle on `main`.** `LiveTvPlaybackCoordinator.kt` resets recovery state on selection, does not consistently consult `retryable`/`permanent`, and only ends `pendingSessionId` in `cancel()`. | PR #17 changes are unmerged. No safe runtime workaround beyond avoiding automatic retries of known permanent failures. | Review coordinator state ownership and add tests for stale selection, permanent failures, bounded alternatives, replacement, cancellation, and telemetry completion. | Yes, for recovery claims |
| K-03 | Medium / confirmed | **PR #17 includes PR #16's commit.** PR #17 contains `19ae9a16` (web URL router) plus two Live TV fix commits; PR #16 is still open. | No code workaround; delivery histories are coupled. | Decide PR landing order or rewrite PR #17 with authorization; do not accidentally merge router work. | Yes, for PR #17 merge |
| K-04 | High / confirmed | **Android mobile emulator installation fails before instrumentation on `main`.** Current-main run 52407578541: `PackageManagerInternal.freeStorage(...)` NPE during `adb install`; APK build succeeded. PR #17's latest mobile job later succeeded once. | No workflow retry/diagnostic correction is present in PR #17's file list; one later pass is not proof of reliability. | Add bounded install retry with emulator/package-manager/logcat diagnostics; test on hosted runner and real device. | Yes, for combined Android contract |
| K-05 | High / confirmed | **Render web preview is behind current `main`.** Latest listed live deploy is `260a826e0`; inspected `main` is `baa76e10c`, and `web/` differs by Live TV recovery/routing files. Service auto-deploys another branch. | Preview is healthy but not current-source evidence. | Align an approved release commit and deployment branch; verify bundle and playback after deployment. | Yes, if preview is treated as production |
| K-06 | High / confirmed | **Catalogue health evidence is only a small sample.** `scripts/verify-ipman-streams.mjs` probes 12 verified-live IDs and succeeds if any pass. Current run: 9/12 reachable; three variant 404s. | No full-catalogue audit or per-region playback report exists. | Build rate-limited scheduled validation with cached results and explicit untested/failed categories. | Yes, for availability claims |
| K-07 | Medium / code-confirmed | **Telemetry sessions can remain open.** In-memory telemetry exists, but no production caller of `endCurrentSession()` was found. | Manual cancellation may end pending sessions; automatic end-of-playback completion is missing. | Trace player exit/completion events and add success/failure/cancellation/replacement tests. | No, but required for reliable telemetry |
| K-08 | Medium / confirmed | **Checkout/history is incomplete for provenance and clean builds.** Inspection clone is shallow; MPVKit and `vendor/quickjs-kt` submodules are uninitialized. No tags were listed. | Checked-in AARs/prebuilt assets may cover some builds; clean full build with submodules is unverified. | Fetch full history, initialize submodules in CI/local clean build, and review upstream/license obligations. | Yes, for provenance/release audit |
| K-09 | Medium / confirmed | **Canonical architecture reference is missing.** `docs/routecore/CINEMA-INTEGRATION.md` points to `docs/routecore/ARCHITECTURE.md`, which is absent. | Use current source plus this pack; do not treat the preservation contract as implementation proof. | Restore or replace the canonical architecture document with verified content. | No |
| K-10 | Medium / confirmed | **Several documents are stale.** The web ADR says no web code exists; `web/README.md` denies features that now exist; telemetry design says progress ticker is not done although it exists; migration plan names workflows not present. | Use source and current CI, not historical reports. | Update or mark historical documents explicitly after code decisions stabilize. | No |
| K-11 | High / unknown authorization | **Provider authorization and terms evidence is not in the repository.** Native scrapers and third-party stream catalogue entries exist, but lawful authorization was not established by this reconnaissance. | Do not expand, scrape, relay, or redistribute sources based only on technical reachability. | Owner must confirm provider rights, terms, attribution, and regional entitlement for each integration. | Yes, for affected provider distribution |
| K-12 | High / confirmed design gap | **Worker public-rollout abuse controls are incomplete by its own README.** CORS is not authentication; broad production rollout needs rate limiting and abuse monitoring. | Staging/worker-dev use and authenticated upstream service reduce but do not eliminate risk. | Add rate limits, request validation, monitoring, and approved origin policy before broad production exposure. | Yes, for broad public gateway rollout |
| K-13 | Medium / confirmed | **Android Live TV smoke test is narrow.** `LiveTvHlsPlaybackSmokeTest.kt` uses a hardcoded HLS URL and waits for ExoPlayer readiness; it does not test catalogue resolution/coordinator failover. | Useful smoke signal only. | Add coordinator-driven device tests and representative authorised channels. | Yes, for device playback certification |
| K-14 | Medium / observed | **Android security/memory flags need review.** Manifest declares `usesCleartextTraffic=true` and `largeHeap=true`. | No exploit was tested; this is not a formal vulnerability finding. | Review cleartext need, network security policy, and memory strategy on low-memory TV devices. | Review before security sign-off |
| K-15 | Medium / confirmed | **iOS capability and verification diverge.** iOS player source exists, but native Cinema providers return empty and no current iOS CI evidence was found. | Do not claim feature parity. | Run iOS build/tests and decide provider architecture explicitly. | Yes, for iOS release claims |
| K-16 | Low / observed | **Web bundle size warning.** Local production build succeeds but reports a JS chunk over 500 kB. | No functional failure. | Evaluate code splitting after correctness work. | No |
| K-17 | High / confirmed | **Current `main` CI is not green overall.** Live TV native and Android TV/mobile workflows fail at inspected commit even though web and Android build workflows pass. | PR #17 is unmerged; its mobile job later passed once, while full desktop was still running at final query. | Require green CI on the exact final commit before release. | Yes |

## 2. Decisions and invariants to preserve

1. **One product:** CINEMAN/iPMAN TV combines Cinema and Live TV. Do not introduce a replacement branding identity or split the experience accidentally.
2. **Identifiers are compatibility contracts:** `Nuvio`, `com.nuvio.android`, `com.ipman.tv`, CinemaOS deep-link schemes, and existing resource names must not be mass-renamed.
3. **Branding:** preserve approved iPMAN logos, horizontal side bars, icons, backgrounds, fonts, and Leanback assets. Recent commit `ce71b9dcf`/`260a826e0` removed diagonal arc lines and restored horizontal bars.
4. **Player behavior:** preserve playback position, audio/subtitle selection, source fallback, player lifecycle, history, and profile-scoped persistence.
5. **TV/mobile interaction:** preserve D-pad focus, remote back behavior, touch interaction, responsive scaling, and fullscreen playback.
6. **ARM64 package:** do not weaken the production ARM64 ABI requirement to satisfy an x86 hosted emulator.
7. **Rights boundary:** no DRM/authentication/subscription/geo-restriction/rate-limit circumvention. Regional routing must use explicitly authorized endpoints only.
8. **No VPN/proxy substitute:** the requested global routing objective does not authorize a consumer VPN, open proxy, location spoofing, or geo-evasion.
9. **Secrets:** provider keys, signing material, service credentials, and signed URLs remain server-side or in platform secret storage. Configuration names may be documented; values may not.
10. **External routing:** optional adaptation/routing must degrade safely when infrastructure is unavailable.
11. **Tests:** do not delete, skip, weaken, or broaden assertions to obtain green CI. A compile or deployment is not playback verification.
12. **Deployment:** verify actual commit, branch, health, and rollback before calling any preview production.

## 3. Historical statements not to reuse as current evidence

- `docs/IPMAN_CI_REPAIR_EXECUTION_REPORT.md` and `docs/IPMAN_CI_ROOT_CAUSE_REPORT.md` describe older commits and runs.
- `docs/IPMAN_LIVE_TV_NATIVE_INTEGRATION.md` repeats an older 9/12 probe; current source and CI must be checked for any new claim.
- `docs/adr/0001-web-platform-strategy.md` is a proposed historical ADR and is stale about web existence.
- `web/README.md` is stale about TMDB, Playwright, and playlist UI.
- `docs/IPMAN_PLAYBACK_TELEMETRY_DESIGN.md` is stale about the progress ticker.
- `docs/IPMAN_NATIVE_MIGRATION_PLAN.md` references `sync-channels.yml` and `deploy.yml`, which are not among the six current workflows.
- The common `NativeCinemaSources.kt` comment says native providers are implemented on Android only; actual source-set wiring compiles the JVM implementation into Android **and desktop**, while iOS exposes none.

## 4. Unverified areas / blockers for the next agent

- Full Git history, first commit, tags, upstream fork lineage, and complete license attribution review.
- Clean build with initialized submodules and all native dependencies.
- Actual ARM64 Android TV launch, D-pad/remote behavior, long-session playback, and recovery.
- Android mobile instrumentation after a reliable emulator install.
- Nigerian and other regional network tests using authorized endpoints.
- Full catalogue health and actual audio/video playback by channel and region.
- Live TMDB/Supabase/Trakt/Simkl/MDBList/debrid account flows.
- Authenticated Worker-to-Render provider fan-out and deployed Worker source provenance.
- iOS build/runtime, desktop signed release, production custom domain, store rollout, and rollback.
