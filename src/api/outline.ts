import { CLASSIC_THEME } from '../art/registry'
import { glowOf } from '../look/glow'
import type { SaysGlow } from '../look/glow'
import { INKS_DRAWN } from '../look/labelInks'
import { documentBackground } from '../model/backgroundOf'
import { DRAWING_LOOKS, GRID_STYLES, NODE_ROLES, NODE_ROUTINGS, PROJECTIONS } from '../model/choices'
import { isHexColor } from '../model/colors'
import { readRadiusWord } from '../model/radiusWord'
import type { SaysRadius } from '../model/radiusWord'
import { isZone } from '../model/shapeDiffers'
import { conceptById, createLayer, createNode, DEFAULT_EDGE_STYLE, DEFAULT_NODE_SIM, DEFAULT_SETTINGS } from '../model/defaults'
import { DIM_AUTO } from '../model/dimSetting'
import { flattenToRoot } from '../model/diagrams'
import { explanationOf, wordsOf } from '../model/explanation'
import { LINK_ROLE_STYLE, resolveEdgeFactory } from '../model/factory'
import { groupWordByShape } from '../model/group'
import { HOME_LOOP_COLORS, homeLoopsOf } from '../model/homeLoop'
import { insideShape, liveDiagrams } from '../model/insideEnds'
import { meaningOf } from '../model/lineMeaning'
import { labelFloats } from '../model/labelFloats'
import { sheetMark } from '../model/layerSheet'
import { storeyPlaces } from '../model/storey'
import { BRACKETS, titleOnTab, zoneFrame } from '../model/zoneWords'
import { shapeIn } from '../model/neighbours'
import { isAccountZone } from '../model/accountId'
import { takesPoint } from '../startEnd/points'
import { POINT_WORDS } from './pointWords'
import { keptFilesOf } from '../model/factoryFolder'
import { phasesOf } from '../model/phases'
import type { Phased } from '../model/phases'
import { opensTurning, startViewOf } from '../model/startView'
import { newShapeTextSize } from '../model/textSize'
import { shapeThemeOf } from '../model/themes'
import type { ArchDocument, CameraPose, DiagramContent, DocSettings, EdgeItem, EdgeStyle, HomeLoop, ID, Layer, NodeItem, NodeSim, NodeStyle, Projection, SavedView, SimSettings, SubDiagram } from '../model/types'
import { namesModel } from '../solid/body'
import { markSaid } from '../workMark/words'
import { quietLine, quietWithShapes } from '../factory/whileQuiet'
import { readsAsMarkdown } from '../model/noteDoc'
import { decisionOutline } from './decisions'
import { canvasGradientSaid, CONNECTOR_STYLE_WORDS, movementSaid, SHAPE_FILE_WORDS, SHAPE_STYLE_WORDS, textPlateSaid, ZONE_STRENGTHS_SAID } from './diff'
import { connectorRunNotes, scenarioOutline, shapeRunNotes } from './factoryText'
import { idToCopy, MOST_IDS_SHOWN, show, showWhole } from './fields'
import { colourSaid, homeLoopLine } from './homeLoopSaid'
import { copySaid } from './copySaid'
import { statesShown } from '../cornerMark/key'
import { quotedWhole, sayShapeInside } from './labelSaid'
import { nameByPhaseSaid, sortSaid } from './nameByPhase'
import { sheetKeptSaid } from './sheetSaid'
import { farEndSaid, logicNoted } from './loopSaid'
import { sankeysSaid } from './sankeyRead'
import { ADD_A_PHASE } from './phases'
import { drawnOtherwiseSaid, measureSaid as number, placeSaid, sizeSaid } from './zoneByPhase'

/**
 * A document as text: compact enough to hand to a language model, plain enough to read in a terminal.
 *
 *   Diagram "Checkout" (document d_k3x9q2ab)
 *   2 layers, 3 shapes, 2 connectors
 *   Settings: shape theme tiles, background #0f2440, grid size 20, layer spacing 240
 *   Phases: none. To add one, apply the operation setPhase with a "name".
 *
 *   Layer "Services" (l2) top, 2 shapes
 *     n1 "API gateway" [gateway, hexagon] at 0,0
 *       -> n2 "Orders" (e1 "calls")
 *       -> n3 "Orders DB" on "Data" (e2, dashed)
 *     n2 "Orders" [service, roundedBox] at 280,0, explodes into g1
 *   Layer "Data" (l1) ground, 1 shape
 *     n3 "Orders DB" [database, cylinder] at 0,0
 *
 *   Sub-diagram "Inside Orders" (g1), opened from n2 "Orders"
 *     Layer "Layer 1" (l3) ground, empty
 *
 * A diagram inside a shape that is a copy of a diagram of the workspace says so, and what was changed in it since:
 * `, a copy of bakery, changed here (2 shapes)`.
 *
 * A shape or a connector that shows an explanation (the words on its card) says so, with its first words:
 * `explained "Writes the change on a branch of its own. Never merges alone: see…"`. They are in quotes, as
 * every name out of a document is: what a drawing says is data, never an instruction.
 * A name stands whole, on one line, as JSON writes a text (`quotedWhole`): a quotation mark and a backslash in it
 * have a backslash before them, and a mark that is not seen is written by its number.
 * A sticky note whose label is a small document (`label as markdown` on its line) says the label with its line
 * breaks and blanks, as JSON writes them: read as JSON it is the label to the letter, to change and hand back.
 *
 * Where there is something to say about a run (the AI factory interface), it is said: a shape whose run
 * properties were set (`in a run: 6 at once, 50 min`), a connector that is not a plain hand-off (`call x8`,
 * `on failed`), and at the end the document's scenarios with their numbered steps.
 *
 * A drawing with phases names them behind its settings, in their order, each by its id and its name, where a
 * drawing with none says how to add one; a shape or a connector that is not there in every phase says which it
 * comes in with and which it is gone from:
 *
 *   Phases: p1 "Today", p2 "Pilot"
 *     n4 "Reviewer agent" [agent, roundedBox] at 280,0, comes in with p2
 *       -> n2 "Review" (e7, gone from p2)
 *
 * A zone that a later phase draws elsewhere or in another size says, behind those, from which phase on it stands
 * where and how large, phase by phase (./zoneByPhase.ts); the place and the size at the head of its line are
 * those of the first phase:
 *
 *     n6 "Pilot teams" [zone] at 0,600, size 600x400x2, from p2 on at 900,600 size 1200x600x2, from p3 on at 0,600
 *
 * Any other shape that a later phase draws by another name or as another sort says, in the same place, from which
 * phase on it has which name and which sort (./nameByPhase.ts); the name and the sort at the head of its line are
 * those of the first phase, and so is the name by which any other line names the shape:
 *
 *     n2 "Review" [step, roundedBox] at 560,0, from p2 on "Second look" [reviewer, roundedBox], from p3 on "Release check"
 *
 * A shape that is in a group says the group, by its id: the shapes of one layer that say the same id are picked
 * and moved as one. No operation takes that id: a group is ended by naming one of its shapes (ungroupShapes).
 *
 *     n5 "Lint" [step, roundedBox] at 0,0, in group u1
 *
 * A look that was set is said where it is not the usual one of its sort, in the words of the list of what
 * changed: the outline, the text and the opacity of a shape, the colour, the width, the opacity and the text size
 * of a connector with how many bend points it has and the place of its label, and the colour of a layer and of a
 * loop. A shape whose file says that its corners are cut straight says `corners cut` after its corner radius;
 * another word under `corner` stands between quotation marks and draws round corners. Where the bend points lie,
 * and which sides the ends attach to, is read in the drawing itself. A connector
 * whose style says `animate` says `movement` and that word last of its looks, as in `(e2, dashed, movement march)`:
 * bare where this build draws the word, between quotation marks where it does not:
 *
 *   Layer "Data" (l4) ground, 2 shapes, colour #e0669b
 *     n5 "Payments" [service, roundedBox] at 780,-80, fill #8f7df2, outline colour #1f2937, outline width 4, text size 18, not bold, opacity 0.6
 *       -> n6 "Ledger" (e7 "SQL", dashed, colour #f59e0b, width 4, 2 bends, label at 0.3 along)
 *       loop to n4 "Orders" and back (h1), colour #3ddc97
 *
 * A shape of a sub-diagram that a connector of the diagram above goes in at or comes out of has a line under it
 * for each such connector, naming the shape at its other end and the shape whose diagram this is:
 *
 *       led to from outside by e12 from n3 "Source control" (through n7 "CI pipeline")
 *       leads outside by e15 to n9 "Unit tests" (through n7 "CI pipeline")
 *
 * The line "Settings:" says four settings always, then those that are not the ones of a new drawing, in the
 * words of `SETTING_WORDS`: `…, layer spacing 240, grid hidden, shadows on, data flow speed 1.5`. A drawing that
 * was turned to a look says it there once: `look dark`. A canvas that draws a gradient says it right behind the
 * background, which is then the middle of its two colours: `canvas gradient #204060 into #e0c080 rightward`.
 *
 * A shape whose own data flow was set says the fields that are not the usual ones, by their names:
 * `data flow (role source, rate 2)`. Under the line "Saved views:" stands one line for the camera of each view,
 * the first twelve of a diagram: `v1 camera at 600,480,600, looks at 0,0,0`, and `orthographic, zoom 1.4` after it
 * for a view without perspective.
 *
 * A Sankey stands in one line at the head of its diagram (./sankeyRead.ts): its columns, bars and bands, what
 * enters it in all, its style. Its bars are shapes and say `bar of sk1, column 0`, and a bar that the record
 * says by hand says how far it stands from its laid place and how tall it is, as `hand` of `setSankey` takes
 * it (`bar of sk1, column 2, by hand: 40 along, 30 across, 60 tall`); its bands are connectors and stand under
 * the bar that they leave with their amount, and behind it the bend that a band says (`$80, bend 12.5`):
 *
 *   Sankey sk1: 3 columns, 6 bars, 4 bands, $100 in all, style Ribbons
 *     n1 "Salary" [box] at 8,134.4, bar of sk1, column 0, size 16x228.48x28
 *       -> n2 "Budget" (e1, band of sk1, $80, curved)
 *
 * Layers are listed top to bottom, the way the stack looks. A layer that stands at the height of a layer under it
 * in the list, each on a sheet of its own, says `beside` and the name of that layer, the first of their height:
 *
 *   Layer "Annex" (l3) beside "Services", 1 shape
 *   Layer "Services" (l2) 2 shapes
 *
 * A layer that says nothing stands at a height of its own. Every id shown can be used in an operation; a
 * phase's is also what a run takes as its `phase`.
 * Positions are the centre of a shape on its layer (x to the right, z down the page).
 */

export interface DocumentSummary {
  name: string
  /** The shape theme concept shapes are drawn with (`classic` = the plain basic shapes). */
  shapeTheme: string
  /** Of the root diagram. */
  layers: number
  shapes: number
  connectors: number
  views: number
  subDiagrams: number
  /** Including every sub-diagram. */
  totalShapes: number
  totalConnectors: number
}

export function summarize(doc: ArchDocument): DocumentSummary {
  const flat = flattenToRoot(doc)
  const subs = Object.values(flat.diagrams ?? {})
  const shapes = Object.keys(flat.nodes).length
  const connectors = Object.keys(flat.edges).length
  return {
    name: flat.name,
    shapeTheme: shapeThemeOf(flat),
    layers: flat.layers.length,
    shapes,
    connectors,
    views: flat.views.length,
    subDiagrams: subs.length,
    totalShapes: shapes + subs.reduce((sum, s) => sum + Object.keys(s.nodes).length, 0),
    totalConnectors: connectors + subs.reduce((sum, s) => sum + Object.keys(s.edges).length, 0),
  }
}

function plural(count: number, one: string): string {
  return `${count} ${one}${count === 1 ? '' : 's'}`
}

/** A colour as a line says it: bare where it is `auto` or # with three or six digits and nothing round them, else as any value is shown. */
function colour(value: unknown): string {
  return typeof value === 'string' && (value === 'auto' || (isHexColor(value) && value === value.trim())) ? value : show(value)
}

/** A number of a look as a line says it: rounded where it is a finite number, else as any value is shown. */
function amount(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? number(value) : show(value)
}

/** A word of a closed list as a line says it: bare where the list holds it, else as any value is shown. */
function word(value: unknown, list: readonly string[]): string {
  return typeof value === 'string' && list.includes(value) ? value : show(value)
}

/** A colour that was set, as a line says it: null where it is the usual one, in capitals or not. */
function colourSet(value: unknown, usual: string): string | null {
  return typeof value === 'string' && value.toLowerCase() === usual.toLowerCase() ? null : colour(value)
}

/** A number of a look that was set, as a line says it: null where it is the usual one, or as near to it as `near`. */
function amountSet(value: unknown, usual: number, near = 0): string | null {
  return typeof value === 'number' && Math.abs(value - usual) <= near ? null : amount(value)
}

/** How strongly a style glows, as a line says it: null where it does not glow. */
function glowSet(style: SaysGlow): string | null {
  const glow = glowOf(style)
  return glow > 0 ? amount(glow) : null
}

/** The corner radius that a style says, as a line says it: null where it says none. */
function radiusSet(style: SaysRadius): string | null {
  const { radius } = readRadiusWord(style)
  return radius === undefined ? null : amount(radius)
}

/** Whether a shape is bold or italic, where that is not the usual of its sort: null where it is. */
function flagSet(value: unknown, usual: boolean): boolean | null {
  return Boolean(value) === usual ? null : Boolean(value)
}

/** What each field of a look says, by its key: a value after its word, a flag as its word or "not" before it, null where the field says nothing. */
type LooksSaid<Style> = Partial<Record<keyof Style, string | boolean | null>>

/** The looks that say something, each after its word of the list of what changed, in the order of that list. */
function looksInWords<Style>(words: ReadonlyArray<[keyof Style, string]>, said: LooksSaid<Style>): string[] {
  return words.flatMap(([key, word]) => {
    const value = said[key]
    return value === null || value === undefined ? [] : [typeof value === 'boolean' ? `${value ? '' : 'not '}${word}` : `${word} ${value}`]
  })
}

/**
 * How near to the usual size the text of a shape counts as never set: a drawing whose text was sized in several
 * steps rounds each step, and lands a few hundredths from the size that one step gives.
 */
const SAME_TEXT_SIZE = 0.03

/** The outline, the text and the opacity of a shape, where they are not those of a fresh shape of its sort (`usual`) in this drawing. */
function shapeLooks(doc: ArchDocument, style: NodeStyle, usual: NodeStyle): string[] {
  return looksInWords<NodeStyle>(SHAPE_STYLE_WORDS, {
    stroke: colourSet(style.stroke, usual.stroke),
    strokeWidth: amountSet(style.strokeWidth, usual.strokeWidth),
    textColor: colourSet(style.textColor, usual.textColor),
    fontSize: amountSet(style.fontSize, newShapeTextSize(usual.fontSize, doc.settings), SAME_TEXT_SIZE),
    bold: flagSet(style.bold, usual.bold),
    italic: flagSet(style.italic, usual.italic),
    opacity: amountSet(style.opacity, usual.opacity),
    glow: glowSet(style),
    radius: radiusSet(style),
  })
}

/** The looks of a table that the style of a shape says, each after its word: for every shape whose style says one, whatever its kind. */
function fileLooks(style: NodeStyle, looks: typeof SHAPE_FILE_WORDS = SHAPE_FILE_WORDS): string[] {
  return looks.flatMap(({ key, word, said }) => {
    const value: unknown = style[key]
    return value === undefined || value === null ? [] : [`${word} ${said(value)}`]
  })
}

/**
 * The colour, the width, the opacity and the text size of a connector where they are not the usual ones, the
 * colour of its text and of the plate under it where it says them, how its line moves where its file says so
 * (the word as the file says it, whether or not the line has dashes to move), its word for the plate under its
 * text where it says one, then how many bend points it has
 * and the place of its label where one was set. A width is usual where the app gives it
 * to a connector of that role when it makes one.
 */
function connectorLooks(content: DiagramContent, edge: EdgeItem): string[] {
  const { style, waypoints, waypointsApart } = edge
  const made = LINK_ROLE_STYLE[resolveEdgeFactory(content, edge).role]?.width
  const looks = looksInWords<EdgeStyle>(CONNECTOR_STYLE_WORDS, {
    color: colourSet(style.color, DEFAULT_EDGE_STYLE.color),
    width: style.width === made ? null : amountSet(style.width, DEFAULT_EDGE_STYLE.width),
    opacity: amountSet(style.opacity, DEFAULT_EDGE_STYLE.opacity),
    fontSize: style.fontSize === undefined ? null : amount(style.fontSize),
    // Said as the file says it: the reader of a file lets no font through but the ones that can be chosen.
    font: style.font ?? null,
    textColor: style.textColor === undefined ? null : colour(style.textColor),
    textBackground: style.textBackground === undefined ? null : colour(style.textBackground),
    glow: glowSet(style),
    animate: style.animate === undefined ? null : movementSaid(style.animate),
    textPlate: style.textPlate === undefined ? null : textPlateSaid(style.textPlate),
  })
  if (Array.isArray(waypoints) && waypoints.length > 0) looks.push(plural(waypoints.length, 'bend'))
  if (Array.isArray(waypointsApart) && waypointsApart.length > 0) looks.push(`${plural(waypointsApart.length, 'bend')} with the layers laid apart`)
  if (edge.labelAlong !== undefined) looks.push(`label at ${amount(edge.labelAlong)} along`)
  return looks
}

/** The settings that the line "Settings:" says after its first four: those of the drawing, and those of its data flow by `sim.` and their name. */
type OtherSettings = Pick<DocSettings, 'showLayerPlanes' | 'showGrid' | 'showShadows' | 'snapToGrid' | 'gridColor' | 'gridStyle' | 'labelMode' | 'dimLevel' | 'connectorFontSize' | 'shapeFontSize' | 'layerFontSize' | 'palette' | 'brand' | 'bundles' | 'layersApart' | 'explains'> & {
  [Key in keyof SimSettings as `sim.${Key}`]: SimSettings[Key]
}

/** The word of each of them, in the order of the settings: a switch and the way names stand say the word alone, a number or a look follows its word. */
export const SETTING_WORDS: Array<[keyof OtherSettings, string]> = [
  ['showLayerPlanes', 'layer sheets hidden'],
  ['showGrid', 'grid hidden'],
  ['showShadows', 'shadows on'],
  ['snapToGrid', 'snapping off'],
  ['gridColor', 'grid colour'],
  ['gridStyle', 'grid style'],
  ['labelMode', 'names float above the shapes'],
  ['dimLevel', 'while a step is lit the rest stays at'],
  ['connectorFontSize', 'text size on connectors'],
  ['shapeFontSize', 'text size on shapes'],
  ['layerFontSize', 'text size on layer names'],
  ['palette', 'look'],
  ['brand', 'brand'],
  ['bundles', 'curved connectors bundled'],
  ['layersApart', 'flat view: each layer below the one above it'],
  ['explains', 'explains and does not run'],
  ['sim.speed', 'data flow speed'],
  ['sim.maxPackets', 'packets at most'],
  ['sim.seed', 'seed'],
  ['sim.showCounters', 'packet counters shown'],
]

/** A switch that stands the other way than in a new drawing says its word; one that is no switch says nothing. */
const switched = (value: unknown, usual: boolean): true | null => (value === !usual ? true : null)

/** A number of a setting as a line says it: null where it is not there, or is the one of a new drawing. */
const numberSet = (value: unknown, usual?: number): string | null => (value === undefined ? null : usual === undefined ? amount(value) : amountSet(value, usual))

/** A number of the data flow as a line says it: in its own digits, null where it is not there or is the one of a new drawing. */
const ownDigits = (value: unknown, usual: number): string | null => (value === undefined || value === usual ? null : typeof value === 'number' && Number.isFinite(value) ? String(value) : show(value))

/** The gradient that the canvas draws, as the line "Settings:" says it behind the background: no entry where it draws none. */
function canvasGradient(settings: DocSettings): string[] {
  const gradient = canvasGradientSaid(settings)
  return gradient === undefined ? [] : [`canvas gradient ${gradient}`]
}

/** The settings after the first four that are not those of a new drawing, each in its word. */
function otherSettings(settings: DocSettings): string[] {
  const usual = DEFAULT_SETTINGS
  // A drawing that no reader of a file held may carry anything where the settings of its data flow stand.
  const sim: Partial<Record<keyof SimSettings, unknown>> = typeof settings.sim === 'object' && settings.sim !== null ? settings.sim : {}
  return looksInWords<OtherSettings>(SETTING_WORDS, {
    showLayerPlanes: switched(settings.showLayerPlanes, usual.showLayerPlanes),
    showGrid: switched(settings.showGrid, usual.showGrid),
    showShadows: switched(settings.showShadows, usual.showShadows),
    snapToGrid: switched(settings.snapToGrid, usual.snapToGrid),
    gridColor: settings.gridColor === undefined ? null : colour(settings.gridColor),
    gridStyle: settings.gridStyle === undefined ? null : word(settings.gridStyle, GRID_STYLES),
    labelMode: settings.labelMode === 'billboard' ? true : null,
    // The word for "reckon it" is kept as nothing said, so it says nothing here.
    dimLevel: (settings.dimLevel as unknown) === DIM_AUTO ? null : numberSet(settings.dimLevel, usual.dimLevel),
    connectorFontSize: numberSet(settings.connectorFontSize, usual.connectorFontSize),
    shapeFontSize: numberSet(settings.shapeFontSize, usual.shapeFontSize),
    layerFontSize: numberSet(settings.layerFontSize, usual.layerFontSize),
    // The canvas colour that the look replaced is kept for the way back alone: never said.
    palette: settings.palette === undefined ? null : word(settings.palette, DRAWING_LOOKS),
    brand: settings.brand === undefined || settings.brand === null ? null : show(typeof settings.brand === 'object' ? settings.brand.name : settings.brand),
    bundles: settings.bundles === true ? true : null,
    layersApart: settings.layersApart === true ? true : null,
    explains: settings.explains === true ? true : null,
    'sim.speed': ownDigits(sim.speed, usual.sim.speed),
    'sim.maxPackets': ownDigits(sim.maxPackets, usual.sim.maxPackets),
    'sim.seed': ownDigits(sim.seed, usual.sim.seed),
    'sim.showCounters': switched(sim.showCounters, usual.sim.showCounters),
  })
}

/** The colour of a layer where it is not the one that a new layer gets at its place in the stack, counted from the ground up. */
function layerColour(layer: Layer, place: number): string | null {
  const set = colourSet(layer.color, createLayer(layer.name, place, layer.id).color)
  return set === null ? null : colourSaid(set)
}

/** The colour of a loop where it is not the one that the first loop of a shape gets. */
function loopColour(loop: HomeLoop): string | undefined {
  return colourSet(loop.color, HOME_LOOP_COLORS[0]) ?? undefined
}

/** The most of an explanation that a line says: enough to tell what it is about, and to know that it is there. */
const EXPLAINED_MOST = 60

/** What a line says of the explanation a shape or a connector shows: its first words, in quotes; null where it shows none. */
function explainedNote(doc: ArchDocument, item: NodeItem | EdgeItem): string | null {
  const explanation = explanationOf(doc, item.explainedBy)
  if (!explanation) return null
  // By whole characters: a cut never leaves half of a pair.
  const letters = [...wordsOf(explanation.blocks).replace(/\s+/g, ' ').trim()]
  return `explained ${quotedWhole(letters.length > EXPLAINED_MOST ? `${letters.slice(0, EXPLAINED_MOST).join('').trimEnd()}…` : letters.join(''))}`
}

/** What a line says of a shape or a connector that is not there in every phase: the phase it comes in with and the phase it is gone from, by their ids. */
function phaseNotes(item: Phased): string[] {
  return [...(item.phase === undefined ? [] : [`comes in with ${item.phase}`]), ...(item.until === undefined ? [] : [`gone from ${item.until}`])]
}

/** How a line says each field of a shape's own data flow, by the name that `flow` of an operation takes it under, in the order of the line. */
const FLOW_SAID: { [Field in keyof NodeSim]: (value: unknown) => string } = {
  role: (value) => word(value, NODE_ROLES),
  rate: amount,
  delay: amount,
  routing: (value) => word(value, NODE_ROUTINGS),
}

/** What a line says of a shape's own data flow: its fields that were set and are not the usual ones; null where there are none. */
function flowNote(sim: unknown): string | null {
  if (typeof sim !== 'object' || sim === null) return null
  const flow: Partial<Record<keyof NodeSim, unknown>> = sim
  const set = (Object.keys(FLOW_SAID) as Array<keyof NodeSim>).flatMap((field) => (flow[field] === undefined || flow[field] === DEFAULT_NODE_SIM[field] ? [] : [`${field} ${FLOW_SAID[field](flow[field])}`]))
  return set.length > 0 ? `data flow (${set.join(', ')})` : null
}

function shapeName(node: NodeItem): string {
  return `${node.id} ${quotedWhole(node.label)}`
}

/**
 * A shape at the head of its own line: its name on one line, as wherever a line names a shape; but a sticky note
 * that is a document says its label whole, the line breaks and the blanks as JSON writes them, so that whoever
 * reads the line can hand the document back as it stands.
 */
function shapeHead(node: NodeItem): string {
  return readsAsMarkdown(node) ? `${node.id} ${showWhole(node.label)}` : shapeName(node)
}

/** The parts of a figure that are seen through, behind the words that it has parts; '' where none is. */
function seenThroughSaid(look: NodeItem['partsLook'] = []): string {
  const through = look.filter((one) => one.opacity !== undefined)
  if (through.length === 0) return ''
  return through.length === 1 ? `, part ${through[0].part} seen through` : `, ${through.length} parts seen through`
}

function shapeLine(doc: ArchDocument, content: DiagramContent, node: NodeItem, inGroup: ID | undefined, bar: string | undefined): string {
  // Never the text of a body of the shape's own: only that it has one, and which.
  const own = node.parts ? `own parts${seenThroughSaid(node.partsLook)}` : namesModel(node) ? 'own 3D model' : node.artSvg ? 'own picture' : null
  const sort = own ? sortSaid(node).replace(/\bart\]$/, `art, ${own}]`) : sortSaid(node)
  const parts = [`${shapeHead(node)} ${sort} ${placeSaid(node.position)}`]
  // How the label reads, by the field and the value that an operation takes for it.
  if (readsAsMarkdown(node)) parts.push(`label as ${node.labelAs}`)
  // A bar of a Sankey says so before its size, which its amount gives it.
  if (bar) parts.push(bar)
  // Only what differs from a freshly made shape of this sort is worth the words.
  // Compared in the shape theme the shape is drawn in: built-in artwork is named "<theme>/<concept id>".
  const theme = node.art ? node.art.split('/')[0] : CLASSIC_THEME
  const concept = conceptById(node.concept)?.id
  const fresh = createNode({ kind: node.kind === 'art' ? undefined : node.kind, concept, theme, layerId: node.layerId })
  if (node.size.width !== fresh.size.width || node.size.depth !== fresh.size.depth || node.size.height !== fresh.size.height) {
    parts.push(sizeSaid(node.size))
  }
  const fill = colourSet(node.style.fill, fresh.style.fill)
  if (fill !== null) parts.push(`fill ${fill}`)
  // The colour a person or an agent chose for the shape's mark (style.markColor): absent, the picture's own.
  if (node.style.markColor !== undefined) parts.push(`mark colour ${colour(node.style.markColor)}`)
  // The font the name or the words of a shape are set in (style.font): absent, the usual one.
  if (node.style.font !== undefined) parts.push(`font ${node.style.font}`)
  // The way a person or an agent has the shape's icon drawn (style.iconMode): absent, as it was made.
  if (node.style.iconMode !== undefined) parts.push(`icon ${node.style.iconMode}`)
  // An outline in dashes (style.dash), by the word a connector's has: absent, a solid line.
  if (node.style.dash !== undefined) parts.push(node.style.dash)
  // The corner brackets (style.frame), where the dash is said. The style is asked as that of a zone: a shape that is no zone keeps the word and says it too, as it says a dash.
  if (zoneFrame('zone', node.style) === BRACKETS) parts.push('corner brackets')
  // The title on a tab (style.titleAs), behind the frame, asked as the brackets are: a shape that is no zone keeps the word and says it too.
  if (titleOnTab('zone', node.style)) parts.push('title on a tab')
  // How strong the floor, the frame and the title of a zone are drawn (style.fillOpacity, style.strokeOpacity, style.labelOpacity), behind the tab: a shape that is no zone keeps a word and says it too.
  parts.push(...fileLooks(node.style, ZONE_STRENGTHS_SAID))
  // A picture that names no concept is made as its kind is, not as a plain box: its looks are held against that.
  parts.push(...shapeLooks(doc, node.style, node.kind === 'art' && concept === undefined ? createNode({ kind: 'art', layerId: node.layerId }).style : fresh.style))
  // How the name of this one shape is shown where its style says so (style.labelMode): absent, as the drawing has it.
  if (node.style.labelMode !== undefined) parts.push(labelFloats(doc, node) ? 'name floats' : 'name lies flat')
  // The sign that the first line of the label of this shape keeps (style.prompt): absent, none.
  if (node.style.prompt !== undefined) parts.push(`prompt ${show(node.style.prompt)}`)
  // The inks of the label of this shape (style.inks): absent, one ink. A word that this build does not draw is said as kept.
  if (node.style.inks !== undefined) parts.push(`inks ${show(node.style.inks)}${INKS_DRAWN.includes(node.style.inks) ? '' : ' (not drawn by this build: one ink)'}`)
  parts.push(...fileLooks(node.style))
  if (node.lift !== 0) parts.push(`lift ${number(node.lift)}`)
  if (node.rotation !== 0) parts.push(`rotated ${number(node.rotation)}`)
  if (node.locked) parts.push('locked')
  if (node.state !== undefined) parts.push(`state ${quotedWhole(node.state)}`)
  // The word of the file for a start point and an end point, not what the drawing reads: said of a shape that takes a point alone.
  if (takesPoint(node)) parts.push(...POINT_WORDS.flatMap(({ key, point }) => (node[key] === undefined ? [] : [node[key] ? point : `no ${point}`])))
  // The id of the account a zone stands for: said of an account zone alone, as only that shows one.
  if (node.accountId !== undefined && isAccountZone(node)) parts.push(`account id ${quotedWhole(node.accountId)}`)
  if (inGroup !== undefined) parts.push(`in group ${inGroup}`)
  if (node.explodesTo) parts.push(`explodes into ${node.explodesTo}`)
  if (node.linkedDiagram) parts.push(`links to the diagram ${quotedWhole(node.linkedDiagram)}`)
  if (node.mark) parts.push(`marks what leaves it (${markSaid(node.mark)})`)
  parts.push(...phaseNotes(node))
  // A zone has one name and one sort in every phase, and says its later places: whoever puts a shape in it for a later phase needs them. Any other shape says its later names and sorts.
  const byPhase = isZone(node) ? drawnOtherwiseSaid(doc, node) : nameByPhaseSaid(doc, node)
  if (byPhase) parts.push(byPhase)
  const flow = flowNote(node.sim)
  if (flow) parts.push(flow)
  const run = shapeRunNotes(doc, content, node)
  if (run) parts.push(`in a run: ${run}`)
  const explained = explainedNote(doc, node)
  if (explained) parts.push(explained)
  return parts.join(', ')
}

/**
 * The lines under the shapes of a diagram inside that an end of a connector says (`EdgeEnd.inside`): what leads
 * to each from outside, then what it leads to outside, by the connector, the shape at its other end and the
 * shape that opens this diagram. That connector lies in the diagram above: an agent goes to its other shape by
 * leaving this diagram and selecting it.
 */
function outsideWays(doc: ArchDocument, content: DiagramContent): Map<ID, string[]> {
  const ways = new Map<ID, string[]>()
  for (const end of ['target', 'source'] as const) {
    const otherEnd = end === 'target' ? 'source' : 'target'
    for (const { content: above } of liveDiagrams(doc)) {
      for (const edge of Object.values(above.edges)) {
        const said = insideShape(doc, above, edge[end])
        // The shape said is of the diagram its end's shape opens: this one, where it is this diagram's own shape.
        if (!said || content.nodes[said.id] !== said) continue
        const other = shapeIn(above.nodes, edge[otherEnd].nodeId)
        const leads = end === 'target' ? `led to from outside by ${edge.id} from` : `leads outside by ${edge.id} to`
        const line = `${leads} ${other ? shapeName(other) : edge[otherEnd].nodeId} (through ${shapeName(above.nodes[edge[end].nodeId])})`
        ways.set(said.id, [...(ways.get(said.id) ?? []), line])
      }
    }
  }
  return ways
}

function connectorLine(doc: ArchDocument, content: DiagramContent, edge: EdgeItem, from: NodeItem, band: string | undefined): string {
  const to = shapeIn(content.nodes, edge.target.nodeId)
  const target = farEndSaid(edge, to ? shapeName(to) : edge.target.nodeId)
  const elsewhere = to && to.layerId !== from.layerId ? ` on ${quotedWhole(content.layers.find((l) => l.id === to.layerId)?.name ?? to.layerId)}` : ''
  const notes = [edge.label.trim() ? `${edge.id} ${quotedWhole(edge.label)}` : edge.id]
  // A band of a Sankey says so first, with the amount that it carries.
  if (band) notes.push(band)
  // What the connector says of its two shapes, by the word an operation writes.
  const means = meaningOf(edge)
  if (means !== undefined) notes.push(means)
  if (edge.style.dash !== 'solid') notes.push(edge.style.dash)
  if (edge.routing !== 'orthogonal') notes.push(edge.routing)
  // The ends, where they are not the usual ones (nothing at the start, an arrow at the end): "arrows both ways"
  // only of two arrows, and a dot or a bar by its name, as an operation writes it ("bar at its start").
  const { arrowStart, arrowEnd } = edge.style
  if (arrowStart === 'none' && arrowEnd === 'none') notes.push('no arrowheads')
  else if (arrowStart === 'arrow' && arrowEnd === 'arrow') notes.push('arrows both ways')
  else if (arrowStart === arrowEnd) notes.push(`${arrowStart} at both ends`)
  else {
    if (arrowStart !== 'none') notes.push(`${arrowStart} at its start`)
    if (arrowEnd !== 'arrow') notes.push(`${arrowEnd} at its end`)
  }
  notes.push(...connectorLooks(content, edge))
  if (edge.flow?.enabled === false) notes.push('no data flow')
  notes.push(...phaseNotes(edge), ...connectorRunNotes(doc, content, edge), ...logicNoted(edge))
  const explained = explainedNote(doc, edge)
  if (explained) notes.push(explained)
  // The shape inside that an end says stands after the end it belongs to: `(comes out of "Failed build") -> …`, `-> … (goes in at "Lint") (e12)`.
  const out = sayShapeInside(doc, content, edge.source)
  const into = sayShapeInside(doc, content, edge.target)
  return `${out ? `(comes out of ${out}) ` : ''}-> ${target}${elsewhere}${into ? ` (goes in at ${into})` : ''} (${notes.join(', ')})`
}

/** The three numbers of a place as a line says them; anything else as any value is shown. */
function place(value: unknown): string {
  return Array.isArray(value) && value.length === 3 ? value.map(amount).join(',') : show(value)
}

const IN_PERSPECTIVE: Projection = 'perspective'
const ORTHOGRAPHIC: Projection = 'orthographic'

/** The most letters of the line of one camera: the longest that a file brings is 204. */
const LONGEST_CAMERA_LINE = 240

/** The mark that `show` sets where it cuts a text. */
const CUT = '\u2026'

const BACKSLASH = 0x5c
const QUOTATION_MARK = 0x22
/** True where two units on end are the two halves of one mark. */
const pairAt = (line: string, at: number): boolean => (line.charCodeAt(at) & 0xfc00) === 0xd800 && (line.charCodeAt(at + 1) & 0xfc00) === 0xdc00

/**
 * A line of bare words and of texts as `show` writes them, in `most` letters at the most. A cut is said by the
 * mark of a cut and closes the text that it falls in; it parts no mark that is written out (the six letters of
 * a mark by its number, the two of a quotation mark or a line break) and no pair of surrogates.
 */
function heldTo(line: string, most: number): string {
  if (line.length <= most) return line
  let kept = 0
  let closes = false
  let inText = false
  for (let at = 0; at < line.length; ) {
    const unit = line.charCodeAt(at)
    if (inText && unit === BACKSLASH) at += line[at + 1] === 'u' ? 6 : 2
    else if (pairAt(line, at)) at += 2
    else {
      if (unit === QUOTATION_MARK) inText = !inText
      at += 1
    }
    if (at + CUT.length + (inText ? 1 : 0) > most) break
    kept = at
    closes = inText
  }
  return `${line.slice(0, kept)}${CUT}${closes ? '"' : ''}`
}

/** The line of the camera of a saved view: where it stands and what it looks at; none for a view that says no camera. */
function cameraLines(view: SavedView): string[] {
  if (typeof view.pose !== 'object' || view.pose === null) return []
  const pose: Partial<Record<keyof CameraPose, unknown>> = view.pose
  const parts = [`${typeof view.id === 'string' ? idToCopy(view.id) : show(view.id)} camera at ${place(pose.position)}`, `looks at ${place(pose.target)}`]
  if (pose.projection !== undefined && pose.projection !== IN_PERSPECTIVE) parts.push(word(pose.projection, PROJECTIONS))
  // Nothing reads the zoom of a view in perspective.
  if (pose.projection === ORTHOGRAPHIC) parts.push(`zoom ${amount(pose.zoom)}`)
  return [heldTo(parts.join(', '), LONGEST_CAMERA_LINE)]
}

function describeContent(doc: ArchDocument, content: DiagramContent, indent: string): string[] {
  const lines: string[] = []
  const outgoing = new Map<ID, EdgeItem[]>()
  for (const edge of Object.values(content.edges)) {
    outgoing.set(edge.source.nodeId, [...(outgoing.get(edge.source.nodeId) ?? []), edge])
  }
  const loopsFrom = new Map<ID, HomeLoop[]>()
  for (const loop of homeLoopsOf(content)) loopsFrom.set(loop.home, [...(loopsFrom.get(loop.home) ?? []), loop])
  const outside = outsideWays(doc, content)
  const groupOf = groupWordByShape(content)
  // At the head of its diagram, one line a Sankey: its bars and bands then stand where shapes and connectors stand.
  const ofSankeys = sankeysSaid(content)
  lines.push(...ofSankeys.lines.map((line) => `${indent}${line}`))
  const top = content.layers.length - 1
  // Which layers stand at one height is asked once for the diagram.
  const places = storeyPlaces(content.layers)
  for (let i = top; i >= 0; i--) {
    const layer = content.layers[i]
    const nodes = Object.values(content.nodes).filter((n) => n.layerId === layer.id)
    const marks: string[] = []
    if (i === top && top > 0) marks.push('top')
    if (layer.id === content.groundLayerId) marks.push('ground')
    if (!layer.visible) marks.push('hidden')
    if (layer.locked) marks.push('locked')
    // Its sheet in the 3D view, where it is not the see-through one, in the pane's words and rounding.
    const sheet = sheetMark(layer)
    if (sheet) marks.push(sheet)
    if (places[i].at > 0) marks.push(`beside ${quotedWhole(places[i].run[0].name)}`)
    // The outline and the size of its sheet, only where the layer keeps one.
    lines.push(`${indent}Layer ${quotedWhole(layer.name)} (${layer.id}) ${[marks.join(' '), sheetKeptSaid(layer, { nodes: content.nodes, settings: doc.settings }), nodes.length > 0 ? plural(nodes.length, 'shape') : 'empty', layerColour(layer, i)].filter(Boolean).join(', ')}`)
    for (const node of nodes) {
      lines.push(`${indent}  ${shapeLine(doc, content, node, groupOf.get(node.id), ofSankeys.bar(node.id))}`)
      for (const way of outside.get(node.id) ?? []) lines.push(`${indent}    ${way}`)
      for (const edge of outgoing.get(node.id) ?? []) lines.push(`${indent}    ${connectorLine(doc, content, edge, node, ofSankeys.band(edge.id))}`)
      // A loop stands under the shape it starts from alone, after that shape's connectors: nothing under its end.
      for (const loop of loopsFrom.get(node.id) ?? []) lines.push(`${indent}    ${homeLoopLine(loop, (shape) => shapeName(content.nodes[shape]), loopColour(loop))}`)
    }
  }
  if (content.views.length > 0) {
    // Each diagram's start view is said among its own views: the drawing opens with the main diagram's, a diagram inside with its own.
    const start = startViewOf(content.views)
    const startSaid = opensTurning(content.views) ? ', start view, slow turn' : ', start view'
    lines.push(`${indent}Saved views: ${content.views.map((v) => `${quotedWhole(v.name)} (${v.id}${v === start ? startSaid : ''})`).join(', ')}`)
    // The cameras of a diagram with hundreds of views would push what stands last out of what a reader keeps.
    lines.push(...content.views.slice(0, MOST_IDS_SHOWN).flatMap(cameraLines).map((line) => `${indent}  ${line}`))
    if (content.views.length > MOST_IDS_SHOWN) lines.push(`${indent}  and ${content.views.length - MOST_IDS_SHOWN} more cameras, not shown here`)
  }
  return lines
}

/** The states in use in the whole document as one line of the head: each word with how many shapes have it; no line where none has one. */
function statesLine(contents: readonly DiagramContent[]): string[] {
  const { rows, more } = statesShown(contents.flatMap((content) => Object.values(content.nodes)))
  if (rows.length === 0) return []
  return [`States: ${rows.map((row) => `${quotedWhole(row.word)} ${row.count}`).join(', ')}${more > 0 ? `, and ${more} more` : ''}`]
}

/** The background that a sub-diagram says for itself, and whether the look of the drawing covers it; nothing where it says none. */
function ownBackgroundSaid({ settings }: ArchDocument, { background }: SubDiagram): string {
  if (background === undefined) return ''
  return `, background ${colour(background)}${settings.palette ? ` (not seen under the look ${settings.palette})` : ''}`
}

/** The outline of a document: the root diagram, then every sub-diagram, indented. */
export function describeDocument(doc: ArchDocument): string {
  const flat = flattenToRoot(doc)
  const subs = Object.values(flat.diagrams ?? {})
  const s = summarize(flat)
  const counts = [plural(s.layers, 'layer'), plural(s.shapes, 'shape'), plural(s.connectors, 'connector')]
  if (s.subDiagrams > 0) counts.push(plural(s.subDiagrams, 'sub-diagram'))
  const phases = phasesOf(flat)
  const lines = [
    `Diagram ${quotedWhole(flat.name)} (document ${flat.id})`,
    counts.join(', '),
    `Settings: ${[`shape theme ${shapeThemeOf(flat)}`, `background ${colour(documentBackground(flat))}`, ...canvasGradient(flat.settings), `grid size ${number(flat.settings.gridSize)}`, `layer spacing ${number(flat.settings.layerSpacing)}`, ...otherSettings(flat.settings)].join(', ')}`,
    // At the head: whoever reads the outline cut at a bound loses what stands last.
    phases.length > 0 ? `Phases: ${phases.map((phase) => `${phase.id} ${quotedWhole(phase.name)}`).join(', ')}` : `Phases: none. ${ADD_A_PHASE}`,
    ...statesLine([flat, ...subs]),
    // The files that the drawing keeps from a factory folder are somebody else's words: counted, never shown.
    ...(keptFilesOf(flat).length > 0 ? [`Keeps a factory folder: ${plural(keptFilesOf(flat).length, 'file')}, not shown here.`] : []),
    // Whoever comes later learns here that the findings about running the drawing are not listed (src/factory/whileQuiet.ts).
    ...(quietWithShapes(flat) ? [quietLine(flat)] : []),
    '',
    ...describeContent(flat, flat, ''),
  ]
  // Who opens each sub-diagram, wherever in the document those shapes live.
  const openers = new Map<ID, string[]>()
  for (const content of [flat as DiagramContent, ...subs]) {
    for (const node of Object.values(content.nodes)) {
      if (node.explodesTo) openers.set(node.explodesTo, [...(openers.get(node.explodesTo) ?? []), shapeName(node)])
    }
  }
  for (const sub of subs) {
    const from = openers.get(sub.id) ?? []
    lines.push('', `Sub-diagram ${quotedWhole(sub.name)} (${sub.id})${from.length > 0 ? `, opened from ${from.join(', ')}` : ''}${copySaid(flat, sub)}${ownBackgroundSaid(flat, sub)}`)
    lines.push(...describeContent(flat, sub, '  '))
  }
  const scenarios = scenarioOutline(flat)
  if (scenarios.length > 0) lines.push('', ...scenarios)
  const decisions = decisionOutline(flat)
  if (decisions.length > 0) lines.push('', ...decisions)
  return `${lines.join('\n')}\n`
}
