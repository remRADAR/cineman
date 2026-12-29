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

## Cinema provider resolution

- `CinemaPlayback.tsx` supports explicitly connected Stremio-compatible stream providers.
- Set `VITE_PROVIDER_API_URL` to the iPMAN TV Cloudflare Provider Engine URL to resolve manifests and stream metadata server-side; leave it unset to use the legacy browser-direct flow.
- The Worker returns stream URLs only. Video bytes remain served by the provider.
- See `../provider-engine/README.md` for API, deployment, and security boundaries.

## What exists

- `src/lib/m3u.ts` — TypeScript port of `M3uPlaylistParser.kt`; the Kotlin test vectors are the conformance suite.
- `src/lib/streamRouter.ts` — browser port of `StreamRouter` (health-ordered sources, bounded retries with backoff, 5 min route cache, playback-outcome invalidation).
- `src/lib/zapGuard.ts` — port of `ZapSessionGuard` (generation tokens + AbortController).
- `src/lib/telemetry.ts` — port of `PlaybackTelemetry` (TTFF, zap, rebuffer ratio, cold/warm split, p50/p95).
- `src/lib/catalogue.ts` — snapshot contract from `LiveTvRepository.kt` (6 h cache).
- `src/components/Player.tsx` — native `<video>` HLS where supported, HLS.js otherwise; muted autoplay attempt.
- `src/lib/dataSaver.ts` — persisted Live TV data-saver preference and in-place HLS quality capping at 720p where available.
- `public/manifest.webmanifest`, `public/sw.js` — PWA shell (offline shell only, never caches video).

## Not yet implemented

- CinemaOS catalogue (TMDB) and Supabase auth (PKCE) — ADR-0001 steps 5–6.
- Playwright browser smoke tests and TTFF measurement — step 7.
- Playlist import UI (M3U file/URL) — parser exists, UI does not.
