/** @jsxImportSource @opentui/solid */
import { testRender } from "@opentui/solid"
import { expect, test } from "bun:test"
import type { Setting } from "@opencode/plugin/tui/context"
import { TextareaRenderable } from "@opentui/core"
import { createSignal, getOwner, onCleanup, onMount } from "solid-js"
import { DialogConfig } from "../../src/component/dialog-config"
import { Config, ConfigProvider } from "../../src/config"
import { Keymap } from "../../src/context/keymap"
import { ThemeProvider } from "../../src/context/theme"
import { PluginContext } from "../../src/plugin/context"
import { PluginSettings } from "../../src/plugin/settings"
import { DialogProvider, useDialog } from "../../src/ui/dialog"
import { Toast, ToastProvider } from "../../src/ui/toast"
import { emptyThemeSource, tmpdir } from "../fixture/fixture"
import { TestTuiContexts } from "../fixture/tui-environment"

const mode: Setting = {
  key: "mode",
  title: "Acme mode",
  category: "Acme",
  description: "Mode",
  default: "calm",
  values: ["calm", "busy"],
}
const label: Setting = {
  key: "label",
  title: "Acme label",
  category: "Acme",
  description: "Label",
  default: "acme",
  text: true,
  validate: (value) => (value.length > 5 ? "Too long" : undefined),
}
const late: Setting = {
  key: "late",
  title: "Aardvark late",
  category: "Acme",
  description: "Late",
  default: "on",
  values: ["on", "off"],
}

async function mount(directory: string, info: Config.Info) {
  const saved: Config.Info[] = []
  let current = info
  const service: Config.Interface = {
    get: async () => current,
    update: async (update) => {
      const draft = structuredClone(current)
      update(draft)
      current = draft
      saved.push(draft)
      return draft
    },
  }
  const [rows, setRows] = createSignal<PluginSettings.PluginSetting[]>([
    { plugin: "acme", setting: mode },
    { plugin: "acme", setting: label },
  ])
  const app = await testRender(
    () => (
      <TestTuiContexts directory={directory} paths={{ state: directory }}>
        <ConfigProvider
          config={Config.resolve(
            { ...info, experimental: { "new-designs": false }, theme: { name: "opencode-classic" } },
            { terminalSuspend: true, environment: {} },
          )}
          service={service}
        >
          <ThemeProvider mode="dark" source={emptyThemeSource}>
            <Keymap.Provider>
              <ToastProvider>
                {/* The dialog reads only the settings rows of the plugin provider. */}
                <PluginContext.Provider value={{ settings: rows } as never}>
                  <DialogProvider>
                    {(() => {
                      const dialog = useDialog()
                      onMount(() =>
                        dialog.replace(() => <DialogConfig current={PluginSettings.rowID("acme", "mode")} />),
                      )
                      return null
                    })()}
                  </DialogProvider>
                  <Toast />
                </PluginContext.Provider>
              </ToastProvider>
            </Keymap.Provider>
          </ThemeProvider>
        </ConfigProvider>
      </TestTuiContexts>
    ),
    { width: 100, height: 40, kittyKeyboard: true },
  )
  return { app, saved, setRows }
}

test("a hand-edited invalid value is shown as invalid, toasted, and repaired by ←/→", async () => {
  await using temporary = await tmpdir()
  const harness = await mount(temporary.path, { plugin_settings: { acme: { mode: "turbo" } } })
  try {
    harness.app.renderer.start()
    await harness.app.waitForFrame(
      (frame) => frame.includes("Acme mode") && frame.includes("turbo (invalid)") && frame.includes("1 plugin setting is invalid"),
    )
    harness.app.mockInput.pressArrow("right")
    await harness.app.waitForFrame(() => harness.saved.length === 1)
    expect(harness.saved[0].plugin_settings).toEqual({ acme: { mode: "calm" } })
  } finally {
    harness.app.renderer.destroy()
  }
})

test("a row registered while the dialog is open keeps the selection on the same setting", async () => {
  await using temporary = await tmpdir()
  const harness = await mount(temporary.path, {})
  try {
    harness.app.renderer.start()
    await harness.app.waitForFrame((frame) => frame.includes("Acme mode"))
    // Sorted before the selected row, so an index-based selection would move to it.
    harness.setRows((rows) => [{ plugin: "acme", setting: late }, ...rows])
    await harness.app.waitForFrame((frame) => frame.includes("Aardvark late"))
    harness.app.mockInput.pressArrow("right")
    await harness.app.waitForFrame(() => harness.saved.length === 1)
    expect(harness.saved[0].plugin_settings).toEqual({ acme: { mode: "busy" } })
  } finally {
    harness.app.renderer.destroy()
  }
})

test("a text row blocks invalid input and saves valid input", async () => {
  await using temporary = await tmpdir()
  const harness = await mount(temporary.path, {})
  try {
    harness.app.renderer.start()
    await harness.app.waitForFrame((frame) => frame.includes("Acme label"))
    harness.app.mockInput.pressArrow("down")
    harness.app.mockInput.pressEnter()
    await harness.app.waitForFrame(
      (frame) =>
        frame.includes("Leave empty to reset") &&
        harness.app.renderer.currentFocusedRenderable instanceof TextareaRenderable,
    )
    harness.app.mockInput.typeText("toolong")
    harness.app.mockInput.pressEnter()
    await harness.app.waitForFrame((frame) => frame.includes("Too long"))
    expect(harness.saved).toEqual([])
  } finally {
    harness.app.renderer.destroy()
  }
})

// The app mounts the plugin provider below the dialog provider, so dialogs see plugin rows only through the owner
// a component inside the plugin provider lends them.
test("plugin rows show when the plugin provider is mounted below the dialog provider", async () => {
  await using temporary = await tmpdir()
  const info: Config.Info = {}
  const service: Config.Interface = { get: async () => info, update: async () => info }
  const app = await testRender(
    () => (
      <TestTuiContexts directory={temporary.path} paths={{ state: temporary.path }}>
        <ConfigProvider
          config={Config.resolve(
            { experimental: { "new-designs": false }, theme: { name: "opencode-classic" } },
            { terminalSuspend: true, environment: {} },
          )}
          service={service}
        >
          <ThemeProvider mode="dark" source={emptyThemeSource}>
            <Keymap.Provider>
              <ToastProvider>
                <DialogProvider>
                  <PluginContext.Provider value={{ settings: () => [{ plugin: "acme", setting: mode }] } as never}>
                    {(() => {
                      const dialog = useDialog()
                      onCleanup(dialog.provideContexts(getOwner()))
                      onMount(() =>
                        dialog.replace(() => <DialogConfig current={PluginSettings.rowID("acme", "mode")} />),
                      )
                      return null
                    })()}
                  </PluginContext.Provider>
                </DialogProvider>
              </ToastProvider>
            </Keymap.Provider>
          </ThemeProvider>
        </ConfigProvider>
      </TestTuiContexts>
    ),
    { width: 100, height: 40, kittyKeyboard: true },
  )
  try {
    app.renderer.start()
    await app.waitForFrame((frame) => frame.includes("Acme mode"))
  } finally {
    app.renderer.destroy()
  }
})
