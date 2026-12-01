import path from "node:path"
import { mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises"
import { randomUUID } from "node:crypto"
import { Flock } from "@opencode/util/flock"
import { ConfigModel } from "@opencode/schema/config/model"
import { Schema } from "effect"
import { applyEdits, modify, parse, type ParseError } from "jsonc-parser"
import { readValue, revision, type Row } from "./settings-catalog"

const shared = [
  ["model", "Default model", "Model used when a session or agent has no selection (provider/model#variant)."],
  ["default_agent", "Default agent", "Primary agent for new sessions."],
  ["shell", "Shell", "Default shell for terminal and agent execution."],
] as const

async function read(path: string) {
  const text = await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return undefined
    throw error
  })
  const errors: ParseError[] = []
  const data: unknown = parse(text ?? "{}", errors, { allowTrailingComma: true })
  if (errors.length || !data || typeof data !== "object" || Array.isArray(data))
    throw new Error("Invalid configuration: " + path)
  return { path, text, data }
}

export async function sharedSettings(config: string, cwd: string, home: string, themes: string[]) {
  const files = (dir: string) => ["opencode.json", "opencode.jsonc"].map((name) => path.join(dir, name))
  const global = await Promise.all(files(config).map(read))
  const locations = [{ scope: "Global", documents: global, sources: global, themeSources: [] as typeof global }]
  if (cwd !== home && cwd !== config) {
    const ancestors = [cwd]
    while (path.dirname(ancestors[0]) !== ancestors[0]) ancestors.unshift(path.dirname(ancestors[0]))
    const directories = ancestors.filter((dir) => dir !== config)
    const levels = await Promise.all(
      directories.map((dir) => Promise.all([...files(dir), ...files(path.join(dir, ".opencode"))].map(read))),
    )
    const documents = levels[levels.length - 1]
    locations.push({
      scope: "Project",
      documents,
      sources: [...global, ...levels.flatMap((docs) => docs.slice(0, 2)), ...levels.flatMap((docs) => docs.slice(2))],
      // Project themes resolve nearest directory first, unlike ordinary config fields.
      themeSources: levels.flat(),
    })
  }
  const rows: (Row & { value: unknown; overridden: boolean; revision: string })[] = []
  for (const { scope, documents, sources, themeSources } of locations) {
    const fields: Row[] = shared.map(([key, title, description]) => ({
      path: [key],
      title,
      description,
      default: undefined,
      category: "Shared · " + scope,
      kind: "text",
    }))
    if (scope === "Project")
      fields.push(
        {
          path: ["theme", "name"],
          title: "Project theme",
          category: "Project appearance",
          default: undefined,
          values: themes,
          description: "Theme override for sessions in this directory.",
        },
        {
          path: ["theme", "mode"],
          title: "Project color mode",
          category: "Project appearance",
          default: undefined,
          values: ["system", "dark", "light"],
          description: "Color mode override for sessions in this directory.",
        },
      )
    for (const field of fields) {
      const precedence = field.path[0] === "theme" ? themeSources : sources
      const current = precedence.findLast((doc) => readValue(doc.data, field.path) !== undefined)
      const local = documents.findLast((doc) => doc.text !== undefined) ?? documents[1]
      // A parent's .opencode document outranks a child's direct config. A local override must win on the next read.
      const target =
        current && precedence.indexOf(current) > precedence.indexOf(local) ? documents[documents.length - 1] : local
      const value = current && readValue(current.data, field.path)
      const own = readValue(target.data, field.path)
      rows.push({
        ...field,
        path: ["shared", scope, ...field.path],
        source: target.path,
        description:
          field.description + (current && current.path !== target.path ? " Inherited from " + current.path + "." : ""),
        value:
          field.path[0] === "model" && value && typeof value === "object" && "providerID" in value && "modelID" in value
            ? value.providerID + "/" + value.modelID + ("variant" in value ? "#" + value.variant : "")
            : value,
        overridden: own !== undefined,
        revision: revision(target.path, own),
      })
    }
  }
  return rows
}

export async function writeShared(row: Row, value: unknown, locks: string, expected?: string) {
  const file = row.source
  const keys = row.path.slice(2)
  if (!file) throw new Error("Missing shared configuration target")
  if (
    value !== undefined &&
    (keys[0] === "model"
      ? !Schema.is(Schema.toEncoded(ConfigModel.Selection))(value)
      : typeof value !== "string" || !value.trim())
  )
    throw new Error(
      keys[0] === "model" ? "Expected provider/model or provider/model#variant" : "Expected a non-empty string",
    )
  await Flock.withLock(
    file,
    async () => {
      const doc = await read(file)
      if (expected !== undefined && expected !== revision(file, readValue(doc.data, keys)))
        throw new Error("Setting changed elsewhere. Refresh before editing.")
      if (doc.text === undefined && value === undefined) return
      const text = doc.text ?? "{}\n"
      const updated = applyEdits(
        text,
        modify(text, keys, value, { formattingOptions: { tabSize: 2, insertSpaces: true } }),
      )
      if (updated === text) return
      await mkdir(path.dirname(file), { recursive: true })
      const destination = doc.text === undefined ? file : await realpath(file)
      const tmp = destination + "." + randomUUID() + ".tmp"
      try {
        await writeFile(tmp, updated.endsWith("\n") ? updated : updated + "\n", { mode: 0o600 })
        await rename(tmp, destination)
      } finally {
        await rm(tmp, { force: true })
      }
    },
    { dir: locks },
  )
}
