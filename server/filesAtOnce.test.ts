import { chmod, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { fileWords } from '../src/files/words'
import { fileRoute, keepFile, storedFiles, storedPath } from './files'

/** What a store holds after files came to it, at the same time too: each is given its place, or is told that the store is full, as if they had come one after the other, and one that gets no place leaves nothing. */

const KB = 1024

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'files-at-once-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

interface Answered {
  status: number
  said?: string
}

/** One upload of a file of 1 KB, each `fill` a file of its own, as the route answers it. No server is started. */
async function uploaded(dir: string, fill: number, limit: number): Promise<Answered> {
  const body = new PassThrough()
  const req = Object.assign(body, { method: 'POST', headers: {}, socket: { remoteAddress: '127.0.0.1' } }) as unknown as IncomingMessage
  body.end(Buffer.alloc(KB, fill))
  const answered: Answered = { status: 0 }
  const refused = new Error('refused')
  const fail = (status: number, said: string): never => {
    Object.assign(answered, { status, said })
    throw refused
  }
  try {
    await fileRoute({ req, res: {} as ServerResponse, parts: [], query: new URLSearchParams({ name: `${fill}.bin` }), by: dir, dir, limit, send: (_res, status) => void (answered.status = status), fail })
  } catch (error) {
    if (error !== refused) throw error
  }
  return answered
}

/** The list of the store, as the route answers it. */
async function listed(dir: string): Promise<unknown> {
  let list: unknown
  const fail = (_status: number, said: string): never => {
    throw new Error(said)
  }
  await fileRoute({ req: { method: 'GET' } as IncomingMessage, res: {} as ServerResponse, parts: [], query: new URLSearchParams(), by: dir, dir, send: (_res, _status, body) => void (list = body), fail })
  return list
}

const twelve = Array.from({ length: 12 }, (_, at) => at + 1)

const bytesIn = async (dir: string): Promise<number> => (await storedFiles(dir)).reduce((sum, { bytes }) => sum + bytes, 0)

it('holds no more than its bound after twelve uploads at once, and tells each of the others that it is full', async () => {
  const dir = path.join(root, 'bound')
  const answers = await Promise.all(twelve.map((fill) => uploaded(dir, fill, 3 * KB)))
  expect(answers.filter(({ status }) => status === 201)).toHaveLength(3)
  expect(answers.filter(({ status }) => status !== 201)).toEqual(Array.from({ length: 9 }, () => ({ status: 507, said: fileWords.storeFull(3 * KB, 'page') })))
  expect(await bytesIn(dir)).toBe(3 * KB)
  // Nothing of a refused file stays beside the store's own.
  expect(await readdir(path.join(dir, 'files'))).toHaveLength(3)
})

it('keeps the same bytes once when they come twice at once: the second is told that they are known', async () => {
  const dir = path.join(root, 'same')
  const answers = await Promise.all([uploaded(dir, 1, KB), uploaded(dir, 1, KB)])
  expect(answers.map(({ status }) => status).sort()).toEqual([200, 201])
  expect(await bytesIn(dir)).toBe(KB)
})

it('goes on with the next file where one cannot be given its place', async () => {
  const dir = path.join(root, 'fails')
  const [first, ...others] = twelve.map((fill) => Buffer.alloc(KB, fill))
  // A folder stands under the name of the first file, so the disk refuses it.
  const { hash } = await keepFile(path.join(root, 'elsewhere'), first, 'first.bin')
  await mkdir(path.join(storedPath(dir, hash), 'in the way'), { recursive: true })
  const [refused, ...kept] = await Promise.allSettled([first, ...others].map((bytes) => keepFile(dir, bytes, 'one.bin')))
  expect(refused.status).toBe('rejected')
  expect(kept.map(({ status }) => status)).toEqual(others.map(() => 'fulfilled'))
  expect(await bytesIn(dir)).toBe(others.length * KB)
})

it('keeps nothing of an upload that cannot be given its place', async () => {
  const dir = path.join(root, 'no-place')
  const { hash } = await keepFile(path.join(root, 'elsewhere'), Buffer.alloc(KB, 7), 'seven.bin')
  await mkdir(path.join(storedPath(dir, hash), 'in the way'), { recursive: true })
  await expect(uploaded(dir, 7, 3 * KB)).rejects.toThrow()
  expect(await readdir(path.join(dir, 'files'))).toEqual([hash])
})

it('counts a temporary file that nobody writes any more in what the store holds, and says so in its list; a file of another name is not counted', async () => {
  const dir = path.join(root, 'left')
  await mkdir(path.join(dir, 'files'), { recursive: true })
  await writeFile(path.join(dir, 'files', '.0123456789abcdef.tmp'), Buffer.alloc(2 * KB))
  await writeFile(path.join(dir, 'files', 'notes.tmp'), Buffer.alloc(9 * KB))
  const answers = [await uploaded(dir, 1, 3 * KB), await uploaded(dir, 2, 3 * KB)]
  expect(answers).toEqual([{ status: 201 }, { status: 507, said: fileWords.storeFull(3 * KB, 'page') }])
  expect(await listed(dir)).toMatchObject({ files: [{ bytes: KB }], bytes: 3 * KB })
})

it.skipIf(process.platform === 'win32')('does not follow a link that lies under the name of a temporary file', async () => {
  const dir = path.join(root, 'link')
  await mkdir(path.join(dir, 'files'), { recursive: true })
  await writeFile(path.join(root, 'outside.bin'), Buffer.alloc(5 * KB))
  await symlink(path.join(root, 'outside.bin'), path.join(dir, 'files', '.0123456789abcdef.tmp'))
  expect(await uploaded(dir, 1, KB)).toEqual({ status: 201 })
  expect(await listed(dir)).toMatchObject({ bytes: KB })
})

it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('takes no file while its folder cannot be listed: what the store holds is not known then', async () => {
  const dir = path.join(root, 'unlisted')
  await uploaded(dir, 1, KB)
  const folder = path.join(dir, 'files')
  await chmod(folder, 0o300)
  try {
    await expect(uploaded(dir, 2, KB)).rejects.toThrow('EACCES')
  } finally {
    await chmod(folder, 0o700)
  }
  expect(await readdir(folder)).toHaveLength(1)
})

it('gives each store a turn of its own: one that is full stops no other', async () => {
  const [full, free] = [path.join(root, 'full'), path.join(root, 'free')]
  const answers = await Promise.all([uploaded(full, 1, 1), uploaded(free, 1, KB)])
  expect(answers.map(({ status }) => status)).toEqual([507, 201])
})
