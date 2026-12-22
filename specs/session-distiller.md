# Session Distiller: /distill

## Goal

Turn selected conversations into durable, reviewed knowledge. A good distillation is useful months later, without the original task. For continuing unfinished work, use [Session Handoff](./session-handoff.md).

## Behavior

1. `/distill` opens a searchable session picker with the current session checked. Show title, project, date and selection count. Allow selection across projects. Search and filtering preserve selections.
2. On confirmation, read only the selected histories. Identify recurring workflows, explicit preferences, decisions and corrections. Compare candidates with relevant existing notes, instructions and skills before proposing edits. Show which sessions were unavailable or only partially readable. Never silently substitute unrelated sessions.
3. Present one independently selectable diff per proposed change. Show the destination, scope, reason and source session links. Group by destination, support inspecting full context and start with nothing checked. A correction shows what it replaces. Conflicting evidence without a clear correction is a question for review, not a guessed rule.
4. Apply only checked changes on explicit confirmation. Combine accepted edits to the same file against the reviewed version. If a target changed, keep it intact and offer a refreshed diff. Report applied, skipped and failed changes individually. Cancel before applying writes nothing.

## Where knowledge belongs

- Personal preferences and decisions → global [memory](./tui-memory-manager.md). Project-specific facts → that project's memory, even when the command runs elsewhere.
- Rules for all contributors → the relevant project's `AGENTS.md`. Never turn a personal preference into a shared rule by default.
- Repeatable procedure → improve an existing skill or propose a new one. Resolve Skillshare-managed skills to their editable source. Show any required sync step. If ownership is unclear, leave the suggestion unapplied.

Exclude credentials, temporary progress, raw transcripts and unsupported inferences. Merge duplicates across sessions. A single explicit correction can outweigh repeated older evidence. If nothing is worth saving, say so and exit.

## Integration

Use a skill for extraction and placement guidance, with TUI support for session selection and diff review. Keep review state outside the source conversations. Reuse the existing memory workspace. This command runs on demand; automatic home-memory maintenance is independent.

## Acceptance checks

- Select two projects with overlapping guidance. One shared preference produces one proposal; each project decision targets its own project.
- Approve one of two edits to the same note. Only that edit lands. Run again and verify it is not proposed twice.
- Review a new skill, a correction and a project rule. Cancel and verify no destination changed.
- Modify a note externally during review. Applying reports the conflict and preserves the external edit.
