#!/usr/bin/env node

/**
 * End-to-end smoke check for the deployed native Cinema provider chain.
 * It never prints signed stream URLs, cookies, or request headers.
 */

const BASE_URL = (process.env.IPMAN_PROVIDER_ENGINE_URL ||
  "https://ipman-provider-engine.radarcharts-cache.workers.dev").replace(/\/+$/, "");
const REQUEST_TIMEOUT_MS = 55_000;
const MEDIA_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 4;
const MAX_STREAMS_PER_PROVIDER = 2;
const MAX_CONCURRENT_PROBES = 6;

const QUERIES = [
  { label: "movie", params: { tmdbId: "550", type: "movie" } },
  { label: "series", params: { tmdbId: "1399", type: "tv", season: "1", episode: "1" } },
];

function publicUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("invalid_url");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("unsupported_url");
  }
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".test") ||
    host.includes(":") ||
    /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
  ) {
    throw new Error("non_public_host");
  }
  return url;
}

function streamHeaders(raw) {
  const headers = new Headers();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return headers;
  for (const [name, value] of Object.entries(raw)) {
    if (
      typeof value === "string" &&
      !["host", "content-length", "connection", "transfer-encoding"].includes(name.toLowerCase())
    ) {
      headers.set(name, value);
    }
  }
  return headers;
}

async function fetchPublic(rawUrl, headers, originalUrl = rawUrl, timeoutMs = MEDIA_TIMEOUT_MS) {
  let current = publicUrl(rawUrl);
  const originalOrigin = publicUrl(originalUrl).origin;
  const requestHeaders = new Headers(headers);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (current.origin !== originalOrigin) {
      requestHeaders.delete("authorization");
      requestHeaders.delete("cookie");
      requestHeaders.delete("proxy-authorization");
    }
    const response = await fetch(current.toString(), {
      method: "GET",
      headers: requestHeaders,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) {
      return { response, finalUrl: current.toString() };
    }
    const location = response.headers.get("location");
    await response.body?.cancel().catch(() => {});
    if (!location) throw new Error("redirect_without_location");
    current = publicUrl(new URL(location, current).toString());
  }
  throw new Error("redirect_limit");
}

async function readLimited(response, maxBytes, asText = false) {
  const reader = response.body?.getReader();
  if (!reader) return asText ? "" : new Uint8Array();
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, Math.min(value.byteLength, maxBytes - total));
      chunks.push(chunk);
      total += chunk.byteLength;
      if (total >= maxBytes) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return asText ? new TextDecoder().decode(bytes) : bytes;
}

function okMediaResponse(response) {
  if (!response.ok && response.status !== 206) return false;
  const type = (response.headers.get("content-type") || "").toLowerCase();
  return !type.includes("text/html") && !type.includes("application/json");
}

async function probeHls(url, headers) {
  const manifestResult = await fetchPublic(url, headers, url);
  if (!okMediaResponse(manifestResult.response)) return false;
  const manifest = await readLimited(manifestResult.response, 256 * 1024, true);
  if (!manifest.trimStart().startsWith("#EXTM3U")) return false;

  let playlistUrl = manifestResult.finalUrl;
  let lines = manifest.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const variantIndex = lines.findIndex((line) => line.startsWith("#EXT-X-STREAM-INF"));
  if (variantIndex >= 0) {
    const variantPath = lines.slice(variantIndex + 1).find((line) => !line.startsWith("#"));
    if (!variantPath) return false;
    const variantUrl = new URL(variantPath, playlistUrl).toString();
    const variantResult = await fetchPublic(variantUrl, headers, url);
    if (!okMediaResponse(variantResult.response)) return false;
    const variantText = await readLimited(variantResult.response, 256 * 1024, true);
    if (!variantText.trimStart().startsWith("#EXTM3U")) return false;
    playlistUrl = variantResult.finalUrl;
    lines = variantText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  }

  const extInfIndex = lines.findIndex((line) => line.startsWith("#EXTINF:"));
  const segmentPath = extInfIndex >= 0
    ? lines.slice(extInfIndex + 1).find((line) => !line.startsWith("#"))
    : lines.find((line) => !line.startsWith("#"));
  if (!segmentPath) return false;

  const segmentUrl = new URL(segmentPath, playlistUrl).toString();
  const segmentHeaders = new Headers(headers);
  segmentHeaders.set("Range", "bytes=0-1023");
  const segmentResult = await fetchPublic(segmentUrl, segmentHeaders, url);
  if (!okMediaResponse(segmentResult.response)) return false;
  const bytes = await readLimited(segmentResult.response, 1024, false);
  return bytes.byteLength > 0;
}

async function probeStream(stream) {
  const rawUrl = typeof stream?.url === "string" ? stream.url : "";
  if (!/^https?:\/\//i.test(rawUrl)) return false;
  let url;
  try {
    url = publicUrl(rawUrl);
  } catch {
    return false;
  }
  const headers = streamHeaders(stream.headers);
  try {
    if (/\.m3u8?(?:$|[?#])/i.test(url.pathname + url.search)) {
      return await probeHls(url.toString(), headers);
    }
    headers.set("Range", "bytes=0-1023");
    const result = await fetchPublic(url.toString(), headers, url.toString());
    if (!okMediaResponse(result.response)) return false;
    const bytes = await readLimited(result.response, 1024, false);
    return bytes.byteLength > 0;
  } catch {
    return false;
  }
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await mapper(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

async function getJson(url, timeoutMs = REQUEST_TIMEOUT_MS) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let response;
    try {
      response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      lastError = error;
      if (attempt === 2) break;
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      continue;
    }
    if (response.ok) return response.json();
    lastError = new Error("provider_engine_http_" + response.status);
    if (![502, 503, 504].includes(response.status) || attempt === 2) throw lastError;
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
  throw lastError || new Error("provider_engine_unavailable");
}

async function main() {
  const providersUrl = BASE_URL + "/v1/native/providers";
  const providerPayload = await getJson(providersUrl);
  const providers = Array.isArray(providerPayload.providers) ? providerPayload.providers : [];
  if (providers.length < 15) {
    throw new Error("expected_at_least_15_native_providers_received_" + providers.length);
  }
  console.log("Native Cinema providers registered: " + providers.length);

  let totalCandidates = 0;
  let totalPlayable = 0;

  for (const query of QUERIES) {
    const url = new URL(BASE_URL + "/v1/native/streams");
    for (const [key, value] of Object.entries(query.params)) url.searchParams.set(key, value);
    const payload = await getJson(url.toString());
    const groups = Array.isArray(payload.groups) ? payload.groups : [];
    const candidates = [];

    for (const group of groups) {
      const streams = Array.isArray(group.streams) ? group.streams : [];
      const direct = streams.filter((stream) => /^https?:\/\//i.test(stream?.url || ""));
      totalCandidates += direct.length;
      direct.slice(0, MAX_STREAMS_PER_PROVIDER).forEach((stream) => {
        candidates.push({ providerId: group.providerId || "unknown", stream });
      });
    }

    const results = await mapLimit(candidates, MAX_CONCURRENT_PROBES, async ({ providerId, stream }) => ({
      providerId,
      playable: await probeStream(stream),
    }));
    const byProvider = new Map();
    for (const result of results) {
      const current = byProvider.get(result.providerId) || { tested: 0, playable: 0 };
      current.tested += 1;
      if (result.playable) current.playable += 1;
      byProvider.set(result.providerId, current);
      if (result.playable) totalPlayable += 1;
    }

    console.log(query.label + ": " + groups.length + " provider result groups, " + candidates.length + " direct URLs checked.");
    for (const [providerId, result] of byProvider.entries()) {
      console.log("  " + providerId + ": " + result.playable + "/" + result.tested + " direct stream(s) reachable");
    }
  }

  console.log("Total direct stream candidates: " + totalCandidates);
  console.log("Verified manifests / first media segments or media ranges: " + totalPlayable);
  if (totalPlayable === 0) {
    throw new Error("No Cinema provider returned a directly reachable media stream for the smoke-test titles.");
  }
  console.log("PASS: at least one native Cinema provider returned a reachable media stream.");
}

main().catch((error) => {
  console.error("FAIL: " + (error instanceof Error ? error.message : "Cinema provider smoke check failed"));
  process.exitCode = 1;
});
