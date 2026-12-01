import { createHash } from "node:crypto"
import { Schema } from "effect"
import { resolve } from "@opencode/tui/config"
import { resolveMiniSettings } from "@opencode/tui/config/mini"
import { TuiKeybind } from "@opencode/tui/config/keybind"
import { settings, type BuiltinSetting } from "@opencode/tui/config/settings"
import { experiments } from "@opencode/tui/config/experiments"
import { Config } from "./config"

export type Row = Omit<BuiltinSetting, "format"> & {
  kind?: "text" | "number" | "json" | "shortcut"
  readonly?: string
  source?: string
}

type Field = {
  type?: string
  description?: string
  properties?: Record<string, Field>
  anyOf?: Field[]
  enum?: unknown[]
}

const title = (key: string) => key.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase())

export function catalog(themes: string[]): Row[] {
  const schema: Field = Schema.toJsonSchemaDocument(Config.Info, { referencePolicy: () => undefined }).schema
  const defaults = {
    ...resolve({}, { terminalSuspend: process.platform !== "win32" }),
    mini: { ...resolveMiniSettings(), replay: true, replay_limit: 200 },
    diffs: { source: "branch", fullscreen: false },
    debug: { timing: false, turn_tokens: false },
    plugins: [],
  }
  function fields(properties: Record<string, Field>, parent: string[]): Row[] {
    return Object.entries(properties).flatMap(([key, field]): Row[] => {
      const path = [...parent, key]
      const id = path.join(".")
      if (["$schema", "tabs.enabled", "experimental", "plugin_settings"].includes(id)) return []
      if (id === "keybinds")
        return Object.entries(TuiKeybind.Definitions).map(([command, definition]) => ({
          title: definition.description,
          category: "Shortcuts",
          path: ["keybinds", command],
          description: command,
          default: definition.default,
          kind: "shortcut",
        }))
      const known = settings.find((row) => row.path.join(".") === id)
      if (known) return [{ ...known, ...(id === "theme.name" && { values: themes }) }]
      const choices = field.anyOf?.filter((item) => item.type !== "null") ?? [field]
      const first = choices[0]
      if (first.properties && choices.length === 1) return fields(first.properties, path)
      const values = choices.flatMap((item) => item.enum ?? (item.type === "boolean" ? [false, true] : []))
      return [
        {
          path,
          title: title(key),
          category: title(parent[0] ?? key),
          description: field.description ?? id,
          default: readValue(defaults, path),
          values: values.length ? values : undefined,
          kind: first.type === "string" ? "text" : ["integer", "number"].includes(first.type ?? "") ? "number" : "json",
        },
      ]
    })
  }
  return [
    ...fields(schema.properties ?? {}, []),
    ...experiments.map((item) => ({
      path: ["experimental", item.id],
      title: item.title,
      description: item.description,
      category: "Experiments",
      default: item.default ?? false,
      values: [false, true],
    })),
  ]
}

export function readValue(document: unknown, path: readonly string[]): unknown {
  return path.reduce<unknown>(
    (parent, key) =>
      parent && typeof parent === "object" && Object.hasOwn(parent, key)
        ? (parent as Record<string, unknown>)[key]
        : undefined,
    document,
  )
}

export function setValue(document: Record<string, unknown>, path: readonly string[], value: unknown) {
  let parent = document
  for (const key of path.slice(0, -1)) {
    if (!Object.hasOwn(parent, key)) {
      if (value === undefined) return
      parent[key] = {}
    }
    const next = parent[key]
    if (!next || typeof next !== "object" || Array.isArray(next)) throw new Error("Expected a settings object")
    parent = next as Record<string, unknown>
  }
  const key = path[path.length - 1]
  if (value === undefined) delete parent[key]
  else parent[key] = value
}

export function revision(source: string, value: unknown) {
  return createHash("sha256")
    .update(JSON.stringify([source, value !== undefined, value]))
    .digest("hex")
}
