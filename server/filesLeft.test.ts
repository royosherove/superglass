import { lstat, lutimes, mkdir, mkdtemp, readdir, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { keepFile } from './files'
import type { FileRouteAsk } from './files'
import { SLOW_RUNNER } from './testing/slowRunner'

/** What an upload that was broken off left in a store: it goes when a new file asks for room a day later, and nothing else does. */

const KB = 1024
const HOUR = 60 * 60_000
const LEFT = '.0123456789abcdef.tmp'

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'files-left-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A workspace's folder of files that holds nothing yet. */
async function emptyStore(name: string): Promise<{ dir: string; folder: string }> {
  const dir = path.join(root, name)
  const folder = path.join(dir, 'files')
  await mkdir(folder, { recursive: true })
  return { dir, folder }
}

/** Says of a file that it was last written so many hours ago. */
async function writtenAgo(file: string, hours: number): Promise<void> {
  const then = new Date(Date.now() - hours * HOUR)
  await utimes(file, then, then)
}

const newFile = (dir: string, fill = 1) => keepFile(dir, Buffer.alloc(KB, fill), 'new.bin')

const there = (file: string): Promise<boolean> => lstat(file).then(() => true, () => false)

it('takes away what was left a day ago when a new file comes, and keeps what was left an hour ago', async () => {
  const { dir, folder } = await emptyStore('a-day')
  const [old, young] = [path.join(folder, LEFT), path.join(folder, '.fedcba9876543210.tmp')]
  for (const file of [old, young]) await writeFile(file, 'left')
  await writtenAgo(old, 25)
  await writtenAgo(young, 1)
  const card = await newFile(dir)
  expect((await readdir(folder)).sort()).toEqual([path.basename(young), card.hash])
})

it('gives the new file the room of what it took away', async () => {
  const { dir, folder } = await emptyStore('room')
  await writeFile(path.join(folder, LEFT), Buffer.alloc(3 * KB))
  process.env.SUPERGLASS_MAX_FILES = String(3 / KB)
  try {
    await expect(newFile(dir)).rejects.toThrow('full')
    await writtenAgo(path.join(folder, LEFT), 25)
    expect(await newFile(dir)).toMatchObject({ known: false })
  } finally {
    delete process.env.SUPERGLASS_MAX_FILES
  }
})

it('takes nothing away for bytes that it holds already: they ask for no room', async () => {
  const { dir, folder } = await emptyStore('known')
  await newFile(dir)
  await writeFile(path.join(folder, LEFT), 'left')
  await writtenAgo(path.join(folder, LEFT), 25)
  expect(await newFile(dir)).toMatchObject({ known: true })
  expect(await there(path.join(folder, LEFT))).toBe(true)
})

it('takes away no file of another name, however old it is', async () => {
  const { dir, folder } = await emptyStore('names')
  const others = ['notes.txt', '.notes.tmp', '0123456789abcdef.tmp', '.0123456789ABCDEF.tmp', '.0123456789abcdef.tmp.txt', '.0123456789abcdef0.tmp', 'a'.repeat(64)]
  for (const name of others) {
    await writeFile(path.join(folder, name), 'theirs')
    await writtenAgo(path.join(folder, name), 1000)
  }
  const card = await newFile(dir)
  expect((await readdir(folder)).sort()).toEqual([...others, card.hash].sort())
})

it('leaves a folder that bears the name of a temporary file, with what is in it', async () => {
  const { dir, folder } = await emptyStore('folder')
  await mkdir(path.join(folder, LEFT))
  await writeFile(path.join(folder, LEFT, 'notes.txt'), 'theirs')
  await writtenAgo(path.join(folder, LEFT), 1000)
  await newFile(dir)
  expect(await readdir(path.join(folder, LEFT))).toEqual(['notes.txt'])
})

it.skipIf(process.platform === 'win32')('leaves a link that bears the name of a temporary file, and what it points at', async () => {
  const { dir, folder } = await emptyStore('link')
  const beside = path.join(root, 'beside.bin')
  await writeFile(beside, 'theirs')
  await writtenAgo(beside, 1000)
  await symlink(beside, path.join(folder, LEFT))
  // The time of the link itself, not of what it points at.
  await lutimes(path.join(folder, LEFT), 1, 1)
  await newFile(dir)
  expect([await there(path.join(folder, LEFT)), await there(beside)]).toEqual([true, true])
})

it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('counts what the disk does not let go', async () => {
  const { dir, folder } = await emptyStore('stays')
  await writeFile(path.join(folder, LEFT), Buffer.alloc(3 * KB))
  await writtenAgo(path.join(folder, LEFT), 25)
  vi.resetModules()
  vi.doMock('node:fs/promises', async (real) => ({ ...(await real<typeof import('node:fs/promises')>()), unlink: () => Promise.reject(Object.assign(new Error('not let go'), { code: 'EPERM' })) }))
  try {
    const { keepFile: kept } = await import('./files')
    process.env.SUPERGLASS_MAX_FILES = String(3 / KB)
    await expect(kept(dir, Buffer.alloc(KB, 1), 'new.bin')).rejects.toThrow('full')
    process.env.SUPERGLASS_MAX_FILES = String(4 / KB)
    expect(await kept(dir, Buffer.alloc(KB, 1), 'new.bin')).toMatchObject({ known: false })
  } finally {
    delete process.env.SUPERGLASS_MAX_FILES
    vi.doUnmock('node:fs/promises')
    vi.resetModules()
  }
})

/** An upload whose first half has come to a server's store: it waits for the rest. */
async function halfWay(route: (ask: FileRouteAsk) => Promise<void>, dir: string): Promise<{ temporary: string; end: () => Promise<number> }> {
  const body = new PassThrough()
  const req = Object.assign(body, { method: 'POST', headers: {}, socket: { remoteAddress: '127.0.0.1' } }) as unknown as IncomingMessage
  let answered = 0
  const fail = (status: number, said: string): never => {
    throw new Error(`${status} ${said}`)
  }
  const done = route({ req, res: {} as FileRouteAsk['res'], parts: [], query: new URLSearchParams({ name: 'slow.bin' }), by: dir, dir, send: (_res, status) => void (answered = status), fail })
  body.write(Buffer.alloc(KB, 8))
  const folder = path.join(dir, 'files')
  const temporary = await vi.waitFor(async () => {
    const name = (await readdir(folder)).find((one) => one.endsWith('.tmp'))
    expect(name).toBeDefined()
    expect((await lstat(path.join(folder, name as string))).size).toBe(KB)
    return path.join(folder, name as string)
  }, SLOW_RUNNER)
  const end = async (): Promise<number> => {
    body.end(Buffer.alloc(KB, 9))
    await done
    return answered
  }
  return { temporary, end }
}

it('keeps what it is writing itself, however long it takes', async () => {
  const { dir } = await emptyStore('own')
  const { fileRoute, keepFile: kept } = await import('./files')
  const slow = await halfWay(fileRoute, dir)
  await writtenAgo(slow.temporary, 25)
  await kept(dir, Buffer.alloc(KB, 1), 'new.bin')
  expect(await slow.end()).toBe(201)
})

it('keeps what another server on the same folder is writing', async () => {
  const { dir } = await emptyStore('two')
  const first = await import('./files')
  vi.resetModules()
  const second = await import('./files')
  expect(second.keepFile).not.toBe(first.keepFile)
  const slow = await halfWay(first.fileRoute, dir)
  await second.keepFile(dir, Buffer.alloc(KB, 1), 'new.bin')
  expect(await slow.end()).toBe(201)
})
