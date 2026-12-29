# CINEMAN SHIELD status

Generated: 2026-12-29T02:22:38.555Z
Release gate: **not_ready**

## Checks

| Check | Status |
|---|---|
| asset-integrity | passed |
| asset-baseline-approval | blocked |
| route-contracts | passed |
| web-url-router | inconclusive |
| visual-assets | passed |
| visual-baseline-approval | blocked |
| security-static | failed |
| dependency-vulnerabilities | passed |
| playback | not_run |
| android | not_run |
| web | not_run |
| provider | not_run |

## Findings

| Severity | Module | Code | Message |
|---|---|---|---|
| HIGH | security | SECRET_ASSIGNED-SECRET | Potential secret material detected by rule assigned-secret. |
| HIGH | security | ANDROID_CLEARTEXT_ENABLED | Android cleartext traffic is enabled; review the network security policy and remove it unless a documented exception is approved. |

## Baselines

- assets: pending-human-review
- routes: derived-from-source
- visual: pending-human-review

Blocked or inconclusive checks are never counted as passed. External provider probes are reported separately from deterministic application tests.
