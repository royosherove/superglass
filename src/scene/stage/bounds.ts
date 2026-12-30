import * as THREE from 'three'
import { layoutHomeLoops, ringPoint, ringRun } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { labelBox } from '../../geometry/connectorText'
import { getRoutes } from '../../geometry/routing'
import { boxAround, contentBounds, nodeBaseY, unrotateLocal } from '../../model/geometry'
import type { Box3, Rect2 } from '../../model/geometry'
import { layerElevation, visibleEdges, visibleNodes } from '../../model/layers'
import { connectorTextSize, LAYER_TEXT_SIZE, layerTextSize } from '../../model/textSize'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { nameOnStage } from '../nodes/labelLayout'
import { wordsBox } from '../sankey/labelPlace'
import { nameTabsOnStage, rowNamesOnPage, stackOnStage } from './sheets/nameTabs'
import { rowNames, rowNamesBox } from './sheets/rowNames'
import type { RowName } from './sheets/rowNames'
import { layerSheet, stackSheet } from './sheets/sheetBox'

/**
 * What the stage needs to know about where the document's content is: boxes to frame, to clip against, to cast
 * shadows over, and what lies under the pointer. Pure functions of the (immutable) document.
 */

/**
 * How far a layer's name reaches from the rim of the sheet it hangs from, in world units, where a view has not
 * said how large it draws it yet: the height of its plate (see sheets/NameTab.tsx).
 */
export const TAB_REACH = 34

/** The same reach in a drawing that says how large the names of its layers are: the plate grows with its letters, and is never under the usual reach. */
export const tabReach = (doc: ArchDocument): number => TAB_REACH * Math.max(1, layerTextSize(doc.settings) / LAYER_TEXT_SIZE)

const NO_LAYERS: ReadonlySet<ID> = new Set()

/** Elevations of the visible layers, bottom → top. */
export function visibleElevations(doc: ArchDocument): number[] {
  return doc.layers.filter((l) => l.visible).map((l) => layerElevation(doc, l.id))
}

/** The height of the lowest layer that is shown: the ground a view is measured on (0 when none is shown). */
export function groundLevel(doc: ArchDocument): number {
  const elevations = visibleElevations(doc)
  return elevations.length > 0 ? Math.min(...elevations) : 0
}

export function boxCorners(box: Box3): THREE.Vector3[] {
  const { min, max } = box
  const out: THREE.Vector3[] = []
  for (const x of [min.x, max.x]) {
    for (const y of [min.y, max.y]) {
      for (const z of [min.z, max.z]) out.push(new THREE.Vector3(x, y, z))
    }
  }
  return out
}

/**
 * The stack of visible layer sheets as one box, with the reach of a name past the edge nearest the reader while the
 * layers have their names on the stage, or null when no layer is visible. `fromNorth`: the stack is seen from the north, so that edge is the north one
 * rather than the south one. The box stands still while a view turns within either half: a name that hangs
 * further out for one view (sheets/namePlate.ts) is given room by the framing itself, a tenth of its scale at
 * the most (rig/framing.ts, `namesWholeScale`).
 */
function sheetsBox(doc: ArchDocument, fromNorth: boolean): Box3 | null {
  const elevations = visibleElevations(doc)
  if (elevations.length === 0) return null
  const r = stackSheet(
    doc,
    doc.layers.filter((layer) => layer.visible),
  )
  const reach = nameTabsOnStage() ? tabReach(doc) : 0
  return {
    min: { x: r.minX, y: Math.min(...elevations), z: r.minZ - (fromNorth ? reach : 0) },
    max: { x: r.maxX, y: Math.max(...elevations), z: r.maxZ + (fromNorth ? 0 : reach) },
  }
}

/**
 * The visible connectors as one box, or null when there are none. A connector may swing wide of the shapes it
 * joins, and a tight frame around the shapes alone would cut it off.
 */
function connectorsBox(doc: ArchDocument, shown: ReadonlySet<ID> | null = null): Box3 | null {
  let edges = visibleEdges(doc)
  if (shown) edges = edges.filter((e) => shown.has(e.source.nodeId) && shown.has(e.target.nodeId))
  if (edges.length === 0) return null
  const routes = getRoutes(doc)
  const min = { x: Infinity, y: Infinity, z: Infinity }
  const max = { x: -Infinity, y: -Infinity, z: -Infinity }
  for (const edge of edges) {
    const route = routes.get(edge.id)
    // The drawn path rounds these corners off, so it stays inside them. A bent band of a Sankey leaves the two
    // ends of its line: it is wherever its line goes, and half its width to each side of that.
    const bent = route?.bow !== undefined
    const reach = bent ? (route.reach ?? 0) : 0
    for (const point of (bent ? route.samples : route?.points) ?? []) {
      min.x = Math.min(min.x, point.x - reach)
      min.y = Math.min(min.y, point.y)
      min.z = Math.min(min.z, point.z - reach)
      max.x = Math.max(max.x, point.x + reach)
      max.y = Math.max(max.y, point.y)
      max.z = Math.max(max.z, point.z + reach)
    }
  }
  return Number.isFinite(min.x) ? { min, max } : null
}

/** The angles of its full turn at which the line of a loop is asked where it lies, before its turns are looked for. */
const LOOP_ANGLES = 96

/** How often the stretch between two of those angles is halved toward a turn of the line: to a millionth of a degree. */
const TURN_HALVINGS = 24

/**
 * The angles at which a laid loop is asked for its box: evenly round its full turn and, wherever its line turns
 * back toward the west or the east, or toward the north or the south, between two of them, on both sides of that
 * turn. Which way the line runs is the layout's own answer (`ringRun`), for a ring and for a bent line alike, so
 * the box holds the farthest points of the line itself and not only those of the angles asked.
 */
function farAngles(laid: LaidHomeLoop): number[] {
  const step = (2 * Math.PI) / LOOP_ANGLES
  const angles: number[] = []
  let ran = { ...ringRun(laid, Math.PI) }
  for (let at = 0; at < LOOP_ANGLES; at++) {
    const from = Math.PI + at * step
    const runs = { ...ringRun(laid, from + step) }
    angles.push(from)
    for (const side of ['x', 'z'] as const) {
      if (ran[side] * runs[side] >= 0) continue
      let [before, after] = [from, from + step]
      for (let halving = 0; halving < TURN_HALVINGS; halving++) {
        const middle = (before + after) / 2
        if (ringRun(laid, middle)[side] * ran[side] > 0) before = middle
        else after = middle
      }
      angles.push(before, after)
    }
    ran = runs
  }
  return angles
}

const sameIds = (one: ReadonlySet<ID>, other: ReadonlySet<ID>): boolean => one.size === other.size && [...one].every((id) => other.has(id))

const loopsCache = new WeakMap<ArchDocument, { onStage: ReadonlySet<ID>; box: Box3 | null }>()

/**
 * The drawn loops as one box, or null when none is drawn. A loop may reach past the shapes it runs between (a
 * ring wider than its two shapes, a line bent to the shapes it passes), and a tight frame around the shapes alone
 * would cut it off. A loop counts as the stage lays it: among the shapes of the visible layers that are on the
 * stage (`shown`: what "show only" left there; null: all of them), where both its shapes are among them and
 * something of it is drawn. Its line is the one on the floor of the layer of its home, both of its halves: where
 * that line lies is asked of the layout. A loop with a number that is not finite adds nothing.
 *
 * Kept for the document object and those shapes: a view that follows its drawing asks at every frame, and the
 * same drawing with the same shapes is laid out once.
 */
export function loopsBox(doc: ArchDocument, shown: ReadonlySet<ID> | null = null): Box3 | null {
  const onStage = new Set(
    visibleNodes(doc)
      .filter((node) => !shown || shown.has(node.id))
      .map((node) => node.id),
  )
  const kept = loopsCache.get(doc)
  if (kept && sameIds(kept.onStage, onStage)) return kept.box
  const min = { x: Infinity, y: Infinity, z: Infinity }
  const max = { x: -Infinity, y: -Infinity, z: -Infinity }
  // The height of a layer is asked once for each layer: the answer walks every shape of the drawing.
  const floors = new Map<ID, number>()
  for (const laid of layoutHomeLoops(doc, { shown: onStage }).values()) {
    if (laid.unseen) continue
    const { layerId } = doc.nodes[laid.home]
    const y = floors.get(layerId) ?? layerElevation(doc, layerId)
    floors.set(layerId, y)
    const points = farAngles(laid).map((angle) => ringPoint(laid, angle))
    if (!points.every((point) => Number.isFinite(point.x + point.z + y))) continue
    min.y = Math.min(min.y, y)
    max.y = Math.max(max.y, y)
    for (const point of points) {
      min.x = Math.min(min.x, point.x)
      min.z = Math.min(min.z, point.z)
      max.x = Math.max(max.x, point.x)
      max.z = Math.max(max.z, point.z)
    }
  }
  const box = Number.isFinite(min.x) ? { min, max } : null
  loopsCache.set(doc, { onStage, box })
  return box
}

/**
 * The names that lie under the given shapes (pictures, people: `nameOnStage`), as one box on the planes those
 * shapes stand on, or null when none of them has its name underneath.
 */
export function captionsBox(doc: ArchDocument, nodes: readonly NodeItem[]): Box3 | null {
  const min = { x: Infinity, y: Infinity, z: Infinity }
  const max = { x: -Infinity, y: -Infinity, z: -Infinity }
  for (const node of nodes) {
    const name = nameOnStage(node)
    if (!name) continue
    const y = nodeBaseY(doc, node)
    min.y = Math.min(min.y, y)
    max.y = Math.max(max.y, y)
    for (const corner of name.corners) {
      min.x = Math.min(min.x, corner.x)
      max.x = Math.max(max.x, corner.x)
      min.z = Math.min(min.z, corner.z)
      max.z = Math.max(max.z, corner.z)
    }
  }
  return Number.isFinite(min.x) ? { min, max } : null
}

const captionCache = new WeakMap<ArchDocument, Box3 | null>()

/** `captionsBox` of everything visible, computed once per document object: a clip asks for it on every frame. */
function visibleCaptionsBox(doc: ArchDocument): Box3 | null {
  let box = captionCache.get(doc)
  if (box === undefined) {
    box = captionsBox(doc, visibleNodes(doc))
    captionCache.set(doc, box)
  }
  return box
}

/**
 * Whether names under shapes lie on the ground in a view: always in the 2D view (`spatial` false), and in the 3D
 * view unless the document has names facing the camera, which lifts them over their shapes.
 */
function captionsLieFlat(doc: ArchDocument, spatial: boolean): boolean {
  return !spatial || doc.settings.labelMode !== 'billboard'
}

/**
 * The box that holds the given shapes as they are drawn: their bounds and, where a name lies under its shape,
 * the name. A picture's name hangs below its footprint, and a frame around the footprints alone would leave the
 * names of the lowest row under the bars that float over the stage. `spatial`: the 3D view.
 */
export function shapesBox(doc: ArchDocument, ids: readonly ID[], spatial: boolean): Box3 {
  const box = contentBounds(doc, ids)
  if (!captionsLieFlat(doc, spatial)) return box
  const captions = captionsBox(
    doc,
    ids.map((id) => doc.nodes[id]).filter(Boolean),
  )
  return captions ? boxAround([box, captions]) : box
}

/** A box grown to hold the connectors and the loops that are drawn among the shapes on the stage: both may reach past the shapes they join. */
function withLines(box: Box3, doc: ArchDocument, shown: ReadonlySet<ID> | null = null): Box3 {
  const lines = [connectorsBox(doc, shown), loopsBox(doc, shown)].filter((one) => one !== null)
  return lines.length > 0 ? boxAround([box, ...lines]) : box
}

/** Everything visible as it is drawn, without the sheets of the layers and without their names. */
function drawnBox(doc: ArchDocument, spatial: boolean): Box3 {
  const parts = [contentBounds(doc), captionsLieFlat(doc, spatial) ? visibleCaptionsBox(doc) : null, wordsBox(doc)].filter((one) => one !== null)
  return withLines(boxAround(parts), doc)
}

/** The names of the layers on the page of a flat view that lays them apart (./sheets/rowNames.ts), and where the drawing begins that they stand left of. */
export interface NamesOfRows {
  names: readonly RowName[]
  left: number
}

const rowNamesCache = new WeakMap<ArchDocument, NamesOfRows | null>()
let lastNames: NamesOfRows | null = null

const sameNames = (a: NamesOfRows, b: NamesOfRows): boolean =>
  a.left === b.left && a.names.length === b.names.length && a.names.every(({ layer, text, middle }, at) => layer === b.names[at].layer && text === b.names[at].text && middle === b.names[at].middle)

/**
 * The names of the layers of a drawing as the flat view draws it, or null where the page names none. The same object
 * for as long as they say the same at the same places, however the drawing changes beside that. A connector's words
 * count for where the drawing begins: a name stands on nothing.
 */
export function namesOfRows(drawn: ArchDocument): NamesOfRows | null {
  if (!rowNamesOnPage(drawn)) return null
  let found = rowNamesCache.get(drawn)
  if (found !== undefined) return found
  const names = rowNames(drawn)
  found = null
  if (names.length > 0) {
    let left = drawnBox(drawn, false).min.x
    const routes = getRoutes(drawn)
    for (const edge of visibleEdges(drawn)) {
      const route = edge.label ? routes.get(edge.id) : undefined
      const words = route && labelBox(edge.label, route.labelAt, connectorTextSize(edge, drawn.settings))
      if (words) left = Math.min(left, words.minX)
    }
    found = { names, left }
    if (lastNames && sameNames(lastNames, found)) found = lastNames
    lastNames = found
  }
  rowNamesCache.set(drawn, found)
  return found
}

/**
 * What "fit" should frame: the given nodes, or everything visible (shapes with the names under them, the words
 * beside the bars of a Sankey, connectors and loops). `withSheets` says it is the 3D view: it adds the layer sheets with the reach of their
 * names past the south edge (past the north one when the view is `fromNorth`), which are part of the picture there
 * while either is on the stage: the sheets, the names, or both (./sheets/nameTabs.ts).
 *
 * `shown` is the "show only" set (docs/ARCHITECTURE.md §4.17), or null when everything is on the stage. While it
 * is set, "everything" is the shapes that are shown with the connectors and the loops between them: what is out
 * of sight does not count, and neither do the sheets, which are as large as the whole diagram.
 *
 * In the flat view with the layers laid apart their names are part of everything, `namesGrown` times their usual size.
 */
export function fitBox(
  doc: ArchDocument,
  ids: readonly ID[] | undefined,
  withSheets: boolean,
  shown: ReadonlySet<ID> | null = null,
  fromNorth = false,
  namesGrown = 1,
): Box3 {
  if (ids && ids.length > 0) return shapesBox(doc, ids, withSheets)
  if (shown) {
    const onStage = visibleNodes(doc).filter((n) => shown.has(n.id))
    if (onStage.length > 0) {
      const box = shapesBox(
        doc,
        onStage.map((n) => n.id),
        withSheets,
      )
      return withLines(box, doc, shown)
    }
  }
  const box = drawnBox(doc, withSheets)
  if (!withSheets) {
    const rows = namesOfRows(doc)
    const names = rows && rowNamesBox(rows.names, rows.left, namesGrown)
    return names ? boxAround([box, { min: { x: names.minX, y: box.min.y, z: names.minZ }, max: { x: names.maxX, y: box.min.y, z: names.maxZ } }]) : box
  }
  const sheets = stackOnStage(doc) ? sheetsBox(doc, fromNorth) : null
  return sheets ? boxAround([box, sheets]) : box
}

/** Kept by the box of the stack: another object for another document, and for the same one once its sheets are fitted another way. */
const clipCache = new WeakMap<Rect2, { corners: THREE.Vector3[]; reach: number }>()

/**
 * Corners of a generous box around everything the scene may draw (content, every layer's sheet, handles and
 * labels hovering nearby), plus `reach`: extra depth to keep on both sides of it. The camera's clip planes hug
 * this box, which is what keeps depth precision good from 2 % to 1600 % zoom.
 */
export function clipVolume(doc: ArchDocument): { corners: THREE.Vector3[]; reach: number } {
  const r = stackSheet(doc)
  let volume = clipCache.get(r)
  if (volume) return volume
  const elevations = doc.layers.map((l) => layerElevation(doc, l.id))
  // The names hang from the rims of the sheets, outside them and under them, wherever the camera is.
  const names = tabReach(doc)
  const sheets: Box3 = {
    min: { x: r.minX - names, y: Math.min(0, ...elevations) - names, z: r.minZ - names },
    max: { x: r.maxX + names, y: Math.max(0, ...elevations), z: r.maxZ + names },
  }
  const box = boxAround([contentBounds(doc), sheets])
  const size = Math.hypot(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z)
  volume = { corners: boxCorners(box), reach: 400 + size * 0.25 }
  clipCache.set(r, volume)
  return volume
}

/**
 * The band of heights that holds the diagram: from the lowest visible layer to the top of the tallest visible
 * shape. The camera's focus point is kept inside it so orbiting pivots on the diagram, not on empty air.
 *
 * Layers the camera has dived through (`ghosts`) do not count: the focus belongs on what is still solid.
 */
export function focusSlab(doc: ArchDocument, ghosts: ReadonlySet<ID> = NO_LAYERS): { min: number; max: number } {
  let solid = doc.layers.filter((l) => l.visible && !ghosts.has(l.id))
  if (solid.length === 0) solid = doc.layers.filter((l) => l.visible)
  if (solid.length === 0) return { min: 0, max: 0 }
  const ids = new Set(solid.map((l) => l.id))
  const elevations = solid.map((l) => layerElevation(doc, l.id))
  let min = Math.min(...elevations)
  let max = Math.max(...elevations)
  for (const node of Object.values(doc.nodes)) {
    if (!ids.has(node.layerId)) continue
    const base = nodeBaseY(doc, node)
    min = Math.min(min, base)
    max = Math.max(max, base + node.size.height)
  }
  return { min, max }
}

export interface ShadowVolume {
  /** Corners of the box that holds every shadow caster. */
  casters: THREE.Vector3[]
  /** Height of the lowest surface a shadow can land on. */
  floor: number
}

/** What the key light's shadow has to cover, or null when nothing visible can cast one. */
export function shadowVolume(doc: ArchDocument): ShadowVolume | null {
  if (visibleNodes(doc).length === 0) return null
  const content = contentBounds(doc)
  return { casters: boxCorners(content), floor: Math.min(content.min.y, ...visibleElevations(doc)) }
}

/* ---------------------------------------------------------------- picking */

/** Distance along a ray to an axis-aligned box given in the ray's own space, or null. Starts inside → null. */
function rayBox(
  origin: readonly [number, number, number],
  direction: readonly [number, number, number],
  min: readonly [number, number, number],
  max: readonly [number, number, number],
): number | null {
  let near = 0
  let far = Infinity
  for (let i = 0; i < 3; i++) {
    if (Math.abs(direction[i]) < 1e-12) {
      if (origin[i] < min[i] || origin[i] > max[i]) return null
      continue
    }
    const a = (min[i] - origin[i]) / direction[i]
    const b = (max[i] - origin[i]) / direction[i]
    near = Math.max(near, Math.min(a, b))
    far = Math.min(far, Math.max(a, b))
    if (near > far) return null
  }
  return near > 1e-6 ? near : null
}

function rayNode(doc: ArchDocument, node: NodeItem, origin: THREE.Vector3, direction: THREE.Vector3): number | null {
  const o = unrotateLocal(node, origin.x - node.position.x, origin.z - node.position.z)
  const d = unrotateLocal(node, direction.x, direction.z)
  const hw = node.size.width / 2
  const hd = node.size.depth / 2
  return rayBox(
    [o.x, origin.y - nodeBaseY(doc, node), o.z],
    [d.x, direction.y, d.z],
    [-hw, 0, -hd],
    [hw, Math.max(node.size.height, 1), hd],
  )
}

/**
 * The nearest visible shape a ray passes through (by bounding box) that is on the stage and not on a ghosted
 * layer, with the distance along the ray, or null. What the pointer is "over", as far as the camera is
 * concerned: wheel zoom heads for it, and a zoom-in that starts on it is aimed at its layer (§4.9, rule 4).
 */
export function pickNode(
  doc: ArchDocument,
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  ghosts: ReadonlySet<ID> = NO_LAYERS,
  shown: ReadonlySet<ID> | null = null,
): { node: NodeItem; distance: number } | null {
  let best: { node: NodeItem; distance: number } | null = null
  for (const node of visibleNodes(doc)) {
    if (ghosts.has(node.layerId) || (shown && !shown.has(node.id))) continue
    const t = rayNode(doc, node, origin, direction)
    if (t !== null && (best === null || t < best.distance)) best = { node, distance: t }
  }
  return best
}

export interface PickOptions {
  /** The layer new content goes on: with nothing else to go by, empty space is taken to be its plane. */
  activeLayerId: ID
  /** Layers the camera has dived through (docs/ARCHITECTURE.md §4.9): see-through, and nothing on them is picked. */
  ghosts?: ReadonlySet<ID>
  /** Diving is on: layers fade as the camera closes in on them, and zooming has to be able to pass through. */
  dive?: boolean
  /** The "show only" set (§4.17), or null: shapes that are out of sight are not picked either. */
  shown?: ReadonlySet<ID> | null
}

/** Whether a layer fades when the camera dives through it: only one with another visible layer underneath does. */
function canFade(doc: ArchDocument, layerId: ID): boolean {
  if (doc.settings.layerSpacing <= 0) return false
  let below = 0
  for (const layer of doc.layers) {
    if (layer.id === layerId) return layer.visible && below > 0
    if (layer.visible) below++
  }
  return false
}

/**
 * How far along a ray the diagram is: the nearest visible shape it passes through (by bounding box), otherwise
 * a layer's plane. Null when the ray meets neither. Used to zoom toward, and to pan by, what is actually under
 * the pointer.
 *
 * While diving, this is what carries the camera all the way down a stack:
 * - a layer that has turned to a ghost is skipped altogether, so the next zoom step heads for the layer below;
 * - empty space is the highest sheet under the pointer that is still solid;
 * - a shape on a layer that can fade stands for its layer's plane rather than for its own surface. Closing in on
 *   the top of a tall shape would otherwise stop the camera short of the height at which its layer lets go.
 */
export function pickDistance(doc: ArchDocument, origin: THREE.Vector3, direction: THREE.Vector3, opts: PickOptions): number | null {
  const ghosts = opts.ghosts ?? NO_LAYERS
  const toLayer = (id: ID) => (layerElevation(doc, id) - origin.y) / direction.y
  const level = Math.abs(direction.y) < 1e-9

  const picked = pickNode(doc, origin, direction, ghosts, opts.shown ?? null)
  let best: number | null = picked?.distance ?? null
  const hit: NodeItem | null = picked?.node ?? null
  if (best !== null && hit) {
    if (opts.dive && !level && canFade(doc, hit.layerId)) {
      const plane = toLayer(hit.layerId)
      // Only when the plane lies beyond the shape: seen from underneath, the shape is what is in the way.
      if (plane > best) return plane
    }
    return best
  }
  if (level) return null

  if (opts.dive) {
    // The first solid sheet the ray passes through.
    for (const layer of doc.layers) {
      if (!layer.visible || ghosts.has(layer.id)) continue
      const t = toLayer(layer.id)
      if (t <= 1e-6 || (best !== null && t >= best)) continue
      const x = origin.x + direction.x * t
      const z = origin.z + direction.z * t
      const rect = layerSheet(doc, layer.id)
      if (x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ) best = t
    }
    if (best !== null) return best
  }
  const active = doc.layers.find((l) => l.id === opts.activeLayerId)
  if (!active?.visible || ghosts.has(active.id)) return null
  const t = toLayer(active.id)
  return t > 1e-6 ? t : null
}
