import { expect, test } from "bun:test"
import type { Setting } from "@opencode/plugin/tui/context"
import { createRoot, createEffect } from "solid-js"
import { createStore, produce } from "solid-js/store"
import { createPluginContext, type Dispose, type Registry, type usePluginHost } from "../src/plugin/api"

type Host = ReturnType<typeof usePluginHost>

const choice: Setting = {
  key: "mode",
  title: "Mode",
  category: "Acme",
  description: "Mode",
  default: "calm",
  values: ["calm", "busy"],
}

function setup(stored?: Record<string, Record<string, unknown>>) {
  const [data, setData] = createStore<{ plugin_settings?: Record<string, Record<string, unknown>> }>({
    plugin_settings: stored,
  })
  const warnings: unknown[] = []
  const rows = new Map<string, Setting>()
  const owned: Dispose[] = []
  const host = {
    app: { version: "test", channel: "test" },
    client: { api: {} },
    keymap: {},
    shortcuts: {},
    keymapState: {},
    sessionTabs: {},
    config: {
      data,
      update: async (update: (draft: any) => void) => setData(produce(update)),
    },
    log: { warn: (message: string, tags: unknown) => warnings.push([message, tags]) },
  } as unknown as Host
  const registry = {
    has: (_kind: string, name: string) => rows.has(name),
    set: (_kind: string, name: string, value: Setting) => rows.set(name, value),
    remove: (_kind: string, name: string) => rows.delete(name),
    active: () => true,
  } as unknown as Registry
  const context = createPluginContext({ host, id: "acme", options: undefined, owned, registry })
  return { context, rows, warnings, owned, data }
}

test("register lists rows, reads defaults and stored values, and writes into the plugin namespace", async () => {
  const harness = setup({ acme: { other: 1 } })
  const settings = harness.context.settings.register([choice])
  expect([...harness.rows.keys()]).toEqual(["mode"])
  expect(settings.get("mode")).toBe("calm")
  expect(harness.context.settings.get("other")).toBe(1)

  await settings.set("mode", "busy")
  expect(harness.data.plugin_settings).toEqual({ acme: { other: 1, mode: "busy" } })
  expect(harness.context.settings.get("mode")).toBe("busy")
})

test("get is reactive, including hand-edited invalid values", async () => {
  const harness = setup()
  const settings = harness.context.settings.register([choice])
  const seen: unknown[] = []
  const dispose = createRoot((dispose) => {
    createEffect(() => seen.push(settings.get("mode")))
    return dispose
  })
  await harness.context.settings.set("mode", "turbo" as never)
  dispose()
  expect(seen).toEqual(["calm", "turbo"])
})

test("duplicate and malformed settings are skipped and logged without throwing", () => {
  const harness = setup()
  harness.context.settings.register([choice, { ...choice, title: "Again" }, { key: "broken" } as unknown as Setting])
  expect([...harness.rows.values()].map((row) => row.title)).toEqual(["Mode"])
  expect(harness.warnings).toEqual([
    ["plugin setting skipped", { plugin: "acme", problem: "duplicate key mode" }],
    ["plugin setting skipped", { plugin: "acme", problem: "setting is missing title" }],
  ])
})

test("dispose and plugin cleanup remove rows, and the key can be registered again", async () => {
  const harness = setup()
  harness.context.settings.register([choice]).dispose()
  expect(harness.rows.size).toBe(0)
  harness.context.settings.register([choice])
  expect(harness.rows.size).toBe(1)
  for (const cleanup of harness.owned) await cleanup()
  expect(harness.rows.size).toBe(0)
})
