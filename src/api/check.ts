import { labelBox } from '../geometry/connectorText'
import { layoutHomeLoops } from '../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../geometry/homeLoopLayout'
import { loopPlaces } from '../geometry/loops'
import { searchSteps } from '../geometry/path'
import { exactRoutes, routeEdge, ROUTE_METRICS } from '../geometry/routing'
import { planLength, runsRound, selfCrossings, turningCorners, turnsBack } from '../geometry/selfCross'
import { KINDS, nodeLabelPlacement } from '../model/defaults'
import { linesPass } from '../model/crossed'
import { flattenToRoot } from '../model/diagrams'
import type { PlacedNode } from '../model/diagrams'
import { homeLoopsOf } from '../model/homeLoop'
import { visibleNodes } from '../model/layers'
import { openLaidApart } from '../model/layersApart'
import { ownCopy } from '../model/ownCopy'
import { withPrompt } from '../model/prompt'
import { sankeysCarried, sankeysHeld } from '../model/sankey'
import { backgroundOf } from '../model/backgroundOf'
import { footprintBounds, pointInFootprint } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { startViewOf } from '../model/startView'
import { CONNECTOR_TEXT_SIZE, connectorTextSize } from '../model/textSize'
import type { AnchorSide, ArchDocument, DiagramContent, EdgeItem, ID, NodeItem, Vec3 } from '../model/types'
import { wordsAreAll } from '../model/wordsAreAll'
import { measuredAs } from '../look/brandType'
import { monoCovers, monoText } from '../look/mono'
import { LEAST_SEEN_OPACITY } from '../solid/look'
import { FACE_INSET, faceLabelBox } from '../scene/nodes/labelLayout'
import { fitScale, fontVariant, layoutText, MIN_FIT } from '../scene/nodes/textFit'
import { diagramAsked, insideNamed, MAIN_DIAGRAM } from './asked'
import type { CheckAsked } from './asked'
import { bandSteps, checkSteps, CheckStopped, findingSteps, labelSteps, layingSteps, READING_STEPS_AT_MOST, ROUTES_OF_A_LOOP, routeSteps, STEPS_OF_A_BEND_POINT, STEPS_OF_A_LEG_AT_A_SHAPE, STEPS_OF_A_SEARCH_STEP, STEPS_OF_A_LOOP, STEPS_OF_A_SANKEY_AT_A_SHAPE, STEPS_OF_A_ZONE, STEPS_OF_A_ZONE_EDGE, STEPS_OF_TWO_BEND_POINTS, STEPS_OF_TWO_CONNECTORS, STEPS_OF_TWO_LEGS, TOO_LARGE, withinSteps } from './checkBound'
import type { CheckSteps } from './checkBound'
import { CLEAREST, clearestView, faultsFrom } from './clearestView'
import { crowdedWords } from './crowdedWords'
import type { Sight } from './crowdedWords'
import { cutsBetween, drawnConnectors, planLegs } from './connectorCrossings'
import { emptyDiagramSaid, emptyLayersOf, namedLayersSaid, unusedLayerSaid } from './emptySaid'
import { LONGEST_SHOWN, show, showSome, showWhole } from './fields'
import { hiddenIn3d } from './hiddenIn3d'
import type { OnHead } from './hiddenIn3d'
import { homeLoopCrowded, homeLoopUnseen } from './homeLoopSaid'
import type { LoopFound } from './homeLoopSaid'
import { labelsNear } from './labelNear'
import { layersOver, layersOverSaid, turnedToLayers, withCure } from './layersOver'
import type { LayersOver } from './layersOver'
import { levelsOf, openersOf } from './levels'
import type { Level } from './levels'
import { unreadFound, unreadNames } from './namesRead'
import { opened, PICTURE_SIZE, smallNamesIn, smallWords } from './pictureNames'
import { segmentHits } from './segmentHits'
import { barsNotFollowed, fullestColumn, namesRoom, sankeyCrowded, sankeyNotFollowed, sankeysSaid, sankeyUneven, thinBands, unevenBars } from './sankeyRead'

/**
 * A check of the picture, in words: the things a person would see at once and a program cannot see at all
 * without looking. Shapes on top of each other, a connector that runs through a shape or along another
 * connector (which makes the picture state a relationship that is not in the diagram), a connector that loops
 * over itself, a connector label that lands on a shape, a zone with nothing in it, a label the app cannot fit
 * on its shape; a loop, the line from one shape out to another and back, that lies over another loop or
 * that nobody can see; a Sankey with more bars in a column than it has room to name; the layer that a diagram
 * started with, left empty; and a name in a colour that cannot be told from what it stands on. A bar of a Sankey that takes in and sends on unequal amounts, an empty layer that
 * somebody named and an empty diagram inside a shape are noted and are no findings: they may be meant.
 *
 * It measures the routes the app itself draws (`geometry/routing.ts`), so what it reports is what the 2D view,
 * the exports and the 3D view show. A drawing that asks for its layers apart in the flat view is judged so. Pure:
 * nothing is changed.
 */

export type FindingKind =
  /** Two shapes of one layer overlap. */
  | 'overlap'
  /** Shapes of different layers overlap when the layers are overlaid (the 2D view and the flat exports). */
  | 'stacked'
  /** A connector runs through a shape it is not attached to. */
  | 'through'
  /** Two connectors that share no shape run along the same line. */
  | 'shared'
  /** A connector's label lies on a shape. */
  | 'label'
  /** A zone has no shape inside it. */
  | 'empty-zone'
  /** A shape's label does not fit on its face at the smallest letters the app draws. */
  | 'tight-label'
  /** A connector doubles back on itself, crosses or meets itself, or goes round its own end. */
  | 'loop'
  /** A loop, the line from one shape out to another and back, lies over another loop at a shape that the two share, or nothing of it can be drawn. */
  | 'crowded-loop'
  /** A column of a Sankey holds more bars than its frame has room to name. */
  | 'sankey-crowded'
  /** The layer that a diagram started with holds nothing, while something is drawn in the diagram. */
  | 'empty-layer'
  /** A name whose colour somebody set cannot be told from what it stands on (./namesRead.ts). */
  | 'name-unread'
  /** A copy inside a shape is behind its original (./copiesCheck.ts): only who has the workspace finds it. */
  | 'copy-behind'
  /** The check stopped at its bound (./checkBound.ts): the drawing is too large to check whole. */
  | 'too-large'

export interface Finding {
  kind: FindingKind
  /** One sentence, naming the shapes and connectors by label and id. */
  message: string
  shapes: ID[]
  connectors: ID[]
  /** Of a loop that has no room alone: the loops that the sentence names, the one with no room first. */
  loops?: ID[]
  /** Of an empty layer alone: that layer. */
  layers?: ID[]
  /** The sub-diagram it is in; absent for the main diagram. */
  diagram?: ID
}

/** What a note may be about, one kind a line. `oneSide`: it is judged from one side in 3D alone, so a picture from another side may show what it names. */
const NOTE_KINDS = {
  /** A Sankey has bars that take in and send on unequal amounts. */
  'sankey-uneven': { oneSide: false },
  /** A Sankey says a place by hand for bars and does not follow it. */
  'sankey-not-followed': { oneSide: false },
  /** Shapes say a prompt that their first line does not begin with. */
  'prompt-missing': { oneSide: false },
  /** Layers that somebody named hold nothing. */
  'empty-layer': { oneSide: false },
  /** A diagram inside a shape holds nothing. */
  'empty-diagram': { oneSide: false },
  /** Connectors cross. */
  'crossings': { oneSide: false },
  /** In 3D a shape hides another. */
  'shape-behind': { oneSide: true },
  /** In 3D a shape hides a name, whole or in part. */
  'hidden-in-3d': { oneSide: true },
  /** In 3D a shape hides the words of a connector. */
  'words-behind': { oneSide: true },
  /** In 3D the words of a connector lie on an arrowhead. */
  'words-on-head': { oneSide: true },
  /** In 3D a line runs through a name. */
  'name-crossed': { oneSide: true },
  /** In 3D two names run into each other. */
  'names-meet': { oneSide: true },
  /** The labels of two connectors read as one, in the flat view or in 3D. */
  'labels-crowded': { oneSide: false },
  /** A label nearly touches something in the flat view. */
  'label-near': { oneSide: false },
  /** The original of a copy cannot be read. */
  'copy-original': { oneSide: false },
  /** A copy is set to follow its original, and nobody asked for that here. */
  'copy-not-following': { oneSide: false },
  /** A part of a figure is so see-through that nobody sees it. */
  'part-unseen': { oneSide: false },
  /** Diagrams were not looked through for what is hard to read. */
  'reading-left-out': { oneSide: false },
} as const satisfies Record<string, { oneSide: boolean }>

/** What the check says beside its findings: nothing to fix, and worth a look. */
export interface CheckNote {
  kind: keyof typeof NOTE_KINDS
  /** One sentence, naming the Sankey by its id and its bars by label and id, the shapes by label and id, the layers by name and id, or the diagram by the shape that opens it. */
  message: string
  shapes: ID[]
  /** Of words on an arrowhead and of crowded labels the connectors whose words they are; of a name with a line through it, the connector of that line. */
  connectors?: ID[]
  /** Of empty layers alone: those layers. */
  layers?: ID[]
  /** The sub-diagram it is in; absent for the main diagram. */
  diagram?: ID
}

/** Shapes closer than this are not "overlapping": touching outlines are fine. */
export const SLACK = 2
/** Connectors must share at least this much of a line to be reported. */
export const SHARED_MIN = 24
/** How close two parallel legs must be to read as one line. */
const SAME_LINE = 3

/**
 * The part of the picture a shape takes up: its footprint, and for a shape whose name is a caption underneath
 * it (artwork, a person) the caption too. A connector through the caption makes the name unreadable.
 */
export function bodyOf(node: NodeItem): Rect2 {
  const r = footprintBounds(node)
  const label = node.label.trim()
  if (label === '' || KINDS[node.kind].labelPlacement !== 'below') return r
  const longest = Math.max(...label.split('\n').map((line) => line.length))
  const half = Math.max((r.maxX - r.minX) / 2, (longest * node.style.fontSize * 0.5) / 2)
  const centre = (r.minX + r.maxX) / 2
  return { minX: centre - half, maxX: centre + half, minZ: r.minZ, maxZ: r.maxZ + node.style.fontSize * 1.6 + 4 }
}

/** True when the name of the shape is a caption underneath it. */
export function hasCaption(node: NodeItem): boolean {
  return node.label.trim() !== '' && KINDS[node.kind].labelPlacement === 'below'
}

export function shrink(r: Rect2, by: number): Rect2 {
  return { minX: r.minX + by, maxX: r.maxX - by, minZ: r.minZ + by, maxZ: r.maxZ - by }
}

function intersects(a: Rect2, b: Rect2): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ
}

/** The rectangle round every point of a path. */
function reachOf(path: readonly Vec3[]): Rect2 {
  const reach = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  for (const { x, z } of path) {
    reach.minX = Math.min(reach.minX, x)
    reach.maxX = Math.max(reach.maxX, x)
    reach.minZ = Math.min(reach.minZ, z)
    reach.maxZ = Math.max(reach.maxZ, z)
  }
  return reach
}

/** True when two rectangles have a point in common, their edges counted: a path can pass through a rectangle only where its own `reachOf` meets it so. */
function meets(a: Rect2, b: Rect2): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ
}

function name(node: NodeItem): string {
  const label = node.label.replace(/\s+/g, ' ').trim()
  return label ? `${show(label.length > 40 ? `${label.slice(0, 40)}…` : label)} (${node.id})` : node.id
}

function nameConnector(content: DiagramContent, edge: EdgeItem): string {
  const from = content.nodes[edge.source.nodeId]
  const to = content.nodes[edge.target.nodeId]
  const label = edge.label.replace(/\s+/g, ' ').trim()
  return `${edge.id}${label ? ` ${showWhole(label)}` : ''} (${from ? name(from) : edge.source.nodeId} to ${to ? name(to) : edge.target.nodeId})`
}

export interface Leg {
  /** True for a leg that runs along x. */
  horizontal: boolean
  /** The coordinate that stays the same along the leg. */
  line: number
  from: number
  to: number
}

export function legsOf(points: readonly Vec3[]): Leg[] {
  const legs: Leg[] = []
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const dx = Math.abs(b.x - a.x)
    const dz = Math.abs(b.z - a.z)
    if (dz < 0.5 && dx > 1) legs.push({ horizontal: true, line: a.z, from: Math.min(a.x, b.x), to: Math.max(a.x, b.x) })
    else if (dx < 0.5 && dz > 1) legs.push({ horizontal: false, line: a.x, from: Math.min(a.z, b.z), to: Math.max(a.z, b.z) })
  }
  return legs
}

/** How much of a line two routes share, in world units. */
export function sharedLength(a: readonly Leg[], b: readonly Leg[]): number {
  let total = 0
  for (const p of a) {
    for (const q of b) {
      if (p.horizontal !== q.horizontal || Math.abs(p.line - q.line) > SAME_LINE) continue
      total += Math.max(0, Math.min(p.to, q.to) - Math.max(p.from, q.from))
    }
  }
  return total
}

/**
 * How to mend a label that lies on a shape. Where its text is larger than the usual size, a smaller text is one
 * way more, said with the property that holds the size: the connector's own where it says one, else the drawing's.
 */
function labelCure(edge: EdgeItem, doc: ArchDocument): string {
  if (connectorTextSize(edge, doc.settings) <= CONNECTOR_TEXT_SIZE) return 'Route it another way, or make room.'
  const saidBy = edge.style.fontSize === undefined ? '"connectorFontSize" in setSettings' : '"fontSize" in the "style" of the connector'
  return `Route it another way, make room, or lower the text size: ${saidBy}.`
}

/** Where a connector's label is drawn: the one measure that the laying of bundles holds a text against too. */
export { labelBox }

/** How a name on a shape's face still does not fit at the smallest letters the app draws. */
interface TightLabel {
  lines: number
  /** How much taller than the shape's room the block is; 0 where it is no taller. */
  over: number
  /** How many words are wider than the shape's room. */
  wide: number
}

/**
 * The drawing's own rule of a name on a shape's face (`FaceLabel`: it wraps at the face's room and shrinks the
 * letters down to `MIN_FIT`): null where the app fits the name, else how it still fails at the smallest letters.
 * Not judged: a name on artwork's own face, a caption under a shape, a zone's title.
 */
function tightLabel(node: NodeItem): TightLabel | null {
  if (node.label.trim() === '' || node.kind === 'art' || nodeLabelPlacement(node) !== 'face') return null
  const room = faceLabelBox(node.kind, node.size, node.style.fontSize)
  if (!Number.isFinite(room.maxHeight)) return null
  const block = layoutText(node.label, node.style.fontSize * MIN_FIT, room.maxWidth, fontVariant(node.style.bold, node.style.italic), node.style.font)
  const over = block.height - room.maxHeight
  if (over <= 1e-6 && block.wideWords === 0) return null
  return { lines: block.lines, over: Math.max(0, over), wide: block.wideWords }
}

function tightLabelWords(node: NodeItem, tight: TightLabel): string {
  const how =
    tight.over > 0
      ? `it is ${tight.lines} ${tight.lines === 1 ? 'line' : 'lines'}, ${Math.max(1, Math.round(tight.over))} px taller than the shape's room`
      : `${tight.wide === 1 ? 'a word is' : `${tight.wide} words are`} wider than the shape`
  return `The label of ${name(node)} does not fit its shape: at the smallest letters the app draws (${Math.round(MIN_FIT * 100)} per cent of style.fontSize ${node.style.fontSize}) ${how}. Shorten it, lower style.fontSize or widen the shape.`
}

/**
 * The drawing's own rule of words in the monospace font on a text shape or a note (`FaceLabel`: they wrap at the
 * face's room, and a wrapped line leaves its columns; a line of one long word runs past the shape instead): null
 * where every line stands whole inside the room, else the least width of the shape that holds them, by the
 * font's own advance. Not judged: words the font does not draw itself.
 */
export function columnsWidth(node: NodeItem): number | null {
  const { style } = node
  if (style.font !== 'mono' || !wordsAreAll(node)) return null
  const words = monoText(node.label)
  if (!monoCovers(words)) return null
  const variant = fontVariant(style.bold, style.italic)
  const room = faceLabelBox(node.kind, node.size, style.fontSize)
  const drawnAt = style.fontSize * fitScale(words, style.fontSize, room.maxWidth, room.maxHeight, variant, style.font)
  const block = layoutText(words, drawnAt, room.maxWidth, variant, style.font)
  if (block.lines === words.split('\n').length && block.wideWords === 0) return null
  return Math.ceil(layoutText(words, style.fontSize, Infinity, variant, style.font).width) + FACE_INSET * 2
}

/** A side of a connector that is held: a person or an operation chose it, the router does not. (Up and down are the layers' and stay.) */
const held = (side: AnchorSide): boolean => side === 'n' || side === 's' || side === 'e' || side === 'w'

/** How a connector loops over itself. */
type LoopWay = 'round' | 'back' | 'cross'

/**
 * How a connector's route loops over itself, or null. It doubles back (a leg runs against the one before it, as
 * the handles ask it) or cuts or meets itself; or it GOES ROUND ITS OWN END: the route turns back twice along
 * one axis (east, west and east again), and the app's own way between the two shapes (the sides free, no bend
 * points) does not and is shorter. What makes it go round is a side that is held (it would between its two
 * shapes alone, without its bend points and with no other shape to go round), or, with both sides free, bend points that lead it past one of its own two shapes on both sides
 * (`ringedEnd`: an end shape was moved to the far side of them). One wide turn back (a U) is ordinary. So is
 * any other way that bend points a person laid make, and one laid out corner by corner (`laidOut`: the
 * samples' two arcs that leave east and come in from the west).
 */
function loopWay(doc: ArchDocument, edge: EdgeItem, points: readonly Vec3[]): LoopWay | null {
  if (loopPlaces(points, ROUTE_METRICS.stub).length > 0) return 'back'
  if (selfCrossings(points) > 0) return 'cross'
  if (turnsBack(points) < 2 || laidOut(edge, points)) return null
  if (!(sideHeld(edge) ? heldSideTurnsIt(doc, edge) : ringedEnd(doc, edge, points) !== undefined)) return null
  const own = appsOwnWay(doc, edge)
  return own && turnsBack(own) < 2 && planLength(own) < planLength(points) ? 'round' : null
}

const bends = (edge: EdgeItem): number => (edge.waypoints ?? []).length

const bent = (edge: EdgeItem): boolean => bends(edge) > 0

const sideHeld = (edge: EdgeItem): boolean => held(edge.source.side) || held(edge.target.side)

/**
 * True when the route would turn back twice between its two shapes alone, without its bend points: the held
 * side makes the turn, not a way a person laid and not a shape that the route goes round.
 */
function heldSideTurnsIt(doc: ArchDocument, edge: EdgeItem): boolean {
  const ends = [edge.source.nodeId, edge.target.nodeId].flatMap((id) => (doc.nodes[id] ? [[id, doc.nodes[id]] as const] : []))
  const alone = routeEdge({ ...doc, nodes: Object.fromEntries(ends) }, { ...edge, waypoints: [] })?.points
  return alone !== undefined && turnsBack(alone) >= 2
}

/** The one of a connector's own two shapes that its route runs past on both sides, the start first. */
function ringedEnd(doc: ArchDocument, edge: EdgeItem, points: readonly Vec3[]): NodeItem | undefined {
  return [doc.nodes[edge.source.nodeId], doc.nodes[edge.target.nodeId]].find((node) => node !== undefined && runsRound(points, footprintBounds(node)))
}

/** True when every corner the route turns at is a bend point of the connector: a person laid the whole way out, and the router made none of it. */
function laidOut(edge: EdgeItem, points: readonly Vec3[]): boolean {
  const bends = edge.waypoints ?? []
  return bends.length > 0 && turningCorners(points).every((corner) => bends.some((bend) => Math.hypot(bend.x - corner.x, bend.z - corner.z) < SLACK))
}

/** The corner points of the way the app itself would take between a connector's two shapes: its sides free, no bend points. */
function appsOwnWay(doc: ArchDocument, edge: EdgeItem): readonly Vec3[] | undefined {
  return routeEdge(doc, { ...sidesFree(edge), waypoints: [] })?.points
}

function sidesFree(edge: EdgeItem): EdgeItem {
  const free = (end: EdgeItem['source']): EdgeItem['source'] => (held(end.side) ? { nodeId: end.nodeId, side: 'auto', ...(end.inside === undefined ? {} : { inside: end.inside }) } : end)
  return { ...edge, source: free(edge.source), target: free(edge.target) }
}

/** What an operation can do to a connector that loops, the least first: each with the fields `updateConnector` takes for it. */
const LOOP_CURES: ReadonlyArray<{ say: string; fields: string; applies: (edge: EdgeItem) => boolean; make: (edge: EdgeItem) => EdgeItem }> = [
  { say: 'Let the app choose its sides', fields: '"fromSide": "auto", "toSide": "auto"', applies: sideHeld, make: sidesFree },
  { say: 'Take its bend points out', fields: '"waypoints": []', applies: bent, make: (edge) => ({ ...edge, waypoints: [] }) },
  {
    say: 'Take its bend points out and let the app choose its sides',
    fields: '"fromSide": "auto", "toSide": "auto", "waypoints": []',
    applies: (edge) => sideHeld(edge) && bent(edge),
    make: (edge) => ({ ...sidesFree(edge), waypoints: [] }),
  },
]

/** The sentence for a connector that loops over itself in the `way` that `loopWay` found, ending in the operation that was tried and straightens it. */
function loopWords(doc: ArchDocument, edge: EdgeItem, points: readonly Vec3[], diagram: ID | undefined, way: LoopWay): string {
  const cure = LOOP_CURES.find((one) => {
    if (!one.applies(edge)) return false
    const tried = one.make(edge)
    const route = routeEdge(doc, tried)
    return route !== null && loopWay(doc, tried, route.points) === null
  })
  const what =
    way === 'back'
      ? 'doubles back on itself'
      : way === 'cross'
        ? 'crosses itself'
        : `goes round its own end: ${roundWords(doc, edge, points)}, and the line is ${Math.round(planLength(points) - planLength(appsOwnWay(doc, edge) ?? points))} units longer than the app's own way between the two shapes`
  const op = cure ? `${cure.say}: { "op": "updateConnector", ${diagram === undefined ? '' : `"diagram": "${diagram}", `}"connector": "${edge.id}", ${cure.fields} }` : 'Move a shape or its bend points ("waypoints"): no change of its sides or bend points alone straightens it.'
  return `Connector ${nameConnector(doc, edge)} ${what}. ${op}`
}

/** What leads a connector round its own end: `"fromSide" is held at "e" and "toSide" at "w"`, or `its bend points lead it past "P" (n1) on both sides`. */
function roundWords(doc: ArchDocument, edge: EdgeItem, points: readonly Vec3[]): string {
  if (sideHeld(edge)) return heldWords(edge)
  const ringed = ringedEnd(doc, edge, points)
  return `its bend points lead it past ${ringed ? name(ringed) : 'its own shape'} on both sides`
}

/** `"fromSide" is held at "e" and "toSide" at "w"` */
function heldWords(edge: EdgeItem): string {
  const sides = [held(edge.source.side) ? `"fromSide" is held at "${edge.source.side}"` : '', held(edge.target.side) ? `"toSide" ${held(edge.source.side) ? '' : 'is held '}at "${edge.target.side}"` : ''].filter((words) => words !== '')
  return sides.join(' and ')
}

/** The layers of a diagram that are not shown: the check leaves their shapes out. */
function hiddenLayers(doc: ArchDocument): Set<ID> {
  return new Set(doc.layers.filter((layer) => !layer.visible).map((layer) => layer.id))
}

/** A finding with the diagram it is in, where that is not the main one. */
const inDiagram = <Found extends Finding | CheckNote>(finding: Found, diagram: ID | undefined): Found => (diagram === undefined ? finding : { ...finding, diagram })

/**
 * What working out the route of one connector weighs in `checkWork`: a check routes every connector of its
 * drawing anew, and by measure one route takes longer than holding 2,500 things against each other.
 */
export const ROUTE_WORK = 2_500

/**
 * What one step of the router's searches weighs where a layout chooses the sides of connectors (./reroute.ts).
 * There every connector is routed once and, where its route crosses a shape or lies on another connector, again
 * for each pair of sides that is tried. A route that goes round shapes is found by a search, and the router counts
 * the steps of its searches (`searchSteps` in ../geometry/path.ts), so a route tells what it took to find:
 * thousands of steps in a crowded drawing, a few hundred in a drawing with room, none between two shapes that
 * face each other. Measured: 10,000 layouts of a crowded drawing of 40, 60 or 100 shapes and twice as many
 * connectors are refused after 24, 27 and 33 seconds of work, and forty layouts of the dearest diagram of an
 * example, 14 seconds of work, tell 45 million: they stand twice under the budget.
 */
export const SIDE_STEP_WORK = 0.5

/**
 * How much work one check of a drawing is, reckoned before the check runs: every shape held against every other,
 * each zone against the shapes twice and against the zones, every connector against every shape and every other
 * connector, and the route of every connector (`ROUTE_WORK` each). One unit is one thing held against another.
 * It counts what the drawing holds and reads no place and no route.
 */
export function checkWork(content: Pick<DiagramContent, 'nodes' | 'edges'>): number {
  const pairs = (count: number): number => (count * (count - 1)) / 2
  const zones = Object.values(content.nodes).filter((node) => node.kind === 'zone').length
  const shapes = Object.keys(content.nodes).length - zones
  const connectors = Object.keys(content.edges).length
  return pairs(shapes) + zones * (2 * shapes + zones) + connectors * (shapes + ROUTE_WORK) + pairs(connectors)
}

/**
 * The findings of the shapes and the connectors of one diagram, or where `steps` are spent those found until
 * then. `doc` must have that diagram as its open (top-level) content.
 */
function checkOpen(doc: ArchDocument, diagram: ID | undefined, steps: CheckSteps): Finding[] {
  const findings: Finding[] = []
  try {
    lookOpen(doc, diagram, steps, findings)
  } catch (stop) {
    if (!(stop instanceof CheckStopped)) throw stop
  }
  return findings
}

/** Walks one diagram for `checkOpen` and lays what it finds in `findings`; `steps` end the walk by throwing. */
function lookOpen(doc: ArchDocument, diagram: ID | undefined, steps: CheckSteps, findings: Finding[]): void {
  const keep = (finding: Finding): void => {
    steps.take(findingSteps(finding.message))
    findings.push(finding)
  }
  const where = diagram === undefined ? {} : { diagram }
  const add = (kind: FindingKind, message: string, shapes: ID[], connectors: ID[] = []): void => keep({ kind, message, shapes, connectors, ...where })
  /** `add` for a sentence that ends with a cure, which may be another one (./layersOver.ts). */
  const addCured = (kind: FindingKind, fact: string, cure: string, shapes: ID[], connectors: ID[]): void => keep(withCure({ kind, shapes, connectors, ...where }, fact, cure))
  const hidden = hiddenLayers(doc)
  const nodes = Object.values(doc.nodes).filter((node) => !hidden.has(node.layerId))
  const solid = nodes.filter((node) => node.kind !== 'zone' && node.kind !== 'text')
  const zones = nodes.filter((node) => node.kind === 'zone')
  const rect = new Map(nodes.map((node) => [node.id, footprintBounds(node)]))
  const layerName = (id: ID): string => doc.layers.find((layer) => layer.id === id)?.name ?? id

  // Each shape's rectangle is drawn in once: every two shapes are held against each other, and a large drawing has no time to draw one in for each pair.
  const slim = solid.map((node) => shrink(rect.get(node.id) as Rect2, SLACK))
  for (let i = 0; i < solid.length; i++) {
    steps.take(solid.length - i - 1)
    const a = solid[i]
    for (let j = i + 1; j < solid.length; j++) {
      if (!intersects(slim[i], slim[j])) continue
      const b = solid[j]
      if (a.layerId === b.layerId) add('overlap', `${name(a)} and ${name(b)} overlap on layer "${layerName(a.layerId)}".`, [a.id, b.id])
      else add('stacked', `${name(a)} on "${layerName(a.layerId)}" and ${name(b)} on "${layerName(b.layerId)}" are on top of each other in the 2D view and the flat exports.`, [a.id, b.id])
    }
  }

  for (const zone of zones) {
    steps.take(STEPS_OF_A_ZONE * nodes.length)
    const inside = nodes.filter((node) => node !== zone && node.layerId === zone.layerId && pointInFootprint(zone, node.position))
    if (inside.length === 0) {
      // A line to copy: the label where a sentence says it whole, else the id, which names the zone as well.
      const label = zone.label.trim()
      add('empty-zone', `Zone ${name(zone)} has nothing inside it: put shapes in it with "in": ${show(label !== '' && label.length <= LONGEST_SHOWN ? label : zone.id)}, or remove it.`, [zone.id])
      continue
    }
    steps.take(STEPS_OF_A_ZONE_EDGE * solid.length)
    // A shape that straddles the edge of a zone reads as neither in nor out.
    const frame = rect.get(zone.id) as Rect2
    for (const node of solid) {
      if (node.layerId !== zone.layerId) continue
      const r = rect.get(node.id) as Rect2
      const within = r.minX >= frame.minX - SLACK && r.maxX <= frame.maxX + SLACK && r.minZ >= frame.minZ - SLACK && r.maxZ <= frame.maxZ + SLACK
      if (!within && intersects(shrink(r, SLACK), frame)) add('overlap', `${name(node)} straddles the edge of zone ${name(zone)}.`, [node.id, zone.id])
    }
  }

  // A bar of a Sankey is too slim to carry its name: its words lie beside it, and `sankeysCrowded` says where a column has no room for them.
  steps.take(STEPS_OF_A_SANKEY_AT_A_SHAPE * sankeysHeld(doc) * Object.keys(doc.nodes).length)
  const sankeys = sankeysSaid(doc)
  for (const node of solid) {
    if (sankeys.sankeyOfBar(node.id)) continue
    steps.take(labelSteps(node.label))
    const tight = tightLabel(node)
    if (tight) add('tight-label', tightLabelWords(node, tight), [node.id])
  }

  // The router asks before each connector of each of its walks, the first walk over every connector of the drawing in the
  // document's order: a route is counted whole there, before any of it is worked out, and what `take` throws ends the routing.
  // What the searches of the routes before it took is counted there too, and of the last ones once the routes stand.
  const all = Object.values(doc.edges)
  const aRoute = routeSteps(Object.keys(doc.nodes).length, all.length)
  const aBand = bandSteps(Object.keys(doc.nodes).length, all.length)
  const routeOf = (edge: EdgeItem): number => (sankeys.sankeyOfBand(edge.id) ? aBand : aRoute + STEPS_OF_A_BEND_POINT * bends(edge))
  let next = 0
  let searched = searchSteps()
  const ofSearches = (): number => {
    const before = searched
    searched = searchSteps()
    return STEPS_OF_A_SEARCH_STEP * (searched - before)
  }
  const routes = exactRoutes(doc, () => steps.take(ofSearches() + (next < all.length ? routeOf(all[next++]) : 0)))
  steps.take(ofSearches())
  const edges = Object.values(doc.edges).filter((edge) => {
    const a = doc.nodes[edge.source.nodeId]
    const b = doc.nodes[edge.target.nodeId]
    return a && b && !hidden.has(a.layerId) && !hidden.has(b.layerId) && routes.has(edge.id)
  })
  const legs = new Map<ID, Leg[]>()
  // The body that a line may not cross, of each shape that lines do not pass: worked out once, since every connector asks every shape.
  const bodies = solid.map((node) => (linesPass(node) ? null : shrink(bodyOf(node), SLACK + 2)))
  for (const edge of edges) {
    const route = routes.get(edge.id)
    if (!route) continue
    const from = doc.nodes[edge.source.nodeId]
    const to = doc.nodes[edge.target.nodeId]
    // The drawn path for curves, the corner points otherwise: straight legs are exact and far fewer.
    const path = edge.routing === 'curved' ? route.samples : route.points
    legs.set(edge.id, legsOf(route.points))
    // Each shape is asked once whether the path comes near it, and the legs are held against the few that it does come near.
    steps.take(solid.length)
    const reach = reachOf(path)
    const near = solid.flatMap((node, at) => {
      const body = bodies[at]
      return body === null || node.id === from.id || node.id === to.id || !meets(body, reach) ? [] : [{ node, body }]
    })
    steps.take(STEPS_OF_A_LEG_AT_A_SHAPE * near.length * (path.length - 1))
    const crossed = near.flatMap(({ node, body }) => {
      for (let i = 1; i < path.length; i++) if (segmentHits(path[i - 1], path[i], body)) return [node]
      return []
    })
    if (crossed.length > 0) {
      const sameLayer = crossed.filter((node) => node.layerId === from.layerId || node.layerId === to.layerId)
      const overlaid = sameLayer.length === crossed.length ? '' : ' (in the 2D view and the flat exports, where the layers are overlaid)'
      addCured(
        'through',
        `Connector ${nameConnector(doc, edge)} runs through ${crossed.map(name).join(', ')}${overlaid}.`,
        'Move a shape, or route it round with "fromSide" / "toSide" or "waypoints".',
        crossed.map((node) => node.id),
        [edge.id],
      )
    }
    // Whether it loops is asked of every two of its legs.
    const ofItsLegs = STEPS_OF_TWO_BEND_POINTS * bends(edge) ** 2
    steps.take(ofItsLegs)
    const way = loopWay(doc, edge, route.points)
    if (way !== null) {
      // The cures are routes of this connector, counted before one is tried; the one that frees a held side keeps the bend points.
      if (sideHeld(edge) || bent(edge)) steps.take(ROUTES_OF_A_LOOP * aRoute + (sideHeld(edge) ? STEPS_OF_A_BEND_POINT * bends(edge) + ofItsLegs : 0))
      add('loop', loopWords(doc, edge, route.points, diagram, way), [], [edge.id])
      // The cures are found by searches of their own: what those took is counted once the loop is said.
      steps.take(ofSearches())
    }
    const box = labelBox(edge.label, route.labelAt, connectorTextSize(edge, doc.settings))
    const label = edge.label.trim()
    if (box) {
      const under = solid.filter((_, at) => intersects(box, slim[at]))
      if (under.length > 0) {
        // A large text may lie on hundreds of shapes: the sentence names a few and counts the rest, and the list holds those it names.
        const named: ID[] = []
        const names = showSome(under, (node) => {
          named.push(node.id)
          return name(node)
        })
        addCured('label', `The label ${show(label)} of connector ${edge.id} lies on ${names}: the connector is too short or hidden there.`, labelCure(edge, doc), named, [edge.id])
      }
    }
  }

  // How many legs the connectors after each one have together: every leg of a connector is held against each of them.
  const legsAfter = new Array<number>(edges.length).fill(0)
  for (let i = edges.length - 2; i >= 0; i--) legsAfter[i] = legsAfter[i + 1] + (legs.get(edges[i + 1].id)?.length ?? 0)
  for (let i = 0; i < edges.length; i++) {
    const a = edges[i]
    const legsOfA = legs.get(a.id) ?? []
    steps.take(STEPS_OF_TWO_CONNECTORS * (edges.length - i - 1) + STEPS_OF_TWO_LEGS * legsOfA.length * legsAfter[i])
    for (let j = i + 1; j < edges.length; j++) {
      const b = edges[j]
      // Connectors that share a shape may share a line on their way to it: that is a bracket, and reads as one.
      if (b.source.nodeId === a.source.nodeId || b.source.nodeId === a.target.nodeId || b.target.nodeId === a.source.nodeId || b.target.nodeId === a.target.nodeId) continue
      const shared = sharedLength(legsOfA, legs.get(b.id) ?? [])
      if (shared < SHARED_MIN) continue
      addCured(
        'shared',
        `Connectors ${nameConnector(doc, a)} and ${nameConnector(doc, b)} run along the same line for ${Math.round(shared)} units, so they read as one connector.`,
        'Give one of them other sides ("fromSide" / "toSide") or "waypoints".',
        [],
        [a.id, b.id],
      )
    }
  }
}

/**
 * The loops of one diagram that have no room, in the order they were made: one that lies over another loop at a
 * shape that the two share, and one of which nothing can be drawn. Two loops that each have no room beside the
 * other are one finding, which names both. The loops are laid once, as the stage lays them, among the shapes of
 * the layers that are shown: when two loops overlap is the layout's rule alone. `doc` must have that diagram as
 * its open (top-level) content.
 */
function loopsWithNoRoom(doc: ArchDocument, diagram: ID | undefined): Finding[] {
  if (homeLoopsOf(doc).length === 0) return []
  const hidden = hiddenLayers(doc)
  const laid = layoutHomeLoops(doc, { shown: new Set(Object.values(doc.nodes).flatMap((node) => (hidden.has(node.layerId) ? [] : [node.id]))) })
  const shape = (id: ID): string => name(doc.nodes[id])
  const said = ({ id, home, end }: LaidHomeLoop): LoopFound => ({ id, home: shape(home), end: shape(end) })
  const findings: Finding[] = []
  const add = (message: string, shapes: ID[], loops: ID[]): void => {
    findings.push(inDiagram({ kind: 'crowded-loop', message, shapes, connectors: [], loops }, diagram))
  }
  const named = new Set<ID>()
  for (const loop of laid.values()) {
    if (loop.unseen) {
      add(homeLoopUnseen(said(loop)), [loop.home, loop.end], [loop.id])
      continue
    }
    const by = loop.crowdedBy === null ? undefined : laid.get(loop.crowdedBy)
    if (!loop.crowded || !by || loop.crowdedAt === null || (by.crowdedBy === loop.id && named.has(by.id))) continue
    named.add(loop.id)
    add(homeLoopCrowded(said(loop), said(by), shape(loop.crowdedAt)), [loop.crowdedAt], [loop.id, by.id])
  }
  return findings
}

/**
 * The crowded Sankeys of one diagram, in the order made: a column of one holds more bars than its frame has
 * room to name (`namesRoom`: a count, whatever the amounts). The sentence says the column, the two counts and
 * how many bands are drawn as a line; it names no bar and no band, so the finding lists none.
 */
function sankeysCrowded(doc: ArchDocument, diagram: ID | undefined): Finding[] {
  return sankeysSaid(doc).laid.flatMap((laid) => {
    const fullest = fullestColumn(laid)
    if (fullest.bars <= namesRoom(laid.sankey)) return []
    return [inDiagram({ kind: 'sankey-crowded', message: sankeyCrowded(laid, fullest, thinBands(laid).length), shapes: [], connectors: [] }, diagram)]
  })
}

/** The layer that one diagram started with, where it is left empty (./emptySaid.ts). */
function layersUnused(doc: ArchDocument, diagram: ID | undefined): Finding[] {
  return emptyLayersOf(doc).unused.map((layer) => inDiagram({ kind: 'empty-layer', message: unusedLayerSaid(layer, diagram ?? null, doc.settings.showLayerPlanes), shapes: [], connectors: [], layers: [layer.id] }, diagram))
}

/** The names of one diagram that cannot be read in the colour that they were given, each with the operation that cures it (./namesRead.ts). */
function namesUnread(doc: ArchDocument, diagram: ID | undefined, steps: CheckSteps): Finding[] {
  const findings: Finding[] = []
  try {
    for (const name of unreadNames(doc, steps)) {
      const message = unreadFound(name, backgroundOf(doc), diagram)
      steps.take(findingSteps(message))
      findings.push(inDiagram({ kind: 'name-unread', message, shapes: 'shape' in name ? [name.shape.id] : [], connectors: 'connector' in name ? [name.connector.id] : [] }, diagram))
    }
  } catch (stop) {
    if (!(stop instanceof CheckStopped)) throw stop
  }
  return findings
}

/** The notes of what is empty in one diagram: the layers that somebody named, all in one, and the diagram itself where a shape opens it. */
function emptyNotes(content: DiagramContent, diagram: ID | undefined, openers: readonly PlacedNode[], sheets: boolean): CheckNote[] {
  const { named } = emptyLayersOf(content)
  const bare = diagram !== undefined && openers.length > 0 && Object.keys(content.nodes).length === 0
  return [
    ...(named.length === 0 ? [] : [inDiagram({ kind: 'empty-layer' as const, message: namedLayersSaid(named, diagram ?? null, sheets), shapes: [], layers: named.map((layer) => layer.id) }, diagram)]),
    ...(bare ? [inDiagram({ kind: 'empty-diagram' as const, message: emptyDiagramSaid(diagram, openers), shapes: [] }, diagram)] : []),
  ]
}

/**
 * The notes of what one diagram draws: of each Sankey with bars that take in and send on unequal amounts, one, and one of
 * each that says a place by hand for bars and does not follow it; and one of the shapes whose style says a
 * prompt and whose first line does not begin with it; and one of the parts that nobody sees. Nothing is measured for a note, so the diagram is read as
 * it stands.
 */
function notesOf(content: DiagramContent, diagram: ID | undefined): CheckNote[] {
  return [...sankeyNotes(content, diagram), ...promptNotes(content, diagram), ...unseenPartNotes(content, diagram)]
}

/**
 * How many pairs of connectors of the open diagram cross, as the flat view draws them (./connectorCrossings.ts),
 * as one note. The routes are those that the check worked out; the walk counts among its steps before it is made.
 */
function crossingsNote(view: ArchDocument, diagram: ID | undefined, steps: CheckSteps): CheckNote[] {
  const routes = exactRoutes(view)
  const legs = drawnConnectors(view).map((edge) => planLegs(routes.get(edge.id)?.points ?? []))
  const all = legs.reduce((sum, one) => sum + one.length, 0)
  if (!steps.count(Math.ceil((STEPS_OF_TWO_CONNECTORS * legs.length ** 2 + STEPS_OF_TWO_LEGS * all ** 2) / 2))) return []
  const pairs = legs.reduce((sum, one, at) => sum + legs.slice(at + 1).filter((other) => cutsBetween(one, other) > 0).length, 0)
  if (pairs === 0) return []
  return [inDiagram({ kind: 'crossings' as const, message: pairs === 1 ? '1 pair of connectors crosses.' : `${pairs} pairs of connectors cross.`, shapes: [] }, diagram)]
}

/** How many words on arrowheads are said one by one: more are one line with their count. Of the other notes on reading so many are said. */
const IN_3D_NAMED = 5
/** How many a sentence on several of one kind names. */
const FIRST_NAMED = 3
const firstOf = (all: readonly string[]): string => `${all.slice(0, FIRST_NAMED).join(', ')}${all.length > FIRST_NAMED ? ` and ${all.length - FIRST_NAMED} more` : ''}`
/** What was found in one diagram of what a reader cannot read. */
interface ReadIn {
  notes: CheckNote[]
  in3d?: DiagramChecked['in3d']
}

/** What a line of sight, or a name beside the shapes near it, is reckoned at in the steps of a check. */
const STEPS_OF_A_NAME_IN_3D = 100

/**
 * What a reader cannot read, as notes: in the flat view and in 3D two labels that read as one (./crowdedWords.ts),
 * and in 3D alone what ./hiddenIn3d.ts finds. In 3D the layers stand over one another
 * wherever the flat view draws them, so a drawing whose layers are laid apart is read here as the file has it.
 * `in3d`: from which view 3D was judged, left out where it was not. `reading` counts the work.
 * @throws CheckStopped where `reading` is spent
 */
function notesOfReading(flat: ArchDocument, diagram: ID | null, judged: ArchDocument, reading: CheckSteps): ReadIn {
  const apart = flat.settings.layersApart === true
  const view = apart ? opened(flat, diagram) : judged
  if (!view) return { notes: [] }
  const { behind, wordsBehind, hidden, onHeads, crossed, met, eye } = hiddenIn3d(view, exactRoutes(view), PICTURE_SIZE, undefined, reading)
  const of = diagram ?? undefined
  // One of a kind is a sentence of its own, and several are one sentence.
  const stands: CheckNote[] =
    behind.length > 1
      ? [inDiagram({ kind: 'shape-behind' as const, message: `In 3D ${behind.length} shapes are more than half behind others: ${firstOf(behind.map((one) => `${name(one.shape)} behind ${named(one.by)}`))}. ${ROOM_IN_3D}`, shapes: behind.map((one) => one.shape.id) }, of)]
      : behind.map(({ shape, by }) => inDiagram({ kind: 'shape-behind' as const, message: `In 3D ${named(by)} hides more than half of ${name(shape)}. ${ROOM_IN_3D}`, shapes: [shape.id, by.id] }, of))
  const covered: CheckNote[] =
    wordsBehind.length > 1
      ? [inDiagram({ kind: 'words-behind' as const, message: `In 3D the words of ${wordsBehind.length} connectors are behind shapes: ${firstOf(wordsBehind.map((one) => `${nameConnector(view, one.words)} behind ${named(one.by)}`))}. ${WORDS_IN_3D}`, shapes: [], connectors: wordsBehind.map((one) => one.words.id) }, of)]
      : wordsBehind.map(({ words, by }) => inDiagram({ kind: 'words-behind' as const, message: `In 3D ${named(by)} hides the words of ${nameConnector(view, words)}. ${WORDS_IN_3D}`, shapes: [by.id], connectors: [words.id] }, of))
  const hides: CheckNote[] =
    hidden.length > 1
      ? [inDiagram({ kind: 'hidden-in-3d' as const, message: `In 3D ${hidden.length} names are hidden by the shapes before them${hidden.some((one) => one.inPart) ? ', whole or in part' : ''}: ${firstOf(hidden.map((one) => `${name(one.name)} behind ${named(one.by)}`))}. ${ROOM_IN_3D}`, shapes: hidden.map((one) => one.name.id) }, of)]
      : hidden.map((one) => inDiagram({ kind: 'hidden-in-3d' as const, message: `In 3D ${named(one.by)} hides ${one.inPart ? 'a part of ' : ''}the name of ${name(one.name)}. ${ROOM_IN_3D}`, shapes: [one.name.id, one.by.id] }, of))
  const along = (one: OnHead): CheckNote => inDiagram({ kind: 'words-on-head' as const, message: `In 3D the words of ${nameConnector(view, one.words)} lie on the head of ${one.head.id === one.words.id ? 'its own arrow' : `the arrow of ${one.head.id}`}. ${WORDS_IN_3D}`, shapes: [], connectors: [one.words.id] }, of)
  const words: CheckNote[] =
    onHeads.length > IN_3D_NAMED
      ? [inDiagram({ kind: 'words-on-head' as const, message: `In 3D the words of ${onHeads.length} connectors lie on the head of an arrow: ${onHeads.slice(0, 3).map((one) => one.words.id).join(', ')} and ${onHeads.length - 3} more. ${WORDS_IN_3D}`, shapes: [], connectors: onHeads.map((one) => one.words.id) }, of)]
      : onHeads.map(along)
  const through: CheckNote[] = crossed.slice(0, IN_3D_NAMED).map(({ name: node, line }) => inDiagram({ kind: 'name-crossed' as const, message: `In 3D the line of ${nameConnector(view, line)} runs through the name of ${name(node)}. ${sent({ op: 'updateShape', ...within(of), shape: node.id, style: { labelMode: 'billboard' } })} stands the name over its shape.`, shapes: [node.id], connectors: [line.id] }, of))
  const meet: CheckNote[] = met.slice(0, IN_3D_NAMED).map(({ one, other }) => inDiagram({ kind: 'names-meet' as const, message: `In 3D the names of ${name(one)} and ${name(other)} run into each other. ${ROOM_IN_3D}`, shapes: [one.id, other.id] }, of))
  // Both views of the diagram are looked at, so that what takes two labels apart in one crowds none in the other.
  const above: Sight = { view: judged, routes: exactRoutes(judged), eye: null }
  const from: Sight | null = eye && { view, routes: exactRoutes(view), eye }
  const taken = visibleNodes(judged)
    .filter((node) => node.kind !== 'text' && (node.kind !== 'zone' || node.rotation % 90 === 0))
    .map((node) => (node.kind === 'zone' ? { node, box: footprintBounds(node), body: null } : { node, box: bodyOf(node), body: shrink(bodyOf(node), SLACK) }))
  const crowds = crowdedWords(above, from, taken.flatMap(({ body }) => body ?? []), IN_3D_NAMED, { steps: reading })
  const way = (cure: (typeof crowds)[number]['cure'], what: string): string => (cure ? `${sent({ op: 'updateConnector', ...within(of), ...cure })} takes ${what} apart.` : 'More room between their shapes, or fewer words.')
  const crowded = crowds.map(({ one, other, in3d, cure }) => inDiagram({ kind: 'labels-crowded' as const, message: `${in3d ? 'In 3D the' : 'The'} labels of ${nameConnector(judged, one)} and ${nameConnector(judged, other)} stand so close that they read as one. ${way(cure, 'them')}`, shapes: [], connectors: [one.id, other.id] }, of))
  const near = labelsNear(above, from, taken, crowds.flatMap(({ cure }) => cure ?? []), IN_3D_NAMED - crowded.length, reading).map(({ one, other, cure }): CheckNote => {
    const label = nameConnector(judged, one)
    if ('source' in other) return inDiagram({ kind: 'label-near' as const, message: `The labels of ${label} and ${nameConnector(judged, other)} nearly touch. ${way(cure, 'them')}`, shapes: [], connectors: [one.id, other.id] }, of)
    return inDiagram({ kind: 'label-near' as const, message: `The label of ${label} nearly touches ${other.kind === 'zone' ? 'the edge of ' : ''}${name(other)}. ${way(cure, 'the two')}`, shapes: [other.id], connectors: [one.id] }, of)
  })
  const notes = [...stands, ...hides, ...through, ...meet, ...covered, ...words, ...crowded, ...near]
  return { notes, ...(eye ? { in3d: startViewOf(view.views) ? ('start' as const) : ('usual' as const) } : {}) }
}

/**
 * `notesOfReading`, or null where they are left out: the check has not the steps left for them, or `reading` is
 * spent. A note stops no check: the findings are the same with it and without.
 */
function readOrLeftOut(flat: ArchDocument, diagram: ID | null, judged: ArchDocument, steps: CheckSteps, reading: CheckSteps): ReadIn | null {
  const crossed = flat.settings.layersApart ? STEPS_OF_TWO_CONNECTORS * Object.keys(judged.edges).length ** 2 : 0
  if (reading.spent || steps.left < STEPS_OF_A_NAME_IN_3D * Object.keys(judged.nodes).length + crossed) return null
  return withinSteps(() => notesOfReading(flat, diagram, judged, reading))
}

/** The one note of a check that left out what is hard to read in these diagrams. */
const readingLeftOut = (rows: readonly DiagramChecked[]): CheckNote =>
  inDiagram({ kind: 'reading-left-out', message: `What is hard to read was not looked for in ${rows.length > 1 ? `${rows.length} diagrams: ` : ''}${firstOf(rows.map(diagramNamed))}. The drawing is too large for that: look at a picture.`, shapes: [] }, rows.length === 1 ? (rows[0].diagram ?? undefined) : undefined)

const within = (diagram: ID | undefined): { diagram?: ID } => (diagram === undefined ? {} : { diagram })
/** An operation as it is to be sent. */
const sent = (operation: object): string => `Send ${JSON.stringify(operation)}: it`

const ROOM_IN_3D = 'More room between the rows, or a steeper saved view.'
const WORDS_IN_3D = '"labelAlong" moves words along their line.'

/** A shape by its words alone, where the sentence is of another: by its id where it has none. */
const named = (node: NodeItem): string => (node.label.trim() === '' ? node.id : name(node).slice(0, -` (${node.id})`.length))

/** How many shapes the note of the prompt names; the rest are counted. */
const PROMPTS_NAMED = 3

/**
 * The shapes of a diagram that say a prompt and whose first line that is not empty does not begin with it, as
 * ONE note: a file may bring such a label, and the app lays the sign only when the label is typed or sent again.
 */
function promptNotes(content: DiagramContent, diagram: ID | undefined): CheckNote[] {
  const lost = Object.values(content.nodes).filter((node) => node.style.prompt !== undefined && withPrompt(node.label, node.style.prompt) !== node.label)
  if (lost.length === 0) return []
  const more = lost.length > PROMPTS_NAMED ? ` and ${lost.length - PROMPTS_NAMED} more` : ''
  const message = `The first line of ${lost.slice(0, PROMPTS_NAMED).map(name).join(', ')}${more} does not begin with the prompt that the style of the shape says (style.prompt). Send its label again and the prompt is laid before it, or send "prompt": null in its style to take the prompt off.`
  return [inDiagram({ kind: 'prompt-missing' as const, message, shapes: lost.map((node) => node.id) }, diagram)]
}

/** How many parts the note of parts that nobody sees names; the rest are counted. */
const UNSEEN_NAMED = 3

/** The parts of figures whose opacity is so low that nobody sees them, as ONE note. */
function unseenPartNotes(content: DiagramContent, diagram: ID | undefined): CheckNote[] {
  const unseen = Object.values(content.nodes).flatMap((node) => (node.partsLook ?? []).filter(({ opacity = 1 }) => opacity < LEAST_SEEN_OPACITY).map(({ part }) => ({ node, part })))
  if (unseen.length === 0) return []
  const parts = unseen.slice(0, UNSEEN_NAMED).map(({ node, part }) => `part ${part} of ${name(node)}`).join(', ')
  const more = unseen.length > UNSEEN_NAMED ? ` and ${unseen.length - UNSEEN_NAMED} more` : ''
  const message = `Nobody sees ${parts}${more}: send the "parts" of the shape again with an "opacity" of ${LEAST_SEEN_OPACITY} or more there, or without that part.`
  return [inDiagram({ kind: 'part-unseen' as const, message, shapes: [...new Set(unseen.map(({ node }) => node.id))] }, diagram)]
}

function sankeyNotes(content: DiagramContent, diagram: ID | undefined): CheckNote[] {
  return sankeysSaid(content).laid.flatMap((laid) => {
    const uneven = unevenBars(content, laid)
    const notFollowed = barsNotFollowed(laid)
    return [
      ...(uneven.length === 0 ? [] : [inDiagram({ kind: 'sankey-uneven' as const, message: sankeyUneven(laid.sankey, uneven, name), shapes: uneven.map((one) => one.bar.id) }, diagram)]),
      ...(notFollowed.length === 0 ? [] : [inDiagram({ kind: 'sankey-not-followed' as const, message: sankeyNotFollowed(laid.sankey, notFollowed, name), shapes: notFollowed.map((bar) => bar.id) }, diagram)]),
    ]
  })
}

/**
 * The findings of a diagram that is being worked on: `content` is the root of `doc` or one of its sub-diagrams,
 * as it stands (the operations change shapes in place, and routes are remembered per object, so it is measured
 * on a copy). They are of its shapes and its connectors: whoever arranges asks here, and no loop is laid for it.
 * `asIs` leaves the copy out: for whoever changes nothing in place and asks of hundreds of drawings, as a tidy does.
 */
export function checkContent(doc: ArchDocument, content: DiagramContent, diagramId: ID | null, asIs = false): Finding[] {
  const view: ArchDocument = {
    ...doc,
    layers: content.layers,
    groundLayerId: content.groundLayerId,
    nodes: content.nodes,
    edges: content.edges,
    ...sankeysCarried(content),
    views: content.views,
    diagrams: undefined,
    openDiagramId: null,
    trail: [],
  }
  const steps = checkSteps()
  return measuredAs(doc, () => stopSaid(checkOpen(drawnFlat(asIs ? view : ownCopy(view), steps), diagramId ?? undefined, steps), steps, diagramId))
}

/** What is looked for in one diagram, which is the open (top-level) content of the document that is handed; `steps` are those of the whole check. */
type Looked = (open: ArchDocument, diagram: ID | undefined, steps: CheckSteps) => Finding[]

/**
 * Everything the check finds in one diagram: its shapes and connectors, then its loops, its Sankeys, its
 * layers and the colours of its names. Where the steps are spent, the shapes and connectors are those found until then, and the rest of that
 * diagram but the names is looked at all the same: it is little beside its routes and is laid without one. The
 * steps of the loops count where the check still runs.
 */
const checkWhole: Looked = (open, diagram, steps) => measuredAs(open, () => foundInOpen(open, diagram, steps))

const foundInOpen: Looked = (open, diagram, steps) => {
  const found = checkOpen(open, diagram, steps)
  if (!steps.spent) steps.count(STEPS_OF_A_LOOP * homeLoopsOf(open).length)
  return [...found, ...loopsWithNoRoom(open, diagram), ...sankeysCrowded(open, diagram), ...layersUnused(open, diagram), ...(steps.spent ? [] : namesUnread(open, diagram, steps))]
}

/** A diagram on its own as the flat view draws it: where the drawing says so, with its layers laid apart. */
function drawnFlat(view: ArchDocument, steps: CheckSteps): ArchDocument {
  return view.settings.layersApart && steps.count(layingSteps(view.nodes)) ? openLaidApart(view) : view
}

/** One diagram of a document, the main one (`null`) or a sub-diagram by id, as the flat view draws it. */
function openedFlat(doc: ArchDocument, diagramId: ID | null, steps: CheckSteps): ArchDocument | null {
  const view = opened(doc, diagramId)
  return view && drawnFlat(view, steps)
}

/** What is found in one diagram of a document: the main one (`null`) or a sub-diagram by id. */
function foundIn(doc: ArchDocument, diagramId: ID | null, look: Looked, steps: CheckSteps): Finding[] {
  const view = openedFlat(doc, diagramId, steps)
  return view ? look(view, diagramId ?? undefined, steps) : []
}

/** The one sentence of a check that stopped at its bound, as a finding of the diagram where it stopped. */
const stoppedIn = (diagramId: ID | null): Finding => inDiagram({ kind: 'too-large', message: TOO_LARGE, shapes: [], connectors: [] }, diagramId ?? undefined)

/** What a check found: where its steps are spent in `diagramId`, the one sentence first and then what it found until then. */
const stopSaid = (found: Finding[], steps: CheckSteps, diagramId: ID | null): Finding[] => (steps.spent ? [stoppedIn(diagramId), ...found] : found)

/** The diagrams of a document that has its main diagram open, in the order of the check: the main one (`null`) first, then every sub-diagram. */
const diagramsOf = (flat: ArchDocument): Array<ID | null> => [null, ...Object.keys(flat.diagrams ?? {})]

/** The findings of one diagram of a document: the main one (`null`) or a sub-diagram by id. */
export function checkDiagram(doc: ArchDocument, diagramId: ID | null = null): Finding[] {
  const steps = checkSteps()
  return stopSaid(foundIn(doc, diagramId, checkWhole, steps), steps, diagramId)
}

/** The findings of a whole document: the main diagram first, then every sub-diagram. */
export function checkDocument(doc: ArchDocument): Finding[] {
  const flat = flattenToRoot(doc)
  const steps = checkSteps()
  const findings: Finding[] = []
  for (const id of diagramsOf(flat)) {
    for (const finding of foundIn(flat, id, checkWhole, steps)) findings.push(finding)
    if (steps.spent) return stopSaid(findings, steps, id)
  }
  return findings
}

const TITLES: Record<FindingKind, [one: string, many: string]> = {
  overlap: ['shape overlaps another', 'shapes overlap'],
  stacked: ['pair of shapes is stacked across layers', 'pairs of shapes are stacked across layers'],
  through: ['connector runs through a shape', 'connectors run through shapes'],
  shared: ['pair of connectors shares a line', 'pairs of connectors share a line'],
  label: ['connector label lies on a shape', 'connector labels lie on shapes'],
  'empty-zone': ['zone is empty', 'zones are empty'],
  'tight-label': ['label does not fit its shape', 'labels do not fit their shapes'],
  loop: ['connector loops over itself', 'connectors loop over themselves'],
  'crowded-loop': ['loop has no room', 'loops have no room'],
  'sankey-crowded': ['Sankey is crowded', 'Sankeys are crowded'],
  'empty-layer': ['layer is empty', 'layers are empty'],
  'name-unread': ['name cannot be read', 'names cannot be read'],
  'copy-behind': ['original has changed since it was copied', 'originals have changed since they were copied'],
  'too-large': ['drawing is too large to check whole', 'drawings are too large to check whole'],
}

/**
 * True for a finding that arranging the shapes can cure. A connector that loops over itself is not one (its
 * held side or its bend points make the loop, wherever its shapes stand), and neither is a crowded Sankey (its
 * frame and its amounts place its bars), an empty layer, the colour of a name or a copy that is behind its original, so `layout` neither counts it among
 * what there is to fix nor among what the arrangement leaves: an agent told of a loop that reaches for `layout`
 * does not have its drawing moved for it.
 */
export function arrangingCures(finding: Finding): boolean {
  return finding.kind !== 'loop' && finding.kind !== 'sankey-crowded' && finding.kind !== 'empty-layer' && finding.kind !== 'name-unread' && finding.kind !== 'copy-behind'
}

/** What `loopsLeft` found in one diagram: its connectors that loop over themselves, and the steps that looking through it took. */
interface LoopsSeen {
  looping: Finding[]
  steps: number
}

/**
 * The connectors that loop over themselves as `loopsLeft` found them, diagram by diagram (`null`: the main one),
 * kept between layouts that follow one another: a layout changes the diagram that it arranges and no other.
 * `looking` hears each diagram before it is looked through.
 */
export interface LoopsKept {
  found: Map<ID | null, LoopsSeen>
  looking: (open: ArchDocument) => void
}

/** How the clause of `loopsLeft` ends where the check stopped at its bound before it had looked through every diagram: `rest` stands for the loops that it did not see. */
const notAllSeen = (rest: 'them' | 'more'): string => `, and this drawing is too large to look through whole for ${rest}: check_diagram names those it finds and the operation that straightens each.`

/** What arranging says of the connectors that loop over themselves where the check stopped at its bound before it had seen one. */
export const LOOPS_NOT_ALL_SEEN = `arranging does not straighten a connector that loops over itself${notAllSeen('them')}`

/**
 * What `layout` says of the connectors that loop over themselves, which it does not cure; null where none does.
 * They are those of the WHOLE drawing, whichever diagram is arranged (`arranged`: null for the main one): where
 * one stands in another diagram the clause says in which, since the arranged one may have nothing to fix. It
 * asks for the connectors alone: no loop is laid for it. With `kept` it opens and looks through the diagram
 * arranged and those that `kept` does not hold yet; a diagram that is kept is not opened again and counts the
 * steps that it took, so the clause is the same with `kept` and without. Where the check stops at its bound
 * before every diagram is looked through, the clause names the loops seen until then and says that the drawing
 * is too large to look through whole; nothing is kept of the diagram where it stopped.
 */
export function loopsLeft(doc: ArchDocument, arranged: ID | null, kept?: LoopsKept): string | null {
  const loopsOf: Looked = (open, diagram, steps) => {
    kept?.looking(open)
    return checkOpen(open, diagram, steps).filter((finding) => finding.kind === 'loop')
  }
  const flat = flattenToRoot(doc)
  const steps = checkSteps()
  const loops: Finding[] = []
  for (const id of diagramsOf(flat)) {
    const before = steps.taken
    const seen = id === arranged ? undefined : kept?.found.get(id)
    if (seen) steps.count(seen.steps)
    const found = seen?.looping ?? foundIn(flat, id, loopsOf, steps)
    if (steps.spent) break
    if (!seen) kept?.found.set(id, { looping: found, steps: steps.taken - before })
    loops.push(...found)
  }
  if (loops.length === 0) return steps.spent ? LOOPS_NOT_ALL_SEEN : null
  const places = [...new Set(loops.map((finding) => finding.diagram ?? MAIN_DIAGRAM))]
  const elsewhere = places.length === 1 && places[0] === (arranged ?? MAIN_DIAGRAM) ? '' : ` (${places.length === 1 ? `in ${places[0]}` : places.map((place) => `${loops.filter((finding) => (finding.diagram ?? MAIN_DIAGRAM) === place).length} in ${place}`).join(', ')})`
  const ending = steps.spent ? notAllSeen('more') : ': check_diagram names the operation that does, for each.'
  return `arranging does not straighten ${loops.length === 1 ? 'the connector that loops over itself' : `the ${loops.length} connectors that loop over themselves`}${elsewhere}${ending}`
}

/** `2 connectors run through shapes, 1 zone is empty` */
export function summarizeFindings(findings: readonly Finding[]): string {
  const counts = new Map<FindingKind, number>()
  for (const finding of findings) counts.set(finding.kind, (counts.get(finding.kind) ?? 0) + 1)
  return [...counts].map(([kind, count]) => `${count} ${TITLES[kind][count === 1 ? 0 : 1]}`).join(', ')
}

/** The clean answer: it lists what was looked for, and says what was not looked at. `filled`: whether each layer that is shown holds something. `in3d`: from which view 3D was judged, null where it was not. */
const nothingToFix = (filled: boolean, in3d: string | null): string =>
  `Nothing to fix: no shapes overlap, no connector runs through a shape, along another or round on itself, ${filled ? 'no shown layer is left empty, ' : ''}every label has room on its shape at the size the document draws it. ${in3d === null ? 'Judged in the flat view. In 3D: look at a picture.' : `Judged flat, and in 3D from ${in3d} only.`}`

/** The line above the notes of a check. */
const NOTED = 'Noted, nothing to fix:'
/** What a picture from another side may show. */
const SEEN_FROM_ONE_SIDE = (Object.keys(NOTE_KINDS) as Array<CheckNote['kind']>).filter((kind) => NOTE_KINDS[kind].oneSide)
const ANOTHER_CAMERA: Record<NonNullable<CheckReport['clearest']> | 'untried', string> = {
  clear: `A picture with the camera "${CLEAREST}" is taken from where none of this was found badly hidden.`,
  fewer: `A picture with the camera "${CLEAREST}" looks from where the least is hidden in 3D.`,
  none: `The camera "${CLEAREST}" finds no view that hides less. Make more room between the shapes.`,
  untried: `A picture with the camera "${CLEAREST}" looks from where the least is hidden in 3D.`,
}

/** The findings as text: a line that counts them, where it is known (`over`) a line on those that come from layers over one another, then one line each; with none the clean answer (`nothingToFix`). */
export function describeFindings(findings: readonly Finding[], limit = 40, filled = true, over?: LayersOver, in3d: string | null = null): string {
  if (findings.length === 0) return `${nothingToFix(filled, in3d)}\n`
  const lines = [`${findings.length} ${findings.length === 1 ? 'thing' : 'things'} to look at: ${summarizeFindings(findings)}.`, ...(over ? [layersOverSaid(over, findings.length)] : [])]
  for (const finding of findings.slice(0, limit)) lines.push(`- ${finding.diagram ? `[${finding.diagram}] ` : ''}${finding.message}`)
  if (findings.length > limit) lines.push(`- and ${findings.length - limit} more.`)
  return `${lines.join('\n')}\n`
}

/** One diagram of a document as the check counts it. */
export interface DiagramChecked extends Level {
  /** How many of the findings are in it; absent for a diagram that was not checked. */
  findings?: number
  /** How many names a picture of the whole diagram, at the usual size, draws again beside their shapes (`smallNames`); absent where none. */
  smallNames?: number
  /** From which view its 3D was judged: the one that it opens with (`start`), or the usual one; absent where 3D was not judged. */
  in3d?: 'start' | 'usual'
}

/** What the check found, and what it looked at. */
export interface CheckReport {
  findings: Finding[]
  /** What is worth a look and is nothing to fix; left out where there is none. */
  notes?: CheckNote[]
  /** Every diagram that was checked, the main one first. */
  checked: DiagramChecked[]
  /** The diagrams that were not checked: with `diagram` asked the others, and those after the one where the check stopped at its bound. */
  notChecked: DiagramChecked[]
  /** Of a check that a door answers (`checkAnswered`), where findings come from layers that lie over one another: how many, and the operation. */
  layersOver?: LayersOver
  /**
   * Of a check that a door answers, where notes say that something is hidden in 3D: whether the clearest view
   * (./clearestView.ts) of each such diagram hides none of it (`clear`), less, or no less (`none`). Absent where a
   * diagram is too large for the check to try it.
   */
  clearest?: 'clear' | 'fewer' | 'none'
}

/**
 * The check of a document as every door gives it: the findings, and which diagrams they were looked for in.
 * With nothing asked, every diagram: the main one, then each diagram inside a shape.
 * `steps` are those of this one check, over all its diagrams, and `reading` those of its notes on what is hard to
 * read; a row hands its own to count them.
 * `notes: false` is for a caller that reads the findings alone: how the drawing reads in 3D and which names a picture
 * draws small are not worked out. The crossings are still looked for, for they take steps.
 * @throws AskedError for a `diagram` that names none
 */
export function checkReport(doc: ArchDocument, asked: CheckAsked = {}, steps: CheckSteps = checkSteps(), { notes: withNotes = true, reading = checkSteps(READING_STEPS_AT_MOST) }: { notes?: boolean; reading?: CheckSteps } = {}): CheckReport {
  const flat = flattenToRoot(doc)
  const only = diagramAsked(flat, asked)
  const findings: Finding[] = []
  const notes: CheckNote[] = []
  const checked: DiagramChecked[] = []
  const notChecked: DiagramChecked[] = []
  const notRead: DiagramChecked[] = []
  const openers = openersOf(flat)
  for (const row of levelsOf(flat, openers)) {
    if (steps.spent || (only !== undefined && row.diagram !== only)) {
      notChecked.push(row)
      continue
    }
    // One view of the diagram for the whole row: the names of its picture are told from the routes that the check worked out.
    const view = openedFlat(flat, row.diagram, steps)
    const found = view ? checkWhole(view, row.diagram ?? undefined, steps) : []
    // One by one, so that the list may be of any length.
    for (const finding of found) findings.push(finding)
    const crossing = view && !steps.spent ? crossingsNote(view, row.diagram ?? undefined, steps) : []
    if (steps.spent) {
      findings.unshift(stoppedIn(row.diagram))
      checked.push({ ...row, findings: found.length + 1 })
      continue
    }
    const content = row.diagram === null ? flat : flat.diagrams?.[row.diagram]
    if (content) notes.push(...notesOf(content, row.diagram ?? undefined), ...emptyNotes(content, row.diagram ?? undefined, openers.get(row.diagram ?? '') ?? [], flat.settings.showLayerPlanes), ...crossing)
    const read = view && withNotes ? readOrLeftOut(flat, row.diagram, view, steps, reading) : { notes: [] }
    if (read) notes.push(...read.notes)
    else notRead.push(row)
    const small = view && withNotes ? smallNamesIn(view, PICTURE_SIZE).length : 0
    checked.push({ ...row, findings: found.length, ...(small > 0 ? { smallNames: small } : {}), ...(read?.in3d ? { in3d: read.in3d } : {}) })
  }
  if (notRead.length > 0) notes.push(readingLeftOut(notRead))
  return { findings, ...(notes.length > 0 ? { notes } : {}), checked, notChecked }
}

/** A diagram of more shapes and connectors is not looked at from other sides by the check: ten views of it would take longer than the check. */
const SIDES_TRIED_TO = 60
/** …and of a drawing with more such diagrams none is. */
const SIDES_TRIED_IN = 5

/** Whether the clearest view of each diagram with a note on what 3D hides shows it. */
function clearestOf(doc: ArchDocument, { notes = [] }: CheckReport): CheckReport['clearest'] {
  const inside = [...new Set(notes.flatMap((note) => (SEEN_FROM_ONE_SIDE.includes(note.kind) ? [note.diagram ?? null] : [])))]
  if (inside.length === 0 || inside.length > SIDES_TRIED_IN) return undefined
  const flat = flattenToRoot(doc)
  let [clear, fewer] = [true, false]
  for (const diagram of inside) {
    const view = opened(flat, diagram)
    if (!view || Object.keys(view.nodes).length + Object.keys(view.edges).length > SIDES_TRIED_TO) return undefined
    const best = clearestView(view, PICTURE_SIZE)
    if (!best) return undefined
    clear &&= best.faults === 0
    fewer ||= best.faults < faultsFrom(startViewOf(view.views), view, PICTURE_SIZE).length
  }
  return clear ? 'clear' : fewer ? 'fewer' : 'none'
}

/**
 * The check of a document as a door answers it: `checkReport`, whether another side shows what 3D hides, and where
 * findings come from layers that lie over one another in the flat view how many they are, told by a second check of those diagrams with their layers laid
 * apart, within what the bound of the first leaves. The sentence of each of them then names that cure.
 * @throws AskedError for a `diagram` that names none
 */
export function checkAnswered(doc: ArchDocument, asked: CheckAsked = {}, steps: CheckSteps = checkSteps()): CheckReport {
  const plain = checkReport(doc, asked, steps)
  const clearest = clearestOf(doc, plain)
  const report: CheckReport = clearest ? { ...plain, clearest } : plain
  const over = steps.spent || doc.settings.layersApart ? null : layersOver(doc, report.findings, checkWhole, steps)
  if (!over) return report
  return { ...report, findings: report.findings.map((finding) => (over.gone.has(finding) ? turnedToLayers(finding) : finding)), layersOver: over.said }
}

const counted = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`

/** `g2 "Inside Back"`, or `main`. */
const diagramNamed = (row: DiagramChecked): string => (row.diagram === null ? MAIN_DIAGRAM : insideNamed({ id: row.diagram, name: row.name ?? '' }))

/** The view that 3D was judged from, in words; null where a diagram with something in it was not judged so. */
function judgedFrom(rows: readonly DiagramChecked[]): string | null {
  const from = new Set(rows.filter((row) => row.shapes > 0).map((row) => row.in3d))
  if (from.size === 0 || from.has(undefined)) return null
  return from.size > 1 ? 'opening views' : from.has('start') ? 'the start view' : 'the usual view'
}

/** The check as text: the findings, then every diagram that was looked at with what was found in it, and with `diagram` asked the ones that were not. */
export function describeCheck(report: CheckReport, limit?: number): string {
  const all = report.checked.length + report.notChecked.length
  const noted = (report.notes ?? []).map((note) => `- ${note.diagram ? `[${note.diagram}] ` : ''}${note.message}`)
  if (report.notes?.some((note) => SEEN_FROM_ONE_SIDE.includes(note.kind))) noted.push(ANOTHER_CAMERA[report.clearest ?? 'untried'])
  // A layer that a note names is empty, and so is every layer of a diagram with no shape.
  const filled = !(report.notes ?? []).some((note) => note.kind === 'empty-layer') && report.checked.every((row) => row.shapes > 0)
  const lines = [describeFindings(report.findings, limit, filled, report.layersOver, judgedFrom(report.checked)).trimEnd(), ...(noted.length > 0 ? [NOTED, ...noted] : []), `Checked ${counted(report.checked.length, 'diagram')}${report.notChecked.length > 0 ? ` of ${all}` : ''}:`]
  for (const row of report.checked) {
    const inside = row.inside ? ` (inside ${show(row.inside)})` : ''
    // What a picture does to names is said with the diagram and is no finding: the check is of the drawing as the document draws it.
    const names = row.smallNames ? `. In a picture of the whole diagram ${smallWords(row.smallNames)} Take the picture in parts or shorten the names.` : ''
    lines.push(`- ${diagramNamed(row)}${inside}: ${counted(row.shapes, 'shape')}, ${counted(row.connectors, 'connector')}: ${row.findings ? `${row.findings} to look at` : 'nothing to fix'}${names}`)
  }
  // After a check that stopped at its bound the others were not reached: asking for them all would stop there again.
  const stopped = report.findings[0]?.kind === 'too-large'
  if (report.notChecked.length > 0) lines.push(`Not checked: ${report.notChecked.map(diagramNamed).join(', ')}.${stopped ? '' : ' Leave "diagram" out to check them all.'}`)
  return `${lines.join('\n')}\n`
}
