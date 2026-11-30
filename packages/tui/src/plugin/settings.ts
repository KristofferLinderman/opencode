export * as PluginSettings from "./settings"

import type { Setting, SettingValue } from "@opencode/plugin/tui/context"
import { isDeepEqual } from "remeda"

// Host-side rules for plugin settings: shape checks at registration, validity and display of stored values, the next
// value for ←/→, and which stored plugin namespaces belong to uninstalled plugins.

/** A plugin setting as the settings dialog lists it. */
export type PluginSetting = { readonly plugin: string; readonly setting: Setting }

export function rowID(plugin: string, key: string) {
  return `plugin:${plugin}:${key}`
}

/** Why an untyped plugin's setting cannot be registered, if it cannot. */
export function problem(setting: unknown) {
  if (typeof setting !== "object" || setting === null) return "setting must be an object"
  const value = setting as Record<string, unknown>
  const missing = ["key", "title", "category", "description"].find(
    (field) => typeof value[field] !== "string" || value[field] === "",
  )
  if (missing) return `setting is missing ${missing}`
  if (!("default" in value)) return `setting ${value.key} is missing default`
  const kinds = [
    Array.isArray(value.values),
    typeof value.step === "number",
    typeof value.open === "function",
    value.text === true,
  ].filter(Boolean).length
  if (kinds !== 1) return `setting ${value.key} must have exactly one of values, step, open or text`
  if (Array.isArray(value.values) && value.values.length === 0) return `setting ${value.key} has no values`
  if (typeof value.step === "number" && (typeof value.min !== "number" || typeof value.max !== "number"))
    return `setting ${value.key} needs min and max`
  return undefined
}

/** The stored value, or the default when unset. */
export function read(stored: Readonly<Record<string, unknown>> | undefined, setting: Setting) {
  return stored && Object.hasOwn(stored, setting.key) ? stored[setting.key] : setting.default
}

export function invalid(setting: Setting, value: unknown) {
  if ("values" in setting) return !setting.values.some((item) => isDeepEqual(item, value))
  if ("step" in setting)
    return typeof value !== "number" || !Number.isFinite(value) || value < setting.min || value > setting.max
  if ("text" in setting) return typeof value !== "string" || setting.validate?.(value) !== undefined
  return false
}

export function display(setting: Setting, value: unknown) {
  if (invalid(setting, value)) return raw(value)
  if ("values" in setting) {
    const index = setting.values.findIndex((item) => isDeepEqual(item, value))
    return setting.labels?.[index] ?? raw(value)
  }
  if ("step" in setting) return setting.format ? setting.format(value as number) : raw(value)
  if ("open" in setting && setting.format) return setting.format(value)
  return raw(value)
}

/**
 * The value ←/→ moves to: the next choice or step. An invalid value is replaced with a valid one: the first choice,
 * or the number clamped and snapped to a step. Text and action settings have no next value.
 */
export function next(setting: Setting, value: unknown, direction: number): SettingValue | undefined {
  if ("values" in setting) {
    const index = setting.values.findIndex((item) => isDeepEqual(item, value))
    if (index < 0) return setting.values[0]
    return setting.values[(index + direction + setting.values.length) % setting.values.length]
  }
  if (!("step" in setting)) return undefined
  const clamp = (number: number) => Math.min(setting.max, Math.max(setting.min, number))
  if (typeof value !== "number" || !Number.isFinite(value)) return setting.default
  if (invalid(setting, value))
    return clamp(setting.min + Math.round((value - setting.min) / setting.step) * setting.step)
  return clamp(value + direction * setting.step)
}

/**
 * Writes one value into a config draft, creating the plugin's namespace. `undefined` removes the value, so the default
 * applies again, and removes the namespace once it is empty.
 */
export function write(
  draft: { plugin_settings?: Record<string, Record<string, unknown>> },
  plugin: string,
  key: string,
  value: unknown,
) {
  if (value === undefined) {
    const stored = draft.plugin_settings?.[plugin]
    if (!stored) return
    delete stored[key]
    if (Object.keys(stored).length === 0) delete draft.plugin_settings?.[plugin]
    return
  }
  draft.plugin_settings ??= {}
  draft.plugin_settings[plugin] ??= {}
  draft.plugin_settings[plugin][key] = value
}

/**
 * Uninstalled plugin ids: recorded as loaded from a `tui.json` plugin entry that is no longer listed, and not provided
 * by any other source. Ids with no recorded entry are never returned, so a plugin that is disabled, failed to load or
 * came from a project directory never loses its settings.
 */
export function uninstalled(input: {
  readonly sources: Readonly<Record<string, string>>
  readonly configured: ReadonlySet<string>
  readonly loaded: ReadonlySet<string>
}) {
  return Object.entries(input.sources).flatMap(([plugin, target]) =>
    !input.configured.has(target) && !input.loaded.has(plugin) ? [plugin] : [],
  )
}

function raw(value: unknown) {
  if (typeof value === "string") return value
  return JSON.stringify(value) ?? String(value)
}
