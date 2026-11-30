import { hostname } from "node:os"
import { createSignal } from "solid-js"

// process.cwd() is process-global, so its reactive mirror is too. The version signal only makes reads tracked.
const [version, setVersion] = createSignal(0)

/** The TUI process's working directory, tracked so readers update when it follows the active session. */
export function processDirectory() {
  version()
  return process.cwd()
}

/**
 * Moves the TUI process into `directory` so terminal workspace managers follow the active session: Herdr and
 * similar tools read the foreground process cwd, and pane labels follow OSC 7. Returns the error when the folder
 * can't be entered; the working directory is then unchanged.
 */
export function followDirectory(directory: string) {
  if (directory === process.cwd()) return
  try {
    process.chdir(directory)
  } catch (error) {
    return error
  }
  process.env.PWD = directory
  setVersion((value) => value + 1)
  reportDirectory(directory)
}

/** Returns to the launch directory and reports the shell's own folder again, since OSC 7 outlives the process. */
export function restoreDirectory(origin: { readonly directory: string; readonly pwd: string | undefined }) {
  if (process.cwd() !== origin.directory) {
    try {
      process.chdir(origin.directory)
    } catch {
      return
    }
    setVersion((value) => value + 1)
  }
  if (origin.pwd === undefined) delete process.env.PWD
  if (origin.pwd !== undefined) process.env.PWD = origin.pwd
  if (reported) reportDirectory(origin.pwd ?? origin.directory)
  reported = false
}

// OpenTUI has no control for OSC 7, so it goes straight to stdout (the renderer runs in passthrough mode). A
// frame still being drained under backpressure could split around it; that costs at most one garbled frame.
let reported = false

function reportDirectory(directory: string) {
  if (!process.stdout.isTTY || process.platform === "win32") return
  reported = true
  const url = directory.split("/").map(encodeURIComponent).join("/")
  process.stdout.write(`\x1b]7;file://${hostname()}${url}\x07`)
}
