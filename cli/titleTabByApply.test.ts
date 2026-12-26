import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { OPS, TITLE_AS_IS } from './vocabulary'

/**
 * The title of a zone on a tab, on the command line: `superglass apply` takes the word `titleAs` in the style of
 * a shape, lays it, the file keeps it, corner and null take it off, what is no value is refused without being
 * shown, the outline says it, and the help of the operations says what the word is. Run in-process on a file.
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
/** What the style of each of these shapes says of its title in the file: `no key` where it holds no such word. */
const words = async (ids: string[]): Promise<string[]> => {
  const orchard = await saved()
  return ids.map((id) => orchard.nodes[id].style.titleAs ?? 'no key')
}

/** An orchard: two zones (a meadow, and a nursery in dashes) and a ladder, none of which says the word. */
const START = [
  { op: 'addShape', id: 'meadow', kind: 'zone', label: 'Meadow' },
  { op: 'addShape', id: 'nursery', kind: 'zone', label: 'Nursery', style: { dash: 'dashed' } },
  { op: 'addShape', id: 'ladder', kind: 'cylinder', label: 'Ladder' },
]

/** A text that is no value, with the mark 27 (an escape) before it: neither may reach a stream. */
const SENT = `${String.fromCodePoint(27)}[31msideways`

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-zone-title-'))
  file = path.join(root, 'orchard.superglass.json')
  await writeFile(path.join(root, 'orchard.ops.json'), JSON.stringify(START))
  expect((await superglass(['new', 'Orchard', '--file', file, '--from-ops', path.join(root, 'orchard.ops.json')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('the title of a zone on a tab on the command line', () => {
  it('superglass apply lays the word by all three operations, the dashes stay, and the file keeps it', async () => {
    const laid = await apply([
      { op: 'updateShape', shape: 'meadow', style: { titleAs: 'tab' } },
      { op: 'updateWhere', shapes: { labelMatches: '^Nursery$' }, set: { style: { titleAs: 'tab' } } },
      { op: 'addShape', id: 'grove', kind: 'zone', label: 'Grove', style: { titleAs: 'tab', frame: 'brackets' } },
    ])
    expect(laid.code).toBe(EXIT.ok)
    expect(await words(['meadow', 'nursery', 'ladder', 'grove'])).toEqual(['tab', 'tab', 'no key', 'tab'])
    const orchard = await saved()
    expect([orchard.nodes.nursery.style.dash, orchard.nodes.grove.style.frame]).toEqual(['dashed', 'brackets'])
    expect(laid.out + laid.err).not.toContain('"titleAs"')
  })

  it('superglass outline says title on a tab on the line of each shape that has the word, and on no other', async () => {
    const lines = (await superglass(['outline', file])).out.split('\n')
    const says = (id: string): boolean => (lines.find((line) => line.trimStart().startsWith(`${id} "`)) ?? '').includes('title on a tab')
    expect(['meadow', 'nursery', 'ladder', 'grove'].map(says)).toEqual([true, true, false, true])
    expect(lines.filter((line) => line.includes('title on a tab'))).toHaveLength(3)
  })

  it('a shape that is no zone keeps the word, and the answer says so in one line', async () => {
    const kept = await apply([{ op: 'updateShape', shape: 'ladder', style: { titleAs: 'tab' } }])
    expect(kept.code).toBe(EXIT.ok)
    expect(kept.out + kept.err).toContain('"titleAs" lays the title of a zone on a tab: 1 other shape keeps the word and draws no tab.')
    expect(await words(['ladder'])).toEqual(['tab'])
  })

  it('superglass apply takes the tab off by corner and by null, and the frame of a zone stays', async () => {
    expect((await apply([{ op: 'updateShape', shape: 'meadow', style: { titleAs: 'corner' } }])).code).toBe(EXIT.ok)
    expect(await words(['meadow', 'nursery', 'ladder', 'grove'])).toEqual(['no key', 'tab', 'tab', 'tab'])
    expect((await apply([{ op: 'updateWhere', shapes: {}, everywhere: true, set: { style: { titleAs: null } } }])).code).toBe(EXIT.ok)
    expect(await words(['meadow', 'nursery', 'ladder', 'grove'])).toEqual(['no key', 'no key', 'no key', 'no key'])
    expect((await saved()).nodes.grove.style.frame).toBe('brackets')
  })

  it.each<[door: string, path: string, op: (titleAs: unknown) => object]>([
    ['addShape', 'style.titleAs', (titleAs) => ({ op: 'addShape', kind: 'zone', label: 'Row', style: { titleAs } })],
    ['updateShape', 'style.titleAs', (titleAs) => ({ op: 'updateShape', shape: 'meadow', style: { titleAs } })],
    ['updateWhere', 'set.style.titleAs', (titleAs) => ({ op: 'updateWhere', shapes: { kind: 'zone' }, set: { style: { titleAs } } })],
  ])('superglass apply refuses what is no value through %s by the one sentence, shows nothing of it on either stream, and the file stays', async (_door, field, op) => {
    const before = await readFile(file, 'utf8')
    const refused = await apply([op(SENT)])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain(`"${field}" must be "tab", "corner" or null.`)
    for (const stream of [refused.out, refused.err]) {
      expect(stream).not.toContain('sideways')
      expect(stream).not.toContain(String.fromCodePoint(27))
    }
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it.each(['addShape', 'updateShape'])('the help of %s names the field with its clause', (name) => {
    const fields = OPS.find((doc) => doc.op === name)?.signature ?? ''
    expect(fields).toContain(`titleAs: ${TITLE_AS_IS}`)
  })

  it('the clause is short: 160 letters at the most with the name of the field', () => {
    expect(`titleAs: ${TITLE_AS_IS}`.length).toBeLessThanOrEqual(160)
  })
})
