// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { seeded } from '../geometry/testing/sankeysByHand'
import { bandsOf, SANKEY_LIMITS, sankeysOf } from '../model/sankey'
import { budget, withSankeyOf } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { copySelection, pasteText } from './clipboard'
import { doc, resetApp, select, toasts } from './defs/testkit'

vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))

/**
 * A text on the clipboard is anybody's: whatever a copy says of bands and Sankeys, what a paste lays is a
 * drawing that its own file reads back with nothing to put right, nothing that stood is another thing, and
 * Undo gives the drawing as it was.
 */

const BARS = ['Salary', 'Budget', 'Other', 'Rent', 'Food', 'Travel', 'Savings', 'Fun', 'Spending']
const SEEDS = 500

type Said = Record<string, unknown>
interface Copy extends Said {
  nodes: Said[]
  edges: Said[]
  sankeyRecords: Record<string, Said>
}

/** A key that every object answers, laid as a key of its own. */
const own = (table: Said, key: string, value: unknown): void => void Object.defineProperty(table, key, { value, enumerable: true, writable: true, configurable: true })
const mark = (...codes: number[]): string => String.fromCodePoint(...codes)

/** The copy of the nine bars of the budget, as the app writes it. */
function copied(): Copy {
  resetApp(budget())
  select(BARS)
  return JSON.parse(copySelection()!) as Copy
}

/** The changes a hand could make to the text of a copy, each by chance. */
const CHANGES: ReadonlyArray<(copy: Copy, next: () => number) => void> = [
  // A band says that it goes back.
  (copy, next) => void (pick(copy.edges, next).back = true),
  // A band back along another band, which closes a ring, and says so or not.
  (copy, next) => {
    const along = pick(copy.edges, next)
    copy.edges.push({ ...along, id: `ring${copy.edges.length}`, source: along.target, target: along.source, ...(next() < 0.7 && { back: true }) })
  },
  // The ends of a band among the copied bars, or at a shape that is not copied.
  (copy, next) => {
    const end = next() < 0.5 ? 'source' : 'target'
    pick(copy.edges, next)[end] = { nodeId: next() < 0.8 ? pick(copy.nodes, next).id : 'Stranger' }
  },
  // The Sankey that a band names: one that stands, one of another record, one with no record, a key of every object.
  (copy, next) => void (pick(copy.edges, next).sankey = pick(['sk1', 'sk2', 'r1', 'r2', 'none', '__proto__', 'constructor'], next)),
  // An amount that is none.
  (copy, next) => void (pick(copy.edges, next).value = pick([0, -1, 1e15, 1e16, null, 'much'], next)),
  // A bend of a band.
  (copy, next) => void (pick(copy.edges, next).bow = pick([0, 1, -40, 1e9, 'far'], next)),
  // A band twice, under its own id or under the id of a band that stands.
  (copy, next) => void copy.edges.push({ ...pick(copy.edges, next), ...(next() < 0.5 && { id: 'e-Salary-Budget' }) }),
  // More records: under other ids, under a key of every object, under another id than its key.
  (copy, next) => {
    const record = { ...aRecord(copy, next) }
    const key = pick(['r1', 'r2', 'sk2', '__proto__'], next)
    if (typeof copy.sankeyRecords === 'object') own(copy.sankeyRecords, key, { ...record, id: next() < 0.8 ? key : 'sk9' })
  },
  // Columns and places by hand: of copied bars and of shapes that stand, within the bounds and past them.
  (copy, next) => {
    const record = aRecord(copy, next)
    const bar = String(next() < 0.7 ? pick(copy.nodes, next).id : 'Salary')
    if (next() < 0.5) record.columns = { [bar]: pick([0, 3, SANKEY_LIMITS.columns, -1, 1.5], next) }
    else record.hand = { [bar]: { x: pick([20, SANKEY_LIMITS.hand, SANKEY_LIMITS.hand + 1, 'left'], next) } }
  },
  // The corner and the size of a frame, at the bound and past it.
  (copy, next) => {
    const record = aRecord(copy, next)
    if (next() < 0.5) record.at = { x: pick([SANKEY_LIMITS.at, SANKEY_LIMITS.at + 1, -SANKEY_LIMITS.at, null], next), z: 0 }
    else record.along = pick([SANKEY_LIMITS.frameLeast, SANKEY_LIMITS.frameMost + 1, -1, 'wide'], next)
  },
  // What a record says of its look, as marks and as things that are no words.
  (copy, next) => void Object.assign(aRecord(copy, next), pick([{ unit: mark(0x202e, 0x24) }, { unit: 'u'.repeat(100) }, { style: 7 }, { theme: {} }, { fall: -1 }], next)),
  // The records gone, or no table.
  (copy, next) => void (copy.sankeyRecords = pick<Copy['sankeyRecords']>([{}, [] as unknown as Copy['sankeyRecords'], 'records' as unknown as Copy['sankeyRecords']], next)),
  // A shape twice, a shape under the id of a shape that stands, a shape gone.
  (copy, next) => {
    const shape = pick(copy.nodes, next)
    if (next() < 0.4) copy.nodes.push({ ...shape })
    else if (next() < 0.5) copy.nodes.push({ ...shape, id: 'Salary', label: `Sa${mark(0x200b)}lary` })
    else copy.nodes.splice(copy.nodes.indexOf(shape), 1)
  },
  // Many more connectors that say they are bands of one record: past what a Sankey keeps, once in a while.
  (copy, next) => {
    const along = pick(copy.edges, next)
    const more = next() < 0.12 ? SANKEY_LIMITS.bands + 1 : 3
    for (let at = 0; at < more; at++) copy.edges.push({ ...along, id: `more${copy.edges.length}` })
  },
]

function pick<T>(of: readonly T[], next: () => number): T {
  return of[Math.floor(next() * of.length)]
}

/** One of the records of a copy, or a thing that is thrown away where an earlier change left none. */
function aRecord(copy: Copy, next: () => number): Said {
  const records = typeof copy.sankeyRecords === 'object' ? Object.values(copy.sankeyRecords) : []
  return records.length > 0 ? pick(records, next) : {}
}

/** The drawings that a copy is pasted into: the budget, with a second Sankey, with a third where the second id is free, and with a bar picked. */
const STANDS: ReadonlyArray<() => void> = [
  () => resetApp(budget()),
  () => resetApp(withSankeyOf(budget(), [['Mine', 'Mill', 7]], 'sk2')),
  () => resetApp(withSankeyOf(budget(), [['Mine', 'Mill', 7]], 'sk3')),
  () => {
    resetApp(budget())
    select(['Budget'])
  },
]

const bytes = (): string => serializeDocument(doc())
/** Every shape, connector and record that stands, by what it is. */
function standing(drawing: ArchDocument): Map<string, unknown> {
  return new Map<string, unknown>([...Object.entries(drawing.nodes).map(([id, node]) => [`shape ${id}`, node] as const), ...Object.entries(drawing.edges).map(([id, edge]) => [`connector ${id}`, edge] as const), ...sankeysOf(drawing).map((sankey) => [`Sankey ${sankey.id}`, sankey] as const)])
}

describe('a copy text that a hand changed, pasted', () => {
  const text = copied()

  it(`leaves, in each of ${SEEDS} seeded cases, a drawing that reads back with nothing put right, what stood as it stood, and Undo gives the bytes before`, () => {
    const tally = { repaired: [] as string[], changed: [] as string[], notUndone: [] as number[], laid: 0, sankeys: 0, past: 0 }
    for (let seed = 1; seed <= SEEDS; seed++) {
      const next = seeded(seed)
      const copy = structuredClone(text)
      const changes = 1 + Math.floor(next() * 6)
      for (let at = 0; at < changes; at++) pick(CHANGES, next)(copy, next)
      STANDS[seed % STANDS.length]()
      const before = bytes()
      const stood = standing(doc())
      const had = useDoc.getState().past.length
      const pasted = JSON.stringify(copy)
      const times = seed % 5 === 0 ? 2 : 1
      for (let time = 0; time < times; time++) if (pasteText(pasted)) tally.laid++
      const now = standing(doc())
      for (const [what, thing] of stood) if (now.get(what) !== thing) tally.changed.push(`${seed}: ${what}`)
      const read = parseDocument(bytes())
      if (read.warnings.length > 0) tally.repaired.push(`${seed}: ${read.warnings[0]}`)
      tally.sankeys += sankeysOf(doc()).length - [...stood.keys()].filter((what) => what.startsWith('Sankey ')).length
      if (copy.edges.length > SANKEY_LIMITS.bands) tally.past++
      while (useDoc.getState().past.length > had) useDoc.getState().undo()
      if (bytes() !== before) tally.notUndone.push(seed)
    }
    expect({ repaired: tally.repaired, changed: tally.changed, notUndone: tally.notUndone }).toEqual({ repaired: [], changed: [], notUndone: [] })
    // The cases are not empty: most lay copies, many of them make a Sankey, and some bring more bands than a Sankey keeps.
    expect(tally.laid).toBeGreaterThan(SEEDS / 2)
    expect(tally.sankeys).toBeGreaterThan(SEEDS / 5)
    expect(tally.past).toBeGreaterThan(3)
  })
})

describe('a copy text of more bands than a Sankey keeps', () => {
  beforeEach(() => void resetApp(budget()))

  it('lays the first as bands of the new Sankey and the rest as plain connectors: the file reads back with nothing put right', () => {
    const copy = copied()
    const along = copy.edges[2]
    for (let at = 0; at < SANKEY_LIMITS.bands - 8 + 9; at++) copy.edges.push({ ...along, id: `more${at}` })
    resetApp(budget())
    expect(pasteText(JSON.stringify(copy))).toBe(true)
    expect(bandsOf(doc(), 'sk2')).toHaveLength(SANKEY_LIMITS.bands)
    expect(Object.values(doc().edges).filter((edge) => edge.sankey === undefined)).toHaveLength(9)
    expect(parseDocument(bytes()).warnings).toEqual([])
  })
})

describe('a copy text with a band that says it goes back', () => {
  it('keeps the word where the pasted bands close its ring, and leaves it out where they do not', () => {
    const copy = copied()
    copy.edges[1].back = true
    resetApp(budget())
    pasteText(JSON.stringify(copy))
    expect(bandsOf(doc(), 'sk2').filter((band) => band.back)).toEqual([])
    expect(parseDocument(bytes()).warnings).toEqual([])

    const ring = copied()
    ring.edges.push({ ...ring.edges[2], id: 'again', source: ring.edges[2].target, target: ring.edges[2].source, back: true })
    resetApp(budget())
    pasteText(JSON.stringify(ring))
    expect(bandsOf(doc(), 'sk2').filter((band) => band.back)).toHaveLength(1)
    expect(parseDocument(bytes()).warnings).toEqual([])
  })
})

describe('a copy text that names a Sankey which it does not hold whole', () => {
  it.each([
    ['a record past a bound', (copy: Copy) => void (Object.values(copy.sankeyRecords)[0].along = -1)],
    ['no record', (copy: Copy) => void (copy.sankeyRecords = {})],
  ])('with %s lays its bands as plain connectors and says so', (_what, change) => {
    const copy = copied()
    change(copy)
    resetApp(budget())
    expect(pasteText(JSON.stringify(copy))).toBe(true)
    expect(sankeysOf(doc())).toHaveLength(1)
    expect(Object.values(doc().edges).filter((edge) => edge.sankey === undefined)).toHaveLength(8)
    expect(toasts()).toEqual(['A Sankey of the copy does not read, so its bands are plain connectors.'])
    expect(parseDocument(bytes()).warnings).toEqual([])
  })
})
