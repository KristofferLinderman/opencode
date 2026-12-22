import { createSignal } from "solid-js"
import { Keymap } from "../context/keymap"
import { useTheme } from "../context/theme"
import { DialogButtons, type DialogButton } from "./dialog"

export function BrowserChoice(props: { title: string; description: string; buttons: DialogButton[] }) {
  const [active, setActive] = createSignal(0)
  const theme = useTheme().surface("dialog")
  const move = (delta: number) => setActive((i) => (i + delta + props.buttons.length) % props.buttons.length)
  Keymap.createLayer(() => ({
    mode: "modal",
    commands: [
      { bind: "left", title: "Previous choice", run: () => void move(-1) },
      { bind: "right", title: "Next choice", run: () => void move(1) },
      { bind: "tab", title: "Next choice", run: () => void move(1) },
      { bind: "return", title: "Choose", run: () => props.buttons[active()].run() },
      { bind: "escape", title: "Back", run: () => props.buttons[0].run() },
    ],
  }))
  return (
    <box flexGrow={1} justifyContent="center" alignItems="center" paddingX={2}>
      <box width="100%" maxWidth={68} backgroundColor={theme.background.raised.high} padding={2} gap={1}>
        <text fg={theme.text.base}>
          <b>{props.title}</b>
        </text>
        <text fg={theme.text.muted}>{props.description}</text>
        <DialogButtons active={active()} buttons={props.buttons} onActive={setActive} />
      </box>
    </box>
  )
}
