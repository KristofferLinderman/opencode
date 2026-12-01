import type { MiniSettings } from "../mini/types"

export function resolveMiniSettings(config?: { mini?: Partial<MiniSettings> }): MiniSettings {
  return {
    thinking: config?.mini?.thinking ?? "show",
    tools: config?.mini?.tools ?? "hide",
    shell_output: config?.mini?.shell_output ?? "hide",
    turn_summary: config?.mini?.turn_summary ?? "show",
    footer: config?.mini?.footer ?? "show",
    splash: config?.mini?.splash ?? "show",
    work_spinner: config?.mini?.work_spinner ?? "block-soft-slide",
    mono: config?.mini?.mono ?? false,
  }
}
