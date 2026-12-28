# iPMan StreamRouter and Zap-Session Guard — Design (Phase 3)

Status: IMPLEMENTED BUT NOT VERIFIED (no JDK/Android SDK in the authoring sandbox; compile and
tests not run). Files are in `composeApp/src/commonMain/kotlin/com/nuvio/app/features/livetv/streaming/`
and `composeApp/src/commonTest/kotlin/com/nuvio/app/features/livetv/streaming/`.

## Where this sits in the existing pipeline

```
M3uPlaylistParser → LiveTvRepository (channels, snapshot sync)
        → LiveTvScreen (onPlay: (LiveTvChannel) -> Unit)
        → LiveTvChannel.toPlayerLaunch(profileId) → PlayerLaunch
        → PlayerRoute → platform player (Media3 / mpv / MPVKit)
```

The audit found no routing layer between `LiveTvScreen` and `PlayerRoute`. The new code adds one
in `commonMain`, with no new module and no new dependency (only `kotlinx-coroutines`, already
present).

## StreamRouter

`StreamRouter(validator, healthStore, policy, nowMs, sleep, jitter)`

- **Candidates** come only from `LiveTvChannel.toStreamSources(alternates)`: the channel's own
  `streamUrl` first, then alternates the playlist/provider supplied. No invented sources.
- **Ordering** by `SourceHealth.score` (success ratio minus consecutive-failure penalty), primary
  first on ties; permanently invalid sources are skipped.
- **Validation** behind `fun interface StreamValidator` — platform implementations probe the
  source (HEAD/GET manifest, format check) and return `Valid(format)`, `Retryable(reason)` or
  `Permanent(reason)`. The router never touches the network itself.
- **Retries** are bounded per source (`maxAttemptsPerSource`, default 2) with exponential backoff
  `base * 2^(attempt-1)` capped at `maxBackoffMs` plus bounded jitter.
- **Permanent failures** (404/403/malformed) mark the source permanently invalid and are never
  retried again.
- **Route cache** per channel with TTL (default 5 min) so re-selecting a channel skips
  re-discovery; invalidated on expiry or explicit `invalidate(channelId)`.
- **Health store** `SourceHealthStore` (in-memory default) records successes, failures, resolve
  time and permanent invalidity; a persistent implementation can be added later behind the same
  interface.

## ZapSessionGuard

`ZapSessionGuard(scope, onStateChanged)`

- `select(channelId)` bumps a generation and cancels the in-flight preparation; returns a
  `ZapToken(generation, channelId)`.
- `commit(token)` / `fail(token, reason)` only apply if the token is still the newest selection —
  an older resolution completing late is dropped.
- `launchSelection(channelId) { prepare() }` runs preparation in the scope and commits only if
  still current.
- `ZapState(playingChannelId, pendingChannelId, lastError)` keeps the previous channel playing
  until the new one is ready; `cancelPending()` clears in-flight work on screen exit.

## Tests (commonTest, kotlinx-coroutines-test)

`StreamRouterTest`: primary routing, bounded retries, permanent-invalid never retried, fallback to
playlist alternate, health-based ordering, route cache TTL, backoff cap, format detection.

`ZapSessionGuardTest`: rapid consecutive switches leave only the newest session, out-of-order
completion cannot replace a newer channel, previous channel keeps playing until ready, failed
preparation keeps previous channel and records error, cancelPending drops in-flight selection.

## Not yet done

- Platform `StreamValidator` implementations (Android/desktop/web) and wiring into `LiveTvScreen`
  / `PlayerRoute`.
- Playback telemetry (time-to-first-frame, zap latency, rebuffer ratio) — next Phase 3 step.
- Compile/test verification on a JDK 21 + Android SDK host or CI.
