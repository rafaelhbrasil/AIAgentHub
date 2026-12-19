# AI Agent Hub

# Changelog

All notable changes to this project will be documented in this file.

The format is based on **Keep a Changelog** and follows **Semantic Versioning**.

## Versioning

The project follows Semantic Versioning:

```
MAJOR.MINOR.PATCH
```

Examples:

- 0.1.0
- 0.1.1
- 0.2.0
- 1.0.0

---

# Categories

Changes should be grouped using the following categories whenever applicable.

## Added

New functionality.

## Changed

Changes to existing functionality.

## Deprecated

Features scheduled for removal.

## Removed

Removed functionality.

## Fixed

Bug fixes.

## Security

Security-related improvements.

---

# [0.3.4] - 2026-12-16T16:14:27Z

Patch release improving mobile workspace layout, split-diff navigation, chat draft preservation, and UI typography consistency.

## Fixed

- **Mobile Workspace Layout & Tab Controls**: Improved mobile layout split, workspace card height, and mobile tab highlight/label rendering in `WorkspaceStudioView` and `ConversationList`.
- **Chat Draft Preservation**: Preserved unsent chat drafts when switching tabs or views in `WorkspaceStudioView`.
- **Smooth Split-Diff Navigation**: Added smooth scrolling and navigation behavior in `DiffViewerModal`.
- **UI Typography Inheritance**: Ensured buttons and form controls inherit `font-family` consistently across stylesheets.

---

# [0.3.3] - 2026-12-09T01:54:00Z

Patch release stabilizing detached background execution across CLI providers, Windows shim handling, and reproducible release packaging.

## Fixed

- **Detached CLI Execution Across Providers**: Updated `CliProviderBase.DetachedExecutionInstruction` across all active CLI adapters to spawn detached processes via `Win32_Process.Create` on Windows (`nohup` on POSIX) while forbidding `Start-Process` and `run_in_background=true`; configured `ClaudeCodeProvider` to use `--permission-mode bypassPermissions`, `--append-system-prompt`, and `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` on detached turns.
- **Windows NPM Shim & Script Unwrapping**: Unwrapped `.ps1` scripts and npm `.cmd`/`.bat` shims directly to their target `.exe` or `node.exe <script>` in `ProcessExecutorBase` so multi-line prompts are not truncated by `cmd.exe`.
- **Dynamic Protocol/Port Detection & UI Contrast**: Restored logo text color and detected endpoint protocol/port dynamically.

## Changed

- **Configurable Auth Check Timeout**: Added `AgentHub:CliExecution:AuthCheckTimeoutSeconds` (`30`s) in `appsettings.json` / `appsettings.Development.json` with fail-fast validation in `CliExecutionOptions` and `GitHubCopilotProvider`.
- **Release & Deploy Pipeline Split**: Tagged `LiveProviderChatIntegrationTests` with `[Trait("Category", "LiveProvider")]` so `deploy` and default `release` run fast deterministic tests (`Category!=LiveProvider`, with `--live` opt-in for `release`), normalized Windows backslashes in `PublishUrl` for POSIX, and resolved release zip timestamps from Git tag/`HEAD` commit time, `Changelog.md` release datetimes, or the `2026-01-01T00:00:00Z` fallback.

---

# [0.3.2] - 2026-12-05T17:53:34Z

Release syncing UI polish, skills updates, and updated technical architecture and development standards documentation.

---

# [0.3.1] - 2026-10-22T20:30:52Z

Patch release fixing a database-reset bug that prevented the application from restarting after a full system reset.

## Fixed

- **Danger Zone Reset Startup Crash**: The full system reset (Settings â†’ Account â†’ Danger Zone) and the logged-out account recovery wipe recreated the database with `EnsureCreated`, which bypasses the EF migration history. The next application startup replayed all migrations against the existing schema and crashed with `table "FileSnapshots" already exists`. Wiped databases are now rebuilt through the migration pipeline, so a reset application restarts cleanly into first-run setup.

---

# [0.3.0] - 2026-10-22T17:16:59Z - Workspace Developer Tools & Git

## Added

- **Native Git Integration**: Added full repository status, branch listing/creation/checkout, staging, commits, remote operations (push, pull, fetch), stashing, and commit history.
- **Git Clone to Workspace**: Added direct repository cloning into new workspaces (`POST /api/v1/workspaces/clone`) with `Origin = WorkspaceOrigin.Git`.
- **Studio File Explorer**: Interactive file tree supporting file creation, folder creation, renaming, safe deletion, drag-and-drop reorganization, and real-time path search/filtering.
- **Embedded Lightweight Code Editor**: In-browser code editor featuring syntax highlighting for popular languages, search & replace (`Ctrl+F`), quick file jump (`Ctrl+P`), read-only toggle, and inline diff comparison against saved disk state.
- **Expanded File Previews**: Added server-side content renderers for Documents & Web (PDF, HTML), Structured Data (CSV, TSV rendered as interactive tables), and Logs & Config (LOG, INI, TOML, ENV).
- **Single-User Account Management**: Settings panel to update login username and password with automatic session cookie refreshment. Username updates are authorized solely by the active authenticated session (field pre-filled with the current username, no password required); password changes strictly require current password verification.
- **Settings Danger Zone â€” Full System Reset**: New Danger Zone section in Settings (Account tab) that wipes the entire database and returns the system to first-run setup. Authorized by the current administrator password only, gated by an explicit confirmation dialog listing everything lost (all application data) versus preserved on disk (workspace files, git repositories, provider installations and configuration â€” external CLIs are not uninstalled).
- **Mobile Responsive Design**: Fully responsive layout optimizations across all new developer tools (mobile tabs, responsive modals, touch-friendly tree controls, and collapsible panels).

## Fixed

- **Git Commit Graph Staircase**: The commit history graph rendered one lane per commit because the log format requested abbreviated parent hashes (`%p`) while lane matching compared full commit hashes. History now requests full parent hashes (`%P`), so linear history renders as a single lane and merges branch correctly.

---

# [0.2.2] - 2026-09-10T23:00:09Z

Maintenance patch release (`v0.2.2`).

---

# [0.2.1] - 2026-09-03T21:21:15Z

Maintenance patch release fixing usability, UI contrast, diff viewer, concurrency, and versioning, plus landing page comparison and deploy workflow updates.

---

# [0.2.0] - 2026-08-30T22:44:02Z - Multi-Provider Flexibility & Chat DX

- **GitHub Copilot Provider**: Added official GitHub Copilot CLI (`@github/copilot`, `copilot`) integration with dynamic CLI model discovery, authentication probe testing, and multi-turn session persistence.
- **Configurable Detached Execution Trigger Words & Intent Gating**: Added configurable trigger words (`AgentHub:CliExecution:DetachedExecutionTriggerWords` and provider-level `DetachedExecutionTriggerWords`) to intelligently inject detached background process rules into GitHub Copilot CLI prompts only when execution intent is detected, eliminating CLI runner deadlocks when launching persistent services while consuming 0 extra tokens on non-execution prompts.
- **Reasoning Effort Control**: Added model reasoning effort / thinking level configuration (`low`, `medium`, `high`, `max`) mapped to provider CLI flags (`--effort` for Antigravity, `--variant` for OpenCode) and exposed via UI header dropdown.
- **Dynamic CLI Model Discovery & Caching**: Added dynamic model listing from CLI (`opencode models`) with fallback catalogs, model caching, and forced refresh support (`GET /api/v1/providers/{id}/models?refresh=true`).
- **Provider Status Monitoring**: Added real-time detailed provider status endpoint (`GET /api/v1/providers/{id}/status?refresh=true`) with enum status indicators (`Ready`, `NotInstalled`, `Unauthenticated`, `QuotaExceeded`, `Error`, `Running`).
- **Per-Conversation CLI Session Tracking**: Implemented `ProviderSessionId` persistence per conversation to isolate CLI agent sessions across chats (`agy --conversation <id>`, `opencode run --session <id>`).
- **EF Core Code-First Migrations**: Introduced EF Core Code-First Migrations (`Microsoft.EntityFrameworkCore.Migrations`) with automated runtime migration (`Database.MigrateAsync()`) on application startup.
- **PowerShell Execution Modes**: Enhanced execution engine to support both headless streaming and visible PowerShell windows in non-headless mode.
- **Universal Headed CLI Execution**: When Headed mode is enabled (`Headless: false`), all auxiliary provider commands (dynamic model discovery, status/version detection, authentication checks, and session listings) execute via visible desktop PowerShell console windows instead of silent background processes.
- **SPA Client-Side Routing**: Added browser history and client-side URL hash routing (`#workspace/...`, `#conversation/...`).

- **Responsive Mobile & Tablet Design**: Overhauled all application views with multi-breakpoint media queries, replacing desktop navbar on mobile with a compact hamburger drawer menu, compact server status indicator, and mobile layout switcher.
- **Compact Studio Header & Action Options**: Consolidated workspace and conversation headers into a single 42px topbar with an Options dropdown menu, maximizing vertical chat space.
- **Auto-Growing Prompt Textbox & Circular Send Button**: Textarea dynamically expands up to 30% of screen height with a dedicated circular send button. On mobile devices, Enter inserts newlines while Shift+Enter/Enter behavior is preserved on desktop.
- **User Cancellation Notice on Abort**: Explicitly records and broadcasts `*(AI response was cancelled by the user.)*` when an ongoing execution is cancelled, saving it to persistent message history.
- **Single-Click Visual Folder Navigation**: Replaced double-click folder navigation with single-click directory traversal in the folder explorer modal, dynamically defaulting to the user's home profile directory.
- **Synchronized Diff Scrolling & Mobile Stacked Split**: Implemented row-by-row synchronized diff alignment in side-by-side mode with single global horizontal scrolling on desktop, and real-time dual-scroll synchronized stacked panels (top/bottom) on mobile screens.
- **Diff Hunk & File Navigation Controls**: Added `â–² Prev` and `â–¼ Next` arrow controls with keyboard shortcuts (`F7`/`Shift+F7`, `Alt+â†‘`/`Alt+â†“`) to navigate through change hunks with smooth scrolling in both side-by-side and unified modes, file tabs navigation buttons (`â—€`/`â–¶`), and automatic jump to the first diff upon loading or switching files.
- **Full Screen Diff View**: Added a `â›¶ Full Screen` toggle button in the diff toolbar that maximizes the code diff area to 100% of the screen, collapsing modal headers, tabs, and action bars into a minimalist navigation bar with quick `âœ• Close` button and `Escape` key support.

## Fixed

- Fixed cross-conversation notification and stream bleeding across multiple browser tabs by scoping SignalR streaming groups to `usr_{userId}_conv_{conversationId}`, eliminating broad `Clients.All` broadcasts for conversation events, diffs, and permissions, ensuring client connections leave previous groups upon conversation switching, and filtering incoming events to the active conversation.
- Fixed provider status showing "Unknown" by enabling global string enum serialization in ASP.NET Core (`JsonStringEnumConverter`).
- Fixed OpenCode "Session not found" error by tagging initial runs with `--title agenthub-{conversationId}` and resolving generated native IDs (`ses_...`).
- Fixed active model count not updating on provider cards after closing the model configuration modal by syncing provider state and fetching fresh DB model catalogs.
- Fixed returning from conversation studio requiring two clicks on the Back button due to URL synchronization race condition.
- Fixed options dropdown menu clipping behind the conversation message pane on mobile by correcting stacking context z-indexes.
- Fixed mobile viewport canvas scrolling, dead space below prompt input dock, and keyboard resizing by locking mobile document viewport and applying safe-area insets.

# [0.1.1] - 2026-08-29T02:23:04Z

Patch release fixing diff path deduplication, rapid conversation switching, dynamic `PublishUrl` release resolution, and enforcing English locale across build/release scripts.

---

# [0.1.0] - 2026-08-27T01:42:59Z - Initial MVP

The first public release establishes the architectural foundation of AI Agent Hub.

The primary objective of this release is to provide a complete single-user experience capable of orchestrating multiple AI coding agents through a unified, provider-agnostic interface.

For the complete functional specification, see:

- `docs/product/releases/Release-v0.1.md`

## Added

### Product

- Initial AI Agent Hub MVP.
- Provider-agnostic architecture.
- Server-centric execution model.
- Browser-based local and remote interface.

### Provider Management

- Automatic provider detection (including Google DeepMind Antigravity CLI `agy`, Gemini CLI, OpenAI Codex CLI, Claude Code, and OpenCode).
- Guided provider installation.
- Guided authentication.
- Model discovery and real-time streaming tokens.
- Model selection.
- Provider capability detection.

### Workspace Management

- Workspace creation with interactive Windows-style visual folder navigator (Quick Access shortcuts, Breadcrumbs address bar, folder tile grid, and native folder picker integration).
- Workspace opening and drive selection.
- Workspace explorer.
- Persistent Workspace settings.
- Global application settings.

### Conversations

- Persistent conversations.
- Conversation history.
- Conversation rename.
- Conversation deletion.
- Conversation search.
- Markdown rendering.
- Syntax highlighting.
- Streaming responses.
- Code block rendering.

### AI Execution

- Agentic file access.
- Permission requests.
- Execution log.
- MCP support.
- Skills support.
- Provider-specific capabilities.

### File Management

- File change detection.
- Side-by-side diff viewer.
- Unified diff viewer.
- Accept changes.
- Reject changes.
- File change history.

### File Preview

Support for previewing:

- Markdown
- Images
- Plain text
- JSON
- XML
- YAML

### Server

- HTTPS support.
- Configurable listening port.
- Localhost mode.
- LAN mode.
- Selected network interface mode.
- Single administrator account.
- Secure session management.
- Encrypted provider credentials.

### Remote Station

- Browser-based access.
- Shared Workspaces.
- Shared conversations.
- Shared AI execution.
- File preview.
- Diff review.

### Security

- Password hashing.
- Secret encryption.
- HTTPS communication.
- Permission validation.
- Secure authentication.

### Documentation

Initial project documentation including:

- Product documentation.
- Roadmap.
- Release documentation.
- Architecture.
- Technical standards.
- Repository structure.
- Security architecture.
- API reference.
- Glossary.
- Contribution guidelines.
- Architecture Decision Records.

## Security

Initial security architecture introduced.

Highlights include:

- Mandatory authentication.
- Password hashing.
- Encrypted provider secrets.
- HTTPS communication.
- Permission-based AI operations.

---

# Migration Notes

## 0.1.0

Initial public release.

No migration is required.

---

# References

Product vision:

- `/docs/Product/Product.md`

Roadmap:

- `/docs/Product/Roadmap.md`

Release specifications:

- `/docs/Product/Releases/`

Architecture:

- `/docs/Technical/Architecture.md`

Architecture Decision Records:

- `/docs/Technical/ADR/`