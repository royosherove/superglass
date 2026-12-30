import { apartOnPage } from './bendsApart'
import { footprintBounds, rectsIntersect, rectUnion } from './geometry'
import type { Rect2 } from './geometry'
import { keepSheetBox, sheetBoxKept } from './layerSheet'
import { phasesReadFrom, shapeInEveryPhase } from './phases'
import { readSankeys, SANKEY_LIMITS, sankeysOf, withSankey } from './sankey'
import type { SankeysRead } from './sankey'
import { placeMoved, placesMoved } from './shapeDiffers'
import { storeyRuns } from './storey'
import type { ArchDocument, DiagramContent, EdgeItem, ID, Layer, NodeItem, Vec2 } from './types'
import { WORLD } from './validate'

/**
 * The layers of a drawing laid apart for the flat view (`DocSettings.layersApart`). Shapes that stand one above
 * another in the 3D view lie on one another when they are seen from above; with the setting each layer lies down
 * the page, below the one above it. Nothing of this is stored: the file keeps the places of the 3D view, and
 * whoever draws flat asks here for a copy to draw.
 *
 * The rule, for the main diagram and for every diagram inside:
 * - The FLOORS are taken from the top of the stack. A floor is one storey (./storey); storeys that hold bars of one
 *   Sankey are one floor, because a Sankey is one picture.
 * - A floor goes down only as far as it must to begin `ROOM_BETWEEN` below everything before it, by whole steps of
 *   the grid. Nothing ever moves sideways. Where no two floors lie over one another none moves.
 * - Every shape counts, shown or hidden, at every place that a phase gives it: a layer has one place, whatever is shown.
 * - Where a place would pass what a file may hold, no layer of that diagram moves.
 *
 * Pure.
 */

/** The clear space between two floors: what `layout` leaves between two layers. */
const ROOM_BETWEEN = 120

/** How far down the page each layer goes, by its id. A layer that stays is not in it. */
export type LayersDown = ReadonlyMap<ID, number>
type Offsets = LayersDown

const NONE_DOWN: LayersDown = new Map()

/** What a copy with its layers laid apart says of itself beside the drawing. No drawing says it and no file holds it. */
export interface LaidCopy {
  laidApart?: true
}

/** Whether a drawing is the copy in which the layers lie apart: the page is then one level, whatever heights the two ends of a connector have. */
export const isOnePage = (doc: ArchDocument & LaidCopy): boolean => doc.laidApart === true

/** Whether a flat view of that drawing lays its layers apart: the setting, or the copy in which that is done. */
export const liesApart = (doc: ArchDocument & LaidCopy): boolean => doc.settings.layersApart === true || isOnePage(doc)

/** The layers of each floor of a diagram, the top floor first: those that the flat view keeps in one picture when it lays the layers apart. */
export function floorsOf(content: DiagramContent, read: SankeysRead = readSankeys(content)): ID[][] {
  const floors = storeyRuns(content.layers).reverse().map((storey) => storey.map((layer) => layer.id))
  for (const { id } of sankeysOf(content)) {
    const holding = new Set(read.barsOf(id).map((bar) => bar.layerId))
    const [first, ...others] = floors.filter((floor) => floor.some((layer) => holding.has(layer)))
    for (const other of others) {
      first.push(...other)
      floors.splice(floors.indexOf(other), 1)
    }
  }
  return floors
}

/** The boxes of `everyPlace` that were worked out, each with what it was worked out from. */
const boxed = new WeakMap<NodeItem, { from: readonly unknown[]; box: Rect2 }>()

/**
 * The box around a shape at every place that the drawing gives it: its own, and the one as of each phase that it
 * says something of. The box of a shape that nobody can write into any more (each one of the app's own drawing)
 * is kept, so that a change of one shape walks the phases of that shape alone.
 */
function everyPlace(doc: ArchDocument, shape: NodeItem): Rect2 {
  if (!Array.isArray(shape.later)) return footprintBounds(shape)
  const from = phasesReadFrom(doc, shape)
  const had = boxed.get(shape)
  if (had && had.from.length === from.length && had.from.every((one, at) => one === from[at])) return had.box
  const box = shapeInEveryPhase(doc, shape).map(footprintBounds).reduce((all, one) => rectUnion(all, one))
  if (Object.isFrozen(shape)) boxed.set(shape, { from, box })
  return box
}

/** The box around some points. */
const around = (points: readonly Vec2[]): Rect2 | null => points.reduce<Rect2 | null>((box, { x, z }) => rectUnion(box, { minX: x, maxX: x, minZ: z, maxZ: z }), null)

/** The box around what each floor holds: its shapes, and the bends of the connectors that stay on it. Null for a floor with no shape. */
function boxesOf(doc: ArchDocument, content: DiagramContent, floors: readonly ID[][]): (Rect2 | null)[] {
  const floorOf = new Map(floors.flatMap((layers, floor) => layers.map((layer) => [layer, floor] as const)))
  const boxes: (Rect2 | null)[] = floors.map(() => null)
  const takeIn = (floor: number | undefined, box: Rect2 | null): void => {
    if (floor !== undefined && box) boxes[floor] = rectUnion(boxes[floor], box)
  }
  for (const shape of Object.values(content.nodes)) takeIn(floorOf.get(shape.layerId), everyPlace(doc, shape))
  for (const { source, target, waypoints } of Object.values(content.edges)) {
    if (!waypoints) continue
    const [from, to] = [source, target].map((end) => floorOf.get(content.nodes[end.nodeId]?.layerId))
    if (from === to) takeIn(from, around(waypoints))
  }
  return boxes
}

/** How many places the shapes have between them, one and each that a phase gives: what laying their layers apart reads. */
export const placesRead = (shapes: readonly NodeItem[]): number => shapes.reduce((sum, { later }) => sum + 1 + (Array.isArray(later) ? later.length : 0), 0)

/** How far a Sankey goes down: as far as its bars, which are all on one floor. */
const sankeyGoes = (read: SankeysRead, offsets: Offsets, sankey: ID): number => offsets.get(read.barsOf(sankey)[0]?.layerId) ?? 0

/** Whether what goes down with the layers would stand past the bounds of a file: what the boxes hold, a kept sheet or the corner of a Sankey. */
function passesTheFile(content: DiagramContent, read: SankeysRead, offsets: Offsets, lowest: number): boolean {
  return (
    lowest > WORLD ||
    content.layers.some((layer) => (sheetBoxKept(layer)?.z ?? 0) + (offsets.get(layer.id) ?? 0) > WORLD) ||
    sankeysOf(content).some((sankey) => sankey.at.z + sankeyGoes(read, offsets, sankey.id) > SANKEY_LIMITS.at)
  )
}

/** Why no layer of a diagram goes down: no two of its layers lie over one another, or one of them would pass what a file may hold. */
type Stays = 'clear' | 'no-room'

/** How far down the page each layer of a diagram of `doc` goes, or why none does. */
function offsetsOf(doc: ArchDocument, content: DiagramContent, read: SankeysRead): Offsets | Stays {
  const floors = floorsOf(content, read)
  const boxes = boxesOf(doc, content, floors)
  const held = boxes.filter((box) => box !== null)
  if (!held.some((box, at) => held.slice(at + 1).some((other) => rectsIntersect(box, other)))) return 'clear'
  const grid = Math.max(1, doc.settings.gridSize)
  const offsets = new Map<ID, number>()
  let lowest = -Infinity
  floors.forEach((layers, floor) => {
    const box = boxes[floor]
    if (!box) return
    const down = Math.max(0, Math.ceil((lowest + ROOM_BETWEEN - box.minZ) / grid) * grid)
    if (down > 0) for (const layer of layers) offsets.set(layer, down)
    lowest = Math.max(lowest, box.maxZ + down)
  })
  return passesTheFile(content, read, offsets, lowest) ? 'no-room' : offsets
}

/** A shape that far down the page, at its own place and at every later one. */
function shapeDown(shape: NodeItem, down: number): NodeItem {
  const { position, later } = shape
  return { ...shape, position: { x: position.x, z: position.z + down }, ...(Array.isArray(later) && { later: placesMoved(later, { x: 0, z: down }, WORLD) }) }
}

/**
 * A connector whose ends went down that far: with its bends where both went alike, each held to what a file may hold. Else the bends are left out,
 * as a phase that moves one end leaves them out: they were made for the places that the two shapes had. In their place
 * come those that were made for this page (`waypointsApart`). `source` and `target`: where the two shapes lie on it.
 */
function connectorDown(connector: EdgeItem, from: number, to: number, source: Vec2 | undefined, target: Vec2 | undefined): EdgeItem {
  if (from === to) return connector.waypoints && from !== 0 ? { ...connector, waypoints: connector.waypoints.map((bend) => placeMoved(bend, { x: 0, z: from }, WORLD)) } : connector
  if (!connector.waypoints && !connector.waypointsApart) return connector
  const { waypoints: _bends, waypointsApart, ...straight } = connector
  return waypointsApart?.length && source && target ? { ...straight, waypoints: apartOnPage(waypointsApart, source, target) } : straight
}

/** A layer whose kept sheet lies that far down the page. */
function layerDown(layer: Layer, down: number): Layer {
  const box = sheetBoxKept(layer)
  if (!box) return layer
  const moved = { ...layer }
  keepSheetBox(moved, { ...box, z: box.z + down })
  return moved
}

/** A drawing that was laid apart, with its copy and how far down each layer went in it. */
export interface LaidBefore {
  file: DiagramContent
  drawn: DiagramContent
  down: LayersDown
}

/** The table with each item laid by `lay`, but for one that is as it was in the drawing laid before: that copy again. */
function laidTable<Item>(now: Record<ID, Item>, lay: (item: Item) => Item, before?: { file: Record<ID, Item>; drawn: Record<ID, Item>; goesAsBefore: (item: Item) => boolean }): Record<ID, Item> {
  const out: Record<ID, Item> = {}
  for (const id of Object.keys(now)) out[id] = before && before.file[id] === now[id] && before.goesAsBefore(now[id]) ? before.drawn[id] : lay(now[id])
  return out
}

/** A diagram of `doc` with its layers laid apart, each as far down as it must go or as `down` says: the very diagram where none moves. */
function contentApart<Content extends DiagramContent>(doc: ArchDocument, content: Content, down?: LayersDown, asked?: LaidBefore): Content {
  const read = readSankeys(content)
  const offsets = down ?? offsetsOf(doc, content, read)
  if (typeof offsets === 'string' || offsets.size === 0) return content
  const goes = (layer: ID | undefined): number => (layer === undefined ? 0 : (offsets.get(layer) ?? 0))
  const endGoes = (shape: ID): number => goes(content.nodes[shape]?.layerId)
  const before = asked?.down === offsets ? asked : undefined
  const onItsLayer = (shape: ID): boolean => before?.file.nodes[shape]?.layerId === content.nodes[shape]?.layerId
  /** Bend points of the page lie where the shape has them, so it must be the shape that it was. */
  const standsStill = (edge: EdgeItem, shape: ID): boolean => (edge.waypointsApart ? before?.file.nodes[shape] === content.nodes[shape] : onItsLayer(shape))
  const nodes = laidTable(content.nodes, (shape) => (goes(shape.layerId) > 0 ? shapeDown(shape, goes(shape.layerId)) : shape), before && { file: before.file.nodes, drawn: before.drawn.nodes, goesAsBefore: () => true })
  const laid: Content = {
    ...content,
    layers: content.layers.map((layer) => layerDown(layer, goes(layer.id))),
    nodes,
    edges: laidTable(content.edges, (edge) => connectorDown(edge, endGoes(edge.source.nodeId), endGoes(edge.target.nodeId), nodes[edge.source.nodeId]?.position, nodes[edge.target.nodeId]?.position), before && { file: before.file.edges, drawn: before.drawn.edges, goesAsBefore: (edge) => standsStill(edge, edge.source.nodeId) && standsStill(edge, edge.target.nodeId) }),
  }
  return sankeysOf(content).reduce((diagram, sankey) => withSankey(diagram, { ...sankey, at: { x: sankey.at.x, z: sankey.at.z + sankeyGoes(read, offsets, sankey.id) } }), laid)
}

/** How far down each layer of the open diagram goes in a flat view that lays the layers apart: empty where none does. The setting itself is not read. */
export function layersDown(doc: ArchDocument): LayersDown {
  const offsets = offsetsOf(doc, doc, readSankeys(doc))
  return typeof offsets === 'string' ? NONE_DOWN : offsets
}

/** A part of the page: a floor that has shapes. */
export interface PartOfPage {
  /** The layers that lie in it, one or more. */
  layers: readonly ID[]
  /** Those of them that are shown and have shapes. */
  shown: readonly ID[]
  /** How far down the page they go. */
  down: number
  /** Where it begins and where it ends on the page. */
  from: number
  to: number
}

/** The parts of the page that the open diagram lies in, from the top, where its layers go down as `down` says. */
export function partsOfPage(doc: ArchDocument, down: LayersDown): PartOfPage[] {
  const floors = floorsOf(doc)
  const holds = new Set(Object.values(doc.nodes).map((shape) => shape.layerId))
  const hidden = new Set(doc.layers.filter((layer) => !layer.visible).map((layer) => layer.id))
  return boxesOf(doc, doc, floors).flatMap((box, at) => {
    const layers = floors[at]
    const way = down.get(layers[0]) ?? 0
    return box ? [{ layers, shown: layers.filter((id) => holds.has(id) && !hidden.has(id)), down: way, from: box.minZ + way, to: box.maxZ + way }] : []
  })
}

/**
 * The diagram that is open as a flat view shows it: with the setting, a copy in which its layers are laid apart;
 * without it, the drawing itself. The copy says that it is laid and not the setting, so whoever is handed it lays nothing a second
 * time. For whoever draws one diagram: the others of the drawing are not read. With `down` the layers go as far as
 * that says and nothing is reckoned: those of a drawing that a hand began to change (./apartEdit.ts is the way back).
 * What stands in `before` as it stands now is laid as it was there: its very copy.
 */
export function openLaidApart(doc: ArchDocument, down?: LayersDown, before?: LaidBefore): ArchDocument & LaidCopy {
  const { layersApart, ...settings } = doc.settings
  return layersApart ? { ...contentApart(doc, doc, down, before), settings, laidApart: true } : doc
}

/**
 * The whole drawing so: the open diagram and every other. Asked before a phase, a level or some layers are picked
 * out of the drawing, so that a layer has the same place in each of them.
 */
export function laidApart(doc: ArchDocument): ArchDocument {
  if (!doc.settings.layersApart) return doc
  return {
    ...openLaidApart(doc),
    ...(doc.trail && { trail: doc.trail.map((frame) => contentApart(doc, frame)) }),
    ...(doc.diagrams && { diagrams: Object.fromEntries(Object.entries(doc.diagrams).map(([id, inside]) => [id, contentApart(doc, inside)])) }),
  }
}

/**
 * What a flat view of the whole drawing does with its layers once they are laid apart: `apart` where a layer of any
 * diagram goes down, else why none does. The setting itself is not read.
 */
export function layersGo(doc: ArchDocument): 'apart' | Stays {
  const stays = [doc, ...(doc.trail ?? []), ...Object.values(doc.diagrams ?? {})].map((content) => {
    const offsets = offsetsOf(doc, content, readSankeys(content))
    return typeof offsets === 'string' ? offsets : 'apart'
  })
  return stays.includes('apart') ? 'apart' : stays.includes('no-room') ? 'no-room' : 'clear'
}
