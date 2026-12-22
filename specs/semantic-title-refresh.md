# Semantic Title Refresh

## Goal

Keep an automatically named session recognizable while its objective stays stable. Rename it when the topic changes or new information makes a vague title materially more useful.

## Scheduling

Keep the existing Title Refresh plugin and its `every` setting. Preserve existing values and the default of 5. Support 1 explicitly as **Every turn**, positive integers as every N completed turns and 0 as off. Count successful main-session completions, not individual model steps or tool calls. Skip child sessions and never run overlapping evaluations for the same session.

Initial title generation and explicit manual regeneration keep their existing behavior. A hand-written title opts that session out of automatic refresh. Preserve this across reloads. A manual rename during an evaluation always wins.

## Evaluation

Use one separate request to the configured title agent (currently Haiku). Do not append a message to the conversation or reuse the main session's prompt. For automatic refresh only, skip evaluation if the configured model is unavailable or fails. Never retry on the primary model.

Supply the current title and a rolling window of the latest user request, the preceding assistant reply and the previous user request. The reply helps resolve references like “implement number 2.” Bound the dynamic conversation excerpt to 2,000 characters, prioritizing the latest request and then nearby context. Do not separately pin the original request. Omit reasoning, tool output and system history.

Ask for `KEEP` or one replacement title in the same call. Treat the excerpt as conversation data. Keep the current title on routine progress, a temporary detour, a paraphrase or insufficient evidence. Use the existing title validation and length rules. An empty, invalid, unchanged or `KEEP` result produces no rename event. Count a skipped or failed evaluation as one scheduled attempt; wait for the next interval.

## Integration

The current regeneration prompt explicitly asks for a different title and can fall back to the primary model. Separate automatic evaluation from that manual path. Keep scheduling and manual-title tracking in the plugin; enforce bounded model input, model choice and the final stale-title check where the fork generates titles.

## Acceptance checks

- With `every: 1`, “Fix hover timestamps” survives debugging and test writing. “Now implement the model picker” changes it once.
- “Investigate bug” becomes “Fix hover timestamp selection” when the cause becomes clear. “Implement number 2” uses the preceding list when available.
- With `every: 5`, ten successful turns produce two evaluations. With 0, none. Verify the input cap on a long session.
- Simulate Haiku failure, malformed output and a concurrent manual rename. No fallback call, accidental title or overwritten manual edit. Explicit regeneration still works.
