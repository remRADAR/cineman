# iPMAN TV Provider Engine

Cloudflare Worker API for resolving explicitly connected, authorised Stremio-compatible providers.

## Endpoints

- `GET /health` — service health.
- `GET /v1/manifest?url=<https-provider-manifest>` — validates and returns a provider manifest.
- `POST /v1/resolve` — resolves movie or series streams from up to 10 connected providers.
- `GET /v1/native/providers` — proxies the built-in Kotlin/JVM provider registry.
- `GET /v1/native/streams?tmdbId=550&type=movie` — proxies native movie stream lookup.
- `GET /v1/native/streams?tmdbId=1399&type=tv&season=1&episode=1` — proxies native episode stream lookup.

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


## Native JVM service gateway

Configure these Worker secrets/variables only after the JVM service has been built and deployed:

- `NATIVE_PROVIDER_SERVICE_URL` — public HTTPS base URL of the JVM service.
- `NATIVE_PROVIDER_SERVICE_API_KEY` — secret shared with `IPMAN_PROVIDER_API_KEY` on the JVM service.

The browser calls the Worker endpoints above. The Worker adds the service credential server-to-server; the credential must never be sent to the browser. If either binding is absent, native routes return HTTP 503 rather than silently falling back to a different provider source.

The native JVM service implementation and its deployment contract are in `provider-service/`. It is not yet a production endpoint: build, runtime smoke test, and secret configuration are required before these routes become operational.
