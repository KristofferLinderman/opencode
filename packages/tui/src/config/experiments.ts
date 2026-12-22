import type { ConfigFlag } from "@opencode/schema/config/flag"
export type Experiment = {
  id: string
  title: string
  description: string
  /** Whether the experiment is on when the config does not set it. */
  default?: boolean
  /**
   * The feature flag the entry switches, whose id is its key in the TUI config. A flag is on by default in local and
   * dev builds, so the entry shows its resolved value rather than only the config's.
   */
  flag?: ConfigFlag.Key
}

// In-flight features anyone can opt into. Each entry is temporary: an
// experiment either graduates (delete the entry, make the behavior
// unconditional) or dies (delete the entry and the branch it gated).
export const experiments: Experiment[] = [
  {
    id: "new-designs",
    title: "New designs",
    description: "Preview the new TUI designs",
    default: true,
  },
  {
    id: "client-mcp",
    title: "TUI tools",
    description: "Let the agent open terminals in this TUI (requires server support)",
  },
  {
    id: "session-find",
    title: "Find in session",
    description: "Search the open session's messages with /find or <leader>f",
  },
  {
    id: "compaction_fold",
    title: "Fold compactions",
    description: "Show a finished compaction as one line that opens its summary",
  },
  {
    id: "terminal-results",
    title: "Terminal result badges",
    description: "Report unread completions and errors to terminals that support OSC 7501",
  },
  {
    id: "rich_media",
    title: "Rich media",
    description: "Inline video, a fullscreen media viewer and picture-in-picture",
    flag: "rich_media",
  },
]
