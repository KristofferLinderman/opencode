import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { readFileSync, unlinkSync } from "node:fs"
import { writeFile, rm } from "node:fs/promises"
import path from "node:path"
import { Schema } from "effect"
import type { OpenCodeClient, SessionInfo } from "@opencode/client"
import { emptyPrompt } from "../../prompt/history"
import { useTuiPaths, useTuiTerminalEnvironment } from "../../context/runtime"
import { useConfig } from "../../config"
import { useRoute } from "../../context/route"
import { useDialog } from "../../ui/dialog"
import { DialogSelect } from "../../ui/dialog-select"
import { useTheme } from "../../context/theme"

const run = promisify(execFile)
const layout = Schema.fromJsonString(
  Schema.Struct({
    spaces: Schema.Array(
      Schema.Struct({
        tabs: Schema.Array(
          Schema.Struct({
            terminals: Schema.Array(Schema.Struct({ terminal: Schema.String, pane: Schema.String })),
          }),
        ),
      }),
    ),
  }),
)

export function sourcePane(json: string, terminal: string) {
  const panes = Schema.decodeUnknownSync(layout)(json)
    .spaces.flatMap((space) => space.tabs.flatMap((tab) => tab.terminals))
    .filter((t) => t.terminal === terminal)
  if (panes.length !== 1) throw Error("Source pane not found")
  return panes[0].pane
}

function draftFile(state: string, id: string) {
  return path.join(state, "handoff-" + encodeURIComponent(id) + ".md")
}

export function takeHandoff(state: string, id: string) {
  if (process.env.OPENCODE_HANDOFF_ID !== id) return
  delete process.env.OPENCODE_HANDOFF_ID
  const file = draftFile(state, id)
  const text = readFileSync(file, "utf8")
  unlinkSync(file)
  return { ...emptyPrompt(), text }
}

export function useHandoff() {
  const dialog = useDialog()
  const route = useRoute()
  const config = useConfig()
  const paths = useTuiPaths()
  const terminal = useTuiTerminalEnvironment()
  const theme = useTheme()
  return async (api: OpenCodeClient, source: SessionInfo, focus?: string) => {
    const controller = new AbortController()
    const signal = controller.signal
    dialog.replace(
      () => <text fg={theme.text.base}>Preparing handoff… Esc to cancel</text>,
      () => controller.abort(),
    )
    const result = await api.session.generate(
      {
        sessionID: source.id,
        prompt: `Write only an editable first prompt to continue this work in a fresh session. Scope: ${focus?.trim() || "current objective"}. Include relevant constraints, decisions and reasons, files and verified state, failed approaches, unresolved questions and next action. Distinguish assumptions. Omit unrelated history, credentials and raw logs. Do not execute the task.`,
      },
      { signal },
    )
    if (signal.aborted) return
    if (!result.text.trim()) throw Error("Empty handoff")
    const text = `${result.text.trim()}\n\nOriginal session: ${source.id} (consult only if needed)`
    const destination = await api.session.create({
      location: source.location,
      model: source.model,
      agent: source.agent,
    })
    if (signal.aborted) return
    const here = () => {
      dialog.clear()
      route.navigate({ type: "session", sessionID: destination.id, prompt: { ...emptyPrompt(), text } })
    }
    if (config.data.session.handoff === "same") return here()
    const file = draftFile(paths.state, destination.id)
    const split = async (signal: AbortSignal) => {
      const id = process.env.HC_TERMINAL_ID
      if (!id || !terminal.localServer) throw Error("Herdr unavailable")
      const pane = sourcePane((await run("herdr-app", ["ls"], { signal })).stdout, id)
      const argv = [
        "env",
        "OPENCODE_HANDOFF_ID=" + destination.id,
        "opencode",
        source.location.directory,
        "--session",
        destination.id,
        "--require-session",
      ]
      await writeFile(file, text, { flag: "wx", mode: 0o600 })
      await run("herdr-app", ["do", "pane.split", JSON.stringify({ pane, direction: "right", argv })], {
        signal,
      }).catch(async (error) => {
        await rm(file, { force: true })
        throw error
      })
    }
    async function openPane(active: AbortSignal): Promise<void> {
      try {
        await split(active)
        if (!active.aborted) dialog.clear()
      } catch (error) {
        if (active.aborted) return
        dialog.replace(() => (
          <DialogSelect
            title="Review in this pane?"
            options={[
              { title: "Review here", value: "here", description: String(error) },
              { title: "Retry Herdr with the same draft", value: "retry" },
              { title: "Cancel", value: "cancel" },
            ]}
            onSelect={(option) => {
              if (option.value === "here") return here()
              if (option.value === "cancel") return dialog.clear()
              const retry = new AbortController()
              dialog.replace(
                () => <text fg={theme.text.base}>Opening Herdr…</text>,
                () => retry.abort(),
              )
              void openPane(retry.signal)
            }}
          />
        ))
      }
    }
    await openPane(signal)
  }
}
