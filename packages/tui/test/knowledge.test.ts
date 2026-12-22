import { expect, test } from "bun:test"
import { symlink } from "node:fs/promises"
import path from "node:path"
import { tmpdir } from "./fixture/fixture"
import { change, note, notes } from "../src/component/knowledge/files"
import { mergeEdits, apply } from "../src/component/knowledge/distill"
import { sourcePane } from "../src/routes/session/handoff"

test("reviewed memory changes preserve unchecked edits and refuse concurrent maintenance", async () => {
  await using tmp = await tmpdir()
  const root = tmp.path
  await change(root, undefined, "user.md", "green\ncats")
  const original = await note(root, "user.md")
  const file = { root, original, name: "user.md", scope: "Global" }
  const edit = { file, before: "green", after: "blue", reason: "correction", sources: ["ses_one"] }
  const other = { ...edit, before: "cats", after: "pandas" }
  expect(mergeEdits("green\ncats", [other, edit])).toBe("blue\npandas")
  expect(() => mergeEdits("green\ncats", [edit, edit])).toThrow("Overlapping")
  expect((await apply([edit]))[0]).toContain("Applied")
  expect((await apply([other]))[0]).toContain("changed on disk")
  const current = await note(root, "user.md")
  expect(current?.text).toBe("blue\ncats")
  await change(root, current, "projects/fork/user.md", current?.text)
  const moved = await notes(root)
  expect(moved.map((n) => n.name)).toEqual(["projects/fork/user.md"])
  await change(root, moved[0], moved[0].name)
  expect(await notes(root)).toEqual([])
})

test("memory editor rejects collisions, traversal and linked folders", async () => {
  await using tmp = await tmpdir()
  await using outside = await tmpdir()
  await symlink(outside.path, path.join(tmp.path, "linked"), "junction")
  await change(tmp.path, undefined, "note.md", "one")
  for (const name of ["note.md", "../note.md", "linked/note.md", "/note.md"])
    await expect(change(tmp.path, undefined, name, "two")).rejects.toThrow()
  expect(await notes(outside.path)).toEqual([])
  expect((await notes(tmp.path))[0].text).toBe("one")
})

test("handoff identifies the exact terminal even when another pane is focused", () => {
  const layout = JSON.stringify({
    spaces: [
      {
        tabs: [
          {
            terminals: [
              { terminal: "a", pane: "1" },
              { terminal: "b", pane: "2" },
            ],
          },
        ],
      },
    ],
  })
  expect(sourcePane(layout, "b")).toBe("2")
  expect(() => sourcePane(layout, "unknown")).toThrow()
})
