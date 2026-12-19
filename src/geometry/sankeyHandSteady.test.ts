import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, ID, SankeyHand } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { countingItems } from '../testing/countingItems'
import { BY_HAND, hundredth, sankeyLaid } from './sankeyLaid'
import { withSankeysSettled } from './sankeySettle'
import { opened } from './testing/sankeys'
import { saidByHand, seeded, throughFile } from './testing/sankeysByHand'

/**
 * A column in which many bars say a place by hand across the flow alone, some followed and some not, is the
 * same drawing however often it is opened, and an edit of something else moves none of its bars.
 */

/** One bar that feeds a column of so many bars, opened, in a frame this far across. */
function columnOf(count: number, across: number, amountOf: (nth: number) => number = () => 1): ArchDocument {
  const doc = withSankeyOf(createDocument('Column'), Array.from({ length: count }, (_, nth): Link => ['hub', `t${nth}`, amountOf(nth)]))
  doc.sankeys = { sk1: { ...doc.sankeys!.sk1, across } }
  return throughFile(opened(doc))
}

/** The fed bars of such a column from the top, as they are laid. */
function fedOf(doc: ArchDocument): { id: ID; z: number; length: number }[] {
  return [...sankeyLaid(doc, 'sk1')!.layout.bars].flatMap(([id, { z, length }]) => (id === 'hub' ? [] : [{ id, z, length }])).sort((one, other) => one.z - other.z)
}

/** One pass of the opening: the text of a file read, settled and written. */
const pass = (text: string): string => serializeDocument(withSankeysSettled(undefined, parseDocument(text).doc))

const recordOf = (doc: ArchDocument): string => JSON.stringify(doc.sankeys?.sk1?.hand ?? null)

/** Which bars by hand are followed, and whether some are and some are not. */
function followedOf(text: string): { followed: number; not: number } {
  const says = [...sankeyLaid(parseDocument(text).doc, 'sk1')!.hand.values()]
  const followed = says.filter((bar) => bar.followed).length
  return { followed, not: says.length - followed }
}

/**
 * The text of a file that follows from a seed: a column of 12 to 41 bars, of which 8 to 40 say a place across
 * the flow alone: a small step into the gap, the laid place of another bar, a place past the end of the column
 * or before its head, or one too far. The bars stand where their entries say in all, in none or in half.
 */
function seededColumn(seed: number): string {
  const next = seeded(seed)
  const below = (count: number): number => Math.floor(next() * count)
  const count = 12 + below(30)
  const column = columnOf(count, [80, 400, 2000, 40_000][below(4)], seed % 3 === 0 ? () => 1 + below(5) : () => 1)
  const fed = fedOf(column)
  const pitch = fed[1].z - fed[0].z
  const end = fed[count - 1].z + fed[count - 1].length
  const hand: Record<ID, SankeyHand> = {}
  const shuffled = fed.map((_, nth) => nth).sort(() => next() - 0.5)
  for (const nth of shuffled.slice(0, Math.min(count, 8 + below(33)))) {
    const { z, length } = fed[nth]
    const kind = below(10)
    const step =
      kind < 3
        ? (next() - 0.5) * Math.min(pitch - length, 6)
        : kind < 6
          ? fed[below(count)].z - z
          : kind < 8
            ? end + 20 + below(40) * (length + 9) - z
            : kind < 9
              ? fed[0].z - 30 - below(40) * (length + 9) - z
              : 39_990 - below(3)
    if (hundredth(step) !== 0) hand[fed[nth].id] = { z: hundredth(step) }
  }
  const standing = Object.keys(hand).filter(() => seed % 3 === 0 || (seed % 3 === 2 && below(2) === 0))
  return serializeDocument(saidByHand(column, hand, standing))
}

describe('a column of 12 to 41 bars with 8 to 40 places by hand across the flow alone', () => {
  it.each([1, 501, 1001, 1501, 2001])('500 seeded columns from seed %i: four passes of the opening write the same bytes, and the record is kept', (from) => {
    const wrong: Record<string, number[]> = { 'the second pass writes other bytes': [], 'the third pass writes other bytes': [], 'the fourth pass writes other bytes': [], 'the record changed': [] }
    let someAndSome = 0
    for (let seed = from; seed < from + 500; seed++) {
      const file = seededColumn(seed)
      const texts = [pass(file)]
      for (let more = 0; more < 3; more++) texts.push(pass(texts[more]))
      if (texts[1] !== texts[0]) wrong['the second pass writes other bytes'].push(seed)
      if (texts[2] !== texts[1]) wrong['the third pass writes other bytes'].push(seed)
      if (texts[3] !== texts[2]) wrong['the fourth pass writes other bytes'].push(seed)
      if (texts.some((text) => recordOf(parseDocument(text).doc) !== recordOf(parseDocument(file).doc))) wrong['the record changed'].push(seed)
      const { followed, not } = followedOf(texts[0])
      if (followed > 0 && not > 0 && followed + not > 10) someAndSome++
    }
    expect(wrong).toEqual({ 'the second pass writes other bytes': [], 'the third pass writes other bytes': [], 'the fourth pass writes other bytes': [], 'the record changed': [] })
    // Most of the columns hold more than ten such bars of which some are followed and some are not.
    expect(someAndSome).toBeGreaterThan(250)
  })
})

describe('14 bars of one column, ten moved 3 across the flow and one put past the end of the column', () => {
  /** The file as eleven drags leave it, opened twice, and the bar that feeds the last bar of the column. */
  function dragged(): { doc: ArchDocument; last: ID } {
    const column = columnOf(14, 400)
    const fed = fedOf(column)
    const out = fed.find(({ id }) => id === 't5')!
    const last = fed[fed.length - 1]
    const hand: Record<ID, SankeyHand> = Object.fromEntries(
      fed
        .filter(({ id }) => id !== 't5')
        .slice(0, 10)
        .map(({ id }) => [id, { z: 3 }]),
    )
    hand.t5 = { z: hundredth(last.z + last.length / 2 + 9 + out.length / 2 - out.z) }
    return { doc: parseDocument(pass(pass(serializeDocument(saidByHand(column, hand))))).doc, last: last.id }
  }
  const withAmount = (doc: ArchDocument, bar: ID, value: number): ArchDocument => {
    const band = Object.values(doc.edges).find((edge) => edge.target.nodeId === bar)!
    return withSankeysSettled(doc, { ...doc, edges: { ...doc.edges, [band.id]: { ...band, value } } })
  }
  const named = (doc: ArchDocument, label: string): ArchDocument => withSankeysSettled(doc, { ...doc, nodes: { ...doc.nodes, hub: { ...doc.nodes.hub, label } } })
  const across = (doc: ArchDocument): Record<ID, number> => Object.fromEntries(Object.values(doc.nodes).map(({ id, position }) => [id, position.z]))

  it('all eleven stand where they were put, and the file opened once more is the same', () => {
    const { doc } = dragged()
    expect(followedOf(serializeDocument(doc))).toEqual({ followed: 11, not: 0 })
    expect(pass(serializeDocument(doc))).toBe(serializeDocument(doc))
  })

  it('once the last bar is six times as long, the bar past the end is not followed, and an edit of a name moves no bar', () => {
    const { doc, last } = dragged()
    const longer = withAmount(doc, last, 6)
    expect(sankeyLaid(longer, 'sk1')!.hand.get('t5')).toMatchObject({ followed: false, stop: { why: 'beside' } })
    expect(followedOf(serializeDocument(longer))).toEqual({ followed: 10, not: 1 })
    const renamed = named(longer, 'Hub again')
    expect(across(renamed)).toEqual(across(longer))
    expect(recordOf(renamed)).toBe(recordOf(doc))
    expect(pass(serializeDocument(renamed))).toBe(serializeDocument(renamed))
  })

  it('where the looks of a Sankey are used up, the bar that is not followed is read less its entry: at the head of its column', () => {
    const { doc, last } = dragged()
    const longer = throughFile(withAmount(doc, last, 6))
    expect(sankeyLaid(longer, 'sk1')!.hand.get('t5')!.laid.z).toBeGreaterThan(sankeyLaid(longer, 'sk1')!.hand.get('t0')!.laid.z)
    const bound: { heldToRead: number } = BY_HAND
    const usual = bound.heldToRead
    bound.heldToRead = 20
    try {
      const read = sankeyLaid(throughFile(longer), 'sk1')!
      expect(read.hand.get('t5')!.laid.z).toBeLessThan(read.hand.get('t0')!.laid.z)
    } finally {
      bound.heldToRead = usual
    }
  })

  it('and with the amount as it was, the drawing is the first drawing again', () => {
    const { doc, last } = dragged()
    const back = withAmount(named(withAmount(doc, last, 6), 'Hub again'), last, 1)
    expect(serializeDocument(back)).toBe(serializeDocument({ ...doc, nodes: { ...doc.nodes, hub: { ...doc.nodes.hub, label: 'Hub again' } } }))
  })
})

describe('a column of 900 bars that stands far out of a frame 80 across', () => {
  /**
   * Twelve bars onto the laid place of another bar ten or eleven away. Of two of them the place less their
   * entry lies one slot past an end of the stack: the eleventh from each end, each onto the bar eleven further in.
   */
  function pastBothEnds(): ArchDocument {
    const column = columnOf(900, 80)
    const fed = fedOf(column)
    const onto = (nth: number, other: number): [ID, SankeyHand] => [fed[nth].id, { z: hundredth(fed[other].z - fed[nth].z) }]
    return saidByHand(column, Object.fromEntries([onto(10, 21), onto(889, 878), ...Array.from({ length: 10 }, (_, nth) => onto(100 + 70 * nth, 110 + 70 * nth))]), [])
  }

  it('keeps the order of its bars, follows none of the twelve, and is the same file at the second and the third opening', () => {
    const first = pass(serializeDocument(pastBothEnds()))
    const inOrder = (doc: ArchDocument): ID[] => fedOf(doc).map(({ id }) => id)
    expect(inOrder(parseDocument(first).doc)).toEqual(inOrder(columnOf(900, 80)))
    expect(followedOf(first)).toEqual({ followed: 0, not: 12 })
    expect(pass(first)).toBe(first)
    expect(pass(pass(first))).toBe(first)
  })
})

describe('a column of 2,000 bars of which every one says a place by hand across the flow alone', () => {
  /** Every third bar onto the laid place of the bar after it, every third a small step, every third out of the column: before its head from the upper half, past its end from the lower. */
  function everyBar(): ArchDocument {
    const column = columnOf(2000, 40_000)
    const fed = fedOf(column)
    const end = fed[fed.length - 1].z + fed[fed.length - 1].length
    const hand = Object.fromEntries(fed.map(({ id, z, length }, nth): [ID, SankeyHand] => [id, { z: hundredth(nth % 3 === 0 ? (fed[nth + 1]?.z ?? z + 3) - z : nth % 3 === 1 ? 3 : (nth < 1000 ? fed[0].z - 30 - (nth / 3) * (length + 9) : end + 20 + (nth / 3) * (length + 9)) - z) }]))
    return saidByHand(column, hand)
  }

  it('is the same file at the second, the third and the fourth opening, with bars that are followed and bars that are not', () => {
    const first = pass(serializeDocument(everyBar()))
    const { followed, not } = followedOf(first)
    expect(followed).toBeGreaterThan(600)
    expect(not).toBeGreaterThan(600)
    let text = first
    for (let more = 0; more < 3; more++) expect((text = pass(text))).toBe(first)
  })

  it('is read by holding each bar against the bars near it: its shapes are read under 40 times each, and never more than the bound says', () => {
    const settled = parseDocument(pass(serializeDocument(everyBar()))).doc
    let reads = 0
    expect(sankeyLaid({ nodes: countingItems(settled.nodes, () => reads++), edges: settled.edges, sankeys: settled.sankeys }, 'sk1')!.bars).toHaveLength(2001)
    expect(reads).toBeLessThan(40 * 2001)
    expect(BY_HAND.heldToRead).toBe(400_000)
  })
})
