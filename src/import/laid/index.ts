import { layoutDiagram, pastAFile, ZonesTooDeep } from '../../api/layout'
import type { LayoutOptions } from '../../api/layout'
import { conceptById, createDocument, createEdge, createLayer, createNode, KINDS, nodeLabelPlacement } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { DEFAULT_FACTORY_DOC } from '../../model/factory'
import { footprintBounds } from '../../model/geometry'
import { cleanText, cutTo } from '../../model/line'
import { ownCopy } from '../../model/ownCopy'
import type { ArchDocument, EdgeItem, EdgeStyle, ID, Layer, NodeItem } from '../../model/types'
import { drawingNameOf } from '../drawingName'
import { labelSigns } from '../labelSigns'
import { IMPORT_LIMITS } from '../limits'
import type { LaidAs, LeftOut, Refused } from '../result'
import type { Drawn, End, Side, Sign } from './drawn'
import { LAID_LIMITS } from './limits'
import { seated } from './seat'
import { laidSize } from './sizes'

export type { Drawn, End, Side, Sign }

/** What of the look of a line a drawing may say: nothing else of a style is carried. */
const LINE_LOOKS = ['arrowStart', 'arrowEnd', 'dash', 'width'] as const satisfies ReadonlyArray<keyof EdgeStyle>

/** The outline of each small sign, in the units of the model: a dot has none, and round a ringed dot it is wide enough to read as a ring. */
const SIGN_OUTLINES: Readonly<Record<Sign, number>> = { dot: 0, ringedDot: 7 }

/** The outline of a sign, asked by a key of the table's own: a sign that is neither of the two is the plain dot. */
const outlineOf = (sign: Sign): number => (Object.hasOwn(SIGN_OUTLINES, sign) ? SIGN_OUTLINES[sign] : SIGN_OUTLINES.dot)

/** The way that each side of a shape faces on the ground: east is along x and south along z. */
const SIDE_FACES: Readonly<Record<Side, { x: number; z: number }>> = { n: { x: 0, z: -1 }, s: { x: 0, z: 1 }, e: { x: 1, z: 0 }, w: { x: -1, z: 0 } }

/** The side that an end names, asked by a key of the table's own: a value that is none of the four is no side. */
const sideOf = (side: unknown): Side | undefined => (typeof side === 'string' && Object.hasOwn(SIDE_FACES, side) ? (side as Side) : undefined)

/** Leaves the side of an end to the app where it names one and the middle of the other end does not lie that way further than across; true where it did. */
function leftToTheApp(doc: ArchDocument, end: EdgeItem['source'], other: EdgeItem['source']): boolean {
  const side = sideOf(end.side)
  if (!side) return false
  const [own, far] = [footprintBounds(doc.nodes[end.nodeId]), footprintBounds(doc.nodes[other.nodeId])]
  const [x, z] = [(far.minX + far.maxX - own.minX - own.maxX) / 2, (far.minZ + far.maxZ - own.minZ - own.maxZ) / 2]
  const faces = SIDE_FACES[side]
  if (x * faces.x + z * faces.z > Math.abs(x * faces.z - z * faces.x)) return false
  end.side = 'auto'
  return true
}

/** The empty diagram that the drawing of a file starts from: named after the file, with one layer. */
export function drawingOfFile(fileName: string): { doc: ArchDocument; layer: Layer } {
  const doc = createDocument(drawingNameOf(fileName))
  const layer = createLayer('Layer 1', 0, 'l1')
  doc.layers = [layer]
  doc.groundLayerId = layer.id
  doc.factory = { scenarios: [], kinds: [], office: { ...DEFAULT_FACTORY_DOC.office }, kept: [] }
  return { doc, layer }
}

const placeIn = (value: unknown, below: number): boolean => Number.isInteger(value) && (value as number) >= 0 && (value as number) < below

/** The concept that a shape or a zone of a drawing names: none where it names none, null where what it names is no concept of the app. */
function conceptNamed({ concept }: { concept?: string }): ConceptSpec | null | undefined {
  if (concept === undefined) return undefined
  return (typeof concept === 'string' ? conceptById(concept) : undefined) ?? null
}

/** True where a shape or a zone names a concept that it cannot be: a word that is no concept, a zone for a shape, a shape for a zone. */
function namesNoSuchConcept(drawn: Drawn): boolean {
  const zoneOrNone = (item: { concept?: string }): boolean => (conceptNamed(item)?.kind ?? 'zone') === 'zone'
  return drawn.shapes.some((shape) => conceptNamed(shape) !== undefined && zoneOrNone(shape)) || drawn.zones.some((zone) => conceptNamed(zone) === null || !zoneOrNone(zone))
}

/**
 * Why a drawing is not laid out, asked before anything is made of it: more shapes and zones together, or more
 * connectors, than are laid out; a zone that names itself, a later zone or none of the list, a shape that names
 * no zone of the list or is a zone by its kind, and an end of a connector that names nothing (never followed);
 * a shape or a zone that names a concept that it cannot be;
 * zones deeper in one another than a diagram keeps (a reader merges the deeper ones before it asks).
 */
function refusal(drawn: Drawn): Refused | null {
  const most = IMPORT_LIMITS.laidOfEach
  const shapes = drawn.shapes.length + drawn.zones.length
  if (shapes > most || drawn.connectors.length > most) return { kind: 'tooMany', shapes, connectors: drawn.connectors.length, most }
  // Every zone names an earlier one, so one walk from the first says how deep each stands.
  const deep: number[] = []
  for (const [at, zone] of drawn.zones.entries()) {
    if (zone.zone !== undefined && !placeIn(zone.zone, at)) return { kind: 'damaged' }
    deep.push(zone.zone === undefined ? 1 : deep[zone.zone] + 1)
  }
  const named = (end: End): boolean => ('shape' in end ? placeIn(end.shape, drawn.shapes.length) : placeIn(end.zone, drawn.zones.length))
  if (drawn.shapes.some((shape) => shape.kind === 'zone' || (shape.zone !== undefined && !placeIn(shape.zone, drawn.zones.length)))) return { kind: 'damaged' }
  if (drawn.connectors.some(({ from, to }) => !named(from) || !named(to))) return { kind: 'damaged' }
  if (namesNoSuchConcept(drawn)) return { kind: 'damaged' }
  if (deep.some((zones) => zones > IMPORT_LIMITS.zonesDeep)) return { kind: 'tooDeep' }
  return null
}

/** Where every shape and zone of a document stands, and how large each is. */
type Standing = ReadonlyMap<ID, Pick<NodeItem, 'position' | 'size'>>

const standingOf = (doc: ArchDocument): Standing => new Map(Object.values(doc.nodes).map((node) => [node.id, { position: { ...node.position }, size: { ...node.size } }]))

function stand(doc: ArchDocument, at: Standing): void {
  for (const node of Object.values(doc.nodes)) {
    const { position, size } = at.get(node.id) as Pick<NodeItem, 'position' | 'size'>
    node.position = { ...position }
    node.size = { ...size }
  }
}

/** True where every shape stands where a file can hold it and every zone is no larger than a side may be. */
function fitsAFile(doc: ArchDocument): boolean {
  const { shapes, zones } = pastAFile(Object.values(doc.nodes))
  return shapes + zones === 0
}

/** The longer side of the outline round everything of a document. */
function longerSide(doc: ArchDocument): number {
  let [minX, maxX, minZ, maxZ] = [0, 0, 0, 0]
  for (const [nth, node] of Object.values(doc.nodes).entries()) {
    const own = footprintBounds(node)
    minX = nth === 0 ? own.minX : Math.min(minX, own.minX)
    maxX = nth === 0 ? own.maxX : Math.max(maxX, own.maxX)
    minZ = nth === 0 ? own.minZ : Math.min(minZ, own.minZ)
    maxZ = nth === 0 ? own.maxZ : Math.max(maxZ, own.maxZ)
  }
  return Math.max(maxX - minX, maxZ - minZ)
}

/**
 * How far the name under each shape reaches past it, measured once for all arrangements, in the order given until
 * `LAID_LIMITS.nameCharactersInAll` are measured: a later name has the gap alone.
 */
function namesUnder(doc: ArchDocument, nameReach: NonNullable<LaidAs['nameReach']>): ReadonlyMap<ID, number> {
  let room: number = LAID_LIMITS.nameCharactersInAll
  const reach = new Map<ID, number>()
  for (const node of Object.values(doc.nodes)) {
    if (nodeLabelPlacement(node) !== 'below') continue
    room -= node.label.length
    if (room < 0) break
    reach.set(node.id, nameReach(node))
  }
  return reach
}

/**
 * The diagram of a drawing whose file says no places (Mermaid, DOT, PlantUML, D2): named as the file without its
 * ending, on one layer, in the app's own colours, with ids of its own in the order given (`n1`, `z1`, `e1`).
 * A shape or a zone that names a concept is that shape of its pack, in
 * its plain outline whatever the icon set. Every shape gets its size here (`laidSize`), is seated in its zone
 * (`seated`), and the whole drawing is laid out once by the layout of the app, along `direction`, with room for the
 * names that are written under shapes where `nameReach` is handed (`namesUnder`). Where that flow
 * does not fit a file (one zone longer than a side may be) or is longer than `LAID_LIMITS.longestFlow`, the
 * drawing is laid out in equal cells too, from the same first places: of two that fit a file the shorter by its
 * longer side is kept. A drawing that fits neither way with the room for its names is laid out without it, and one
 * that does not fit then either is refused as too wide. A drawing that stands along its connectors is then made clearer
 * where `clearer` is handed; an end that keeps the side that the file names is not turned. A label longer than a diagram
 * keeps is cut.
 *
 * `leftOut`: what the app does not take of the drawing: the labels that were cut (`notRead`), and the connectors that named a side
 * which the laid drawing does not agree with (`layoutHints`): such an end is left to the app, so that no side sends a connector
 * round its own shape. A connector may end on a zone.
 */
export function laidOut(fileName: string, drawn: Drawn, { nameReach, clearer }: LaidAs = {}): { doc: ArchDocument; leftOut: LeftOut[] } | { refused: Refused } {
  const refused = refusal(drawn)
  if (refused) return { refused }

  const { doc, layer } = drawingOfFile(fileName)

  // Every label is cleaned as a label of the model is and cut at a whole letter: to what a diagram keeps of one, and
  // to what it keeps of all the labels of a file together, shapes first: a later one is empty. Each cut is counted.
  let room: number = IMPORT_LIMITS.labelCharactersInAll
  let cut = 0
  const labelOf = (text: string): string => {
    const clean = cleanText(labelSigns(text), 'label')
    const kept = cutTo(clean, Math.min(IMPORT_LIMITS.labelCharacters, room))
    if (kept.length < clean.length) cut += 1
    room -= kept.length
    return kept
  }
  const concepts = drawn.shapes.map(conceptNamed)
  const shapes = drawn.shapes.map(({ kind, label }, nth) => ({ kind: concepts[nth]?.kind ?? kind, label: labelOf(label) }))
  const sizes = shapes.map(({ kind, label }, nth) => (drawn.shapes[nth].sign ? KINDS[kind].minSize : laidSize(kind, label, concepts[nth]?.size)))
  const seats = seated(drawn, sizes, doc.settings.gridSize)
  shapes.forEach(({ kind, label }, nth) => {
    const id = `n${nth + 1}`
    const { sign } = drawn.shapes[nth]
    doc.nodes[id] = createNode({ id, layerId: layer.id, kind, label, ...seats.shapes[nth], size: sizes[nth], concept: concepts[nth]?.id, ...(sign && { style: { strokeWidth: outlineOf(sign) } }) })
  })
  drawn.zones.forEach(({ label, concept }, nth) => {
    const id = `z${nth + 1}`
    doc.nodes[id] = createNode({ id, layerId: layer.id, kind: 'zone', label: labelOf(label), ...seats.zones[nth].at, size: seats.zones[nth].size, concept })
  })
  const idOf = (end: End): string => ('shape' in end ? `n${end.shape + 1}` : `z${end.zone + 1}`)
  drawn.connectors.forEach(({ from, to, label = '', style = {}, fromSide, toSide }, nth) => {
    const id = `e${nth + 1}`
    const looks = Object.fromEntries(LINE_LOOKS.filter((look) => style[look] !== undefined).map((look) => [look, style[look]]))
    doc.edges[id] = createEdge({ id, source: idOf(from), target: idOf(to), label: labelOf(label), style: looks, sourceSide: sideOf(fromSide), targetSide: sideOf(toSide) })
  })

  const seatedAt = standingOf(doc)
  const optionsWith = (names: ReadonlyMap<ID, number>): LayoutOptions => ({ layerIds: [layer.id], grid: doc.settings.gridSize, direction: drawn.direction, nameReach: ({ id }) => names.get(id) ?? 0 })
  /** Lays the drawing out along its connectors or in cells, and says which stands: null where neither fits a file. */
  const laid = (names: ReadonlyMap<ID, number>): 'flow' | 'cells' | null => {
    const arranged = (strategy?: LayoutOptions['strategy']): { at: Standing; fits: boolean; longest: number } => {
      stand(doc, seatedAt)
      layoutDiagram(doc, { ...optionsWith(names), ...(strategy && { strategy }) })
      return { at: standingOf(doc), fits: fitsAFile(doc), longest: longerSide(doc) }
    }
    const flow = arranged()
    if (flow.fits && flow.longest <= LAID_LIMITS.longestFlow) return 'flow'
    const cells = arranged('grid')
    // The document stands in cells now: the flow comes back where it fits and the cells do not, or are no shorter.
    if (flow.fits && (!cells.fits || flow.longest <= cells.longest)) {
      stand(doc, flow.at)
      return 'flow'
    }
    return cells.fits ? 'cells' : null
  }
  let names: ReadonlyMap<ID, number> = nameReach ? namesUnder(doc, nameReach) : new Map()
  let stands: ReturnType<typeof laid>
  try {
    stands = laid(names)
    if (!stands && names.size > 0) {
      names = new Map()
      stands = laid(names)
    }
    if (!stands) return { refused: { kind: 'tooWide' } }
  } catch (error) {
    if (error instanceof ZonesTooDeep) return { refused: { kind: 'tooDeep' } }
    throw error
  }
  const lostASide = Object.values(doc.edges).filter(({ source, target }) => [leftToTheApp(doc, source, target), leftToTheApp(doc, target, source)].includes(true)).length
  const madeClearer = (): ArchDocument | null => {
    if (!clearer || stands !== 'flow') return null
    const seated = ownCopy(doc)
    stand(seated, seatedAt)
    const free = Object.values(doc.edges).filter(({ source, target }) => source.side === 'auto' && target.side === 'auto')
    const made = clearer(doc, seated, optionsWith(names), free.map(({ id }) => id))
    return made && fitsAFile(made) ? made : null
  }
  return { doc: madeClearer() ?? doc, leftOut: [...(cut > 0 ? [{ kind: 'notRead', count: cut }] : []), ...(lostASide > 0 ? [{ kind: 'layoutHints', count: lostASide }] : [])] }
}
