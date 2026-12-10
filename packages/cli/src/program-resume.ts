import { closeSync, openSync, writeSync } from "node:fs"
import { basename } from "node:path"

// Never pass the per-terminal token to the server, tools, or plugin environment.
const token = process.env.OSC7577_TOKEN
delete process.env.OSC7577_TOKEN

export function programResume(standalone: boolean) {
  // A Bun source invocation doesn't have a portable executable entry point.
  if (!token || process.platform === "win32" || basename(process.execPath) === "bun") return

  const encode = (value: string) => Buffer.from(value).toString("base64")
  const terminal = process.env.HC_TERMINAL_ID
  const socket = process.env.HC_TERMINAL_SOCKET
  let previous: string | undefined
  let labeling: Promise<unknown> = Promise.resolve()
  return (session: string | undefined, directory?: string) => {
    const argv = session
      ? [
          "/bin/sh",
          "-c",
          '"$@"; exec "${SHELL:-/bin/sh}" -l',
          "sh",
          process.execPath,
          ...(standalone ? ["--standalone"] : []),
          "--session",
          session,
          "--require-session",
        ]
      : undefined
    const action = argv ? `argv=${argv.map(encode).join(",")}${directory ? `:cwd=${encode(directory)}` : ""}` : "clear=1"
    if (action === previous || (!session && previous === undefined)) return
    const body = `pid=${process.pid}:time=${Math.floor(Date.now() / 1000)}:${action}`
    const mac = new Bun.CryptoHasher("sha256").update(`${body}:${token}`).digest("hex")
    let fd: number | undefined
    try {
      fd = openSync("/dev/tty", "w")
      writeSync(fd, `\x1b]7577;${body}:mac=${mac}\x07`)
      previous = action
      if (terminal && socket) {
        const value = session ? `${standalone ? "standalone" : "local"}:${session}` : ""
        labeling = labeling.then(() => {
          const child = Bun.spawn(["hc", "label", terminal, `herdr.opencode-session=${value}`], {
            env: { ...process.env, HC_SOCKET: socket },
            stdin: "ignore",
            stdout: "ignore",
            stderr: "ignore",
          })
          return child.exited
        }).catch(() => undefined)
      }
    } catch {
      // The pane can disappear before a route change reaches its terminal.
    } finally {
      if (fd !== undefined) closeSync(fd)
    }
  }
}
