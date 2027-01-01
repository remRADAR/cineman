#!/usr/bin/env node

/**
 * Verify the iPMAN TV channel catalogue snapshot.
 *
 * - Validates the snapshot schema and detects duplicate or malformed records.
 * - Probes a rate-limited, deterministic sample of stream URLs and classifies
 *   each as live, offline, restricted, temporarily-unavailable or unknown.
 * - Records a verification timestamp per probed channel.
 * - Writes a machine-readable JSON report.
 *
 * Safety properties:
 * - Never prints stream URLs (providers may use signed links).
 * - Never modifies or deletes catalogue records; the snapshot is read-only.
 * - Temporary network failures are reported as "temporarily-unavailable",
 *   never as permanent channel failures.
 * - Probes run sequentially with a delay between requests to avoid
 *   overloading source providers.
 *
 * Usage:
 *   node scripts/verify-channel-catalogue.mjs [--limit N] [--delay MS] [--report PATH]
 *
 * Environment equivalents: IPMAN_VERIFY_LIMIT, IPMAN_VERIFY_DELAY_MS,
 * IPMAN_VERIFY_REPORT, IPMAN_VERIFY_SNAPSHOT, IPMAN_VERIFY_STRICT=1.
 */

import { readFile, writeFile } from "node:fs/promises";

const SCRIPT_DIR = new URL(".", import.meta.url);
const DEFAULT_SNAPSHOT = new URL("../web/public/channels-snapshot.json", SCRIPT_DIR);

const USER_AGENT =
  "Mozilla/5.0 (Linux; Android 13; Android TV) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36";
const TIMEOUT_MS = 10000;

function argValue(flag, envValue, fallback) {
  const index = process.argv.indexOf(flag);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return envValue ?? fallback;
}

const snapshotPath = argValue("--snapshot", process.env.IPMAN_VERIFY_SNAPSHOT, DEFAULT_SNAPSHOT);
const limit = Number(argValue("--limit", process.env.IPMAN_VERIFY_LIMIT, "12"));
const delayMs = Number(argValue("--delay", process.env.IPMAN_VERIFY_DELAY_MS, "1000"));
const reportPath = argValue("--report", process.env.IPMAN_VERIFY_REPORT, "");
const strict = process.env.IPMAN_VERIFY_STRICT === "1";

if (!Number.isInteger(limit) || limit < 0) throw new Error("--limit must be a non-negative integer.");
if (!Number.isFinite(delayMs) || delayMs < 0) throw new Error("--delay must be a non-negative number.");

async function request(url, extraHeaders = {}) {
  return fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "User-Agent": USER_AGENT, Accept: "*/*", ...extraHeaders },
  });
}

async function readSmallBody(response, maxBytes = 256 * 1024) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, Math.min(value.length, maxBytes - total));
      chunks.push(chunk);
      total += chunk.length;
      if (total >= maxBytes) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return new TextDecoder().decode(bytes);
}

async function probeHls(url) {
  const manifestResponse = await request(url);
  if (manifestResponse.status === 404 || manifestResponse.status === 410) {
    return { classification: "offline", reason: `manifest HTTP ${manifestResponse.status}` };
  }
  if (manifestResponse.status === 401 || manifestResponse.status === 403) {
    return { classification: "restricted", reason: `manifest HTTP ${manifestResponse.status}` };
  }
  if (!manifestResponse.ok) {
    return { classification: "temporarily-unavailable", reason: `manifest HTTP ${manifestResponse.status}` };
  }
  const manifest = await readSmallBody(manifestResponse);
  if (!manifest.startsWith("#EXTM3U")) {
    return { classification: "unknown", reason: "response is not an HLS manifest" };
  }

  const lines = manifest.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  let playlistUrl = manifestResponse.url || url;
  let mediaLines = lines;

  const variantIndex = lines.findIndex((line) => line.startsWith("#EXT-X-STREAM-INF"));
  if (variantIndex >= 0) {
    const variantPath = lines.slice(variantIndex + 1).find((line) => !line.startsWith("#"));
    if (!variantPath) return { classification: "unknown", reason: "master manifest has no variant URI" };
    playlistUrl = new URL(variantPath, playlistUrl).toString();
    const variantResponse = await request(playlistUrl);
    if (variantResponse.status === 404 || variantResponse.status === 410) {
      return { classification: "offline", reason: `variant HTTP ${variantResponse.status}` };
    }
    if (variantResponse.status === 401 || variantResponse.status === 403) {
      return { classification: "restricted", reason: `variant HTTP ${variantResponse.status}` };
    }
    if (!variantResponse.ok) {
      return { classification: "temporarily-unavailable", reason: `variant HTTP ${variantResponse.status}` };
    }
    const variantText = await readSmallBody(variantResponse);
    if (!variantText.startsWith("#EXTM3U")) {
      return { classification: "unknown", reason: "variant is not an HLS media playlist" };
    }
    mediaLines = variantText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    playlistUrl = variantResponse.url || playlistUrl;
  }

  const segmentIndex = mediaLines.findIndex((line) => line.startsWith("#EXTINF:"));
  const segmentPath = segmentIndex >= 0
    ? mediaLines.slice(segmentIndex + 1).find((line) => !line.startsWith("#"))
    : mediaLines.find((line) => !line.startsWith("#") && /\.(ts|m4s)(\?|$)/i.test(line));
  if (!segmentPath) {
    return { classification: "unknown", reason: "media playlist has no segment URI" };
  }

  const segmentUrl = new URL(segmentPath, playlistUrl).toString();
  const segmentResponse = await request(segmentUrl, { Range: "bytes=0-1023" });
  if (segmentResponse.status === 404 || segmentResponse.status === 410) {
    return { classification: "offline", reason: `first media segment HTTP ${segmentResponse.status}` };
  }
  if (segmentResponse.status === 401 || segmentResponse.status === 403) {
    return { classification: "restricted", reason: `first media segment HTTP ${segmentResponse.status}` };
  }
  if (!segmentResponse.ok && segmentResponse.status !== 206) {
    return { classification: "temporarily-unavailable", reason: `first media segment HTTP ${segmentResponse.status}` };
  }
  await readSmallBody(segmentResponse, 1024);
  return { classification: "live", reason: "manifest, variant and first media segment reachable" };
}

async function probeChannel(channel) {
  if (!channel?.url || !/^https?:\/\//i.test(channel.url)) {
    return { classification: "unknown", reason: "unsupported or missing HTTP stream URL" };
  }
  try {
    if (/\.m3u8?(?:$|\?)/i.test(channel.url)) {
      return await probeHls(channel.url);
    }
    const response = await request(channel.url, { Range: "bytes=0-1023" });
    if (response.status === 404 || response.status === 410) {
      return { classification: "offline", reason: `source HTTP ${response.status}` };
    }
    if (response.status === 401 || response.status === 403) {
      return { classification: "restricted", reason: `source HTTP ${response.status}` };
    }
    if (!response.ok && response.status !== 206) {
      return { classification: "temporarily-unavailable", reason: `source HTTP ${response.status}` };
    }
    const body = await readSmallBody(response, 1024);
    const trimmed = body.trimStart().toLowerCase();
    if (trimmed.startsWith("<!doctype html") || trimmed.startsWith("<html")) {
      return { classification: "unknown", reason: "source returned an HTML page, not media" };
    }
    return { classification: "live", reason: "source endpoint reachable" };
  } catch (error) {
    return {
      classification: "temporarily-unavailable",
      reason: error?.name === "TimeoutError" ? "source timed out" : "source request failed",
    };
  }
}

function validateSchema(snapshot) {
  const malformed = [];
  const seen = new Set();
  const duplicateIds = [];
  const channels = Array.isArray(snapshot?.channels) ? snapshot.channels : [];
  if (!Array.isArray(snapshot?.channels)) {
    malformed.push({ index: -1, reason: "top-level 'channels' field is not an array" });
  }
  channels.forEach((channel, index) => {
    if (!channel || typeof channel !== "object") {
      malformed.push({ index, reason: "record is not an object" });
      return;
    }
    if (typeof channel.id !== "string" || !channel.id) {
      malformed.push({ index, reason: "missing or invalid 'id'" });
    } else if (seen.has(channel.id)) {
      duplicateIds.push(channel.id);
    } else {
      seen.add(channel.id);
    }
    if (typeof channel.name !== "string" || !channel.name) {
      malformed.push({ index, reason: `record '${channel.id ?? index}' is missing 'name'` });
    }
    if (channel.url !== undefined && typeof channel.url !== "string") {
      malformed.push({ index, reason: `record '${channel.id ?? index}' has a non-string 'url'` });
    }
  });
  return { channels, malformed, duplicateIds };
}

function selectCandidates(channels, verifiedIds, offlineIds, count) {
  const withUrl = channels.filter((channel) => channel && /^https?:\/\//i.test(channel.url || ""));
  const rank = (channel) => {
    if (verifiedIds.has(channel.id)) return 1;
    if (offlineIds.has(channel.id)) return 2;
    return 0;
  };
  return [...withUrl].sort((a, b) => rank(a) - rank(b)).slice(0, count);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let snapshot;
try {
  snapshot = JSON.parse(await readFile(snapshotPath, "utf8"));
} catch (error) {
  throw new Error(`Unable to read channel snapshot: ${error.message}`);
}

const { channels, malformed, duplicateIds } = validateSchema(snapshot);
const verifiedIds = new Set(snapshot.verifiedLiveChannelIds || []);
const offlineIds = new Set(snapshot.offlineChannelIds || []);

const schemaValid = malformed.length === 0 && duplicateIds.length === 0;

const sample = selectCandidates(channels, verifiedIds, offlineIds, limit);
const results = [];
for (const channel of sample) {
  const checkedAt = new Date().toISOString();
  const probe = await probeChannel(channel);
  results.push({ id: channel.id, name: channel.name || "Unnamed channel", ...probe, checkedAt });
  console.log(`${probe.classification.toUpperCase()} | ${channel.name || "Unnamed channel"} | ${probe.reason}`);
  if (delayMs > 0) await sleep(delayMs);
}

const summary = { live: 0, offline: 0, restricted: 0, "temporarily-unavailable": 0, unknown: 0 };
for (const result of results) summary[result.classification] += 1;
summary.notProbed = channels.length - results.length;

const report = {
  tool: "verify-channel-catalogue",
  generatedAt: new Date().toISOString(),
  snapshot: {
    version: snapshot.version ?? null,
    lastUpdated: snapshot.lastUpdated ?? null,
    totalChannels: channels.length,
    verifiedLiveCount: verifiedIds.size,
    offlineCount: offlineIds.size,
  },
  schema: {
    valid: schemaValid,
    records: channels.length,
    duplicateIds,
    malformed,
  },
  selection: { limit, delayMs, strategy: "unclassified first, then verified-live, then offline" },
  summary,
  results,
};

if (reportPath) {
  await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`Report written to ${reportPath}`);
}
console.log(
  `Catalogue verification: ${summary.live} live, ${summary.offline} offline, ` +
    `${summary.restricted} restricted, ${summary["temporarily-unavailable"]} temporarily-unavailable, ` +
    `${summary.unknown} unknown (${results.length}/${channels.length} probed).`,
);

if (!schemaValid) {
  console.error(`Schema integrity errors: ${duplicateIds.length} duplicate ids, ${malformed.length} malformed records.`);
  process.exit(1);
}
if (strict && results.length > 0 && summary.live === 0) {
  console.error("Strict mode: no probed channel was reachable as live.");
  process.exit(1);
}
