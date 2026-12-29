# CINEMAN / iPMAN TV — Evidence Index

Inspected source commit: **`baa76e10c6a9f65b0793ce107eb2536b60a700b5`**
Inspection date: **2026-12-29 UTC**
Skill source: https://github.com/stayAKTiV/radar-vibe-queue at commit `268bbf7` (`skills/project-core-intelligence/SKILL.md` and CINEMAN initial evidence reference).

Labels: **VERIFIED FACT**, **OBSERVED**, **INFERENCE**, **UNKNOWN**, **STALE**.

## 1. Primary source permalinks

All paths below are at `https://github.com/remRADAR/cineman/blob/baa76e10c6a9f65b0793ce107eb2536b60a700b5/`:

- Identity/build: `README.md`, `settings.gradle.kts`, `build.gradle.kts`, `gradle/libs.versions.toml`, `gradle/wrapper/gradle-wrapper.properties`, `LICENSE`.
- Android: `androidApp/build.gradle.kts`, `androidApp/src/main/AndroidManifest.xml`, `androidApp/src/full/AndroidManifest.xml`, `androidApp/src/playstore/AndroidManifest.xml`, `composeApp/src/androidMain/kotlin/com/nuvio/app/MainActivity.kt`, `composeApp/src/androidMain/kotlin/com/nuvio/app/NuvioApplication.kt`.
- Navigation/playback: `composeApp/src/commonMain/kotlin/com/nuvio/app/MainAppContent.kt`, `MainTabsDestination.kt`, `navigation/Routes.kt`, `features/player/PlayerModels.kt`, `features/player/AutoPlaybackEngineResolver.kt`, platform `PlayerEngine.*` files.
- Live TV: `composeApp/src/commonMain/kotlin/com/nuvio/app/features/livetv/` and its `streaming/` children; `web/src/App.tsx`, `web/src/lib/` Live TV modules.
- Cinema sources: `composeApp/src/commonMain/kotlin/com/nuvio/app/features/streams/NativeCinemaSources.kt`, `composeApp/src/jvmSharedMain/kotlin/com/nuvio/app/features/streams/NativeCinemaSources.jvm.kt`, `composeApp/src/iosMain/kotlin/com/nuvio/app/features/streams/NativeCinemaSources.kt`, `features/streams/cinema/`.
- Backend: `provider-service/ProviderServiceMain.kt`, `provider-service/README.md`, `provider-service/Dockerfile`, `provider-engine/worker.js`, `provider-engine/wrangler.toml`, `provider-engine/README.md`, `provider-engine/smoke-test.mjs`.
- Web: `web/package.json`, `web/package-lock.json`, `web/playwright.config.ts`, `web/src/`, `web/e2e/smoke.spec.ts`.
- Native/vendor: `.gitmodules`, `native/usenet/README.md`, `native/usenet/engine-source.json`, `native/usenet/prebuilt/manifest.json`, `vendor/compose-media-player/`.
- Contracts/history: `docs/routecore/CINEMA-INTEGRATION.md`, `docs/adr/0001-web-platform-strategy.md`, CI reports under `docs/`, `.github/workflows/`.
- Automation/assets: `scripts/verify-ipman-streams.mjs`, `web/public/branding/`, `web/public/manifest.webmanifest`, Compose/Android resource directories.

## 2. Repository metadata observations

| Property | Observed value |
|---|---|
| Repository | https://github.com/remRADAR/cineman |
| Description / visibility / license | “The real iPMan Network” / public / GPL-3.0 |
| Default branch / fork | `main` / false |
| Created / updated metadata | 2026-12-24T17:52:21Z / 2026-12-25T17:48:51Z |
| Primary language | Kotlin |
| Remote | `origin https://github.com/remRADAR/cineman.git` |
| Inspection branch | `vibe/project-core-intelligence-80c6fc`, based on `origin/main` |
| Shallow checkout | Yes |
| Tags | None listed by inspected `git tag --sort=-creatordate` query |
| Issues | Disabled in repository settings |
| Project instructions | No AGENTS.md, CLAUDE.md, CONTEXT.md, or CONTRIBUTING.md found |

**UNKNOWN:** complete first-commit history, upstream lineage, release tags beyond the shallow query, and full license attribution for every vendored/upstream component.

## 3. Recent history anchors

Inspected `origin/main` history included:

- `baa76e10c` — Merge PR #14: Live TV playback recovery, provider adapters and regional routing.
- `d56a5bc30` — Live TV playback recovery, provider adapters and regional routing policy.
- `260a826e0` — Merge branding correction: remove diagonal arc lines, restore horizontal side bars.
- `ce71b9dcf` — Branding correction source commit.
- `6f82a8924` — Prefer hls.js whenever MSE is available, with native fallback.
- `12de89175` — Merge PR #7: iPMAN TV production release/native providers/playback/Android TV/CI.
- `2cca22c7e` — Merge PR #8: iPMAN TV integration.
- `5570757a1` — Merge PR #12: iPMAN TV consolidation.
- `d331bab49` — CI for web, Android, and Live TV validation.
- `4938bba29` — Cap provider-service Gradle/Kotlin heaps for Render Docker build.
- `2173ec627` — Default `VITE_PROVIDER_API_URL` to Cloudflare Worker gateway.
- `a238a8dd6` — Bundle full channel snapshot for offline-first startup.

These are history anchors, not proof that each capability works at current runtime.

## 4. Open pull requests at inspection

| PR | Head / base | Important content | State |
|---|---|---|---|
| [#17](https://github.com/remRADAR/cineman/pull/17) | `fix/playback-failure-classification-order` -> `main` | Head `5fad312339764b3efca4ac767e91483a2bbd033a`; includes PR #16 commit `19ae9a16`, classifier/coordinator/router changes and tests | Open; checks queried during inspection are listed below |
| [#16](https://github.com/remRADAR/cineman/pull/16) | `feat/web-url-router` -> `main` | Web URL router/deep links; head `19ae9a16c3bdd3dd80668f7c5f7e3924093764fa` | Open |
| [#15](https://github.com/remRADAR/cineman/pull/15) | `chore/cleanup-playbar-cinema-router` -> `main` | Superseded Live TV CSS override cleanup; head `8e417a941e1252e8e48089624b286944c4a28405` | Open |

## 5. Current-main CI evidence

| Run | Workflow | Conclusion and exact evidence |
|---|---|---|
| [52407578468](https://github.com/remRADAR/cineman/actions/runs/52407578468) | iPMan Web Build | **SUCCESS** on `baa76e10c`; typecheck, tests, build, Worker URL assertion, Playwright install and e2e all successful. |
| [52407578517](https://github.com/remRADAR/cineman/actions/runs/52407578517) | iPMAN Android Native Validation | **SUCCESS** on `baa76e10c`; full debug build and unit tests successful. |
| [52407578441](https://github.com/remRADAR/cineman/actions/runs/52407578441) | iPMAN Live TV Native Validation | **FAILURE** on `baa76e10c`; focused 55 tests/1 failed; full desktop 2,425 tests/1 failed/11 skipped; `expected:<SEGMENT_ERROR> but was:<HTTP_404>`. |
| [52407578541](https://github.com/remRADAR/cineman/actions/runs/52407578541) | Android TV Package Contract and iPMan Restream Validation | **FAILURE** on `baa76e10c`; APK build, source probe, Leanback and ARM64 jobs passed; mobile emulator install failed with package-manager NPE. Probe 9/12 reachable. |

### PR #17 check evidence at query time

Head `5fad312339764b3efca4ac767e91483a2bbd033a`:

- **SUCCESS:** Android full debug build/unit tests; focused Live TV domain tests; web typecheck/tests/build; provider-service compile; Android TV package build; source probe; Leanback/ARM64 validation; Android mobile emulator installation/instrumentation; SonarCloud analysis.
- **IN PROGRESS at final query time:** full desktop regression.
- These are PR-branch results, not current-`main` results and not merge approval. The successful mobile job does not erase the current-`main` emulator failure or prove reliability across runs.

## 6. Local verification performed

Working directory: `/workspace/github__remRADAR__cineman`, source commit `baa76e10c`.

```text
cd web && npm run typecheck
PASS

cd web && npm test -- --run
Test Files  8 passed (8)
Tests       40 passed (40)

cd web && npm run build
PASS (Vite chunk-size warning for main JS)
```

Snapshot inspection:

```text
native and web channels-snapshot.json: byte-identical
totalChannels=5943; parsed channels=5943
verifiedLiveCount=160; verifiedLiveChannelIds=160
offlineCount=40; offlineChannelIds=40
```

No local Gradle, Android emulator, iOS, or full external playback test is claimed. Current-main CI evidence above is used instead of repeating failed sandbox setup attempts.

## 7. Live deployment evidence

Read-only connectors used: Cloudflare Developer Platform `workers_list`/`workers_get_worker`; Render `list_services`/`get_service`/`list_deploys`. Unauthenticated HTTP health requests were also made. No secret values were requested or returned.

| Resource | Observation |
|---|---|
| Render service `ipman` (`srv-dcnthh3tqb8s73e44ceg`) | Docker web service, free plan, Singapore, branch `feat/ipman-tv-native-provider-service`, auto-deploy on commit, `/health`; URL `https://ipman-g72g.onrender.com` |
| Render latest JVM deploy | `dep-dcpa8i02206s73bpbmug`, status `live`, commit `d331bab49870597ef7ef19251ef805e64df60e2f`; provider directories have no diff to inspected `main` |
| JVM health | HTTP 200: `{"service":"ipman-native-provider-service","ok":true}` |
| JVM auth negative check | Direct `/v1/providers` without credentials: HTTP 401 `{"error":"unauthorized"}` |
| Cloudflare Worker `ipman-provider-engine` | Exists; modified 2026-12-28T10:19:02Z; production health HTTP 200; `/v1/native/providers` HTTP 200 with 17 unique providers |
| Cloudflare staging Worker | `ipman-provider-engine-staging` exists; health HTTP 200 |
| Render static `ipman-tv-preview` (`srv-dcnosbcipgvc73d8e2n0`) | `https://ipman-tv-preview.onrender.com`, HTTP 200; bundle references expected Worker URL |
| Render latest web deploy | `dep-dcpds2b8570s739ul89g`, status `live`, commit `260a826e0b8c157bbe02826460ef4b197821f717`; service branch `fix/ipman-tv-branding-compatibility` |
| Web deployment delta | `260a826e0..baa76e10c` changes `App.tsx`, `Player.tsx`, stream types/router and adds recovery/provider/regional modules; preview is not current `main` |
| Older upstream-looking previews | `https://ipman-preview.onrender.com` and `https://ipman-cinemaos-preview.onrender.com` returned HTTP 200; Render metadata points to `remRADAR/iPMan`, not this checkout |

**UNKNOWN:** deployed Worker source equivalence to `provider-engine/worker.js`, production custom domain, release promotion/rollback, and actual external channel playback through the deployed stack.

## 8. Stream probe evidence

Workflow job: [run 52407578541, “Probe original iPMan stream sources”](https://github.com/remRADAR/cineman/actions/runs/52407578541).

- 9 PASS: Al Jazeera English, Discover Pakistan HD, Dunya News HD, ABN Urdu, 00s Replay, 90s Throwback, 50 Cent Action, World Poker Tour, WildEarth TV.
- 3 FAIL: Red Bull TV, ABC News Live, 2GB (1080p), each `variant HTTP 404`.
- Script summary: `9/12 reachable source streams`.
- Interpretation: **VERIFIED FACT** for manifest/variant/segment reachability from that runner at that time. **UNKNOWN** for decoder playback, audio, regional entitlement, long-session stability, and all untested channels.

## 9. Evidence still required

1. Green focused and full desktop runs on the exact final commit.
2. Android mobile emulator install/instrumentation success and ARM64 TV runtime evidence.
3. Full catalogue health report with untested channels explicitly separated.
4. Authorized multi-region and Nigerian playback tests with audio/video evidence.
5. Current deployment commit/bundle/health/rollback evidence for the approved release.
6. Full history/submodule/license/provenance review.
7. Provider authorization and Worker abuse-control review.
