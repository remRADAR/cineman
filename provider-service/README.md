# iPMAN TV Native Provider Service

This service exposes the repository's existing JVM-native cinema source adapters to the separate React web client. It does not implement replacement scrapers and does not depend on a user-supplied Stremio add-on.

## Runtime

- Java 17+
- Environment variable `IPMAN_PROVIDER_API_KEY`: required, at least 32 characters.
- Environment variable `PORT`: optional; defaults to `8787`.
- Bind address: `0.0.0.0`.

Run with:

```sh
./gradlew :provider-service:run
```

## Endpoints

- `GET /health` — unauthenticated health check.
- `GET /v1/providers` — authenticated provider registry.
- `GET /v1/streams?tmdbId=550&type=movie` — movie stream lookup.
- `GET /v1/streams?tmdbId=1399&type=tv&season=1&episode=1` — episode stream lookup.

Authenticated endpoints accept `Authorization: Bearer <key>` or `X-API-Key: <key>`.

The streams endpoint fans out to the provider registry and returns grouped results in the same stream-field vocabulary used by the app's plugin results. Per-provider execution is bounded by each provider's declared budget plus a small timeout allowance.

## Cloudflare gateway integration

The Cloudflare Worker should call this service server-to-server. Store the service URL and API key as Worker secrets/bindings; never expose the key to the browser or include it in a Vite `VITE_*` variable. The browser should continue calling only the Worker.

## Important

This module reuses the native provider implementation through the Compose application's desktop JVM variant. It is a separate process from the desktop UI. Build and deployment must be verified before production traffic is routed to it.
