import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/** "cover" of setFactory on the command line: `superglass apply` fills the first page of the design document in a file and says so. Run in-process on a file of a folder of its own. */

let root: string

async function superglass(args: string[], stdin = ''): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => stdin,
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const COVER = { for: 'Zebrawood', by: 'Quillfeather', intro: 'Marblewick' }

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-cover-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('the first page of the design document filled by superglass apply', () => {
  const coverOf = async (file: string): Promise<unknown> => (JSON.parse(await readFile(file, 'utf8')) as { cover?: unknown }).cover

  it('is written in the file, and the answer names the parts and none of their words', async () => {
    const file = path.join(root, 'orchard.superglass.json')
    expect((await superglass(['new', 'Orchard', '--file', file])).code).toBe(EXIT.ok)
    const done = await superglass(['apply', file, '-'], JSON.stringify([{ op: 'setFactory', cover: COVER }]))
    expect(done.code, done.err).toBe(EXIT.ok)
    expect(done.out).toContain('Wrote "Prepared for", "Prepared by" and "Introduction" on the first page of the design document')
    expect(done.out).not.toMatch(/Zebrawood|Quillfeather|Marblewick/)
    expect(await coverOf(file)).toEqual(COVER)
  })

  it('is refused where a text is too long, with the file as it was', async () => {
    const file = path.join(root, 'orchard.superglass.json')
    const before = await readFile(file)
    const refused = await superglass(['apply', file, '-'], JSON.stringify([{ op: 'setFactory', cover: { by: 'a'.repeat(81) } }]))
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('"cover.by" is too long (81 characters; the limit is 80).')
    expect((await readFile(file)).equals(before)).toBe(true)
  })

  it('the help of the operations names the field and its three parts', async () => {
    expect((await superglass(['apply', '--help'])).out).toContain('cover {for (Prepared for, 80 characters at the most), by (Prepared by, 80), intro (Introduction, 1500; it keeps its line breaks)}')
  })
})
