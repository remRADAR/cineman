# iPMan — CI Repair Execution Report

Branch `integration/production-readiness`, PR #7. Verified against commit `c074d8d`.

## Commits in this repair pass

| Commit | Change |
|---|---|
| `f7788fc` | web: playlist import (file/URL), CinemaOS TMDB catalogue, Playwright smoke tests + TTFF measurement |
| `f9737ce` | livetv: monotonic clock injection; source-health demotion; cache invalidation on recovery; stale desktop tests aligned with CinemaOS identity |
| `712f00d` | ci: TV system image, KVM when available, non-fatal animation settings, split focused Live TV tests from full desktop regression |
| `564f908` | web: create `e2e-results` before writing TTFF |
| `f91b9c7` | docs: CI root-cause report |
| `c074d8d` | ci(tv): real Android TV image `system-images;android-34;android-tv;x86` |

## Verified in this run

- **Web**: typecheck clean, 23 vitest tests pass, production build OK, 5 Playwright smoke tests pass in Chromium locally; CI `iPMAN Web Build` **success** on `c074d8d` (PR and push).
- **Android build + unit tests**: CI **success** on `c074d8d` (PR and push).
- **Live TV focused tests**: CI job `Live TV domain tests (focused)` **success** on `c074d8d`.
- **TTFF measured** (headless Chromium, local HLS, 320×180, 2 s segments): **651 ms** click → first frame. Single sample, localhost — not a provider measurement.

## Implemented, awaiting CI conclusion

- **Android TV emulator**: now uses `system-images;android-34;android-tv;x86` + `tv_1080p`; Leanback feature is asserted with diagnostics. Run 51851340085 was in the boot step at the time of writing.
- **Android mobile emulator**: `-accel on` when `/dev/kvm` is usable, animation settings best-effort. Same run, boot step.
- **Desktop regression suite**: full suite running on `c074d8d`; the two StreamRouter tests, the date/branding/theme tests are fixed. `SearchRequestStateTest` and `ServerMatcherTest` remain unfixed.

## Not done

- `SearchRequestStateTest.pending addon settles to catalog capability empty states` — `discoverUiState.isLoading` stays true while a pending addon manifest exists; needs a product decision on the contract.
- `ServerMatcherTest.matchesEpisodesThroughTheMatchedSeries` — `UncompletedCoroutinesError`; unfinished job not yet located.
- No Shield Agent / Freebuff integration exists in this environment; no independent review was performed.
- No KVM on hosted runners, so emulator boot remains ~8 min.
