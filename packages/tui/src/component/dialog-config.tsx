import { createMemo, createSignal, onMount, untrack } from "solid-js"
import { isDeepEqual } from "remeda"
import { ConfigScope, useConfig, useNewDesigns } from "../config"
import { useTheme, useThemes } from "../context/theme"
import { useOptionalPlugin } from "../plugin/context"
import { PluginSettings } from "../plugin/settings"
import { useDialog, type DialogContext } from "../ui/dialog"
import { DialogPrompt } from "../ui/dialog-prompt"
import { DialogSelect, DialogSelectChoice } from "../ui/dialog-select"
import { useToast } from "../ui/toast"
import { DialogThemeList } from "./dialog-theme-list"

type Setting = {
  title: string
  category: string
  path: string[]
  /** Shown below the list while the setting is selected, under the "new-designs" experiment. */
  description: string
  default: unknown
  values?: readonly unknown[]
  labels?: readonly string[]
  step?: number
  min?: number
  max?: number
  format?: (value: unknown) => string
  keywords?: readonly string[]
  /** Under the "new-designs" experiment, enter opens this picker instead of cycling. ←/→ still cycle. */
  open?: (dialog: DialogContext) => void
}

export const settings: Setting[] = [
  {
    title: "Theme",
    category: "Appearance",
    path: ["theme", "name"],
    description: "Color theme used across the interface",
    default: "opencode",
    keywords: ["color scheme", "colors"],
    open: (dialog) =>
      dialog.replace(() => (
        <DialogThemeList onClose={() => dialog.replace(() => <DialogConfig current="theme.name" />)} />
      )),
  },
  {
    title: "Color mode",
    category: "Appearance",
    path: ["theme", "mode"],
    description: "Dark or light variant, or follow the system",
    default: "system",
    values: ["system", "dark", "light"],
    keywords: ["dark mode", "light mode", "system theme"],
  },
  {
    title: "Animations",
    category: "Appearance",
    path: ["animations"],
    description: "Whether spinners and transitions animate",
    default: false,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["motion", "effects"],
  },
  {
    title: "Sidebar",
    category: "Session",
    path: ["session", "sidebar"],
    description: "Whether the sidebar shows when there is room",
    default: "auto",
    values: ["hide", "auto"],
    keywords: ["side panel"],
  },
  {
    title: "Scrollbar",
    category: "Session",
    path: ["session", "scrollbar"],
    description: "Whether a scrollbar is shown next to the chat",
    default: false,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["scroll bar"],
  },
  {
    title: "Scroll on send",
    category: "Session",
    path: ["session", "submit_scroll"],
    description: "Whether sending a prompt jumps to the latest message",
    default: "bottom",
    values: ["bottom", "keep"],
    labels: ["jump to latest", "keep position"],
    keywords: ["submit", "scroll position", "jump to latest", "follow"],
  },
  {
    title: "Thinking",
    category: "Session",
    path: ["session", "thinking"],
    description: "Whether model thinking is shown in the chat",
    default: "hide",
    values: ["hide", "show"],
    keywords: ["reasoning", "chain of thought"],
  },
  {
    title: "Markdown",
    category: "Session",
    path: ["session", "markdown"],
    description: "Whether chat markdown is rendered or shown as source",
    default: "rendered",
    values: ["source", "rendered"],
    keywords: ["syntax", "concealment", "rendering"],
  },
  {
    title: "Tool grouping",
    category: "Session",
    path: ["session", "grouping"],
    description: "Whether consecutive reads and searches are grouped",
    default: "auto",
    values: ["none", "auto"],
    keywords: ["transcript", "messages", "reads", "searches"],
  },
  {
    title: "Verbosity",
    category: "Session",
    path: ["session", "verbosity"],
    description: "How much tool activity is shown in the chat",
    default: "low",
    values: ["low", "medium", "high"],
    keywords: ["detail", "activity", "summary", "transcript"],
  },
  {
    title: "Transcript images",
    category: "Session",
    path: ["session", "image_preview"],
    description: "Whether images are shown in the chat",
    default: false,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["attachments", "images", "tool output"],
  },
  {
    title: "TPS",
    category: "Session",
    path: ["session", "tps"],
    description: "Whether tokens per second are shown for responses",
    default: true,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["tokens per second", "throughput"],
  },
  {
    title: "Timestamp layout",
    category: "Session",
    path: ["session", "timestamps"],
    description: "Where sent and completion times appear; updates existing history immediately",
    default: "footer",
    values: ["footer", "header", "divider"],
    labels: ["compact footer", "right-aligned header", "centered divider"],
    keywords: ["time", "timestamps", "sent", "completed", "clock"],
  },
  {
    title: "New session location",
    category: "Session",
    path: ["session", "new_location"],
    description: "Directory new sessions start in",
    default: "launch",
    values: ["launch", "inherit"],
    labels: ["launch directory", "active session"],
    keywords: ["directory", "cwd", "inherit"],
  },
  {
    title: "Permissions",
    category: "Session",
    path: ["session", "permissions"],
    description: "Whether permission requests ask you or auto accept",
    default: "prompt",
    values: ["prompt", "autoaccept"],
    labels: ["prompt", "auto accept"],
    keywords: ["approve", "accept", "permission requests"],
  },
  {
    title: "Mode",
    category: "Tabs",
    path: ["tabs", "mode"],
    description: "Whether sessions open in tabs",
    default: "auto",
    values: ["off", "on", "auto"],
  },
  {
    title: "Scope",
    category: "Tabs",
    path: ["tabs", "scope"],
    description: "Whether tabs are per directory or shared everywhere",
    default: "cwd",
    values: ["cwd", "global"],
    labels: ["current directory", "global"],
  },
  {
    title: "Layout",
    category: "Tabs",
    path: ["tabs", "layout"],
    description: "Whether tabs run along the top or down the side",
    default: "horizontal",
    values: ["horizontal", "vertical"],
    keywords: ["sidebar", "orientation", "left"],
  },
  {
    title: "Indicators",
    category: "Tabs",
    path: ["tabs", "indicators"],
    description: "Whether tabs show status icons or always numbers",
    default: "status",
    values: ["status", "numbers"],
    labels: ["status icons", "always show numbers"],
    keywords: ["tab numbers", "number mode", "status icons"],
  },
  {
    title: "Layout",
    category: "Diffs",
    path: ["diffs", "view"],
    description: "Whether diffs are side by side or in one column",
    default: "auto",
    values: ["auto", "split", "unified"],
    keywords: ["diff layout", "split diff", "unified diff"],
  },
  {
    title: "Wrapping",
    category: "Diffs",
    path: ["diffs", "wrap"],
    description: "Whether long lines in diffs wrap",
    default: "word",
    values: ["none", "word"],
    keywords: ["diff wrap", "word wrap", "line wrap"],
  },
  {
    title: "File tree",
    category: "Diffs",
    path: ["diffs", "tree"],
    description: "Whether a file tree is shown next to diffs",
    default: true,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["diff files"],
  },
  {
    title: "Single patch",
    category: "Diffs",
    path: ["diffs", "single"],
    description: "Whether diffs show one file at a time",
    default: false,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["one file", "selected file"],
  },
  {
    title: "Scroll speed",
    category: "Input",
    path: ["scroll", "speed"],
    description: "How far each scroll step moves",
    default: 3,
    step: 0.25,
    min: 0.25,
    max: 10,
    format: (value) => Number(value).toFixed(2),
    keywords: ["scrolling"],
  },
  {
    title: "Acceleration",
    category: "Input",
    path: ["scroll", "acceleration"],
    description: "Whether scrolling speeds up the faster you scroll",
    default: false,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["scroll acceleration"],
  },
  {
    title: "Mouse",
    category: "Input",
    path: ["mouse"],
    description: "Whether the interface responds to the mouse",
    default: true,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["mouse capture"],
  },
  {
    title: "Editor context",
    category: "Input",
    path: ["prompt", "editor"],
    description: "Whether your editor's selection is added to prompts",
    default: true,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["file context", "prompt context", "editor selection"],
  },
  {
    title: "Large pastes",
    category: "Input",
    path: ["prompt", "paste"],
    description: "Whether large pastes are summarized or shown in full",
    default: "compact",
    values: ["compact", "full"],
    keywords: ["paste summary", "clipboard", "pasted content"],
  },
  {
    title: "Image previews",
    category: "Input",
    path: ["prompt", "image_preview"],
    description: "Whether attached images are previewed in the prompt",
    default: false,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["attachments", "clipboard", "images", "prompt"],
  },
  {
    title: "Leader timeout",
    category: "Input",
    path: ["leader", "timeout"],
    description: "How long the leader key waits for the next key",
    default: 2000,
    step: 250,
    min: 250,
    max: 10000,
    format: (value) => `${value} ms`,
    keywords: ["leader key", "shortcut timeout"],
  },
  {
    title: "Notifications",
    category: "Alerts",
    path: ["attention", "notifications"],
    description: "Whether to notify when a session needs attention",
    default: false,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["system notifications", "desktop notifications", "alerts"],
  },
  {
    title: "Sounds",
    category: "Alerts",
    path: ["attention", "sound"],
    description: "Whether a sound plays when a session needs attention",
    default: false,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["audio", "sound effects", "alerts"],
  },
  {
    title: "Volume",
    category: "Alerts",
    path: ["attention", "volume"],
    description: "Volume of alert sounds",
    default: 0.4,
    step: 0.1,
    min: 0,
    max: 1,
    format: (value) => `${Math.round(Number(value) * 100)}%`,
    keywords: ["sound volume", "audio volume"],
  },
  {
    title: "Release highlights",
    category: "Alerts",
    path: ["highlights"],
    description: "Whether release highlights are shown after an update",
    default: true,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["what's new", "changelog", "release notes"],
  },
  {
    title: "Window title",
    category: "Terminal",
    path: ["terminal", "title"],
    description: "Whether the window title shows the current session",
    default: true,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["terminal title", "tab title"],
  },
  {
    title: "Copy behavior",
    category: "Terminal",
    path: ["terminal", "copy"],
    description: "Whether selecting text copies it",
    default: process.platform === "win32" ? "manual" : "select",
    values: ["manual", "select"],
    keywords: ["selection", "clipboard"],
  },
  {
    title: "Developer tools",
    category: "Debug",
    path: ["debug", "devtools"],
    description: "Whether the developer tools bar is shown",
    default: false,
    values: [false, true],
    labels: ["off", "on"],
    keywords: ["debug bar", "developer tools"],
  },
]

export function settingID(setting: Setting) {
  return setting.path.join(".")
}

type Row = {
  id: string
  title: string
  category: string
  description: string
  keywords?: readonly string[]
} & ({ builtin: Setting; plugin?: undefined } | { builtin?: undefined; plugin: PluginSettings.PluginSetting })

export function DialogConfig(props: { current?: string }) {
  const config = useConfig()
  const newDesigns = useNewDesigns()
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

  const value = (setting: Setting) => {
    const current = setting.path.reduce<unknown>((result, key) => {
      if (!result || typeof result !== "object") return undefined
      return (result as Record<string, unknown>)[key]
    }, config.data)
    // The theme context resolves aliases and missing themes, so it names what is actually shown.
    if (setting.path.join(".") === "theme.name") return themes.selected
    if (setting.path.join(".") === "theme.mode") return themes.preference().mode ?? setting.default
    return current ?? setting.default
  }
  const pluginValue = (item: PluginSettings.PluginSetting) =>
    PluginSettings.read(config.data.plugin_settings?.[item.plugin], item.setting)
  const invalid = (row: Row) => row.plugin !== undefined && PluginSettings.invalid(row.plugin.setting, pluginValue(row.plugin))
  const values = (setting: Setting) =>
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
    row.plugin ? "open" in row.plugin.setting || "text" in row.plugin.setting : newDesigns() && !!row.builtin.open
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
        const open = row.builtin?.open
        if (newDesigns() && open) return open(dialog)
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
export function sortRows(builtins: readonly Setting[], items: readonly PluginSettings.PluginSetting[]): Row[] {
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
