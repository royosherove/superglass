import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { OPS, ZONE_STRENGTHS_ARE, ZONE_TITLE_SHARE_IS } from './vocabulary'

/**
 * The strengths of the floor and of the frame of a zone, on the command line: `superglass apply` takes the words
 * `fillOpacity` and `strokeOpacity` in the style of a zone, lays them, the file keeps them, null takes them off,
 * what is no number from 0 to 1 and a number on a shape that is no zone is refused without being shown, the
 * outline says them, and the help of the operations says what the words are. Run in-process on a file.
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
/** What the style of each of these shapes says under a word in the file: `no key` where it holds no such word. */
const words = async (word: string, ids: string[]): Promise<unknown[]> => {
  const orchard = await saved()
  return ids.map((id) => orchard.nodes[id].style[word] ?? 'no key')
}

/** An orchard: two zones (a meadow and a nursery) and a ladder, none of which says a word. */
const START = [
  { op: 'addShape', id: 'meadow', kind: 'zone', label: 'Meadow' },
  { op: 'addShape', id: 'nursery', kind: 'zone', label: 'Nursery', position: { x: 900, z: 0 } },
  { op: 'addShape', id: 'ladder', kind: 'cylinder', label: 'Ladder', position: { x: 0, z: 700 } },
]

/** A text that is no value, with the mark 27 (an escape) before it: neither may reach a stream. */
const SENT = `${String.fromCodePoint(27)}[31msideways`

const lineOf = (outline: string, id: string): string => outline.split('\n').find((line) => line.trimStart().startsWith(`${id} "`)) ?? ''

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-zone-strengths-'))
  file = path.join(root, 'orchard.superglass.json')
  await writeFile(path.join(root, 'orchard.ops.json'), JSON.stringify(START))
  expect((await superglass(['new', 'Orchard', '--file', file, '--from-ops', path.join(root, 'orchard.ops.json')])).code).toBe(EXIT.ok)
  await writeFile(path.join(root, 'before.superglass.json'), await readFile(file, 'utf8'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('the strengths of a zone on the command line', () => {
  it('superglass apply lays the words by all three operations, and the file keeps them', async () => {
    const laid = await apply([
      { op: 'updateShape', shape: 'meadow', style: { fillOpacity: 0.6, strokeOpacity: 0.3 } },
      { op: 'updateWhere', shapes: { labelMatches: '^Nursery$' }, set: { style: { fillOpacity: 0 } } },
      { op: 'addShape', id: 'grove', kind: 'zone', label: 'Grove', position: { x: 900, z: 700 }, style: { strokeOpacity: 1 } },
    ])
    expect(laid.code).toBe(EXIT.ok)
    expect(await words('fillOpacity', ['meadow', 'nursery', 'ladder', 'grove'])).toEqual([0.6, 0, 'no key', 'no key'])
    expect(await words('strokeOpacity', ['meadow', 'nursery', 'ladder', 'grove'])).toEqual([0.3, 'no key', 'no key', 1])
  })

  it('superglass outline says the two strengths on the line of each zone that has them, and on no other line', async () => {
    const outline = (await superglass(['outline', file])).out
    expect(lineOf(outline, 'meadow')).toContain('floor opacity 0.6, frame opacity 0.3')
    expect(lineOf(outline, 'nursery')).toContain('floor opacity 0')
    expect(lineOf(outline, 'grove')).toContain('frame opacity 1')
    expect(outline.split('\n').filter((line) => /floor opacity|frame opacity/.test(line))).toHaveLength(3)
  })

  it('superglass apply takes the words off by null, and the line of the zone is as it was', async () => {
    const before = lineOf((await superglass(['outline', path.join(root, 'before.superglass.json')])).out, 'meadow')
    expect((await apply([{ op: 'updateWhere', shapes: {}, set: { style: { fillOpacity: null, strokeOpacity: null } } }])).code).toBe(EXIT.ok)
    expect(await words('fillOpacity', ['meadow', 'nursery', 'ladder', 'grove'])).toEqual(['no key', 'no key', 'no key', 'no key'])
    expect(await words('strokeOpacity', ['meadow', 'nursery', 'ladder', 'grove'])).toEqual(['no key', 'no key', 'no key', 'no key'])
    expect(lineOf((await superglass(['outline', file])).out, 'meadow')).toBe(before)
  })

  it.each<[door: string, path: string, op: (style: object) => object]>([
    ['addShape', 'style', (style) => ({ op: 'addShape', kind: 'zone', label: 'Row', style })],
    ['updateShape', 'style', (style) => ({ op: 'updateShape', shape: 'meadow', style })],
    ['updateWhere', 'set.style', (style) => ({ op: 'updateWhere', shapes: { kind: 'zone' }, set: { style } })],
  ])('superglass apply refuses what is no number from 0 to 1 through %s by the one sentence, shows nothing of it on either stream, and the file stays', async (_door, field, op) => {
    const before = await readFile(file, 'utf8')
    for (const [word, value] of [['fillOpacity', SENT], ['strokeOpacity', 7], ['fillOpacity', '0.4']] as const) {
      const refused = await apply([op({ [word]: value })])
      expect(refused.code).not.toBe(EXIT.ok)
      expect(refused.err).toContain(`"${field}.${word}" must be a number from 0 to 1, or null to take it off.`)
      for (const stream of [refused.out, refused.err]) {
        expect(stream).not.toContain('sideways')
        expect(stream).not.toContain(String.fromCodePoint(27))
      }
    }
    const refused = await apply([op({ labelOpacity: SENT })])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain(`"${field}.labelOpacity" must be a number from 0 to 1, or null to take it off.`)
    expect(refused.err).not.toContain('sideways')
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it('superglass apply lays the share of the title through each of the three, the outline says it back, and null takes it off', async () => {
    const before = lineOf((await superglass(['outline', file])).out, 'meadow')
    expect((await apply([{ op: 'updateShape', shape: 'meadow', style: { labelOpacity: 0.4 } }])).code).toBe(EXIT.ok)
    expect((await apply([{ op: 'updateWhere', shapes: { labelMatches: '^Nursery$' }, set: { style: { labelOpacity: 0 } } }])).code).toBe(EXIT.ok)
    expect((await apply([{ op: 'addShape', id: 'hedge', kind: 'zone', label: 'Hedge', position: { x: 2700, z: 0 }, style: { labelOpacity: 1 } }])).code).toBe(EXIT.ok)
    expect(await words('labelOpacity', ['meadow', 'nursery', 'hedge', 'ladder'])).toEqual([0.4, 0, 1, 'no key'])
    const outline = (await superglass(['outline', file])).out
    expect(lineOf(outline, 'meadow')).toBe(`${before}, title opacity 0.4`)
    expect(lineOf(outline, 'nursery')).toContain('title opacity 0')
    expect((await apply([{ op: 'updateWhere', shapes: {}, set: { style: { labelOpacity: null } } }])).code).toBe(EXIT.ok)
    expect(await words('labelOpacity', ['meadow', 'nursery', 'hedge', 'ladder'])).toEqual(['no key', 'no key', 'no key', 'no key'])
    expect(lineOf((await superglass(['outline', file])).out, 'meadow')).toBe(before)
  })

  it('superglass apply refuses a number on a shape that is no zone by the sentence that says a zone takes it, and the file stays', async () => {
    const before = await readFile(file, 'utf8')
    const refused = await apply([{ op: 'updateShape', shape: 'ladder', style: { fillOpacity: 0.6 } }])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain('"style.fillOpacity" is for a zone (a shape of kind "zone"): it says how strong the floor of a zone is drawn, and would draw nothing on another shape.')
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it.each(['addShape', 'updateShape'])('the help of %s names the two fields with their clause', (name) => {
    const fields = OPS.find((doc) => doc.op === name)?.signature ?? ''
    expect(fields).toContain(`fillOpacity, strokeOpacity: ${ZONE_STRENGTHS_ARE}`)
    expect(fields).toContain(`labelOpacity: ${ZONE_TITLE_SHARE_IS}`)
  })

  it('the clause is short: 200 letters at the most with the names of the fields', () => {
    expect(`fillOpacity, strokeOpacity: ${ZONE_STRENGTHS_ARE}`.length).toBeLessThanOrEqual(200)
  })

  it('the clause of the title is short: 200 letters at the most with the name of the field', () => {
    expect(`labelOpacity: ${ZONE_TITLE_SHARE_IS}`.length).toBeLessThanOrEqual(200)
  })
})
