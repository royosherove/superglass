import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants, readFileSync } from 'node:fs'
import type { BigIntStats } from 'node:fs'
import { mkdir, mkdtemp, realpath, rename, rm, stat, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHECKED_MOST, HANDED_MOST } from '../../src/fromFile/bounds'
import { fileHead, markOf } from './fileHead'
import { fileJudged } from './fileSecret'
import type { FolderIs } from './folderRule'

/** How often a file is opened and with which flags, how often an open file is read and for how many bytes, what a case lets the look at a path answer in place of what stands there, the size that it lets an open file say in place of its own, and how many bytes it lets one read give at the most. */
const disk = vi.hoisted(() => ({ opens: 0, flags: [] as unknown[], reads: 0, bytes: 0, looked: null as BigIntStats | null, sizeSaid: null as bigint | null, readGives: null as number | null }))
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  const open = (async (...asked: Parameters<typeof real.open>) => {
    disk.opens += 1
    disk.flags.push(asked[1])
    const handle = await real.open(...asked)
    const read = handle.read.bind(handle) as (buffer: Buffer, offset: number, length: number, position: number) => Promise<{ bytesRead: number; buffer: Buffer }>
    handle.read = (async (buffer: Buffer, offset: number, length: number, position: number) => {
      const given = await read(buffer, offset, Math.min(length, disk.readGives ?? length), position)
      disk.reads += 1
      disk.bytes += given.bytesRead
      return given
    }) as typeof handle.read
    const said = disk.sizeSaid
    if (said === null) return handle
    const stat = handle.stat.bind(handle)
    handle.stat = (async (how: { bigint: true }) => Object.assign(await stat(how), { size: said })) as typeof handle.stat
    return handle
  }) as typeof real.open
  const lstat = ((...asked: Parameters<typeof real.lstat>) => (disk.looked === null ? real.lstat(...asked) : Promise.resolve(disk.looked))) as typeof real.lstat
  return { ...real, open, lstat }
})

/** A count that these rows hand the read: one byte more than an agent is handed of a text. */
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
  disk.reads = 0
  disk.bytes = 0
  disk.looked = null
  disk.sizeSaid = null
  disk.readGives = null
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

describe('a file read once from its first byte, for as many bytes as its caller says', () => {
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

describe('a file read up to the bound of a file of a chat message and one byte', () => {
  const MOST_OF_CHAT = CHECKED_MOST + 1

  it('a file of 3 MB, made by its length, is read for 2,097,153 bytes in one open, each byte once', async () => {
    const file = await made('three.bin', 'begins')
    await truncate(file, 3 * 1024 * 1024)
    const read = await fileHead(file, await is(file), MOST_OF_CHAT)
    expect(MOST_OF_CHAT).toBe(2_097_153)
    expect(read?.head.length).toBe(MOST_OF_CHAT)
    expect(new TextDecoder().decode(read?.head.subarray(0, 6))).toBe('begins')
    expect(read?.size).toBe(3 * 1024 * 1024)
    expect([disk.opens, disk.bytes]).toEqual([1, MOST_OF_CHAT])
    expect(disk.reads).toBeLessThanOrEqual(33)
  })

  it('a file of 32 MB is read for the same count, whatever size it says', async () => {
    const file = await made('large-for-chat.bin', 'begins')
    await truncate(file, 32 * 1024 * 1024)
    const read = await fileHead(file, await is(file), MOST_OF_CHAT)
    expect([read?.head.length, read?.size, disk.opens, disk.bytes]).toEqual([MOST_OF_CHAT, 32 * 1024 * 1024, 1, MOST_OF_CHAT])
  })

  it('a read that comes back with fewer bytes than were asked is read on from where it ended, up to the end of the file', async () => {
    const text = `${'step: one\n'.repeat(10_000)}the end`
    const file = await made('short-reads.yml', text)
    disk.readGives = 4_096
    const read = await fileHead(file, await is(file), MOST_OF_CHAT)
    expect(new TextDecoder().decode(read?.head)).toBe(text)
    expect(read?.size).toBe(100_007)
    expect([disk.opens, disk.bytes, disk.reads]).toEqual([1, 100_007, Math.ceil(100_007 / 4_096) + 1])
  })

  it('a read that comes back short is read on up to the bound and no further', async () => {
    const file = await made('short-reads.bin', 'begins')
    await truncate(file, 200_000)
    disk.readGives = 10_000
    const read = await fileHead(file, await is(file), 150_001)
    expect([read?.head.length, read?.size, disk.bytes, disk.reads]).toEqual([150_001, 200_000, 150_001, 16])
  })

  it('a file of four bytes takes two reads: the second gives no byte, which is its end', async () => {
    const file = await made('four.md', 'four')
    const read = await fileHead(file, await is(file), MOST_OF_CHAT)
    expect([new TextDecoder().decode(read?.head), disk.opens, disk.reads, disk.bytes]).toEqual(['four', 1, 2, 4])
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
