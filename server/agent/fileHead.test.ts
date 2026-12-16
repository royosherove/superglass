import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants, readFileSync } from 'node:fs'
import type { BigIntStats } from 'node:fs'
import { mkdir, mkdtemp, realpath, rename, rm, stat, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { HANDED_MOST } from '../../src/fromFile/bounds'
import { fileHead, markOf } from './fileHead'
import { fileJudged } from './fileSecret'
import type { FolderIs } from './folderRule'

/** How often a file is opened and with which flags, what a case lets the look at a path answer in place of what stands there, and the size that it lets an open file say in place of its own. */
const disk = vi.hoisted(() => ({ opens: 0, flags: [] as unknown[], looked: null as BigIntStats | null, sizeSaid: null as bigint | null }))
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  const open = (async (...asked: Parameters<typeof real.open>) => {
    disk.opens += 1
    disk.flags.push(asked[1])
    const handle = await real.open(...asked)
    const said = disk.sizeSaid
    if (said === null) return handle
    const stat = handle.stat.bind(handle)
    handle.stat = (async (how: { bigint: true }) => Object.assign(await stat(how), { size: said })) as typeof handle.stat
    return handle
  }) as typeof real.open
  const lstat = ((...asked: Parameters<typeof real.lstat>) => (disk.looked === null ? real.lstat(...asked) : Promise.resolve(disk.looked))) as typeof real.lstat
  return { ...real, open, lstat }
})

/** One byte more than an agent is handed of a text: what the server reads of a file at the most. */
const MOST = HANDED_MOST + 1

let root: string

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'head-of-a-file-')))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

beforeEach(() => {
  disk.opens = 0
  disk.flags = []
  disk.looked = null
  disk.sizeSaid = null
})

const is = async (file: string): Promise<FolderIs> => {
  const { dev, ino } = await stat(file, { bigint: true })
  return { path: file, dev, ino }
}

async function made(name: string, text: string): Promise<string> {
  const file = path.join(root, name)
  await writeFile(file, text)
  return file
}

describe('the beginning of a file, read once', () => {
  it('a short file is read whole, in one open', async () => {
    const file = await made('short.md', 'four')
    const read = await fileHead(file, await is(file), MOST)
    expect(new TextDecoder().decode(read?.head)).toBe('four')
    expect(read?.size).toBe(4)
    expect(disk.opens).toBe(1)
  })

  it('a file is opened for reading alone, with the flags that follow no link, never wait and take no terminal for the server', async () => {
    const file = await made('flags.md', 'four')
    await fileHead(file, await is(file), MOST)
    expect(disk.flags).toEqual([constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0) | (constants.O_NOCTTY ?? 0)])
    const [flags] = disk.flags as number[]
    expect(flags & (constants.O_WRONLY | constants.O_RDWR | constants.O_CREAT | constants.O_TRUNC | constants.O_APPEND)).toBe(0)
    if (process.platform !== 'win32') expect([constants.O_NOFOLLOW, constants.O_NONBLOCK, constants.O_NOCTTY].map((flag) => flag !== 0 && (flags & flag) === flag)).toEqual([true, true, true])
  })

  it('a file of 60,002 bytes is read for 60,001, and its size is said', async () => {
    const file = await made('long.txt', 'a'.repeat(MOST + 1))
    const read = await fileHead(file, await is(file), MOST)
    expect(MOST).toBe(60_001)
    expect(read?.head.length).toBe(MOST)
    expect(read?.size).toBe(MOST + 1)
    expect(disk.opens).toBe(1)
  })

  it('a file of 32 MB is read for 60,001 bytes', async () => {
    const file = await made('large.bin', 'begins')
    await truncate(file, 32 * 1024 * 1024)
    const read = await fileHead(file, await is(file), MOST)
    expect(read?.head.length).toBe(MOST)
    expect(new TextDecoder().decode(read?.head.subarray(0, 6))).toBe('begins')
    expect(read?.size).toBe(32 * 1024 * 1024)
    expect(disk.opens).toBe(1)
  })

  it.each([0, 5])('a file whose open says %d bytes and whose read gives 109 is answered with a size of 109, and is judged by its text', async (said) => {
    // Made up for this row and nobody's. The first line of a key is put together from halves, so that no line of this file holds a whole one.
    const text = ['notes', `${'-----BEGIN RSA PRIVATE'} ${'KEY-----'}`, 'made-up-not-a-key'.padEnd(40, 'A'), `${'-----END RSA PRIVATE'} ${'KEY-----'}`, ''].join('\n')
    const file = await made(`says-${said}.txt`, text)
    disk.sizeSaid = BigInt(said)
    const read = await fileHead(file, await is(file), MOST)
    expect(read?.head.length).toBe(109)
    expect(fileJudged(file, file, read!, 'linux').stop).toEqual({ seems: { line: 2, looks: 'a private key', mayBeSent: false }, ofLink: false, again: false })
    expect(read?.size).toBe(109)
  })

  it('a file put in place of the one that was looked at is answered null, and nothing is opened', async () => {
    const file = await made('in-place.md', 'first')
    const was = await is(file)
    await rename(await made('other.md', 'second'), file)
    expect(await fileHead(file, was, MOST)).toBeNull()
    expect(disk.opens).toBe(0)
  })

  it('a link at the path of a file is answered null, and nothing is opened', async () => {
    const link = path.join(root, 'link.md')
    const target = await made('target.md', 'four')
    await symlink(target, link)
    expect(await fileHead(link, await is(target), MOST)).toBeNull()
    expect(disk.opens).toBe(0)
  })

  it('a folder at the path of a file is answered null, and nothing is opened', async () => {
    const folder = path.join(root, 'folder.md')
    await mkdir(folder)
    expect(await fileHead(folder, await is(folder), MOST)).toBeNull()
    expect(disk.opens).toBe(0)
  })

  it('a path with nothing at it is answered null', async () => {
    const file = await made('known.md', 'four')
    expect(await fileHead(path.join(root, 'nowhere.md'), await is(file), MOST)).toBeNull()
  })

  it.skipIf(process.platform === 'win32')('a pipe at the path of a file is answered at once', async () => {
    const pipe = path.join(root, 'pipe.md')
    execFileSync('mkfifo', [pipe])
    expect(await fileHead(pipe, await is(pipe), MOST)).toBeNull()
    expect(disk.opens).toBe(0)
  })

  it.skipIf(process.platform === 'win32')('a pipe that stands at the path after the look is opened without waiting, and answered null', async () => {
    const file = await made('looked.md', 'four')
    const was = await is(file)
    disk.looked = await stat(file, { bigint: true })
    const pipe = path.join(root, 'pipe-after.md')
    execFileSync('mkfifo', [pipe])
    await rename(pipe, file)
    expect(await fileHead(file, was, MOST)).toBeNull()
    expect(disk.opens).toBe(1)
  })

  it('a file written in place after the look is opened, and answered null', async () => {
    const file = await made('looked-first.md', 'first')
    const was = await is(file)
    disk.looked = await stat(file, { bigint: true })
    await rename(await made('written-after.md', 'second'), file)
    expect(await fileHead(file, was, MOST)).toBeNull()
    expect(disk.opens).toBe(1)
  })
})

describe('the mark of what was read of a file', () => {
  const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)

  it('is SHA-256 over the name, one zero byte and the bytes, in 64 small hexadecimal letters', () => {
    const mark = markOf('notes.md', bytes('four'))
    expect(mark).toBe(createHash('sha256').update(`notes.md${String.fromCodePoint(0)}four`).digest('hex'))
    expect(mark).toMatch(/^[0-9a-f]{64}$/)
  })

  it('is another for another name and for other bytes', () => {
    const marks = [markOf('notes.md', bytes('four')), markOf('notes.txt', bytes('four')), markOf('notes.md', bytes('five')), markOf('notes.mdf', bytes('our'))]
    expect(new Set(marks).size).toBe(4)
  })
})

describe('what the file takes in', () => {
  const source = readFileSync(fileURLToPath(new URL('./fileHead.ts', import.meta.url)), 'utf8')

  it('takes in what opens a file, what makes the mark and what tells one file from another, and no module of the rule for a secret', () => {
    const taken = [...source.matchAll(/^import (?:type )?.+ from '([^']+)'$/gm)].map(([, from]) => from)
    expect(taken).toEqual(['node:crypto', 'node:fs', 'node:fs/promises', './folderRule', './folderRule'])
    expect(source).not.toMatch(/fromFile|require\(|import\(/)
  })
})
