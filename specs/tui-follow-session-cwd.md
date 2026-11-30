# TUI: process cwd follows the active session

## Problem

Moving a session (`session.move`) changes where OpenCode runs tools, but the TUI process keeps its launch working directory. Terminal workspace managers that read the foreground process cwd (Herdr: `foreground_cwd`) keep showing the old folder, so the Herdr space stays named after it (e.g. "Master" after moving to `.worktrees/reporting-frontend-ts`). Today the only fix is quitting and running `opencode --continue` from the new folder.

## Goal

The TUI process's OS working directory always matches the directory of the session Kristoffer is looking at, so Herdr (and similar tools) follow along without a restart.

## Context

- The TUI is a separate process from the background server. The server already `chdir`s to home (`packages/cli/src/server-process.ts`); only the TUI process matters.
- The TUI already handles `session.moved` for open tabs (`packages/tui/src/app.tsx`, `setOpenSessions` / `moveOpenSession`).
- Launch dir is set via `process.chdir(requestedDirectory)` in `packages/cli/src/commands/handlers/default.ts` and exposed as `paths.cwd` (`packages/tui/src/context/runtime.tsx`).

## Behavior

### When cwd changes
- Follow the **active session**: whenever the active session's `location.directory` differs from `process.cwd()`, chdir to it. Triggers include:
  - `session.moved` for the active session
  - switching OpenCode TUI session tabs
  - opening/navigating to a session (session list, `tui.session.select`, new session created in another folder)
- No active session (home screen, last tab closed): **keep the last cwd**. Do not revert to the launch dir.

### How
- `process.chdir(directory)` plus update `process.env.PWD` so children (external editor, shell tabs, plugin commands) inherit the new directory.
- OSC 7: Herdr 0.9.5 reads `foreground_cwd` from the process, so chdir alone fixes the reported problem. During implementation, verify empirically whether Herdr also honors OSC 7 (`\e]7;file://host/path\a`). Emit OSC 7 alongside chdir **only if Herdr uses it**; otherwise skip.
- No feature flag; ship always-on.

### Failure
- Directory missing (deleted worktree, location-missing screen) or chdir fails (EACCES, ENOENT, ENOTDIR): keep current cwd and show a **toast warning** that the terminal folder couldn't follow the session. Do not spam: one toast per (session, directory) failure, not per re-render/retry.

## What follows the new cwd

- **Follows new cwd**: runtime `process.cwd()` / `paths.cwd` readers — editor fallback directory (`context/editor.ts`), path formatting fallback, theme lookup (`context/theme.tsx` `scopes.directory`), project-local TUI plugins (`localPluginDirectories`, `plugin/context.tsx`), mini/run helpers.
- **Pinned to launch dir**: session tab persistence key (`context/session-tabs.tsx`, `tabs.scope = "cwd"`). Keyed on the launch directory for the process lifetime, otherwise a cross-folder tab switch would swap the whole saved tab set and the clicked tab's siblings would vanish. Split `paths.cwd` into a reactive current cwd and a fixed `launchCwd` (or equivalent) so this is explicit.

### Plugin + theme reload
- On cwd change, re-resolve project-local TUI plugins and theme for the new directory.
- **Background reload**: switch the tab immediately; swap plugins/theme when ready. Do not block the UI.
- Skip reload when the resolved plugin set and theme are identical to the current ones (common across worktrees of the same repo).
- Unload removed plugins cleanly (dispose slots, keymaps, event handlers) before loading new ones; a stale cwd change must not finish after a newer one (generation guard, like `LocationProvider.sync`).

## Edge cases
- Rapid tab switching: only the latest target applies (chdir is sync; plugin/theme reload must be cancellable/generation-guarded).
- Session moved while not active: no chdir until it becomes active (tab state already updated by existing `session.moved` handler).
- Same directory: no-op (no chdir, no reload, no toast).
- Relative paths: server locations are absolute; assert/resolve once at the boundary.
- `opencode --continue` from the old folder still works; tabs restore from that launch dir's key.

## Out of scope
- Server process cwd.
- Desktop/web app.
- Changing Herdr itself.

## Testing
- Unit/TUI test (see `tui-tests` skill): active session change → `process.cwd()` and `process.env.PWD` updated; home route keeps last cwd; missing dir → toast once, cwd unchanged; tab persistence key stays launch dir.
- Plugin reload: identical set → no reload; different set → old disposed, new loaded; superseded reload discarded.
- Manual: in Herdr, move a session to a worktree and confirm the space name follows; switch tabs across folders and confirm it tracks.
