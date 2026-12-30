import { apartFromPage, withApart } from './bendsApart'
import { keepSheetBox, sheetBoxKept } from './layerSheet'
import type { LaidCopy, LayersDown } from './layersApart'
import { readSankeys, sankeysOf, withSankey } from './sankey'
import { placeMoved, placesMoved } from './shapeDiffers'
import type { ArchDocument, EdgeItem, ID, LaterShape, Layer, NodeItem, Vec2 } from './types'
import { WORLD } from './validate'

/**
 * AN EDIT MADE ON THE FLAT VIEW OF A DRAWING THAT LAYS ITS LAYERS APART (./layersApart.ts), written back into the
 * file. The edit runs on the copy that the view shows, and each place that it changed is written less the way that
 * the layer of that thing goes down: the 3D view then has it at the place that belongs to it on its own layer.
 *
 * - A place that the edit left is the very number of the file, and one that it put back where it was is so too.
 * - A connector between two layers that go down differently is shown with the bends that were made for this page
 *   (./bendsApart.ts), and what the edit left of them is written there. The bends of the 3D view are not shown and
 *   stay in the file; they go along where the edit moved both its shapes by one step, as they do in the 3D view.
 * - Whatever says no place is as the edit left it. The setting stays in the file, though the copy does not say it.
 *
 * Pure: neither drawing is written.
 */

/** A drawing of the file with the copy that the view shows of it. */
export interface Shown {
  file: ArchDocument
  drawn: ArchDocument
}

type Table<Item> = Record<ID, Item>

/** The digits that a place keeps when a distance is added to it or taken off: what a sum in binary leaves behind them is no place. */
const clean = (n: number): number => Number(n.toPrecision(12))
const cleanPlace = ({ x, z }: Vec2): Vec2 => ({ x: clean(x), z: clean(z) })

/** What the edit left at `now`, of a thing that the file had at `file` where the view showed it at `drawn`. */
interface Stood {
  file: Vec2
  drawn: Vec2
}

/** A place of the view as a place of the file, `down` further up the page: the number of the file itself where the thing stood there before. */
function placeBack(now: Vec2, down: number, stood: readonly (Stood | undefined)[]): Vec2 {
  const same = stood.find((one) => one?.drawn.z === now.z)
  return { x: now.x, z: same ? same.file.z : clean(placeMoved(now, { x: 0, z: -down }, WORLD).z) }
}

/** What a shape says of later phases, each place that it says written back. */
function laterBack(later: LaterShape[], down: number, was: NodeItem | undefined, own: NodeItem | undefined): LaterShape[] {
  return placesMoved(later, { x: 0, z: -down }, WORLD).map((entry, at) => {
    if (entry === later[at]) return entry
    const stood = was?.later?.findIndex((one) => one === later[at]) ?? -1
    return stood >= 0 && own?.later?.[stood] ? own.later[stood] : { ...entry, position: cleanPlace(entry.position!) }
  })
}

/** The items of an edited table as the file has them: its own where the edit touched none, else as `back` writes it. */
function tableBack<Item>(edited: Table<Item>, drawn: Table<Item>, file: Table<Item>, back: (now: Item, was: Item | undefined, own: Item | undefined, id: ID) => Item): Table<Item> {
  if (edited === drawn) return file
  // A step of a drag changes a few of many: the table of the file is copied whole and those alone are written.
  const out: Table<Item> = { ...file }
  for (const id in file) if (!(id in edited)) delete out[id]
  for (const id in edited) if (edited[id] !== drawn[id] || !(id in file)) out[id] = back(edited[id], drawn[id], file[id], id)
  return out
}

/** How far an edit moved a shape from where `from` has it; nothing for a shape that is new or gone. */
function wentBy(from: ArchDocument, edited: ArchDocument, shape: ID): Vec2 | undefined {
  const [stood, stands] = [from.nodes[shape]?.position, edited.nodes[shape]?.position]
  return stood && stands && { x: stands.x - stood.x, z: stands.z - stood.z }
}

/**
 * The bends that the file has of a connector which the view shows without them: moved by the step that both its
 * shapes made from where `from` has them, else as `from` has them.
 */
function bendsTogether(edge: EdgeItem, from: Shown, edited: ArchDocument): Vec2[] | undefined {
  const bends = from.file.edges[edge.id]?.waypoints
  if (!bends) return edge.waypoints
  const [a, b] = [edge.source, edge.target].map((end) => wentBy(from.drawn, edited, end.nodeId))
  const together = a && b && clean(a.x - b.x) === 0 && clean(a.z - b.z) === 0 && (a.x !== 0 || a.z !== 0)
  return together ? bends.map((bend) => cleanPlace(placeMoved(bend, a, WORLD))) : bends
}

/** Whether a connector joins the same two shapes as before. */
const sameShapes = (edge: EdgeItem, was: EdgeItem | undefined): boolean => edge.source.nodeId === was?.source.nodeId && edge.target.nodeId === was.target.nodeId

/** Whether an edit moved one of the two shapes of a connector and not the other by the same step. */
function movedAlone(from: ArchDocument, edited: ArchDocument, { source, target }: EdgeItem): boolean {
  const [a, b] = [source, target].map((end) => wentBy(from, edited, end.nodeId))
  return a !== undefined && b !== undefined && (clean(a.x - b.x) !== 0 || clean(a.z - b.z) !== 0)
}

const samePlaces = (a: readonly Vec2[] | undefined, b: readonly Vec2[] | undefined): boolean => a?.length === b?.length && (a ?? []).every(({ x, z }, at) => x === b?.[at].x && z === b[at].z)

/** A connector with these bends, or none. */
function withBends(edge: EdgeItem, waypoints: Vec2[] | undefined): EdgeItem {
  if (waypoints) return { ...edge, waypoints }
  const { waypoints: _none, ...straight } = edge
  return straight
}

/** A layer whose kept sheet the edit left lying, that far further up the page. */
function layerBack(layer: Layer, down: number): Layer {
  const box = sheetBoxKept(layer)
  if (!box || down === 0) return layer
  const back = { ...layer }
  keepSheetBox(back, { ...box, z: clean(box.z - down) })
  return back
}

/**
 * The file after an edit of the copy that the view shows of it. `now` is the file and that copy, `down` how far each
 * layer goes in it, `edited` what the edit left of the copy. `began`: the two as they stood when the hand that is
 * still at work began, so that what is put back where it was is what it was. The file itself where nothing changed.
 */
export function apartEdit(now: Shown, down: LayersDown, edited: ArchDocument, began: Shown = now): ArchDocument {
  const { file, drawn } = now
  if (edited === drawn) return file
  const goes = (layer: ID | undefined): number => (layer === undefined ? 0 : (down.get(layer) ?? 0))

  const nodes = tableBack(edited.nodes, drawn.nodes, file.nodes, (shape, was, own, id) => {
    const way = goes(shape.layerId)
    if (way === 0) return shape
    const [before, first] = [began.drawn.nodes[id], began.file.nodes[id]]
    const stood = [was && own && goes(was.layerId) === way ? { drawn: was.position, file: own.position } : undefined, before && first && goes(before.layerId) === way ? { drawn: before.position, file: first.position } : undefined]
    return { ...shape, position: placeBack(shape.position, way, stood), ...(Array.isArray(shape.later) && { later: laterBack(shape.later, way, was, own) }) }
  })

  const wayOf = (end: ID): number => goes(edited.nodes[end]?.layerId)
  /** Whether the two shapes of a connector lie in two parts of the page in that drawing, which is this view or the edit of it. */
  const isApart = ({ source, target }: EdgeItem, from = edited): boolean => goes(from.nodes[source.nodeId]?.layerId) !== goes(from.nodes[target.nodeId]?.layerId)
  /** A connector of two parts with those places of the page as its bends there, and the bends that the file has for the 3D view. */
  const bentApart = (edge: EdgeItem, own: EdgeItem | undefined, places: readonly Vec2[] | undefined): EdgeItem => {
    const [source, target] = [edge.source, edge.target].map((end) => edited.nodes[end.nodeId]?.position)
    return withApart(withBends(edge, own?.waypoints), places && source && target && apartFromPage(places, source, target))
  }
  let edges = tableBack(edited.edges, drawn.edges, file.edges, (edge, was, own) => {
    if (isApart(edge)) {
      if (was && !isApart(was, drawn)) return withBends(edge, own?.waypoints)
      const asItWas = edge.waypoints === was?.waypoints && sameShapes(edge, was) && !movedAlone(drawn, edited, edge)
      return asItWas ? withApart(withBends(edge, own?.waypoints), own?.waypointsApart) : bentApart(edge, own, edge.waypoints)
    }
    const way = wayOf(edge.source.nodeId)
    if (!edge.waypoints || way === 0) return edge
    // Bends of the page that one end took along to another shape have no number of the file yet.
    const cameFromApart = was !== undefined && isApart(was, drawn)
    if (edge.waypoints === was?.waypoints && !cameFromApart) return withBends(edge, own?.waypoints)
    return withBends(edge, edge.waypoints.map((bend, at) => placeBack(bend, way, cameFromApart ? [] : [pairOf(now, edge.id, at), pairOf(began, edge.id, at)])))
  })
  if (edited.nodes !== drawn.nodes) {
    for (const [id, edge] of Object.entries(edges)) {
      if ((!edge.waypoints && !edge.waypointsApart) || !isApart(edge)) continue
      const bends = edge.waypoints && bendsTogether(edge, began.file.edges[id] ? began : now, edited)
      // A shape that moves alone leaves the bends of the page where they are, as it does those of one layer.
      const stay = edge.waypointsApart && edited.edges[id] === drawn.edges[id] && movedAlone(drawn, edited, edge)
      if (samePlaces(bends, edge.waypoints) && !stay) continue
      if (edges === file.edges) edges = { ...edges }
      edges[id] = stay ? bentApart(edge, { ...edge, waypoints: bends }, drawn.edges[id].waypoints) : withBends(edge, bends)
    }
  }

  const layers = edited.layers === drawn.layers ? file.layers : edited.layers.map((layer) => (drawn.layers.includes(layer) ? file.layers[drawn.layers.indexOf(layer)] : layerBack(layer, goes(layer.id))))
  const settings = edited.settings === drawn.settings ? file.settings : { ...edited.settings, layersApart: file.settings.layersApart }
  const { laidApart: _ofTheCopy, ...said }: ArchDocument & LaidCopy = edited
  const back: ArchDocument = { ...said, nodes, edges, layers, settings }
  const read = readSankeys(edited)
  return sankeysOf(edited).reduce((diagram, sankey) => {
    const [was, own] = [drawn, file].map((from) => sankeysOf(from).find(({ id }) => id === sankey.id))
    if (own && was === sankey) return withSankey(diagram, own)
    const stood = was && own && { drawn: was.at, file: own.at }
    return withSankey(diagram, { ...sankey, at: placeBack(sankey.at, goes(read.barsOf(sankey.id)[0]?.layerId), [stood]) })
  }, back)
}

/** Where a bend of a connector stood in the file, and where the view showed it. */
function pairOf({ file, drawn }: Shown, edge: ID, at: number): Stood | undefined {
  const [inFile, shown] = [file.edges[edge]?.waypoints?.[at], drawn.edges[edge]?.waypoints?.[at]]
  return inFile && shown && { file: inFile, drawn: shown }
}
