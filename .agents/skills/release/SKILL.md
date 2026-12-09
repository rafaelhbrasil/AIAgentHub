---
name: release
description: "[Custom skill] Cuts, timestamps, tags, and packages a versioned AI Agent Hub release with exact Git-commit and Changelog.md UTC timestamp parity. Use ONLY when explicitly asked to prepare, tag, or package a release (/release)."
author: Rafael Brasil
date_created: 2026-12-09
last_updated: 2026-12-09
---

# Release (`/release`)

Automates the end-to-end AI Agent Hub release pipeline: version synchronization, single-timestamp commit/squash-merge on `main` (`GIT_COMMITTER_DATE` / `GIT_AUTHOR_DATE` matching `docs/product/Changelog.md`), annotated Git tagging, and reproducible ZIP + SHA-256 packaging (`win64`, `portable`).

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
- **`--source <branch>`**: Source branch to squash-merge into `main` before tagging (defaults to current branch when invoked from a non-`main` `hotfix/*` / `release/*` / feature branch cleanly committed ahead of `main`).
- **`--live`**: Pass `--live` to `scripts/release.mjs` so `[Trait("Category", "LiveProvider")]` integration tests also execute before packaging.
- **`--skip-tests`**: Pass `--skip-tests` to `scripts/release.mjs` (only when explicitly requested).
- **`--tag-only`**: Synchronize version, stamp `Changelog.md`, commit/squash on `main`, and create `v<version>` tag without running `npm run release` zip packaging.
- **`--push`**: Explicitly push `main` and tag `v<version>` to `origin` after completion (default: local only, never push unasked).

## Critical Invariants

1. **Tag Only on Finalized `main`**: Never create `v<version>` on a hotfix/feature branch before squash-merging into `main`, and never amend a commit after tagging without force-moving the tag. Create `v<version>` on `main` **after** the timestamp-aligned commit succeeds.
2. **Exact Second-Level UTC Timestamp Parity**: Because `scripts/release.mjs` resolves zip timestamps via `git log -1 --format=%cI <tagOrHead>` (commit committer date) when `.git` exists and falls back to `docs/product/Changelog.md` when `.git` is absent (e.g. GitHub Source ZIP), both **must** hold the exact same UTC timestamp `T` (`yyyy-MM-ddTHH:mm:ssZ`).
3. **Set Both Git Date Env Vars & Clear Immediately**: Passing `git commit --date=...` sets only author date (`%aI`). Always set **both** `$env:GIT_COMMITTER_DATE` and `$env:GIT_AUTHOR_DATE` to `T` around the `main` commit and remove them in a `finally` block.
4. **Local Guardrails**: Never stage or commit `sonar.local.bat`, `credentials.md`, `.agents/deploy.yaml`, `.agents/.deploy_state.json`, or `docs/superpowers/`.

## Execution Workflow

### 1. Parse & Validate Inputs
- Normalize `<version>` (strip leading `v`; validate `^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$`).
- Resolve target profiles: `win64` -> `['win64']`, `portable` -> `['portable']`, `all` / omitted -> `['win64', 'portable']`.
- Reject invalid positional arguments or unexpected trailing flags clearly.

### 2. Pre-Flight Git & Workspace Verification
- Run `git status --short` and `git rev-parse --abbrev-ref HEAD`.
- If untracked/modified files exist (other than excluded local files like `sonar.local.bat` or release prep edits): abort cleanly or confirm with the user before touching branches.
- Verify whether `refs/tags/v<version>` already exists (`git tag -l v<version>`). If it exists on an earlier commit, stop and ask the user rather than overwriting an existing release tag.

### 3. Synchronize Version & Changelog Content
- Verify or update `<version>` in:
  - `Directory.Build.props` (`<BaseVersion>`)
  - `package.json` (`"version"`)
  - `src/AIAgentHub.Web/frontend/package.json` (`"version"`)
- Check `docs/product/Changelog.md`:
  - Ensure a section for `[<version>]` (or `## [Unreleased]`) exists summarizing the commits since the previous tag (`git log <prevTag>..HEAD --oneline`). If release notes are missing, draft them concisely under `# [<version>]` from actual commits and verify `.md` links/formatting.

### 4. Stamp Timestamp & Finalize `main` Commit
- Capture one UTC timestamp rounded to seconds:
  ```powershell
  $ts = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  ```
- Stamp `# [<version>] - $ts` in `docs/product/Changelog.md` (replacing any `## [Unreleased]` or undated `# [<version>]` heading).
- Apply on target branches safely:
  - If currently on a source branch (`--source <branch>` or current branch `!= main`):
    1. Stage and commit any version/changelog prep on `<source>` with `$env:GIT_COMMITTER_DATE = $ts` and `$env:GIT_AUTHOR_DATE = $ts`.
    2. Check out `main` and `git merge --squash <source>` (stop and ask user on merge conflicts).
  - Else (already on `main`): stage the updated files (`git add -u` / explicit non-secret paths).
  - Run the final `main` commit inside `try { ... } finally { Remove-Item Env:GIT_COMMITTER_DATE, Env:GIT_AUTHOR_DATE -ErrorAction SilentlyContinue }` with both `GIT_COMMITTER_DATE` and `GIT_AUTHOR_DATE` set to `$ts`.
- Verify parity:
  ```powershell
  git log -1 --format=%cI HEAD
  ```
  Confirm its UTC instant matches `$ts` in `docs/product/Changelog.md` (abort before tagging if they differ).

### 5. Create Annotated Tag on `main`
- Create the annotated tag pointing directly to the verified `main` commit:
  ```powershell
  git tag -a "v<version>" -m "Release v<version>"
  ```
- Verify parity on the tag (`git log -1 --format=%cI "v<version>"`).

### 6. Build & Package Release Archives (skip if `--tag-only`)
- Run packaging for each requested profile (`win64`, `portable`) — keeping `--live` and/or `--skip-tests` if passed:
  ```powershell
  npm run release <profile> <version> -- [--live] [--skip-tests]
  ```
- Confirm exit code `0` for every profile and verify that `archive/AIAgentHub-v<version>_<profile>.zip` and `archive/SHA256.txt` were generated with matching timestamps.

### 7. Optional Push (`--push` only)
- Only if `--push` was explicitly passed:
  ```powershell
  git push origin main
  git push origin "v<version>"
  ```

### 8. Final Report
Report concisely:
- Branch (`main`), commit SHA, and verified UTC timestamp (`HEAD` `%cI` == `Changelog.md`).
- Created tag (`v<version>`).
- Test scope executed (`deterministic` / `live` / `skipped`) and pass/fail result.
- Generated archive path(s), file sizes, and SHA-256 hashes from `archive/SHA256.txt`.
- Push status (pushed or kept local).
