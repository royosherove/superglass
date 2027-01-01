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
import { bandSteps, checkSteps, CheckStopped, findingSteps, labelSteps, layingSteps, layoutWritten, PICTURE_OF_A_PART, READING_STEPS_AT_MOST, ROUTES_OF_A_LOOP, routeSteps, STEPS_OF_A_BEND_POINT, STEPS_OF_A_LEG_AT_A_SHAPE, STEPS_OF_A_SEARCH_STEP, STEPS_OF_A_LOOP, STEPS_OF_A_SANKEY_AT_A_SHAPE, STEPS_OF_A_ZONE, STEPS_OF_A_ZONE_EDGE, STEPS_OF_TWO_BEND_POINTS, STEPS_OF_TWO_CONNECTORS, STEPS_OF_TWO_LEGS, tooLargeSaid, widthSteps, withinSteps } from './checkBound'
import type { CheckSteps } from './checkBound'
import { bodyOf, firstOf, inDiagram, name, nameConnector, SHARED_MIN, shrink, SLACK, straddles } from './checkShared'
import { CLEAREST, clearestView, faultsFrom, LOW_VIEW } from './clearestView'
import { cutsBetween, drawnConnectors, planLegs } from './connectorCrossings'
import { coveredNames, coveredSaid } from './coveredNames'
import { emptyDiagramSaid, emptyLayersOf, namedLayersSaid, unusedLayerSaid } from './emptySaid'
import { LONGEST_SHOWN, show, showSome } from './fields'
import { homeLoopCrowded, homeLoopUnseen } from './homeLoopSaid'
import type { LoopFound } from './homeLoopSaid'
import { overIn } from './crowdedWords'
import { DIAGRAMS_TRIED } from './connectorNotes'
import { edgeNotes, STEPS_OF_THE_EDGE_TRIES } from './edgeNotes'
import { joinNotes, STEPS_OF_THE_TRIES } from './joinNotes'
import { loopCuresTried, STEPS_OF_THE_LOOP_TRIES } from './loopCures'
import type { Straightened } from './loopCures'
import { layersOver, layersOverSaid, turnedToLayers, withCure } from './layersOver'
import type { LayersOver } from './layersOver'
import { levelsOf, openersOf } from './levels'
import type { Level } from './levels'
import { unreadFound, unreadNames } from './namesRead'
import { leftSmallIn, opened, PICTURE_SIZE, smallNamesIn, smallWords } from './pictureNames'
import { readOrLeftOut } from './readingNotes'
import { smallNamesStep } from './smallNames'
import { segmentHits } from './segmentHits'
import { barsNotFollowed, fullestColumn, namesRoom, sankeyCrowded, sankeyNotFollowed, sankeysSaid, sankeyUneven, thinBands, unevenBars } from './sankeyRead'

/**
 * A check of the picture, in words: the things a person would see at once and a program cannot see at all
 * without looking. Shapes on top of each other, a connector that runs through a shape or along another
 * connector (which makes the picture state a relationship that is not in the diagram), a connector that loops
 * over itself, a connector label that lands on a shape, a zone with nothing in it, a label the app cannot fit
 * on its shape, a name under a shape that another shape covers; a loop, the line from one shape out to another and back, that lies over another loop or
 * that nobody can see; a Sankey with more bars in a column than it has room to name; the layer that a diagram
 * started with, left empty; and a name in a colour that cannot be told from what it stands on. A bar of a Sankey that takes in and sends on unequal amounts, an empty layer that
 * somebody named and an empty diagram inside a shape are noted and are no findings: they may be meant.
 *
 * It measures the routes the app itself draws (`geometry/routing.ts`), so what it reports is what the 2D view,
 * the exports and the 3D view show. A drawing that asks for its layers apart in the flat view is judged so. What is
 * hard to read, such as a name that a shape hides in 3D, is found in ./readingNotes.ts. Pure: nothing is changed.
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
  /** The labels of two connectors lie on each other, so that neither can be read. */
  | 'words-over'
  /** A zone has no shape inside it. */
  | 'empty-zone'
  /** A shape's label does not fit on its face at the smallest letters the app draws. */
  | 'tight-label'
  /** The name written under a shape is covered by another shape of its layer in the flat view (./coveredNames.ts). */
  | 'name-covered'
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
  /** A connector comes onto the line of another under the words of that one (./arrowsJoined.ts). */
  'joined-in-words': { oneSide: false },
  /** A connector arrives at a shape at the point where another leaves it. */
  'joined-at-end': { oneSide: false },
  /** A connector runs along the edge of a shape that it does not join (./edgeRuns.ts). */
  'along-edge': { oneSide: false },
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
  /** In 3D names are too small to read, and nothing shows them larger. */
  'small-in-3d': { oneSide: false },
  /** The labels of two connectors read as one, in the flat view or in 3D. */
  'labels-crowded': { oneSide: false },
  /** A label nearly touches something in the flat view. */
  'label-near': { oneSide: false },
  /** The words of a connector lie on the line of another in the flat view. */
  'words-on-line': { oneSide: false },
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
  /** Of two connectors that meet so that one is taken for the other both, the one that arrives first; of words on an arrowhead and of crowded labels the connectors whose words they are; of words on a line that of the words and that of the line, or of several all whose words they are; of a name with a line through it, and of a line along the edge of a shape, the connector of that line. */
  connectors?: ID[]
  /** Of empty layers alone: those layers. */
  layers?: ID[]
  /** The sub-diagram it is in; absent for the main diagram. */
  diagram?: ID
}

/** The body of a shape as the check reads it, for whoever lays shapes and connectors by it. */
export { bodyOf, SHARED_MIN, shrink, SLACK }

/** How close two parallel legs must be to read as one line. */
const SAME_LINE = 3

/** True when the name of the shape is a caption underneath it. */
export function hasCaption(node: NodeItem): boolean {
  return node.label.trim() !== '' && KINDS[node.kind].labelPlacement === 'below'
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
  if (connectorTextSize(edge, doc.settings) <= CONNECTOR_TEXT_SIZE) return 'The connector is too short or hidden there: route it another way, or make room.'
  return `The connector is too short or hidden there: route it another way, make room, or lower the text size: ${textSizeSaidBy(edge)}.`
}

export const textSizeSaidBy = (edge: EdgeItem): string => (edge.style.fontSize === undefined ? '"connectorFontSize" in setSettings' : '"fontSize" in the "style" of the connector')

/** How to mend two labels that lie on each other. */
function wordsOverCure(edges: readonly EdgeItem[], doc: ArchDocument): string {
  const large = edges.find((edge) => connectorTextSize(edge, doc.settings) > CONNECTOR_TEXT_SIZE)
  return `Move one of them along its line with "labelAlong", ${large ? `make room, or lower the text size: ${textSizeSaidBy(large)}.` : 'or make room.'}`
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
export function loopWay(doc: ArchDocument, edge: EdgeItem, points: readonly Vec3[]): LoopWay | null {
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

/** Of the findings on connectors that loop over themselves: how the operation that ends the sentence leaves the connector. None where nothing straightens it. */
const straightenedBy = new WeakMap<Finding, Straightened>()

/** The finding for a connector that loops over itself in the `way` that `loopWay` found. Its sentence ends in the operation that straightens the connector; whether the drawing gains by it is tried in ./loopCures.ts. */
function loopFinding(doc: ArchDocument, edge: EdgeItem, points: readonly Vec3[], where: Pick<Finding, 'diagram'>, way: LoopWay): Finding {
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
  const op = cure ? `${cure.say}: { "op": "updateConnector", ${where.diagram === undefined ? '' : `"diagram": "${where.diagram}", `}"connector": "${edge.id}", ${cure.fields} }` : 'Move a shape or its bend points ("waypoints"): no change of its sides or bend points alone straightens it.'
  const finding = withCure({ kind: 'loop', shapes: [], connectors: [edge.id], ...where }, `Connector ${nameConnector(doc, edge)} ${what}.`, op)
  if (cure) straightenedBy.set(finding, { edge: cure.make(edge), fields: cure.fields })
  return finding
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

/** Walks one diagram for `checkOpen` and lays what it finds in `findings`; `steps` end the walk by throwing, and hold how far it came. */
function lookOpen(doc: ArchDocument, diagram: ID | undefined, steps: CheckSteps, findings: Finding[]): void {
  steps.whole = 0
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
  const layerName = (id: ID): string => show(doc.layers.find((layer) => layer.id === id)?.name ?? id)

  // Each shape's rectangle is drawn in once: every two shapes are held against each other, and a large drawing has no time to draw one in for each pair.
  const slim = solid.map((node) => shrink(rect.get(node.id) as Rect2, SLACK))
  for (let i = 0; i < solid.length; i++) {
    steps.take(solid.length - i - 1)
    const a = solid[i]
    for (let j = i + 1; j < solid.length; j++) {
      if (!intersects(slim[i], slim[j])) continue
      const b = solid[j]
      if (a.layerId === b.layerId) add('overlap', `${name(a)} and ${name(b)} overlap on layer ${layerName(a.layerId)}.`, [a.id, b.id])
      else add('stacked', `${name(a)} on ${layerName(a.layerId)} and ${name(b)} on ${layerName(b.layerId)} are on top of each other in the 2D view and the flat exports.`, [a.id, b.id])
    }
  }
  steps.whole += 1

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
      if (straddles(rect.get(node.id) as Rect2, frame)) add('overlap', `${name(node)} straddles the edge of zone ${name(zone)}.`, [node.id, zone.id])
    }
  }
  steps.whole += 1

  // A bar of a Sankey is too slim to carry its name: its words lie beside it, and `sankeysCrowded` says where a column has no room for them.
  steps.take(STEPS_OF_A_SANKEY_AT_A_SHAPE * sankeysHeld(doc) * Object.keys(doc.nodes).length)
  const sankeys = sankeysSaid(doc)
  for (const node of solid) {
    if (sankeys.sankeyOfBar(node.id)) continue
    steps.take(labelSteps(node.label))
    const tight = tightLabel(node)
    if (tight) add('tight-label', tightLabelWords(node, tight), [node.id])
  }
  steps.whole += 1

  for (const covered of coveredNames(doc, steps, (id) => sankeys.sankeyOfBar(id) !== undefined)) add('name-covered', coveredSaid(covered, diagram), [covered.name.id, covered.by.id])
  steps.whole += 1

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
      keep(loopFinding(doc, edge, route.points, where, way))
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
        addCured('label', `The label ${show(label)} of connector ${edge.id} lies on ${names}.`, labelCure(edge, doc), named, [edge.id])
      }
    }
  }
  steps.take(edges.reduce((sum, { label }) => sum + widthSteps(label), 0))
  for (const two of overIn({ view: doc, routes, eye: null }, steps).values()) {
    addCured('words-over', `The labels of ${two.map((edge) => nameConnector(doc, edge)).join(' and ')} lie on each other.`, wordsOverCure(two, doc), [], two.map(({ id }) => id))
  }
  steps.whole += 1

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
  steps.whole += 1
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
    steps.whole += 1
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

/** The one note of a check that left out what is hard to read in these diagrams. Those with shapes that overlap (`findings`) are to be arranged first: a picture of a heap shows nothing. */
function readingLeftOut(rows: readonly DiagramChecked[], findings: readonly Finding[]): CheckNote {
  const heaped = new Set(findings.flatMap(({ kind, diagram }) => (kind === 'overlap' ? [diagram ?? null] : [])))
  const heaps = rows.filter(({ diagram }) => heaped.has(diagram))
  const arrange = `too large or too crowded for that: arrange the shapes with ${firstOf(heaps.map(({ diagram }) => layoutWritten(diagram)))}, then check again.${heaps.length < rows.length ? ' Of the others look at a picture.' : ''}`
  const next = heaps.length > 0 ? arrange : 'too large for that: look at a picture.'
  return inDiagram({ kind: 'reading-left-out', message: `What is hard to read was not looked for in ${rows.length > 1 ? `${rows.length} diagrams: ` : ''}${firstOf(rows.map(diagramNamed))}. The drawing is ${next}`, shapes: [] }, rows.length === 1 ? (rows[0].diagram ?? undefined) : undefined)
}

/** The notes on connectors that meet so that one is taken for the other (./joinNotes.ts), and on those that run along the edge of a shape that they do not join (./edgeNotes.ts), held against what the check `found`. None where `reading` is spent: the note of what was left out says so. */
const joinedNotes = (view: ArchDocument, diagram: ID | undefined, found: readonly Finding[], reading: CheckSteps, { joins, edges }: CheckTries): CheckNote[] =>
  ([[joinNotes, joins], [edgeNotes, edges]] as const).flatMap(([notesOn, triesOfAll]) => measuredAs(view, () => withinSteps(() => notesOn(view, diagram, reading, found, (tried, tries) => checkWhole(tried, diagram, tries), triesOfAll))) ?? [])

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
 * `asIs` leaves the copy out: for whoever changes nothing in place and asks of many drawings, as an import does.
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

/** The steps of the operations that one check tries on the drawing before it says them, over every diagram. */
export interface CheckTries {
  /** Those that straighten loops (./loopCures.ts). */
  loops: CheckSteps
  /** Those that lead two connectors apart (./joinNotes.ts). */
  joins: CheckSteps
  /** Those that lead a connector clear of an edge (./edgeNotes.ts). */
  edges: CheckSteps
}

export const checkTries = (): CheckTries => ({
  loops: checkSteps(STEPS_OF_THE_LOOP_TRIES),
  joins: checkSteps(DIAGRAMS_TRIED * STEPS_OF_THE_TRIES),
  edges: checkSteps(DIAGRAMS_TRIED * STEPS_OF_THE_EDGE_TRIES),
})

/** What was found in one diagram, each loop with the operation that straightens it only where nothing else comes of it. */
const loopsTried = (open: ArchDocument, found: Finding[], diagram: ID | undefined, { loops }: CheckTries): Finding[] =>
  found.some((finding) => straightenedBy.has(finding)) ? measuredAs(open, () => loopCuresTried(open, found, (finding) => straightenedBy.get(finding), (tried, tries) => checkOpen(tried, diagram, tries), loops)) : found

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

/** What a check says first where it stopped at its bound in `diagramId`. `found`: what it found until then in every diagram; `before`: the steps that the diagrams before that one took. */
function stoppedIn(diagramId: ID | null, found: readonly Finding[], steps: CheckSteps, before = 0): Finding {
  const overlap = found.some(({ kind, diagram }) => kind === 'overlap' && (diagram ?? null) === diagramId)
  const message = tooLargeSaid({ diagram: diagramId, whole: steps.whole, found: found.length > 0, overlap, late: before > steps.taken / 2 })
  return inDiagram({ kind: 'too-large', message, shapes: [], connectors: [] }, diagramId ?? undefined)
}

/** What a check found: where its steps are spent in `diagramId`, the finding that says so first and then what it found until then. */
const stopSaid = (found: Finding[], steps: CheckSteps, diagramId: ID | null, before?: number): Finding[] => (steps.spent ? [stoppedIn(diagramId, found, steps, before), ...found] : found)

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
    const before = steps.taken
    for (const finding of foundIn(flat, id, checkWhole, steps)) findings.push(finding)
    if (steps.spent) return stopSaid(findings, steps, id, before)
  }
  return findings
}

const TITLES: Record<FindingKind, [one: string, many: string]> = {
  overlap: ['shape overlaps another', 'shapes overlap'],
  stacked: ['pair of shapes is stacked across layers', 'pairs of shapes are stacked across layers'],
  through: ['connector runs through a shape', 'connectors run through shapes'],
  shared: ['pair of connectors shares a line', 'pairs of connectors share a line'],
  label: ['connector label lies on a shape', 'connector labels lie on shapes'],
  'words-over': ['pair of connector labels lies on each other', 'pairs of connector labels lie on each other'],
  'empty-zone': ['zone is empty', 'zones are empty'],
  'tight-label': ['label does not fit its shape', 'labels do not fit their shapes'],
  'name-covered': ['name is covered by a shape', 'names are covered by shapes'],
  loop: ['connector loops over itself', 'connectors loop over themselves'],
  'crowded-loop': ['loop has no room', 'loops have no room'],
  'sankey-crowded': ['Sankey is crowded', 'Sankeys are crowded'],
  'empty-layer': ['layer is empty', 'layers are empty'],
  'name-unread': ['name cannot be read', 'names cannot be read'],
  'copy-behind': ['original has changed since it was copied', 'originals have changed since they were copied'],
  'too-large': ['drawing was not checked whole', 'drawings were not checked whole'],
}

/**
 * True for a finding that arranging the shapes can cure. A connector that loops over itself is not one (its
 * held side or its bend points make the loop, wherever its shapes stand), and neither is a crowded Sankey (its
 * frame and its amounts place its bars), two labels on each other (they slide along their lines), an empty layer, the colour of a name or a copy that is behind its original, so `layout` neither counts it among
 * what there is to fix nor among what the arrangement leaves: an agent told of a loop that reaches for `layout`
 * does not have its drawing moved for it.
 */
export function arrangingCures(finding: Finding): boolean {
  return finding.kind !== 'loop' && finding.kind !== 'words-over' && finding.kind !== 'sankey-crowded' && finding.kind !== 'empty-layer' && finding.kind !== 'name-unread' && finding.kind !== 'copy-behind'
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

/** How the clause of `loopsLeft` ends where the check stopped at its bound before it had looked through every diagram, with some seen. */
const MORE_NOT_SEEN = ', and this drawing is too large or too crowded to look through whole for more: the check names those it finds and says what to do for each.'

/**
 * What a layout says where the check stopped at its bound before it had seen a connector that loops over itself:
 * the one sentence on what was not checked (./layoutCures.ts does not count the bound among what the arrangement
 * leaves). It names no check of the whole drawing, which would stop at the same bound.
 */
export const LAYOUT_NOT_CHECKED = `the layout is done, and the drawing was not checked to the end: it is too large or too crowded for one check. To see how it came out, ${PICTURE_OF_A_PART}.`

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
  if (loops.length === 0) return steps.spent ? LAYOUT_NOT_CHECKED : null
  const places = [...new Set(loops.map((finding) => finding.diagram ?? MAIN_DIAGRAM))]
  const elsewhere = places.length === 1 && places[0] === (arranged ?? MAIN_DIAGRAM) ? '' : ` (${places.length === 1 ? `in ${places[0]}` : places.map((place) => `${loops.filter((finding) => (finding.diagram ?? MAIN_DIAGRAM) === place).length} in ${place}`).join(', ')})`
  const ending = steps.spent ? MORE_NOT_SEEN : ': the check says what to do, for each.'
  return `arranging does not straighten ${loops.length === 1 ? 'the connector that loops over itself' : `the ${loops.length} connectors that loop over themselves`}${elsewhere}${ending}`
}

/** `2 connectors run through shapes, 1 zone is empty` */
export function summarizeFindings(findings: readonly Finding[]): string {
  const counts = new Map<FindingKind, number>()
  for (const finding of findings) counts.set(finding.kind, (counts.get(finding.kind) ?? 0) + 1)
  return [...counts].map(([kind, count]) => `${count} ${TITLES[kind][count === 1 ? 0 : 1]}`).join(', ')
}

/** The clean answer: it lists what was looked for, and says what was not looked at. `filled`: whether each layer that is shown holds something. `in3d`: from which view 3D was judged, null where it was not; `low`: because those views are too low for it. */
const nothingToFix = (filled: boolean, in3d: string | null, low: boolean): string =>
  `Nothing to fix: no shapes overlap, no connector runs through a shape, along another or round on itself, ${filled ? 'no shown layer is left empty, ' : ''}every label has room on its shape at the size the document draws it. ${in3d === null ? `Judged in the flat view. ${low ? LOW_VIEW : 'In 3D: look at a picture.'}` : `Judged flat, and in 3D from ${in3d} only.`}`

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
export function describeFindings(findings: readonly Finding[], limit = 40, filled = true, over?: LayersOver, in3d: string | null = null, low = false): string {
  if (findings.length === 0) return `${nothingToFix(filled, in3d, low)}\n`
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
  /** How many of those names such a picture does not draw again, for want of room (`leftSmallIn`): they stay small. Absent where none. */
  smallNamesLeft?: number
  /** What makes those names large enough, as a sentence: a larger picture, or parts of the diagram (`smallNamesStep`). Absent where none is small. */
  smallNamesStep?: string
  /** From which view its 3D was judged: the one that it opens with (`start`), or the usual one; absent where 3D was not judged. */
  in3d?: 'start' | 'usual'
  /** True where it opens with a view that is too low for its names to be judged in 3D. */
  low?: true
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
 * read, and `tries` those of the operations that it tries; a row hands its own to count them.
 * `notes: false` is for a caller that reads the findings alone: how the drawing reads in 3D and which names a picture
 * draws small are not worked out, and the operations for loops are not tried on the whole drawing. The crossings are still looked for, for they take steps.
 * @throws AskedError for a `diagram` that names none
 */
export function checkReport(doc: ArchDocument, asked: CheckAsked = {}, steps: CheckSteps = checkSteps(), { notes: withNotes = true, reading = checkSteps(READING_STEPS_AT_MOST), tries = checkTries() }: { notes?: boolean; reading?: CheckSteps; tries?: CheckTries } = {}): CheckReport {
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
    const before = steps.taken
    // One view of the diagram for the whole row: the names of its picture are told from the routes that the check worked out.
    const view = openedFlat(flat, row.diagram, steps)
    const looked = view ? checkWhole(view, row.diagram ?? undefined, steps) : []
    const found = view && withNotes && !steps.spent ? loopsTried(view, looked, row.diagram ?? undefined, tries) : looked
    // One by one, so that the list may be of any length.
    for (const finding of found) findings.push(finding)
    const crossing = view && !steps.spent ? crossingsNote(view, row.diagram ?? undefined, steps) : []
    if (steps.spent) {
      findings.unshift(stoppedIn(row.diagram, findings, steps, before))
      checked.push({ ...row, findings: found.length + 1 })
      continue
    }
    const content = row.diagram === null ? flat : flat.diagrams?.[row.diagram]
    if (content) notes.push(...notesOf(content, row.diagram ?? undefined), ...emptyNotes(content, row.diagram ?? undefined, openers.get(row.diagram ?? '') ?? [], flat.settings.showLayerPlanes), ...crossing)
    if (view && withNotes) notes.push(...joinedNotes(view, row.diagram ?? undefined, found, reading, tries))
    const read = view && withNotes ? readOrLeftOut(flat, row.diagram, view, steps, reading) : { notes: [] }
    if (read) notes.push(...read.notes)
    else notRead.push(row)
    const small = view && withNotes ? smallNamesIn(view, PICTURE_SIZE) : []
    const left = view && read ? leftSmallIn(view, PICTURE_SIZE, small).length : 0
    checked.push({ ...row, findings: found.length, ...(view && small.length > 0 ? { smallNames: small.length, smallNamesStep: smallNamesStep(view, small.length, !!read && left === 0) } : {}), ...(left > 0 ? { smallNamesLeft: left } : {}), ...(read?.in3d ? { in3d: read.in3d } : {}), ...(read?.low ? { low: true } : {}) })
  }
  if (notRead.length > 0) notes.push(readingLeftOut(notRead, findings))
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

/** Whether every diagram that was not judged in 3D opens with a view that is too low for it. */
const allLow = (rows: readonly DiagramChecked[]): boolean => rows.some((row) => row.low) && rows.every((row) => row.shapes === 0 || row.in3d !== undefined || row.low === true)

/** The check as text: the findings, then every diagram that was looked at with what was found in it, and with `diagram` asked the ones that were not. */
export function describeCheck(report: CheckReport, limit?: number): string {
  const all = report.checked.length + report.notChecked.length
  const noted = (report.notes ?? []).map((note) => `- ${note.diagram ? `[${note.diagram}] ` : ''}${note.message}`)
  if (report.notes?.some((note) => SEEN_FROM_ONE_SIDE.includes(note.kind))) noted.push(ANOTHER_CAMERA[report.clearest ?? 'untried'])
  // A layer that a note names is empty, and so is every layer of a diagram with no shape.
  const filled = !(report.notes ?? []).some((note) => note.kind === 'empty-layer') && report.checked.every((row) => row.shapes > 0)
  const lines = [describeFindings(report.findings, limit, filled, report.layersOver, judgedFrom(report.checked), allLow(report.checked)).trimEnd(), ...(noted.length > 0 ? [NOTED, ...noted] : []), `Checked ${counted(report.checked.length, 'diagram')}${report.notChecked.length > 0 ? ` of ${all}` : ''}:`]
  for (const row of report.checked) {
    const inside = row.inside ? ` (inside ${show(row.inside)})` : ''
    // What a picture does to names is said with the diagram and is no finding: the check is of the drawing as the document draws it.
    const names = row.smallNames ? `. In a picture of ${PICTURE_SIZE.width} x ${PICTURE_SIZE.height} px ${smallWords(row.smallNames, row.smallNamesLeft)}${row.smallNamesStep ? ` ${row.smallNamesStep}` : ''}` : ''
    lines.push(`- ${diagramNamed(row)}${inside}: ${counted(row.shapes, 'shape')}, ${counted(row.connectors, 'connector')}: ${row.findings ? `${row.findings} to look at` : 'nothing to fix'}${names}`)
  }
  // After a check that stopped at its bound the others were not reached: asking for them all would stop there again.
  const stopped = report.findings[0]?.kind === 'too-large'
  if (report.notChecked.length > 0) lines.push(`Not checked: ${report.notChecked.map(diagramNamed).join(', ')}.${stopped ? ' Check each of them alone.' : ' Leave "diagram" out to check them all.'}`)
  return `${lines.join('\n')}\n`
}
