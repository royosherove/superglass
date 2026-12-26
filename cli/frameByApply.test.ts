import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { FRAME_IS, OPS } from './vocabulary'

/**
 * The corner brackets of a zone, on the command line: `superglass apply` takes the word `frame` in the style of
 * a shape, lays it, the file keeps it, a dash laid alone takes it off, null takes it off, what is no value is
 * refused without being shown, and the help of the operations says what the word is. Run in-process on a file.
 */

let root: string
let file: string

interface Ran {
  code: number
  out: string
  err: string
}

async function superglass(args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** Applies operations to the file through `superglass apply`. */
async function apply(ops: unknown[]): Promise<Ran> {
  const batch = path.join(root, 'batch.json')
  await writeFile(batch, JSON.stringify(ops))
  return superglass(['apply', file, batch])
}

const saved = async (): Promise<any> => JSON.parse(await readFile(file, 'utf8'))
/** What the style of each of these shapes says of its frame and its dash in the file: `no key` where it holds none. */
const words = async (ids: string[]): Promise<string[]> => {
  const vineyard = await saved()
  return ids.map((id) => `${vineyard.nodes[id].style.frame ?? 'no key'} / ${vineyard.nodes[id].style.dash ?? 'no key'}`)
}

/** A vineyard: two zones (a slope, and a terrace in dashes) and a cask, none of which says a frame. */
const START = [
  { op: 'addShape', id: 'slope', kind: 'zone', label: 'Slope' },
  { op: 'addShape', id: 'terrace', kind: 'zone', label: 'Terrace', style: { dash: 'dashed' } },
  { op: 'addShape', id: 'cask', kind: 'cylinder', label: 'Cask' },
]

/** A text that is no value, with the mark 27 (an escape) before it: neither may reach a stream. */
const SENT = `${String.fromCodePoint(27)}[31msideways`

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-zone-frame-'))
  file = path.join(root, 'vineyard.superglass.json')
  await writeFile(path.join(root, 'vineyard.ops.json'), JSON.stringify(START))
  expect((await superglass(['new', 'Vineyard', '--file', file, '--from-ops', path.join(root, 'vineyard.ops.json')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('the corner brackets of a zone on the command line', () => {
  it('superglass apply lays the word by all three operations, a dash goes off, and the file keeps it', async () => {
    const laid = await apply([
      { op: 'updateShape', shape: 'slope', style: { frame: 'brackets' } },
      { op: 'updateWhere', shapes: { labelMatches: '^Terrace$' }, set: { style: { frame: 'brackets' } } },
      { op: 'addShape', id: 'arbour', kind: 'zone', label: 'Arbour', style: { frame: 'brackets', dash: 'dotted' } },
    ])
    expect(laid.code).toBe(EXIT.ok)
    expect(await words(['slope', 'terrace', 'cask', 'arbour'])).toEqual(['brackets / no key', 'brackets / no key', 'no key / no key', 'brackets / dotted'])
    expect(laid.out + laid.err).not.toContain('"frame"')
  })

  it('superglass outline says corner brackets on the line of each shape that has them, and on no other', async () => {
    const lines = (await superglass(['outline', file])).out.split('\n')
    const says = (id: string): boolean => (lines.find((line) => line.trimStart().startsWith(`${id} "`)) ?? '').includes('corner brackets')
    expect(['slope', 'terrace', 'cask', 'arbour'].map(says)).toEqual([true, true, false, true])
    expect(lines.filter((line) => line.includes('corner brackets'))).toHaveLength(3)
  })

  it('a shape that is no zone keeps the word, and the answer says so in one line', async () => {
    const kept = await apply([{ op: 'updateShape', shape: 'cask', style: { frame: 'brackets' } }])
    expect(kept.code).toBe(EXIT.ok)
    expect(kept.out + kept.err).toContain('"frame" lays corner brackets on a zone: 1 other shape keeps the word and draws no brackets.')
    expect(await words(['cask'])).toEqual(['brackets / no key'])
  })

  it('superglass apply takes the brackets off by a dash laid alone, by whole and by null', async () => {
    expect((await apply([{ op: 'updateShape', shape: 'slope', style: { dash: 'dashed' } }, { op: 'updateShape', shape: 'terrace', style: { frame: 'whole' } }])).code).toBe(EXIT.ok)
    expect(await words(['slope', 'terrace', 'arbour'])).toEqual(['no key / dashed', 'no key / no key', 'brackets / dotted'])
    expect((await apply([{ op: 'updateWhere', shapes: {}, everywhere: true, set: { style: { frame: null } } }])).code).toBe(EXIT.ok)
    expect(await words(['slope', 'terrace', 'cask', 'arbour'])).toEqual(['no key / dashed', 'no key / no key', 'no key / no key', 'no key / dotted'])
  })

  it.each<[door: string, path: string, op: (frame: unknown) => object]>([
    ['addShape', 'style.frame', (frame) => ({ op: 'addShape', kind: 'zone', label: 'Row', style: { frame } })],
    ['updateShape', 'style.frame', (frame) => ({ op: 'updateShape', shape: 'slope', style: { frame } })],
    ['updateWhere', 'set.style.frame', (frame) => ({ op: 'updateWhere', shapes: { kind: 'zone' }, set: { style: { frame } } })],
  ])('superglass apply refuses what is no value through %s by the one sentence, shows nothing of it on either stream, and the file stays', async (_door, field, op) => {
    const before = await readFile(file, 'utf8')
    const refused = await apply([op(SENT)])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain(`"${field}" must be "brackets", "whole" or null.`)
    for (const stream of [refused.out, refused.err]) {
      expect(stream).not.toContain('sideways')
      expect(stream).not.toContain(String.fromCodePoint(27))
    }
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it.each(['addShape', 'updateShape'])('the help of %s names the field with its clause', (name) => {
    const fields = OPS.find((doc) => doc.op === name)?.signature ?? ''
    expect(fields).toContain(`frame: ${FRAME_IS}`)
  })

  it('the clause is short: 260 letters at the most with the name of the field', () => {
    expect(`frame: ${FRAME_IS}`.length).toBeLessThanOrEqual(260)
  })
})
