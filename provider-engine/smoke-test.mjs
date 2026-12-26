// CI smoke test for the provider-engine Worker gateway.
// Runs worker.js in-process against a locally running provider service.
// The Worker requires an https service URL, so fetch is shimmed to route the
// configured https base to the local http service. No real secret is used.
import assert from "node:assert/strict";

const LOCAL_SERVICE = process.env.LOCAL_SERVICE_URL || "http://127.0.0.1:18787";
const SERVICE_URL = "https://ipman-g72g.onrender.com";
const API_KEY = process.env.IPMAN_PROVIDER_API_KEY || "ci-smoke-test-key-0123456789-abcdef";

const realFetch = globalThis.fetch;
let sawAuthHeader = null;
globalThis.fetch = (input, init) => {
  const target = new URL(typeof input === "string" ? input : input.url);
  if (target.origin === new URL(SERVICE_URL).origin) {
    sawAuthHeader = init?.headers?.Authorization ?? null;
    const local = new URL(target.pathname + target.search, LOCAL_SERVICE);
    return realFetch(local.toString(), init);
  }
  return realFetch(input, init);
};

const { default: worker } = await import("./worker.js");

const env = {
  NATIVE_PROVIDER_SERVICE_URL: SERVICE_URL,
  NATIVE_PROVIDER_SERVICE_API_KEY: API_KEY,
};

async function call(path, extraEnv = {}) {
  const request = new Request(`https://ipman-provider-engine.workers.dev${path}`, {
    headers: { Origin: "http://localhost:5173" },
  });
  return worker.fetch(request, { ...env, ...extraEnv });
}

// 1. Missing bindings -> 503, no fallback.
{
  const res = await call("/v1/native/providers", { NATIVE_PROVIDER_SERVICE_API_KEY: "" });
  assert.equal(res.status, 503, "missing binding must return 503");
}

// 2. Providers route forwards with the key server-side and returns 17 providers.
{
  const res = await call("/v1/native/providers");
  assert.equal(res.status, 200, `providers status ${res.status}`);
  assert.equal(sawAuthHeader, `Bearer ${API_KEY}`, "Worker must send the key server-side");
  const body = await res.json();
  assert.equal(body.providers.length, 17, `expected 17 providers, got ${body.providers.length}`);
  const text = JSON.stringify(body);
  assert.ok(!text.includes(API_KEY), "API key must not appear in the response");
}

// 3. Streams route forwards movie and TV parameters.
{
  const movie = await call("/v1/native/streams?tmdbId=550&type=movie");
  assert.equal(movie.status, 200, `movie streams status ${movie.status}`);
  const movieBody = await movie.json();
  assert.ok(Array.isArray(movieBody.groups), "movie response must contain a groups array");
  assert.equal(movieBody.type, "movie");
  assert.ok(!JSON.stringify(movieBody).includes(API_KEY), "API key must not appear in the response");

  const tv = await call("/v1/native/streams?tmdbId=1399&type=tv&season=1&episode=1");
  assert.equal(tv.status, 200, `tv streams status ${tv.status}`);
  const tvBody = await tv.json();
  assert.ok(Array.isArray(tvBody.groups), "tv response must contain a groups array");
  assert.equal(tvBody.type, "tv");
  assert.ok(!JSON.stringify(tvBody).includes(API_KEY), "API key must not appear in the response");
}

// 4. Health route.
{
  const res = await call("/health");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, "ok");
}

console.log("Worker gateway smoke test passed: 17 providers, movie/tv streams, key server-side, no secret leak.");
