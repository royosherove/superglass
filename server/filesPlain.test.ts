import { execFileSync } from 'node:child_process'
import { link, lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { FileCard } from '../src/files/card'
import { sha256 } from '../src/files/sha256'
import { entry, factsOf } from '../src/files/table'
import { fileWords } from '../src/files/words'
import type { ArchDocument } from '../src/model/types'
import { startServer } from './app'
import type { RunningServer } from './app'
import { storedPath, withStoredPictures } from './files'

/** A file of the store is a plain file under its hash: what else lies under such a name is not of the store. */

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 7])
const HASH = sha256(PNG)

let root: string
let dir: string
let beside: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'files-plain-'))
  dir = path.join(root, 'diagrams')
  beside = path.join(root, 'beside.png')
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  await writeFile(beside, PNG)
  running = await startServer({ dir, port: 0, appDir })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** What the server answers to a request for its files, or for one of them. */
async function asked(rest = ''): Promise<{ status: number; body: Buffer }> {
  const response = await fetch(`${running.url}/api/files${rest}`)
  return { status: response.status, body: Buffer.from(await response.arrayBuffer()) }
}

const listed = async (): Promise<unknown> => JSON.parse((await asked()).body.toString('utf8'))

/** Lays something under the hash of the picture in a store that holds nothing else. */
async function laid(lay: (at: string) => Promise<void> | void): Promise<void> {
  await rm(path.join(dir, 'files'), { recursive: true, force: true })
  await mkdir(path.join(dir, 'files'), { recursive: true })
  await lay(storedPath(dir, HASH))
}

/** What an export of a diagram that shows the picture is told of it. */
async function toldOfExport(): Promise<{ said?: string }> {
  const doc = { settings: {}, nodes: { a: { kind: 'image', style: {}, file: 'photo' } }, files: { photo: entry('photo.png', factsOf(PNG)) } } as unknown as ArchDocument
  return (await withStoredPictures(doc, dir, 'svg')).told
}

const NOT_HERE = { said: '1 file is not here: "photo.png". Its shape is drawn without a picture.' }

describe.skipIf(process.platform === 'win32')('a link under the hash of a file', () => {
  beforeAll(() => laid((at) => symlink(beside, at)))

  it('is not listed and not counted', async () => {
    expect(await listed()).toMatchObject({ files: [], bytes: 0 })
  })

  it('is no file to download', async () => {
    const { status, body } = await asked(`/${HASH}`)
    expect([status, JSON.parse(body.toString('utf8'))]).toEqual([404, { error: fileWords.noSuchFile(HASH) }])
  })

  it('is no picture for an export', async () => {
    expect(await toldOfExport()).toEqual(NOT_HERE)
  })

  it('gives its place to the file when that is uploaded, and leaves what it pointed at', async () => {
    const response = await fetch(`${running.url}/api/files?name=photo.png`, { method: 'POST', body: PNG })
    expect([response.status, ((await response.json()) as FileCard).known]).toEqual([201, false])
    expect((await lstat(storedPath(dir, HASH))).isFile()).toBe(true)
    expect(await listed()).toMatchObject({ files: [{ hash: HASH, bytes: PNG.length }], bytes: PNG.length })
    expect(new Uint8Array(await readFile(beside))).toEqual(PNG)
  })
})

it.skipIf(process.platform === 'win32')('does not follow a link that takes the place of a file just after it was looked at', async () => {
  await laid((at) => symlink(beside, at))
  vi.resetModules()
  // The look says "a plain file", as it would have a moment before.
  vi.doMock('node:fs/promises', async (real) => {
    const disk = await real<typeof import('node:fs/promises')>()
    return { ...disk, lstat: disk.stat }
  })
  try {
    const { storedFiles } = await import('./files')
    expect(await storedFiles(dir)).toEqual([])
  } finally {
    vi.doUnmock('node:fs/promises')
    vi.resetModules()
  }
})

it.skipIf(process.platform === 'win32').each([
  ['a pipe', (at: string) => void execFileSync('mkfifo', [at])],
  ['a folder', (at: string) => mkdir(at)],
])('does not list or wait for %s under the hash of a file', async (_what, lay) => {
  await laid(lay)
  expect(await listed()).toMatchObject({ files: [], bytes: 0 })
  expect((await asked(`/${HASH}`)).status).toBe(404)
  expect(await toldOfExport()).toEqual(NOT_HERE)
})

it('serves a stored file that has a second name on the disk, as a copy of a workspace may give it', async () => {
  await laid((at) => link(beside, at))
  const { status, body } = await asked(`/${HASH}`)
  expect([status, new Uint8Array(body)]).toEqual([200, PNG])
  expect(await toldOfExport()).toEqual({})
})
