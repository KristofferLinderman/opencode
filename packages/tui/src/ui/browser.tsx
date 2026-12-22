import { createEffect, createMemo, createSignal, For, Show, type JSX } from "solid-js"
import { useTerminalDimensions } from "../util/terminal-dimensions"
import type { BoxRenderable, ScrollBoxRenderable } from "@opentui/core"
import { Keymap } from "../context/keymap"
import { useTheme } from "../context/theme"
import { reconcileSelection, revealSelectionOffset } from "./select-controller"
import { useDialog } from "./dialog"

type BrowserProps<T> = {
  title: string
  subtitle?: string
  summary?: JSX.Element
  heading: string
  rows: readonly T[]
  label: (row: T) => string
  meta?: (row: T) => string
  checked?: (row: T) => boolean
  preview: (row: T) => JSX.Element
  actions?: { bind: string; title: string; run: (row: T | undefined) => void; disabled?: boolean }[]
  search?: (query: string) => void
  query?: string
  empty?: string
  select?: (row: T) => void
  back?: () => void
  enter?: (row: T) => string | undefined
  selected?: T
}

export function Browser<T>(props: BrowserProps<T>) {
  const theme = useTheme().surface("dialog")
  const dialog = useDialog()
  const size = useTerminalDimensions()
  const narrow = () => size().width < 80
  const [detail, setDetail] = createSignal(false)
  const [index, setIndex] = createSignal(0)
  createEffect(() => {
    if (props.selected === undefined) return
    const next = props.rows.indexOf(props.selected)
    if (next >= 0) setIndex(next)
  })
  const [search, setSearch] = createSignal(false)
  const [height, setHeight] = createSignal(1)
  const active = () => reconcileSelection(index(), props.rows.length)
  const item = createMemo(() => props.rows[active()])
  const start = createMemo(
    (offset: number) =>
      revealSelectionOffset(offset, { count: props.rows.length, limit: height(), selected: active() }),
    0,
  )
  const visible = createMemo(() => props.rows.slice(start(), start() + height()))
  let preview: ScrollBoxRenderable | undefined
  function move(to: number) {
    setIndex(reconcileSelection(to, props.rows.length))
    if (preview && !preview.isDestroyed) preview.scrollTo(0)
  }
  const action = () => {
    const row = item()
    if (row === undefined) return
    return props.enter?.(row) ?? (narrow() && !detail() ? "preview" : undefined)
  }
  function select() {
    const row = item()
    if (row === undefined) return
    if (props.enter?.(row)) return props.select?.(row)
    if (narrow()) setDetail(true)
  }
  function back() {
    if (search()) return void setSearch(false)
    if (detail()) return void setDetail(false)
    if (props.query) {
      props.search?.("")
      move(0)
      return
    }
    if (props.back) return props.back()
    dialog.clear()
  }
  const actions = createMemo(() => [
    ...(search()
      ? [{ bind: "return", title: "done", run: () => void setSearch(false) }]
      : [
          ...(action() ? [{ bind: "return,space", title: action(), run: select }] : []),
          ...(props.checked && narrow() && !detail()
            ? [{ bind: "right", title: "preview", run: () => void setDetail(true) }]
            : []),
          ...(props.search
            ? [
                {
                  bind: "/",
                  title: "search",
                  run: () => {
                    setDetail(false)
                    setSearch(true)
                  },
                },
              ]
            : []),
          ...(props.actions ?? [])
            .filter((a) => !a.disabled)
            .map((a) => ({ bind: a.bind, title: a.title, run: () => a.run(item()) })),
        ]),
    {
      bind: "escape",
      title: search() || detail() ? "back" : props.query ? "clear filter" : props.back ? "back" : "close",
      run: back,
    },
  ])
  Keymap.createLayer(() => ({
    mode: "modal",
    commands: [
      { bind: search() ? "up" : "up,k", title: "Previous", run: () => move(active() - 1) },
      { bind: search() ? "down" : "down,j", title: "Next", run: () => move(active() + 1) },
      ...actions(),
    ],
  }))
  return (
    <box flexGrow={1} flexBasis={0} minHeight={0} paddingX={2} paddingBottom={1} gap={1}>
      <box flexDirection="row" gap={2}>
        <text flexShrink={0} fg={theme.text.base}>
          <b>{props.title}</b>
        </text>
        <text flexGrow={1} height={1} wrapMode="none" fg={theme.text.muted}>
          {props.subtitle ?? ""}
        </text>
        <text flexShrink={0} fg={theme.text.muted} onMouseUp={back}>
          {detail() ? "‹ Back" : "Esc"}
        </text>
      </box>
      {props.summary}
      <Show
        when={search()}
        fallback={
          <Show when={props.query}>
            <text fg={theme.text.muted}>Filter: {props.query}</text>
          </Show>
        }
      >
        <input
          focused
          value={props.query ?? ""}
          placeholder="Search…"
          focusedBackgroundColor={theme.background.formfield.focused}
          focusedTextColor={theme.text.formfield.focused}
          onInput={(q) => {
            props.search?.(q)
            move(0)
          }}
        />
      </Show>
      <box flexGrow={1} flexBasis={0} minHeight={0} flexDirection="row" gap={2}>
        <Show when={!narrow() || !detail()}>
          <box width={narrow() ? "100%" : "42%"} minHeight={0}>
            <box flexDirection="row" paddingX={1} marginBottom={1}>
              <text flexGrow={1} fg={theme.text.muted}>
                {props.heading}
              </text>
              <text fg={theme.text.muted}>{props.rows.length ? `${active() + 1} / ${props.rows.length}` : ""}</text>
            </box>
            <box
              flexGrow={1}
              flexBasis={0}
              minHeight={0}
              overflow="hidden"
              onSizeChange={function (this: BoxRenderable) {
                setHeight(Math.max(1, this.height))
              }}
              onMouseScroll={(e) => move(active() + (e.scroll?.direction === "up" ? -1 : 1))}
            >
              <For each={visible()} fallback={<text fg={theme.text.muted}>{props.empty ?? "No matches"}</text>}>
                {(row, i) => {
                  const current = () => active() === start() + i()
                  const [hover, setHover] = createSignal(false)
                  const color = () => (current() ? theme.text.action.primary.focused : theme.text.base)
                  return (
                    <box
                      flexDirection="row"
                      height={1}
                      gap={1}
                      paddingRight={1}
                      backgroundColor={
                        current()
                          ? theme.background.action.primary.focused
                          : hover()
                            ? theme.background.action.primary.hovered
                            : undefined
                      }
                      onMouseOver={() => setHover(true)}
                      onMouseOut={() => setHover(false)}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return
                        move(start() + i())
                        setSearch(false)
                        select()
                      }}
                    >
                      <text selectable={false} fg={color()}>
                        {current() ? "┃" : " "}
                      </text>
                      <Show when={props.checked}>
                        <text
                          selectable={false}
                          flexShrink={0}
                          fg={current() ? color() : theme.text.formfield.selected}
                        >
                          {props.checked?.(row) ? "[✓]" : "[ ]"}
                        </text>
                      </Show>
                      <text
                        selectable={false}
                        flexGrow={1}
                        flexShrink={1}
                        minWidth={0}
                        wrapMode="none"
                        truncate
                        fg={color()}
                      >
                        {props.label(row)}
                      </text>
                      <Show when={props.meta}>
                        <text
                          selectable={false}
                          flexShrink={0}
                          maxWidth="43%"
                          wrapMode="none"
                          truncate
                          fg={current() ? color() : theme.text.muted}
                        >
                          {props.meta?.(row)}
                        </text>
                      </Show>
                    </box>
                  )
                }}
              </For>
            </box>
          </box>
        </Show>
        <Show when={!narrow() || detail()}>
          <box
            flexGrow={1}
            flexBasis={0}
            minWidth={0}
            minHeight={0}
            border={narrow() ? [] : ["left"]}
            borderColor={theme.border.base}
            paddingLeft={narrow() ? 0 : 2}
          >
            <Show when={item()} keyed>
              {(row) => (
                <scrollbox ref={(el) => (preview = el)} flexGrow={1} minHeight={0}>
                  {props.preview(row)}
                </scrollbox>
              )}
            </Show>
          </box>
        </Show>
      </box>
      <box
        flexDirection="row"
        flexWrap="wrap"
        columnGap={2}
        flexShrink={0}
        border={["top"]}
        borderColor={theme.border.base}
      >
        <text fg={theme.text.muted}>{search() ? "↑↓" : "↑↓ / j k"} move</text>
        <For each={actions()}>
          {(a) => (
            <text selectable={false} onMouseUp={a.run} fg={theme.text.muted}>
              <span style={{ fg: theme.text.base }}>
                {a.bind === "return,space"
                  ? "enter/space"
                  : a.bind === "return"
                    ? "enter"
                    : a.bind === "escape"
                      ? "esc"
                      : a.bind}
              </span>{" "}
              {a.title}
            </text>
          )}
        </For>
      </box>
    </box>
  )
}
