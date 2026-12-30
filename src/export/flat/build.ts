import { IN_NO_BRAND, measuredAs, typeFor, typeInHand } from '../../look/brandType'
import type { WordFont } from '../../look/brandType'
import { measureIn } from '../brandInFiles'
import { artFit, buildRelief, officialArtworkAtHand, paintedArtwork } from '../../art'
import type { Artwork } from '../../art'
import { drawnHere, tellLeftOut } from '../../art/drawn'
import type { Hears } from '../../art/drawn'
import { runInBox } from '../../art/run'
import { bodyPicture } from './solid'
import { lineColor } from '../../freehand/ink'
import { byHand, freehandLoad, freehandPlan, mostPieces } from '../../freehand/on'
import type { FreehandPlan } from '../../freehand/on'
import type { WornMark } from '../../cornerMark/worn'
import { cableOf } from '../../geometry/bundles'
import { cutDrawn, nodeFootprint, pointInOutline } from '../../geometry/outline'
import { measurePath } from '../../geometry/path'
import { exactRoutes } from '../../geometry/routing'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { zoneSignSide } from '../../geometry/zoneTitle'
import { zoneDashPaint, zoneTabStrength, zoneWallStrength } from '../../geometry/zoneWall'
import { canvasOf } from '../../model/backgroundOf'
import { edgeTextColors, inkFor, isHexColor, labelOnBackground, luminance, mix, parseHex, resolveEdgeColor, resolveTextColor, toHex } from '../../model/colors'
import { KINDS, nodeLabelPlacement } from '../../model/defaults'
import type { LabelPlacement } from '../../model/defaults'
import { subDiagramsOf } from '../../model/diagrams'
import type { RunInSeat } from '../../model/fillRun'
import { floorOpacity } from '../../model/floorOpacity'
import { zoneStrengths } from '../../model/zoneStrengths'
import { halfShownEdges } from '../../model/halfShown'
import { openLaidApart } from '../../model/layersApart'
import { ownWidth, strokeWidth, twoLines } from '../../model/lineAtRest'
import type { TwoLines } from '../../model/lineAtRest'
import { hasLineUnderName } from '../../model/linkedDiagram'
import { labelWords } from '../../model/noteDocPlain'
import { cornerHanded, radiusDrawn } from '../../model/radiusWord'
import type { CornerHanded } from '../../model/radiusWord'
import { CONNECTOR_TEXT_SIZE, connectorTextSize } from '../../model/textSize'
import { unrotateLocal } from '../../model/geometry'
import type { ArchDocument, Color, EdgeItem, ID, Layer, NodeItem, ShapeKind, SubDiagram, Vec2 } from '../../model/types'
import { BRACKETS, zoneFrame } from '../../model/zoneWords'
import { stillEnds } from '../../scene/edges/layout'
import { EDGE_LABEL } from '../../scene/edges/look'
import { homeLoopTextSize } from '../../scene/homeLoops/labelPlace'
import { nameBlock } from '../../scene/nodes/freehandLine'
import { artFaceSpot, nameOnStage, standingFaceSpot, standingSize } from '../../scene/nodes/labelLayout'
import { lineHeightOf } from '../../scene/nodes/textFit'
import type { BarWords } from '../../scene/sankey/labelPlace'
import { lineInMono, measureMono, monoNameWords } from '../monoWords'
import { inksOf } from '../savedInks'
import { blockWidth, fitText, keepsWordsWhole, LINE_HEIGHT, measureText, tidyLabel, wrapText } from '../text'
import {
  barFacings,
  distanceToPolyline,
  headSize,
  leaveShape,
  pairLine,
  planPolyline,
  pointAlong,
  polylineLength,
  simplifyPolyline,
} from './connectors'
import { resolvePageBackground, shownDiagramName } from './deck'
import type { PageBackground } from './deck'
import { fillLinesInFlat, isFillLines, lineByHandInFlat, partsByHand } from './freehand'
import { fadingFrom, lineAroundLabel } from './halfShown'
import { shapesHeldStill } from './heldStill'
import { flatHomeLoops, homeLoopBox } from './homeLoops'
import type { LineLabelMaker } from './homeLoops'
import { loopSign, signBox } from './loopSign'
import { ownKeyInPlace, withStatesKey } from './key'
import { growBox, pathBox, rotatePoint, unionBox } from './path'
import type { Box, Pt } from './path'
import { fitName, measurePenName, penLinesBeside, penNamesOf, penSeedOf, wordsWritten } from './penNames'
import type { PenNames } from './penNames'
import { pictureBox, pictureSize } from './pictureSize'
import { canvasRunForAFile, fillRunForAFile } from './runsOff'
import { sankeyBandsOnPage, sankeyMembers, sankeysOnPage } from './sankey'
import { soundEdge, soundNode } from './sound'
import { insideMark, labelBox, marksWritten, seatedMark, seatedSign, symbolParts, symbolSilhouette, TAB_ROLE, tabUnderTitle, turnedPath, WALL_ROLE, zoneKerb } from './symbols'
import type { LabelBox, Tone } from './symbols'
import type { FlatBarWords, FlatBounds, FlatConnector, FlatDiagram, FlatImage, FlatInside, FlatLabel, FlatLayer, FlatPart, FlatShape, FlatZoneSign } from './types'
import { xmlSafe } from './xml'
import { rowNamesOnPage } from '../../scene/stage/sheets/nameTabs'
import { ROW_NAME, rowNameGrowth, rowNameInk, rowNames } from '../../scene/stage/sheets/rowNames'
import type { RowName } from '../../scene/stage/sheets/rowNames'

export interface FlatOptions {
  /**
   * Layers to draw, always in stack order, bottom to top. Default: the visible layers, with the connectors that
   * fade toward a hidden one. Layers asked for here are drawn alone: nothing fades toward the others.
   */
  layerIds?: readonly ID[]
  /**
   * Show only (`useUI`'s `shownNodeIds`): the shapes to draw, with the connectors whose two ends are both
   * among them. Null, absent or empty: every shape. The page is framed on what is drawn.
   */
  shownNodeIds?: readonly ID[] | null
  /**
   * Page colour (see `PageBackground`); null or `'transparent'` for no page. Default: the document's
   * background. `'auto'` colours are resolved against it, and against white when it is transparent.
   */
  background?: PageBackground
  /** Space around the drawing, in diagram units. Default 40. */
  padding?: number
  /**
   * True for a writer that draws the states of the shapes: each shape that has a state wears its mark at its
   * corner, and the page carries the key of the states that it shows under the drawing at the left (./key.ts).
   * Default: neither: the pages of a writer that draws no state are built as those of a drawing with none.
   */
  states?: boolean
  /**
   * The pictures of the 3D models that the page has in hand, by their keys (`solidPictures` and `modelPictures`
   * of ./solid.ts). A model whose picture is not among them is drawn as its base, with its name.
   */
  modelPictures?: ReadonlyMap<string, string | null>
  /**
   * Who is told of a picture that the drawing leaves out because a room of this page gave it up (src/art/drawn.ts):
   * the hearer of whoever makes the drawing's text. Default: whoever makes an export now, as an export's drawer asks.
   */
  tell?: Hears
  /**
   * Asked before each shape and each connector is built, and by the router before each connector that it routes:
   * for a builder that must not work past a bound. What it throws ends the build.
   */
  whileWorking?: () => void
  /**
   * `'exact'` for a writer whose file keeps every line exact whatever the drawing's icon set says (slides).
   * Default: the lines as the drawing draws them, by hand under a set that says so (src/freehand/on.ts).
   */
  lines?: 'exact'
  /** The words in the usual font also where the drawing wears a brand with a font: for a writer that names a font by itself (slides). */
  usualFont?: true
  /**
   * True for a writer that draws the bands of a Sankey (./sankey.ts): each band is its outline and no connector,
   * and the name and the amount of a bar lie beside the bar, not on it. `'alone'` for a writer that draws the
   * bands and no word of a bar: those words are not measured and the page keeps no room for them. Default: a
   * connector for each band and the name of a bar on the bar.
   */
  bands?: boolean | 'alone'
}

export const DEFAULT_PADDING = 40

/**
 * Where the label of a line breaks its lines at the usual size of its text; it grows and shrinks with the size.
 * The stage breaks no label by itself. The plate under the text is the stage's own (`EDGE_LABEL` in
 * scene/edges/look.ts), at the size of text that the stage draws, so a label is as large in an export as in the app.
 */
const LINE_LABEL_MAX_WIDTH = 180

/**
 * A path shorter than this, seen from above, is no line: a connector between two layers is then a short line at
 * its upper shape (`uprightMark`); one within a layer is left out.
 */
const MIN_VISIBLE_LENGTH = 1

/**
 * The short line of a connector between two layers that has no line seen from above (`uprightMark`): how much
 * bare line shows beside its line ends, how far its label stands from its free end, and the sides on which it
 * may leave its shape, in the order they are tried: north, west, east, south. Most connectors leave a shape to
 * the east and reach one from the west, and a name often stands under its shape.
 */
const UPRIGHT = {
  bareLine: 28,
  labelGap: 4,
  sides: [
    { x: 0, y: -1 },
    { x: -1, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
  ] as readonly Pt[],
}

/** Chip colour for a layer whose own colour is unusable. */
const FALLBACK_LAYER_COLOR: Color = '#8a94a6'

/** Used when nothing is drawn, so every export still has a sensible, non-empty page. */
const EMPTY_BOX: Box = { minX: -160, minY: -90, maxX: 160, maxY: 90 }

function toneColor(tone: Tone, fill: Color): Color | null {
  if (tone === 'none') return null
  if (tone === 'light') return luminance(fill) > 0.75 ? mix(fill, '#000000', 0.07) : mix(fill, '#ffffff', 0.24)
  if (tone === 'dark') return luminance(fill) < 0.05 ? mix(fill, '#ffffff', 0.28) : mix(fill, '#000000', 0.2)
  return fill
}

/** The label as it will be drawn: without stray blank lines or characters no output format can carry. */
function cleanLabel(label: string): string {
  return tidyLabel(xmlSafe(label))
}

/** A short single-line name for an element: its label on one line, else what it is. */
function displayName(label: string, fallback: string): string {
  const name = cleanLabel(label).replace(/\s+/g, ' ').trim() || fallback
  return name.length > 60 ? `${name.slice(0, 59)}…` : name
}

/** The short name of a shape: the words of its label, else the name of its outline. */
const shapeName = (node: NodeItem): string => displayName(labelWords(node), KINDS[node.kind].name)

/** The room that the lines beside a bar of a Sankey take. */
export const barWordsBox = (words: FlatBarWords): Box | null => words.lines.reduce<Box | null>((box, line) => unionBox(box, labelBlock(line)), null)

export function labelBlock(label: FlatLabel): Box {
  const left = label.align === 'middle' ? label.x - label.width / 2 : label.x
  const top = label.valign === 'middle' ? label.y - label.height / 2 : label.y
  const padX = label.plate?.padX ?? 0
  const padY = label.plate?.padY ?? 0
  return { minX: left - padX, minY: top - padY, maxX: left + label.width + padX, maxY: top + label.height + padY }
}

/** Where a shape's name goes: the shape's own placement, except that free text is its own label wherever that says. */
function placementOf(node: NodeItem): LabelPlacement {
  return node.kind === 'text' ? 'face' : nodeLabelPlacement(node)
}

/**
 * Room for a shape's name, counted from the middle of the shape and level with the page however the shape is
 * rotated. The stage decides it (scene/nodes/labelLayout.ts), so that an export puts every name where the app
 * shows it: in the room of the shape as it stands, and on the face of artwork on the middle of the artwork's
 * body, which need not be the middle of the shape. A title in the corner begins after the sign that stands
 * before it (`signWidth`).
 */
function nameBox(node: NodeItem, placement: LabelPlacement, art: Artwork | null, signWidth: number): LabelBox {
  const { fontSize } = node.style
  if (placement === 'face' && art) {
    const spot = standingFaceSpot(node, artFaceSpot(buildRelief(art, node.size, node.style.fill), node.size, fontSize))
    return { x: spot.x, y: spot.z, width: spot.maxWidth, height: spot.maxHeight, align: 'middle', valign: 'middle' }
  }
  const stands = standingSize(node)
  const box = labelBox(node.kind, stands.width, stands.depth, fontSize, placement, signWidth, cornerDrawn(node))
  return placement === 'face' ? { ...box, ...symbolSpot(node, box) } : box
}

/**
 * Where the symbol of a kind carries a name on its face: on its middle, but for a can (down on its body) and a
 * pipe (west of its lid). A can stands upright at the size it is drawn at. The lid of a pipe goes round with
 * its shape, and the stage says where a spot of a shape has gone (`standingFaceSpot`).
 */
function symbolSpot(node: NodeItem, room: LabelBox): Pick<LabelBox, 'x' | 'y'> {
  const drawn = drawnSize(node)
  const { x, y } = labelBox(node.kind, drawn.width, drawn.depth, node.style.fontSize, 'face')
  if (standsUpright(node.kind) || (x === 0 && y === 0)) return { x, y }
  // A page has no heights: the spot is asked for its place alone.
  const spot = standingFaceSpot(node, { x, z: y, y: 0, top: 0, maxWidth: room.width, maxHeight: room.height })
  return { x: spot.x, y: spot.z }
}

/** Words in the monospace font are placed as one block and begin at its left edge, as on the stage. */
function fromTheLeft(box: LabelBox, width: number): Pick<FlatLabel, 'x' | 'align' | 'font'> {
  return { x: box.align === 'middle' ? box.x - width / 2 : box.x, align: 'start', font: 'mono' }
}

/** The words a shape shows as its name: its own words in the monospace font (`mono`), else its label. */
function nameOf(node: NodeItem): { mono: string | null; text: string } {
  const mono = monoNameWords(node)
  return { mono, text: mono ?? cleanLabel(labelWords(node)) }
}

/** How high a line of these words stands for each unit of their size. */
function lineOf({ mono, text }: ReturnType<typeof nameOf>): number {
  return lineHeightOf(text, mono === null ? undefined : 'mono')
}

/**
 * The sign that a zone wears before its title, among the marks it wears: as high as a line and a half of the
 * title, in the corner where the title lies. Null where it wears none, where the app ships no such picture, and
 * while the picture has not come: whoever writes a file waits for it first (`officialArtReady`), and a drawing
 * made without that wait shows the zone as a plain zone.
 */
function signWritten(node: NodeItem, worn: readonly WornMark[]): FlatZoneSign | null {
  const sign = worn.find((mark) => mark.role === 'sign')
  const art = sign ? officialArtworkAtHand(sign.artwork) : null
  if (!sign || !art) return null
  const stands = standingSize(node)
  return seatedSign(sign, art, stands.width, stands.depth, zoneSignSide(node.style.fontSize * lineOf(nameOf(node))), cornerDrawn(node), node.style.fontSize)
}

function shapeLabel(node: NodeItem, inkBackground: Color, art: Artwork | null, signWidth: number, names: PenNames | null): FlatLabel | null {
  const name = nameOf(node)
  const { mono, text } = name
  if (!text) return null
  const bold = node.style.bold
  // The monospace font and the font of a brand have no slanted cut: such words stand upright, as on the stage.
  const type = mono === null ? typeFor(node.style) : undefined
  const italic = mono === null && !type && node.style.italic
  const usual = mono !== null ? measureMono : type ? measureIn(type) : measureText
  const placement = placementOf(node)
  const box = nameBox(node, placement, art, signWidth)
  const wholeWords = keepsWordsWhole(placement, text)
  // Ink for whatever the name is drawn on: the page under a caption or a title, the shape's fill on its face.
  const color = resolveTextColor(node, inkBackground)
  const inks = inksOf(node, color, labelOnBackground(node) ? inkBackground : node.style.fill)
  // A label on a shape shrinks to stay on it, as it does in the app; captions and titles keep their size. A name
  // that the pen writes is fitted by the measure of the pen.
  const asked = { words: text, font: node.style.font, kind: node.kind, line: hasLineUnderName(node), inks: inks !== null, size: node.style.fontSize }
  const fit = (measure: typeof usual, said: string) => fitText(said, node.style.fontSize, box.width, box.height, bold, { italic, measure, wholeWords })
  const { fitted, words, measure, penSeed } = fitName(names, node.id, asked, usual, fit)
  const { fontSize, lines } = fitted
  const lineHeight = fontSize * lineOf(name)
  let y = box.y
  let width = blockWidth(lines, fontSize, bold, italic, measure)
  let height = lines.length * lineHeight
  // A name under its shape takes the room the stage gives it: it starts where the stage starts it, and is
  // never given less room than the stage's own measure of it.
  const under = placement === 'below' ? nameOnStage(node) : null
  if (under) {
    y = under.top
    width = Math.max(width, under.halfWidth * 2)
    // The stage counts the bottom of the name from the middle of the shape: what that sum leaves in its last digits is no room.
    const depth = under.bottom - under.top
    if (depth - height > 1e-9) height = depth
  }
  return {
    text: words,
    lines,
    x: box.x,
    y,
    align: box.align,
    ...(mono !== null && fromTheLeft(box, width)),
    valign: box.valign,
    maxWidth: box.width,
    fontSize,
    ...(fontSize < node.style.fontSize - 1e-6 ? { shrunk: true as const } : {}),
    ...(wholeWords ? { wholeWords } : {}),
    lineHeight,
    bold,
    italic,
    color,
    ...(inks ? { inks } : null),
    ...(type && penSeed === undefined && { font: type }),
    ...(penSeed !== undefined && { penSeed }),
    width,
    height,
  }
}

/**
 * Kinds whose symbol is a side view of something that stands up: a can for a cylinder, a standing figure. On
 * the stage such a shape is seen from above, and turning it about its own axis changes only the room that its
 * footprint takes; in an export the symbol stays upright in that room.
 */
export function standsUpright(kind: ShapeKind): boolean {
  return kind === 'cylinder' || kind === 'actor'
}

/**
 * The size a shape's symbol is drawn at: the shape's own, except for a symbol that stands upright. That one
 * is drawn where the stage shows its shape, in the bounds of the footprint as the shape is turned. The
 * footprint of both upright kinds is an ellipse: a round one takes the same room whichever way it faces, and
 * one that is wider than deep is deeper than wide after a quarter turn.
 */
function drawnSize(node: NodeItem): { width: number; depth: number } {
  const { width, depth } = node.size
  const turn = node.rotation || 0
  if (!standsUpright(node.kind) || turn % 180 === 0) return { width, depth }
  // Within one full turn, so that no turn is too large to reckon with.
  const angle = ((turn % 360) * Math.PI) / 180
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return { width: Math.hypot(width * c, depth * s), depth: Math.hypot(width * s, depth * c) }
}

/** The corner radius that a shape draws, asked with the kind and the size it is drawn at. Nothing: the corners of the kind. */
function cornerDrawn(node: NodeItem): number | undefined {
  return radiusDrawn(node.kind, drawnSize(node), node.style)
}

/**
 * The corners that the outline of a shape is built with: the pair that says a cut where the shape draws its
 * corners cut, else the radius that it draws. Nothing: the corners of the kind.
 */
function outlineCorner(node: NodeItem): CornerHanded | undefined {
  const size = drawnSize(node)
  const handed = cornerHanded(node.kind, size, node.style)
  return cutDrawn(node.kind, size.width, size.depth, handed) === undefined ? cornerDrawn(node) : handed
}

/**
 * The outline a shape is drawn with, which is where connectors stop and where the mark of a diagram inside
 * hangs: the kind's symbol at the size and with the corner it is drawn at, or the artwork's own outline for a
 * shape made of artwork.
 */
function drawnOutline(node: NodeItem) {
  if (node.kind === 'art') return nodeFootprint(node)
  const { width, depth } = drawnSize(node)
  return symbolSilhouette(node.kind, width, depth, outlineCorner(node))
}

/** The drawn outline of a shape whose kind and size alone do not say it: artwork has its own, and a box that says a corner radius or draws its corners cut has those corners. */
function outlineOfItsOwn(node: NodeItem): readonly Vec2[] | undefined {
  return node.kind === 'art' || outlineCorner(node) !== undefined ? drawnOutline(node) : undefined
}

/**
 * The mark of a shape that has a diagram inside, in the page's own ink so that it reads the same on a shape of
 * any colour: a plate in the ink with a rim in the page colour, and the sheets in the page colour on it.
 */
function buildInside(node: NodeItem, diagram: SubDiagram, inkBackground: Color): FlatInside {
  const { width, depth } = drawnSize(node)
  const mark = insideMark(node.kind, width, depth, outlineOfItsOwn(node))
  const ink = inkFor(inkBackground)
  return {
    diagramId: diagram.id,
    diagramName: displayName(typeof diagram.name === 'string' ? diagram.name : '', 'Diagram'),
    x: mark.x,
    y: mark.y,
    radius: mark.radius,
    parts: [
      { role: 'plate', path: mark.plate, fill: ink, stroke: inkBackground, strokeWidth: mark.radius * 0.16, dash: null },
      { role: 'sheets', path: mark.sheets, fill: inkBackground, stroke: null, strokeWidth: 0, dash: null },
    ],
  }
}

/**
 * The picture of an image shape where the stage shows it: whole and at its own proportions, as large as fits
 * the flat top of its slab, centred. A picture whose size cannot be read gets the whole of that room.
 */
function buildPicture(node: NodeItem, href: string): FlatImage {
  const natural = pictureSize(href)
  const box = pictureBox(node.size, natural)
  return { href, x: box.minX, y: box.minY, width: box.maxX - box.minX, height: box.maxY - box.minY, fitted: natural !== null }
}

/**
 * The tab under the title of a zone whose style lays the title on one: the plate that the one rule of the tab
 * answers for the title as this file lays it, on the zone as it stands, painted as the wall of the zone is, in
 * the colour of the zone at the strength of its wall and the share of its frame, with no line. The title lies
 * level with the page while the parts of a shape turn with it, so the plate is turned back by the turn of the
 * zone. Nothing for a shape without a name, for one that draws no tab on the stage, and for a frame of nought.
 */
function tabPart(node: NodeItem, title: FlatLabel | null, signWidth: number): FlatPart | null {
  const strength = zoneTabStrength(node.kind, node.style)
  const plate = strength > 0 && title && tabUnderTitle(node, standingSize(node), signWidth, title)
  if (!plate) return null
  return { role: TAB_ROLE, path: turnedPath(plate, -(node.rotation || 0)), fill: toneColor('fill', node.style.fill), stroke: null, strokeWidth: 0, dash: null, fillOpacity: strength }
}

/** The title with the share of its strength that its zone says, where that is under the whole: a title at the whole is the label as it is. */
function atItsShare(title: FlatLabel | null, share: number): FlatLabel | null {
  return title && share < 1 ? { ...title, strength: share } : title
}

function buildShape(node: NodeItem, inkBackground: Color, diagrams: Readonly<Record<ID, SubDiagram>>, solid: FlatImage | null, tell: Hears | undefined, plan: FreehandPlan | null, states: boolean, fillRun: RunInSeat | undefined, names: PenNames | null): FlatShape {
  // The size the symbol is drawn at: the shape's own, or the room a turned upright symbol's shape takes.
  const { width, depth } = drawnSize(node)
  const style = node.style
  const radius = outlineCorner(node)
  const isZone = node.kind === 'zone'
  // A picture that is not handed to a browser (src/art/imageText.ts), or that a room of this page gave up (src/art/drawn.ts), is left out: its slab stands at the shape's size.
  const picture = node.kind === 'image' ? drawnHere(node.imageSrc, tell) : undefined
  // Artwork brings its own lines: the shape's border does not apply to it.
  const art = node.kind === 'art' ? paintedArtwork(node, inkBackground) : null
  // A zone that draws dashes or corner brackets is a frame of those with no line of its own (geometry/zoneWall.ts).
  const framed = zoneFrame(node.kind, style)
  const kerb = zoneKerb(framed, width, depth, style.strokeWidth, radius)
  const dash = framed === BRACKETS ? undefined : framed
  // How strong a zone draws its floor, and the shares at which it draws what stands round it and its title: as the stage reads them (model/zoneStrengths.ts).
  const strengths = zoneStrengths(node.kind, style)
  const noFrame = strengths.frame === 0
  // A shape with a body of its own brings `solid`, the picture of its front (flat/solid.ts): no block is drawn under it.
  // A zone whose frame is drawn at a share of nought has no line.
  const strokeWidth = node.kind === 'text' || art || solid || kerb || noFrame ? 0 : style.strokeWidth
  const stroke = strokeWidth > 0 ? lineColor(node, inkBackground, lineByHandInFlat(plan, node.kind)) : null
  // The fill of a plain shape gets the lines that the stage lays over it, weighed in the colour of the line on this page.
  const filled = fillLinesInFlat(plan, node.kind, strokeWidth, stroke, style.fill)
  const { opacity } = style
  // A link to a diagram that is not there (any more) is no diagram inside.
  const diagram = typeof node.explodesTo === 'string' && Object.hasOwn(diagrams, node.explodesTo) ? diagrams[node.explodesTo] : null
  const worn = marksWritten(node, states)
  const sign = signWritten(node, worn)
  const marks = worn.flatMap((mark) => (mark.role === 'state' ? [seatedMark(mark, node.kind, width, depth, outlineOfItsOwn(node))] : []))

  // A symbol that stands upright does not turn with its shape.
  const turn = node.rotation || 0
  const upright = standsUpright(node.kind) && turn % 360 !== 0

  // A fill that the stage draws running, in the units of the shape: for the part that wears that fill itself.
  const run = fillRun && runInBox(fillRun, { x: -width / 2, y: -depth / 2, width, height: depth })
  const signWidth = sign ? 2 * sign.radius : 0
  const label = atItsShare(shapeLabel(node, inkBackground, art, signWidth, names), strengths.title)
  // The tab under the title of a zone lies before its floor: the line of the floor, and of the pen, stays over it.
  const tab = tabPart(node, label, signWidth)
  const parts: FlatPart[] = tab ? [tab] : []
  // An image shape keeps its slab under the picture: the card that shows around a fitted picture and through
  // the transparent parts of one.
  for (const part of art || solid ? [] : symbolParts(node.kind, width, depth, kerb, radius)) {
    const fill = toneColor(part.tone, style.fill)
    if (!fill && !stroke) continue
    // A zone's wall is a band as strong as the stage paints the wall, with no line of its own: the line is the floor's.
    const wall = part.role === WALL_ROLE
    // A zone's dashes are one line and its brackets four, as wide as the stage paints them and in the stage's paint.
    const frame = part.role === kerb?.role ? kerb : undefined
    // A frame at a share of nought is not there: no wall, no dashes and no brackets.
    if (noFrame && (wall || frame)) continue
    const paint = frame && zoneDashPaint(style.fill, strengths.floor, inkBackground)
    parts.push({
      role: part.role,
      path: part.path,
      fill: frame ? null : fill,
      stroke: paint ? paint.color : wall ? null : stroke,
      strokeWidth: frame ? frame.wide : wall ? 0 : strokeWidth,
      // Every outline is a solid line, as the stage draws them.
      dash: frame ? frame.pattern : null,
      ...(wall && { fillOpacity: zoneWallStrength(opacity) * strengths.frame }),
      ...(paint && { strokeOpacity: paint.strength * strengths.frame }),
      // The floor of a zone that runs is as strong as the stage draws it: said with the run, and taken off with it (./runsOff.ts).
      ...(run && part.tone === 'fill' && !wall && !frame && { run, ...(isZone && { fillOpacity: floorOpacity({ kind: node.kind, style: { opacity: strengths.floor } }, true) }) }),
    })
  }

  return {
    id: node.id,
    kind: node.kind,
    name: shapeName(node),
    layerId: node.layerId,
    cx: node.position.x,
    cy: node.position.z,
    width,
    height: depth,
    rotation: upright ? 0 : turn,
    fill: style.fill,
    stroke,
    strokeWidth,
    opacity: isZone ? 1 : opacity,
    fillOpacity: isZone ? strengths.floor : 1,
    ...(stroke && strengths.frame < 1 && { strokeOpacity: strengths.frame }),
    ...(dash && { dash }),
    ...(radius !== undefined && { radius }),
    // Under a set that draws lines by hand, the outline is the pen's, and so are the lines of the fill (flat/freehand.ts).
    parts: partsByHand(parts, { id: node.id, kind: node.kind, width, depth, radius, dash, ...(filled && { fill: { block: nameBlock(node) } }) }, plan),
    image: picture ? buildPicture(node, picture) : solid,
    art,
    label,
    inside: diagram ? buildInside(node, diagram, inkBackground) : null,
    ...(marks.length > 0 && { marks }),
    ...(sign && { sign }),
  }
}

/**
 * The box a shape's artwork is drawn in, in the shape's local coordinates: the picture at its own proportions,
 * as large as fits the shape and centred on it. The whole footprint for a shape without artwork.
 */
export function artBox(shape: Pick<FlatShape, 'art' | 'width' | 'height'>): Box {
  const fit = shape.art ? artFit(shape.art, shape.width, shape.height) : { width: shape.width, depth: shape.height }
  return { minX: -fit.width / 2, minY: -fit.depth / 2, maxX: fit.width / 2, maxY: fit.depth / 2 }
}

/**
 * Everything the shape draws, as a box in plan coordinates: the axis-aligned bounds of the rotated shape, with
 * its name where it lies, level with the page.
 */
export function shapeExtent(shape: FlatShape): Box {
  const hw = shape.width / 2
  const hh = shape.height / 2
  const outline = shape.strokeWidth / 2
  let local: Box | null = { minX: -hw, minY: -hh, maxX: hw, maxY: hh }
  // The lines of a fill lie inside the line of their shape: they take no room of their own.
  for (const part of shape.parts) if (!isFillLines(part)) local = unionBox(local, pathBox(part.path))
  let b = growBox(local as Box, outline)
  if (shape.inside) {
    const reach = shape.inside.radius + shape.inside.parts[0].strokeWidth / 2
    const { x, y } = shape.inside
    b = unionBox(b, { minX: x - reach, minY: y - reach, maxX: x + reach, maxY: y + reach }) as Box
  }
  for (const { x, y, radius } of shape.marks ?? []) b = unionBox(b, { minX: x - radius, minY: y - radius, maxX: x + radius, maxY: y + radius }) as Box
  const corners: Pt[] = [
    { x: b.minX, y: b.minY },
    { x: b.maxX, y: b.minY },
    { x: b.maxX, y: b.maxY },
    { x: b.minX, y: b.maxY },
  ].map((p) => rotatePoint(p, shape.rotation))
  const turned: Box = {
    minX: Math.min(...corners.map((p) => p.x)),
    minY: Math.min(...corners.map((p) => p.y)),
    maxX: Math.max(...corners.map((p) => p.x)),
    maxY: Math.max(...corners.map((p) => p.y)),
  }
  let whole = shape.label ? (unionBox(turned, growBox(labelBlock(shape.label), outline)) as Box) : turned
  // A sign lies level with the page, as the title does.
  if (shape.sign) whole = unionBox(whole, { minX: shape.sign.x - shape.sign.radius, minY: shape.sign.y - shape.sign.radius, maxX: shape.sign.x + shape.sign.radius, maxY: shape.sign.y + shape.sign.radius }) as Box
  return { minX: shape.cx + whole.minX, minY: shape.cy + whole.minY, maxX: shape.cx + whole.maxX, maxY: shape.cy + whole.maxY }
}

/** Tells whether a plan point lies inside the node's drawn outline. */
function insideOf(node: NodeItem): (p: Pt) => boolean {
  const outline = drawnOutline(node)
  // A symbol that stands upright is drawn upright however its shape is turned, and is cut there.
  if (standsUpright(node.kind)) return (p) => pointInOutline(outline, { x: p.x - node.position.x, z: p.y - node.position.z })
  return (p) => pointInOutline(outline, unrotateLocal(node, p.x - node.position.x, p.y - node.position.z))
}

/** Cuts a path so that it runs from the source's outline to the target's. Null when nothing is left. */
function betweenOutlines(points: Pt[], source: NodeItem, target: NodeItem): Pt[] | null {
  const fromSource = leaveShape(points, insideOf(source))
  if (!fromSource) return null
  const toTarget = leaveShape(fromSource.slice().reverse(), insideOf(target))
  return toTarget ? toTarget.reverse() : null
}

/**
 * The label of a line: small text on a plate, centred on a place. Of a connector, and of a trip of a loop, whose
 * plate is in the colour of the page. `font`: the words stand in the monospace font or in that of a brand, each line
 * as wide as its letters and centred on the place, as the stage draws them. `penSeed`: the pen writes the words, which are then
 * measured as the pen lays them.
 */
function lineLabel(text: string, anchor: Pt, color: Color, plate: Color, fontSize: number, font: WordFont | undefined, penSeed?: string): FlatLabel {
  const lineHeight = fontSize * EDGE_LABEL.lineHeight
  const maxWidth = LINE_LABEL_MAX_WIDTH * (fontSize / CONNECTOR_TEXT_SIZE)
  const wholeWords = keepsWordsWhole('line', text)
  const measure = font === 'mono' ? measureMono : penSeed !== undefined ? measurePenName : font && measureIn(font)
  const lines = wrapText(text, maxWidth, fontSize, false, { wholeWords, measure })
  return {
    text,
    lines,
    x: anchor.x,
    y: anchor.y,
    align: 'middle',
    valign: 'middle',
    maxWidth,
    fontSize,
    ...(wholeWords ? { wholeWords } : {}),
    lineHeight,
    bold: false,
    italic: false,
    ...(font && penSeed === undefined && { font }),
    ...(penSeed !== undefined && { penSeed }),
    color,
    width: blockWidth(lines, fontSize, false, false, measure),
    height: lines.length * lineHeight,
    plate: { color: plate, opacity: EDGE_LABEL.flatOpacity, padX: EDGE_LABEL.padX, padY: EDGE_LABEL.padY, radius: EDGE_LABEL.cornerRadius },
  }
}

/** What a connector is called and how its line looks, whatever its points are. */
function connectorLook(edge: EdgeItem, source: NodeItem, target: NodeItem, inkBackground: Color): Omit<FlatConnector, 'points' | 'label'> {
  // The pair of a connector that means trust is as wide as the stage draws it at rest.
  const pair = twoLines(edge, strokeWidth(edge.style.dash, ownWidth(edge)))
  return {
    id: edge.id,
    name: `${shapeName(source)} to ${shapeName(target)}`,
    sourceId: source.id,
    targetId: target.id,
    crossLayer: source.layerId !== target.layerId,
    color: resolveEdgeColor(edge, inkBackground),
    width: edge.style.width,
    dash: edge.style.dash,
    ...(pair && { pair }),
    opacity: edge.style.opacity,
    startHead: edge.style.arrowStart,
    endHead: edge.style.arrowEnd,
  }
}

/**
 * The label of a connector at a place, in the colours that the stage draws it in (`edgeTextColors`): written in
 * its connector's colour unless the connector says another for its text or for the plate under it, and a
 * see-through connector's mixed toward the page. Where the connector says that no plate is drawn, the plate
 * keeps its room and says that it is not drawn. In the monospace font only where the stage draws it so: the
 * connector says the font and the font holds every letter of these words. By the pen where the one place for
 * the names of the drawing says so.
 */
function connectorLabel(text: string, anchor: Pt, edge: EdgeItem, inkBackground: Color, fontSize: number, names: PenNames | null): FlatLabel {
  const { text: color, plate, noPlate } = edgeTextColors(edge, inkBackground)
  const font = lineInMono(edge, text) ? 'mono' : typeFor(edge.style)
  const penSeed = penSeedOf(names, edge.id, { words: text, font: edge.style.font, inks: false, size: fontSize })
  const label = lineLabel(wordsWritten(penSeed, text), anchor, color, plate, fontSize, font, penSeed)
  return noPlate && label.plate ? { ...label, plate: { ...label.plate, notDrawn: true } } : label
}

/**
 * Whether anything is written of a pair: a length is left of its line between its line ends (`pairLine`), and
 * not all of that lies under the plate of its label, as wide and as high as the label says it. `penned`: the
 * line is the pen's, which ends a solid line round.
 */
function pairIsWritten(points: Pt[], look: Pick<FlatConnector, 'startHead' | 'endHead' | 'width' | 'dash'>, pair: TwoLines, penned: boolean, label: FlatLabel | null): boolean {
  const line = pairLine(points, look, pair, look.dash === 'dotted' || (penned && look.dash === 'solid'))
  if (!line) return false
  const plate = (said: FlatLabel) => ({ width: said.width + 2 * (said.plate?.padX ?? 0), height: said.height + 2 * (said.plate?.padY ?? 0) })
  return lineAroundLabel(line, { points, label }, plate).length > 0
}

function buildConnector(edge: EdgeItem, source: NodeItem, target: NodeItem, route: RoutedEdge, inkBackground: Color, fontSize: number, plan: FreehandPlan | null, names: PenNames | null): FlatConnector | null {
  const drawn = planPolyline(route.samples)
  if (drawn.length < 2 || polylineLength(drawn) < MIN_VISIBLE_LENGTH) return null
  const visible = betweenOutlines(drawn, source, target)
  if (!visible || visible.length < 2 || polylineLength(visible) < MIN_VISIBLE_LENGTH) return null
  const points = simplifyPolyline(visible, 0.02)

  const text = cleanLabel(edge.label)
  let label: FlatLabel | null = null
  if (text) {
    const at = { x: route.labelAt.x, y: route.labelAt.z }
    // The router's label spot can fall on a stretch that is hidden inside a shape; then use the visible middle.
    const anchor = distanceToPolyline(at, points) <= 2 ? at : pointAlong(points, polylineLength(points) / 2).point
    label = connectorLabel(text, anchor, edge, inkBackground, fontSize, names)
  }

  // The sign stands where the stage shows it: on the line as the router drew it, measured from the shape's middle.
  const sign = loopSign(edge, route.samples, source.position, inkBackground)
  // Where the drawing's lines are by hand the connector says what the pen needs; the writer asks the pen for what it writes.
  const cable = cableOf(route)
  const penned = plan !== null && byHand(plan, 'connector')
  const look = connectorLook(edge, source, target, inkBackground)
  // A pair that leaves no line to write between its line ends and beside its label is not said: the connector is one line, as one without the word.
  if (look.pair && !pairIsWritten(points, look, look.pair, penned, label)) delete look.pair
  // A pair is one pass of the pen with whole heads, as on the stage: its two lines follow the one wobble.
  const penHeads = byHand(plan, 'head') && !look.pair
  const pen = penned ? { byHand: { way: route.samples, passes: look.pair ? (1 as const) : plan.passes, pieces: mostPieces(edge, { [source.id]: source, [target.id]: target }), still: stillEnds(measurePath(route.samples), edge.style, penHeads && edge.style.dash === 'solid'), ...(penHeads && { heads: true as const }), ...(cable && { cable }) } } : null
  return { ...look, points, ...pen, ...barFacings(edge.style, source, target, points), label, ...(sign && { sign }) }
}

/** A page is most often looked at whole, about so many pixels wide or high: the names of its rows are as large as they are read at that size. */
const WHOLE_PAGE_PIXELS = 1000

/** The name of a row of a page that lays the layers apart: it ends beside `left`, where what is drawn begins, that many times its usual size. */
function rowLabel({ text: name, middle }: RowName, left: number, growth: number, inkBackground: Color): FlatLabel {
  const text = xmlSafe(name)
  const fontSize = ROW_NAME.fontSize * growth
  const lineHeight = fontSize * LINE_HEIGHT
  const width = measureText(text, fontSize)
  return { text, lines: [text], x: left - ROW_NAME.gap - width, y: middle, align: 'start', valign: 'middle', maxWidth: 0, fontSize, lineHeight, bold: false, italic: false, color: rowNameInk(inkBackground), width, height: lineHeight }
}

/** The same name beside another part of the drawing, at its usual size: for a page that shows a part of a large diagram. */
export function rowLabelBeside(label: FlatLabel, part: Box): FlatLabel {
  const share = ROW_NAME.fontSize / label.fontSize
  const width = label.width * share
  return { ...label, fontSize: ROW_NAME.fontSize, lineHeight: label.lineHeight * share, height: label.height * share, width, x: part.minX - ROW_NAME.gap - width, y: (part.minY + part.maxY) / 2 }
}

/** The name of a layer on a page: what the title of the page of that layer says. */
export function nameOfLayer(layer: Pick<FlatLayer, 'name'>): string {
  return layer.name || 'Layer'
}

function boxesMeet(a: Box, b: Box): boolean {
  return a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY
}

/**
 * A connector between two layers that has no line seen from above, as a short line at `upper`, the one of its
 * two shapes that is drawn later. The line leaves the outline of that shape and ends in the air, with as much
 * bare line as `UPRIGHT` says beside its line ends; its points run as the connector runs, so each line end stays
 * at its own end, and a bar in the air lies against no shape. Where `lower`, the room of the other shape, reaches
 * farther on that side, the free end stands as far beyond that room: on that shape the line end and the label
 * would read as its own. Beside the free end stand the connector's label, if it says one, and under it
 * `layerName`, the layer of the other shape. It leaves on the first side on which nothing is `inTheWay` of it
 * and its label, and on the first side of all where every side is taken.
 */
function uprightMark(
  edge: EdgeItem,
  { source, target, upper }: { source: NodeItem; target: NodeItem; upper: NodeItem },
  lower: Box | undefined,
  layerName: string,
  inTheWay: (box: Box) => boolean,
  inkBackground: Color,
  fontSize: number,
  names: PenNames | null,
): FlatConnector | null {
  const middle = { x: upper.position.x, y: upper.position.z }
  const reach = 2 * (upper.size.width + upper.size.depth)
  const length = UPRIGHT.bareLine + headSize(edge.style.arrowStart, edge.style.width).length + headSize(edge.style.arrowEnd, edge.style.width).length
  const toward = (way: Pt): FlatConnector | null => {
    const out = leaveShape([middle, { x: middle.x + way.x * reach, y: middle.y + way.y * reach }], insideOf(upper))?.[0]
    if (!out) return null
    const past = lower ? Math.max(0, way.x * ((way.x > 0 ? lower.maxX : lower.minX) - out.x) + way.y * ((way.y > 0 ? lower.maxY : lower.minY) - out.y)) : 0
    const free = { x: out.x + way.x * (past + length), y: out.y + way.y * (past + length) }
    const points = upper === source ? [out, free] : [free, out]
    const { startFacing, endFacing } = barFacings(edge.style, source, target, points)
    const atShape = upper === source ? startFacing && { startFacing } : endFacing && { endFacing }
    const label = connectorLabel([cleanLabel(edge.label), layerName].filter(Boolean).join('\n'), free, edge, inkBackground, fontSize, names)
    // The block of the label stands beside the free end, clear of the line end.
    label.x += way.x * (UPRIGHT.labelGap + EDGE_LABEL.padX + label.width / 2)
    label.y += way.y * (UPRIGHT.labelGap + EDGE_LABEL.padY + label.height / 2)
    return { ...connectorLook(edge, source, target, inkBackground), upright: true, points, ...atShape, label }
  }
  const marks = UPRIGHT.sides.map(toward).filter((mark) => mark !== null)
  return marks.find((mark) => !inTheWay(connectorBox(mark))) ?? marks[0] ?? null
}

/** Everything the connector draws, as a box in plan coordinates: its line, its heads, its sign and its label. */
export function connectorBox(connector: FlatConnector): Box {
  let box: Box | null = null
  for (const p of connector.points) box = unionBox(box, { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y })
  const reach = Math.max(
    (connector.pair?.whole ?? connector.width) / 2,
    headSize(connector.startHead, connector.width).halfWidth,
    headSize(connector.endHead, connector.width).halfWidth,
  )
  box = growBox(box as Box, reach)
  if (connector.sign) box = unionBox(box, signBox(connector.sign))
  return (connector.label ? unionBox(box, labelBlock(connector.label)) : box) as Box
}

/** What a connector that has a line takes of the page, for a short line (`uprightMark`) to keep off: each stretch of it, and its label. */
function stretchBoxes(connector: FlatConnector): Box[] {
  const stretches = connector.points.slice(1).map((p, at) => connectorBox({ ...connector, points: [connector.points[at], p], label: null, sign: undefined }))
  return connector.label ? [...stretches, labelBlock(connector.label)] : stretches
}

function pickLayers(doc: ArchDocument, layerIds: readonly ID[] | undefined): Layer[] {
  if (!layerIds) return doc.layers.filter((l) => l.visible)
  const wanted = new Set(layerIds)
  return doc.layers.filter((l) => wanted.has(l.id))
}

/** The shapes "show only" leaves on the stage, or null when everything is shown. */
export function shownSet(shownNodeIds: unknown): ReadonlySet<ID> | null {
  if (!Array.isArray(shownNodeIds) || shownNodeIds.length === 0) return null
  return new Set(shownNodeIds.filter((id): id is ID => typeof id === 'string'))
}

function toBounds(box: Box | null, padding: number): FlatBounds {
  const b = growBox(box ?? EMPTY_BOX, padding)
  return { x: b.minX, y: b.minY, width: Math.max(1, b.maxX - b.minX), height: Math.max(1, b.maxY - b.minY) }
}

/**
 * Builds the flat diagram for the chosen layers of the diagram that is open: the document's top-level content,
 * which is a sub-diagram's while one is open (the flat diagram then carries that sub-diagram's name).
 * Shapes and connectors come out in drawing order; a connector is included when both its ends are drawn (on
 * included layers and, with "show only" on, among the shapes that are shown) and some of it is visible from above;
 * one between two layers of which nothing is, is included as a short line at its upper shape (`uprightMark`).
 * On a drawing with a layer hidden, one with exactly one end on a visible layer is included too, as the stretch
 * that fades from the shape that is drawn (./halfShown.ts): it lies with that shape's layer, and the bounds take
 * its stretch in, so that a page shows the fade whole. A page of layers asked for by `layerIds` has none.
 * A loop is included when both its shapes are drawn (./homeLoops.ts): it lies with the layer of its home, and
 * the bounds take it in whole. With `states` the bounds take in the marks of the states and the key under the drawing.
 */
export const buildFlatDiagram = (asHanded: ArchDocument, options: FlatOptions = {}): FlatDiagram => measuredAs(options.usualFont ? IN_NO_BRAND : asHanded, () => laidFlat(asHanded, options))

function laidFlat(asHanded: ArchDocument, options: FlatOptions): FlatDiagram {
  // One layer alone has nothing to lie clear of: it is drawn where its shapes stand.
  const doc = shapesHeldStill(options.layerIds?.length === 1 ? asHanded : openLaidApart(asHanded))
  const background = resolvePageBackground(doc, options.background)
  const inkBackground = background ?? '#ffffff'
  const padding = typeof options.padding === 'number' && Number.isFinite(options.padding) ? Math.max(0, options.padding) : DEFAULT_PADDING

  const layers: FlatLayer[] = pickLayers(doc, options.layerIds).map((layer) => ({
    id: layer.id,
    name: typeof layer.name === 'string' ? xmlSafe(layer.name) : '',
    color: isHexColor(layer.color) ? toHex(parseHex(layer.color)) : FALLBACK_LAYER_COLOR,
    index: doc.layers.indexOf(layer),
    shapes: [],
    connectors: [],
    homeLoops: [],
  }))
  const byId = new Map(layers.map((l) => [l.id, l]))
  const diagrams = subDiagramsOf(doc)
  const shown = shownSet(options.shownNodeIds)
  // One plan a drawing, counted on the whole file: what is shown or asked for here does not change how a line is drawn.
  const plan = options.lines === 'exact' ? null : freehandPlan(doc.settings, freehandLoad(doc))
  // And its names are weighed once, for every name that asks whether the pen writes it.
  const names = penNamesOf(plan, doc)
  let box: Box | null = null

  /**
   * What the short line of an upright connector keeps off: every shape but the zones, which are ground, every
   * connector that has a line, and every such short line laid before it.
   */
  const taken: { box: Box; shapeId?: ID }[] = []
  /** The room of each of those shapes, without the half of its outline's width that lies outside it. */
  const rooms = new Map<ID, Box>()
  /** The short lines, each to be laid: they come after every connector that has a line, to keep off its stretches and its label. */
  const marks: (() => void)[] = []
  const nodes = new Map<ID, NodeItem>()
  /** The bars and the bands of the Sankeys, for a writer that draws bands. */
  const sankeys = options.bands ? sankeyMembers(doc, options.whileWorking) : null
  for (const raw of Object.values(doc.nodes)) {
    options.whileWorking?.()
    const layer = byId.get(raw.layerId)
    if (!layer || (shown && !shown.has(raw.id))) continue
    const node = soundNode(raw)
    nodes.set(node.id, node)
    // The sound copy keeps the style that a file draws: the run is asked of that copy with the words that the drawing itself says.
    const fillRun = fillRunForAFile({ kind: node.kind, style: { ...raw.style, ...node.style } })
    const shape = buildShape(node, inkBackground, diagrams, bodyPicture(node, doc.files, options.modelPictures), options.tell, plan, options.states === true, fillRun, names)
    // A bar is too slim to carry its name: its words lie beside it.
    if (sankeys?.bars.has(node.id)) shape.label = null
    layer.shapes.push(shape)
    const extent = shapeExtent(shape)
    if (shape.kind !== 'zone') {
      taken.push({ box: extent, shapeId: shape.id })
      rooms.set(shape.id, growBox(extent, -shape.strokeWidth / 2))
    }
    box = unionBox(box, extent)
  }
  // Zones are backgrounds: they go under everything else on their layer (the sort is stable).
  for (const layer of layers) layer.shapes.sort((a, b) => Number(b.kind === 'zone') - Number(a.kind === 'zone'))

  const routes = exactRoutes(doc, options.whileWorking)
  // The connectors of which one end is on the page, each with that end: the layer of the other is hidden on the
  // drawing. Layers that were asked for stand alone: a line that fades toward a layer nobody hid leads a reader nowhere.
  const halfShown = options.layerIds ? [] : halfShownEdges(doc, (layer) => byId.has(layer.id))
  const halves = new Map(halfShown.map((half) => [half.edge.id, half.shown]))
  /** The shape at the end that is not on the page stands in from the document, only to end the path where it met its outline: nothing of it is drawn. */
  const standIn = (id: ID): NodeItem | undefined => (!shown || shown.has(id) ? soundNode(doc.nodes[id]) : undefined)
  for (const edge of Object.values(doc.edges)) {
    options.whileWorking?.()
    if (sankeys?.bands.has(edge.id)) continue
    // Only shapes that are drawn are in `nodes`, so this also drops connectors between layers that are not
    // included and, with "show only" on, connectors to shapes that are not shown.
    const shownEnd = halves.get(edge.id)
    const source = nodes.get(edge.source?.nodeId) ?? (shownEnd === 'target' ? standIn(edge.source.nodeId) : undefined)
    const target = nodes.get(edge.target?.nodeId) ?? (shownEnd === 'source' ? standIn(edge.target.nodeId) : undefined)
    const route = routes.get(edge.id)
    if (!source || !target || !route) continue
    const sound = soundEdge(edge)
    const fontSize = connectorTextSize(edge, doc.settings)
    const connector = buildConnector(sound, source, target, route, inkBackground, fontSize, plan, names)
    if (shownEnd) {
      // It lies with the layer of the shape that is drawn. The page grows for it, where the stage's fit does not:
      // a page that is printed or sent shows the fade whole, not a stub that runs into its edge.
      const fading = connector && fadingFrom(connector, shownEnd, route)
      if (fading) {
        byId.get((shownEnd === 'source' ? source : target).layerId)?.connectors.push(fading)
        box = unionBox(box, connectorBox(fading))
      }
      continue
    }
    const a = byId.get(source.layerId) as FlatLayer
    const b = byId.get(target.layerId) as FlatLayer
    const sourceOver = a.index >= b.index
    const over = sourceOver ? a : b
    const under = sourceOver ? b : a
    const inTheWay = (mark: Box) => taken.some((other) => other.shapeId !== source.id && other.shapeId !== target.id && boxesMeet(other.box, mark))
    // Between two layers and nothing of it seen from above: a short line at the shape of the upper layer.
    const ends = { source, target, upper: sourceOver ? source : target }
    const lay = (drawn: FlatConnector | null) => {
      if (!drawn) return
      if (drawn.upright) taken.push({ box: connectorBox(drawn) })
      over.connectors.push(drawn)
      box = unionBox(box, connectorBox(drawn))
    }
    if (connector) lay(connector)
    else if (over !== under) marks.push(() => lay(uprightMark(sound, ends, rooms.get((sourceOver ? target : source).id), nameOfLayer(under), inTheWay, inkBackground, fontSize, names)))
  }
  if (marks.length > 0) for (const layer of layers) for (const lined of layer.connectors) taken.push(...stretchBoxes(lined).map((stretch) => ({ box: stretch })))
  for (const mark of marks) mark()

  if (sankeys) {
    const page = { shapes: nodes, layers: new Map(layers.map((layer) => [layer.id, layer.index])), canvas: inkBackground, nameOf: shapeName, byPen: (beside: BarWords) => penLinesBeside(names, beside) }
    const { bands, words, farOut } = options.bands === 'alone' ? { ...sankeyBandsOnPage(doc, page, options.whileWorking), words: [] } : sankeysOnPage(doc, page, options.whileWorking)
    for (const band of farOut) (options.tell ?? tellLeftOut)('band-no-place', band)
    for (const { layerId, band } of bands) {
      const layer = byId.get(layerId)
      if (!layer) continue
      ;(layer.bands ??= []).push(band)
      box = unionBox(box, pathBox(band.path))
    }
    for (const { layerId, words: beside } of words) {
      const layer = byId.get(layerId)
      if (!layer) continue
      ;(layer.barWords ??= []).push(beside)
      box = unionBox(box, barWordsBox(beside))
    }
  }

  // The texts of a loop are labels of a line, at the size of the text on a connector that says none of its own.
  const loopLabel: LineLabelMaker = (text, at, color) => lineLabel(cleanLabel(text), at, color, inkBackground, homeLoopTextSize(doc.settings), typeInHand())
  for (const { layerId, loop } of flatHomeLoops(doc, nodes, inkBackground, shapeName, loopLabel)) {
    byId.get(layerId)?.homeLoops.push(loop)
    box = unionBox(box, homeLoopBox(loop))
  }

  // The names of the rows stand left of all of that. A layer asked for alone is on a page that says its name.
  const drawn = box as Box | null
  if (drawn && options.layerIds?.length !== 1 && rowNamesOnPage(doc)) {
    const named = rowNames(doc, (shape) => nodes.has(shape.id))
    const growth = rowNameGrowth(named, Math.min(1, WHOLE_PAGE_PIXELS / Math.max(drawn.maxX - drawn.minX, drawn.maxY - drawn.minY)))
    for (const row of named) {
      const label = rowLabel(row, drawn.minX, growth, inkBackground)
      byId.get(row.layer)!.rowName = label
      box = unionBox(box, labelBlock(label))
    }
  }

  const page: FlatDiagram = {
    name: xmlSafe(shownDiagramName(doc)),
    background,
    inkBackground,
    ink: inkFor(inkBackground),
    bounds: toBounds(box, padding),
    layers,
  }
  const canvas = canvasRunForAFile(canvasOf(doc), background)
  if (canvas) page.canvasRun = canvas
  return options.states ? withStatesKey(page, padding) : page
}

/**
 * The same diagram showing one layer only, in the same frame (so that pages of single layers register with
 * the page that shows them all). Connectors and loops to other layers are left out. Where the diagram carries a
 * key of its states, the page carries the key of the states of this layer at the same place.
 */
export function isolateLayer(flat: FlatDiagram, layerId: ID): FlatDiagram {
  const layers = flat.layers
    .filter((l) => l.id === layerId)
    .map((l) => ({ ...l, connectors: l.connectors.filter((c) => !c.crossLayer), homeLoops: l.homeLoops.filter((loop) => !loop.crossLayer) }))
  return ownKeyInPlace({ ...flat, layers })
}
