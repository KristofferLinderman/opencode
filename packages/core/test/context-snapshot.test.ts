import { expect, test } from "bun:test"
import { Message, SystemPart } from "@opencode/ai/effect"
import { ContextSnapshot } from "@opencode/core/session/context-snapshot"

test("inspect only model-visible content, hiding credentials, reasoning and native metadata", () => {
  const id = "ses_inspect"
  const info = { time: 1, model: "demo", input: 123 }
  ContextSnapshot.capture(
    id,
    {
      system: [SystemPart.make("Instructions from: AGENTS.md\nAuthorization: Bearer should-be-hidden")],
      tools: [],
      messages: [
        Message.user("<conversation-checkpoint>earlier work</conversation-checkpoint>"),
        Message.user('<skill_content name="demo">guide</skill_content>'),
        Message.make({
          role: "assistant",
          content: [
            { type: "reasoning", text: "private" },
            { type: "text", text: "answer" },
          ],
        }),
      ],
    },
    info,
  )
  const snapshot = ContextSnapshot.get(id)
  expect(snapshot?.parts.map((p) => p.group)).toEqual(["Instructions", "Compaction", "Loaded skills", "assistant"])
  expect(snapshot?.input).toBe(123)
  expect(JSON.stringify(snapshot)).not.toContain("should-be-hidden")
  expect(JSON.stringify(snapshot)).not.toContain("private")
  ContextSnapshot.capture(id, { system: [], tools: [], messages: [Message.user("next")] }, { time: 2, model: "demo" })
  expect(ContextSnapshot.get(id)?.parts.map((p) => p.text)).toEqual(["next"])
})
