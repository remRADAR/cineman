# iPMAN TV Provider Engine

Cloudflare Worker API for resolving explicitly connected, authorised Stremio-compatible providers.

## Endpoints

- `GET /health` — service health.
- `GET /v1/manifest?url=<https-provider-manifest>` — validates and returns a provider manifest.
- `POST /v1/resolve` — resolves movie or series streams from up to 10 connected providers.

## Request

```json
{
  "providers": [
    { "name": "My provider", "url": "https://provider.example/manifest.json" }
  ],
  "media": {
    "ids": ["tmdb:123", "123"],
    "mediaType": "movie",
    "season": 1,
    "episode": 1
  }
}
```

The response contains provider labels and browser-playable HTTP(S) stream URLs. The Worker resolves metadata only; media bytes are delivered directly by the provider.

## Security and operating boundaries

- Only provider URLs explicitly added by the iPMAN TV operator are queried.
- Provider and redirect URLs must use public HTTPS; local/private hostnames, IP literals, embedded credentials, and non-standard ports are rejected.
- Requests have bounded payloads, provider counts, response sizes, redirects, and timeouts.
- The Worker does not proxy or re-host video, bypass provider authentication, or bundle third-party scraper implementations.
- CORS defaults to the iPMAN TV preview origin and local Vite development. Set `ALLOWED_ORIGINS` to a comma-separated list of additional approved app origins.
- CORS is not authentication. Before broad public production rollout, add Cloudflare rate limiting and an abuse-monitoring policy.

## Deploy

Upload `worker.js` as an ES module to the Cloudflare Worker named `ipman-provider-engine`. Keep the worker on its `workers.dev` hostname for staging until its API behavior and the iPMAN TV client integration are verified. Do not bind a production custom domain as part of staging.
