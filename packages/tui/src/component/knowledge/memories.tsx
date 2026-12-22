import path from "node:path"
import { createMemo, createSignal, onMount, Show, Switch, Match, onCleanup } from "solid-js"
import { useRenderer } from "@opentui/solid"
import type { TextareaRenderable } from "@opentui/core"
import fuzzysort from "fuzzysort"
import { useClient } from "../../context/client"
import { useLocation } from "../../context/location"
import { useData } from "../../context/data"
import { useTheme, useThemes } from "../../context/theme"
import { useTuiTerminalEnvironment } from "../../context/runtime"
import { Keymap } from "../../context/keymap"
import { BrowserChoice } from "../../ui/browser-choice"
import { Browser } from "../../ui/browser"
import { openEditor } from "../../editor"
import { change, memoryRoot, note, notes, type Note } from "./files"

type Edit = { original?: Note; name: string; text: string }
export function Memories() {
  const api = useClient().api
  const location = useLocation()
  const directory = location.ref?.directory ?? useData().location.default().directory
  const local = useTuiTerminalEnvironment().localServer
  const theme = useTheme().surface("dialog")
  const syntax = useThemes().currentSyntax
  const renderer = useRenderer()
  const [all, setAll] = createSignal<Note[]>([])
  const [query, setQuery] = createSignal("")
  const [project, setProject] = createSignal("")
  const [status, setStatus] = createSignal("Loading memories…")
  const [mode, setMode] = createSignal<"list" | "name" | "move" | "delete" | "edit" | "discard" | "project">("list")
  const [edit, setEdit] = createSignal<Edit>({ name: "", text: "" })
  const [selected, setSelected] = createSignal<Note>()
  let editor: TextareaRenderable
  let root = ""
  let busy = false
  async function load(name?: string) {
    const folder = await memoryRoot(api, directory, local)
    const files = await notes(folder)
    root = folder
    setAll(files)
    setSelected(files.find((n) => n.name === name))
    setStatus("")
  }
  async function perform(fn: () => Promise<void>) {
    if (busy) return
    busy = true
    try {
      await fn()
    } catch (error) {
      setStatus(String(error))
    } finally {
      busy = false
    }
  }
  onMount(() => void perform(() => load()))
  const rows = createMemo(() => {
    const list = all().filter((n) => !project() || n.name.startsWith("projects/" + project() + "/"))
    if (!query()) return list
    return fuzzysort.go(query(), list, { keys: ["name", "text"] }).map((r) => r.obj)
  })
  const folders = () =>
    Array.from(
      new Set(
        all()
          .filter((n) => n.name.startsWith("projects/"))
          .map((n) => n.name.split("/")[1]),
      ),
    )
  function begin(next: ReturnType<typeof mode>, item?: Note) {
    if (!root || (!item && next !== "name")) return
    setSelected(item)
    setEdit({ name: item?.name ?? (project() ? `projects/${project()}/` : ""), original: item, text: item?.text ?? "" })
    setStatus("")
    setMode(next)
  }
  function save(remove = false) {
    const draft = edit()
    const text = mode() === "edit" ? editor.plainText : draft.text
    void perform(async () => {
      const i = draft.original ? rows().indexOf(draft.original) : -1
      const next = remove ? (rows()[i + 1] ?? rows()[i - 1])?.name : draft.name
      await change(root, draft.original, draft.name, remove ? undefined : text)
      await load(next)
      setMode("list")
    })
  }
  function cancel() {
    if (mode() === "edit" && editor.plainText !== (edit().original?.text ?? "")) {
      setEdit({ ...edit(), text: editor.plainText })
      return setMode("discard")
    }
    if (mode() === "discard") return setMode("edit")
    void perform(() => load(edit().original?.name))
    setMode("list")
  }
  const keymap = Keymap.use()
  onCleanup(
    keymap.intercept(
      "key",
      (ctx) => {
        const e = ctx.event
        if (mode() === "list" || mode() === "project") return
        if (busy) return ctx.consume()
        if (e.name === "escape" || (e.ctrl && e.name === "c")) {
          ctx.consume()
          cancel()
          return
        }
        if (e.ctrl && e.name === "s" && (mode() === "edit" || mode() === "discard")) {
          ctx.consume()
          save()
          return
        }
        if (mode() === "discard" && e.name === "d") {
          ctx.consume()
          setMode("list")
        }
        if (mode() === "delete" && e.name === "y") {
          ctx.consume()
          save(true)
        }
        if (mode() === "edit" && e.ctrl && e.name === "r" && edit().original) {
          ctx.consume()
          void perform(async () => {
            const current = await note(root, edit().name)
            if (!current) throw Error("Note no longer exists")
            setEdit({ ...edit(), original: current, text: editor.plainText })
            setStatus("Latest disk version below. Ctrl+S replaces it with the editor draft.\n" + current.text)
          })
        }
      },
      { priority: 105 },
    ),
  )
  return (
    <box flexGrow={1} minHeight={0}>
      <Show when={status()}>
        <scrollbox maxHeight={6}>
          <text fg={theme.text.muted}>{status()}</text>
        </scrollbox>
      </Show>
      <Switch>
        <Match when={mode() === "list"}>
          <Browser
            title="Memories"
            subtitle={project() || "All projects"}
            heading="Notes"
            rows={rows()}
            selected={selected()}
            search={setQuery}
            query={query()}
            empty={all().length ? "No matches" : "No memory notes"}
            label={(n) => (n.name.startsWith("projects/") ? n.name.split("/").slice(2).join("/") : n.name)}
            meta={(n) => (n.name.startsWith("projects/") ? n.name.split("/")[1] : "Global")}
            preview={(n) => {
              const match = query() ? fuzzysort.single(query(), n.text)?.indexes[0] : undefined
              return (
                <box gap={1}>
                  <box>
                    <text fg={theme.text.base}>
                      <b>{n.name}</b>
                    </text>
                    <text fg={theme.text.muted}>Modified {new Date(n.modified).toLocaleString()}</text>
                  </box>
                  <Show when={match !== undefined}>
                    <text fg={theme.text.muted}>
                      {n.text.slice(Math.max(0, (match ?? 0) - 35), (match ?? 0) + 100)}
                    </text>
                  </Show>
                  <markdown content={n.text} syntaxStyle={syntax()} conceal fg={theme.text.base} />
                </box>
              )
            }}
            actions={[
              { bind: "n", title: "new", run: () => begin("name") },
              { bind: "e", title: "edit", disabled: !rows().length, run: (n) => begin("edit", n) },
              {
                bind: "o",
                title: "external",
                disabled: !rows().length,
                run: (n) => {
                  if (n)
                    void perform(async () => {
                      const text = await openEditor({ renderer, value: n.text, cwd: root })
                      await load(n.name)
                      if (text !== undefined && text !== n.text) {
                        setEdit({ name: n.name, original: n, text })
                        setMode("edit")
                      }
                    })
                },
              },
              { bind: "m", title: "move/rename", disabled: !rows().length, run: (n) => begin("move", n) },
              { bind: "d", title: "delete", disabled: !rows().length, run: (n) => begin("delete", n) },
              { bind: "r", title: "reload", run: (n) => void perform(() => load(n?.name)) },
              {
                bind: "p",
                title: project() ? "all projects" : "project",
                run: () => {
                  if (project()) return setProject("")
                  const name = path.basename(directory)
                  if (folders().includes(name)) return setProject(name)
                  setMode("project")
                },
              },
            ]}
          />
        </Match>
        <Match when={mode() === "project"}>
          <Browser
            title="Choose project folder"
            heading="Projects"
            back={cancel}
            enter={() => "filter"}
            rows={folders()}
            label={(x) => x}
            preview={(x) => (
              <text fg={theme.text.base}>
                {all()
                  .filter((n) => n.name.startsWith("projects/" + x + "/"))
                  .map((n) => n.name.split("/").slice(2).join("/"))
                  .join("\n")}
              </text>
            )}
            select={(x) => {
              setProject(x)
              setMode("list")
            }}
            empty="No project notes yet. Esc to return."
          />
        </Match>
        <Match when={mode() === "name" || mode() === "move"}>
          <box flexGrow={1} alignItems="center" justifyContent="center" paddingX={2}>
            <box width="100%" maxWidth={72} backgroundColor={theme.background.raised.high} padding={2} gap={1}>
              <text fg={theme.text.base}>
                <b>{mode() === "move" ? "Move or rename note" : "New note"}</b>
              </text>
              <text fg={theme.text.muted}>
                Use a filename for global notes, or projects/folder/name.md for project notes.
              </text>
              <input
                focused
                value={edit().name}
                placeholder="name.md"
                focusedBackgroundColor={theme.background.formfield.focused}
                focusedTextColor={theme.text.formfield.focused}
                onSubmit={(value) => {
                  const name = value.trim()
                  if (!name || name.endsWith("/")) return setStatus("Enter a filename.")
                  setStatus("")
                  setEdit({ ...edit(), name: name.endsWith(".md") ? name : name + ".md" })
                  if (mode() === "move") save()
                  else setMode("edit")
                }}
              />
              <text fg={theme.text.muted}>Enter {mode() === "move" ? "move" : "continue"} Esc cancel</text>
            </box>
          </box>
        </Match>
        <Match when={mode() === "delete"}>
          <BrowserChoice
            title="Delete note?"
            description={edit().name}
            buttons={[
              { label: "Cancel", run: cancel },
              { label: "Delete (y)", run: () => save(true) },
            ]}
          />
        </Match>
        <Match when={mode() === "discard"}>
          <BrowserChoice
            title="Unsaved changes"
            description={edit().name}
            buttons={[
              { label: "Keep editing", run: cancel },
              { label: "Discard (d)", run: () => setMode("list") },
              { label: "Save", run: () => save() },
            ]}
          />
        </Match>
        <Match when={mode() === "edit"}>
          <box paddingX={2} paddingBottom={1} flexGrow={1} gap={1}>
            <text fg={theme.text.base}>
              <b>{edit().name}</b>
            </text>
            <textarea
              ref={(el) => (editor = el)}
              focused
              flexGrow={1}
              initialValue={edit().text}
              focusedTextColor={theme.text.formfield.focused}
              focusedBackgroundColor={theme.background.formfield.focused}
            />
            <text fg={theme.text.muted}>
              Ctrl+S save {edit().original ? "Ctrl+R compare with disk   " : ""}Esc back
            </text>
          </box>
        </Match>
      </Switch>
    </box>
  )
}
