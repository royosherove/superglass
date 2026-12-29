import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { fileWords } from '../src/files/words'
import { fileRoute, keepFile, storedFiles, storedPath } from './files'

/** Files that come to a store at the same time: each is given its place, or is told that the store is full, as if they had come one after the other. */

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

it('gives each store a turn of its own: one that is full stops no other', async () => {
  const [full, free] = [path.join(root, 'full'), path.join(root, 'free')]
  const answers = await Promise.all([uploaded(full, 1, 1), uploaded(free, 1, KB)])
  expect(answers.map(({ status }) => status)).toEqual([507, 201])
})
