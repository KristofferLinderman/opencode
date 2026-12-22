import type { Plugin } from "@opencode/plugin/tui"
import type { Setting, SettingsRegistration } from "@opencode/plugin/tui/context"
import { useTerminalDimensions } from "../../../util/terminal-dimensions"
import { createSignal, onCleanup, onMount } from "solid-js"
import { DialogConfig } from "../../../component/dialog-config"
import { Config, ConfigProvider } from "../../../config"
import { PluginSettings } from "../../../plugin/settings"
import type { Story } from "./index"
import { StoryFooter } from "./footer"

// Rows register under the storybook plugin's own id.
const plugin = "opencode.storybook"

const rows: Setting[] = [
  {
    key: "compact",
    title: "Compact status",
    category: "Session",
    description: "A plugin row joining a built-in category",
    keywords: ["story"],
    default: false,
    values: [false, true],
    labels: ["off", "on"],
  },
  {
    key: "mode",
    title: "Mode",
    category: "Story plugin",
    description: "A choice row whose stored value is invalid",
    default: "calm",
    values: ["calm", "busy"],
  },
  {
    key: "interval",
    title: "Refresh interval",
    category: "Story plugin",
    description: "A number row whose stored value is out of range",
    default: 30,
    step: 5,
    min: 5,
    max: 300,
    format: (value: number) => `${value} s`,
  },
  {
    key: "label",
    title: "Status label",
    category: "Story plugin",
    description: "A text row that rejects more than 10 characters",
    default: "story",
    text: true,
    placeholder: "Label",
    validate: (value) => (value.length > 10 ? "Use at most 10 characters" : undefined),
  },
]

// The stored values the fixture starts from: two of them do not match their rows.
const seed = (): Config.Info => ({ plugin_settings: { [plugin]: { mode: "turbo", interval: 1000 } } })

function PluginSettingsStory(props: { context: Plugin.Context }) {
  const dimensions = useTerminalDimensions()
  // Saves stay in memory so the story never writes the real tui.json.
  let info = seed()
  const service: Config.Interface = {
    get: async () => info,
    update: async (update) => {
      const draft = structuredClone(info)
      update(draft)
      info = draft
      return info
    },
  }
  const [late, setLate] = createSignal<SettingsRegistration>()
  const action: Setting = {
    key: "project",
    title: "Project",
    category: "Story plugin",
    description: "An action row that opens the plugin's own picker",
    default: "none",
    open: () =>
      props.context.ui.dialog.select({
        title: "Project",
        options: ["none", "acme", "globex"].map((value) => ({ title: value, value })),
      }),
  }
  const registration = props.context.settings.register([...rows, action])
  onCleanup(() => {
    registration.dispose()
    late()?.dispose()
  })

  // The dialog's search field takes typed keys, so the late row registers on its own shortly after opening.
  let timer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => clearTimeout(timer))
  const open = () => {
    late()?.dispose()
    setLate(undefined)
    clearTimeout(timer)
    timer = setTimeout(toggleLate, 1500)
    show()
  }
  const show = () =>
    props.context.ui.dialog.show(() => (
      <ConfigProvider config={Config.resolve(info, { terminalSuspend: true })} service={service}>
        <DialogConfig current={PluginSettings.rowID(plugin, "mode")} />
      </ConfigProvider>
    ))
  const toggleLate = () => {
    const current = late()
    if (current) {
      current.dispose()
      setLate(undefined)
      return
    }
    setLate(
      props.context.settings.register([
        {
          key: "late",
          title: "Late row",
          category: "Late plugin",
          description: "A row registered while the dialog is open",
          default: "on",
          values: ["on", "off"],
        },
      ]),
    )
  }
  const reset = () => {
    info = seed()
    open()
  }

  props.context.keymap.layer(() => ({
    commands: [
      { bind: "o", title: "Open settings", group: "Storybook", run: open },
      { bind: "l", title: "Toggle late row", group: "Storybook", run: toggleLate },
      { bind: "x", title: "Reset fixture", group: "Storybook", run: reset },
      {
        bind: "escape",
        title: "Back to storybook",
        group: "Storybook",
        run: () => props.context.ui.router.navigate({ type: "plugin", name: "storybook" }),
      },
    ],
  }))
  onMount(open)

  return (
    <box width={dimensions().width} height={dimensions().height} backgroundColor={props.context.theme.background.base}>
      <box flexGrow={1} />
      <StoryFooter
        context={props.context}
        title="storybook / plugin settings"
        details={[late() ? "late row registered" : "late row registers 1.5s after opening"]}
        controls={[
          { shortcut: "o", label: "open settings" },
          { shortcut: "l", label: "toggle late row" },
          { shortcut: "x", label: "reset" },
          { shortcut: "esc", label: "back" },
        ]}
      />
    </box>
  )
}

export const pluginSettingsStory: Story = {
  id: "plugin-settings",
  title: "Plugin settings",
  render: (context) => <PluginSettingsStory context={context} />,
}
