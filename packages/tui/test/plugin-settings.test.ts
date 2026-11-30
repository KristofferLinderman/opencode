import { describe, expect, test } from "bun:test"
import type { Setting } from "@opencode/plugin/tui/context"
import { PluginSettings } from "../src/plugin/settings"
import { sortRows, settings } from "../src/component/dialog-config"

const choice: Setting = {
  key: "mode",
  title: "Mode",
  category: "Acme",
  description: "Mode",
  default: "calm",
  values: ["calm", "busy"],
  labels: ["Calm", "Busy"],
}
const number: Setting = {
  key: "interval",
  title: "Interval",
  category: "Acme",
  description: "Interval",
  default: 30,
  step: 5,
  min: 5,
  max: 300,
  format: (value: number) => `${value} s`,
}
const text: Setting = {
  key: "label",
  title: "Label",
  category: "Acme",
  description: "Label",
  default: "acme",
  text: true,
  validate: (value) => (value.length > 5 ? "too long" : undefined),
}
const action: Setting = {
  key: "project",
  title: "Project",
  category: "Acme",
  description: "Project",
  default: null,
  open: () => "globex",
}

describe("problem", () => {
  test("accepts one kind of each", () => {
    expect([choice, number, text, action].map(PluginSettings.problem)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ])
  })

  test.each([
    ["no object", 1, "setting must be an object"],
    ["missing description", { ...choice, description: undefined }, "setting is missing description"],
    ["missing default", { key: "a", title: "A", category: "C", description: "D", values: [1] }, "setting a is missing default"],
    ["no kind", { key: "a", title: "A", category: "C", description: "D", default: 1 }, "setting a must have exactly one of values, step, open or text"],
    ["two kinds", { ...choice, text: true }, "setting mode must have exactly one of values, step, open or text"],
    ["empty values", { ...choice, values: [] }, "setting mode has no values"],
    ["step without range", { ...number, max: undefined }, "setting interval needs min and max"],
  ])("rejects %s", (_, setting, message) => {
    expect(PluginSettings.problem(setting)).toBe(message)
  })
})

test("read returns the default only when the key is unset", () => {
  expect(PluginSettings.read(undefined, choice)).toBe("calm")
  expect(PluginSettings.read({ mode: "busy" }, choice)).toBe("busy")
  expect(PluginSettings.read({ mode: "turbo" }, choice)).toBe("turbo")
  expect(PluginSettings.read({ mode: null }, choice)).toBe(null)
})

test.each([
  [choice, "busy", false],
  [choice, "turbo", true],
  [number, 30, false],
  [number, 1000, true],
  [number, "30", true],
  [number, Number.NaN, true],
  [text, "abc", false],
  [text, "abcdefg", true],
  [text, 3, true],
  [action, { anything: true }, false],
] as const)("invalid(%#)", (setting, value, expected) => {
  expect(PluginSettings.invalid(setting, value)).toBe(expected)
})

test("display uses labels and format, and shows invalid values raw", () => {
  expect(PluginSettings.display(choice, "busy")).toBe("Busy")
  expect(PluginSettings.display(choice, "turbo")).toBe("turbo")
  expect(PluginSettings.display(number, 30)).toBe("30 s")
  expect(PluginSettings.display(number, 1000)).toBe("1000")
  expect(PluginSettings.display(action, { a: 1 })).toBe('{"a":1}')
})

test("next cycles valid values and repairs invalid ones", () => {
  expect(PluginSettings.next(choice, "calm", 1)).toBe("busy")
  expect(PluginSettings.next(choice, "calm", -1)).toBe("busy")
  expect(PluginSettings.next(choice, "turbo", -1)).toBe("calm")
  expect(PluginSettings.next(number, 30, 1)).toBe(35)
  expect(PluginSettings.next(number, 300, 1)).toBe(300)
  expect(PluginSettings.next(number, 1000, 1)).toBe(300)
  expect(PluginSettings.next(number, 33, 1)).toBe(38)
  expect(PluginSettings.next(number, 302, 1)).toBe(300)
  expect(PluginSettings.next(number, 2, 1)).toBe(5)
  expect(PluginSettings.next(number, "fast", 1)).toBe(30)
  expect(PluginSettings.next(text, "acme", 1)).toBeUndefined()
  expect(PluginSettings.next(action, null, 1)).toBeUndefined()
})

test("write creates the namespace and removes empty ones", () => {
  const draft: { plugin_settings?: Record<string, Record<string, unknown>> } = {}
  PluginSettings.write(draft, "acme", "mode", "busy")
  expect(draft).toEqual({ plugin_settings: { acme: { mode: "busy" } } })
  PluginSettings.write(draft, "acme", "mode", undefined)
  expect(draft).toEqual({ plugin_settings: {} })
  PluginSettings.write(draft, "other", "mode", undefined)
  expect(draft).toEqual({ plugin_settings: {} })
})

test("uninstalled keeps plugins that are still listed, loaded or never recorded", () => {
  expect(
    PluginSettings.uninstalled({
      sources: { removed: "acme-plugin", listed: "listed-plugin", moved: "moved-plugin" },
      configured: new Set(["listed-plugin"]),
      // A plugin that left tui.json but is still provided by a project directory or the server.
      loaded: new Set(["moved"]),
    }),
  ).toEqual(["removed"])
})

test("plugin rows follow built-in rows of their category, and new categories come before Debug", () => {
  const rows = sortRows(settings, [
    { plugin: "acme", setting: { ...choice, category: "Brand new" } },
    { plugin: "acme", setting: { ...number, category: "Input" } },
  ])
  const categories = [...new Set(rows.map((row) => row.category))]
  expect(categories.at(-2)).toBe("Brand new")
  expect(categories.at(-1)).toBe("Debug")
  const input = rows.filter((row) => row.category === "Input")
  expect(input.at(-1)?.id).toBe(PluginSettings.rowID("acme", "interval"))
  expect(input.slice(0, -1).every((row) => row.builtin !== undefined)).toBe(true)
})
