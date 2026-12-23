import { beforeAll, describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { isSankey, SANKEY_LIMITS } from '../model/sankey'
import { withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, ID, Sankey, SankeyHand, Vec2 } from '../model/types'
import { withBarsInHand, withSankeysSettled } from './sankeySettle'
import { seeded, throughFile } from './testing/sankeysByHand'

/**
 * The records that the settle step writes, at the bounds of a record. Seeded drawings of one Sankey whose record
 * says bars by hand at their bounds are opened, held and let go by hands that put a bar, its height and the
 * whole Sankey at a bound and past it, lose a bar whose entry stands, and are opened again from their file.
 * After each of these every record in memory is a Sankey, and the file of the drawing says every entry by hand
 * that memory holds: a record that is no Sankey would be left out of the file whole.
 */

const { at: CORNER, hand: STEP, handHeightLeast: LOW, handHeightMost: TALL, frameLeast: SHORT, frameMost: LONG } = SANKEY_LIMITS

/** One of a list, by the next number of a seed. */
type OneOf = <T>(list: readonly T[]) => T
const oneOfBy =
  (next: () => number): OneOf =>
  (list) =>
    list[Math.floor(next() * list.length)]

/** What a file says of a bar by hand: a step at its bound each way, a height at each end of its bound, alone and beside a place. */
const ENTRIES: readonly SankeyHand[] = [{ x: STEP }, { x: -STEP }, { z: STEP }, { z: -STEP }, { x: 35, z: -120 }, { z: 64.5 }, { height: LOW }, { height: TALL }, { x: -STEP, z: STEP, height: TALL }, { z: 18, height: LOW }]
/** The entries that say a height alone: a Sankey whose record says no place can be carried whole. */
const HEIGHTS_ALONE = ENTRIES.filter((entry) => entry.x === undefined && entry.z === undefined)
const CORNERS = [0, -310, CORNER - 25, -CORNER, CORNER]
const FRAMES = [SHORT, 640, LONG]

/** How far a hand moves a bar along or across the flow: a little, far, to the bound and past it. */
const STEPS = [0, 0.003, 7, -55, STEP - 0.01, STEP, -STEP, STEP + 0.01, -STEP - 25, 2 * STEP + 5]
/** How tall a hand makes a bar: each end of the bound, past each, and between them. */
const HEIGHTS = [LOW, TALL, LOW - 0.01, TALL + 0.01, 1, 2.5 * TALL, 37.5]

const placed = ({ x, z }: SankeyHand): boolean => x !== undefined || z !== undefined
const recordOf = (doc: ArchDocument): Sankey | undefined => doc.sankeys?.sk1
const entriesOf = (doc: ArchDocument): number => Object.values(doc.sankeys ?? {}).reduce((sum, record) => sum + Object.keys(record?.hand ?? {}).length, 0)

/**
 * A drawing of one Sankey as a file says it, not opened: so many bars in up to three columns, a frame and a
 * corner at or near their bounds, an entry by hand for this share of the bars (in every fourth drawing a height
 * alone), and in two drawings of three that say a place a word in one entry on whether its place is followed.
 */
function typed(seed: number, count: number, share: number): ArchDocument {
  const next = seeded(seed)
  const oneOf = oneOfBy(next)
  const firsts = Math.max(1, Math.round(count / 9))
  const seconds = Math.max(1, Math.round(count / 3))
  const links = Array.from({ length: count - firsts }, (_, nth): Link => {
    const amount = 1 + Math.floor(next() * 9)
    return nth < seconds ? [`p${nth % firsts}`, `q${nth}`, amount] : [`q${nth % seconds}`, `r${nth}`, amount]
  })
  const doc = withSankeyOf(createDocument(`Seed ${seed}`), links)
  const hand: Record<ID, SankeyHand> = {}
  const entries = seed % 4 === 0 ? HEIGHTS_ALONE : ENTRIES
  for (const bar of Object.keys(doc.nodes)) if (next() < share) hand[bar] = oneOf(entries)
  const followed = oneOf([undefined, true, false])
  const first = Object.keys(hand).find((bar) => placed(hand[bar]))
  if (first && followed !== undefined) hand[first] = { ...hand[first], followed }
  const record: Sankey = { ...recordOf(doc)!, at: { x: oneOf(CORNERS), z: oneOf(CORNERS) }, along: oneOf(FRAMES), across: oneOf(FRAMES), ...(Object.keys(hand).length > 0 && { hand }) }
  if (!isSankey(record)) throw new Error(`Seed ${seed} typed a record that is no Sankey.`)
  return { ...doc, sankeys: { sk1: record } }
}

/** What a hand does to bars of a drawing before it lets go. */
interface Hand {
  bars: readonly ID[]
  step: Vec2
  height?: number
  /** Whether the bars cannot stay: a step, a height or the corner of a carried Sankey would stand past its bound. */
  past: boolean
}

/** One hand on a drawing, by a seed: one bar moved, made tall or both, a few bars moved by one step, or every bar carried to the bound of the corner and past it. */
function handOn(doc: ArchDocument, bars: readonly ID[], next: () => number): Hand {
  const oneOf = oneOfBy(next)
  const { at } = recordOf(doc)!
  const kind = oneOf(['move', 'tall', 'both', 'few', 'carry'] as const)
  if (kind === 'carry') {
    const toBound = oneOf([CORNER, -CORNER]) - at.x
    const over = oneOf([0, 0, Math.sign(toBound) * 0.01, Math.sign(toBound) * 5])
    const z = oneOf([0, 12])
    return { bars, step: { x: toBound + over, z }, past: over !== 0 || Math.abs(at.z + z) > CORNER }
  }
  const step = kind === 'tall' ? { x: 0, z: 0 } : { x: oneOf(STEPS), z: oneOf(STEPS) }
  const height = kind === 'tall' || kind === 'both' ? oneOf(HEIGHTS) : undefined
  const first = Math.floor(next() * bars.length)
  const pastStep = Math.abs(step.x) > STEP || Math.abs(step.z) > STEP
  return { bars: bars.slice(first, first + (kind === 'few' ? 3 : 1)), step, ...(height !== undefined && { height }), past: pastStep || (height !== undefined && (height < LOW || height > TALL)) }
}

/** The drawing with the bars of a hand where it has them, in a table of its own. */
function under(doc: ArchDocument, { bars, step, height }: Hand): ArchDocument {
  const nodes = { ...doc.nodes }
  for (const id of bars) {
    const { position, size } = nodes[id]
    nodes[id] = { ...nodes[id], position: { x: position.x + step.x, z: position.z + step.z }, size: height === undefined ? size : { ...size, height } }
  }
  return { ...doc, nodes }
}

/** The drawing without the connectors of a shape, and without the shape too where that is asked. */
function without(doc: ArchDocument, shape: ID, shapeToo: boolean): ArchDocument {
  const edges = Object.fromEntries(Object.entries(doc.edges).filter(([, { source, target }]) => source.nodeId !== shape && target.nodeId !== shape))
  const { [shape]: _gone, ...nodes } = doc.nodes
  return { ...doc, edges, ...(shapeToo && { nodes }) }
}

/** What the walk counted. */
interface Walked {
  drawings: number
  /** Records in memory that are no Sankey, after a door has ended. */
  noSankey: number
  /** Drawings whose file, written and read again, holds fewer entries by hand than memory held. */
  fewerInFile: number
  thrown: number
  /** How often the walk stood at a bound: what makes its three counts say something. */
  met: { doors: number; refused: number; cornerAtBound: number; stepAtBound: number; heightAtBound: number; wordBesideHeightAlone: number; entryGoneWithBar: number }
}

/** The seeds and sizes of the drawings: many small ones, a few of some hundred bars, and one of as many bars as a Sankey has bands at the most, which all have an entry. */
const LARGEST = SANKEY_LIMITS.bands
const DRAWINGS: ReadonlyArray<[seed: number, bars: number, share: number]> = [
  ...Array.from({ length: 48 }, (_, nth): [number, number, number] => [nth + 1, 4 + ((nth * 7) % 37), 0.6]),
  [49, 150, 0.5],
  [50, 230, 0.5],
  [51, 400, 0.5],
  [52, LARGEST, 1],
]

function walk(): Walked {
  const walked: Walked = { drawings: 0, noSankey: 0, fewerInFile: 0, thrown: 0, met: { doors: 0, refused: 0, cornerAtBound: 0, stepAtBound: 0, heightAtBound: 0, wordBesideHeightAlone: 0, entryGoneWithBar: 0 } }
  const { met } = walked
  /** A door has ended: its drawing is counted and handed on. */
  const ended = (doc: ArchDocument): ArchDocument => {
    met.doors++
    for (const [id, record] of Object.entries(doc.sankeys ?? {})) if (!isSankey(record) || record.id !== id) walked.noSankey++
    if (entriesOf(throughFile(doc)) < entriesOf(doc)) walked.fewerInFile++
    return doc
  }
  for (const [seed, count, share] of DRAWINGS) {
    walked.drawings++
    try {
      const next = seeded(seed + 1_000)
      let doc = ended(withSankeysSettled(undefined, typed(seed, count, share)))
      const said = Object.values(recordOf(doc)?.hand ?? {})
      if (said.some((entry) => entry.followed !== undefined) && said.some((entry) => !placed(entry))) met.wordBesideHeightAlone++
      // The largest drawing is held twice and every other five times: the row stays one of seconds.
      const hands = count === LARGEST ? 2 : 5
      for (let nth = 0; nth < hands && recordOf(doc); nth++) {
        const start = doc
        const hand = handOn(start, Object.keys(start.nodes), next)
        const named = next() < 0.5 ? new Set(hand.bars) : undefined
        const held = ended(withBarsInHand(start, under(start, hand), named))
        doc = ended(withSankeysSettled(start, held, named ?? true))
        const [was, now] = [recordOf(start)!, recordOf(doc)]
        if (hand.past && JSON.stringify(now) === JSON.stringify(was)) met.refused++
        if (now && now.at.x !== was.at.x && Math.abs(now.at.x) === CORNER) met.cornerAtBound++
        const entry = now?.hand?.[hand.bars[0]]
        if (entry && !hand.past && (Math.abs(entry.x ?? 0) === STEP || Math.abs(entry.z ?? 0) === STEP)) met.stepAtBound++
        if (entry && (hand.height === LOW || hand.height === TALL) && entry.height === hand.height) met.heightAtBound++
      }
      const lost = Object.keys(recordOf(doc)?.hand ?? {})[0]
      if (lost) {
        doc = ended(withSankeysSettled(doc, without(doc, lost, next() < 0.5)))
        if (recordOf(doc) && !Object.hasOwn(recordOf(doc)!.hand ?? {}, lost)) met.entryGoneWithBar++
      }
      ended(withSankeysSettled(undefined, throughFile(doc)))
    } catch {
      walked.thrown++
    }
  }
  return walked
}

describe('the records of the settle step at the bounds', () => {
  let walked: Walked
  beforeAll(() => {
    walked = walk()
  })

  it('are Sankeys after every opening, hold, release and edit, and their files say every entry by hand that memory holds', () => {
    const { drawings, noSankey, fewerInFile, thrown } = walked
    expect({ drawings, noSankey, fewerInFile, thrown }).toEqual({ drawings: DRAWINGS.length, noSankey: 0, fewerInFile: 0, thrown: 0 })
  })

  it('were walked to every bound: a hand refused, a corner, a step and a height at the bound, a word beside a height alone, an entry gone with its bar', () => {
    for (const [what, times] of Object.entries(walked.met)) expect(times, what).toBeGreaterThan(0)
  })
})
