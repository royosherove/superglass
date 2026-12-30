import { execFileSync, spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXIT } from './errors'
import { textOf } from './files'

/**
 * A pipe with a name, where the opening that waits for its writer reaches the system late, as on a machine whose
 * readers of files are all at work: what a writer did in the meantime is not missed.
 */

/** Holds back each opening that waits in the system for a writer; the other openings go at once. */
const held = vi.hoisted(() => ({ until: async (): Promise<unknown> => undefined }))
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  const open: typeof real.open = async (file, flags, mode) => {
    if (flags === constants.O_RDONLY) await held.until()
    return real.open(file, flags, mode)
  }
  return { ...real, open }
})

let root: string
let round = 0

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-pipe-late-'))
})

afterAll(() => rm(root, { recursive: true, force: true }))

describe.skipIf(process.platform === 'win32')('a pipe whose waiting opening comes late', () => {
  let pipe: string
  beforeEach(() => {
    pipe = path.join(root, `pipe-${(round += 1)}`)
    execFileSync('mkfifo', [pipe])
  })

  /** A program that writes the pipe, and an opening that is held until that program has gone, or for a moment where it waits for the opening. */
  function written(line: string): Promise<unknown> {
    const writer = spawn('sh', ['-c', line, 'sh', pipe], { stdio: 'ignore', timeout: 20_000 })
    const gone = new Promise((resolve) => writer.once('exit', resolve))
    held.until = () => Promise.race([gone, new Promise((resolve) => setTimeout(resolve, 300))])
    return gone
  }
  const read = (pipeWithin: number): Promise<string> => textOf(pipe, { most: 1000, what: 'a file', tooLargeFor: 'to read', pipeWithin })

  it.each([
    ['closed it with no byte', ': > "$1"', ''],
    ['wrote and went', 'printf rye > "$1"', 'rye'],
  ])('is read to its end where its writer %s', async (_, line, text) => {
    const gone = written(line)
    expect(await read(3000)).toBe(text)
    expect(await gone).toBe(0)
  })

  it('is given up at its bound where nobody writes, also before that opening has come', async () => {
    held.until = () => new Promise((resolve) => setTimeout(resolve, 200))
    await expect(read(50)).rejects.toMatchObject({ exit: EXIT.notFound, message: `${pipe} is a pipe that nobody finished writing to within 0.05 seconds, not a file.` })
  })
})
