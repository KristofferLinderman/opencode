/** @jsxImportSource @opentui/solid */
import { testRender } from "@opentui/solid"
import { ConfigProvider, resolve, useConfig } from "@opencode/tui/config"
import { Global } from "@opencode/util/global"
import { NodeFileSystem } from "@effect/platform-node"
import { Effect } from "effect"
import { Config } from "../src/config"
import { expect, test } from "bun:test"
import path from "node:path"
import { mkdir, realpath } from "node:fs/promises"
import { parse } from "jsonc-parser"
import { pluginCatalogKey, pluginRow, settings } from "@opencode/tui/config/settings"
import { isolatedEnv } from "./fixture/environment"
import { tmpdir } from "./fixture/tmpdir"

test("graphical clients list, edit and reset real terminal settings without opening a session", async () => {
  await using root = await tmpdir()
  const directory = root.path
  const cwd = path.join(directory, "project")
  const config = path.join(directory, "config")
  await Promise.all([mkdir(config), mkdir(cwd)])
  const env = isolatedEnv(directory, { OPENCODE_TUI_CHANNEL: "test" })
  const cli = async (...args: string[]) => {
    const child = Bun.spawn(
      [
        process.execPath,
        "--preload",
        require.resolve("@opentui/solid/preload"),
        path.join(import.meta.dir, "../src/index.ts"),
        "tui-settings",
        ...args,
      ],
      { cwd, env, stdout: "pipe", stderr: "pipe" },
    )
    const [stdout, stderr, status] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    return { stdout, stderr, status }
  }
  const file = Bun.file(path.join(config, "cli.json"))
  await Bun.write(file, '{\n// preserve this comment\n"session":{"tps":false},\n"other":42\n}\n')
  const shared = Bun.file(path.join(config, "opencode.jsonc"))
  await Bun.write(shared, '{"model":"demo/global"}')
  const project = Bun.file(path.join(cwd, "opencode.jsonc"))
  await Bun.write(project, '{"model":"demo/local"}')
  await Bun.write(
    path.join(env.XDG_STATE_HOME, "opencode", "test", "tui", pluginCatalogKey(await realpath(cwd)) + ".json"),
    JSON.stringify({
      rows: [
        pluginRow("list", {
          key: "marker",
          title: "Numbered list marker",
          category: "Input",
          description: "Marker",
          values: [".", ")"],
          default: ".",
        }),
      ],
    }),
  )
  const initial = await cli("list")
  expect({ status: initial.status, stderr: initial.stderr }).toEqual({ status: 0, stderr: "" })
  const data = JSON.parse(initial.stdout)
  const find = (keys: string[]) =>
    data.rows.find((row: { path: string[] }) => JSON.stringify(row.path) === JSON.stringify(keys))
  for (const setting of settings) expect(find(setting.path)).toBeDefined()
  expect(find(["keybinds", "app.exit"]).kind).toBe("shortcut")
  expect(find(["plugin_settings", "list", "marker"]).values).toEqual([".", ")"])
  expect(find(["shared", "Global", "model"]).value).toBe("demo/global")
  expect(find(["shared", "Project", "model"]).value).toBe("demo/local")
  const key = JSON.stringify(["session", "timestamps"])
  expect(find(["session", "timestamps"]).value).toBe("footer")
  const host = await Effect.runPromise(
    Config.Service.pipe(
      Effect.provide(Config.layer),
      Effect.provideService(Global.Service, Global.make({ config, state: directory })),
      Effect.provide(NodeFileSystem.layer),
    ),
  )
  const changed = Promise.withResolvers<void>()
  function CurrentTimestamp() {
    const current = useConfig()
    const label = () => {
      const layout = current.data.session.timestamps ?? "footer"
      if (layout === "divider") changed.resolve()
      return layout
    }
    return <text>{label()}</text>
  }
  const renderer = await testRender(
    () => (
      <ConfigProvider
        config={resolve({}, { terminalSuspend: true })}
        service={{
          path: host.path,
          get: () => Effect.runPromise(host.get()),
          update: (edit) => Effect.runPromise(host.update(edit)),
        }}
      >
        <CurrentTimestamp />
      </ConfigProvider>
    ),
    { width: 40, height: 5 },
  )
  const original = find(["session", "timestamps"]).revision
  try {
    await renderer.renderOnce()
    expect(renderer.captureCharFrame()).toContain("footer")
    const save = await cli("set", key, '"divider"', "--expected", original)
    expect({ status: save.status, stderr: save.stderr }).toEqual({ status: 0, stderr: "" })
    expect(parse(await file.text())).toMatchObject({ other: 42, session: { timestamps: "divider", tps: false } })
    await changed.promise
    await renderer.renderOnce()
    expect(renderer.captureCharFrame()).toContain("divider")
  } finally {
    renderer.renderer.destroy()
  }
  expect(await file.text()).toContain("// preserve this comment")
  const before = await file.text()
  expect((await cli("set", key, '"nowhere"')).status).not.toBe(0)
  expect(await file.text()).toBe(before)
  expect((await cli("reset", key, "--expected", original)).status).not.toBe(0)
  expect(await file.text()).toBe(before)
  expect((await cli("reset", key)).status).toBe(0)
  expect(parse(await file.text()).session).toEqual({ tps: false })
  expect((await cli("set", '["shared","Project","model"]', '"demo/updated"')).status).toBe(0)
  expect(await project.json()).toEqual({ model: "demo/updated" })
  expect(await shared.json()).toEqual({ model: "demo/global" })
  const broken = '{ "session": {"tps": "broken"}, "keep": true }'
  await Bun.write(file, broken)
  expect((await cli("set", key, '"divider"')).status).not.toBe(0)
  expect(await file.text()).toBe(broken)
  expect(await Bun.file(path.join(env.XDG_STATE_HOME, "opencode", "service-local.json")).exists()).toBe(false)
  // Seven cold CLI starts from source outgrow the 5s default on a loaded runner.
}, 30_000)
