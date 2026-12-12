import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FILE_LIMITS } from '../src/files/limits'
import { fileWords } from '../src/files/words'
import { startServer } from './app'
import type { RunningServer } from './app'

// A file of its own: the count of uploads from one address is the process's, and every case of
// server/files.test.ts comes from the same address.

let root: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-files-rate-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

async function upload(body: string, client: string): Promise<{ status: number; error?: string }> {
  const response = await fetch(`${running.url}/api/files?name=note.txt`, { method: 'POST', body, headers: { 'X-Superglass-Client': client } })
  return { status: response.status, error: ((await response.json()) as { error?: string }).error }
}

describe('the uploads of a minute', () => {
  it('bounds a sender that calls itself another client with every upload, by the address it sends from', async () => {
    const statuses: number[] = []
    for (let i = 0; i < FILE_LIMITS.uploadsAMinuteAnAddress; i++) statuses.push((await upload(`note ${i}`, `client ${i}`)).status)
    expect(statuses.every((status) => status === 201)).toBe(true)
    expect(await upload('one note more', 'yet another client')).toEqual({ status: 429, error: fileWords.tooMany })
  })
})
