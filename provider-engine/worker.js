const DEFAULT_ORIGINS = [
  "https://ipman-tv-preview.onrender.com",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];
const MAX_PROVIDERS = 10;
const MAX_JSON_BYTES = 1_000_000;
const REQUEST_TIMEOUT_MS = 8_000;

function allowedOrigins(env) {
  const configured = (env.ALLOWED_ORIGINS || "").split(",").map((v) => v.trim()).filter(Boolean);
  return new Set([...DEFAULT_ORIGINS, ...configured]);
}

function cors(request, env) {
  const origin = request.headers.get("Origin") || "";
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  });
  if (origin && allowedOrigins(env).has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}

function json(data, status, headers) {
  const h = new Headers(headers);
  h.set("Content-Type", "application/json; charset=utf-8");
  h.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: h });
}

function validatePublicHttpsUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error("Provider URL is invalid."); }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    throw new Error("Provider endpoints must use public HTTPS without embedded credentials.");
  }
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host.endsWith(".internal") || host.endsWith(".test") || host.includes(":") ||
      /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) {
    throw new Error("Private and local provider hosts are not allowed.");
  }
  return url;
}

async function fetchJsonPublic(rawUrl) {
  let url = validatePublicHttpsUrl(rawUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    let response;
    for (let hop = 0; hop <= 3; hop++) {
      response = await fetch(url.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (response.status < 300 || response.status >= 400) break;
      const location = response.headers.get("Location");
      if (!location || hop === 3) throw new Error("Provider redirect limit exceeded.");
      url = validatePublicHttpsUrl(new URL(location, url).toString());
    }
    if (!response || !response.ok) throw new Error(`Provider returned HTTP ${response?.status ?? "unknown"}.`);
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("json")) throw new Error("Provider did not return JSON.");
    const declaredSize = Number(response.headers.get("content-length") || 0);
    if (declaredSize > MAX_JSON_BYTES) throw new Error("Provider response is too large.");
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Provider returned an empty response.");
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_JSON_BYTES) throw new Error("Provider response is too large.");
        chunks.push(value);
      }
    } finally {
      try { await reader.cancel(); } catch { /* response already closed */ }
      reader.releaseLock();
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const body = new TextDecoder().decode(bytes);
    try { return JSON.parse(body); } catch { throw new Error("Provider returned invalid JSON."); }
  } finally {
    clearTimeout(timer);
  }
}

function validateManifest(manifest) {
  if (!manifest || typeof manifest.name !== "string" || !Array.isArray(manifest.resources)) {
    throw new Error("URL did not return a valid Stremio-compatible manifest.");
  }
  return {
    id: typeof manifest.id === "string" ? manifest.id : "",
    name: manifest.name,
    resources: manifest.resources,
    types: Array.isArray(manifest.types) ? manifest.types : [],
    idPrefixes: Array.isArray(manifest.idPrefixes) ? manifest.idPrefixes : [],
  };
}

function findSupportedId(manifest, mediaType, ids) {
  for (const resource of manifest.resources) {
    const name = typeof resource === "string" ? resource : resource?.name;
    const types = typeof resource === "string" ? manifest.types : (resource?.types || manifest.types);
    const prefixes = typeof resource === "string" ? manifest.idPrefixes : (resource?.idPrefixes || manifest.idPrefixes);
    if (name !== "stream" || !Array.isArray(types) || !types.includes(mediaType)) continue;
    const id = ids.find((candidate) => !Array.isArray(prefixes) || prefixes.length === 0 ||
      prefixes.some((prefix) => candidate.startsWith(prefix)));
    if (id) return id;
  }
  return null;
}

function streamEndpoint(manifestUrl, mediaType, id) {
  const manifest = new URL(manifestUrl);
  const suffix = "/manifest.json";
  const path = manifest.pathname.endsWith(suffix) ? manifest.pathname.slice(0, -suffix.length) : manifest.pathname;
  const basePath = path.endsWith("/") ? path.slice(0, -1) : path;
  return new URL(`${basePath}/stream/${mediaType}/${encodeURIComponent(id)}.json${manifest.search}`, manifest.origin).toString();
}

function safeStreamUrl(raw) {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return null;
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
        host.endsWith(".internal") || host.endsWith(".test") || host.includes(":") ||
        /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return null;
    return url.toString();
  } catch { return null; }
}

async function resolveProvider(provider, media) {
  const label = typeof provider.name === "string" && provider.name.trim() ? provider.name.trim().slice(0, 80) : "Provider";
  try {
    const providerUrl = validatePublicHttpsUrl(provider.url).toString();
    const manifest = validateManifest(await fetchJsonPublic(providerUrl));
    const id = findSupportedId(manifest, media.mediaType, media.ids);
    if (!id) return { streams: [], error: null };
    const resourceId = media.mediaType === "movie" ? id : `${id}:${media.season}:${media.episode}`;
    const payload = await fetchJsonPublic(streamEndpoint(providerUrl, media.mediaType, resourceId));
    const streams = Array.isArray(payload?.streams) ? payload.streams : [];
    return {
      streams: streams.slice(0, 40).flatMap((stream) => {
        const url = safeStreamUrl(stream?.url);
        if (!url) return [];
        return [{
          provider: label,
          name: typeof stream.name === "string" ? stream.name : undefined,
          title: typeof stream.title === "string" ? stream.title : undefined,
          description: typeof stream.description === "string" ? stream.description : undefined,
          url,
        }];
      }),
      error: null,
    };
  } catch (error) {
    return { streams: [], error: `${label}: ${error instanceof Error ? error.message : "provider request failed"}` };
  }
}

export default {
  async fetch(request, env) {
    const headers = cors(request, env);
    const origin = request.headers.get("Origin");
    if (origin && !allowedOrigins(env).has(origin)) return json({ error: "Origin not allowed." }, 403, headers);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ service: "iPMAN TV Provider Engine", status: "ok", version: 1 }, 200, headers);
    }
    // Native Kotlin sources run in the JVM service; the Worker is only the authenticated gateway.
    if (request.method === "GET" && (url.pathname === "/v1/native/providers" || url.pathname === "/v1/native/streams")) {
      const serviceBase = env.NATIVE_PROVIDER_SERVICE_URL;
      const serviceKey = env.NATIVE_PROVIDER_SERVICE_API_KEY;
      if (!serviceBase || !serviceKey) {
        return json({ error: "Native provider service is not configured." }, 503, headers);
      }
      let upstream;
      try {
        const base = new URL(serviceBase);
        if (base.protocol !== "https:" || base.username || base.password) throw new Error("Invalid service URL");
        const target = new URL(
          url.pathname === "/v1/native/providers" ? "/v1/providers" : "/v1/streams",
          base.origin
        );
        if (url.pathname === "/v1/native/streams") {
          for (const key of ["tmdbId", "type", "season", "episode"]) {
            const value = url.searchParams.get(key);
            if (value !== null) target.searchParams.set(key, value);
          }
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 45_000);
        try {
          upstream = await fetch(target.toString(), {
            method: "GET",
            headers: {
              "Accept": "application/json",
              "Authorization": `Bearer ${serviceKey}`,
            },
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timer);
        }
      } catch {
        return json({ error: "Native provider service is unavailable." }, 502, headers);
      }
      const text = await upstream.text();
      if (text.length > MAX_JSON_BYTES) return json({ error: "Native provider response is too large." }, 502, headers);
      let payload;
      try { payload = JSON.parse(text); } catch { return json({ error: "Native provider returned invalid JSON." }, 502, headers); }
      return json(payload, upstream.status, headers);
    }
    if (request.method === "GET" && url.pathname === "/v1/manifest") {
      const target = url.searchParams.get("url");
      if (!target) return json({ error: "Missing provider URL." }, 400, headers);
      try {
        const manifest = validateManifest(await fetchJsonPublic(target));
        return json({ manifest }, 200, headers);
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : "Manifest lookup failed." }, 400, headers);
      }
    }
    if (request.method === "POST" && url.pathname === "/v1/resolve") {
      const declaredSize = Number(request.headers.get("content-length") || 0);
      if (declaredSize > 32_000) return json({ error: "Request is too large." }, 413, headers);
      let body;
      try {
        const raw = await request.text();
        if (raw.length > 32_000) return json({ error: "Request is too large." }, 413, headers);
        body = JSON.parse(raw);
      } catch { return json({ error: "Request body must be valid JSON." }, 400, headers); }
      const providers = Array.isArray(body?.providers) ? body.providers.slice(0, MAX_PROVIDERS) : [];
      const media = body?.media;
      if (!providers.length || !media || !Array.isArray(media.ids) ||
          !["movie", "series"].includes(media.mediaType) ||
          !media.ids.every((id) => typeof id === "string" && id.length < 160)) {
        return json({ error: "Provide connected providers and valid movie or series metadata." }, 400, headers);
      }
      const normalizedMedia = {
        ids: media.ids,
        mediaType: media.mediaType,
        season: Math.max(1, Math.min(999, Number(media.season) || 1)),
        episode: Math.max(1, Math.min(9999, Number(media.episode) || 1)),
      };
      const results = await Promise.all(providers.map((provider) => resolveProvider(provider || {}, normalizedMedia)));
      const streams = results.flatMap((result) => result.streams);
      return json({ streams, errors: results.map((result) => result.error).filter(Boolean) }, 200, headers);
    }
    return json({ error: "Not found." }, 404, headers);
  },
};
