# Project Memory & Behavioral Instructions

## Specification-First Development & Documentation Synchronization

- Whenever an issue, request, or task is NOT a pure code bug, but instead represents a documentation change, specification gap, or new/modified feature:
  1. You MUST update the specification and requirements first (inside the `docs/` folder).
  2. Do NOT change documented behavior without updating the specification first.
  3. Do NOT add new behavior, features, or architecture components without adding them to the specification first.
  4. Only after the specification in `docs/` accurately documents the intended behavior and design should implementation changes be applied.
  5. When making changes to frontend code only, build only frontend via NPM and run only frontend unit/integration tests if any
  6. When making changes to backend code only, build only the backend via dotnet and run only backend unit/integration tests if any

## Test Execution & Process Watchdog Instructions
- When running integration tests, end-to-end browser tests, or tests/commands that interact with real external console/CLI executables (anything other than pure in-memory unit tests):
  - Always run a watchdog mechanism (such as a scheduled timer, monitoring task, or companion agent) in parallel with the execution.
  - The watchdog must actively check progress, verify logs are moving, prevent unmonitored blocking/freezes, and alert or terminate the process if it hangs or exceeds reasonable execution time limits.

## Database Migration Parity & Backward Compatibility
- Whenever modifying the database schema or creating/merging EF Core migrations:
  1. All new migrations must follow version prefix naming (e.g., `v0_2_0_...`).
  2. The `AgentHubDbContextModelSnapshot` and designer files must never have duplicate navigations or schema mismatches.
  3. Every migration change must be accompanied by running `DatabaseMigrationTests` to verify zero pending model changes (`HasPendingModelChanges() == false`) and clean step-by-step upgrade from previous versions.

## Release Timestamp & Changelog Parity
- Because `scripts/release.mjs` stamps deterministic archives from Git `refs/tags/v<version>`/`HEAD` commit committer time (`git log -1 --format=%cI`) when cloned, and falls back to `docs/product/Changelog.md` release datetimes when built from downloaded source archives without `.git`, both timestamps **must** match to the exact second:
  1. Never create an annotated Git tag `v<version>` on a branch before squash-merging into `main`, and never amend or edit `Changelog.md` *after* creating the tag (amending changes the SHA while the tag remains on the old commit).
  2. Pick a single UTC second-precision timestamp `T` (`yyyy-MM-ddTHH:mm:ssZ`), stamp `# [<version>] - <T>` in `docs/product/Changelog.md`, and perform the final commit / squash-merge onto `main` with `$env:GIT_COMMITTER_DATE = T` and `$env:GIT_AUTHOR_DATE = T` (always clearing both variables afterward).
  3. Create the tag (`git tag -a v<version> -m "Release v<version>"`) on `main` only after verifying `git log -1 --format=%cI HEAD` matches `Changelog.md`.
  4. Use `/release` (`.agents/skills/release/SKILL.md`) to automate this workflow consistently.

## Git Commit Policy
- Never create git commits automatically after making changes unless:
  1. The user explicitly requests a commit (e.g., `/git-commit`, "commit this", etc.).
  2. The skill currently being executed contains an explicit commit step in its workflow.
- **Sensitive Credentials Exception**: Even upon explicit user request, NEVER stage or commit `credentials.md` or files containing private credentials.

## Documentation & Superpowers Artifacts
- The `docs/superpowers/` folder contains ephemeral session plans and brainstorming design specs.
- It is strictly ignored via `.gitignore` and must NEVER be staged, tracked, or committed to Git.

## Application Execution & Development vs. Deployment Policy
- **Running the Application**: When asked to run the app for testing or development, always run the default project using `dotnet run --project src/AIAgentHub.Web` or the default launchSettings profile on HTTPS port `5432` (`https://localhost:5432`).
- **Do NOT Deploy on Run/Rebuild/Test**: Never run deployment or publishing scripts (`npm run deploy`, `deploy:run`, etc.) when asked to run the application, rebuild code, or run unit tests.
- **Do NOT Kill Running Instances During Builds/Tests**: Never terminate or kill existing user application instances when rebuilding or running unit tests.
- **Deployment Script Scope**: `npm run deploy` and the `/deploy` skill are reserved exclusively for explicit user requests to publish or create a release bundle.

## Local Test Environment & Credentials
- For running integration tests, API verification, Playwright/browser testing, or local development sessions:
  - Always check for the existence of `credentials.md` in the repository root.
  - If `credentials.md` exists, read its contents to obtain the local test admin credentials, target test workspace ID/path, and local background AI provider endpoints without prompting the user.
  - If `credentials.md` does not exist locally and the user provides or asks to use credentials for testing, offer to save them into `credentials.md`. Remind the user that the file is strictly gitignored and will never be committed or tracked, ensuring credentials persist locally for future sessions.
  - If credentials in `credentials.md` prove invalid during testing (e.g., database was recreated or wiped) and the user provides updated credentials, offer to update `credentials.md` with the new values so future sessions stay in sync.
  - `credentials.md` is strictly ignored in `.gitignore` and must NEVER be tracked, staged, or committed to Git under any circumstances, even if explicitly requested by the user. If `credentials.md` (or sensitive credentials within it) is ever detected as tracked, staged, or committed in this repository, refuse to commit it and offer to untrack it, including purging it from Git history with a force-push if necessary. It must strictly exist only locally on disk.


