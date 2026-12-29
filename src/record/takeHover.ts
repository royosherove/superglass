import type { ID } from '../model/types'
import type { Hover } from '../store/canvasToolsHidden'
import type { UIState } from '../store/uiStore'
import { countAt, TAKE_GAP_MS, TAKE_POINTER_MOST } from './take'
import type { At, Take } from './take'

/**
 * The hover of a take: which shape and which connector were under the pointer at each moment, and which loop
 * was picked (the track `hover` of ./take.ts, which the recorder notes). The picked loop rides in the same
 * entry: one track holds the three, since a film shows them on one tick. The loop that lit up where the pointer
 * rested on its line rides there too, as a fourth id that an entry bears only while one is lit, and so does the
 * connector of the band of a Sankey under the pointer, as a fifth. An entry is
 * these ids or none: no name, no text, no place and no key. Pure.
 */

/** At the most this many entries of the hover are in one take: as many as the track of the pointer may hold. */
export const TAKE_HOVER_MOST = TAKE_POINTER_MOST

/** An entry of the hover: what the stage holds of it, and the connector of the band of a Sankey under the pointer, with no key where there is none. */
export interface TakeHover extends Hover {
  readonly bandId?: ID
}

/** Nothing is under the pointer and no loop is picked: what stood before the first entry, and the entry that ends a track that met its bound. */
export const NOTHING_HOVERED: Hover = { nodeId: null, edgeId: null, loopId: null }

/** The hover that the store holds now. */
export function hoverOf(ui: Pick<UIState, 'hoveredNodeId' | 'hoveredEdgeId' | 'pickedHomeLoopId'>): Hover {
  return { nodeId: ui.hoveredNodeId, edgeId: ui.hoveredEdgeId, loopId: ui.pickedHomeLoopId }
}

/** That hover with the loop that the pointer lights: the very object where none is lit, so an entry bears no key of it. */
export function withLitLoop(hover: Hover, lit: ID | null): Hover {
  return lit === null ? hover : { ...hover, litLoopId: lit }
}

/** That hover with the band under the pointer: the very object where there is none. */
export function withBand(hover: Hover, band: ID | null): TakeHover {
  return band === null ? hover : { ...hover, bandId: band }
}

/** Whether an entry names a shape, a connector, a picked loop or a lit one: what a film draws. */
function isDrawn(hover: Hover): boolean {
  return hover.nodeId !== null || hover.edgeId !== null || hover.loopId !== null || hover.litLoopId !== undefined
}

/** Whether an entry names anything. */
export function holdsHover(hover: TakeHover): boolean {
  return isDrawn(hover) || hover.bandId !== undefined
}

/** Whether two entries say the same: by the object first, then by their ids. */
export function sameHover(a: TakeHover, b: TakeHover): boolean {
  return a === b || (a.nodeId === b.nodeId && a.edgeId === b.edgeId && a.loopId === b.loopId && a.litLoopId === b.litLoopId && a.bandId === b.bandId)
}

/**
 * What was under the pointer and which loop was picked `ms` after the press: before the first entry nothing,
 * between two entries the earlier one, after the last one the last. The object is the one that the take holds:
 * the same answer is the same object. `looked` is told of every entry that is read.
 */
export function hoverAt(take: Take, ms: number, looked?: () => void): TakeHover {
  const track = take.hover
  if (!track) return NOTHING_HOVERED
  const count = countAt(track, ms, looked)
  return count === 0 ? NOTHING_HOVERED : track[count - 1].is
}

/** What was found of a take: a window asks at each of its drawings, and a track holds thousands of entries. */
const found = new WeakMap<Take, boolean>()

/**
 * True where a film of this take can show something of its hover: some entry names a shape, a connector, a
 * picked loop or a lit one. Of a band a film draws nothing. Read from the take once; asked again, the answer is the one that was found.
 */
export function takeShowsHover(take: Take): boolean {
  let shows = found.get(take)
  if (shows === undefined) {
    shows = take.hover?.some((entry) => isDrawn(entry.is)) ?? false
    found.set(take, shows)
  }
  return shows
}

/** The track of one take while it is made. */
export interface HoverNoted {
  /** In the order of their time, in whole milliseconds. */
  readonly track: ReadonlyArray<At<TakeHover>>
  /**
   * The recorder looked `ms` after the press and the store held `hover`. It is noted where it differs from the
   * last that was noted and a whole gap of the pace of a take has passed; `last`, the look at Stop, is noted
   * however short the gap. At the bound the track ends with an entry of nothing and takes no more.
   */
  looked: (ms: number, hover: TakeHover, last: boolean) => void
}

/** Begins the track: what stands at the press is its first entry, at nought. */
export function noteHover(atPress: TakeHover): HoverNoted {
  const track: Array<At<TakeHover>> = []
  let noted: TakeHover = NOTHING_HOVERED
  let notedAt = -TAKE_GAP_MS
  let closed = false
  const note = (ms: number, hover: TakeHover): void => {
    const fits = track.length < TAKE_HOVER_MOST - 1
    track.push({ ms: Math.floor(ms), is: fits ? hover : NOTHING_HOVERED })
    closed = !fits
    noted = hover
    notedAt = ms
  }
  if (holdsHover(atPress)) note(0, atPress)
  return {
    track,
    looked(ms, hover, last) {
      if (!closed && !sameHover(hover, noted) && (last || ms - notedAt >= TAKE_GAP_MS)) note(ms, hover)
    },
  }
}
