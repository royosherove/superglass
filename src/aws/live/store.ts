import { create } from 'zustand'
import type { ID } from '../../model/types'
import type { SourceFrame } from './said'

/**
 * What this tab knows of live events from AWS (docs/live-aws.md, "Routing"). THE TAB'S MEMORY AND NOTHING ELSE:
 * nothing is saved, nothing is in the document, nothing goes back to the server; a reload starts empty.
 */

/** For how long a plate, a red ring and an undrawn hop stay on the stage. */
export const STAY_MS = 6_000

/** The plate at the middle of a connector: how long the hop took, and that it failed. */
export interface LivePlate {
  connector: ID
  words: string
  failed: boolean
  /** The stream's own words of the failure: '' where the hop went well or the stream gave none. */
  why: string
  until: number
}

/** The red ring of a shape at which something failed. */
export interface LiveRing {
  shape: ID
  until: number
}

/** A hop between two shapes that no connector carries: a dashed lit line, never written to the drawing. */
export interface LiveUndrawn {
  from: ID
  target: ID
  failed: boolean
  until: number
}

/** What became of an event that was played: lit on a connector, a hop with no connector, at a shape alone, on no shape, on a shape this tab does not show, or passed over. */
export type Counted = 'hops' | 'undrawn' | 'shapes' | 'off' | 'unseen' | 'passedOver'

export interface AwsLive {
  /** The latest frame of a connection, and when it came (milliseconds since 1970). */
  source: { frame: SourceFrame; at: number } | null
  /** For how many seconds the request that was played last had been held. */
  held: number
  plates: readonly LivePlate[]
  rings: readonly LiveRing[]
  undrawn: readonly LiveUndrawn[]
  counts: Readonly<Record<Counted, number>>
  /** The latest failure, in the stream's own words. */
  failure: string | null
  /** The hops whose thing no shape of the drawing stands for, each by its thing's name as the stream says it. */
  noShape: readonly string[]
  /** A plate stands on the stage smaller than a room reads (the scene says so, frame by frame). */
  small: boolean
}

const EMPTY: AwsLive = { source: null, held: 0, plates: [], rings: [], undrawn: [], counts: { hops: 0, undrawn: 0, shapes: 0, off: 0, unseen: 0, passedOver: 0 }, failure: null, noShape: [], small: false }

export const useAwsLive = create<AwsLive>()(() => EMPTY)

/** As if the page had just been loaded. */
export function emptyAwsLive(): void {
  useAwsLive.setState(EMPTY, true)
}

export function countOne(what: Counted): void {
  useAwsLive.setState(({ counts }) => ({ counts: { ...counts, [what]: counts[what] + 1 } }))
}

/** A play begins: what the bar counts and says from here on is of this play alone. */
export function beginPlay(): void {
  useAwsLive.setState({ counts: EMPTY.counts, failure: null, noShape: [] })
}

/** No more hops with no shape are kept than this: the sentence names the first things and counts the rest. */
const NO_SHAPE_MOST = 50

export function noteNoShape(thing: string): void {
  useAwsLive.setState(({ noShape }) => (noShape.length < NO_SHAPE_MOST ? { noShape: [...noShape, thing] } : {}))
}

export function saySmall(small: boolean): void {
  if (useAwsLive.getState().small !== small) useAwsLive.setState({ small })
}

/** A play was stopped: its marks leave the stage at once. */
export function clearMarks(): void {
  useAwsLive.setState({ plates: [], rings: [], undrawn: [], small: false })
}

/** Takes off the stage what has stayed its time, and comes back when the next mark has. */
function clearEnded(): void {
  const now = Date.now()
  useAwsLive.setState(({ plates, rings, undrawn }) => ({
    plates: plates.filter((plate) => plate.until > now),
    rings: rings.filter((ring) => ring.until > now),
    undrawn: undrawn.filter((hop) => hop.until > now),
  }))
}

/** When a mark that is laid now leaves the stage. One timer a mark: it clears what has ended by then. */
function stays(): number {
  setTimeout(clearEnded, STAY_MS)
  return Date.now() + STAY_MS
}

/** One plate a connector: a later hop on it takes the earlier one's place. */
export function showPlate(connector: ID, words: string, failed: boolean, why: string): void {
  const until = stays()
  useAwsLive.setState(({ plates }) => ({ plates: [...plates.filter((plate) => plate.connector !== connector), { connector, words, failed, why, until }] }))
}

export function showRing(shape: ID): void {
  const until = stays()
  useAwsLive.setState(({ rings }) => ({ rings: [...rings.filter((ring) => ring.shape !== shape), { shape, until }] }))
}

export function showUndrawn(from: ID, target: ID, failed: boolean): void {
  const until = stays()
  useAwsLive.setState(({ undrawn }) => ({ undrawn: [...undrawn.filter((hop) => hop.from !== from || hop.target !== target), { from, target, failed, until }] }))
}
