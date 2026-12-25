# iPMan CI Failure Repair — 25 December 2026

## Scope and guardrails

This repair is based on the latest integration head `b3707c90b2ab034e962fbc79d3611d9e03476187` and the failed GitHub Actions runs from 25 December 2026. The work is isolated on `fix/ci-stability-platform-validation` pending verification.

The product direction is unchanged: CinemaOS remains the movie/series experience; Live TV remains a channel-based live playback experience with fast switching, source failover, and playback telemetry. No feature has been removed to make CI green. No merge to `main`, production release, or deployment is included.

## Confirmed failure causes

### 1. Duplicate and cancelled CI runs

The Android, Android TV/restream, Live TV, and web workflows were triggered by both pushes to integration branches and pull-request synchronization events. Their concurrency groups used `github.ref` or included `github.event_name`, so the push ref and pull-request ref did not share one concurrency key. This allowed duplicate validations for the same commit. Rapid follow-up commits then cancelled earlier runs.

Repair:
- Integration branch validation is driven by the pull-request event; push validation is retained for `main`.
- Relevant path filters reduce unrelated runs.
- Concurrency keys use the pull-request head branch or pushed branch name, unifying the same branch across event types.
- Manual dispatch remains available for targeted checks.

### 2. Android TV emulator ABI mismatch

The production/debug Android application is intentionally packaged with `arm64-v8a` native libraries. The hosted Android TV system image is `x86`. The latest TV emulator log confirms `INSTALL_FAILED_NO_MATCHING_ABIS`. Changing the production ABI filter merely to satisfy this emulator would compromise the existing ARM64 package strategy and could hide missing native-library support.

Repair:
- Keep the production ABI filter unchanged.
- Replace the impossible x86-install check with an explicitly named Android TV package-contract check. It verifies the merged Leanback launcher manifest and ARM64 native library packaging.
- The workflow explicitly states that runtime TV launch/playback still requires an ARM64 Android TV device or compatible ARM64 emulator. This is not represented as a successful TV runtime test.

### 3. Android mobile instrumentation package mismatch

The Android debug variant overrides its application ID in `androidApp/build.gradle.kts` to `com.nuviodebug.com`. The workflow previously hard-coded `com.nuvio.app` and `com.nuvio.app.test` when invoking instrumentation and launching the app.

Repair:
- Derive the installed application ID and test APK ID from the built APKs using `apkanalyzer`.
- Use the test APK's actual package ID for the AndroidJUnitRunner component and the application APK's actual ID for package verification and launch.
- Capture filtered logcat diagnostics if instrumentation still fails.

### 4. Desktop test assumptions

The latest full desktop run completed 2,402 tests with 11 failures and 11 skips.

Confirmed stale assumptions corrected:
- Playback-availability tests now isolate addon/plugin availability from built-in native cinema providers. Production still passes the actual native provider list, and a separate test verifies that built-in providers enable supported titles.
- Autoplay tests now explicitly configure manual mode and disable binge reuse where they assert manual behaviour. This avoids coupling the test to the current product defaults (`FIRST_STREAM` and enabled binge-group preferences).
- The pending-addon search test now clears the shared server repository before and after its empty-server scenario so persisted fake server connections cannot change its expected loading state.

Still unresolved:
- Three `ServerMatcherTest` cases time out after one minute.
- One `ServerWatchedTest` case times out after 15 seconds.

These four failures have not been masked, excluded, or declared fixed. Their exact runtime cause still requires an isolated reproduction with coroutine and server-storage diagnostics. Do not increase timeouts as a substitute for root-cause repair.

### 5. Browser stream probe memory usage

The web stream validator previously called `response.text()` and only then sliced the returned string. A provider ignoring the Range header could cause the browser to buffer the entire response.

Repair:
- Read only a 2,048-byte prefix from the response stream.
- Cancel the reader after the probe budget is reached.
- Add a regression test using a streaming response that continues producing data, verifying bounded reads and cancellation.

## Files changed

- `.github/workflows/android-validation.yml`
- `.github/workflows/android-tv-restream-validation.yml`
- `.github/workflows/livetv-native-validation.yml`
- `.github/workflows/web-build.yml`
- `androidApp` emulator validation workflow logic (package IDs are discovered from APK metadata)
- `web/src/lib/streamRouter.ts`
- `web/src/lib/streamRouter.test.ts`
- `composeApp/src/commonMain/kotlin/com/nuvio/app/features/streams/PlaybackAvailability.kt`
- `composeApp/src/commonTest/kotlin/com/nuvio/app/features/streams/PlaybackAvailabilityTest.kt`
- `composeApp/src/commonTest/kotlin/com/nuvio/app/features/streams/StreamAutoPlayLoadingPolicyTest.kt`
- `composeApp/src/commonTest/kotlin/com/nuvio/app/features/search/SearchRequestStateTest.kt`

## Verification still required

1. Re-run Android build/unit tests and the mobile instrumentation job on the updated pull request.
2. Verify the Android TV package-contract job passes and arrange a real ARM64 Android TV launch/playback test before claiming TV runtime validation.
3. Re-run web typecheck, unit tests, production build, and browser smoke tests.
4. Re-run the full desktop suite. Specifically investigate the remaining ServerMatcher/ServerWatched timeouts with thread dumps, coroutine job state, ServerRepository state/revision, credential/session state, and fake-provider call traces.
5. Confirm no workflow run is duplicated for one PR head SHA and that newer commits do not cancel unrelated branch validations.
6. Keep PR #7 open until all required gates pass. No merge or release is authorized by this repair record.

## Product integrity

The repairs preserve the existing CinemaOS + Live TV product architecture. They do not remove built-in cinema sources, weaken playback assertions, change stream source data, relax the ARM64 production ABI, or claim cable-like performance without real device measurements.
