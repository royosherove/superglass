import { zoneTitle } from '../../geometry/zoneTitle'
import { radiusDrawn } from '../../model/radiusWord'
import type { ID } from '../../model/types'
import { BRACKETS } from '../../model/zoneWords'
import { blockWidth, wrapText } from '../text'
import { barWordsBox, connectorBox, DEFAULT_PADDING, labelBlock, rowLabelBeside, shapeExtent } from './build'
import { distance, distanceToPolyline, pointAlong, polylineLength } from './connectors'
import { homeLoopBox, homeLoopHeadPath } from './homeLoops'
import { ownKeyUnder } from './key'
import { flatten, growBox, pathBox, polygon, unionBox } from './path'
import type { Box, PathCommand, Pt } from './path'
import { FREEHAND_ROLE } from './freehand'
import { BRACKETS_ROLE, cornerLength, DASHES_ROLE, insideMark, roomForMarks, seatedMark, seatedSign, symbolParts, TAB_ROLE, zoneKerb, zoneTabPlate } from './symbols'
import type { FlatBand, FlatBounds, FlatConnector, FlatDiagram, FlatHomeLoop, FlatLabel, FlatShape } from './types'

/**
 * Splitting a diagram that is too large to be read on one page.
 *
 * A page has a fixed size, so a large diagram fitted onto it comes out small: a deck slide of a diagram a few
 * thousand units across has names of three or four points. Such a diagram is shown in parts instead, each
 * fitted to the page on its own. The parts are the cells of a grid laid over the diagram; a shape belongs to
 * the cell its centre is in and is always drawn whole, so a part is framed on its shapes rather than on its
 * cell. A cell that holds only a shape or two is no part of its own: it joins the cell it lies nearest to,
 * as long as the two can be read together.
 *
 * What belongs to one part alone is drawn whole there too, as long as the part can still be read with it in
 * the frame: a connector between two of the part's shapes, however far its route swings out, and a zone that
 * holds shapes of this part only. A connector that leaves for another part is drawn in every part it runs
 * through and stops at the part's frame; it has its head where it really ends, on a part that also draws what
 * the head points at, and its label is on one of its stretches whatever happens. A zone that holds shapes of
 * several parts is drawn in each of them, cut to that part's frame.
 *
 * A band of a Sankey is drawn by the part that draws the bar it leaves: whole where both its bars are the
 * part's and the part can still be read with it in the frame, else as much of its outline as lies in the
 * part's frame.
 */

export interface PageRoom {
  /** Size of the area a diagram is fitted into, in the page's own units (inches, points). */
  width: number
  height: number
}

/** A grid is never finer than this many cells along one axis. */
const MAX_CELLS = 6
/** A zone that is cut to a part's frame stays this far inside it, so that its outline can be seen. */
const ZONE_INSET = DEFAULT_PADDING / 4
/** What is left of a cut zone or a cut connector is drawn only when it is at least this large. */
const MIN_ZONE = 24
const MIN_PIECE = 8

/** A cell with this many shapes or fewer joins a neighbour: a page of its own for them would say very little. */
const FEW_SHAPES = 2

/** The size names are given the room of, at the least: the size of a connector's label, the smallest text the app sets itself. */
const SMALLEST_NAME = 12

/**
 * Font size of the names on a diagram's shapes, in diagram units: the size three quarters of them are at
 * least as large as (15 when there are none), so that a few names that were shrunk to fit their shapes do not
 * decide for all. Never under `SMALLEST_NAME`: names that were made tiny on purpose are tiny on the stage
 * too, and are no reason to cut a diagram into pieces.
 */
export function typicalNameSize(flat: FlatDiagram): number {
  const sizes = flat.layers.flatMap((layer) => layer.shapes.flatMap((shape) => (shape.label ? [shape.label.fontSize] : []))).sort((a, b) => a - b)
  return Math.max(SMALLEST_NAME, sizes.length ? sizes[Math.floor((sizes.length - 1) / 4)] : 15)
}

function scaleOf(bounds: FlatBounds, room: PageRoom): number {
  return Math.min(room.width / Math.max(1e-6, bounds.width), room.height / Math.max(1e-6, bounds.height))
}

interface Item {
  shape: FlatShape
  extent: Box
}

/** The name of a row on the page of a part: left of the part and level with what the part shows of that row; undefined where it shows no shape of it. */
function rowNameInPart(name: FlatLabel | undefined, shapes: readonly FlatShape[], frame: Box): FlatLabel | undefined {
  const row = name && shapes.filter((shape) => shape.kind !== 'zone').reduce<Box | null>((box, shape) => unionBox(box, shapeExtent(shape)), null)
  return row ? rowLabelBeside(name, { ...row, minX: frame.minX }) : undefined
}

function toBounds(box: Box): FlatBounds {
  return { x: box.minX, y: box.minY, width: Math.max(1, box.maxX - box.minX), height: Math.max(1, box.maxY - box.minY) }
}

function overlap(a: Box, b: Box): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY
}

function within(inner: Box, outer: Box): boolean {
  return inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minY >= outer.minY && inner.maxY <= outer.maxY
}

/** The zone as it is drawn in a part: whole when it lies in the part's frame, else cut to the frame. Null when the part has nothing on it. */
function zoneInPart(zone: FlatShape, content: Box, frame: Box): FlatShape | null {
  const turned = ((zone.rotation % 360) + 360) % 360 !== 0
  // A turned zone cannot be cut square to the page: it is drawn whole where it fits, and left out where it does not.
  if (turned) return within(shapeExtent(zone), frame) ? zone : null
  const body: Box = { minX: zone.cx - zone.width / 2, minY: zone.cy - zone.height / 2, maxX: zone.cx + zone.width / 2, maxY: zone.cy + zone.height / 2 }
  if (!overlap(body, content)) return null
  if (within(shapeExtent(zone), frame)) return zone
  const room = growBox(frame, -ZONE_INSET)
  const cut: Box = { minX: Math.max(body.minX, room.minX), minY: Math.max(body.minY, room.minY), maxX: Math.min(body.maxX, room.maxX), maxY: Math.min(body.maxY, room.maxY) }
  const width = cut.maxX - cut.minX
  const height = cut.maxY - cut.minY
  if (width < MIN_ZONE || height < MIN_ZONE) return null

  // The dashes of a zone go round what is left of it: as wide as they were, where the cut zone has room, and closing anew.
  // Its brackets stand at the corners of what is left of it, with the arms of a zone of that size.
  // The corner is the one that the whole zone says, round or cut, at most half the short side of what is left.
  const line = zone.parts.find((part) => part.role === DASHES_ROLE || part.role === BRACKETS_ROLE)
  const kerb = line && zoneKerb(line.role === BRACKETS_ROLE ? BRACKETS : zone.dash, width, height, line.strokeWidth, zone.radius)
  const outlines = symbolParts('zone', width, height, kerb, zone.radius)
  // Each part takes the outline of its own role round what is left of the zone: the floor the floor's, the wall the wall's, the kerb the kerb's.
  // The pen drew the line of the whole zone: round what is left of it the line is exact, along the edge of its floor.
  const floor = outlines.find((outline) => outline.role === 'body') ?? outlines[0]
  const outlineOf = (role: string): PathCommand[] => (outlines.find((outline) => outline.role === role) ?? floor).path
  // The marks at its corners sit at the corners of what is left of it, and its sign before its title, where that has room for them.
  const { marks: worn, sign: wornSign, ...whole } = zone
  const roomy = roomForMarks(width, height)
  const marks = worn && roomy ? worn.map((mark) => seatedMark(mark, 'zone', width, height)) : undefined
  // The sign and the title begin past the arc of that corner, the sign by the letters that seated it in the whole zone.
  const radius = radiusDrawn('zone', { width, depth: height }, { radius: cornerLength(zone.radius) })
  const sign = wornSign && roomy ? seatedSign(wornSign, wornSign.art, width, height, 2 * wornSign.radius, radius, wornSign.letters) : undefined
  let label = zone.label
  if (label) {
    // The title stays in the corner of what is left of the zone, after its sign, wrapped to its new width.
    const title = zoneTitle({ width, fontSize: label.fontSize, radius }, sign ? 2 * sign.radius : 0)
    const maxWidth = title.width
    const lines = wrapText(label.text, maxWidth, label.fontSize, label.bold, { italic: label.italic, wholeWords: label.wholeWords })
    label = {
      ...label,
      x: -width / 2 + title.west,
      y: -height / 2 + title.north,
      maxWidth,
      lines,
      width: blockWidth(lines, label.fontSize, label.bold, label.italic),
      height: lines.length * label.lineHeight,
    }
  }
  // The tab under the title is asked anew for what is left of the zone, with the title as it is laid there: a zone that has one draws no cut corner and is not turned.
  const tabbed = { size: { width, depth: height, height: 0 }, rotation: 0, fontSize: label?.fontSize ?? 0, signWidth: sign ? 2 * sign.radius : 0, radius, cut: false, lineWidth: line?.strokeWidth ?? 0, frame: kerb && (line?.role === BRACKETS_ROLE ? BRACKETS : zone.dash) }
  const parts = zone.parts.flatMap((part) => {
    if (part.role !== TAB_ROLE) return [{ ...part, path: outlineOf(part.role === FREEHAND_ROLE ? 'body' : part.role), ...(part === line && kerb && { strokeWidth: kerb.wide, dash: kerb.pattern }) }]
    const plate = label && zoneTabPlate(tabbed, label)
    return plate ? [{ ...part, path: plate }] : []
  })
  let inside = zone.inside
  if (inside) {
    const mark = insideMark('zone', width, height)
    inside = { ...inside, x: mark.x, y: mark.y, radius: mark.radius, parts: inside.parts.map((part) => ({ ...part, path: part.role === 'plate' ? mark.plate : mark.sheets })) }
  }
  return { ...whole, cx: (cut.minX + cut.maxX) / 2, cy: (cut.minY + cut.maxY) / 2, width, height, parts, label, inside, ...(marks && { marks }), ...(sign && { sign }) }
}

/** The stretch of the segment a → b that lies in the box, as its two ends' positions along it (0 … 1). Null when none does. */
function clipSegment(a: Pt, b: Pt, box: Box): [number, number] | null {
  let t0 = 0
  let t1 = 1
  const dx = b.x - a.x
  const dy = b.y - a.y
  const edges: Array<[number, number]> = [
    [-dx, a.x - box.minX],
    [dx, box.maxX - a.x],
    [-dy, a.y - box.minY],
    [dy, box.maxY - a.y],
  ]
  for (const [p, q] of edges) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return null
      continue
    }
    const t = q / p
    if (p < 0) t0 = Math.max(t0, t)
    else t1 = Math.min(t1, t)
    if (t0 > t1) return null
  }
  return [t0, t1]
}

interface Piece {
  points: Pt[]
  /** True when the piece begins where the whole path begins, and ends where it ends. */
  fromStart: boolean
  toEnd: boolean
}

/** The stretches of a path that lie in the box, in order. */
export function clipPolyline(points: readonly Pt[], box: Box): Piece[] {
  const pieces: Piece[] = []
  let open: Piece | null = null
  const close = () => {
    if (open && open.points.length >= 2) pieces.push(open)
    open = null
  }
  const along = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const kept = clipSegment(a, b, box)
    if (!kept) {
      close()
      continue
    }
    const [t0, t1] = kept
    if (open && t0 <= 0) (open as Piece).points.push(along(a, b, t1))
    else {
      close()
      open = { points: [along(a, b, t0), along(a, b, t1)], fromStart: i === 1 && t0 <= 0, toEnd: false }
    }
    if (t1 < 1) close()
  }
  if (open) (open as Piece).toEnd = true
  close()
  return pieces
}

/** The stretch that runs nearest to a place. */
function nearestTo(at: Pt, pieces: readonly Piece[]): Piece {
  return pieces.reduce((best, piece) => (distanceToPolyline(at, piece.points) < distanceToPolyline(at, best.points) ? piece : best))
}

/**
 * The connector as it is drawn in a part: every stretch of it that lies in the part's frame. A stretch has the
 * connector's head only where the connector really ends and the part draws what the head points at (`drawn`):
 * the frames of neighbouring parts overlap, and a head in the room of a shape that is on another part would
 * point at nothing. The sign of a loop is drawn once, by the part whose frame it stands in.
 */
function connectorInPart(connector: FlatConnector, frame: Box, drawn: ReadonlySet<ID>): FlatConnector[] {
  const pieces = clipPolyline(connector.points, frame).filter((piece) => (piece.fromStart && piece.toEnd) || polylineLength(piece.points) >= MIN_PIECE)
  if (pieces.length === 0) return []
  // The label goes with the stretch it lies on, when it is in the frame at all.
  const { label } = connector
  let labelled: Piece | null = null
  if (label && label.x >= frame.minX && label.x <= frame.maxX && label.y >= frame.minY && label.y <= frame.maxY) {
    labelled = nearestTo(label, pieces)
  }
  // A loop's sign goes with the stretch it stands on, in the same way.
  const { sign, ...line } = connector
  const signed = sign && sign.x >= frame.minX && sign.x <= frame.maxX && sign.y >= frame.minY && sign.y <= frame.maxY ? nearestTo(sign, pieces) : null
  return pieces.map((piece) => ({
    ...line,
    points: piece.points,
    startHead: piece.fromStart && drawn.has(connector.sourceId) ? connector.startHead : 'none',
    endHead: piece.toEnd && drawn.has(connector.targetId) ? connector.endHead : 'none',
    label: piece === labelled ? label : null,
    ...(piece === signed && { sign }),
  }))
}

/**
 * The loop as it is drawn in a part, as a connector is: every stretch of its line that lies in the part's frame,
 * an arrowhead only where the whole of it lies in the frame, and a text where its place does. Nothing of a loop
 * that does not run through the part.
 */
function homeLoopInPart(loop: FlatHomeLoop, frame: Box): FlatHomeLoop[] {
  const stretches = loop.stretches.flatMap((stretch) =>
    clipPolyline(stretch, frame)
      .filter((piece) => (piece.fromStart && piece.toEnd) || polylineLength(piece.points) >= MIN_PIECE)
      .map((piece) => piece.points),
  )
  if (stretches.length === 0) return []
  const heads = loop.heads.filter((head) => within(pathBox(homeLoopHeadPath(head, loop.width)) as Box, frame))
  // A text goes with the part that holds its place.
  const labels = loop.labels?.filter(({ x, y }) => within({ minX: x, minY: y, maxX: x, maxY: y }, frame))
  return [{ ...loop, stretches, heads, ...(labels && { labels }) }]
}

/** What lies in a box of a closed outline with straight sides, cut at each side of the box in turn. */
function outlineInBox(outline: readonly Pt[], box: Box): Pt[] {
  const sides: ReadonlyArray<{ along: 'x' | 'y'; at: number; inward: 1 | -1 }> = [
    { along: 'x', at: box.minX, inward: 1 },
    { along: 'x', at: box.maxX, inward: -1 },
    { along: 'y', at: box.minY, inward: 1 },
    { along: 'y', at: box.maxY, inward: -1 },
  ]
  let kept = [...outline]
  for (const { along, at, inward } of sides) {
    const within = (corner: Pt): boolean => (corner[along] - at) * inward >= 0
    const crossing = (a: Pt, b: Pt): Pt => {
      const t = (at - a[along]) / (b[along] - a[along])
      return along === 'x' ? { x: at, y: a.y + (b.y - a.y) * t } : { x: a.x + (b.x - a.x) * t, y: at }
    }
    const corners = kept
    kept = corners.flatMap((corner, nth) => {
      const before = corners[(nth + corners.length - 1) % corners.length]
      if (within(corner)) return within(before) ? [corner] : [crossing(before, corner), corner]
      return within(before) ? [crossing(before, corner)] : []
    })
  }
  return kept
}

/** The closed outlines of a path as far as they lie in a frame: each cut at the frame, and none that keeps no room there. */
function outlinesInFrame(path: readonly PathCommand[], frame: Box): PathCommand[] {
  return flatten(path).flatMap((outline) => {
    const kept = polygon(outlineInBox(outline, frame))
    const room = pathBox(kept)
    return room && room.maxX > room.minX && room.maxY > room.minY ? kept : []
  })
}

/**
 * The band as a part draws it that does not hold it whole: what lies in the part's frame of its outline and of
 * the fine lines inside its sides. It turns its colour along the line of the whole band. Nothing of a band of
 * which nothing lies in the frame.
 */
function bandInPart(band: FlatBand, frame: Box): FlatBand[] {
  const path = outlinesInFrame(band.path, frame)
  if (path.length === 0) return []
  const { edge, ...plain } = band
  const paths = (edge?.paths ?? []).map((side) => outlinesInFrame(side, frame)).filter((side) => side.length > 0)
  return [{ ...plain, path, ...(edge && paths.length > 0 && { edge: { ...edge, paths } }) }]
}

/**
 * Says whether a part whose shapes take `base` may be given the larger `frame`: when it can still be read
 * with it or, for a part that cannot be read as it is, when it gets no smaller on the page for it.
 */
type Fits = (frame: Box, base: Box) => boolean

function area(box: Box): number {
  return (box.maxX - box.minX) * (box.maxY - box.minY)
}

/**
 * Widens a part's frame to hold what belongs to the part alone, each with the padding around it: as many of
 * the `wanted` boxes as the page allows, those that ask for the least room first. Returns the frame and the
 * keys of the boxes that are in it whole.
 */
function widen(frame: Box, base: Box, wanted: ReadonlyArray<{ key: ID; box: Box }>, fits: Fits): { frame: Box; held: Set<ID> } {
  const held = new Set<ID>()
  const from = frame
  const padded = wanted.map(({ key, box }) => ({ key, box: growBox(box, DEFAULT_PADDING) }))
  const cost = (box: Box) => area(unionBox(from, box) as Box)
  padded.sort((a, b) => cost(a.box) - cost(b.box))
  for (const { key, box } of padded) {
    if (!within(box, frame)) {
      const grown = unionBox(frame, box) as Box
      if (!fits(grown, base)) continue
      frame = grown
    }
    held.add(key)
  }
  return { frame, held }
}

/** A thing that a part may hold whole, where it takes room. */
const boxed = (key: ID, box: Box | null): { key: ID; box: Box }[] => (box ? [{ key, box }] : [])

/** One part: the shapes in `items`, with the zones in `ownZones` (those that hold shapes of this part only) and all that runs through. Where the diagram carries a key of its states, the part carries the key of its own under its frame. */
function partOf(flat: FlatDiagram, items: readonly Item[], ownZones: ReadonlySet<ID>, fits: Fits): FlatDiagram {
  let content: Box | null = null
  for (const item of items) content = unionBox(content, item.extent)
  const base = growBox(content as Box, DEFAULT_PADDING)
  const ids = new Set(items.map((item) => item.shape.id))
  // The part's own zones first (a connector may end on one), then the connectors that begin and end in the part.
  const zones = widen(
    base,
    base,
    flat.layers.flatMap((layer) => layer.shapes.filter((shape) => ownZones.has(shape.id)).map((shape) => ({ key: shape.id, box: shapeExtent(shape) }))),
    fits,
  )
  const here = (id: ID) => ids.has(id) || zones.held.has(id)
  const lines = widen(
    zones.frame,
    base,
    flat.layers.flatMap((layer) => layer.connectors.filter((c) => here(c.sourceId) && here(c.targetId)).map((c) => ({ key: c.id, box: connectorBox(c) }))),
    fits,
  )
  // Then the loops between two shapes of the part, in the same way.
  const loops = widen(
    lines.frame,
    base,
    flat.layers.flatMap((layer) => layer.homeLoops.filter((loop) => here(loop.homeId) && here(loop.endId)).map((loop) => ({ key: loop.id, box: homeLoopBox(loop) }))),
    fits,
  )
  // Then the bands of a Sankey between two shapes of the part, as the connectors, and the words beside its bars: each whole, or not in this part.
  const bands = widen(
    loops.frame,
    base,
    flat.layers.flatMap((layer) => (layer.bands ?? []).filter((band) => here(band.sourceId) && here(band.targetId)).flatMap((band) => boxed(band.id, pathBox(band.path)))),
    fits,
  )
  const words = widen(
    bands.frame,
    base,
    flat.layers.flatMap((layer) => (layer.barWords ?? []).filter((beside) => ids.has(beside.barId)).flatMap((beside) => boxed(beside.barId, barWordsBox(beside)))),
    fits,
  )
  const { frame } = words

  // What the part draws: its shapes, and the zones on it (whole or cut). Heads are drawn at these only.
  const drawn = new Set(ids)
  const shapes = flat.layers.map((layer) => {
    const kept: FlatShape[] = []
    for (const shape of layer.shapes) {
      if (shape.kind !== 'zone') {
        if (ids.has(shape.id)) kept.push(shape)
        continue
      }
      const zone = zones.held.has(shape.id) ? shape : zoneInPart(shape, content as Box, frame)
      if (!zone) continue
      kept.push(zone)
      drawn.add(shape.id)
    }
    return kept
  })
  const layers = flat.layers.map((layer, index) => ({
    ...layer,
    shapes: shapes[index],
    connectors: layer.connectors.flatMap((connector) => (lines.held.has(connector.id) ? [connector] : connectorInPart(connector, frame, drawn))),
    homeLoops: layer.homeLoops.flatMap((loop) => (loops.held.has(loop.id) ? [loop] : homeLoopInPart(loop, frame))),
    ...(layer.bands && { bands: layer.bands.flatMap((band) => (bands.held.has(band.id) ? [band] : drawn.has(band.sourceId) ? bandInPart(band, frame) : [])) }),
    ...(layer.barWords && { barWords: layer.barWords.filter((beside) => words.held.has(beside.barId)) }),
    ...(layer.rowName && { rowName: rowNameInPart(layer.rowName, shapes[index], frame) }),
  }))
  const whole = layers.reduce<Box>((box, { rowName }) => (rowName ? (unionBox(box, labelBlock(rowName)) as Box) : box), frame)
  return ownKeyUnder({ ...flat, bounds: toBounds(whole), layers })
}

/**
 * Joins every cell of a shape or two to another cell: the one that makes the smallest part with it, among
 * those the joint part can still be read with (`readable` is asked about the box the joint shapes take).
 * Such a cell is what a grid leaves of a sparse, irregular diagram: a page for it alone would show one shape
 * with connector stubs running off it. The joint part takes the earlier of the two places in reading order.
 */
function joinSmallCells(cells: Map<number, Item[]>, readable: (content: Box) => boolean): void {
  const boxOf = (cell: readonly Item[]) => cell.reduce<Box | null>((box, item) => unionBox(box, item.extent), null) as Box
  for (;;) {
    let best: { from: number; into: number; size: number } | null = null
    for (const [key, cell] of cells) {
      if (cell.length > FEW_SHAPES) continue
      for (const [other, neighbour] of cells) {
        if (other === key) continue
        const joint = unionBox(boxOf(cell), boxOf(neighbour)) as Box
        const size = area(joint)
        if ((!best || size < best.size) && readable(joint)) best = { from: key, into: other, size }
      }
    }
    if (!best) return
    const joined = [...(cells.get(best.into) as Item[]), ...(cells.get(best.from) as Item[])]
    cells.delete(best.from)
    cells.delete(best.into)
    cells.set(Math.min(best.from, best.into), joined)
  }
}

function gridParts(
  flat: FlatDiagram,
  items: readonly Item[],
  content: Box,
  columns: number,
  rows: number,
  fits: Fits,
  readable: (content: Box) => boolean,
  whileWorking: (() => void) | undefined,
  nearly?: (content: Box) => boolean,
): FlatDiagram[] {
  const cellWidth = (content.maxX - content.minX) / columns
  const cellHeight = (content.maxY - content.minY) / rows
  const cellOf = (at: number, from: number, size: number, count: number) => (size > 0 ? Math.max(0, Math.min(count - 1, Math.floor((at - from) / size))) : 0)
  const cells = new Map<number, Item[]>()
  for (const item of items) {
    const key = cellOf(item.shape.cy, content.minY, cellHeight, rows) * columns + cellOf(item.shape.cx, content.minX, cellWidth, columns)
    const cell = cells.get(key)
    if (cell) cell.push(item)
    else cells.set(key, [item])
  }
  joinSmallCells(cells, readable)
  // What is still alone after that joins a cell it can nearly be read with, when the caller allows for one.
  if (nearly) joinSmallCells(cells, nearly)
  // A zone belongs to a part when the shapes it holds (those whose centre is on it) are all that part's.
  const ownZones = new Map<number, Set<ID>>()
  for (const layer of flat.layers) {
    for (const zone of layer.shapes) {
      if (zone.kind !== 'zone') continue
      const on = shapeExtent(zone)
      const holding = [...cells].filter(([, cell]) => cell.some(({ shape }) => shape.cx >= on.minX && shape.cx <= on.maxX && shape.cy >= on.minY && shape.cy <= on.maxY))
      if (holding.length !== 1) continue
      const [[key]] = holding
      const own = ownZones.get(key)
      if (own) own.add(zone.id)
      else ownZones.set(key, new Set([zone.id]))
    }
  }
  // Reading order: rows from the top, each from the left.
  return [...cells.keys()]
    .sort((a, b) => a - b)
    .map((key) => {
      whileWorking?.()
      return partOf(flat, cells.get(key) as Item[], ownZones.get(key) ?? new Set(), fits)
    })
}

/** The point of a path nearest to `at`, kept `clear` away from the path's two ends (or at its middle when it is shorter than that). */
function spotOn(points: readonly Pt[], at: Pt, clear: number): Pt {
  let nearest = Infinity
  let where = 0
  let run = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const length = distance(a, b)
    const t = length > 0 ? Math.max(0, Math.min(1, ((at.x - a.x) * (b.x - a.x) + (at.y - a.y) * (b.y - a.y)) / (length * length))) : 0
    const away = distance(at, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    if (away < nearest) {
      nearest = away
      where = run + length * t
    }
    run += length
  }
  const margin = Math.min(run / 2, clear)
  return pointAlong(points, Math.max(margin, Math.min(run - margin, where))).point
}

/**
 * Makes sure every connector's label is on some part. A label is drawn where its spot lies in a part's frame;
 * the frames do not cover the whole diagram, so a spot between them is in none. Such a label is moved onto the
 * stretch of its connector that runs nearest to the spot, and away from the cut by the label's own size where
 * the stretch is long enough, so that it lies in the frame.
 */
function withEveryLabel(flat: FlatDiagram, parts: readonly FlatDiagram[], whileWorking?: () => void): FlatDiagram[] {
  const moved = new Map<FlatConnector, FlatLabel>()
  for (const connector of flat.layers.flatMap((layer) => layer.connectors)) {
    const { label } = connector
    if (!label) continue
    whileWorking?.()
    const pieces = parts.flatMap((part) => part.layers.flatMap((layer) => layer.connectors.filter((piece) => piece.id === connector.id)))
    if (pieces.length === 0 || pieces.some((piece) => piece.label)) continue
    const at = { x: label.x, y: label.y }
    const nearest = pieces.reduce((best, piece) => (distanceToPolyline(at, piece.points) < distanceToPolyline(at, best.points) ? piece : best))
    const spot = spotOn(nearest.points, at, Math.max(label.width, label.height) / 2 + DEFAULT_PADDING / 2)
    moved.set(nearest, { ...label, x: spot.x, y: spot.y })
  }
  if (moved.size === 0) return [...parts]
  return parts.map((part) => ({
    ...part,
    layers: part.layers.map((layer) => ({ ...layer, connectors: layer.connectors.map((piece) => (moved.has(piece) ? { ...piece, label: moved.get(piece) as FlatLabel } : piece)) })),
  }))
}

/** True for a part that holds only a shape or two (zones are backgrounds and do not count). */
function holdsFew(part: FlatDiagram): boolean {
  return part.layers.reduce((count, layer) => count + layer.shapes.filter((shape) => shape.kind !== 'zone').length, 0) <= FEW_SHAPES
}

/**
 * The diagram as the parts it has to be shown in so that it can be read: itself when it fits `room` at
 * `minScale` (page units per diagram unit) or more, else as few parts as do, in reading order. A diagram that
 * cannot be helped by splitting (a single shape, or shapes larger than a page at that scale) stays as it is,
 * or is split as far as the grid goes.
 *
 * `tolerance` (1 or more) is for the shape or two that would still be left on a part of their own: they join
 * a neighbour when the two can be read together at `minScale / tolerance`, so such a part alone may come out
 * that much under `minScale`. A page for one shape says less than slightly smaller names cost.
 *
 * `whileWorking` is asked before each part is made and before each connector's label is looked for among the
 * parts: what it throws ends the work.
 */
export function readableParts(flat: FlatDiagram, room: PageRoom, minScale: number, tolerance = 1, whileWorking?: () => void): FlatDiagram[] {
  const readable = (part: FlatDiagram) => scaleOf(part.bounds, room) >= minScale * (1 - 1e-6)
  if (!(minScale > 0) || readable(flat)) return [flat]
  const items: Item[] = flat.layers.flatMap((layer) => layer.shapes.filter((shape) => shape.kind !== 'zone').map((shape) => ({ shape, extent: shapeExtent(shape) })))
  if (items.length < 2) return [flat]
  let content: Box | null = null
  for (const item of items) content = unionBox(content, item.extent)
  const box = content as Box
  // Room is made in a direction only while the part still passes, in that direction, the test the grid is
  // refined by below (or is no worse off, when it fails it as it is): making room never asks for a finer grid.
  const fits: Fits = (frame, base) =>
    room.width / (frame.maxX - frame.minX) >= Math.min(minScale, room.width / (base.maxX - base.minX)) &&
    room.height / (frame.maxY - frame.minY) >= Math.min(minScale, room.height / (base.maxY - base.minY))
  const cellsFor = (size: number, pageSize: number) => Math.max(1, Math.min(MAX_CELLS, Math.ceil((size + 2 * DEFAULT_PADDING) / (pageSize / minScale))))
  // Shapes that take this box, with the padding around them, can be read on a page of their own at this scale.
  const togetherAt = (scale: number) => (shapes: Box) =>
    room.width / (shapes.maxX - shapes.minX + 2 * DEFAULT_PADDING) >= scale && room.height / (shapes.maxY - shapes.minY + 2 * DEFAULT_PADDING) >= scale
  const together = togetherAt(minScale)
  let columns = cellsFor(box.maxX - box.minX, room.width)
  let rows = cellsFor(box.maxY - box.minY, room.height)
  let parts = gridParts(flat, items, box, columns, rows, fits, together, whileWorking)
  // A part is framed on its shapes, which reach past their cell: refine the grid until every part can be read.
  for (let step = 0; step < 2 * MAX_CELLS; step++) {
    const moreColumns = columns < MAX_CELLS && parts.some((part) => room.width / part.bounds.width < minScale)
    const moreRows = rows < MAX_CELLS && parts.some((part) => room.height / part.bounds.height < minScale)
    if (!moreColumns && !moreRows) break
    if (moreColumns) columns++
    if (moreRows) rows++
    parts = gridParts(flat, items, box, columns, rows, fits, together, whileWorking)
  }
  // The grid is settled. A shape or two that no neighbour can be read with are given the tolerance: the part
  // they make with a neighbour is not refined any further, it is as large as it gets.
  if (tolerance > 1 && parts.length > 1 && parts.some(holdsFew)) {
    parts = gridParts(flat, items, box, columns, rows, fits, together, whileWorking, togetherAt(minScale / tolerance))
  }
  return withEveryLabel(flat, parts, whileWorking)
}
