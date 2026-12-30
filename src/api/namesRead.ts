import { unreadOn } from '../look/reads'
import type { Unread } from '../look/reads'
import { backgroundOf, canvasOf, settingsInside } from '../model/backgroundOf'
import { edgeTextColors, inkFor, isHexColor, labelOnBackground, mix } from '../model/colors'
import { flattenToRoot } from '../model/diagrams'
import { canvasRun, shapeFillRun } from '../model/fillRun'
import type { RunInSeat } from '../model/fillRun'
import { footprintBounds, pointInFootprint } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { canvasPictureFill, shapeFacePicture } from '../model/pictureFill'
import { readSankeys } from '../model/sankey'
import { markPatch } from '../model/shapeColours'
import type { ArchDocument, Color, EdgeItem, ID, NodeItem } from '../model/types'
import { zoneStrengths } from '../model/zoneStrengths'
import { titleOnTab } from '../model/zoneWords'
import { STEPS_OF_A_ZONE } from './checkBound'
import type { CheckSteps } from './checkBound'
import { show, showWhole } from './fields'

/**
 * The names of a diagram that cannot be read in the colour that somebody gave them: of a shape in its `textColor`,
 * of a connector's label in its own. A name in the automatic colour is never one: the app chose that for what the
 * name stands on. Judged in the flat view, as the check is.
 *
 * WHAT A NAME STANDS ON: the fill of its shape for a name on its face; the plate for the label of a connector; the
 * canvas for a name beside its shape, a text and the title of a zone, with the floors of the zones that lie there.
 * NOT JUDGED, since what is under the words is not one colour that is known here: a name on artwork or on a body of
 * parts, on a picture, on a see-through fill, on the tab of a zone and beside a bar of a Sankey; a name beside its
 * shape on a canvas that is a picture, on a layer whose sheet is solid in 3D, or over another shape; and a label
 * with no plate.
 */

export interface UnreadShape extends Unread {
  shape: NodeItem
  ink: Color
}

export interface UnreadConnector extends Unread {
  connector: EdgeItem
  ink: Color
}

export type UnreadName = UnreadShape | UnreadConnector

type Grounds = [Color, ...Color[]]

/** The two ends of a run and its middle. */
const groundsOfRun = (run: RunInSeat | undefined, middle: Color): Grounds => (run ? [middle, ...run.stops.map((stop) => stop.color)] : [middle])

/** What the name on the face of a shape stands on; null where that is not known. */
function faceGrounds(doc: ArchDocument, node: NodeItem): Grounds | null {
  if (node.kind === 'art' || node.style.opacity < 1 || !isHexColor(node.style.fill) || shapeFacePicture(doc, node)) return null
  return groundsOfRun(shapeFillRun(node), node.style.fill)
}

/** Where a name lies that is not on the face of its shape: a text on its own room, a title in its zone, a name under its shape. */
function placeOfName(node: NodeItem): Rect2 {
  const r = footprintBounds(node)
  return node.kind === 'text' || node.kind === 'zone' ? r : { ...r, minZ: r.maxZ, maxZ: r.maxZ + node.style.fontSize * 1.6 }
}

const meets = (a: Rect2, b: Rect2): boolean => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ

const areaOf = ({ size }: NodeItem): number => size.width * size.depth

/**
 * The names of the shapes and the connectors of the open diagram of `doc` that cannot be read, one by one: `steps`
 * count the walks over its shapes and may end them.
 * @throws CheckStopped where the steps are spent; those found until then were handed out.
 */
export function* unreadNames(doc: ArchDocument, steps: Pick<CheckSteps, 'take'>): Generator<UnreadName> {
  const background = backgroundOf(doc)
  if (!isHexColor(background)) return
  const settings = canvasOf(doc)
  const canvas = canvasPictureFill(doc, settings) ? null : groundsOfRun(canvasRun(settings), background)
  const shown = new Map(doc.layers.flatMap((layer) => (layer.visible ? [[layer.id, layer] as const] : [])))
  const sankeys = readSankeys(doc)
  const all = Object.values(doc.nodes)
  const nodes = all.filter((node) => shown.has(node.layerId))
  const zones = nodes.filter((node) => node.kind === 'zone').sort((a, b) => areaOf(b) - areaOf(a))

  /** What a name beside its shape stands on, once it does not read on the canvas alone: each floor that lies there too; null where another shape does. */
  const groundsBeside = (node: NodeItem, onCanvas: Grounds): Grounds | null => {
    steps.take(STEPS_OF_A_ZONE * nodes.length)
    const place = placeOfName(node)
    if (node.kind !== 'zone' && nodes.some((other) => other !== node && other.kind !== 'zone' && other.kind !== 'text' && meets(place, footprintBounds(other)))) return null
    const floors: Color[] = []
    let under = background
    for (const zone of zones) {
      if (zone !== node && !pointInFootprint(zone, node.position)) continue
      if (!isHexColor(zone.style.fill) || shapeFacePicture(doc, zone)) return null
      under = mix(under, zone.style.fill, zoneStrengths(zone.kind, zone.style).floor)
      floors.push(under)
    }
    return [...onCanvas, ...floors]
  }

  const shapeUnread = (node: NodeItem): UnreadShape | null => {
    const ink = node.style.textColor
    if (ink === 'auto' || !isHexColor(ink) || node.label.trim() === '' || !shown.has(node.layerId) || sankeys.sankeyOfBar(node.id)) return null
    const beside = labelOnBackground(node)
    if (beside && ((shown.get(node.layerId)?.solid ?? 0) > 0 || titleOnTab(node.kind, node.style))) return null
    const first = beside ? canvas : faceGrounds(doc, node)
    const automatic = inkFor(beside ? background : node.style.fill)
    if (first === null || !unreadOn(ink, first, automatic)) return null
    const grounds = beside ? groundsBeside(node, first) : first
    const unread = grounds && unreadOn(ink, grounds, automatic)
    return unread && { shape: node, ink, ...unread }
  }

  const labelUnread = (edge: EdgeItem): UnreadConnector | null => {
    const ends = [doc.nodes[edge.source.nodeId], doc.nodes[edge.target.nodeId]]
    if (edge.style.textColor === undefined || edge.label.trim() === '' || sankeys.isBand(edge) || ends.some((end) => !end || !shown.has(end.layerId))) return null
    const { text, plate, noPlate } = edgeTextColors(edge, background)
    if (noPlate || !isHexColor(edge.style.textColor) || !isHexColor(plate)) return null
    const unread = unreadOn(text, [plate], edgeTextColors(inInk(edge, inkFor(plate)), background).text)
    return unread && { connector: edge, ink: text, ...unread }
  }

  for (const node of all) {
    const name = shapeUnread(node)
    if (name) yield name
  }
  for (const edge of Object.values(doc.edges)) {
    const name = labelUnread(edge)
    if (name) yield name
  }
}

const inInk = (edge: EdgeItem, textColor: Color | undefined): EdgeItem => ({ ...edge, style: { ...edge.style, textColor } })

/** What gives names a colour that reads. */
export type InkOperation =
  | { op: 'updateShape'; diagram?: ID; shape: ID; style: { textColor: 'auto' } }
  | { op: 'updateShape'; diagram?: ID; shapes: ID[]; style: { textColor: 'auto' } }
  | { op: 'updateConnector'; diagram?: ID; connector: ID; style: { textColor: Color | null } }

const ofShape = (shape: ID, diagram: ID | undefined): InkOperation => ({ op: 'updateShape', ...inside(diagram), shape, style: { textColor: 'auto' } })

/** The operation that gives several shapes of one diagram the ink that the app chooses. */
export const inkOfShapes = (shapes: ID[], diagram: ID | undefined): InkOperation => ({ op: 'updateShape', ...inside(diagram), shapes, style: { textColor: 'auto' } })

/** The label goes back to the colour of its line; where that does not read on the plate either, it is given the ink that does. */
function ofConnector(edge: EdgeItem, background: Color, diagram: ID | undefined): InkOperation {
  const { plate } = edgeTextColors(edge, background)
  const ink = inkFor(plate)
  const inkOf = (textColor: Color | undefined): Color => edgeTextColors(inInk(edge, textColor), background).text
  const lineReads = unreadOn(inkOf(undefined), [plate], inkOf(ink)) === null
  return { op: 'updateConnector', ...inside(diagram), connector: edge.id, style: { textColor: lineReads ? null : ink } }
}

const inside = (diagram: ID | undefined): { diagram?: ID } => (diagram === undefined ? {} : { diagram })

/** The operation that gives a name the ink that the app chooses. */
export const inkOperation = (name: UnreadName, background: Color, diagram: ID | undefined): InkOperation =>
  'shape' in name ? ofShape(name.shape.id, diagram) : ofConnector(name.connector, background, diagram)

/** The same operation for a finding of the check, which holds the name by its id. */
export function inkOfFinding(doc: ArchDocument, { shapes, connectors, diagram }: { shapes: readonly ID[]; connectors: readonly ID[]; diagram?: ID }): InkOperation {
  if (shapes.length > 0) return ofShape(shapes[0], diagram)
  const flat = flattenToRoot(doc)
  const sub = diagram === undefined ? undefined : flat.diagrams?.[diagram]
  return ofConnector((sub ?? flat).edges[connectors[0]], settingsInside(flat.settings, sub).background, diagram)
}

/** One decimal, downward: a contrast that falls short never reads as the least that it needs. */
const tenths = (contrast: number): string => (Math.floor(contrast * 10) / 10).toFixed(1)
const leastSaid = (least: number): string => (Number.isInteger(least) ? String(least) : (Math.ceil(least * 10) / 10).toFixed(1))

/** Which name it is and what it falls short of. */
export function unreadSaid(name: UnreadName): string {
  const whose = 'shape' in name ? `The name of ${show(name.shape.label.trim())} (${name.shape.id})` : `The label ${show(name.connector.label.trim())} of connector ${name.connector.id}`
  return `${whose} cannot be read: ${name.ink} on ${name.on} (contrast ${tenths(name.contrast)}; ${leastSaid(name.least)} is the least).`
}

/** True for a shape that is a picture with its name outside it: there the colour of the name is easily taken for that of the picture. */
const isPictureWithNameOutside = (node: NodeItem): boolean => (node.kind === 'art' || node.kind === 'image') && labelOnBackground(node)

/** The whole sentence of a name that cannot be read, with the operation that cures it. `more`: what is said of others with it, and the operation that cures them all. */
export function unreadFound(name: UnreadName, background: Color, diagram: ID | undefined, more?: { said: string; operation: InkOperation }): string {
  const outside = 'shape' in name && isPictureWithNameOutside(name.shape)
  const operation = more?.operation ?? inkOperation(name, background, diagram)
  const lets = operation.op === 'updateConnector' && operation.style.textColor !== null ? 'Give it an ink that reads there' : 'Let the app choose'
  return [
    unreadSaid(name),
    ...(outside ? ['It stands beside its tile, not on it.'] : []),
    ...(more ? [more.said] : []),
    `${lets}: ${inkWritten(operation)}.`,
    ...(outside && markPatch(name.shape, 'auto') ? ['The colour of the sign ON the tile is "markColor".'] : []),
  ].join(' ')
}

/** An operation with a style, as it is to be typed. */
export function inkWritten({ style, ...rest }: InkOperation): string {
  const fields = Object.entries(rest).map(([field, value]) => `"${field}": ${typeof value === 'string' ? showWhole(value) : `[${value.map(showWhole).join(', ')}]`}`)
  return `{ ${fields.join(', ')}, "style": { "textColor": ${JSON.stringify(style.textColor)} } }`
}
