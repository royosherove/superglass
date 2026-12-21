import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, ID, SankeyHand } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { countingItems } from '../testing/countingItems'
import { BY_HAND, hundredth, sankeyLaid } from './sankeyLaid'
import { withSankeysSettled } from './sankeySettle'
import { moved, opened } from './testing/sankeys'
import { bothWays, columnOf, fedOf, pass, saidByHand, sayingSlots, seeded, seededByHand } from './testing/sankeysByHand'

/**
 * How the laying of a Sankey with bars by hand ends, and that asking it changes no drawing.
 */

type Hand = Record<ID, SankeyHand>

/** How far across the frame of a seeded column is: narrow, usual, wide and very wide. */
const FRAMES = [80, 400, 2000, 40_000]

/** The amounts of the bars of a seeded column by their number: bars of one length, of two, of three and of four. */
const AMOUNTS: ((nth: number) => number)[] = [() => 1, (nth) => [2, 5][nth % 2], (nth) => [1, 4, 2][nth % 3], (nth) => 1 + ((nth * 3) % 4)]

/**
 * The text of a file of one column that follows from a seed: 5 to `mostBars` bars fed by one bar, of which a
 * third to all say by hand the slot of a bar up to three places away. The bars by hand stand where their entries
 * say, where they are laid, or each with one chance in two.
 */
function slotsSaid(seed: number, mostBars = 36): string {
  const next = seeded(seed)
  const whole = (least: number, most: number): number => least + Math.floor(next() * (most - least + 1))
  const count = whole(5, mostBars)
  const column = columnOf(count, FRAMES[seed % FRAMES.length], AMOUNTS[whole(0, AMOUNTS.length - 1)])
  const fed = fedOf(column)
  const share = 0.34 + next() * 0.66
  const hand: Hand = {}
  for (let nth = 0; nth < count; nth++) {
    if (next() > share) continue
    const onto = Math.min(count - 1, Math.max(0, nth + whole(-3, 3)))
    if (onto !== nth) hand[fed[nth].id] = { z: hundredth(fed[onto].z - fed[nth].z) }
  }
  const standing = Object.keys(hand).filter(() => seed % 3 === 0 || (seed % 3 === 2 && next() < 0.5))
  return serializeDocument(saidByHand(column, hand, standing))
}

/**
 * A drawing that follows from a seed, in which a hand dragged bars: a Sankey of 4 to 14 bars in up to four
 * columns, opened; then one to four drags, each let go through the settle step: of one bar or of two together,
 * by a small step, across the flow alone, by a wide step, or onto the place of another bar.
 */
function dragged(seed: number): ArchDocument {
  const next = seeded(seed)
  const whole = (least: number, most: number): number => least + Math.floor(next() * (most - least + 1))
  const step = (most: number): number => hundredth((next() * 2 - 1) * most)
  const ids = Array.from({ length: whole(4, 14) }, (_, nth) => `d${nth}`)
  const column = ids.map(() => whole(0, 3))
  const links = new Map<string, Link>()
  const link = (one: number, other: number): void => {
    const [from, to] = column[one] <= column[other] ? [one, other] : [other, one]
    if (from !== to && !links.has(`${from}>${to}`)) links.set(`${from}>${to}`, [ids[from], ids[to], whole(1, 60)])
  }
  ids.forEach((_, bar) => link(bar, (bar + whole(1, ids.length - 1)) % ids.length))
  for (let more = whole(0, ids.length >> 1); more > 0; more--) link(whole(0, ids.length - 1), whole(0, ids.length - 1))
  let doc = opened(withSankeyOf(createDocument('Dragged'), [...links.values()]))
  for (let drags = whole(1, 4); drags > 0; drags--) {
    const bar = ids[whole(0, ids.length - 1)]
    const other = ids[whole(0, ids.length - 1)]
    const kind = next()
    const by =
      kind < 0.35
        ? { x: step(30), z: step(30) }
        : kind < 0.55
          ? { x: 0, z: step(200) }
          : kind < 0.75
            ? { x: step(300), z: step(300) }
            : { x: hundredth(doc.nodes[other].position.x - doc.nodes[bar].position.x), z: hundredth(doc.nodes[other].position.z - doc.nodes[bar].position.z + step(12)) }
    doc = withSankeysSettled(doc, moved(doc, next() < 0.2 && other !== bar ? [bar, other] : [bar], by), true)
  }
  return doc
}

/** Whether the laying of the Sankey of a file says that it ended read as laid. */
const endsReadAsLaid = (file: string): boolean | undefined => sankeyLaid(parseDocument(file).doc, 'sk1')?.readsAsLaid

/** What the laying says at so many askings one after the other: of the file, of the file as its opening writes it, and so on. */
function askings(file: string, count: number): (boolean | undefined)[] {
  const says: (boolean | undefined)[] = []
  for (let text = file; says.length < count; text = pass(text)) says.push(endsReadAsLaid(text))
  return says
}

/** The two files of 22 bars of one length in a frame 400 across, seventeen of which say a slot up to three places away: with the bars where the entries say, and where they are laid. */
function the22Bars(): string[] {
  const column = columnOf(22, 400)
  return bothWays(column, sayingSlots(column, { 2: 3, 4: -2, 5: 2, 6: -2, 8: -3, 9: 3, 10: -3, 11: -1, 12: -2, 13: -3, 14: 1, 15: 1, 16: 2, 18: -3, 19: 2, 20: -2, 21: -2 }))
}

/** A mark of texts in their order: another mark where one letter of one text is another. */
function marker(): { take: (text: string) => void; mark: () => string } {
  let one = 0x9e3779b9
  let other = 0x51ed270b
  const mix = (code: number): void => {
    one = Math.imul(one ^ code, 2654435761)
    other = Math.imul(other ^ code, 1597334677)
  }
  return {
    take: (text) => {
      for (let at = 0; at < text.length; at++) mix(text.charCodeAt(at))
      mix(0x110000)
    },
    mark: () => [one, other].map((half) => (half >>> 0).toString(16).padStart(8, '0')).join(''),
  }
}

/** A text of a drawing without the two names that the drawing of `file` made up, for itself and for its layer: the same text at every making. */
function withoutMadeNames(file: string, text: string): string {
  const { id, groundLayerId } = parseDocument(file).doc
  return text.replaceAll(id, 'drawing').replaceAll(groundLayerId, 'layer')
}

/** The rules of a bar by hand, as a row turns them for a while. */
const bound: { heldToRead: number } = BY_HAND

/** What `made` gives while a Sankey is read with so many looks: the looks are put back after. */
function withLooks<T>(looks: number, made: () => T): T {
  const { heldToRead } = bound
  try {
    bound.heldToRead = looks
    return made()
  } finally {
    bound.heldToRead = heldToRead
  }
}

/** The fewest looks with which the laying of a file says that it ended read as laid, found by halving: with one less it says no. */
function fewestLooksForYes(file: string): number {
  let no = 0
  let yes = bound.heldToRead
  while (yes - no > 1) {
    const half = (no + yes) >> 1
    if (withLooks(half, () => endsReadAsLaid(file))) yes = half
    else no = half
  }
  return yes
}

describe('the first and the second pass of the opening of seeded Sankeys with bars by hand', () => {
  it('write the same texts as ever: one mark over 2,200 files, of several columns and of one whose bars say slots, 300 of them with fewer looks', () => {
    const texts = marker()
    const twice = (file: string): void => {
      const first = pass(file)
      for (const text of [first, pass(first)]) texts.take(withoutMadeNames(file, text))
    }
    for (let seed = 1; seed <= 1200; seed++) twice(seededByHand(40_000 + seed, 16))
    for (let seed = 1; seed <= 700; seed++) twice(slotsSaid(seed))
    for (let seed = 1; seed <= 300; seed++) {
      const file = seed % 2 === 0 ? seededByHand(70_000 + seed, 16) : slotsSaid(9000 + seed)
      withLooks(1 + ((seed * 37) % 900), () => twice(file))
    }
    expect(texts.mark()).toBe('6a1a74901682f95e')
  }, 240_000)
})

describe('whether the laying of a Sankey ended read as laid', () => {
  it('yes, at the first asking and at the second, for every one of 300 seeded drawings in which a hand dragged bars', () => {
    let byHand = 0
    const no: number[] = []
    for (let seed = 1; seed <= 300; seed++) {
      const drawing = dragged(seed)
      if (Object.keys(drawing.sankeys?.sk1?.hand ?? {}).length > 0) byHand++
      if (!askings(serializeDocument(drawing), 2).every((yes) => yes === true)) no.push(seed)
    }
    expect({ byHand, no }).toEqual({ byHand: 234, no: [] })
  })

  it('yes for a Sankey that says no place by hand', () => {
    expect(askings(serializeDocument(columnOf(9, 400)), 2)).toEqual([true, true])
  })

  it('no at the first asking and yes from the second on for 22 bars in a frame 400 across of which seventeen say slots of each other: with the bars where the entries say and where they are laid', () => {
    const fromTheSecondOn = [false, true, true, true]
    expect(the22Bars().map((file) => askings(file, 4))).toEqual([fromTheSecondOn, fromTheSecondOn])
  })
})

describe('a Sankey at rest whose bars stand as they would be written', () => {
  /** A column of so many bars of which every fourth says a small step across the flow alone and two say the slot of each other, as its opening writes it. */
  function atRest(count: number): string {
    const column = columnOf(count, 2000)
    const steps: Hand = Object.fromEntries(fedOf(column).flatMap(({ id }, nth): [ID, SankeyHand][] => (nth % 4 === 1 ? [[id, { z: nth % 8 === 1 ? 2.5 : -1.75 }]] : [])))
    return pass(serializeDocument(saidByHand(column, { ...steps, ...sayingSlots(column, { 2: 1, 3: -1 }) })))
  }

  /** The file with one bar that says no place by hand a hundredth further across the flow: read as the file is, and not as it would be written. */
  function aHundredthOff(file: string): string {
    const doc = parseDocument(file).doc
    return serializeDocument(moved(doc, [fedOf(doc)[0].id], { x: 0, z: 0.01 }))
  }

  it('is read once: with looks for one reading and not for two it says yes and is written again byte for byte, where the same bars a hundredth off say no', () => {
    const rest = atRest(12)
    const off = aHundredthOff(rest)
    const says = (): unknown[] => [endsReadAsLaid(rest), endsReadAsLaid(off), pass(rest) === rest]
    expect(says()).toEqual([true, true, true])
    const looks = fewestLooksForYes(rest)
    expect(looks).toBeGreaterThan(1)
    expect(withLooks(looks, says)).toEqual([true, false, true])
  })

  it('is known to stand so by two reads of each of its shapes', () => {
    const rest = parseDocument(atRest(60)).doc
    let reads = 0
    const laid = sankeyLaid({ nodes: countingItems(rest.nodes, () => reads++), edges: rest.edges, sankeys: rest.sankeys }, 'sk1')!
    expect(laid.readsAsLaid).toBe(true)
    /** How often the shapes of this column were read at one laying before the laying knew whether they stand as written. */
    const before = 1080
    expect(reads - before).toBe(2 * laid.bars.length)
  })
})

describe('a file whose laying says that it ended read as laid', () => {
  it('is written by the next pass of its opening as this pass wrote it: after a yes none of 1,200 seeded columns whose bars say slots and of 500 Sankeys of several columns turns; the two files of the 22 bars say no and turn', () => {
    const turned: string[] = []
    const no: string[] = []
    let asked = 0
    const ask = (name: string, file: string): void => {
      const texts = [file]
      for (let nth = 0; nth < 3; nth++) texts.push(pass(texts[nth]))
      for (const asking of [0, 1]) {
        const yes = endsReadAsLaid(texts[asking])
        if (yes === undefined) continue
        asked++
        const turns = texts[asking + 2] !== texts[asking + 1]
        if (yes && turns) turned.push(`${name} at asking ${asking + 1}`)
        if (!yes) no.push(`${name} at asking ${asking + 1}${turns ? ', and it turns' : ''}`)
      }
    }
    for (let seed = 1; seed <= 1200; seed++) ask(`column ${seed}`, slotsSaid(30_000 + seed, 60))
    for (let seed = 1; seed <= 500; seed++) ask(`several columns ${seed}`, seededByHand(50_000 + seed, 16))
    the22Bars().forEach((file, nth) => ask(`the 22 bars, file ${nth + 1}`, file))
    expect({ turned, no, asked }).toEqual({ turned: [], no: ['the 22 bars, file 1 at asking 1, and it turns', 'the 22 bars, file 2 at asking 1, and it turns'], asked: 3382 })
  }, 240_000)
})
