export * as ContextSnapshot from "./context-snapshot.js"
import { redactExcerpt } from "@opencode/util/redact-excerpt"
import type { TextRequest, ToolEntry } from "@opencode/ai/effect"
import type { SessionContextUsage } from "@opencode/schema/session-context-usage"

// Keep recent completed requests only, never provider metadata, credentials or binary media.
const recent = new Map<string, SessionContextUsage.Snapshot>()
export const get = (id: string) => recent.get(id) ?? null

export function capture(
  id: string,
  request: Pick<TextRequest, "system" | "messages" | "tools">,
  info: Omit<SessionContextUsage.Snapshot, "parts">,
) {
  const parts: SessionContextUsage.Snapshot["parts"][number][] = []
  const add = (group: string, label: string, text?: string) => {
    const safe = text === undefined ? undefined : redactExcerpt(text)
    parts.push({ group, label, text: safe, tokens: text === undefined ? undefined : Math.ceil(text.length / 4) })
  }
  const tool = (entry: ToolEntry, prefix = "") => {
    const name = prefix + entry.name
    if (entry.type === "tool")
      return add(
        "Tools",
        name,
        JSON.stringify({ description: entry.description, inputSchema: entry.inputSchema }, null, 2),
      )
    if (entry.description) add("Tools", name, entry.description)
    entry.tools.forEach((child) => tool(child, name + "."))
  }
  const textPart = (role: string, text: string) => {
    const label = redactExcerpt(text.trim().split("\n", 1)[0] ?? role).slice(0, 72)
    const group = text.startsWith("<conversation-checkpoint>")
      ? "Compaction"
      : /<available_skills>|^skills provide/i.test(text)
        ? "Skill catalog"
        : /<skill_content/.test(text)
          ? "Loaded skills"
          : /^(Instructions from:|# AGENTS\.md)/i.test(text)
            ? "Instructions"
            : role
    add(group, label, text)
  }
  request.system.forEach((part) =>
    part.text.split(/\n\n(?=Instructions from: )/).forEach((block) => textPart("System", block)),
  )
  request.tools.forEach((entry) => tool(entry))
  for (const message of request.messages) {
    for (const part of message.content) {
      if (part.type === "text") textPart(message.role, part.text)
      if (part.type === "media") add("Attachments", part.media.mediaType)
      if (part.type === "compaction") add("Compaction", "Summary", part.text ?? undefined)
      if (part.type === "tool-call") add("Tool calls", part.name, JSON.stringify(part.input))
      if (part.type === "tool-result") {
        const result = part.result
        const text =
          result.type === "content"
            ? result.value.map((x) => (x.type === "text" ? x.text : `[${x.mime}]`)).join("\n")
            : typeof result.value === "string"
              ? result.value
              : JSON.stringify(result.value)
        add(part.name === "skill" ? "Loaded skills" : "Tool results", part.name, text)
      }
    }
  }
  recent.delete(id)
  recent.set(id, { ...info, parts })
  if (recent.size > 12) recent.delete(recent.keys().next().value ?? "")
}
