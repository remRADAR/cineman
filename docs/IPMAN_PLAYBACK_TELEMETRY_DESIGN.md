# iPMan Playback Telemetry & Stream Validation — Design Note

Status: implemented in `composeApp/src/commonMain/.../livetv/streaming/` (PR #7).

## Components

| File | Role |
|---|---|
| `HttpStreamValidator.kt` | One `StreamValidator` for every target. Uses the existing `createApiHttpClient()` actuals (OkHttp on Android/desktop, Darwin on iOS). Single bounded ranged GET (2 KB, 4 s timeout). `#EXTM3U` / `mpegurl` → HLS, `<MPD` / `dash+xml` → DASH, `video/*` → progressive; 401/403/404/410 and HTML bodies → `Permanent`; 5xx/408/429/timeout/IO → `Retryable`. |
| `PlaybackTelemetry.kt` | Per-session metrics with an injectable clock, bounded ring buffer (200), opaque session counter only — no channel or user identifiers. |
| `LiveTvPlaybackCoordinator.kt` | Owns `ZapSessionGuard` + `StreamRouter` + `PlaybackTelemetry`. `select(channel)` cancels the previous preparation, routes, and calls `onReady` only if the token is still current. Playback outcomes are written back to source health. |
| `LiveTvPlaybackEvents.kt` | Bridge the shared player screen reports into (first frame, buffering start/end, failure, recovery). No-op when Live TV is not playing. |

## Metrics recorded

- `selectionLatencyMs` — user selection → playback preparation started
- `timeToFirstFrameMs` — session start → first rendered frame
- `zapLatencyMs` — selection → first frame, only for a switch while another channel was playing
- `streamResolutionMs` — router resolve time
- `playerStartupMs` — route resolved → player ready
- `rebufferCount`, `rebufferMs`, `rebufferRatio = rebufferMs / playbackMs`
- `failed`, `failureRate`, `stabilityRate`
- `recoveryMs` — time to resume after a network disruption

Cold starts (`PlaybackStartType.COLD`, first channel of a session) and warm switches
(`WARM`) are aggregated separately. `snapshot()` returns p50/p95 per start type.

## Wiring

`MainAppContent` creates one coordinator per composition, attaches it to
`LiveTvPlaybackEvents`, and `LiveTvScreen.onPlay` now calls `coordinator.select(channel)`.
Navigation to `PlayerRoute` happens only from `onReady`, so the previous channel keeps
playing until the new source is validated. `PlayerScreenRuntimeUi` reports first frame
and buffering transitions.

## Not yet done

- `onPlaybackProgress` is not yet fed from the player position ticker, so `playbackMs`
  and therefore `rebufferRatio` stay 0 until that hook is added.
- No persistence/export of the snapshot yet; it is in-memory per process.
