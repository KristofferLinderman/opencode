import { NodeServices } from "@effect/platform-node"
import { Console, Effect, Stdio } from "effect"
import { TerminalCapabilities } from "effect/cli"
import { Commands } from "../../src/commands/commands"
import { Runtime } from "../../src/framework/runtime"
import { OPENCODE_VERSION } from "../../src/version"

export async function renderHelp(args: ReadonlyArray<string>) {
  const pages: string[] = []
  await Effect.runPromise(
    Runtime.run(Commands, [], { version: OPENCODE_VERSION }).pipe(
      Effect.provideService(
        Console.Console,
        Object.assign(Object.create(console), { log: (page: string) => pages.push(page) }),
      ),
      // Help renders in-process, so pin plain output instead of inheriting the runner's TTY or FORCE_COLOR.
      Effect.provideService(TerminalCapabilities.TerminalCapabilities, {
        canColor: false,
        canAnimate: false,
        canPrompt: false,
      }),
      Effect.provide(Stdio.layerTest({ args: Effect.succeed(args) })),
      Effect.provide(NodeServices.layer),
    ),
  )
  return { exitCode: 0, stdout: pages.join("\n"), stderr: "" }
}