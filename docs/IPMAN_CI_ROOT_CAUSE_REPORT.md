# iPMan — CI Failure Root-Cause Report

Verified against commit `564f908` (branch `integration/production-readiness`, PR #7).
Baseline for the failures: `f2514b6`.

## 1. Android TV emulator validation — run 51844775404, job 160288370526

**Symptom:** APK and instrumentation APK installed, emulator booted, job exited 1 before
launcher resolution.

**Root cause:** the workflow created the AVD from `system-images;android-35;google_apis;x86_64`
(a phone image) with the `tv_1080p` device profile, then asserted
`pm list features | grep android.software.leanback`. A phone image does not expose the
Leanback feature, so the assertion failed. The emulator was never a TV environment.

**Fix (`712f00d`, corrected in the next commit):** the first attempt used
`system-images;android-35;google_apis_tv;x86_64`, which does not exist
(`Warning: Failed to find package`). The TV job now installs and uses
`system-images;android-34;android-tv;x86` with `tv_1080p`; the Leanback check prints the feature list and `ro.build.characteristics`
before failing, so a non-TV image is reported as an infrastructure error, not a pass.
The mobile job keeps the phone image.

**Status:** IMPLEMENTED, NOT YET VERIFIED — needs a new CI run.

## 2. Android mobile emulator validation — run 51844775404, job 160288370495

**Symptom:** boot took ~9 min (484 s), input service ready, then
`cmd: Failure calling service settings: Broken pipe (32)` and exit 224.

**Root cause:** the workflow forced `-accel off` (TCG) and `-gpu swiftshader_indirect`.
The runner has no KVM permission (`ProbeKVM: This user doesn't have permissions to use KVM`),
so the emulator ran fully software-emulated; under that load the `settings` service
dropped the connection. The three `settings put` animation commands were hard prerequisites
under `set -e`, so a transient service failure aborted the job.

**Fix (`712f00d`):** acceleration is selected at runtime (`-accel on` when `/dev/kvm` is
readable/writable, otherwise `-accel off`), and the animation-scale commands are best-effort
(`|| true`). Boot/input readiness loops are unchanged and bounded.

**Status:** IMPLEMENTED, NOT YET VERIFIED. On GitHub-hosted runners without KVM the boot
will still be slow; a larger runner or a KVM-enabled runner is the real fix for boot time.

## 3. Desktop test failures — run 51844775342, job 160283672457

| Test | Cause | Fix |
|---|---|---|
| `MetaDetailsReleaseLineTest.movieShowsYearOnly` | Test expected `2019`; implementation returns the full date (`4 Jul 2019`) per its documented contract | Test renamed `movieShowsFullDate`, expects `4 Jul 2019` |
| `MetaDetailsReleaseLineTest.ongoingSeriesShowsOpenRange` | Implementation returned the full date for ongoing series instead of `2025 -` | Implementation fixed to `"$startYear -"` |
| `LibraryRepositoryTest` | Test expected `Nuvio Library`; product identity is CinemaOS | Test updated to `CinemaOS Library` |
| `ThemeAccessTest.unavailableSupporterThemeFallsBackToWhite` | Test expected `WHITE`; fallback is `CINEMAOS` | Test updated |
| `ThemeAccessTest.customThemeFollowsEntitledPresetsAndPrecedesStandardThemes` | Expected `WHITE` third; order is `CINEMAOS` | Test updated |
| `LinuxMprisPlayerTest`, `LinuxScreenSaverInhibitorTest` | Expected `Nuvio`; implementation reports `CinemaOS` | Tests updated |
| `StreamRouterTest.recordPlaybackOutcomeFailureInvalidatesCachedRoute` | A source with a recorded playback failure still scored above an untried alternate (`successes/(successes+failures) - 0.25*consecutive` stayed positive) | `SourceHealth.score`: any `consecutiveFailures > 0` scores negative, so a failed source ranks below an untried one; never permanently invalid |
| `StreamRouterTest.recordPlaybackOutcomeSuccessMakesRecoveredSourceEligibleAgain` | Test's validator still returned `Permanent` after the recovery outcome, so the scenario was impossible | Test now flips the validator to valid on recovery; `recordPlaybackOutcome(success=true)` clears `permanentlyInvalid` and invalidates the cached route |
| `SearchRequestStateTest.pending addon settles to catalog capability empty states` | `discoverUiState.isLoading` stays true when a pending addon manifest exists (`refreshDiscover` sets `isLoading = hasPendingAddonManifests`) | NOT FIXED — needs a decision on the intended contract |
| `ServerMatcherTest.matchesEpisodesThroughTheMatchedSeries` | `UncompletedCoroutinesError` after 1 min — an unfinished job in the matcher | NOT FIXED — needs investigation |

## 4. Production clock injection

`StreamRouter`, `PlaybackTelemetry` and `LiveTvPlaybackCoordinator` defaulted to
`nowMs = { 0L }`, so cache TTL, health timestamps and all durations were zero in production.
**Fix (`f9737ce`):** `MonotonicClock.kt` (`TimeSource.Monotonic` origin, `monotonicMs()`),
used as the default in all three; tests still inject a counter.

## 5. Web e2e

`e2e-results/ttff.json` was written before the directory existed → `ENOENT` in CI.
**Fix (`564f908`):** `mkdirSync('e2e-results', { recursive: true })`.

## 6. CI architecture

`livetv-native-validation.yml` ran the whole desktop suite under 30 min and was cancelled.
**Fix (`712f00d`):** split into `livetv-focused` (`--tests "com.nuvio.app.features.livetv.*"`,
25 min) and `desktop-regression` (full suite, 60 min).

## Outstanding

- `SearchRequestStateTest` and `ServerMatcherTest` failures are unresolved.
- Android TV / mobile emulator fixes are unverified until a new run completes.
- No KVM on hosted runners: mobile boot time remains ~8 min.
