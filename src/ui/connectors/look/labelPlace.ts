import { measurePath, nearestDistance } from '../../../geometry/path'
import type { RoutedEdge } from '../../../geometry/routeTypes'
import { getRoutes } from '../../../geometry/routing'
import type { ArchDocument, ID, Vec3 } from '../../../model/types'

/**
 * Where a connector's label stands when a person puts it somewhere along the line (`EdgeItem.labelAlong`): a
 * share of the line's length, from 0 at its start to 1 at its end. With no share the label stands where the
 * router puts it (the middle of the longest leg, else the middle of the line), as it always did.
 *
 * The share is of the line as it is routed, so the label keeps its place along the line when shapes move and the
 * line takes another way. The router reads it in one place (`toRoute`, geometry/routing.ts), and everything that
 * draws or asks for a label follows the route's `labelAt`. Pure: no store, nothing of the scene.
 */

/** A label a person puts along its line keeps clear of the line's two ends by this share of its length. */
export const LABEL_CLEAR = 0.08

/** Within this many pixels on the screen of the place the app would choose, a label is the app's to place again. */
export const LABEL_MAGNET_PX = 8

/** A share as it is stored: five decimals, a hundredth of a unit on a line a thousand units long. */
export function tidyShare(share: number): number {
  return Math.round(share * 1e5) / 1e5
}

/** How much of a line a label keeps clear of at each end, as shares of the line's length. */
export interface ClearShares {
  start: number
  end: number
}

const CLEAR_OF_ENDS: ClearShares = { start: LABEL_CLEAR, end: LABEL_CLEAR }

/** Half the size of a label's plate, in the drawing's units. */
export interface PlateSize {
  halfWidth: number
  halfHeight: number
}

/** How far a plate reaches along a line that runs in `direction`, either side of its middle: it lies wide along x. */
function reachAlong(direction: Vec3, plate: PlateSize): number {
  const across = Math.hypot(direction.y, direction.z)
  const alongX = Math.abs(direction.x) > 1e-6 ? plate.halfWidth / Math.abs(direction.x) : Infinity
  const alongOther = across > 1e-6 ? plate.halfHeight / across : Infinity
  return Math.min(alongX, alongOther)
}

/**
 * What a label with this plate keeps clear of at each end of a line: the first and the last 8% of its length,
 * and more where the plate itself reaches further along the line than that (a short line, a long text), so that
 * the plate does not come to lie on the shape the line ends on, nor on the arrowhead or the dot the line ends
 * with there (`heads`: how much of the line each end's head takes, in the drawing's units). The whole line at the
 * most, and each end is asked by itself: where the two ask for more than the line has, nothing is clear
 * (`nothingClear`).
 */
export function clearShares(
  route: Pick<RoutedEdge, 'length' | 'tangentAt'>,
  plate: PlateSize | null,
  heads: { start: number; end: number } = { start: 0, end: 0 },
): ClearShares {
  if (!plate || !(route.length > 0)) return CLEAR_OF_ENDS
  const at = (t: number, head: number): number =>
    Math.min(1, Math.max(LABEL_CLEAR, (reachAlong(route.tangentAt(t), plate) + Math.max(0, head)) / route.length))
  return { start: at(0, heads.start), end: at(1, heads.end) }
}

/** A place of the drawing as it is seen: where on the screen, in pixels, and how much of the drawing a pixel covers there. */
export interface SeenPlace {
  x: number
  y: number
  unitsPerPixel: number
}

/**
 * What a label with this plate keeps clear of at each end of a line so that the plate is SEEN at least `px`
 * pixels from that end, as shares of the line's length. `clearShares` keeps the plate off the line's end in the
 * drawing's units; what takes a press at an end is measured in pixels, whatever the zoom (the handle on the end
 * of a selected connector, the end of one that is not selected, the connection dot of the shape there), so a
 * plate let go nearer than their reach lay under them: a press on the text took the end, or drew a new
 * connector. The plate is upright on the screen in the flat view and in the 3D view alike, so the gap is the one
 * between the end as it is seen and that upright box. `see` says where a point of the line is seen (null where
 * it is not). Each end is asked by itself, along the whole line: the first place from that end where the plate is
 * clear of it, which on a short line of several legs may lie past the middle, and the whole line where there is
 * none. So where the two ends ask for more than the line has, nothing is clear (`nothingClear`): half the line
 * for each was the most once, and a text was then let go in the very middle with its plate on both ends. Nothing
 * is asked where the end itself is not seen.
 */
export function seenClearShares(
  route: Pick<RoutedEdge, 'pointAt'>,
  plate: PlateSize,
  px: number,
  see: (point: Vec3) => SeenPlace | null,
): ClearShares {
  const STEPS = 128
  const from = (end: 0 | 1): number => {
    const corner = see(route.pointAt(end))
    if (!corner || !(px > 0)) return 0
    /** How far from the line's end the plate is seen when the label stands this share of the line from it. */
    const gap = (share: number): number => {
      const at = see(route.pointAt(end === 0 ? share : 1 - share))
      if (!at || !(at.unitsPerPixel > 0)) return Infinity
      const across = Math.max(0, Math.abs(at.x - corner.x) - plate.halfWidth / at.unitsPerPixel)
      const up = Math.max(0, Math.abs(at.y - corner.y) - plate.halfHeight / at.unitsPerPixel)
      return Math.hypot(across, up)
    }
    for (let step = 0; step <= STEPS; step++) {
      const share = step / STEPS
      if (gap(share) < px) continue
      if (step === 0) return 0
      // The first place that is clear lies between the step before and this one: halved down to it.
      let near = (step - 1) / STEPS
      let far = share
      for (let halving = 0; halving < 14; halving++) {
        const middle = (near + far) / 2
        if (gap(middle) < px) near = middle
        else far = middle
      }
      return far
    }
    return 1
  }
  return { start: from(0), end: from(1) }
}

/** The larger of two clearances at each end: a label keeps clear of both. */
export function widerClear(a: ClearShares, b: ClearShares): ClearShares {
  return { start: Math.max(a.start, b.start), end: Math.max(a.end, b.end) }
}

/**
 * True where no place of the line is clear of both its ends: the two ask, between them, for the whole line or
 * more (a line that is short on the screen, a text as long as its line).
 */
export function nothingClear(clear: ClearShares): boolean {
  return Math.max(LABEL_CLEAR, clear.start) + Math.max(LABEL_CLEAR, clear.end) >= 1
}

/** The share a label is put at: never in the first or the last 8% of the line, nor in what `clear` asks beyond that. */
export function placedShare(share: number, clear: ClearShares = CLEAR_OF_ENDS): number {
  const from = Math.max(LABEL_CLEAR, clear.start)
  const to = Math.max(from, 1 - Math.max(LABEL_CLEAR, clear.end))
  return tidyShare(Math.min(to, Math.max(from, Number.isFinite(share) ? share : 0.5)))
}

/** The place a text has of its own when it is pressed (a person put it there before). */
export interface OwnPlace {
  /** Its share of the line, as it is stored. */
  share: number
  /** Whether a place of the line is seen within the magnet's reach of it. */
  near: (share: number) => boolean
}

/**
 * Where a label that is being dragged goes when the line is nearest the pointer at the share `wanted`: a share
 * of the line, or `undefined` where the place is the app's again and nothing is stored.
 *
 * `clear` is what the label keeps clear of at each end; `home` is the app's own place as a share of the line
 * (null when it is not known) and `nearHome` says whether a place of the line is seen within the magnet of it.
 * The app's place is asked first, of the place nearest the pointer as it is, BEFORE anything is kept clear: the
 * app may put a text where a dragged one may not stand (the middle of a longest leg that is a short one, at an
 * end of the line), and a text there must not be thrown the other way by a press that travels a little, nor be
 * kept from going back. So where the app's place lies outside what is clear, the text is the app's wherever the
 * pointer is on that side of it: it leaves for the pointer's place once that place is clear. And a text that
 * would be put within the magnet of the app's place is the app's too, as it always was.
 *
 * `own` is the place the text had of its own when it was pressed, and it is treated as the app's place is. A
 * person may have put the text where a dragged one may not stand NOW (near an end, at a nearer zoom): it stays
 * there, with nothing written, while the pointer's place is on that side of what is clear, and leaves for the
 * pointer's place once that place is clear. Where the text can go nowhere at all (`heldFast`) it stays where the
 * person put it too: a press that travels a little takes no placement away. Its own place holds it as the app's
 * place would, within the magnet's reach, and it is given back to the app only where the pointer has carried it
 * out of that reach and onto the app's place.
 */
export function draggedShare(
  wanted: number,
  clear: ClearShares,
  home: number | null,
  nearHome: (share: number) => boolean,
  own: OwnPlace | null = null,
): number | undefined {
  if (home === null) return placedShare(wanted, clear)
  const at = Number.isFinite(wanted) ? Math.min(1, Math.max(0, wanted)) : 0.5
  if (heldFast(clear, home, nearHome)) return own && !(nearHome(at) && !own.near(at)) ? own.share : undefined
  if (nearHome(at)) return undefined
  const from = placedShare(0, clear)
  const to = placedShare(1, clear)
  if (own && ((own.share < from && at < from) || (own.share > to && at > to))) return own.share
  if ((home < from && at < from) || (home > to && at > to)) return undefined
  const share = placedShare(at, clear)
  return nearHome(share) ? undefined : share
}

/**
 * True where a dragged label can go nowhere: no place of the line is clear of both ends (`nothingClear`), or
 * everything that is clear lies within the magnet of the app's place (a line that is short on the screen, a text
 * as long as its line).
 */
export function heldFast(clear: ClearShares, home: number | null, nearHome: (share: number) => boolean): boolean {
  if (home === null) return false
  if (nothingClear(clear)) return true
  const from = placedShare(0, clear)
  const to = placedShare(1, clear)
  return nearHome(from) && nearHome(to) && nearHome((from + to) / 2)
}

/** What is said where a text is dragged and cannot go, once a drag; and where it is given back to the app. */
export const LABEL_SAYS = {
  /** The line is too short on the screen for the text to stand clear of both ends: nearer, it has room. */
  zoomIn: 'Zoom in to move this text.',
  /** The text is as long as its connector, at any zoom. */
  noRoom: 'This connector is too short to move its text.',
  /** A text that had a place of its own was let go on the place the app chooses. */
  back: 'This text is back where the app puts it.',
} as const


/** How far along a route, as a share of its length, the route comes nearest to a point in space. */
export function shareNearest(route: Pick<RoutedEdge, 'samples'>, point: Vec3): number {
  const path = measurePath(route.samples)
  return path.length > 0 ? nearestDistance(path, point) / path.length : 0
}

/**
 * Where the app itself would put the connector's label: the label's place of the connector without a share of
 * its own, asked of the document's own router, so on the lane the connector has among the others (a copy routed
 * alone would be off it). Null for a connector that has no route.
 */
export function appLabelPlace(doc: ArchDocument, edgeId: ID): Vec3 | null {
  const edge = doc.edges[edgeId]
  if (!edge) return null
  if (edge.labelAlong === undefined) return getRoutes(doc).get(edgeId)?.labelAt ?? null
  const { labelAlong: _put, ...asRouted } = edge
  return getRoutes({ ...doc, edges: { ...doc.edges, [edgeId]: asRouted } }).get(edgeId)?.labelAt ?? null
}
