import { allThemes, isThemeSource } from "./index"
import { configDirectories } from "../util/config-directories"
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"

export async function discoverThemes(directories: string[]) {
  const result: Record<string, unknown> = {}
  for (const directory of directories) {
    const themeDirectory = path.join(directory, "themes")
    const entries = await readdir(themeDirectory, { withFileTypes: true }).catch((error: unknown) => {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return []
      return Promise.reject(error)
    })
    const files = entries
      .filter((entry) => (entry.isFile() || entry.isSymbolicLink()) && path.extname(entry.name) === ".json")
      .map((entry) => path.join(themeDirectory, entry.name))
      .sort()
    for (const file of files) {
      result[path.basename(file, ".json")] = JSON.parse(await readFile(file, "utf8")) as unknown
    }
  }
  return result
}

export async function themeNames(config: string, directory: string) {
  const files = await discoverThemes(configDirectories(config, directory))
  return [
    ...new Set([...Object.keys(allThemes()), ...Object.keys(files).filter((name) => isThemeSource(files[name]))]),
  ].sort()
}
