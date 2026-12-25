# ADR-0001: iPMan web platform — React/TypeScript PWA over Kotlin/Wasm

- **Status:** Proposed (awaiting review on PR #7)
- **Date:** 2026-12-25
- **Deciders:** iPMan engineering (Teamily AI lead), product owner remRADAR
- **Context documents:** `IPMAN_ENGINEERING_STATE.md` (baseline), `IPMAN_EXECUTION_REPORT.md` (execution report)

## Context

The baseline audit found **no web target** in `remRADAR/cineman`: no `wasmJs`/`js` target in
`composeApp/build.gradle.kts`, no web module, and the only `webMain` source sets belong to the
vendored `composeMediaPlayer` library. The web application is an outstanding product deliverable.

What the repository actually contains today:

- Kotlin 2.5.0, Gradle 9.4.1, AGP 9.2.0, Compose Multiplatform 1.13.0, Material3 1.13.0, JVM target 11.
- Modules: `:composeApp` (commonMain + androidMain + desktopMain + iosMain), `:androidApp`
  (`full`/`playstore` flavours), `:desktopSentry`, `:composeMediaPlayer` (vendored), `:baselineprofile`.
- Targets: Android (minSdk 24, compileSdk 37, targetSdk 36), Desktop JVM, iOS (arm64 + simulator).
- Playback: Media3 1.11.2 + mpv-android-lib (Android), vendored compose-media-player (desktop),
  MPVKit (iOS). **None of these run in a browser.**
- Backend: Supabase 3.4.1, TMDB, Trakt, Simkl, MDBList, Sentry. Addon runtime: quickjs-kt.
- Live TV: `M3uPlaylistParser` → `LiveTvRepository` (profile-scoped `CinemaPrefs`, keys
  `ipman_live_tv_*_v1`, snapshot sync from `remRADAR/iPMan` `channels-snapshot.json`, 6 h refresh)
  → `LiveTvScreen` → `LiveTvChannel.toPlayerLaunch()` → `PlayerRoute` → native player.
- Shared domain logic that a web client could reuse: `LiveTvChannel` / `LiveTvPlaylist` /
  `LiveTvChannelSnapshot` serializable models, `M3uPlaylistParser`, the snapshot JSON contract,
  the Supabase schema and the TMDB/Trakt/Simkl API contracts.

Product requirements that constrain the choice:

1. **Cable-like channel switching** — fast selection, minimal time-to-first-frame, no UI freeze,
   stale-session cancellation. This is the defining iPMan requirement.
2. **Browser media reality** — HLS is native only in Safari/iOS; Chrome/Firefox/Edge need
   HLS.js (MSE). Autoplay is blocked without a user gesture. CORS on manifests and segments is
   controlled by the source provider, not by us. Codec support (HEVC, AC-3) varies by browser.
3. **PWA installability** and responsive mobile/tablet/desktop layouts.
4. **Reuse** of shared domain logic and API contracts where practical, without forcing a
   technology that creates debt.

## Options considered

### Option A — Kotlin/Wasm + Compose for Web (Compose Multiplatform web target)

Reuse `commonMain` UI and domain code; add a `wasmJs` target to `:composeApp`.

Rejected as the primary path because:

- **Playback is the blocker.** Compose for Web renders to a canvas; embedding a `<video>` element
  and driving HLS.js requires JS interop for every player control, and the existing player
  abstractions (Media3, mpv, MPVKit) have no web implementation. We would write a new player
  layer in Kotlin/JS interop anyway.
- **Bundle size and startup.** Compose/Wasm bundles are multi-megabyte and Skia-based; cold start
  on mobile browsers works against the "instant channel" requirement.
- **Ecosystem.** HLS.js, MSE tuning, service workers, PWA manifests, media session API and
  browser autoplay handling are first-class in the JS ecosystem and awkward through Wasm interop.
- **Build risk.** The project already has unresolved Kotlin 2.5 expression-body compile errors and
  a 2 GB CI runner constraint; adding a Wasm toolchain (binaryen, Node, wasm targets) increases
  build surface before the existing targets are green.
- **Maturity.** Compose for Web is still evolving; the team would be debugging the framework
  rather than the product.

It remains a reasonable **later** option for sharing non-media UI, and the shared models/parser
stay in `commonMain` so a Wasm client could reuse them.

### Option B — React/TypeScript PWA (chosen)

A standalone `web/` application (Vite + React + TypeScript) that consumes the same contracts:

- **Playback:** native `<video>` where the browser supports HLS (Safari/iOS), HLS.js elsewhere,
  with explicit autoplay-gesture handling, CORS-aware error states and codec capability checks.
- **Channel switching:** a `ZapSessionGuard`-equivalent (generation token + AbortController)
  mirroring the commonMain design, so the same stale-session rules apply on web.
- **Data:** the same `channels-snapshot.json` contract and Supabase project; the M3U parser is
  ported to TypeScript with the same test vectors as `M3uPlaylistParserTest`.
- **PWA:** service worker + manifest for installability; offline shell, not offline video.
- **Deployment:** static hosting (Cloudflare Pages / GitHub Pages), no server-side proxy unless a
  demonstrated CORS requirement justifies one (and then SSRF-hardened).

### Option C — Thin web wrapper / download page

Rejected: the mandate explicitly states a website with download links is not a web application.

### Option D — Server-side transcoding/proxy gateway

Rejected for now: adds infrastructure cost and SSRF/credential risk; only justified if a
provider's CORS or codec behaviour makes direct browser playback impossible. Revisit with
measurements.

## Decision

Adopt **Option B: a React/TypeScript PWA in a new `web/` directory**, built with Vite, sharing
the JSON/API contracts and the M3U test vectors with `commonMain`, and implementing browser
playback with native HLS where available and HLS.js otherwise. Do **not** add a `wasmJs` target
to `:composeApp` at this time.

## Consequences

**Positive**

- Browser playback, autoplay, CORS and PWA concerns are handled with mature, well-documented tools.
- No new Kotlin/Wasm toolchain in CI; the existing Android/desktop/iOS builds are unaffected.
- The web app can ship independently of the Kotlin build, which is currently blocked on a JDK 21 +
  Android SDK host.
- Shared contracts (snapshot JSON, Supabase schema, M3U format) keep the two clients consistent.

**Negative / trade-offs**

- **Two UI codebases.** CinemaOS/Live TV UI is duplicated in Compose and React; visual parity must
  be maintained by design tokens, not shared code.
- **Parser duplication.** `M3uPlaylistParser` is reimplemented in TypeScript; the Kotlin test
  vectors become the shared conformance suite.
- **No shared player abstraction.** The web player is a separate implementation behind the same
  conceptual interface (`StreamValidator` / `StreamRouter` policy mirrored in TS).
- **Auth.** Supabase auth must be wired for the browser (PKCE flow), separate from the native
  session handling.

## Implementation path

1. **Scaffold** `web/` (Vite + React + TS + Vitest), CI job `web-build` on PRs to `main`.
2. **Contracts first:** port `LiveTvChannel`, `LiveTvPlaylist`, `LiveTvChannelSnapshot` types and
   the M3U parser; run the Kotlin parser test vectors as Vitest cases.
3. **Catalogue:** snapshot fetch + cache (IndexedDB/localStorage), categories, search, favorites,
   history — mirroring `LiveTvRepository` semantics.
4. **Playback:** `<video>` + HLS.js adapter behind a `StreamValidator`/`StreamRouter` port;
   `ZapSessionGuard` port with generation tokens and `AbortController`.
5. **CinemaOS:** TMDB catalogue browsing, details, search; Supabase auth (PKCE).
6. **PWA:** manifest, service worker, install prompt; responsive layouts.
7. **Verification:** Playwright smoke tests for browse → select channel → playback start; measure
   time-to-first-frame in Chromium and WebKit; record results in the execution report.

## Status of this decision

Proposed. No `web/` code exists yet; this ADR records the decision and the path. It should be
accepted on PR #7 before implementation begins.
