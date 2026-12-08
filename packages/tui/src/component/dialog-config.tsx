import { createMemo, createSignal, onMount, untrack } from "solid-js"
import { isDeepEqual } from "remeda"
import { ConfigScope, useConfig, useNewDesigns } from "../config"
import { useRichMedia } from "../config/flag"
import { useTheme, useThemes } from "../context/theme"
import { useOptionalPlugin } from "../plugin/context"
import { PluginSettings } from "../plugin/settings"
import { useDialog } from "../ui/dialog"
import { DialogPrompt } from "../ui/dialog-prompt"
import { DialogSelect, DialogSelectChoice } from "../ui/dialog-select"
import { useToast } from "../ui/toast"
import { DialogThemeList } from "./dialog-theme-list"

import { settings, type BuiltinSetting } from "../config/settings"

export { settings }

export function settingID(setting: BuiltinSetting) {
  return setting.path.join(".")
}

type Row = {
  id: string
  title: string
  category: string
  description: string
  keywords?: readonly string[]
} & ({ builtin: BuiltinSetting; plugin?: undefined } | { builtin?: undefined; plugin: PluginSettings.PluginSetting })

export function DialogConfig(props: { current?: string }) {
  const config = useConfig()
  const newDesigns = useNewDesigns()
  const richMedia = useRichMedia()
  const dialog = useDialog()
  const toast = useToast()
  const themes = useThemes()
  const theme = useTheme().surface("dialog")
  const plugins = useOptionalPlugin()
  const rows = createMemo(() => sortRows(settings, plugins?.settings() ?? []))
  const current = untrack(() => rows().find((row) => row.id === props.current)?.id ?? rows()[0].id)
  const [selected, setSelected] = createSignal(current)
  const [saving, setSaving] = createSignal(false)
  const reopen = (id: string) =>
    dialog.replace(() => (
      <ConfigScope value={config}>
        <DialogConfig current={id} />
      </ConfigScope>
    ))

  const value = (setting: BuiltinSetting) => {
    const current = setting.path.reduce<unknown>((result, key) => {
      if (!result || typeof result !== "object") return undefined
      return (result as Record<string, unknown>)[key]
    }, config.data)
    // The theme context resolves aliases and missing themes, so it names what is actually shown.
    if (setting.path.join(".") === "theme.name") return themes.selected
    if (setting.path.join(".") === "theme.mode") return themes.preference().mode ?? setting.default
    return current ?? (richMedia() && "richMediaDefault" in setting ? setting.richMediaDefault : setting.default)
  }
  const pluginValue = (item: PluginSettings.PluginSetting) =>
    PluginSettings.read(config.data.plugin_settings?.[item.plugin], item.setting)
  const invalid = (row: Row) => row.plugin !== undefined && PluginSettings.invalid(row.plugin.setting, pluginValue(row.plugin))
  const values = (setting: BuiltinSetting) =>
    setting.path.join(".") === "theme.name"
      ? Object.keys(themes.all()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
      : setting.values
  const display = (row: Row) => {
    if (row.plugin) return PluginSettings.display(row.plugin.setting, pluginValue(row.plugin))
    const setting = row.builtin
    const current = value(setting)
    if (setting.format) return setting.format(current)
    const index = setting.values?.indexOf(current)
    return index === undefined || index < 0 ? String(current) : (setting.labels?.[index] ?? String(current))
  }
  // Enter opens these rows instead of cycling them.
  const opens = (row: Row) =>
    row.plugin ? "open" in row.plugin.setting || "text" in row.plugin.setting : newDesigns() && row.id === "theme.name"
  const options = createMemo(() =>
    rows().map((row) => ({
      title: row.title,
      category: row.category,
      searchText: row.keywords?.join(" "),
      footer: newDesigns() ? (
        <DialogSelectChoice
          value={display(row)}
          active={selected() === row.id}
          open={opens(row)}
          invalid={invalid(row)}
        />
      ) : invalid(row) ? (
        `${display(row)} (invalid)`
      ) : (
        display(row)
      ),
      footerColor: invalid(row) ? theme.text.feedback.error.base : undefined,
      footerOverhang: newDesigns() ? 2 : undefined,
      detail: newDesigns() ? row.description : undefined,
      value: row.id,
    })),
  )

  onMount(() => {
    const broken = rows().filter(invalid)
    if (!broken.length) return
    const first = broken[0].plugin!
    toast.show({
      variant: "warning",
      message: `${broken.length === 1 ? "1 plugin setting is" : `${broken.length} plugin settings are`} invalid: ${first.plugin} › ${first.setting.title}`,
    })
  })

  async function save(task: () => Promise<unknown>) {
    setSaving(true)
    await task()
      .catch(toast.error)
      .finally(() => setSaving(false))
  }

  async function change(direction: number, id = selected()) {
    if (saving()) return
    const row = rows().find((item) => item.id === id)
    if (!row) return
    if (row.plugin) return changePlugin(row.plugin, direction)
    const setting = row.builtin
    const current = value(setting)
    const choices = values(setting)
    const next = choices
      ? choices[(choices.indexOf(current) + direction + choices.length) % choices.length]
      : Math.min(setting.max!, Math.max(setting.min!, Number(current) + direction * setting.step!))
    if (next === current) return
    if (setting.path[0] === "theme")
      return save(() =>
        themes.save(setting.path[1] === "name" ? { name: String(next) } : { mode: next as "system" | "dark" | "light" }),
      )
    return save(() =>
      config.update((draft) => {
        const parent = setting.path.slice(0, -1).reduce<Record<string, unknown>>((result, key) => {
          if (!result[key] || typeof result[key] !== "object") result[key] = {}
          return result[key] as Record<string, unknown>
        }, draft)
        parent[setting.path.at(-1)!] = next
      }),
    )
  }

  function changePlugin(item: PluginSettings.PluginSetting, direction: number) {
    const current = pluginValue(item)
    // ←/→ cannot edit text, but on an invalid value they open the prompt to fix it.
    if ("text" in item.setting) return PluginSettings.invalid(item.setting, current) ? edit(item) : undefined
    const next = PluginSettings.next(item.setting, current, direction)
    if (next === undefined || isDeepEqual(next, current)) return
    return writePlugin(item, next)
  }

  function writePlugin(item: PluginSettings.PluginSetting, value: unknown) {
    return save(() => config.update((draft) => PluginSettings.write(draft, item.plugin, item.setting.key, value)))
  }

  function edit(item: PluginSettings.PluginSetting) {
    const setting = item.setting
    if (!("text" in setting)) return
    const id = PluginSettings.rowID(item.plugin, setting.key)
    const current = pluginValue(item)
    const [error, setError] = createSignal<string>()
    dialog.replace(() => (
      <DialogPrompt
        title={setting.title}
        placeholder={setting.placeholder}
        value={typeof current === "string" ? current : current === undefined ? "" : JSON.stringify(current)}
        description={() => (
          <text fg={error() ? theme.text.feedback.error.base : theme.text.muted}>
            {error() ?? `${setting.description}. Leave empty to reset to the default.`}
          </text>
        )}
        onConfirm={(text) => {
          const message = text === "" ? undefined : setting.validate?.(text)
          if (message) return setError(message)
          void config
            .update((draft) => PluginSettings.write(draft, item.plugin, setting.key, text === "" ? undefined : text))
            .then(() => reopen(id), toast.error)
        }}
        onCancel={() => reopen(id)}
      />
    ))
  }

  async function run(item: PluginSettings.PluginSetting) {
    const setting = item.setting
    if (!("open" in setting)) return
    const id = PluginSettings.rowID(item.plugin, setting.key)
    const next = await Promise.resolve()
      .then(() => setting.open())
      .catch((error) => {
        toast.error(error)
        return undefined
      })
    if (next !== undefined)
      await config
        .update((draft) => PluginSettings.write(draft, item.plugin, setting.key, next))
        .catch(toast.error)
    reopen(id)
  }

  return (
    <DialogSelect
      title="Settings"
      searchInTitle
      titlePlaceholder="Search settings"
      options={options()}
      // Under new designs the opening setting is focused without the current-item marker; changing a value keeps the
      // selection where it is.
      current={newDesigns() ? undefined : current}
      focusTarget={newDesigns() ? current : undefined}
      preserveSelection={newDesigns()}
      filterThreshold={0.7}
      onMove={(option) => setSelected(option.value)}
      onSelect={(option) => {
        const row = rows().find((item) => item.id === option.value)
        if (!row) return
        if (row.plugin && "text" in row.plugin.setting) return edit(row.plugin)
        if (row.plugin && "open" in row.plugin.setting) return void run(row.plugin)
        if (newDesigns() && row.id === "theme.name")
          return dialog.replace(() => <DialogThemeList onClose={() => reopen(row.id)} />)
        void change(1, row.id)
      }}
      footerHints={newDesigns() ? [] : [{ title: "change", label: "←/→" }]}
      bindings={[
        {
          bind: "left",
          title: "Previous value",
          group: "Settings",
          run: () => void change(-1),
        },
        {
          bind: "right",
          title: "Next value",
          group: "Settings",
          run: () => void change(1),
        },
      ]}
    />
  )
}

/**
 * Built-in rows in their own order, with plugin rows after the built-in rows of the same category. Categories only
 * plugins use come after the built-in categories, before Debug.
 */
export function sortRows(builtins: readonly BuiltinSetting[], items: readonly PluginSettings.PluginSetting[]): Row[] {
  const all: Row[] = [
    ...builtins.map((setting) => ({
      id: settingID(setting),
      title: setting.title,
      category: setting.category,
      description: setting.description,
      keywords: setting.keywords,
      builtin: setting,
    })),
    ...items.map((item) => ({
      id: PluginSettings.rowID(item.plugin, item.setting.key),
      title: item.setting.title,
      category: item.setting.category,
      description: item.setting.description,
      keywords: item.setting.keywords,
      plugin: item,
    })),
  ]
  const categories = [...new Set(all.map((row) => row.category))]
  const order = [...categories.filter((category) => category !== "Debug"), "Debug"]
  return all.toSorted((a, b) => order.indexOf(a.category) - order.indexOf(b.category))
}
