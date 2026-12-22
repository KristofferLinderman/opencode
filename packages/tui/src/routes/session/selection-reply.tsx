import { createSignal, onCleanup, Show } from "solid-js"
import { Portal, useRenderer } from "@opentui/solid"
import { useTerminalDimensions } from "../../util/terminal-dimensions"
import { stringWidth } from "../../util/string-width"
import { BoxRenderable, type Renderable } from "@opentui/core"
import { Keymap } from "../../context/keymap"
import { useTheme } from "../../context/theme"
import type { PromptRef } from "../../component/prompt"

export function SelectionReply(props: { prompt?: PromptRef }) {
  const renderer = useRenderer()
  const dimensions = useTerminalDimensions()
  const theme = useTheme()
  const shortcuts = Keymap.useShortcuts()
  const [picked, setPicked] = createSignal<{ text: string; x: number; y: number }>()
  const [hovered, setHovered] = createSignal(false)
  const state = () => (hovered() ? "hovered" : "focused")
  const label = " ↩ Reply "
  const key = () => shortcuts.get("session.reply")
  const width = () => stringWidth(label) + (key() ? stringWidth(key() ?? "") + 2 : 0)
  function update() {
    const selection = renderer.getSelection()
    if (!selection || selection.isDragging) return setPicked(undefined)
    const nodes = selection.selectedRenderables.filter((node) => node.hasSelection())
    const ids = new Set(
      nodes.map((node) => {
        let target: Renderable | null = node
        while (target && !target.id.startsWith("reply:")) target = target.parent
        return target?.id.split(":")[1]
      }),
    )
    const text = selection.getSelectedText()
    if (ids.size !== 1 || ids.has(undefined) || !text.trim()) return setPicked(undefined)
    const bounds = selection.bounds
    const bottom = bounds.y + bounds.height
    const y = bounds.y > 0 ? bounds.y - 1 : bottom < dimensions().height ? bottom : -1
    setHovered(false)
    setPicked({ text, x: bounds.x + bounds.width / 2, y })
  }
  const finish = () => queueMicrotask(update)
  renderer.on("selection", finish)
  onCleanup(() => renderer.off("selection", finish))
  function reply() {
    const item = picked()
    if (!item || !props.prompt?.quote?.(item.text)) return
    renderer.clearSelection()
    setPicked(undefined)
  }
  // OpenTUI emits selection on completion but not on clear or the next drag.
  const dismiss = () => {
    if (!picked()) return
    const selection = renderer.getSelection()
    if (!selection || selection.isDragging) setPicked(undefined)
  }
  const keymap = Keymap.use()
  // Dragging a selection focuses the transcript. Send printable keys back to the draft.
  onCleanup(
    keymap.intercept(
      "key",
      ({ event }) => {
        if (!renderer.getSelection()) return dismiss()
        if (
          picked() &&
          !event.ctrl &&
          !event.meta &&
          !event.super &&
          event.sequence.length === 1 &&
          event.sequence >= " "
        )
          props.prompt?.focus()
      },
      { priority: 102 },
    ),
  )
  onCleanup(keymap.intercept("key:after", dismiss))
  renderer.addPostProcessFn(dismiss)
  onCleanup(() => renderer.removePostProcessFn(dismiss))
  Keymap.createLayer(() => ({
    enabled: () => !!picked(),
    commands: [{ id: "session.reply", title: "Reply to selection", group: "Session", run: reply }],
  }))
  return (
    <Show when={picked()}>
      {(item) => (
        <Show when={item().y >= 0}>
          <Portal
            ref={(container) => {
              if (!(container instanceof BoxRenderable)) return
              // Selection bounds are terminal coordinates, independent of tabs and sidebars.
              container.position = "absolute"
              container.left = 0
              container.top = 0
              container.zIndex = 2000
            }}
          >
            <box
              position="absolute"
              top={item().y}
              left={Math.max(0, Math.min(Math.round(item().x - width() / 2), dimensions().width - width()))}
              flexDirection="row"
              backgroundColor={theme.background.action.primary[state()]}
              onMouseOver={() => setHovered(true)}
              onMouseOut={() => setHovered(false)}
              onMouseDown={(e) => {
                e.stopPropagation()
                e.preventDefault()
                reply()
              }}
            >
              <text selectable={false} fg={theme.text.action.primary[state()]}>
                <b>{label}</b>
              </text>
              <Show when={key()}>
                {(shortcut) => (
                  <text
                    selectable={false}
                    fg={theme.text.action.secondary.focused}
                    bg={theme.background.action.secondary.focused}
                  >{` ${shortcut()} `}</text>
                )}
              </Show>
            </box>
          </Portal>
        </Show>
      )}
    </Show>
  )
}
