import { tmpdir } from "./fixture/fixture"
import path from "node:path"
import { mkdir } from "node:fs/promises"
import { takeDraft } from "../src/component/prompt/draft-stash"
import { test, expect, afterEach } from "bun:test"
import { createAppFixture } from "./fixture/app"
import { directory, json } from "./fixture/tui-client"
import { waitForHighlightedFrame } from "./fixture/frame"

const session = {
  id: "ses_knowledge",
  title: "Knowledge",
  projectID: "proj_test",
  location: { directory },
  cost: 0,
  tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
  time: { created: 0, updated: 0 },
}
const answer = {
  type: "assistant",
  id: "assistant-alpha",
  agent: "build",
  model: { id: "fixture", providerID: "fixture" },
  time: { created: 1, completed: 3 },
  content: [{ type: "text", text: "Choose alpha instead" }],
}
afterEach(() => {
  takeDraft(session.id)
  takeDraft("ses_destination")
})
function fixture(root?: string) {
  return createAppFixture({
    args: { sessionID: session.id },
    local: !!root,
    fetch: async (url, req) => {
      if (root && url.pathname === "/api/reference")
        return json({
          location: { directory },
          data: [{ name: "files", path: root, source: { type: "local", path: root } }],
        })
      if (url.pathname.endsWith("/generate/text"))
        return json({
          data: {
            text: JSON.stringify({
              questions: [],
              edits: ["Blue", "Green"].map((after) => ({
                after,
                target: "0",
                before: "",
                reason: "color",
                sources: [session.id],
              })),
            }),
          },
        })
      if (url.pathname.endsWith("/generate")) return json({ data: { text: "Continue debugging" } })
      if (url.pathname === "/api/session" && req.method === "POST")
        return json({ data: { ...session, id: "ses_destination" } })
      if (url.pathname === "/api/session/ses_destination") return json({ data: { ...session, id: "ses_destination" } })
      if (url.pathname === "/api/session/ses_destination/message") return json({ data: [], cursor: {} })
      if (root && url.pathname === "/api/session/" + session.id)
        return json({ data: { ...session, location: { directory: root } } })
      if (url.pathname === "/api/session")
        return json({ data: [root ? { ...session, location: { directory: root } } : session], cursor: {} })
      if (url.pathname === `/api/session/${session.id}`) return json({ data: session })
      if (url.pathname.endsWith("/message"))
        return json({
          data: [answer, { type: "user", id: "user-alpha", time: { created: 0 }, text: "Which one?" }],
          cursor: {},
        })
      if (url.pathname.endsWith("/inbox") || url.pathname.endsWith("/permission")) return json({ data: [] })
      if (url.pathname.endsWith("/context/snapshot"))
        return json({
          data: {
            time: 1,
            model: "fixture",
            limit: 2000,
            input: 100,
            parts: [
              { group: "System", label: "Important", text: "First fragment", tokens: 4 },
              ...Array.from({ length: 23 }, (_, i) => ({
                group: "System",
                label: "Part " + (i + 1),
                text: "Body " + (i + 1),
                tokens: 1,
              })),
              { group: "Attachments", label: "image/png", text: null, tokens: null },
            ],
          },
        })
    },
  })
}

test("selection reply quotes only the selected assistant text", async () => {
  await using app = await fixture()
  await waitForHighlightedFrame(app, (f) => f.includes("Choose alpha instead"))
  // Rows can still shift after the text paints, which would move the drag target.
  await app.waitForVisualIdle({ quietFrames: 3 })
  const lines = app.captureCharFrame().split("\n")
  const y = lines.findIndex((l) => l.includes("Choose alpha"))
  const x = lines[y].indexOf("alpha")
  await app.mockMouse.drag(x, y, x + 4, y)
  await app.waitForFrame((f) => f.includes("Reply"))
  app.mockInput.pressKey("r")
  await app.waitForFrame((f) => f.includes("> alpha"))
  expect(app.renderer.getSelection()).toBeNull()
  await app.mockInput.typeText("reply normally")
  await app.waitForFrame((f) => f.includes("reply normally"))
})

test("typing clears the reply shortcut before the next character", async () => {
  await using app = await fixture()
  await waitForHighlightedFrame(app, (f) => f.includes("Choose alpha instead"))
  // Rows can still shift after the text paints, which would move the drag target.
  await app.waitForVisualIdle({ quietFrames: 3 })
  const lines = app.captureCharFrame().split("\n")
  const y = lines.findIndex((l) => l.includes("Choose alpha"))
  const x = lines[y].indexOf("alpha")
  await app.mockMouse.drag(x, y, x + 4, y)
  await app.waitForFrame((f) => f.includes("Reply"))
  await app.mockInput.typeText("art")
  await app.waitForFrame((f) => f.includes("art") && !f.includes("Reply"))
  expect(app.captureCharFrame()).not.toContain("> alpha")
})

test("inspect request and return to session", async () => {
  await using app = await fixture()
  await waitForHighlightedFrame(app, (f) => f.includes("Choose alpha instead"))
  await app.mockInput.typeText("/context")
  await app.waitForFrame((f) => f.includes("Inspect context"))
  app.mockInput.pressEnter()
  await app.waitForFrame((f) => f.includes("┃ ▸ System"))
  expect(app.captureCharFrame()).toContain("enter/space expand")
  app.mockInput.pressKey("j")
  await app.waitForFrame((f) => /┃ ▸ Attachments +\?/.test(f))
  app.mockInput.pressEnter()
  app.mockInput.pressArrow("down")
  await app.waitForFrame((f) => f.includes("Content or size unavailable") && /image\/png +\?/.test(f))
  app.mockInput.pressKey("k")
  app.mockInput.pressArrow("up")
  app.mockInput.pressKey(" ")
  await app.waitForFrame((f) => f.includes("┃ ▾ System"))
  app.mockInput.pressArrow("down")
  await app.waitForFrame((f) => f.includes("First fragment") && f.includes("┃   Important"))
  app.mockInput.pressEscape()
  await app.waitForFrame((f) => !f.includes("Last completed request"))
})

test("mouse reply uses the selection before pointer focus clears it", async () => {
  await using app = await fixture()
  await waitForHighlightedFrame(app, (f) => f.includes("Choose alpha instead"))
  // Rows can still shift after the text paints, which would move the drag target.
  await app.waitForVisualIdle({ quietFrames: 3 })
  const lines = app.captureCharFrame().split("\n")
  const y = lines.findIndex((l) => l.includes("Choose alpha"))
  const x = lines[y].indexOf("alpha")
  await app.mockMouse.drag(x, y, x + 4, y)
  await app.waitForFrame((f) => f.includes("Reply"))
  const rows = app.captureCharFrame().split("\n")
  const row = rows.findIndex((l) => l.includes("Reply"))
  expect(row).toBe(y - 1)
  expect(Math.abs(rows[row].indexOf("↩") + 5 - (x + 2))).toBeLessThanOrEqual(1)
  await app.mockMouse.click(rows[row].indexOf("Reply"), row)
  await app.waitForFrame((f) => f.includes("> alpha"))
})

test("handoff falls back to an editable destination without submitting", async () => {
  await using app = await fixture()
  await waitForHighlightedFrame(app, (f) => f.includes("Choose alpha instead"))
  await app.mockInput.typeText("/handoff")
  await app.waitForFrame((f) => f.includes("Hand off"))
  app.mockInput.pressEnter()
  await app.mockInput.typeText("Only alpha")
  app.mockInput.pressEnter()
  await app.waitForFrame((f) => f.includes("Review in this pane?"))
  app.mockInput.pressEnter()
  await app.waitForFrame((f) => f.includes("Continue debugging") && f.includes("Original session: ses_knowledge"))
  await app.mockInput.typeText("!edit")
  await app.waitForFrame((f) => f.includes("!edit"))
})

test("memory editor saves only after review", async () => {
  await using tmp = await tmpdir()
  await mkdir(path.join(tmp.path, "memory"))
  await using app = await fixture(tmp.path)
  await waitForHighlightedFrame(app, (f) => f.includes("Choose alpha instead"))
  await app.mockInput.typeText("/memories")
  await app.waitForFrame((f) => f.includes("Manage memories"))
  app.mockInput.pressEnter()
  await app.waitForFrame((f) => f.includes("No memory notes") && !f.includes("Loading memories"))
  app.mockInput.pressKey("n")
  await app.waitForFrame((f) => f.includes("New note"))
  await app.mockInput.typeText("remember")
  app.mockInput.pressEnter()
  await app.waitForFrame((f) => f.includes("Ctrl+S save"))
  await app.mockInput.typeText("Hello panda")
  app.mockInput.pressEscape()
  await app.waitForFrame((f) => f.includes("Unsaved changes"))
  app.mockInput.pressKey("s", { ctrl: true })
  await app.waitForFrame((f) => f.includes("┃ remember.md"))
  expect(await Bun.file(path.join(tmp.path, "memory/remember.md")).text()).toBe("Hello panda")
})

test("distillation shows reviewed proposals and applies only selected edits", async () => {
  await using tmp = await tmpdir()
  await mkdir(path.join(tmp.path, "memory"))
  await using app = await fixture(tmp.path)
  await waitForHighlightedFrame(app, (f) => f.includes("Choose alpha instead"))
  await app.mockInput.typeText("/distill")
  await app.waitForFrame((f) => f.includes("Distill session knowledge"))
  app.mockInput.pressEnter()
  await app.waitForFrame((f) => f.includes("1 selected"))
  app.mockInput.pressKey("s", { ctrl: true })
  await app.waitForFrame((f) => f.includes("0 approved"))
  await app.waitForFrame((f) => f.includes("┃ [ ] color") && f.includes("+ Blue"))
  app.mockInput.pressArrow("down")
  await app.waitForFrame((f) => f.includes("+ Green"))
  app.mockInput.pressEnter()
  await app.waitForFrame((f) => f.includes("1 approved") && f.includes("┃ [✓] color"))
  app.mockInput.pressArrow("up")
  await app.waitForFrame((f) => f.includes("┃ [ ] color") && f.includes("+ Blue"))
  app.mockInput.pressKey("s", { ctrl: true })
  await app.waitForFrame((f) => f.includes("Apply approved changes?"))
  app.mockInput.pressKey("y")
  await app.waitForFrame((f) => f.includes("Applied 1"))
  expect(await Bun.file(path.join(tmp.path, "memory/user.md")).text()).toBe("Green\n")
})

test("context keeps the cursor visible across scrolling, resize and narrow preview", async () => {
  await using app = await fixture()
  await waitForHighlightedFrame(app, (f) => f.includes("Choose alpha instead"))
  await app.mockInput.typeText("/context")
  await app.waitForFrame((f) => f.includes("Inspect context"))
  app.mockInput.pressEnter()
  await app.waitForFrame((f) => f.includes("┃ ▸ System"))
  app.resize(52, 21)
  await app.waitForFrame((f) => f.includes("┃ ▸ System") && !f.includes("Largest parts"))
  app.mockInput.pressEnter()
  await app.waitForFrame((f) => f.includes("┃ ▾ System"))
  for (let i = 0; i < 24; i++) app.mockInput.pressArrow("down")
  await app.waitForFrame((f) => f.includes("┃   Part 23"))
  app.mockInput.pressEnter()
  await app.waitForFrame((f) => f.includes("Body 23"))
  app.mockInput.pressEscape()
  await app.waitForFrame((f) => f.includes("┃   Part 23"))
  app.resize(110, 30)
  await app.waitForFrame((f) => f.includes("┃   Part 23") && f.includes("Body 23"))
})

test("memory filter, preview and cancel delete preserve the selected note", async () => {
  await using tmp = await tmpdir()
  await mkdir(path.join(tmp.path, "memory"))
  await Bun.write(path.join(tmp.path, "memory/a.md"), "First body")
  await Bun.write(path.join(tmp.path, "memory/b.md"), "Second body")
  await using app = await fixture(tmp.path)
  await waitForHighlightedFrame(app, (f) => f.includes("Choose alpha instead"))
  await app.mockInput.typeText("/memories")
  await app.waitForFrame((f) => f.includes("Manage memories"))
  app.mockInput.pressEnter()
  await app.waitForFrame((f) => f.includes("┃ a.md"))
  app.mockInput.pressArrow("down")
  await waitForHighlightedFrame(app, (f) => f.includes("┃ b.md") && f.includes("Second body"))
  app.mockInput.pressKey("d")
  await app.waitForFrame((f) => f.includes("Delete note?"))
  app.mockInput.pressEnter()
  await app.waitForFrame((f) => f.includes("┃ b.md"))
  app.mockInput.pressKey("/")
  await app.waitForFrame((f) => f.includes("Search…"))
  await app.mockInput.typeText("jk ")
  await app.waitForFrame((f) => f.includes("jk "))
  app.mockInput.pressKey("u", { ctrl: true })
  await app.mockInput.typeText("First")
  app.mockInput.pressEnter()
  await app.waitForFrame((f) => f.includes("┃ a.md") && !f.includes("b.md"))
  app.mockInput.pressEscape()
  await app.waitForFrame((f) => f.includes("b.md"))
})
