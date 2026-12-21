import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, ID, SankeyHand } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { hundredth, sankeyLaid, sankeysLaid } from './sankeyLaid'
import type * as layoutFile from './sankeyLayout'
import { opened } from './testing/sankeys'
import { bothWays, columnOf, fedOf, pass, sayingSlots, seeded, the22Bars, throughFile, withLooks } from './testing/sankeysByHand'

/**
 * A Sankey with bars by hand is read back as it was laid: the file that an opening writes is written again,
 * byte for byte, by the next opening, however long a column is and however many of its bars say slots of each
 * other, and what was laid is read back by two layouts at the most. The step that settles a drawing writes
 * into such a Sankey whether each place by hand is followed; where the bars stand and how high stays as the
 * file said it.
 */

const counts = vi.hoisted(() => ({ layouts: 0 }))

vi.mock('./sankeyLayout', async (original) => {
  const file = await original<typeof layoutFile>()
  return {
    ...file,
    sankeyLayout: (asked: layoutFile.SankeyLayoutIn) => {
      counts.layouts++
      return file.sankeyLayout(asked)
    },
  }
})

beforeEach(() => {
  counts.layouts = 0
})

type Hand = Record<ID, SankeyHand>

/** What somebody set by hand in every Sankey of a file, as one line: how far each bar stands from its place and how high it is. */
const records = (text: string): string =>
  JSON.stringify(Object.values(parseDocument(text).doc.sankeys ?? {}).map(({ id, hand }) => [id, hand ? Object.entries(hand).map(([bar, { x, z, height }]) => [bar, x, z, height]) : null]))

/** Whether every bar of every Sankey of a file is drawn once, at a place of finite numbers. */
const drawnOnce = (text: string): boolean =>
  sankeysLaid(parseDocument(text).doc).every(({ bars, layout }) => layout.bars.size === bars.length && bars.every(({ id }) => [layout.bars.get(id)?.x, layout.bars.get(id)?.z, layout.bars.get(id)?.length].every(Number.isFinite)))

let files = 0

/** What the opening of a file does that the opening of a file which is read back as it was laid does not. A pass follows from its text alone, so a third pass says nothing new: every sixteenth file runs one all the same. */
function notReadBack(file: string): string[] {
  const first = pass(file)
  const second = pass(first)
  const wrong = second === first ? [] : ['the second pass writes other bytes']
  if (files++ % 16 === 0 && pass(second) !== second) wrong.push('the third pass writes other bytes')
  if (records(first) !== records(file) || records(second) !== records(file)) wrong.push('the record changed')
  if (!drawnOnce(first)) wrong.push('a bar is not drawn once')
  return wrong
}

/** The bars of each column of a Sankey from the top, each with the middle at which it is laid across the flow. */
function columnsOf(doc: ArchDocument, sankey: ID): { id: ID; z: number }[][] {
  const columns = new Map<number, { id: ID; z: number }[]>()
  for (const [id, { z, column }] of sankeyLaid(doc, sankey)!.layout.bars) columns.set(column, [...(columns.get(column) ?? []), { id, z }])
  return [...columns.values()].map((bars) => bars.sort((one, other) => one.z - other.z))
}

/** The entries with which bars of one column say the slot so many places on: the bars by their number from the top. */
const slotsSaid = (bars: readonly { id: ID; z: number }[], slots: Readonly<Record<number, number>>): Hand =>
  Object.fromEntries(Object.entries(slots).map(([nth, by]) => [bars[Number(nth)].id, { z: hundredth(bars[Number(nth) + by].z - bars[Number(nth)].z) }]))

/** The drawing with these bars of a Sankey by hand: each bar for which `stands` says so stands where its entry says. */
function withHand(doc: ArchDocument, sankey: ID, hand: Hand, stands: (bar: ID) => boolean): ArchDocument {
  const nodes = { ...doc.nodes }
  for (const [bar, { x = 0, z = 0 }] of Object.entries(hand)) {
    if (stands(bar)) nodes[bar] = { ...nodes[bar], position: { x: hundredth(nodes[bar].position.x + x), z: hundredth(nodes[bar].position.z + z) } }
  }
  return { ...doc, nodes, sankeys: { ...doc.sankeys, [sankey]: { ...doc.sankeys![sankey], hand } } }
}

/**
 * What bars of a column of so many say, by their number from the top, as a seed has it: a slot up to three
 * places away, two neighbours each other's slots, a ring of 3 to 8 that goes round, a chain of 2 to 9 bars
 * that each say the slot of the next, on about this share of the bars.
 */
function seededSlots(count: number, share: number, below: (count: number) => number): Record<number, number> {
  const slots: Record<number, number> = {}
  const free = (from: number, bars: number): boolean => from >= 0 && from + bars <= count && Array.from({ length: bars }, (_, nth) => from + nth).every((nth) => !(nth in slots))
  for (let entries = Math.ceil(count * share); entries > 0; entries--) {
    const nth = below(count)
    const kind = below(10)
    if (kind < 5) {
      const to = nth + (1 + below(3)) * (below(2) === 0 ? 1 : -1)
      if (free(nth, 1) && to >= 0 && to < count) slots[nth] = to - nth
    } else if (kind < 7) {
      if (free(nth, 2)) Object.assign(slots, { [nth]: 1, [nth + 1]: -1 })
    } else if (kind < 9) {
      const ring = 3 + below(6)
      const back = below(2) === 0
      if (free(nth, ring)) for (let bar = 0; bar < ring; bar++) slots[nth + bar] = back ? (bar === 0 ? ring - 1 : -1) : bar === ring - 1 ? 1 - ring : 1
    } else {
      const chain = 2 + below(8)
      if (free(nth, chain) && nth + chain < count) for (let bar = 0; bar < chain; bar++) slots[nth + bar] = 1
    }
  }
  return slots
}

/** The amounts of the bars of a column by their number: bars of one length, of two, of three and of five. */
const AMOUNTS: ((nth: number) => number)[] = [() => 1, (nth) => [1, 2][nth % 2], (nth) => [1, 1, 3, 2][nth % 4], (nth) => 1 + ((nth * 7) % 5)]

/** Which bars by hand stand where their entry says in a seeded file: all, none, or each with one chance in two. */
const standsAs = (seed: number, below: (count: number) => number): ((bar: ID) => boolean) => (seed % 3 === 0 ? () => true : seed % 3 === 1 ? () => false : () => below(2) === 0)

describe('22 bars of one length in a frame 400 across, seventeen of which say a slot up to three places away', () => {
  it('the second pass of the opening writes the bytes of the first, with the bars where the entries say and where they are laid', () => {
    for (const file of the22Bars()) expect(notReadBack(file)).toEqual([])
  })
})

describe('a column of 12 to 200 bars of which a tenth to all say slots of each other', () => {
  /** The text of a file that follows from a seed: bars of one length or of several, a frame 80 to 40,000 across, and beside the slots a few small steps and places past the end of the column. */
  function longColumn(seed: number): string {
    const next = seeded(seed)
    const below = (count: number): number => Math.floor(next() * count)
    const count = 12 + below(189)
    const column = columnOf(count, [80, 400, 2000, 40_000][below(4)], AMOUNTS[seed % 2 === 0 ? 0 : below(AMOUNTS.length)])
    const fed = fedOf(column)
    const hand = slotsSaid(fed, seededSlots(count, [0.1, 0.3, 0.6, 1][below(4)], below))
    for (let others = below(4); others > 0; others--) {
      const bar = fed[below(count)]
      if (!(bar.id in hand)) hand[bar.id] = { z: below(2) === 0 ? 3 : hundredth(fed[count - 1].z + 20 + below(40) * (bar.length + 9) - bar.z) }
    }
    return serializeDocument(withHand(column, 'sk1', hand, standsAs(seed, below)))
  }

  it.each([1, 501, 1001, 1501, 2001, 2501])('500 seeded columns from seed %i: the second pass writes the bytes of the first, the record is kept, every bar is drawn once', (from) => {
    const wrong: number[] = []
    for (let seed = from; seed < from + 500; seed++) if (notReadBack(longColumn(seed)).length > 0) wrong.push(seed)
    expect(wrong).toEqual([])
  }, 120_000)
})

describe('400 bars of one length in a frame 400 across, in rings of eight end to end', () => {
  it.each([
    ['seven bars say the next slot and the eighth the first', (nth: number) => (nth % 8 < 7 ? 1 : -7)],
    ['seven bars say the slot before and the first the eighth', (nth: number) => (nth % 8 > 0 ? -1 : 7)],
  ])('%s: the second pass writes the bytes of the first, with the bars where the entries say and where they are laid', (_, by) => {
    const column = columnOf(400, 400)
    const slots = Object.fromEntries(Array.from({ length: 400 }, (_, nth) => [nth, by(nth)]))
    for (const file of bothWays(column, sayingSlots(column, slots))) expect(notReadBack(file)).toEqual([])
  })
})

describe('several columns by hand in one Sankey, and two Sankeys in one diagram', () => {
  /** So many columns of so many bars under a name: each bar feeds the bar of its number in the next column. */
  const columnsLinked = (name: string, columns: number, bars: number): Link[] =>
    Array.from({ length: (columns - 1) * bars }, (_, nth): Link => [`${name}${Math.floor(nth / bars)}-${nth % bars}`, `${name}${Math.floor(nth / bars) + 1}-${nth % bars}`, 1])

  /** The drawing with seeded slots said in every column of a Sankey. */
  function slotsInEveryColumn(doc: ArchDocument, sankey: ID, seed: number, below: (count: number) => number): ArchDocument {
    const hand: Hand = {}
    for (const bars of columnsOf(doc, sankey)) Object.assign(hand, slotsSaid(bars, seededSlots(bars.length, 0.6, below)))
    return withHand(doc, sankey, hand, standsAs(seed, below))
  }

  function severalColumns(seed: number): string {
    const next = seeded(seed)
    const below = (count: number): number => Math.floor(next() * count)
    const doc = throughFile(opened(withSankeyOf(createDocument('Columns'), columnsLinked('c', 2 + below(5), 8 + below(24)))))
    return serializeDocument(slotsInEveryColumn(doc, 'sk1', seed, below))
  }

  function twoSankeys(seed: number): string {
    const next = seeded(seed)
    const below = (count: number): number => Math.floor(next() * count)
    const made = withSankeyOf(withSankeyOf(createDocument('Two'), columnsLinked('c', 2, 12 + below(30))), columnsLinked('d', 2, 12 + below(30)), 'sk2')
    made.sankeys = { ...made.sankeys, sk2: { ...made.sankeys!.sk2, at: { x: 1500, z: -777.5 } } }
    const doc = throughFile(opened(made))
    return serializeDocument(slotsInEveryColumn(slotsInEveryColumn(doc, 'sk1', seed, below), 'sk2', seed, below))
  }

  it.each<[string, (seed: number) => string, number]>([
    ['2 to 6 columns of 8 to 31 bars', severalColumns, 400],
    ['two Sankeys of two columns of 12 to 41 bars', twoSankeys, 300],
  ])('%s, slots said in every column, %#: the second pass writes the bytes of the first in each of the seeded files', (_, made, files) => {
    const wrong: number[] = []
    for (let seed = 1; seed <= files; seed++) if (notReadBack(made(seed)).length > 0) wrong.push(seed)
    expect(wrong).toEqual([])
  }, 120_000)
})

describe('2,000 bars of one length of which every one says a slot one to three places away', () => {
  function everyBarSays(seed: number, stands: boolean): ArchDocument {
    const next = seeded(seed)
    const column = columnOf(2000, 40_000)
    const slots = Object.fromEntries(Array.from({ length: 2000 }, (_, nth) => [nth, (1 + Math.floor(next() * 3)) * (nth < 3 || (nth < 1997 && next() < 0.5) ? 1 : -1)]))
    return throughFile(withHand(column, 'sk1', sayingSlots(column, slots), () => stands))
  }

  it.each([
    [1, true],
    [1, false],
    [2, true],
    [2, false],
  ])('seed %i, the bars where their entries say: %s: one laying asks eight layouts at the most, and what it lays is written again by two at the most when it is read back', (seed, stands) => {
    const doc = everyBarSays(seed, stands)
    counts.layouts = 0
    const settled = opened(doc)
    expect(counts.layouts).toBeLessThanOrEqual(8)
    const back = throughFile(settled)
    counts.layouts = 0
    expect(serializeDocument(opened(back))).toBe(serializeDocument(settled))
    expect(counts.layouts).toBeLessThanOrEqual(2)
  }, 120_000)

  it('with its looks used up it is laid once as it is read, and every bar is drawn once', () => {
    const doc = everyBarSays(3, false)
    counts.layouts = 0
    const text = withLooks(5000, () => serializeDocument(opened(doc)))
    expect(counts.layouts).toBeLessThanOrEqual(2)
    expect(drawnOnce(text)).toBe(true)
    expect(records(text)).toBe(records(serializeDocument(doc)))
  }, 120_000)
})
