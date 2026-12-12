import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { TECH } from '../../src/name.mjs'
import { NOTE_MOST, noteNames, onThisComputer, startedApp } from './found'

/** Whether this computer's network cards can be listed: a case switches it off, as a system that refuses the question does. */
const cards = vi.hoisted(() => ({ listed: true }))
vi.mock('node:os', async (original) => {
  const os = await original<typeof import('node:os')>()
  const networkInterfaces: typeof os.networkInterfaces = () => {
    if (!cards.listed) throw new Error('The network cards cannot be listed here.')
    return os.networkInterfaces()
  }
  return { ...os, networkInterfaces }
})

let root: string
let workspace: string
let app: Server
let url: string
const note = (): string => path.join(workspace, noteNames().read[0])

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'found-note-'))
  workspace = path.join(root, 'diagrams')
  await mkdir(workspace)
  const health = JSON.stringify({ ok: true, name: TECH.healthName.read[0], api: 1, workspace, diagrams: 0, app: true })
  app = createServer((_request, response) => response.writeHead(200, { 'Content-Type': 'application/json' }).end(health))
  await new Promise<void>((resolve) => app.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${(app.address() as AddressInfo).port}`
})

afterAll(async () => {
  await new Promise((closed) => (app.close(closed), app.closeAllConnections()))
  await rm(root, { recursive: true, force: true })
})

describe('the note of a running app', () => {
  it('is followed to this computer where the system cannot list its network cards, and to no address of a card', async () => {
    await writeFile(note(), JSON.stringify({ url }))
    cards.listed = false
    try {
      expect(onThisComputer('http://127.0.0.1:5000')).toBe(true)
      expect(onThisComputer('http://10.0.0.9:5000')).toBe(false)
      expect((await startedApp(workspace))?.client.url).toBe(url)
    } finally {
      cards.listed = true
    }
  })

  it('is read only where it is a small file of its own: a link is not followed, and a file over the bound is passed over', async () => {
    const good = JSON.stringify({ url })
    await rm(note(), { force: true })
    await writeFile(path.join(root, 'elsewhere.json'), good)
    await symlink(path.join(root, 'elsewhere.json'), note())
    expect(await startedApp(workspace)).toBeNull()
    await rm(note())
    await writeFile(note(), good.padEnd(NOTE_MOST + 1))
    expect(await startedApp(workspace)).toBeNull()
    await writeFile(note(), good.padEnd(NOTE_MOST))
    expect((await startedApp(workspace))?.client.url).toBe(url)
  })
})
