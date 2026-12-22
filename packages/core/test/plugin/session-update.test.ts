import { expect } from "bun:test"
import { Plugin } from "@opencode/core/plugin"
import { PluginHost } from "@opencode/core/plugin/host"
import { Session } from "@opencode/core/session"
import { SessionTitle } from "@opencode/core/session/title"
import { Effect, Layer } from "effect"
import { testEffect } from "../lib/effect"
import { makePluginTestLayer, PluginTestLayer } from "./fixture"

const it = testEffect(PluginTestLayer)
const titled: [string, string | undefined][] = []
const withTitles = testEffect(
  makePluginTestLayer(undefined, undefined, [
    SessionTitle.node.replace(
      Layer.succeed(
        SessionTitle.Service,
        SessionTitle.Service.of({
          generate: (sessionID, automatic) => Effect.sync(() => void titled.push([sessionID, automatic])),
        }),
      ),
    ),
  ]),
)

it.live("plugins archive sessions through session.update", () =>
  Effect.gen(function* () {
    const plugins = yield* Plugin.Service
    const sessions = yield* Session.Service
    const context = yield* PluginHost.make(plugins, "test")
    const session = yield* context.session.create()

    yield* context.session.update({ sessionID: session.id, archived: true })
    const archived = yield* sessions.get(session.id)
    expect(archived.time.archived).toBeDefined()

    yield* context.session.update({ sessionID: session.id, title: "still archived" })
    expect((yield* sessions.get(session.id)).time.archived).toEqual(archived.time.archived)
  }),
)

it.live("plugins unarchive sessions through session.update", () =>
  Effect.gen(function* () {
    const plugins = yield* Plugin.Service
    const sessions = yield* Session.Service
    const context = yield* PluginHost.make(plugins, "test")
    const session = yield* context.session.create()
    yield* sessions.archive(session.id)

    yield* context.session.update({ sessionID: session.id, archived: false })
    expect((yield* sessions.get(session.id)).time.archived).toBeUndefined()
  }),
)

withTitles.live("plugins generate a title explicitly, at the session's location", () =>
  Effect.gen(function* () {
    const plugins = yield* Plugin.Service
    const context = yield* PluginHost.make(plugins, "test")
    const session = yield* context.session.create({ title: "Named" })

    yield* context.session.title.generate({ sessionID: session.id })
    yield* context.session.title.generate({ sessionID: session.id, automatic: "Named" })
    expect(titled).toEqual([
      [session.id, undefined],
      [session.id, "Named"],
    ])
  }),
)
