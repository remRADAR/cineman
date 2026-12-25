# iPMan Web (React/TypeScript PWA)

Implements ADR-0001 (`docs/adr/0001-web-platform-strategy.md`).

## Commands

```bash
cd web
npm install
npm run dev        # local dev server
npm run typecheck  # tsc -b --noEmit
npm test           # vitest (M3U conformance vectors + router/zap/telemetry)
npm run build      # production bundle in web/dist
```

## What exists

- `src/lib/m3u.ts` — TypeScript port of `M3uPlaylistParser.kt`; the Kotlin test vectors are the conformance suite.
- `src/lib/streamRouter.ts` — browser port of `StreamRouter` (health-ordered sources, bounded retries with backoff, 5 min route cache, playback-outcome invalidation).
- `src/lib/zapGuard.ts` — port of `ZapSessionGuard` (generation tokens + AbortController).
- `src/lib/telemetry.ts` — port of `PlaybackTelemetry` (TTFF, zap, rebuffer ratio, cold/warm split, p50/p95).
- `src/lib/catalogue.ts` — snapshot contract from `LiveTvRepository.kt` (6 h cache).
- `src/components/Player.tsx` — native `<video>` HLS where supported, HLS.js otherwise; muted autoplay attempt.
- `public/manifest.webmanifest`, `public/sw.js` — PWA shell (offline shell only, never caches video).

## Not yet implemented

- CinemaOS catalogue (TMDB) and Supabase auth (PKCE) — ADR-0001 steps 5–6.
- Playwright browser smoke tests and TTFF measurement — step 7.
- Playlist import UI (M3U file/URL) — parser exists, UI does not.
