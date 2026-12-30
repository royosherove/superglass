import { lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { TECH } from '../../src/name.mjs'
import { NOTE_MOST, noteEnded, noteNames, noteStarted, onThisComputer, startedApp } from './found'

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

describe('the note that a start leaves', () => {
  const STARTED = 'http://127.0.0.1:5000'
  const said = async (folder: string): Promise<unknown> => JSON.parse(await readFile(path.join(folder, noteNames().read[0]), 'utf8'))

  it('takes the place of an earlier note, also in a workspace that is a link to the folder', async () => {
    const folder = path.join(root, 'shared')
    await mkdir(folder)
    noteStarted(folder, 'http://127.0.0.1:5001')
    await symlink(folder, path.join(root, 'mine'))
    noteStarted(path.join(root, 'mine'), STARTED)
    expect(await said(folder)).toEqual({ url: STARTED })
    expect((await readdir(folder)).sort()).toEqual([...noteNames().written].sort())
  })

  it('is left out where a link or a folder has its name, and what the link leads to stays as it is', async () => {
    const folder = path.join(root, 'given')
    const list = path.join(root, 'loaves.txt')
    await mkdir(folder)
    await writeFile(list, 'rye, wheat')
    for (const [name, to] of [[noteNames().read[0], list], ['nothing-there', path.join(root, 'new.txt')]] as const) {
      await rm(path.join(folder, noteNames().read[0]), { force: true })
      await symlink(to, path.join(folder, noteNames().read[0]))
      noteStarted(folder, STARTED)
      expect((await lstat(path.join(folder, noteNames().read[0]))).isSymbolicLink(), name).toBe(true)
    }
    expect(await readFile(list, 'utf8')).toBe('rye, wheat')
    expect(await readdir(root)).not.toContain('new.txt')
    await rm(path.join(folder, noteNames().read[0]))
    await mkdir(path.join(folder, noteNames().read[0]))
    noteStarted(folder, STARTED)
    expect((await lstat(path.join(folder, noteNames().read[0]))).isDirectory()).toBe(true)
  })
})

describe('the note of an app that was stopped', () => {
  const GONE = 'http://127.0.0.1:5000'
  const left = async (): Promise<string[]> => (await readdir(workspace)).sort()
  const cleared = async (): Promise<void> => {
    for (const name of await readdir(workspace)) await rm(path.join(workspace, name), { recursive: true })
  }

  it('goes under each of its names, also by another name of this computer, and nothing else goes with it', async () => {
    for (const address of [GONE, 'http://localhost:5000']) {
      await cleared()
      await writeFile(path.join(workspace, 'bakery.superglass.json'), '{}')
      noteStarted(workspace, GONE)
      expect(await left()).toHaveLength(1 + noteNames().written.length)
      noteEnded(workspace, address)
      expect(await left()).toEqual(['bakery.superglass.json'])
    }
  })

  it.each([
    ['names another port', () => writeFile(note(), JSON.stringify({ url: 'http://127.0.0.1:5001' }))],
    ['holds more than a note', () => writeFile(note(), JSON.stringify({ url: GONE, mine: 'a list of loaves' }))],
    ['is no JSON', () => writeFile(note(), GONE)],
    ['is larger than a note', () => writeFile(note(), JSON.stringify({ url: GONE }).padEnd(NOTE_MOST + 1))],
    ['names a restart whose process lives', () => writeFile(note(), JSON.stringify({ url: GONE, restarting: process.pid }))],
    ['is a folder', () => mkdir(note())],
  ])('stays where what has its name %s', async (_what, lay) => {
    await cleared()
    await lay()
    noteEnded(workspace, GONE)
    expect(await left()).toEqual([noteNames().read[0]])
  })

  it('stays where a link has its name, and so does what the link leads to', async () => {
    await cleared()
    const elsewhere = path.join(root, 'of-another-folder.json')
    await writeFile(elsewhere, JSON.stringify({ url: GONE }))
    await symlink(elsewhere, note())
    noteEnded(workspace, GONE)
    expect((await lstat(note())).isSymbolicLink()).toBe(true)
    expect((await lstat(elsewhere)).isFile()).toBe(true)
  })
})
