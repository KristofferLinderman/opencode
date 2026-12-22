# TUI: Context Inspector — /context

## Goal

Explain what occupied the model's context for a specific request, how much space each part used and which numbers are estimates. This is a read-only inspector, not a way to remove messages or edit instructions.

## View

`/context` opens a full-screen view for the active session. Identify the model, request time and snapshot status. Default to the latest completed main-session model request. If a newer request is running or the draft has changed, make clear what the snapshot excludes. Escape returns to the same conversation position and draft.

Show the model context limit, input usage, utilization and remaining capacity where known. Show any known output reservation separately. Below the summary, show expandable categories with counts and shares of input. Drill into individual items to inspect actual model-visible content, its source when known and its estimated size. Keep long results collapsed until opened. Narrow terminals switch from split view to list/detail navigation.

## What counts

- System and project instructions, including applicable instruction files.
- Skill catalog descriptions and loaded skill bodies, distinguished from skills merely installed.
- Tool definitions and schemas, including exposed MCP tools.
- User and assistant messages, tool calls, results, attachments and compaction summaries actually included in the request.

Use the assembled request after filtering, truncation and compaction. Attribute each fragment once: a skill body returned by a tool is not also counted as a second tool result. Exclude discarded history, unsent drafts, separate title requests and child sessions unless their output was actually included. Show only accessible content; never expose credentials, transport headers or hidden provider reasoning.

## Accuracy and availability

Prefer provider-reported input usage for the same request. Normalize cache accounting without double-counting cached tokens. Never sum usage across requests. Label estimates explicitly, including the tokenizer or fallback method. Category percentages use the estimated breakdown total; utilization uses the model limit. Explain differences rather than forcing estimates to match measured totals.

Capture available request details at the model boundary without persisting a second transcript. If exact content is unavailable after restart or for a provider, mark it unavailable. A reconstructed preview must be labeled as such. Missing counts are unknown, not zero. Opening the inspector must not invoke a model or change subsequent context.

## Acceptance checks

- Compare a known outgoing request with the inspector: one loaded skill, one catalog-only skill, one tool schema and a truncated result. Match the included text and count each fragment once.
- After compaction, show the summary and retained messages, excluding replaced history. A later title refresh does not replace the snapshot.
- Exercise cached input, missing usage, unknown model limit and unavailable attachment size. Check labels, denominators and absence of misleading totals.
- Open before the first request and after restart. Show an honest empty or partial state. Close and verify draft and scroll position survive.
