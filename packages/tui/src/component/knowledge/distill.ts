/// <reference path="./markdown.d.ts" />
import { redactExcerpt } from "@opencode/util/redact-excerpt"
import path from "node:path"
import { realpath, readdir } from "node:fs/promises"
import type { OpenCodeClient, SessionInfo } from "@opencode/client"
import { Schema } from "effect"
import guide from "./session-distiller/SKILL.md" with { type: "text" }
import { change, notes, note, type Note } from "./files"

type Target = { root: string; name: string; original?: Note; scope: string }
const Output = Schema.fromJsonString(
  Schema.Struct({
    questions: Schema.Array(Schema.String),
    edits: Schema.Array(
      Schema.Struct({
        target: Schema.String,
        before: Schema.String,
        after: Schema.String,
        reason: Schema.String,
        sources: Schema.Array(Schema.String),
      }),
    ),
  }),
)
export type Proposal = { file: Target; before: string; after: string; reason: string; sources: readonly string[] }

export function mergeEdits(text: string, edits: Pick<Proposal, "before" | "after">[]) {
  const ranges = edits
    .map(({ before, after }) => {
      if (!before) return { start: text.length, end: text.length, after: (text ? "\n" : "") + after.trim() + "\n" }
      const start = text.indexOf(before)
      if (start < 0 || start !== text.lastIndexOf(before)) throw Error("Expected a unique match. Refresh the diff.")
      return { start, end: start + before.length, after }
    })
    .sort((a, b) => a.start - b.start)
  let result = ""
  let cursor = 0
  for (const range of ranges) {
    if (range.start < cursor) throw Error("Overlapping edits; select one")
    result += text.slice(cursor, range.start) + range.after
    cursor = range.end
  }
  return result + text.slice(cursor)
}

export async function apply(edits: Proposal[]) {
  return Promise.all(
    Array.from(
      Map.groupBy(edits, (e) => e.file),
      async ([file, changes]) => {
        const dest = path.join(file.root, file.name)
        try {
          const text = mergeEdits(file.original?.text ?? "", changes)
          await change(file.root, file.original, file.name, text)
          return `Applied ${changes.length}: ${dest}${file.scope === "Skillshare" ? " · skillshare sync" : ""}`
        } catch (error) {
          return `Failed ${changes.length}: ${dest} · ${String(error)}`
        }
      },
    ),
  )
}

export async function distill(
  api: OpenCodeClient,
  sessions: SessionInfo[],
  root: string,
  home: string,
  signal: AbortSignal,
) {
  const warnings: string[] = []
  const generate = async (prompt: string) =>
    (await api.experimental.generate.text({ model: sessions[0].model, prompt: redactExcerpt(prompt) }, { signal })).text
  const histories: { session: string; directory: string; findings: string[] }[] = []
  for (const session of sessions) {
    let cursor: string | undefined
    const lines: string[] = []
    do {
      const page = await api.message
        .list({ sessionID: session.id, order: "asc", limit: 100, cursor }, { signal })
        .catch((error) => {
          warnings.push(`${session.id}: ${lines.length ? "partial" : "unavailable"} · ${String(error)}`)
        })
      if (!page) break
      for (const m of page.data) {
        if (m.type === "user") lines.push("User: " + m.text)
        if (m.type === "assistant")
          lines.push("Assistant: " + m.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n"))
      }
      cursor = page.cursor.next ?? undefined
    } while (cursor)
    if (!lines.length) {
      warnings.push(session.id + ": no readable conversation text")
      continue
    }
    const text = lines.join("\n")
    const chunks = []
    for (let i = 0; i < text.length; i += 48000) {
      chunks.push(
        await generate(
          guide +
            "\nExtract concise candidate facts and workflows only. No edits yet. Conversation:\n" +
            text.slice(i, i + 48000),
        ),
      )
    }
    histories.push({ session: session.id, directory: session.location.directory, findings: chunks })
  }
  if (!histories.length) return { edits: [], warnings }
  const files = new Map<string, Target>()
  async function add(folder: string, name: string, scope: string) {
    const original = await note(folder, name)
    files.set(path.join(folder, name), { root: folder, name, original, scope })
  }
  await add(root, "user.md", "Global")
  const memory = await notes(root)
  for (const n of memory.filter((n) => !n.name.startsWith("projects/"))) await add(root, n.name, "Global")
  const projects = await api.project.list({}, { signal })
  for (const directory of new Set(histories.map((h) => h.directory))) {
    const folder = await realpath(directory).catch(() => undefined)
    if (!folder) {
      warnings.push("Project folder unavailable: " + directory)
      continue
    }
    const session = sessions.find((s) => s.location.directory === directory)
    const project = projects.find((p) => p.id === session?.projectID)
    const name = path.basename(project?.canonical || folder) || path.basename(folder)
    const aliases = [project?.name, name].filter((x): x is string => !!x && !x.includes("/"))
    const matching = Array.from(
      new Set(memory.filter((n) => n.name.startsWith("projects/")).map((n) => n.name.split("/")[1])),
    ).filter((f) => aliases.some((a) => f === a || f === a + "-fork"))
    const prefix = "projects/" + (matching.length === 1 ? matching[0] : name) + "/"
    const rules = await note(folder, "AGENTS.md").catch((error) => {
      warnings.push(String(error))
      return null
    })
    if (rules !== null)
      files.set(path.join(folder, "AGENTS.md"), { root: folder, name: "AGENTS.md", scope: directory, original: rules })
    if (matching.length > 1) {
      warnings.push("Ambiguous memory folder for " + directory + ": " + matching.join(", "))
      continue
    }
    await add(root, prefix + "decisions.md", directory)
    for (const n of memory.filter((n) => n.name.startsWith(prefix))) await add(root, n.name, directory)
  }
  const skills = path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "skillshare", "skills")
  const dirs = await readdir(skills, { withFileTypes: true }).catch(() => {
    warnings.push("Skillshare source unavailable; skill changes disabled.")
    return []
  })
  const findings = JSON.stringify(histories)
  const catalog = dirs.filter((d) => d.isDirectory()).map((d) => d.name)
  const selected = catalog.length
    ? await generate(
        `Select up to five relevant existing skills to check for updates. Return only names separated by commas. Catalog: ${catalog.join(",")}\nFindings: ${findings}`,
      )
    : ""
  for (const name of selected
    .split(",")
    .map((n) => n.trim())
    .filter((n) => catalog.includes(n))
    .slice(0, 5))
    await add(skills, name + "/SKILL.md", "Skillshare")
  const filesByID = Array.from(files.values())
  const response = await generate(`${guide}
Return JSON only: {"questions":[],"edits":[{"target":"0","before":"","after":"...","reason":"...","sources":["ses_..."]}]}. Use the destination index string, or new:skill-name for a new Skillshare skill. Empty edits if nothing useful. Skill catalog: ${catalog.join(",")}.
Findings: ${findings}
Destinations: ${JSON.stringify(filesByID.map((f, index) => ({ index, scope: f.scope, name: f.name, text: f.original?.text ?? "" })))}`)
  const result = Schema.decodeUnknownSync(Output)(response.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""))
  warnings.push(...result.questions)
  const edits: Proposal[] = []
  for (const proposed of result.edits) {
    const fresh = /^new:([a-z0-9][a-z0-9-]{0,62})$/.exec(proposed.target)?.[1]
    if (fresh && dirs.length && !catalog.includes(fresh) && !files.has(path.join(skills, fresh, "SKILL.md")))
      await add(skills, fresh + "/SKILL.md", "Skillshare")
    const file = fresh ? files.get(path.join(skills, fresh, "SKILL.md")) : filesByID[Number(proposed.target)]
    const sources = proposed.sources.filter((id) =>
      histories.some(
        (h) =>
          h.session === id && (file?.scope === "Global" || file?.scope === "Skillshare" || file?.scope === h.directory),
      ),
    )
    if (
      (!fresh && !/^\d+$/.test(proposed.target)) ||
      !file ||
      !sources.length ||
      sources.length !== proposed.sources.length
    ) {
      warnings.push("Unresolved destination or source: " + proposed.reason)
      continue
    }
    if (
      redactExcerpt(proposed.after) !== proposed.after ||
      proposed.after.includes("[redacted]") ||
      proposed.before.includes("[redacted]")
    ) {
      warnings.push("Skipped a suggestion containing sensitive or redacted content.")
      continue
    }
    if (fresh && !proposed.after.trim().startsWith("---")) {
      warnings.push("Missing skill frontmatter: " + fresh)
      continue
    }
    const text = file.original?.text ?? ""
    if (
      proposed.before === proposed.after ||
      (!proposed.before && text.includes(proposed.after)) ||
      edits.some((e) => e.file === file && e.after === proposed.after && e.before === proposed.before)
    )
      continue
    try {
      mergeEdits(text, [proposed])
    } catch {
      warnings.push("Needs review: " + proposed.reason)
      continue
    }
    edits.push({ ...proposed, file, sources })
  }
  return { edits, warnings }
}
