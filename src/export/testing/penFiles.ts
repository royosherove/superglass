import { dashesRound } from '../../freehand/dashes'
import { FREEHAND_FULL, freehandLoad, freehandPlan, freehandSet } from '../../freehand/on'
import { freehandOutline } from '../../freehand/outline'
import { strokesOf } from '../../freehand/pieces'
import { exactRoutes } from '../../geometry/routing'
import { bodyOutlines } from '../../geometry/shapes3d'
import { ZONE_WALLS_USUAL } from '../../geometry/zoneWall'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { radiusDrawn } from '../../model/radiusWord'
import type { ArchDocument, EdgeItem, NodeItem, ShapeDash, ShapeKind } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { headsByHand, linePasses, linePieces } from '../../scene/edges/byHand'
import { layoutEdge } from '../../scene/edges/layout'
import { outlinePasses, zoneDashesByHand } from '../../scene/nodes/freehandLine'
import { buildFlatDiagram } from '../flat/build'
import { isFillLines } from '../flat/freehand'
import type { FlatPart } from '../flat/types'
import { renderSvg } from '../svg'

/**
 * Drawings as a file brings them, for the rows that hold what the pen adds to a whole drawing: each is written
 * and read back by the reader, so it is a drawing that a file can hold, and it says the set by hand itself.
 */

/** A set whose lines are exact, to hold a drawing by hand against. */
export const EXACT_SET = 'classic'

/** The drawing under another icon set: the same shapes and connectors. */
export function underSet(doc: ArchDocument, shapeTheme: string): ArchDocument {
  return { ...doc, settings: { ...doc.settings, shapeTheme } }
}

function asRead(shapes: readonly NodeItem[], connectors: readonly EdgeItem[] = []): ArchDocument {
  const doc = createDocument('Lines')
  doc.settings.shapeTheme = freehandSet() ?? EXACT_SET
  for (const shape of shapes) doc.nodes[shape.id] = { ...shape, layerId: doc.layers[0].id }
  for (const connector of connectors) doc.edges[connector.id] = connector
  return parseDocument(serializeDocument(doc, { compact: true })).doc
}

function shapeAt(id: string, kind: ShapeKind, x: number, z: number): NodeItem {
  const shape = createNode({ id, kind, layerId: 'any', label: id })
  return { ...shape, position: { ...shape.position, x, z } }
}

/** A shape of a drawing of these rows: its kind, its place and its size as seen from above. */
export interface PlacedShape {
  id: string
  kind: ShapeKind
  x: number
  z: number
  width: number
  depth: number
}

/** Those shapes with so many connectors from the first to the second, each routed that way, over those waypoints and with those heads where `more` says them. */
export function drawingOf(shapes: readonly PlacedShape[], connectors: number, routing: EdgeItem['routing'], more: Pick<Parameters<typeof createEdge>[0], 'waypoints' | 'style'> = {}): ArchDocument {
  return asRead(
    shapes.map(({ id, kind, x, z, width, depth }) => {
      const shape = shapeAt(id, kind, x, z)
      return { ...shape, size: { ...shape.size, width, depth } }
    }),
    Array.from({ length: connectors }, (_, i) => createEdge({ id: `e${i}`, source: shapes[0].id, target: shapes[1].id, routing, ...more })),
  )
}

/** So many straight connectors between two boxes that stand `apart` from each other, along x or on the diagonal. */
export function farConnectors(connectors: number, apart: number, diagonal = false): ArchDocument {
  const ends = [shapeAt('s0', 'box', -apart / 2, diagonal ? -apart / 2 : 0), shapeAt('s1', 'box', apart / 2, diagonal ? apart / 2 : 0)]
  return asRead(
    ends,
    Array.from({ length: connectors }, (_, i) => createEdge({ id: `e${i}`, source: `s${i % 2}`, target: `s${(i + 1) % 2}`, routing: 'straight' })),
  )
}

/** So many shapes of one kind and one size in rows of a hundred, each clear of the next; with `dash`, as a zone says it. */
export function manyShapes(count: number, kind: ShapeKind, side: number, dash?: ShapeDash): ArchDocument {
  return asRead(
    Array.from({ length: count }, (_, i) => {
      const shape = shapeAt(`s${i}`, kind, (i % 100) * side * 1.5, Math.floor(i / 100) * side * 1.5)
      return { ...shape, size: { ...shape.size, width: side, depth: side }, style: { ...shape.style, ...(dash && { dash }) } }
    }),
  )
}

/** A name on every shape of a drawing: its words, the size of its letters and the degrees that the shape is turned by. */
export interface NameOnShape {
  name: string
  textSize: number
  turn: number
}

/** So many shapes of one kind and one size, all at one place: bare, or each named and turned as `named` says. */
export function shapesAtOnePlace(count: number, kind: ShapeKind, side: number, named?: NameOnShape): ArchDocument {
  return asRead(
    Array.from({ length: count }, (_, i) => {
      const shape = createNode({ id: `s${i}`, kind, layerId: 'any', label: named?.name ?? '' })
      return { ...shape, size: { ...shape.size, width: side, depth: side }, ...(named && { rotation: named.turn, style: { ...shape.style, fontSize: named.textSize } }) }
    }),
  )
}

/** How many shapes like the one of a drawing the plan fills with lines: the whole budget by what one weighs with its fill lines. */
export function mostWithFillLines(one: ArchDocument): number {
  const load = freehandLoad(one)
  return Math.floor(FREEHAND_FULL / (load.all + load.fills))
}

/** Whether the plan of a drawing lays lines over the fills of its shapes. */
export function fillsGetLines(doc: ArchDocument): boolean {
  return freehandPlan(doc.settings, freehandLoad(doc))?.hatch === true
}

/** The fill parts of a drawing as the flat drawing lays them: one for every shape whose fill has lines. */
export function fillParts(doc: ArchDocument): FlatPart[] {
  return buildFlatDiagram(doc).layers.flatMap((layer) => layer.shapes.flatMap((shape) => shape.parts.filter(isFillLines)))
}

/** How many letters the SVG of a drawing has. */
export function lettersOf(doc: ArchDocument): number {
  return renderSvg(doc).svg.length
}

/** Whether the SVG of a drawing is, to the letter, the SVG of the same drawing under a set of exact lines. */
export function isExactSvg(doc: ArchDocument): boolean {
  return renderSvg(doc).svg === renderSvg(underSet(doc, EXACT_SET)).svg
}

/** How many points the lines of all connectors of a drawing have on the stage, as the stage lays them. */
export function connectorPoints(doc: ArchDocument): number {
  const routes = exactRoutes(doc)
  const byHand = linePasses(doc)
  const pen = byHand ? { byHand, openHeads: headsByHand(doc) } : null
  let points = 0
  for (const connector of Object.values(doc.edges)) {
    const route = routes.get(connector.id)
    if (route) points += layoutEdge(route, connector.style, { sheets: [0], label: null, ...(pen && { ...pen, pieces: linePieces(doc, connector.id) }) }).segments.length
  }
  return points
}

/** How many points the lines by hand round all shapes of a drawing have on the stage, before they are made ribbons. */
export function outlinePoints(doc: ArchDocument): number {
  let points = 0
  for (const shape of Object.values(doc.nodes)) {
    const dash = shape.kind === 'zone' ? shape.style.dash : undefined
    const passes = outlinePasses(doc, shape.kind, dash)
    if (passes === 0) continue
    const whole = strokesOf(freehandOutline(shape.id, bodyOutlines(shape.kind, shape.size.width, shape.size.depth, radiusDrawn(shape.kind, shape.size, shape.style)), passes))
    const dashes = dash && zoneDashesByHand(shape.size, shape.style.strokeWidth, ZONE_WALLS_USUAL, dash)
    for (const stroke of dashes ? dashesRound(whole, dashes.ink, dashes.gap, dashes.wide) : whole) points += stroke.length / 2
  }
  return points
}
