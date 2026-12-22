import path from "node:path"
import { lstat, readFile, writeFile, mkdir, rename, unlink, link, readdir, realpath, rm } from "node:fs/promises"
import { randomUUID } from "node:crypto"
import type { OpenCodeClient } from "@opencode/client"

export type Note = { root: string; name: string; text: string; modified: number }
export async function memoryRoot(api: OpenCodeClient, directory: string, local?: boolean) {
  if (!local) throw Error("Memory management requires a local server")
  const reference = (await api.reference.list({ location: { directory } })).data.find(
    (r) => r.name === "files" && r.source.type === "local",
  )
  if (!reference) throw Error("Personal workspace unavailable. Enable home_memory first.")
  const root = path.join(reference.path, "memory")
  if (!(await lstat(root)).isDirectory()) throw Error("Memory folder unavailable")
  return realpath(root)
}

function missing(error: unknown) {
  if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined
  throw error
}

async function resolve(root: string, name: string, create = false) {
  const parts = name.split("/")
  if (
    !/\.md$/i.test(name) ||
    parts.some((part) => !part || part === "." || part === ".." || /[\\:\x00-\x1f]/.test(part))
  )
    throw Error("Choose a relative Markdown filename")
  let dir = root
  for (const part of parts.slice(0, -1)) {
    dir = path.join(dir, part)
    const stat = await lstat(dir).catch(missing)
    if (!stat && create) await mkdir(dir, { recursive: true })
    else if (stat && !stat.isDirectory()) throw Error("Invalid folder or symlink: " + dir)
  }
  const file = path.join(root, name)
  const stat = await lstat(file).catch(missing)
  if (stat && !stat.isFile()) throw Error("Expected a regular file: " + file)
  return { file, stat }
}

export async function note(root: string, name: string): Promise<Note | undefined> {
  const { file, stat } = await resolve(root, name)
  if (!stat) return
  return { root, name, text: await readFile(file, "utf8"), modified: stat.mtimeMs }
}

export async function notes(root: string) {
  const entries = await readdir(root, { recursive: true, withFileTypes: true })
  const files = entries.filter((e) => e.isFile() && /\.md$/i.test(e.name))
  const result = await Promise.all(
    files.map((e) => note(root, path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join("/"))),
  )
  return result.filter((n) => n !== undefined).sort((a, b) => a.name.localeCompare(b.name))
}

export async function change(root: string, original: Note | undefined, name: string, text?: string) {
  if (!original && text === undefined) throw Error("Missing file")
  if ((await realpath(root)) !== root) throw Error("Workspace moved")
  const target = await resolve(root, name, text !== undefined)
  const current = original ? await note(root, original.name) : undefined
  if (original && (current?.modified !== original.modified || current.text !== original.text || original.root !== root))
    throw Error("File changed on disk. Reload before saving: " + original.name)
  if (!original || name !== original.name) {
    if (target.stat) throw Error("Destination already exists: " + name)
    if (original) {
      const source = path.join(root, original.name)
      await link(source, target.file)
      await unlink(source)
      return
    }
    await writeFile(target.file, text ?? "", { flag: "wx", mode: 0o600 })
    return
  }
  if (text === undefined) return unlink(target.file)
  if (!target.stat || !(target.stat.mode & 0o222)) throw Error("Read-only file")
  const temp = target.file + "." + randomUUID()
  await writeFile(temp, text, { flag: "wx", mode: target.stat.mode & 0o777 })
  await rename(temp, target.file).finally(() => rm(temp, { force: true }))
}
