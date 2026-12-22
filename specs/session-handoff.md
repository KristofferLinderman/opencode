# Session Handoff: /handoff

## Goal

Continue a chosen part of a conversation with fresh model context. Keep the original session available and the working files in place. Unlike [Session Distiller](./session-distiller.md), this produces a draft for one task, not permanent knowledge.

## Behavior

`/handoff` prepares a continuation of the current objective. Optional trailing text narrows the scope. For example, `/handoff Focus only on timestamp selection` carries forward the selection bug and omits unrelated model picker work.

Generate a concise, editable first prompt with:

- Objective, scope and constraints.
- Decisions and why they matter.
- Relevant files, working state and verification results. Distinguish observed facts from assumptions and unverified work.
- Failed approaches and why they failed.
- Open questions and the next concrete step.
- A link or session ID for retrieving missing details on demand.

Omit empty sections, unrelated discussion and raw logs. The reference does not import history. The destination starts with normal project instructions and the reviewed prompt. Never enqueue the prompt automatically.

## Destination

Expose **Handoff destination** in TUI settings. Persist the choice across launches.

- **New Herdr pane** (default): open the fresh session in a sibling pane. Leave the source pane on the original session.
- **Same pane**: switch to the fresh session. The source remains accessible through session history.

Use the source location, including its worktree. No checkout, reset, commit or file copying. Both sessions share working files. Target the exact new session ID; never use the most recently active session as a proxy.

## Review and failure

Open the draft in the destination composer, focused for editing. Kristoffer can edit, discard or send it normally. Preserve any unsent source draft. Cancelling generation leaves the source active. If Herdr is unavailable or pane creation fails, offer same-pane review or cancellation. Keep the generated draft available for retry and reuse any destination already created. Never send text into an unidentified pane.

## Acceptance checks

- Hand off one of two intertwined topics. Verify relevant constraints and failed attempts survive while unrelated history stays behind.
- Test both destinations in a dirty worktree. Verify a new session ID, identical working directory, unchanged files and no destination model call before submission.
- Edit the draft before sending. Only the edited prompt is submitted. The source link resolves to the original session.
- Try outside Herdr, cancel the fallback and verify the source conversation and its draft remain available.
