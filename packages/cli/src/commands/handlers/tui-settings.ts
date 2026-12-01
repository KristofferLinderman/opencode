import path from "node:path"
import { readFile } from "node:fs/promises"
import { isDeepStrictEqual } from "node:util"
import { Effect, Option, Schema } from "effect"
import { Global } from "@opencode/util/global"
import { themeNames } from "@opencode/tui/theme/discovery"
import { pluginCatalogKey } from "@opencode/tui/config/settings"
import { Config } from "../../config"
import { catalog, readValue, revision, setValue, type Row } from "../../config/settings-catalog"
import { sharedSettings, writeShared } from "../../config/shared-settings"
import { Runtime } from "../../framework/runtime"
import { Commands } from "../commands"
import { OPENCODE_CHANNEL } from "../../version"

const pluginRows = Schema.fromJsonString(
  Schema.Struct({
    rows: Schema.Array(
      Schema.Struct({
        path: Schema.Tuple([Schema.Literal("plugin_settings"), Schema.String, Schema.String]),
        title: Schema.String,
        description: Schema.String,
        category: Schema.String,
        default: Schema.Unknown,
        keywords: Schema.optional(Schema.Array(Schema.String)),
        values: Schema.optional(Schema.Array(Schema.Unknown)),
        labels: Schema.optional(Schema.Array(Schema.String)),
        step: Schema.optional(Schema.Number),
        min: Schema.optional(Schema.Number),
        max: Schema.optional(Schema.Number),
        kind: Schema.optional(Schema.Literal("text")),
        readonly: Schema.optional(Schema.String),
      }),
    ),
  }),
)

export default Runtime.handler(
  Commands.commands["tui-settings"],
  Effect.fn("cli.tui-settings")(function* (input) {
    const config = yield* Config.Service
    const global = yield* Global.Service
    const cwd = process.cwd()
    const directory = path.dirname(config.path)
    const storage = path.join(global.state, process.env.OPENCODE_TUI_CHANNEL ?? OPENCODE_CHANNEL, "tui")
    const snapshot = yield* Effect.tryPromise(() =>
      readFile(path.join(storage, pluginCatalogKey(cwd) + ".json"), "utf8").catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined
        throw error
      }),
    )
    const plugins = snapshot === undefined ? undefined : yield* Schema.decodeUnknownEffect(pluginRows)(snapshot)
    const themes = yield* Effect.tryPromise(() => themeNames(directory, cwd))
    const rows: Row[] = [...catalog(themes), ...(plugins?.rows ?? []).map((row) => ({ ...row, path: [...row.path] }))]
    const inline = Config.inlineConfig()
    const shared = yield* Effect.tryPromise(() => sharedSettings(directory, cwd, global.home, themes)).pipe(
      Effect.match({
        onSuccess: (rows) => ({ rows, warning: undefined }),
        onFailure: (error) => ({ rows: [], warning: "Shared settings unavailable: " + error.cause }),
      }),
    )
    const current = yield* config.get()
    const describe = (row: Row) => {
      const value = readValue(current, row.path)
      return {
        ...row,
        revision: revision(config.path, value),
        value: value === undefined ? row.default : value,
        overridden: value !== undefined,
        readonly:
          row.readonly ??
          (readValue(inline, row.path) !== undefined ? "Overridden by inline CLI configuration." : undefined),
      }
    }
    const expected = Option.getOrUndefined(input.expected)
    if (input.action === "list") {
      if (Option.isSome(input.path) || Option.isSome(input.value))
        return yield* Effect.fail(new Error("list takes no arguments"))
      console.log(
        JSON.stringify({
          version: 1,
          directory: cwd,
          warning: shared.warning,
          pluginCatalog: plugins !== undefined,
          rows: [...rows.map(describe), ...shared.rows],
        }),
      )
      return
    }
    if (Option.isNone(input.path) || (input.action === "set") !== Option.isSome(input.value))
      return yield* Effect.fail(new Error("Expected set <path> <value> or reset <path>"))
    const keys = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Array(Schema.String)))(input.path.value)
    if (keys.some((key) => ["__proto__", "prototype", "constructor"].includes(key)))
      return yield* Effect.fail(new Error("Invalid setting path"))
    const row = [...rows.map(describe), ...shared.rows].find((item) => isDeepStrictEqual(item.path, keys))
    if (!row || row.readonly) return yield* Effect.fail(new Error(row?.readonly ?? "Unknown setting"))
    const value = Option.isSome(input.value)
      ? yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))(input.value.value)
      : undefined
    if (
      value !== undefined &&
      ((row.values && !row.values.some((item) => isDeepStrictEqual(item, value))) ||
        (row.step &&
          (typeof value !== "number" ||
            (row.min !== undefined && value < row.min) ||
            (row.max !== undefined && value > row.max))))
    )
      return yield* Effect.fail(new Error("Value outside the available choices or range"))
    if (row.path[0] === "shared") {
      yield* Effect.tryPromise(() => writeShared(row, value, path.join(global.state, "locks"), expected))
      return
    }
    if (row.kind === "text" && value !== undefined && typeof value !== "string")
      return yield* Effect.fail(new Error("Expected text"))
    yield* config.update((draft) => {
      if (expected !== undefined && expected !== revision(config.path, readValue(draft, keys)))
        throw new Error("Setting changed elsewhere. Refresh before editing.")
      setValue(draft, keys, value)
    })
  }),
)
