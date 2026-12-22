import { measurePath, pointAtDistance } from '../../geometry/path'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { HEAD_IN_FLIGHT, shownStretch, strengthAt } from '../../geometry/shownStretch'
import { mix } from '../../model/colors'
import type { EdgeEnd } from '../../model/halfShown'
import type { ArrowHead } from '../../model/types'
import { aroundLabel } from '../../scene/edges/layout'
import { dashPattern, distance, headSize, pointAlong, polylineLength, shortenPolyline } from './connectors'
import type { Pt } from './path'
import type { FlatConnector, FlatLabel } from './types'

/**
 * A connector of which one end is on the page (src/model/halfShown.ts), for a flat drawing. As on the stage it
 * leaves the shape that is drawn as the connector it is, is fainter the further it runs and is gone where the
 * flat view lets it go: one rule for both (src/geometry/shownStretch.ts). A drawn format has no fade along a
 * line, so the stretch is laid as pieces, each a connector of ONE strength that an exporter draws as it draws
 * any connector; the head that belongs at the end that is not on the page is one piece more, at the end of
 * the line. Pure: nothing here knows a format.
 */

/** How many pieces the shown stretch is laid as, at the most. */
const HALF_PIECES = 8

/** Seen from above no climb has a length: the spread and the sheet's level are read in 3D alone. */
const FROM_ABOVE = { flat: true, spread: 0, sheet: 0 }

/** A head in flight stands on a line this long at the least, so that it has a way to point. */
const FLIGHT_RUN = 0.5

/** Two points that were cut from one line are the same place when they are this near: far under what a page shows. */
const SAME_PLACE = 1e-6

/** The point of the polyline nearest to `p`: how far along the polyline it lies, and how far from it `p` is. */
function placeOn(points: readonly Pt[], p: Pt): { gap: number; station: number } {
  let best = { gap: Infinity, station: 0 }
  let walked = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const length = distance(a, b)
    const t = length > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (length * length))) : 0
    const gap = distance(p, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    if (gap < best.gap) best = { gap, station: walked + length * t }
    walked += length
  }
  return best
}

/** How far along the polyline the point of it nearest to `p` lies. */
const stationOf = (points: readonly Pt[], p: Pt): number => placeOn(points, p).station

/** The stretch of a connector's line that is drawn: between two stations of its polyline, and how far it is from one to the other. */
interface Stretch {
  from: number
  to: number
  /** How strong the line is at a station: by how far that is from the end that is on the page. */
  strength: (station: number) => number
}

/**
 * Where the pieces begin and end. A dashed or dotted line is cut only where a dash begins, counted from where
 * its first piece begins to draw: every piece then begins its pattern where the whole line's would stand.
 */
function cuts(whole: FlatConnector, shown: EdgeEnd, { from, to }: Stretch): number[] {
  const pattern = dashPattern(whole.dash, whole.width)
  const period = pattern ? pattern[0] + pattern[1] : 0
  const origin = from + (shown === 'source' ? headSize(whole.startHead, whole.width).inset : 0)
  const stations = [from]
  for (let k = 1; k < HALF_PIECES; k++) {
    const even = from + ((to - from) * k) / HALF_PIECES
    const at = period > 0 ? origin + Math.round((even - origin) / period) * period : even
    if (at > stations[stations.length - 1] && at < to) stations.push(at)
  }
  return [...stations, to]
}

/** A part of `whole` that lies against no shape and carries no label: its line and heads are said by whoever draws it. */
function partOf(whole: FlatConnector, name: string, points: Pt[], strength: number): FlatConnector {
  const part: FlatConnector = { ...whole, name, points, opacity: whole.opacity * strength, startHead: 'none', endHead: 'none', label: null }
  // A line that fades as it goes is drawn by hand once, as on the stage: a second pass would lie over the pieces' joins.
  // Its heads stay solid, as on the stage.
  if (whole.byHand) part.byHand = { way: whole.byHand.way, passes: 1 }
  delete part.startFacing
  delete part.endFacing
  return part
}

/** One piece of the line: the connector between two stations, at one strength, with the head of the end it reaches. */
function piece(whole: FlatConnector, total: number, from: number, to: number, strength: number, name: string): FlatConnector | null {
  const points = shortenPolyline(whole.points, from, total - to)
  if (!points || points.length < 2) return null
  const part = partOf(whole, name, points, strength)
  if (from <= 0) Object.assign(part, { startHead: whole.startHead }, whole.startFacing ? { startFacing: whole.startFacing } : {})
  if (to >= total) Object.assign(part, { endHead: whole.endHead }, whole.endFacing ? { endFacing: whole.endFacing } : {})
  return part
}

/**
 * The head that belongs at the end that is not on the page: a line just long enough to carry it, at the end
 * of the stretch, pointing on toward that end. It lies against no shape (a bar gets no facing): nothing of the
 * shape that is not drawn decides what is.
 */
function headInFlight(whole: FlatConnector, shown: EdgeEnd, { from, to }: Stretch, total: number): FlatConnector | null {
  const head: ArrowHead = shown === 'source' ? whole.endHead : whole.startHead
  if (head === 'none') return null
  const run = Math.min(to - from, Math.max(FLIGHT_RUN, headSize(head, whole.width).inset))
  const points = shown === 'source' ? shortenPolyline(whole.points, to - run, total - to) : shortenPolyline(whole.points, from, total - from - run)
  if (!points || points.length < 2) return null
  return { ...partOf(whole, `${whole.name} (head)`, points, HEAD_IN_FLIGHT), [shown === 'source' ? 'endHead' : 'startHead']: head }
}

/** The label where its place lies on the stretch, as strong as the line is there: mixed toward the page it lies on. */
function fadedLabel(whole: FlatConnector, stretch: Stretch): FlatLabel | null {
  const label = whole.label
  if (!label) return null
  const at = stationOf(whole.points, label)
  if (at <= stretch.from || at >= stretch.to) return null
  return label.plate ? { ...label, color: mix(label.plate.color, label.color, stretch.strength(at)) } : label
}

/**
 * `whole` (the connector cut at both its shapes' outlines) as it is drawn with only its `shown` end on the page:
 * its line from that end as far as the flat view shows it, as pieces of one strength each (`pieces`), and its
 * label where that lies on the stretch. Null where nothing of it is drawn: one shape over the other, or a
 * stretch too short to be a line.
 */
export function fadingFrom(laid: FlatConnector, shown: EdgeEnd, route: RoutedEdge): FlatConnector | null {
  // A line that fades as it goes is one line, as on the stage: a pair is not said for it or for its pieces.
  const whole: FlatConnector = { ...laid }
  delete whole.pair
  const path = measurePath(route.samples, route.tangentAt(0))
  const rule = shownStretch(path, shown, FROM_ABOVE)
  if (!rule) return null
  const total = polylineLength(whole.points)
  const gone = pointAtDistance(path, shown === 'source' ? rule.gone : path.length - rule.gone)
  const goneAt = stationOf(whole.points, { x: gone.x, y: gone.z })
  // The stretch on the page, and the rule's own measure laid along it: the route may begin inside its shape, and
  // one that climbs is shorter seen from above.
  const reach = shown === 'source' ? goneAt : total - goneAt
  if (!(reach > 0)) return null
  const stretch: Stretch = {
    from: shown === 'source' ? 0 : goneAt,
    to: shown === 'source' ? goneAt : total,
    strength: (station) => strengthAt(rule, (rule.gone * (shown === 'source' ? station : total - station)) / reach),
  }
  const stations = cuts(whole, shown, stretch)
  const gap = dashPattern(whole.dash, whole.width)?.[1] ?? 0
  const pieces: FlatConnector[] = []
  for (let k = 0; k + 1 < stations.length; k++) {
    const last = k + 2 === stations.length
    // A piece that is not the last ends in the middle of the gap before the next: its last dash is whole and no
    // dash, and no dot, is laid twice.
    const drawn = piece(whole, total, stations[k], last ? stations[k + 1] : stations[k + 1] - gap / 2, stretch.strength((stations[k] + stations[k + 1]) / 2), `${whole.name} (${k + 1} of ${stations.length - 1})`)
    if (drawn) pieces.push(drawn)
  }
  const flying = headInFlight(whole, shown, stretch, total)
  if (flying) pieces.push(flying)
  if (pieces.length === 0) return null
  const points = shortenPolyline(whole.points, stretch.from, total - stretch.to)
  return points ? { ...whole, points, label: fadedLabel(whole, stretch), pieces } : null
}

/**
 * What of a piece lies on `line`, the connector's own line as it stands. Both are stretches of the line the
 * connector was laid with and run the same way: so the piece is whole on it, or is cut where `line` begins or
 * ends (`cutAtStart`, `cutAtEnd`), or is not on it at all (null).
 */
function onLine(piece: Pt[], line: readonly Pt[]): { points: Pt[]; cutAtStart: boolean; cutAtEnd: boolean } | null {
  const begins = placeOn(line, piece[0]).gap < SAME_PLACE
  const ends = placeOn(line, piece[piece.length - 1]).gap < SAME_PLACE
  if (begins && ends) return { points: piece, cutAtStart: false, cutAtEnd: false }
  const length = polylineLength(piece)
  // Where `line` begins and where it ends, on the piece: an end of the piece that is not on `line` is cut there.
  const from = begins ? { gap: 0, station: 0 } : placeOn(piece, line[0])
  const to = ends ? { gap: 0, station: length } : placeOn(piece, line[line.length - 1])
  if (from.gap >= SAME_PLACE || to.gap >= SAME_PLACE) return null
  const points = shortenPolyline(piece, from.station, length - to.station)
  return points && { points, cutAtStart: !begins, cutAtEnd: !ends }
}

/**
 * The pieces of a connector with one end on the page, as an exporter draws them. Whoever changes a flat
 * connector after it was laid need not know that it has pieces: they are read through the connector as it
 * stands. One that was given another line (the small picture of a diagram draws every connector as a hairline
 * without a name: src/ui/diagramPicture/picture.ts) has every piece as wide as it is now, and without a name
 * where it has none. One that was cut to a frame (a deck in parts keeps of a connector the stretch in each
 * part: ./parts.ts) has of every piece what lies on its line now, and a piece that lost an end there has no
 * head at that end.
 */
export function piecesOf(connector: FlatConnector): FlatConnector[] {
  return (connector.pieces ?? []).flatMap((piece) => {
    const kept = onLine(piece.points, connector.points)
    if (!kept) return []
    return {
      ...piece,
      points: kept.points,
      width: connector.width,
      name: connector.name === '' ? '' : piece.name,
      startHead: kept.cutAtStart ? 'none' : piece.startHead,
      endHead: kept.cutAtEnd ? 'none' : piece.endHead,
    }
  })
}

/** A stretch of a line as it is written around a label, and whether the line went on where it begins or ends. */
export interface WrittenStretch {
  points: Pt[]
  cutAtStart: boolean
  cutAtEnd: boolean
}

/**
 * The stretches of `line` that a writer draws around the label of its connector, in their order. `line` is a
 * stretch of the connector's own line, and like the pieces above it is read through the connector as it stands:
 * the gap is laid where the middle of the label is nearest to the connector's line as it is now, and `line`
 * keeps what lies outside it. How far the gap reaches is the stage's own measure (`aroundLabel`,
 * src/scene/edges/layout.ts), asked with half the `width` and `height` of the plate as the writer draws it, so
 * the line ends where that plate begins.
 *
 * All of `line` for a connector that says no label, for one whose label stands beside its line (`upright`), for
 * a label whose place is no number, and where the plate does not reach this stretch. Nothing where all of it
 * lies under the plate.
 */
export function lineAroundLabel(
  line: Pt[],
  connector: Pick<FlatConnector, 'points' | 'label' | 'upright'>,
  plate: (label: FlatLabel) => { width: number; height: number },
): WrittenStretch[] {
  const { label, points } = connector
  const middle = label && !connector.upright ? placeOn(points, label) : null
  if (!label || !middle || !Number.isFinite(middle.gap)) return [{ points: line, cutAtStart: false, cutAtEnd: false }]
  const length = polylineLength(line)
  const way = pointAlong(points, middle.station).direction
  const { width, height } = plate(label)
  const begins = line.length > 0 ? stationOf(points, line[0]) : 0
  return aroundLabel(0, length, middle.station - begins, { x: way.x, y: 0, z: way.y }, { halfWidth: width / 2, halfHeight: height / 2 }).flatMap(([from, to]) => {
    const kept = shortenPolyline(line, from, length - to)
    return kept ? [{ points: kept, cutAtStart: from > 0, cutAtEnd: to < length }] : []
  })
}
