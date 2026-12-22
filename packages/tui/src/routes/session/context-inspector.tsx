import { createMemo, createResource, createSignal, For, Show } from "solid-js"
import { useTerminalDimensions } from "../../util/terminal-dimensions"
import { useClient } from "../../context/client"
import { useData } from "../../context/data"
import { Browser } from "../../ui/browser"
import { useTheme } from "../../context/theme"

export function ContextInspector(props: { sessionID: string }) {
  const client = useClient()
  const data = useData()
  const theme = useTheme()
  const [snapshot] = createResource(() =>
    client.api.experimental.session.contextSnapshot({ sessionID: props.sessionID }).then(
      (value) => ({ value, error: "" }),
      () => ({ value: null, error: "Snapshot unavailable on this server." }),
    ),
  )
  const [expanded, setExpanded] = createSignal<string[]>([])
  function toggle(group: string) {
    setExpanded((old) => (old.includes(group) ? old.filter((x) => x !== group) : [...old, group]))
  }
  return (
    <Show
      when={snapshot()?.value}
      fallback={
        <text fg={theme.text.base}>
          {snapshot.loading
            ? "Loading context…"
            : snapshot()?.error ||
              "No completed request retained. Snapshots expire on server restart or eviction. Esc to close."}
        </text>
      }
    >
      {(current) => {
        const info = current()
        const total = info.parts.reduce((sum, p) => sum + (p.tokens ?? 0), 0)
        const format = (value: number) => value.toLocaleString("en-US")
        const tokens = (value?: number | null) => (value == null ? "?" : "~" + format(value))
        const groups = Object.entries(Object.groupBy(info.parts, (p) => p.group)).map(([group, items = []]) => {
          const count = items.some((p) => p.tokens != null)
            ? items.reduce((sum, p) => sum + (p.tokens ?? 0), 0)
            : undefined
          const share = count !== undefined && total ? Math.round((count * 100) / total) + "%" : ""
          const children = items.map((p) => ({
            group,
            label: "  " + p.label,
            meta: tokens(p.tokens),
            text: p.text,
            header: false,
          }))
          return { group, items, children, meta: [tokens(count), share].filter(Boolean).join("  ") }
        })
        const rows = createMemo(() =>
          groups.flatMap((g) => {
            const open = expanded().includes(g.group)
            return [
              { group: g.group, label: `${open ? "▾" : "▸"} ${g.group}`, meta: g.meta, text: undefined, header: true },
              ...(open ? g.children : []),
            ]
          }),
        )
        const [parent, focusParent] = createSignal<string>()
        const used = info.input ?? total
        const pct = info.limit ? Math.round((used * 100) / info.limit) : undefined
        const filled = Math.min(16, Math.round(((pct ?? 0) * 16) / 100))
        const size = useTerminalDimensions()
        return (
          <Browser
            title="Context"
            subtitle={`${info.model}  ·  ${new Date(info.time).toLocaleString()}`}
            heading="Breakdown"
            summary={
              <box>
                <text fg={theme.text.base}>
                  <Show when={pct !== undefined && size().width >= 80}>
                    <span style={{ fg: theme.text.formfield.selected }}>{"━".repeat(filled)}</span>
                    <span style={{ fg: theme.text.muted }}>{"─".repeat(16 - filled)} </span>
                  </Show>
                  <b>
                    {info.input == null ? "~" : ""}
                    {format(used)}
                  </b>
                  {info.limit
                    ? ` / ${format(info.limit)} tokens  ·  ${pct}% used  ·  ${format(Math.max(0, info.limit - used))} left`
                    : " input tokens · limit unknown"}
                </text>
                <text fg={theme.text.muted}>
                  {data.session.status(props.sessionID) === "running" ? "Running · " : ""}Last completed request · draft
                  excluded{info.output ? ` · output cap ${format(info.output)}` : ""}
                </text>
              </box>
            }
            rows={rows()}
            selected={rows().find((row) => row.header && row.group === parent())}
            label={(row) => row.label}
            meta={(row) => row.meta}
            enter={(row) => (row.header ? (expanded().includes(row.group) ? "collapse" : "expand") : undefined)}
            select={(row) => {
              focusParent(row.group)
              toggle(row.group)
            }}
            preview={(row) => {
              const group = groups.find((g) => g.group === row.group)
              return (
                <box gap={1}>
                  <text fg={theme.text.base}>
                    <b>{row.header ? row.group : row.label}</b>
                  </text>
                  <text fg={theme.text.muted}>
                    {row.header
                      ? `${group?.items.length} ${group?.items.length === 1 ? "part" : "parts"}  ·  ${row.meta}`
                      : `${row.group}  ·  ${row.meta} tokens`}
                  </text>
                  <Show
                    when={row.header}
                    fallback={
                      <text fg={theme.text.base} wrapMode="word">
                        {row.text ?? "Content or size unavailable"}
                      </text>
                    }
                  >
                    <text fg={theme.text.muted}>Largest parts</text>
                    <box>
                      <For each={group?.items.toSorted((a, b) => (b.tokens ?? 0) - (a.tokens ?? 0)).slice(0, 6)}>
                        {(part) => (
                          <box flexDirection="row" gap={1}>
                            <text
                              fg={theme.text.base}
                              flexGrow={1}
                              flexShrink={1}
                              minWidth={0}
                              truncate
                              wrapMode="none"
                              height={1}
                            >
                              {part.label}
                            </text>
                            <text fg={theme.text.muted} flexShrink={0}>
                              {tokens(part.tokens)}
                            </text>
                          </box>
                        )}
                      </For>
                    </box>
                    <text fg={theme.text.muted}>
                      ~ Estimates use 4 characters per token. Shares exclude media and hidden content.
                      {info.input != null ? " The total above is provider-reported." : ""}
                    </text>
                  </Show>
                </box>
              )
            }}
          />
        )
      }}
    </Show>
  )
}
