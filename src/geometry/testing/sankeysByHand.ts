import { createDocument } from '../../model/defaults'
import { SANKEY_LIMITS } from '../../model/sankey'
import { withSankeyOf, type Link } from '../../model/testing/sankeys'
import type { ArchDocument, ID, SankeyHand } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { BY_HAND, hundredth, sankeyLaid } from '../sankeyLaid'
import { opened } from './sankeys'

/** The makers of Sankeys with bars by hand for the rows that hold what such a Sankey costs and that it is steady. */

type Hand = Record<ID, SankeyHand>

/** Numbers from 0 up to 1 that follow from a seed alone: the same rows on every machine. */
export function seeded(seed: number): () => number {
  let state = (seed * 2654435761) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = state
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** A drawing through the text of a file: written and read, not settled. */
export const throughFile = (doc: ArchDocument): ArchDocument => parseDocument(serializeDocument(doc)).doc

/** The drawing with these bars of `sk1` by hand. Each bar of `standing` stands where its entry says, as a drag leaves it: every one where none is named. */
export function saidByHand(doc: ArchDocument, hand: Hand, standing: readonly ID[] = Object.keys(hand)): ArchDocument {
  const nodes = { ...doc.nodes }
  for (const bar of standing) {
    const { x = 0, z = 0 } = hand[bar]
    nodes[bar] = { ...nodes[bar], position: { x: hundredth(nodes[bar].position.x + x), z: hundredth(nodes[bar].position.z + z) } }
  }
  return { ...doc, nodes, sankeys: { ...doc.sankeys, sk1: { ...doc.sankeys!.sk1, hand } } }
}

/** One bar that feeds so many others, opened: the first band carries `first` and every other 1, in a frame this far across. */
export function fanOf(count: number, first = 1, across = 40_000): ArchDocument {
  const doc = withSankeyOf(createDocument('Fan'), Array.from({ length: count }, (_, nth): Link => ['hub', `t${nth}`, nth === 0 ? first : 1]))
  doc.sankeys = { sk1: { ...doc.sankeys!.sk1, across } }
  return opened(doc)
}

/** One bar that feeds a column of so many bars, opened and read from its file, in a frame this far across. */
export function columnOf(count: number, across: number, amountOf: (nth: number) => number = () => 1): ArchDocument {
  const doc = withSankeyOf(createDocument('Column'), Array.from({ length: count }, (_, nth): Link => ['hub', `t${nth}`, amountOf(nth)]))
  doc.sankeys = { sk1: { ...doc.sankeys!.sk1, across } }
  return throughFile(opened(doc))
}

/** The fed bars of a fan or a column from the top, each with the middle at which it is laid across the flow and its length. */
export function fedOf(doc: ArchDocument): { id: ID; z: number; length: number }[] {
  return [...sankeyLaid(doc, 'sk1')!.layout.bars].flatMap(([id, { z, length }]) => (id === 'hub' ? [] : [{ id, z, length }])).sort((one, other) => one.z - other.z)
}

/** One pass of the opening: the text of a file read, settled and written. */
export const pass = (text: string): string => serializeDocument(opened(parseDocument(text).doc))

/** What somebody set by hand in the record of `sk1`, as one line: how far each bar stands from its place and how high it is. */
export function recordOf(doc: ArchDocument): string {
  const hand = doc.sankeys?.sk1?.hand
  return JSON.stringify(hand ? Object.fromEntries(Object.entries(hand).map(([bar, { x, z, height }]) => [bar, { x, z, height }])) : null)
}

/** Whether the record of a file stands in the text of every pass. A text that is byte for byte the text before it holds the record of that text and is not read again. */
export function recordKept(file: string, texts: readonly string[]): boolean {
  const record = recordOf(parseDocument(file).doc)
  return texts.every((text, nth) => (nth > 0 && text === texts[nth - 1]) || recordOf(parseDocument(text).doc) === record)
}

/**
 * A fan in which every fed bar but the first says by hand the laid place of the bar before it. A bar lies over
 * the one before it only once that one gave way: held against each other round by round, one bar gives way a round.
 */
export function cascadeOf(fan: ArchDocument): ArchDocument {
  const fed = fedOf(fan)
  return saidByHand(fan, Object.fromEntries(fed.slice(1).map(({ id, z }, nth) => [id, { z: hundredth(fed[nth].z - z) }])))
}

/**
 * A fan whose fed bars all stand by hand in two lanes east of their column: the upper half stand still there,
 * the lower half a step and a half further down. Laid again in the order where a bar was put, each bar that
 * lost its place would send the next one onto a bar that stands still: one bar a layout.
 */
export function lanesOf(fan: ArchDocument): ArchDocument {
  const fed = fedOf(fan)
  const { thickness } = sankeyLaid(fan, 'sk1')!
  const step = fed[1].z - fed[0].z
  const half = fed.length >> 1
  const lane = (nth: number): number => 100 + (nth % 2) * (2 * thickness + 4)
  const hand: Hand = {}
  for (let nth = 0; nth < half; nth++) hand[fed[nth].id] = { x: lane(half + nth), z: hundredth(fed[Math.max(half, half + nth - 1)].z + 1.5 * step - fed[nth].z) }
  for (let nth = half; nth < fed.length; nth++) hand[fed[nth].id] = { x: lane(nth), z: hundredth(1.5 * step) }
  return saidByHand(fan, hand)
}

/** Names that every object answers to, among the ids of the bars of every tenth seeded Sankey. */
const OF_EVERY_OBJECT = ['constructor', 'toString', 'valueOf', 'hasOwnProperty']

/**
 * The text of a drawing file that follows from a seed: a Sankey of 3 to `mostBars` bars in up to four columns,
 * with rings and returns among its bands, in a frame that is narrow, usual or very wide, settled once; then 1
 * to 6 of its bars by hand: a small step, a middling one, one to the bound, one across the flow alone, one
 * along it alone, or onto another bar. A bar stands where its entry says, as a drag leaves it, in every second
 * file; in the others each does with one chance in two, as a file written by hand says it.
 */
export function seededByHand(seed: number, mostBars: number): string {
  const next = seeded(seed)
  const whole = (least: number, most: number): number => least + Math.floor(next() * (most - least + 1))
  const count = whole(3, mostBars)
  const ids = Array.from({ length: count }, (_, nth) => (seed % 10 === 0 && nth < OF_EVERY_OBJECT.length ? OF_EVERY_OBJECT[nth] : `b${nth}`))
  const column = ids.map(() => whole(0, 3))
  const links = new Map<string, Link>()
  const link = (from: number, to: number): void => {
    if (from !== to && !links.has(`${from}>${to}`)) links.set(`${from}>${to}`, [ids[from], ids[to], next() < 0.2 ? whole(1, 3) : whole(1, 100)])
  }
  for (let bar = 0; bar < count; bar++) {
    const other = whole(0, count - 1)
    if (column[bar] <= column[other]) link(bar, other)
    else link(other, bar)
  }
  for (let more = whole(0, count); more > 0; more--) link(whole(0, count - 1), whole(0, count - 1))
  if (links.size === 0) link(0, 1)
  const made = withSankeyOf(createDocument('Seeded'), [...links.values()])
  const frame = next()
  made.sankeys = { sk1: { ...made.sankeys!.sk1, across: frame < 0.2 ? 80 : frame < 0.3 ? 40_000 : 400, along: frame > 0.9 ? 80 : 600 } }
  const doc = throughFile(opened(made))
  const laid = sankeyLaid(doc, 'sk1')
  if (!laid) return serializeDocument(doc)

  const places = [...laid.layout.bars]
  const step = (most: number): number => hundredth((next() * 2 - 1) * most)
  const hand: Hand = {}
  for (let entries = whole(1, Math.min(places.length, 6)); entries > 0; entries--) {
    const [bar, place] = places[whole(0, places.length - 1)]
    const [, other] = places[whole(0, places.length - 1)]
    const kind = next()
    const { x, z } =
      kind < 0.25
        ? { x: step(30), z: step(30) }
        : kind < 0.45
          ? { x: step(300), z: step(300) }
          : kind < 0.55
            ? { x: step(SANKEY_LIMITS.hand), z: step(SANKEY_LIMITS.hand) }
            : kind < 0.7
              ? { x: 0, z: kind < 0.6 ? (next() < 0.5 ? 1 : -1) * SANKEY_LIMITS.hand : step(120) }
              : kind < 0.8
                ? { x: step(120), z: 0 }
                : { x: hundredth(other.x - place.x + (next() < 0.5 ? 0 : step(20))), z: hundredth(other.z - place.z + (next() < 0.5 ? 0 : step(20))) }
    if (x === 0 && z === 0) continue
    hand[bar] = { ...(x !== 0 && { x }), ...(z !== 0 && { z }) }
  }
  const standing = Object.keys(hand).filter(() => seed % 2 === 0 || next() < 0.5)
  return serializeDocument(saidByHand(doc, hand, standing))
}

/** The entries with which bars of a column say the slot so many places further down, or further up where the number is under nought: the bars by their number from the top. */
export function sayingSlots(column: ArchDocument, slots: Readonly<Record<number, number>>): Hand {
  const fed = fedOf(column)
  return Object.fromEntries(Object.entries(slots).map(([nth, by]) => [fed[Number(nth)].id, { z: hundredth(fed[Number(nth) + by].z - fed[Number(nth)].z) }]))
}

/** The two files of a column with entries: every bar by hand where its entry says, and every bar where it is laid. */
export const bothWays = (column: ArchDocument, hand: Hand): string[] => [serializeDocument(saidByHand(column, hand)), serializeDocument(saidByHand(column, hand, []))]

/** The two files of 22 bars of one length in a frame 400 across, seventeen of which say a slot up to three places away: with the bars where the entries say, and where they are laid. */
export function the22Bars(): string[] {
  const column = columnOf(22, 400)
  return bothWays(column, sayingSlots(column, { 2: 3, 4: -2, 5: 2, 6: -2, 8: -3, 9: 3, 10: -3, 11: -1, 12: -2, 13: -3, 14: 1, 15: 1, 16: 2, 18: -3, 19: 2, 20: -2, 21: -2 }))
}

/** The text of a file with this said of following its place in the entry by hand of each of these bars of `sk1`. */
export function followedIn(text: string, said: Record<string, boolean>): string {
  const file = JSON.parse(text) as { sankeys: { sk1: { hand: Record<string, object> } } }
  for (const [bar, followed] of Object.entries(said)) file.sankeys.sk1.hand[bar] = { ...file.sankeys.sk1.hand[bar], followed }
  return JSON.stringify(file)
}

/** The rules of a bar by hand, as a row turns them for a while. */
const bound: { heldToRead: number } = BY_HAND

/** What `made` gives while a Sankey is read with so many looks: the looks are put back after. */
export function withLooks<T>(looks: number, made: () => T): T {
  const { heldToRead } = bound
  try {
    bound.heldToRead = looks
    return made()
  } finally {
    bound.heldToRead = heldToRead
  }
}
