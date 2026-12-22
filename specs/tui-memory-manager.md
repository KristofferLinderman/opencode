# TUI: Memory Manager — /memories

## Goal

Give Kristoffer a direct way to see and correct what OpenCode remembers across conversations. Manage the same files used by the experimental `home_memory` plugin and [Session Distiller](./session-distiller.md). No separate database or model request is needed.

## Browse and search

`/memories` opens a full-screen browser rooted at the active OpenCode data directory's personal memory folder. Group notes outside the projects subtree under **Global** and group project notes by their actual project folder. Preserve nested folders. Show each note's title or filename, location, last modified time and rendered Markdown preview. On narrow terminals, open the preview as a separate detail view.

Search filenames and contents with fuzzy matching. Show matching excerpts and retain the query when opening and closing a result. Offer a current-project filter with the resolved folder visible. Some folder names differ from repository names: when the mapping is ambiguous, let Kristoffer choose the folder rather than guessing. Clearing the filter restores all projects.

## Manage

- **New:** choose global or project scope, destination and name. Start an editable Markdown draft. Create the file only on save.
- **Edit:** edit the raw Markdown in the TUI or open the configured external editor. Refresh the preview and search results after saving or returning.
- **Rename / move:** show the destination, including any scope change. Preserve file contents and reject collisions.
- **Delete:** confirm the exact note and scope before deleting. Cancel leaves it intact. After deletion, focus the next available note or the empty list.
- **Exit:** preserve the original session draft and scroll position. Offer save, discard or return to editing when leaving a dirty draft.

## Storage and concurrent changes

Use the existing local memory root. Do not expose sibling documents, scripts or skills. Reject paths and symlinks escaping the root. When the workspace is unavailable, explain why rather than creating a parallel store.

Home-memory maintenance and external editors can change notes while the browser is open. Refresh on return to the view. Before overwriting, moving or deleting, check that the reviewed file is still current. If it changed or disappeared, preserve unsaved text and offer comparison or reload. Surface write failures without discarding the draft.

## Scope

The first version manages current files. Revision history, maintenance controls, conflict audits and explicit injection into a prompt are follow-ups. A modification timestamp alone cannot identify who changed a file or recover previous contents.

## Acceptance checks

- Find nested global and project notes by content, including identical filenames in two projects. Filter to a project whose folder differs from the repository name.
- Create, edit, externally edit, rename, move and delete a note. Verify the underlying files and search results after reopening.
- Exercise cancelled deletion, destination collision, escaping symlink, read-only file and concurrent maintenance. No unintended write or lost draft.
- Verify empty, unavailable and narrow-screen states. Opening a note never adds it to the conversation.
