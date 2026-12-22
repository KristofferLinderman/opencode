import path from "node:path"
import { createSignal, createMemo, Show, onMount, onCleanup, Switch, Match } from "solid-js"
import type { SessionInfo } from "@opencode/client"
import { useClient } from "../../context/client"
import { useSessionLinks } from "../../ui/session-link"
import { useTheme, useThemes } from "../../context/theme"
import { useTuiPaths, useTuiTerminalEnvironment } from "../../context/runtime"
import { Keymap } from "../../context/keymap"
import { BrowserChoice } from "../../ui/browser-choice"
import { Browser } from "../../ui/browser"
import { memoryRoot } from "./files"
import { apply, distill, type Proposal } from "./distill"

export function Distiller(props: { session: SessionInfo }) {
  const api = useClient().api
  const links = useSessionLinks()
  const syntax = useThemes().currentSyntax
  const paths = useTuiPaths()
  const local = useTuiTerminalEnvironment().localServer
  const theme = useTheme().surface("dialog")
  const [query, setQuery] = createSignal("")
  const [sessions, setSessions] = createSignal([props.session])
  const [selected, setSelected] = createSignal([props.session])
  const [edits, setEdits] = createSignal<Proposal[]>([])
  const [checked, setChecked] = createSignal<Proposal[]>([])
  const [status, setStatus] = createSignal("")
  const [mode, setMode] = createSignal<"pick" | "loading" | "review" | "confirm" | "done">("pick")
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  const filtered = createMemo(() =>
    sessions().filter((s) =>
      [s.title, s.location.directory, s.id].join(" ").toLowerCase().includes(query().toLowerCase()),
    ),
  )
  async function load() {
    let cursor: string | undefined
    do {
      const page = await api.session.list(
        { limit: 100, order: "desc", cursor, parentID: null, archived: false },
        { signal: controller.signal },
      )
      setSessions((old) => [...old, ...page.data.filter((s) => s.id !== props.session.id)])
      cursor = page.cursor.next ?? undefined
    } while (cursor)
  }
  onMount(() => void load().catch((error) => setStatus(String(error))))
  async function analyze() {
    if (!selected().length) return
    setMode("loading")
    setStatus("Comparing selected conversations with existing knowledge… Esc cancels")
    try {
      const root = await memoryRoot(api, props.session.location.directory, local)
      const result = await distill(api, selected(), root, paths.home, controller.signal)
      setEdits(result.edits)
      setChecked([])
      setStatus(result.warnings.join("\n"))
      setMode("review")
    } catch (error) {
      setStatus(String(error))
      setMode("pick")
    }
  }
  function toggleSession(s: SessionInfo) {
    setSelected((old) => (old.includes(s) ? old.filter((x) => x !== s) : [...old, s]))
  }
  function toggle(item?: Proposal) {
    if (item) setChecked((old) => (old.includes(item) ? old.filter((x) => x !== item) : [...old, item]))
  }
  async function commit() {
    setMode("loading")
    setStatus("Saving reviewed changes…")
    const report = await apply(checked())
    setStatus([...report, `Skipped ${edits().length - checked().length} unchecked changes`].join("\n"))
    setMode("done")
  }
  Keymap.createLayer(() => ({
    mode: "modal",
    enabled: () => mode() === "confirm",
    commands: [
      { bind: "y", title: "Apply", run: () => void commit() },
      { bind: "n", title: "Return to review", run: () => void setMode("review") },
    ],
  }))
  Keymap.createLayer(() => ({
    mode: "modal",
    enabled: () => mode() === "done",
    commands: [{ bind: "r", title: "Refresh", run: () => void analyze() }],
  }))
  return (
    <box flexGrow={1} minHeight={0}>
      <Show when={status()}>
        <scrollbox maxHeight={mode() === "done" ? undefined : 6} flexGrow={mode() === "done" ? 1 : 0} paddingX={2}>
          <text fg={theme.text.muted}>{status()}</text>
        </scrollbox>
      </Show>
      <Switch>
        <Match when={mode() === "pick"}>
          <Browser
            title="Distill"
            subtitle={`1 of 2  ·  ${selected().length} selected`}
            heading="Sessions"
            checked={(s) => selected().includes(s)}
            enter={() => "toggle"}
            select={toggleSession}
            rows={filtered()}
            query={query()}
            search={setQuery}
            label={(s) => s.title ?? s.id}
            meta={(s) => path.basename(s.location.directory)}
            preview={(s) => (
              <box gap={1}>
                <text fg={theme.text.base}>
                  <b>{s.title ?? s.id}</b>
                </text>
                <box>
                  <text fg={theme.text.muted}>Project</text>
                  <text fg={theme.text.base}>{s.location.directory}</text>
                </box>
                <box>
                  <text fg={theme.text.muted}>Last active</text>
                  <text fg={theme.text.base}>{new Date(s.time.updated).toLocaleString()}</text>
                </box>
                <text fg={theme.text.muted}>{s.id}</text>
                <text fg={theme.text.muted}>
                  Check sessions to analyze together. Review each proposed edit before saving.
                </text>
              </box>
            )}
            actions={[{ bind: "ctrl+s", title: "analyze", disabled: !selected().length, run: () => void analyze() }]}
          />
        </Match>
        <Match when={mode() === "review"}>
          <Browser
            title="Review changes"
            subtitle={`2 of 2  ·  ${checked().length} approved`}
            heading="Proposals"
            checked={(e) => checked().includes(e)}
            select={toggle}
            enter={() => "toggle"}
            back={() => setMode("pick")}
            rows={edits()}
            empty="No new durable knowledge to save."
            label={(e) => e.reason}
            meta={(e) => path.basename(e.file.name)}
            preview={(e) => (
              <box gap={1}>
                <text fg={theme.text.base}>
                  <b>{e.reason}</b>
                </text>
                <text fg={theme.text.muted}>
                  {e.file.scope} · {path.join(e.file.root, e.file.name)}
                </text>
                <markdown ref={links} syntaxStyle={syntax()} content={"Sources: " + e.sources.join(", ")} />
                <box>
                  <Show when={e.before}>
                    <text bg={theme.diff.background.removed} fg={theme.text.base}>
                      {"- " + e.before.replaceAll("\n", "\n- ")}
                    </text>
                  </Show>
                  <Show when={e.after}>
                    <text bg={theme.diff.background.added} fg={theme.text.base}>
                      {"+ " + e.after.replaceAll("\n", "\n+ ")}
                    </text>
                  </Show>
                </box>
                <Show when={e.file.original}>
                  {(original) => (
                    <box>
                      <text fg={theme.text.muted}>Original</text>
                      <text fg={theme.text.base}>{original().text}</text>
                    </box>
                  )}
                </Show>
              </box>
            )}
            actions={[
              {
                bind: "ctrl+s",
                title: "apply",
                disabled: !checked().length,
                run: () => {
                  if (checked().length) setMode("confirm")
                },
              },
              { bind: "r", title: "refresh proposals", run: () => void analyze() },
            ]}
          />
        </Match>
        <Match when={mode() === "confirm"}>
          <BrowserChoice
            title="Apply approved changes?"
            description={`${checked().length} selected · ${edits().length - checked().length} skipped`}
            buttons={[
              { label: "Review (n)", run: () => setMode("review") },
              { label: "Apply (y)", run: () => void commit() },
            ]}
          />
        </Match>
        <Match when={mode() === "done"}>
          <text fg={theme.text.muted}> Esc close r refresh proposals</text>
        </Match>
      </Switch>
    </box>
  )
}
