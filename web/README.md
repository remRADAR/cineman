# iPMan Web (React/TypeScript PWA)

Implements ADR-0001 (`docs/adr/0001-web-platform-strategy.md`).

## Commands

```bash
cd web
npm install
npm run dev        # local development server
npm run typecheck  # tsc -b --noEmit
npm test           # Vitest unit and fixture suites
npm run build      # production bundle in web/dist
npm run e2e        # Live TV and playlist browser smoke tests
npm run e2e:cinema # mocked Cinema discovery/playback browser tests
npx playwright test --config playwright.shield.config.ts
```

The Cinema browser suite uses an isolated Vite port and dummy build-time values. It mocks TMDB and provider responses; it does not use production credentials or external streams.

## Cinema provider resolution

- `CinemaPlayback.tsx` automatically queries the configured provider engine when a title, season, or episode changes.
- Set `VITE_PROVIDER_API_URL` to the iPMAN TV Cloudflare Provider Engine URL. The Worker maps `/v1/native/streams` to the authenticated JVM `/v1/streams` contract and preserves provider metadata.
- Connected Stremio-compatible add-ons remain available through **Manage streaming providers**. Add-ons must be explicitly authorized by the operator and return browser-playable HTTP(S) URLs.
- Provider results are ranked by browser compatibility, provider order, and quality. Playback errors try the next untried source with a bounded fallback budget.
- The player supports resume progress, subtitles, request headers through HLS.js, skip-intro hints, seeking, playback speed, fullscreen, and keyboard controls.
- ClearKey/DRM metadata and sources marked `notWebReady` are reported as browser-unsupported instead of being silently played or bypassed.
- The Worker resolves metadata only; media bytes remain served by the authorized provider. Provider credentials stay server-side.

See `../provider-engine/README.md` for the API and security boundaries.

## What exists

- `src/lib/m3u.ts` — TypeScript port of `M3uPlaylistParser.kt`; the Kotlin test vectors are the conformance suite.
- `src/lib/streamRouter.ts` — browser port of `StreamRouter` (health-ordered sources, bounded retries with backoff, route cache, playback-outcome invalidation).
- `src/lib/zapGuard.ts` — port of `ZapSessionGuard` (generation tokens + AbortController).
- `src/lib/telemetry.ts` — port of `PlaybackTelemetry` (TTFF, zap, rebuffer ratio, cold/warm split, p50/p95).
- `src/lib/catalogue.ts` — snapshot contract from `LiveTvRepository.kt` (6 h cache).
- `src/lib/playbackRecovery.ts` — failure classification and bounded source recovery, with deterministic fixtures under `shield/playback/fixtures/`.
- `src/components/Player.tsx` — native `<video>` HLS where supported, HLS.js otherwise; muted autoplay attempt.
- `src/components/CinemaOs.tsx` and `src/lib/tmdb.ts` — TMDB catalogue, search, details, seasons, and episodes.
- `src/components/CinemaPlayback.tsx` — automatic provider discovery, source selection, fallback, subtitles, and resume progress.
- `src/lib/channelState.ts` — persistent Live TV favourites and bounded recent-channel history.
- `public/manifest.webmanifest`, `public/sw.js` — PWA shell. The service worker caches only successful static assets; API, provider, playlist, subtitle, and media requests remain network-only.

## Browser limitations

- Browser playback cannot use every native provider format, DRM system, or custom request-header mechanism. Unsupported sources are identified in the UI.
- External provider availability is not guaranteed. Deterministic fixtures are separate from report-only external source probes.
- Android TV native playback, D-pad behavior, installation, and emulator instrumentation are validated by the repository's Android workflows, not by this web suite.
