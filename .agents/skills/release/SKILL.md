---
name: release
description: "[Custom skill] Cuts, timestamps, tags, packages, and self-audits a versioned AI Agent Hub release with exact Git-commit, Changelog.md, and ZIP timestamp parity. Use ONLY when explicitly asked to prepare, tag, or package a release (/release)."
author: Rafael Brasil
date_created: 2026-12-09
last_updated: 2026-12-09
---

# Release (`/release`)

Self-sufficient, fail-fast release workflow for AI Agent Hub: version synchronization, single-timestamp commit/squash-merge on `main` (`GIT_COMMITTER_DATE` / `GIT_AUTHOR_DATE` matching `docs/product/Changelog.md`), annotated Git tagging, reproducible ZIP + SHA-256 packaging (`win64`, `portable`), and a mandatory automated self-review audit before declaring completion.

> [!IMPORTANT]
> This skill is strictly for explicit release requests (e.g. `/release 0.3.3`).
> It modifies Git history (`main` commit / tag) and packages `archive/` artifacts; never run it during normal builds, testing, or local development runs, and never push to remotes unless `--push` is explicitly passed.

## Invocation

```text
/release <version> [profile] [--source <branch>] [--live] [--skip-tests] [--tag-only] [--push]
```

### Positional Parameters (Ordered First)
1. **`<version>`** *(Required)*: Semantic version to release (e.g., `0.3.3` or `v0.3.3`; leading `v` is normalized).
2. **`[profile]`** *(Optional)*: Publish profile to package — `win64`, `portable`, or `all` (default: `all`, which builds both `win64` and `portable`).

### Flags (Ordered After Positional Parameters)
- **`--source <branch>`**: Source branch to squash-merge into `main` before tagging (defaults to current branch when invoked from a non-`main` `hotfix/*` / `release/*` / feature branch ahead of `main`).
- **`--live`**: Pass `--live` to `scripts/release.mjs` so `[Trait("Category", "LiveProvider")]` integration tests also execute before packaging.
- **`--skip-tests`**: Pass `--skip-tests` to `scripts/release.mjs` (only when explicitly requested).
- **`--tag-only`**: Synchronize version, stamp `Changelog.md`, commit/squash on `main`, create `v<version>`, and verify parity without running `npm run release` zip packaging.
- **`--push`**: Explicitly push `main` and tag `v<version>` to `origin` after all self-review checks pass (default: local only, never push unasked).

## Critical Invariants

1. **Tag Only on Finalized `main`**: Never create `v<version>` on a hotfix/feature branch before squash-merging into `main`, and never amend a commit after tagging without force-moving the tag. Create `v<version>` on `main` **after** the timestamp-aligned commit succeeds.
2. **Exact Second-Level UTC Timestamp Parity**: `scripts/release.mjs` resolves archive timestamps via `git log -1 --format=%cI <tagOrHead>` (commit committer date) when `.git` is present and falls back to `docs/product/Changelog.md` when `.git` is absent (e.g., GitHub Source ZIP). Both **must** match to the exact second (`yyyy-MM-ddTHH:mm:ssZ`).
3. **Set Both Git Date Env Vars & Clear Immediately**: `git commit --date=...` sets only author date (`%aI`). Always set **both** `$env:GIT_COMMITTER_DATE` and `$env:GIT_AUTHOR_DATE` to `$ts` inside `try { ... } finally { Remove-Item Env:GIT_COMMITTER_DATE, Env:GIT_AUTHOR_DATE -ErrorAction SilentlyContinue }`.
4. **Never Leave Stale Tracked Edits on a Tagged Commit**: All version bumps, changelog edits, doc/skill changes, and rebuilt `wwwroot` assets must be committed into the tagged `main` commit before running `git tag -a` and `npm run release`.
5. **Sensitive / Local File Guard**: Never stage or commit `sonar.local.bat`, `credentials.md`, `.agents/deploy.yaml`, `.agents/.deploy_state.json`, or `docs/superpowers/`. Never use `git add -A` when untracked local files exist.

## Execution Workflow

### 1. Parse & Validate Inputs
- Normalize `<version>` (strip leading `v`; validate `^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$`). Reject invalid versions immediately.
- Resolve target profiles: `win64` -> `['win64']`, `portable` -> `['portable']`, `all` / omitted -> `['win64', 'portable']`.
- Reject unrecognized flags or positional arguments after `--flags`.

### 2. Pre-Flight Git, Tag & Repo Audit
- Inspect branch, status, and existing tag state:
  ```powershell
  git rev-parse --abbrev-ref HEAD
  git status --short
  git tag -l "v<version>"
  git rev-parse -q --verify "refs/tags/v<version>^{commit}"
  ```
- **Tag collision guard**:
  - If `v<version>` already exists on a commit different from `main` (or `--tag-only` was requested on an already-tagged commit), **stop cleanly** and ask the user whether to overwrite/re-tag or abort.
  - Note: If the user is only re-packaging an existing clean tag on `main` at `refs/tags/v<version>^{commit} == HEAD`, verify clean tree + parity and skip commit/tag steps (jump directly to Step 6).
- **Unintended dirty files guard**: If tracked files have unexpected unrelated changes before release prep, inspect them (`git diff --stat`) and ask before committing or merging.
- **Branch divergence guard**: If `--source <branch>` or current branch `!= main`, verify `git log --oneline <source>..main` (check if `main` moved ahead and check for merge conflicts before squash-merging).

### 3. Synchronize Version & Changelog Notes
- Verify or update `<version>` across all three version files:
  - `Directory.Build.props` (`<BaseVersion>`)
  - `package.json` (`"version"`)
  - `src/AIAgentHub.Web/frontend/package.json` (`"version"`)
- Ensure `docs/product/Changelog.md` contains concise, factual release notes for `[<version>]` (if missing, derive entries from `git log <prevTag>..HEAD --oneline` or `<main>..<source>`).

### 4. Stamp UTC Timestamp, Commit / Squash-Merge on `main`, and Pre-Tag Check
- Capture one UTC timestamp rounded to seconds:
  ```powershell
  $ts = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  ```
- Stamp `# [<version>] - $ts` in `docs/product/Changelog.md` (replacing `## [Unreleased]` or undated `# [<version>]` / updating the `[<version>]` header).
- Execute cleanly in PowerShell inside `try { ... } finally`:
  - If coming from `<source>` branch (`!= main`):
    1. Stage modified tracked files (explicitly excluding `sonar.local.bat`, `credentials.md`, etc.) and commit changelog/version prep on `<source>` with `$env:GIT_COMMITTER_DATE = $ts` and `$env:GIT_AUTHOR_DATE = $ts`.
    2. Check out `main` (`git checkout main`) and run `git merge --squash <source>` (stop cleanly if merge conflicts occur).
  - Else (already on `main`): stage only the intended release files (`git add <explicit paths>`).
  - Run `git commit -F -` on `main` (piping a Conventional Commit message via PowerShell here-string `@' ... '@`) with `$env:GIT_COMMITTER_DATE = $ts` and `$env:GIT_AUTHOR_DATE = $ts`, and remove both env vars in `finally`.
- **Pre-tag fail-fast check**:
  ```powershell
  $headUtc = [DateTimeOffset]::Parse((git log -1 --format=%cI HEAD).Trim()).UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ")
  if ($headUtc -ne $ts) { throw "HEAD committer timestamp ($headUtc) != Changelog timestamp ($ts)" }
  ```

### 5. Create & Verify Annotated Tag on `main`
- Create the tag strictly on finalized `main` `HEAD`:
  ```powershell
  git tag -a "v<version>" -m "Release v<version>"
  ```
- **Post-tag assertion** (abort immediately if false):
  - `git rev-parse --verify "refs/tags/v<version>^{commit}"` equals `git rev-parse HEAD`.
  - `[DateTimeOffset]::Parse((git log -1 --format=%cI "v<version>").Trim()).UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ")` equals `$ts`.

### 6. Run Test Gate & Package Release Archives (skip if `--tag-only`)
- Run `npm run release <profile> <version>` for each requested profile (forwarding `-- --live` and/or `--skip-tests` when specified). Note that `scripts/release.mjs` itself enforces:
  - `refs/tags/v<version>^{commit} == HEAD`
  - Clean tracked working tree warning
  - Git `%cI` == `Changelog.md` timestamp parity (`process.exit(1)` on mismatch)
  - Test execution gate (`vitest`, `AgentHub.UnitTests`, `AgentHub.IntegrationTests` filtered to `Category!=LiveProvider` unless `--live`)
  - Post-write SHA-256 read-back verification against `archive/SHA256.txt`
- When running integration tests (`!skipTests`), attach a process watchdog (`NotificationTimeoutSeconds` + `schedule` timer if needed) per repository `AGENTS.md`.

### 7. Mandatory Self-Review Gate (Run Before Reporting or Pushing)
Execute a deterministic verification script after Step 5/6 and confirm **ALL** checks pass (if ANY item fails, **do NOT push**, report the exact defect, and fix or halt):

```powershell
# Automated Release Self-Review Audit
$v = '<version>'
$branch = (git rev-parse --abbrev-ref HEAD).Trim()
$headSha = (git rev-parse HEAD).Trim()
$tagSha = (git rev-parse --verify "refs/tags/v$v^{commit}").Trim()
$headUtc = [DateTimeOffset]::Parse((git log -1 --format=%cI HEAD).Trim()).UtcDateTime.ToString('yyyy-MM-ddTHH:mm:ssZ')
$tagUtc = [DateTimeOffset]::Parse((git log -1 --format=%cI "v$v").Trim()).UtcDateTime.ToString('yyyy-MM-ddTHH:mm:ssZ')
$clMatch = [regex]::Match((Get-Content docs/product/Changelog.md -Raw), "(?m)^#{1,2}\s*\[$([regex]::Escape($v))\]\s*-\s*(\S+)")
$clUtc = if ($clMatch.Success) { [DateTimeOffset]::Parse($clMatch.Groups[1].Value).UtcDateTime.ToString('yyyy-MM-ddTHH:mm:ssZ') } else { 'MISSING' }
$dirtyTracked = (git status --porcelain --untracked-files=no)
$rootVer = (Get-Content package.json -Raw | ConvertFrom-Json).version
$feVer = (Get-Content src/AIAgentHub.Web/frontend/package.json -Raw | ConvertFrom-Json).version
$propsVer = [regex]::Match((Get-Content Directory.Build.props -Raw), '<BaseVersion>(.*?)</BaseVersion>').Groups[1].Value

Write-Output "branch=$branch head=$headSha tag=$tagSha"
Write-Output "utc_head=$headUtc utc_tag=$tagUtc utc_changelog=$clUtc"
Write-Output "versions=($rootVer, $feVer, $propsVer) dirty_tracked=$($null -ne $dirtyTracked -and $dirtyTracked.Length -gt 0)"
```

Confirm all assertions:
1. **Branch**: `branch == 'main'`
2. **Tag Target**: `tagSha == headSha`
3. **Version Sync**: `rootVer == feVer == propsVer == '<version>'`
4. **Timestamp Parity**: `utc_head == utc_tag == utc_changelog`
5. **Clean Tree**: `dirty_tracked == False` (and `sonar.local.bat` / `credentials.md` remain untracked)
6. **Archives & Zip Entry Timestamps** (when not `--tag-only`): run the independent verification below (using `[System.Security.Cryptography.SHA256]::Create()` rather than `Get-FileHash`, which may be absent in minimal PowerShell sessions) and confirm hash parity + ZIP entry timestamp parity (`entryUtc == utc_tag`, within DOS 2-second zip granularity):
   ```powershell
   Add-Type -AssemblyName System.IO.Compression.FileSystem
   $sha256 = [System.Security.Cryptography.SHA256]::Create()
   $checksumText = Get-Content archive/SHA256.txt
   foreach ($prof in @('win64', 'portable')) {
     $zip = "archive/AIAgentHub-v${v}_${prof}.zip"
     $fs = [System.IO.File]::OpenRead($zip)
     try { $actualHash = [BitConverter]::ToString($sha256.ComputeHash($fs)).Replace('-', '').ToLowerInvariant() } finally { $fs.Dispose() }
     $arch = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path $zip))
     try { $entryUtc = $arch.Entries[0].LastWriteTime.UtcDateTime.ToString('yyyy-MM-ddTHH:mm:ssZ') } finally { $arch.Dispose() }
     $recorded = $checksumText | Where-Object { $_ -match "\sAIAgentHub-v$([regex]::Escape($v))_${prof}\.zip$" }
     Write-Output "$prof size=$((Get-Item $zip).Length) actualHash=$actualHash entryUtc=$entryUtc recorded=($recorded)"
   }
   ```

### 8. Optional Push (`--push` only)
- Only execute if `--push` was explicitly passed AND Step 7 passed 100%:
  ```powershell
  git push origin main
  git push origin "v<version>"
  ```

### 9. Final Report
Summarize concisely with clickable file links:
- **Git & Parity**: Branch (`main`), commit SHA, tag (`v<version>`), and verified UTC timestamp (`HEAD` == `tag` == `Changelog.md` == ZIP entries).
- **Test Gate**: Exact scope and pass counts (`Frontend`, `UnitTests`, `IntegrationTests` or skipped).
- **Artifacts**: File paths, sizes, and verified SHA-256 checksums in `archive/SHA256.txt`.
- **Self-Review Result**: Pass/fail status of all checklist invariants.
- **Push Status**: Pushed or kept local.
