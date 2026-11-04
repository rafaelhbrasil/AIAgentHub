# SONAR FIX #1 — AIAgenthub (2026-10-25)

## Run config
- Area: **new** (New Code, since 0.3.0)
- Severity: **info+** (all)
- Loop: off
- Amendments: approved as plan rev 5 — exclude `scripts/**` from analysis; cover the remaining C#/TS lines.
- Scan baseline version: 0.3.1 (`PREVIOUS_VERSION` = 0.3.0)

## Pre-state (bundle == UI card)
| Metric (New Code) | Value |
|---|---|
| Quality gate | Failed (1 condition) |
| `new_coverage` | 73.5% (line 71.9%) |
| `new_lines_to_cover` | 64 |
| `new_uncovered_lines` | 18 |
| `new_duplicated_lines_density` | 1.45% (2/138) — pass |
| New issues (open+confirmed) | 0 — pass |
| Overall coverage / duplication | 65.7% (line 64.2%) / 2.0% |

### Bundle vs UI card (Step 2b)
| Metric | bundle | UI card | match |
|---|---|---|---|
| Gate | ERROR | Failed | yes |
| new_coverage | 73.5 | 73.5% | yes |
| lines to cover | 64 | 64 | yes |
| new issues | 0 | 0 | yes |
| duplication | 1.44928 | 1.45% | yes |

### Uncovered lines (server-reported, per file)
| File | to cover | uncovered |
|---|---|---|
| `scripts/release.mjs` | 11 | 11 |
| `scripts/deploy.mjs` | 2 | 2 |
| `scripts/dotnet.mjs` | 1 | 1 |
| `src/AIAgentHub.Web/Startup/StartupLifecycleHelper.cs` | 3 | 2 (OSX/Linux branches) |
| `src/AIAgentHub.Infrastructure/Providers/CliProviderBase.cs` | 2 | 1 (auth shell path) |
| `src/AIAgentHub.Web/frontend/src/components/modals/FolderExplorerModal.tsx` | 3 | 1 (mkdir target path) |

## Fix plan (approved)
1. `sonarscan.bat`: add `**/scripts/**` to `sonar.exclusions` — dev build/release/deploy tooling with no honest test harness.
2. Cover winnable lines: extract + test auth-shell `ProcessStartInfo`; jsdom test for folder mkdir target path.
3. Do **not** refactor `StartupLifecycleHelper` OS branches — unreachable on Windows; the refactor added more uncovered lines than it covered (reverted).
4. Verify with full suites inside `sonarscan.bat`, then reconcile with UI.

Prediction: `new_lines_to_cover` 64 → 50; uncovered 18 → 2 (OS branches) + covered extras; expected ≥ 96%.

## Fixes applied
| Batch | File | Change | Verification |
|---|---|---|---|
| 1 | `sonarscan.bat` (gitignored) | exclusions += `**/scripts/**`; `if errorlevel 1` guard; lcov existence check | scans #2–#4 |
| 2 | `FolderExplorerModal.test.tsx` | new test drives "Create new folder" flow with trailing separators; asserts mkdir body `D:\Projects\NewFolder` | 2/2 pass |
| 3 | `vitest.config.ts` | `testTimeout`/`hookTimeout` 5 s → 15 s (parallel-load flakes) | full suite 30/30 |

### Attempted and reverted
- `CliProviderBase.CreateAuthenticationProcessInfo` extraction + test: the refactor turned 2 lines-to-cover/1 uncovered into 9/4, dropping the gate metric to 90.2% (0.2pp margin). Reverted — less code, better margin.
- `StartupLifecycleHelper.ResolveBrowserLaunch` extraction: unreachable OS branches; added more uncovered lines than it covered. Reverted.


## Skipped / unfixable
- `StartupLifecycleHelper.cs` OSX/Linux `open`/`xdg-open` branches: not executable on Windows → permanently uncovered; refactor attempt reverted (net negative).
- `CliProviderBase.cs` auth-shell line: launching PowerShell cannot be unit-tested; refactor attempt reverted (net negative).
- `scripts/**`: not covered; excluded from analysis as dev tooling (approved amendment).

## Post-scan results
| Scan | Purpose | Result |
|---|---|---|
| #1 | baseline attempt | **Invalid** — 2 vitest timeouts → no `lcov.info`; batch bug masked it (fake 7.1%) |
| #2 | after batch + timeout fixes | Valid baseline — 30/30 test files, 70 files coverage, gate ERROR 73.5% |
| #3 | plan rev 5 (exclusion + 2 refactors) | Gate OK but only 90.2% (refactors added 7 coverable lines / 4 uncovered) |
| #4 | final (exclusion + frontend test only) | **Gate OK — 94.4%** |

### Final state (bundle == UI card, task `1cf0a573`)
| Metric (New Code, since 0.3.0) | Before | After |
|---|---|---|
| Quality gate | Failed | **Passed** |
| `new_coverage` | 73.5% | **94.4%** (line 94.0%) |
| `new_lines_to_cover` | 64 | **50** |
| `new_uncovered_lines` | 18 | **3** |
| `new_duplicated_lines_density` | 1.45% | **0.0%** |
| New issues (open+confirmed) | 0 | **0** |
| Overall coverage / duplication | 65.7% / 2.0% | 67.3% / 1.9% |

Remaining uncovered (accepted, unreachable on Windows or process-spawning): `StartupLifecycleHelper.cs` 2 (OSX/Linux openers), `CliProviderBase.cs` 1 (PowerShell auth launch). 47/50 = 94.0% line coverage.

## Run metrics
| Metric | Measured | Budget | Verdict |
|---|---|---|---|
| Scan #1 | 3.5 min, invalid inputs | ≤15 min | fail (input validation gap, fixed) |
| Scan #2 | 1:25 analysis, 3.5 min total | ≤15 min | pass |
| Scan #3 | 3.5 min | ≤15 min | pass |
| Scan #4 | 3.5 min | ≤15 min | pass |
| API/query calls per phase | 1 bundle (6 requests) + 1 CE poll | ≤10 calls, ≤60 s | pass |
| UI navigations | 2 per phase | ≤3 | pass |
| Test cycles | 30/30 frontend, 38 targeted .NET | suite green | pass |
| Reverts | 2 (both net-negative refactors) | ≤1 per batch | over → prefer evidence-first (see log #11) |
| Plan revisions | 3 (rev2 bad param, rev3 scope, rev5 exclusion) | 0 caused by bad numbers | fail → root causes logged |

## Self-improvement log
| # | Opportunity | Root cause | Skill change |
|---|---|---|---|
| 1 | Plan reported 1470 issues vs UI 0 | `sinceLeakPeriod=true` deprecated & ignored | `inNewCodePeriod=true` rule |
| 2 | Closed/fixed issues counted as new | missing `resolved=false` | mandatory `resolved=false`; mirror UI `OPEN,CONFIRMED` |
| 3 | Per-file numbers unavailable | token 403 on `component_tree`; UI session works | channel order: UI-session API first |
| 4 | Local reconstruction risked divergence | computed coverage locally | UI-session bundle authoritative; invariants + sums |
| 5 | Percentages hid the gap | no line math | plan reports covered/total + `need` |
| 6 | New-code baseline assumed | guessed from `Directory.Build.props` | baseline from `new_code_periods/show` |
| 7 | Scan "succeeded" with no frontend coverage | `%ERRORLEVEL%` inside `( )` expands at parse time | Step 5 validates scan inputs; `if errorlevel 1`; lcov guard |
| 8 | Flaky vitest timeouts poisoned coverage | 5 s timeout under parallel jsdom load | raised to 15 s; documented as scan-input failure |
| 9 | Self-improvement limited to freezes | audit scope | 10-dimension measured scorecard + recurrence rule + Step 8 patch mandate |
| 10 | Coverage prediction off (predicted 96–100%, got 90.2% then 94.4%) | refactors added coverable/uncovered lines — estimate ignored self-inflicted lines | Step 4: prediction must count lines introduced by the fix itself |
| 11 | Two refactors were net-negative and had to be reverted | refactoring for coverage before measuring its effect | Step 4: measure per-file `toCover/uncovered` after a refactor; revert if worse |
| 12 | Skill Step 4 said "target = threshold, not 100%" and 90.2 passed | margin too thin for the next analysis | note: prefer ≥5pp headroom when a change adds lines |

## Freeze audit
- No timeouts, kills, or idle violations. Scans ran 3.5 min each against a 15 min budget.
- Query phase: one bundled UI-session call per check (6 requests), no navigation loops.
- One mid-run wait for CE task indexing (≤30 s), polled at 5 s intervals with a bound.
- Freeze audit: clean.

