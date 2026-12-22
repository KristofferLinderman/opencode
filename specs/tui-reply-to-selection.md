# TUI: Reply to Selection

## Goal

Respond to a specific passage in an assistant answer without copying, pasting or describing where it appeared. Compose several quotes and replies in one ordinary prompt.

## Interaction

- When a nonblank selection within an assistant response settles, show a floating **Reply** action beside it with the configured shortcut. Register a rebindable command in the existing keymap. Choose an unused default after checking terminal and editor conflicts.
- Mouse and keyboard invoke the same action. Capture the selection before focus changes or the generic selection handler clears it. Render the action outside text layout, clamped to the viewport, without covering the selection or intercepting the drag.
- Dismiss on Escape, selection loss or session change. Ignore selections in the composer, tool chrome, unrelated UI or across messages. Preserve normal copy, copy-on-select, multi-click selection and scrolling.
- Insert at the saved composer cursor, keeping text and attachments on either side. Move focus to the composer on an empty line after the quote. Clear the consumed selection. Never send automatically. If insertion is unavailable, preserve the draft and selection.

## Text contract

Use only the selected plain text, with logical line breaks rather than terminal soft wraps. Prefix each nonempty line with `> ` and each blank line with `>`. Separate the quote from adjacent draft paragraphs with blank lines. Preserve indentation and Unicode. Add no author, timestamp, surrounding message, hidden attachment or reference.

The result is ordinary editable Markdown. Each invocation inserts a separate block. One undo removes one insertion. Reply does not depend on clipboard access or perform an additional clipboard write.

Example after quoting and answering two passages:

```markdown
> Keep the current title.

Only while the objective stays the same.

> Evaluate every five turns.

Make this configurable.
```

## Acceptance checks

- Quote a multiline selection containing a blank line and indented code via both entry points. Compare the resulting draft and submitted text.
- Quote twice into an existing draft with an attachment. Check cursor placement, undo and independent editing of both quotes.
- With copy-on-select on and off, verify shortcut dispatch, mouse release, double-click selection and Escape. Selecting alone never edits the draft.
- At narrow widths and near viewport edges, verify no reflow, no added soft-wrap newlines and no stale action after navigating away.
