import { TextareaRenderable } from "@opentui/core"
import { expect, test } from "bun:test"
import { createAppFixture } from "./fixture/app"
import { copyPlugin } from "./fixture/fixture"

test("a slot that renders bare text crashes only its own contribution", async () => {
  await using plugin = await copyPlugin("slot-string")
  await using setup = await createAppFixture({ config: { animations: false, plugins: [plugin.directory] } })
  await setup.ready
  await setup.waitForFrame(
    (frame) => frame.includes("Plugin still alive") && frame.includes("fixture.slot-string crashed in slot home.footer"),
  )
  expect(setup.captureCharFrame()).not.toContain("hello from a plugin")
})

test("a dialog that throws while rendering closes instead of crashing the app", async () => {
  await using plugin = await copyPlugin("dialog-throw")
  await using setup = await createAppFixture({ config: { animations: false, plugins: [plugin.directory] } })
  await setup.ready
  // The broken dialog is closed, so focus returns to the prompt, but after the crash toast draws. Keys typed before
  // that are dropped, so wait for the focus too.
  await setup.waitForFrame(
    (frame) =>
      frame.includes("fixture.dialog-throw crashed in dialog") &&
      setup.renderer.currentFocusedRenderable instanceof TextareaRenderable,
  )
  await setup.mockInput.typeText("still usable")
  await setup.waitForFrame((frame) => frame.includes("still usable"))
})
