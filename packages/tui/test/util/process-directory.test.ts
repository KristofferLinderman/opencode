import { afterEach, expect, test } from "bun:test"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { createRoot, createEffect } from "solid-js"
import { followDirectory, processDirectory, restoreDirectory } from "../../src/util/process-directory"

const origin = { directory: process.cwd(), pwd: process.env.PWD }
const created: string[] = []

afterEach(async () => {
  restoreDirectory(origin)
  await Promise.all(created.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

async function directory() {
  const value = await realpath(await mkdtemp(path.join(tmpdir(), "tui-process-directory-")))
  created.push(value)
  return value
}

test("follows a directory and restores the launch directory", async () => {
  const target = await directory()

  expect(followDirectory(target)).toBeUndefined()
  expect(process.cwd()).toBe(target)
  expect(process.env.PWD).toBe(target)
  expect(processDirectory()).toBe(target)

  restoreDirectory(origin)
  expect(process.cwd()).toBe(origin.directory)
  expect(process.env.PWD).toBe(origin.pwd)
})

test("keeps the current directory when the target is missing", async () => {
  const target = await directory()
  followDirectory(target)

  const error = followDirectory(path.join(target, "missing"))
  expect(error).toBeInstanceOf(Error)
  expect(process.cwd()).toBe(target)
  expect(process.env.PWD).toBe(target)
})

test("notifies readers when the directory changes", async () => {
  const target = await directory()
  const seen: string[] = []
  const dispose = createRoot((dispose) => {
    createEffect(() => seen.push(processDirectory()))
    return dispose
  })

  followDirectory(target)
  followDirectory(target)
  dispose()

  expect(seen).toEqual([origin.directory, target])
})
