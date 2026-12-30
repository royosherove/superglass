import { showWhole } from '../api/fields'
import { defaultShapeTheme, hasOfficialArt, isFormerFill } from '../art/registry'
import { FONT_CUTS } from '../files/fontCut'
import type { FontCut, FontCutName } from '../files/fontCut'
import { settingsInside } from '../model/backgroundOf'
import { conceptById, conceptLook, createLayer, createNode, DEFAULT_EDGE_STYLE, DEFAULT_SETTINGS, LAYER_COLORS, newShapeFill } from '../model/defaults'
import { shapeFillRun, withCanvasRun, withFillRun } from '../model/fillRun'
import type { FillDirection } from '../model/fillRun'
import { liveDiagrams } from '../model/insideEnds'
import type { MovieViewpoint } from '../model/movie'
import { answersRadius } from '../model/radiusWord'
import { backgroundPatch, colourParts } from '../model/shapeColours'
import { shapeTest } from '../model/shapeFilter'
import type { ShapeFilter } from '../model/shapeFilter'
import { startViewOf } from '../model/startView'
import { FONT_NAME_HOLDS, fontName } from '../model/deckFont'
import { boundMetBy, newShapeTextSize, scaledFontSize, SHAPE_TEXT_SIZE, shapeTextSize, withShapeTextSize } from '../model/textSize'
import { applyShapeTheme, shapeThemeOf } from '../model/themes'
import type { ArchDocument, Color, DiagramContent, DocSettings, EdgeItem, EdgeStyle, ID, Layer, NodeItem, NodeStyle } from '../model/types'
import { NAME } from '../name.mjs'
import { takesIconMode } from './fields'
import { keptOf, withKept } from './kept'
import { applyLook, READS } from './palette'
import { groundsOfCanvas, groundsOfName, readsOn } from './reads'

/**
 * A BRAND: the look of a company as one small file, and how it is laid on a drawing. `palette` (./palette.ts) is
 * a look of the app, dark or neon; a brand is somebody's own colours, with the rules that say which shape wears
 * which. Laying it writes ordinary values, so every picture, every export and an older copy of the app show it.
 *
 * WHAT IT TAKES AND WHAT IT LEAVES. A value that is still as the shape came, or as the brand that was laid before
 * wrote it, takes the brand's value. Any other was chosen: it stays, and is counted. An official icon keeps every
 * colour, its picture and its turn, and takes only how its name is written. A colour of words or of a connector is
 * written only where it reads (./reads.ts), else the automatic ink is. A band of a Sankey is left alone.
 * `none` gives back what each value was as its shape came: what a drawing wore before the brand is kept nowhere, so
 * a layer comes back in the stock colour of its place in the list.
 *
 * Nothing here writes a document, answers an operation or knows a workspace. What each door takes from here:
 * - the setting `brand` of a drawing: `readBrand` and `readBrandKept` (./brandRead.ts), `brandWork` before the
 *   work, `applyBrand`, whose `kept` is what the settings keep under `brand`. A new shape joins the brand through
 *   `joinsLook` (./joins.ts) from then on; the makers of connectors and layers ask `connectorIntoBrand` and
 *   `layerIntoBrand`. A start view is made by that door, where `applyBrand` answers a `start`.
 * - the brands of a workspace: `readBrandText`, with the judge of sent pictures; the answer lists every fault.
 * - a brand made out of a drawing: `Brand` and `usualStyle`, which says what of a shape is as it came.
 */

/** A word of a brand: the value that is laid, or null for the value that the thing comes with. */
type Words<T> = { [Word in keyof T]?: Exclude<T[Word], undefined> | null }

/** What a rule of a brand may say of a shape: the style that `updateShape` takes, but for what belongs to one shape. */
export type BrandStyle = Words<
  Pick<
    NodeStyle,
    | 'fill' | 'fillFrom' | 'fillTo' | 'fillDirection' | 'stroke' | 'strokeWidth' | 'dash' | 'frame' | 'titleAs' | 'textColor' | 'markColor'
    | 'fontSize' | 'bold' | 'italic' | 'font' | 'iconMode' | 'opacity' | 'fillOpacity' | 'strokeOpacity' | 'glow' | 'radius' | 'corner' | 'labelMode'
  >
>
export type BrandConnectors = Words<Pick<EdgeStyle, 'color' | 'width' | 'opacity' | 'fontSize' | 'textColor' | 'textBackground' | 'font' | 'glow'>>
export type BrandLayers = Words<Pick<Layer, 'color' | 'solid' | 'outlineOnly' | 'sheetGlow' | 'sheetTint'>>
export type BrandSettings = Words<
  Pick<DocSettings, 'background' | 'backgroundFrom' | 'backgroundTo' | 'backgroundDirection' | 'gridColor' | 'gridStyle' | 'shapeTheme' | 'connectorFontSize' | 'shapeFontSize' | 'labelMode'>
>

/** Which shapes, by what each of them is, and what they wear. Of two rules that hold for a shape the later one wins, word by word. */
export interface BrandRule {
  where: ShapeFilter
  style: BrandStyle
}

/** The font of a brand: its name, and its files beside the brand. The words of a drawing are drawn in its files (brandType.ts), and slides are set in it by its name (../model/deckFont.ts). */
export interface BrandFont extends Partial<Record<FontCutName, string>> {
  name: string
  /** What the files were read to, where the brand was read with them at hand. A brand's file does not say it, a drawing keeps it. */
  cuts?: Partial<Record<FontCutName, FontCut>>
}

export interface Brand {
  name: string
  colours?: Record<string, Color>
  settings?: BrandSettings
  shapes?: BrandRule[]
  connectors?: BrandConnectors
  layers?: BrandLayers
  start?: { look: MovieViewpoint }
  font?: BrandFont
  pictures?: Record<string, string>
}

/** What a drawing keeps of its brand: the rules, so that what is made later joins it where no workspace is at hand, and no pictures. */
export interface BrandKept extends Omit<Brand, 'colours' | 'pictures'> {
  /** The brand's id in its workspace. Absent: it was sent as an object. */
  id?: string
}

/** The most ids that `left` names. */
const MOST_NAMED = 12

/** What laying a brand wrote, and what it left as it was. */
export interface BrandCount {
  shapes: number
  connectors: number
  layers: number
  /** The diagrams in which something was written. */
  diagrams: number
  /** What keeps a value that somebody chose where the brand has another; `ids` names the first shapes and connectors, `settings` the words of the settings. */
  left: { shapes: number; connectors: number; layers: number; ids: ID[]; settings: string[] }
  /** Where the brand's colour would not read and the automatic ink stands: names of shapes, and connectors with their labels. */
  unread: { names: number; connectors: number }
  /** Official icons that a rule would have coloured. */
  official: number
}

export interface BrandTurn {
  /** The drawing with the brand laid on it; the very drawing that was given where nothing was written. */
  doc: ArchDocument
  /** What the settings keep; absent when the drawing is in no brand. */
  kept?: BrandKept
  /** The start view that the brand asks for, where the main diagram has none. */
  start?: { look: MovieViewpoint }
  /** The brand's font, and what an answer says of it (`fontKeptSays`). */
  font?: BrandFont
  count: BrandCount
}

/** The font as the brand's own file says it: its name and its files. */
export const fontAsWritten = ({ cuts: _cuts, ...written }: BrandFont): BrandFont => written

/** What an answer says of the font of a brand that was laid. */
export function fontKeptSays(font: BrandFont): string {
  const measured = font.cuts?.regular !== undefined
  const name = showWhole(font.name)
  const kept = measured
    ? `The words of the drawing are drawn in the font ${name}, in the app and in the files that leave it. A 3D model (.glb) keeps the usual font.`
    : `The font ${name} is kept as a name: nothing is drawn in it without its file.`
  const unread = FONT_CUTS.flatMap((cut) => (font[cut] !== undefined && font.cuts?.[cut] === undefined ? [font[cut]] : []))
  return [
    kept,
    fontName(font.name) === null
      ? `Slides cannot be set in it: the name of a font there holds ${FONT_NAME_HOLDS}.`
      : 'Slides (export --format pptx) are set in it, and whoever opens them needs the font.',
    unread.length === 0 ? '' : `Its ${unread.length === 1 ? 'file' : 'files'} ${unread.join(' and ')} could not be read: ${NAME.command} brand font <id> <file.ttf> gives a brand of the workspace its font.`,
  ].filter(Boolean).join(' ')
}

/** What a drawing keeps of a brand. */
export function keptOfBrand(brand: Brand, id?: string): BrandKept {
  const { colours: _colours, pictures: _pictures, ...rules } = brand
  return id === undefined ? rules : { id, ...rules }
}

/** Every diagram of a drawing as it stands, each once, with its id: each is a whole diagram, with its layers and its views. */
export const diagramsOf = (doc: ArchDocument): Array<{ id: ID | null; content: DiagramContent }> => liveDiagrams(doc) as Array<{ id: ID | null; content: DiagramContent }>

/** What a brand does with a shape, a connector or a layer beside its rules, counted in rules asked: by measure it takes as long as 40 of them. */
export const THING_AS_RULES = 40

/**
 * How many rules are asked of the shapes when this brand is laid, or taken off, and what each thing takes beside
 * them (`THING_AS_RULES`), once for the brand that is laid and once for the one that stood. Told before the work
 * begins, from counts alone.
 */
export function brandWork(doc: ArchDocument, brand: Brand | 'none', kept?: BrandKept): number {
  const brands = Math.max(1, (brand === 'none' ? 0 : 1) + (kept ? 1 : 0))
  const rules = (brand === 'none' ? 0 : (brand.shapes?.length ?? 0)) + (kept?.shapes?.length ?? 0)
  const ofThing = THING_AS_RULES * brands
  return diagramsOf(doc).reduce((all, { content }) => all + (rules + ofThing) * Object.keys(content.nodes).length + ofThing * (Object.keys(content.edges).length + content.layers.length), 0)
}

/* ------------------------------------------------------------ words */

/** The style of a thing, its settings or what a brand says of it, asked word by word. */
type Said = object
/** Words that are one thing together: a colour with the two ends of its gradient. */
export type Group = readonly string[]

const FILL: Group = ['fill', 'fillFrom', 'fillTo', 'fillDirection']
const CANVAS: Group = ['background', 'backgroundFrom', 'backgroundTo', 'backgroundDirection']
const SHEET: Group = ['solid', 'outlineOnly']

export const SHAPE_GROUPS: readonly Group[] = [
  FILL,
  ...['stroke', 'strokeWidth', 'dash', 'frame', 'titleAs', 'textColor', 'markColor', 'fontSize', 'bold', 'italic', 'font', 'iconMode', 'opacity', 'fillOpacity', 'strokeOpacity', 'glow', 'radius', 'corner', 'labelMode'].map((word) => [word]),
]
export const CONNECTOR_GROUPS: readonly Group[] = ['color', 'width', 'opacity', 'fontSize', 'textColor', 'textBackground', 'font', 'glow'].map((word) => [word])
export const LAYER_GROUPS: readonly Group[] = [['color'], SHEET, ['sheetGlow'], ['sheetTint']]
/** The words of the settings that are written as they are said. The shape theme and the size of the text on shapes turn every shape, and are laid by their own hands. */
export const SETTINGS_GROUPS: readonly Group[] = [CANVAS, ['gridColor'], ['gridStyle'], ['connectorFontSize'], ['labelMode']]

export const wordOf = (said: Said, word: string): unknown => (said as Record<string, unknown>)[word]
const same = (a: unknown, b: unknown): boolean => (typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b)
export const sameIn = (group: Group, a: Said, b: Said): boolean => group.every((word) => same(wordOf(a, word), wordOf(b, word)))
export const says = (group: Group, words: Said): boolean => group.some((word) => wordOf(words, word) !== undefined)

/** An object with the words of a group as another says them, and without those that it does not say. */
function withGroup<T extends object>(item: T, group: Group, from: Said): T {
  const next = { ...item } as Record<string, unknown>
  for (const word of group) {
    const value = wordOf(from, word)
    if (value === undefined) delete next[word]
    else next[word] = value
  }
  return next as T
}

/** What a brand laid, as it still stands, back to what the thing came with. Pure; the same object where nothing of the brand stands. */
function peeled<T extends object>(item: T, groups: readonly Group[], laid: Said, usual: Said): T {
  let next = item
  for (const group of groups) if (says(group, laid) && !sameIn(group, next, usual) && sameIn(group, next, laid)) next = withGroup(next, group, usual)
  return next
}

/** The words of a brand on a thing: each group that is still as the thing came takes the brand's; `left` is true where one was chosen and stays. */
function laidOn<T extends object>(item: T, groups: readonly Group[], brand: Said, isUsual: (group: Group, item: Said) => boolean): { item: T; left: boolean } {
  let next = item
  let left = false
  for (const group of groups) {
    if (!says(group, brand) || sameIn(group, next, brand)) continue
    if (isUsual(group, next)) next = withGroup(next, group, brand)
    else left = true
  }
  return { item: next, left }
}

/** The words that say something, without the ones that ask for what a thing comes with. */
const spoken = (words: object | undefined): Record<string, unknown> => Object.fromEntries(Object.entries(words ?? {}).filter(([, value]) => value !== null && value !== undefined))

/* ------------------------------------------------------------ shapes */

/** What a drawing says of the shapes that come into it. */
export type ShapesComeIn = Pick<DocSettings, 'shapeTheme' | 'shapeFontSize'>
export const shapesComeIn = (doc: ArchDocument): ShapesComeIn => ({ shapeTheme: shapeThemeOf(doc), shapeFontSize: doc.settings.shapeFontSize })

/** The style that a shape comes with in a drawing: that of its concept in the drawing's shape theme, else of its outline, its picture or its parts. */
export function usualStyle(node: NodeItem, drawing: ShapesComeIn): NodeStyle {
  const concept = node.artSvg === undefined && node.parts === undefined ? conceptById(node.concept) : undefined
  const look = concept && conceptLook(concept, drawing.shapeTheme)
  const style =
    look && look.kind === node.kind && look.art === node.art
      ? look.style
      : createNode({ id: node.id, layerId: node.layerId, kind: node.kind, concept: node.kind === 'art' ? undefined : node.concept, style: { fill: newShapeFill(node) } }).style
  return { ...style, fontSize: newShapeTextSize(style.fontSize, drawing) }
}

/** All that an official icon takes of a brand: how its name is written. */
const NAME_WORDS: ReadonlySet<string> = new Set(['textColor', 'fontSize', 'bold', 'italic', 'font', 'labelMode'])
const ZONE_WORDS_OF_STYLE: ReadonlySet<string> = new Set(['dash', 'frame', 'titleAs', 'fillOpacity', 'strokeOpacity'])

/** Whether a word would show on this shape: a brand writes no other. */
export function shows(node: NodeItem, word: string): boolean {
  if (hasOfficialArt(node)) return NAME_WORDS.has(word)
  if (FILL.includes(word)) return colourParts(node).background.field !== null
  if (word === 'iconMode') return takesIconMode(node)
  if (word === 'radius' || word === 'corner') return answersRadius(node.kind)
  return !ZONE_WORDS_OF_STYLE.has(word) || node.kind === 'zone'
}

/** A brand made ready to be asked, shape by shape. */
interface Ready {
  rules: Array<{ holds: (node: NodeItem) => boolean; style: BrandStyle }>
  /** What the rules say together of the shapes that are one thing to them, by `sortOf`: each made once. */
  said: Map<string, Readonly<Record<string, unknown>>>
  /** The size of the text on shapes that the sizes of its rules are said beside. */
  textSize: number
  connectors: Record<string, unknown>
  layers: Record<string, unknown>
}

/** A rule asks nothing of the diagram, so it is held against none. */
export const NO_DIAGRAM: DiagramContent = { layers: [], groundLayerId: '', nodes: {}, edges: {}, views: [] }

const READY = new WeakMap<object, Ready>()

function readied(brand: Brand | BrandKept): Ready {
  let ready = READY.get(brand)
  if (!ready) {
    ready = {
      rules: (brand.shapes ?? []).map(({ where, style }) => ({ holds: shapeTest(NO_DIAGRAM, where), style })),
      said: new Map(),
      textSize: brand.settings?.shapeFontSize ?? SHAPE_TEXT_SIZE,
      connectors: spoken(brand.connectors),
      layers: spoken(brand.layers),
    }
    READY.set(brand, ready)
  }
  return ready
}

/** All that a rule can ask of a shape: two shapes that answer the same are one thing to every brand. */
const sortOf = (node: NodeItem): string => JSON.stringify([node.kind, node.concept, conceptById(node.concept)?.group, node.state])

/** The most sorts whose words a brand keeps in hand: a drawing has fewer, but for one whose every shape has a state of its own. */
const MOST_SORTS = 2_000

/** The rules of a brand that hold for a shape, one over the other, without the words that take something off. */
function rulesOver(node: NodeItem, ready: Ready): Readonly<Record<string, unknown>> {
  const sort = sortOf(node)
  const made = ready.said.get(sort)
  if (made) return made
  const words: Record<string, unknown> = {}
  for (const { holds, style } of ready.rules) {
    if (!holds(node)) continue
    // A colour takes the place of a gradient, and a gradient that of a colour.
    if (FILL.some((word) => word in style)) for (const word of FILL) delete words[word]
    Object.assign(words, style)
  }
  // A mark that is to stay as the shape came is said without a value, so that no ink is laid beside the fill (`markBeside`).
  const said = words.markColor === null ? { ...spoken(words), markColor: undefined } : spoken(words)
  if (ready.said.size < MOST_SORTS) ready.said.set(sort, said)
  return said
}

/** What a brand says of one shape: its rules one over the other, as the words that the style would hold. */
function saidOf(node: NodeItem, ready: Ready, usual: NodeStyle, drawing: ShapesComeIn): { words: Record<string, unknown>; official: boolean } {
  const said = rulesOver(node, ready)
  const all = Object.keys(said)
  let words: Record<string, unknown> = Object.fromEntries(all.filter((word) => shows(node, word)).map((word) => [word, said[word]]))
  const official = hasOfficialArt(node) && all.length > Object.keys(words).length
  if (typeof words.fillFrom === 'string' && typeof words.fillTo === 'string') {
    const style = withFillRun({ ...usual, fillDirection: undefined }, { from: words.fillFrom, to: words.fillTo, direction: words.fillDirection as FillDirection | undefined })
    // A kind that draws no gradient wears the middle of its two colours.
    const drawn = shapeFillRun({ kind: node.kind, style }) !== undefined
    for (const word of FILL) delete words[word]
    words = withGroup(words, drawn ? FILL : ['fill'], style)
  }
  if (typeof words.fontSize === 'number') words.fontSize = scaledFontSize(words.fontSize, ready.textSize, shapeTextSize(drawing))
  return { words, official }
}

/** The mark on a picture whose fill a brand lays takes the automatic ink, as with any hand that chooses a background; nothing where the brand says the mark itself, or that it stays as it came. */
function markBeside(node: NodeItem, words: Record<string, unknown>, usual: NodeStyle): Said {
  if (typeof words.fill !== 'string' || 'markColor' in words || sameIn(FILL, words, usual)) return {}
  const { fill: _fill, ...mark } = backgroundPatch({ ...node, style: usual }, words.fill) ?? {}
  return mark
}

/** What the brand that a drawing keeps lays on one of its shapes, the mark on it too. */
export function laidByKept(kept: BrandKept, node: NodeItem, drawing: ShapesComeIn): object {
  const usual = usualStyle(node, drawing)
  const { words } = saidOf(node, readied(kept), usual, drawing)
  return { ...markBeside(node, words, usual), ...words }
}

/** Whether the mark on a shape has the ink that came with the fill of the shape, so that nobody chose it. */
export const markCameWithFill = (node: NodeItem, usual: NodeStyle): boolean => sameIn(['markColor'], node.style, { ...usual, ...markBeside(node, { fill: node.style.fill }, usual) })

function shapePeeled(node: NodeItem, ready: Ready, drawing: ShapesComeIn): NodeItem {
  const usual = usualStyle(node, drawing)
  const { words } = saidOf(node, ready, usual, drawing)
  if (Object.keys(words).length === 0) return node
  let style = peeled(node.style, SHAPE_GROUPS, words, usual)
  // The ink of the mark came with the fill, and goes with it.
  if (sameIn(FILL, node.style, words)) style = peeled(style, [['markColor']], markBeside(node, words, usual), usual)
  return style === node.style ? node : { ...node, style }
}

function shapeLaid(node: NodeItem, ready: Ready, drawing: ShapesComeIn, canvas: readonly Color[], count?: BrandCount): NodeItem {
  const usual = usualStyle(node, drawing)
  const { words, official } = saidOf(node, ready, usual, drawing)
  if (official && count) count.official += 1
  if (Object.keys(words).length === 0) return node
  // A body colour that the shape theme gave in an earlier state is the theme's still.
  const isUsual = (group: Group, style: Said): boolean => sameIn(group, style, usual) || (group === FILL && node.style.fillTo === undefined && isFormerFill(drawing.shapeTheme, node.style.fill))
  const laid = laidOn(node.style, SHAPE_GROUPS, words, isUsual)
  let style = laid.item
  if (sameIn(FILL, style, words)) style = laidOn(style, [['markColor']], markBeside(node, words, usual), isUsual).item
  // Asked last, of the shape as it then is: its fill may be one that somebody chose.
  if (words.textColor !== undefined && same(style.textColor, words.textColor) && !readsOn(style.textColor, groundsOfName({ ...node, style }, canvas), READS.words)) {
    style = { ...style, textColor: 'auto' }
    if (count) count.unread.names += 1
  }
  if (laid.left && count) {
    count.left.shapes += 1
    if (count.left.ids.length < MOST_NAMED) count.left.ids.push(node.id)
  }
  return style === node.style ? node : { ...node, style }
}

/* ------------------------------------------------------------ connectors and layers */

/** A connector that names a Sankey is drawn as a band, in the colours of its bars. */
export const isBand = (edge: EdgeItem): boolean => typeof edge.sankey === 'string'

function connectorPeeled(edge: EdgeItem, ready: Ready): EdgeItem {
  if (isBand(edge)) return edge
  const style = peeled(edge.style, CONNECTOR_GROUPS, ready.connectors, DEFAULT_EDGE_STYLE)
  return style === edge.style ? edge : { ...edge, style }
}

function connectorLaid(edge: EdgeItem, ready: Ready, canvas: readonly Color[], count?: BrandCount): EdgeItem {
  if (isBand(edge)) return edge
  const laid = laidOn(edge.style, CONNECTOR_GROUPS, ready.connectors, (group, style) => sameIn(group, style, DEFAULT_EDGE_STYLE))
  let style = laid.item
  const { color, textColor } = ready.connectors
  const line = color !== undefined && same(style.color, color) && !readsOn(style.color, canvas, READS.line)
  const words = textColor !== undefined && same(style.textColor, textColor) && !readsOn(style.textColor, style.textBackground === undefined ? canvas : [style.textBackground], READS.words)
  if (line) style = { ...style, color: 'auto' }
  if (words) style = withGroup(style, ['textColor'], {})
  if (count) {
    if (line || words) count.unread.connectors += 1
    if (laid.left) {
      count.left.connectors += 1
      if (count.left.ids.length < MOST_NAMED) count.left.ids.push(edge.id)
    }
  }
  return style === edge.style ? edge : { ...edge, style }
}

/** A layer comes in one of the stock colours, whichever was next. */
export const isUsualLayer = (group: Group, layer: Said): boolean => (group[0] === 'color' ? LAYER_COLORS.some((stock) => same(stock, wordOf(layer, 'color'))) : !says(group, layer))

function layerLaid(layer: Layer, ready: Ready, count?: BrandCount): Layer {
  const laid = laidOn(layer, LAYER_GROUPS, ready.layers, isUsualLayer)
  if (laid.left && count) count.left.layers += 1
  return laid.item
}

/* ------------------------------------------------------------ a whole drawing */

type Turned = Pick<DiagramContent, 'nodes' | 'edges' | 'layers'>

/** Every diagram of a drawing turned, each once. The entry of a diagram that is open is out of date until it closes, and is left. */
function everyDiagram(doc: ArchDocument, turn: (content: DiagramContent, id: ID | null) => Turned): ArchDocument {
  const turnedOf = new Map<object, Turned>(diagramsOf(doc).map(({ id, content }) => [content, turn(content, id)]))
  const lay = <T extends object>(one: T): T => ({ ...one, ...turnedOf.get(one) })
  const next = lay(doc)
  if (doc.diagrams) next.diagrams = eachOf(doc.diagrams, lay)
  if (doc.trail) next.trail = doc.trail.map(lay)
  return next
}

const eachOf = <T>(items: Record<ID, T>, turn: (item: T) => T): Record<ID, T> => Object.fromEntries(Object.entries(items).map(([id, item]) => [id, turn(item)]))

/** The drawing with the brand that was laid on it taken off, asked of each shape as it stands: the settings are not touched here. */
function withoutBrand(doc: ArchDocument, kept: BrandKept): ArchDocument {
  const ready = readied(kept)
  const drawing = shapesComeIn(doc)
  return everyDiagram(doc, (content) => ({
    nodes: eachOf(content.nodes, (node) => shapePeeled(node, ready, drawing)),
    edges: eachOf(content.edges, (edge) => connectorPeeled(edge, ready)),
    layers: content.layers.map((layer, index) => peeled(layer, LAYER_GROUPS, ready.layers, { color: createLayer('', index, layer.id).color })),
  }))
}

/** The shape theme of a brand, laid as the setting is, but that no official icon is taken for a picture of another set. */
function inTheme(doc: ArchDocument, theme: string): ArchDocument {
  const themed = applyShapeTheme(doc, theme)
  if (themed === doc) return doc
  const official = new Map(diagramsOf(doc).map(({ id, content }) => [id, Object.fromEntries(Object.entries(content.nodes).filter(([, node]) => hasOfficialArt(node)))]))
  return everyDiagram(themed, ({ nodes, edges, layers }, id) => ({ nodes: { ...nodes, ...official.get(id) }, edges, layers }))
}

/** The words of a canvas as the settings hold them: of a gradient the background is the middle. */
function canvasWords(settings: BrandSettings | undefined): Record<string, unknown> {
  const words = spoken(settings)
  if (typeof words.backgroundFrom !== 'string' || typeof words.backgroundTo !== 'string') return words
  const run = withCanvasRun({ ...DEFAULT_SETTINGS }, { from: words.backgroundFrom, to: words.backgroundTo, direction: words.backgroundDirection as FillDirection | undefined })
  return withGroup(words, CANVAS, run)
}

/** What is read against the canvas of a brand is read against these; nothing where the brand says no canvas. */
export function canvasOfBrand(settings: BrandSettings | undefined): Color[] | undefined {
  const words = canvasWords(settings)
  return typeof words.background === 'string' ? groundsOfCanvas({ ...DEFAULT_SETTINGS, ...words }) : undefined
}

/**
 * The settings of a drawing as the brand has them. A value that is as a new drawing has it, or as the brand
 * before laid it, takes the brand's, or the usual one where the brand says none. The shape theme is no choice of
 * a colour: where the brand says one the drawing wears it.
 */
function settled(doc: ArchDocument, brand: Brand | undefined, kept: BrandKept | undefined, count: BrandCount): ArchDocument {
  const was = canvasWords(kept?.settings)
  const next = canvasWords(brand?.settings)
  const isUsual = (group: Group, settings: Said): boolean => sameIn(group, settings, DEFAULT_SETTINGS)
  let settings = peeled(doc.settings, SETTINGS_GROUPS, was, DEFAULT_SETTINGS)
  for (const group of SETTINGS_GROUPS) {
    const laid = laidOn(settings, [group], next, isUsual)
    settings = laid.item
    if (laid.left) count.left.settings.push(group[0])
  }
  let out = settings === doc.settings ? doc : { ...doc, settings }
  const theme = next.shapeTheme ?? (was.shapeTheme === shapeThemeOf(doc) ? defaultShapeTheme() : undefined)
  if (typeof theme === 'string') out = inTheme(out, theme)
  const stands = doc.settings.shapeFontSize
  const mine = stands === undefined || stands === was.shapeFontSize
  const size = next.shapeFontSize ?? (was.shapeFontSize === undefined ? undefined : SHAPE_TEXT_SIZE)
  if (typeof size !== 'number' || size === shapeTextSize(doc.settings)) return out
  // Where a text would come to the least or the most that it may be, no size gives its share back: nothing is written.
  if (mine && boundMetBy(out, size) === null) return withShapeTextSize(out, size)
  if (next.shapeFontSize !== undefined) count.left.settings.push('shapeFontSize')
  return out
}

/** Whether two things of a drawing say the same, whatever the order of their words. */
function equal(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  const [left, right] = [Object.entries(a).filter(([, value]) => value !== undefined), Object.entries(b).filter(([, value]) => value !== undefined)]
  return left.length === right.length && left.every(([key, value]) => Object.hasOwn(b, key) && equal(value, wordOf(b, key)))
}

/** The drawing that was given wherever `after` says the same, with what differs counted: laying a brand again where nothing is new changes nothing. */
function keptWhereEqual(before: ArchDocument, after: ArchDocument, count: BrandCount): ArchDocument {
  const was = new Map(diagramsOf(before).map(({ id, content }) => [id, content]))
  const oldWhereEqual = <T>(old: T | undefined, now: T): T => (old !== undefined && equal(old, now) ? old : now)
  const next = everyDiagram(after, (content, id) => {
    const old = was.get(id)
    if (!old) return content
    const kept = <T>(items: Record<ID, T>, olds: Record<ID, T>): { items: Record<ID, T>; turned: number } => {
      const out = Object.fromEntries(Object.entries(items).map(([id, item]) => [id, oldWhereEqual(olds[id], item)]))
      const differ = Object.keys(out).filter((id) => out[id] !== olds[id]).length
      return { items: differ === 0 ? olds : out, turned: differ }
    }
    const nodes = kept(content.nodes, old.nodes)
    const edges = kept(content.edges, old.edges)
    const layers = content.layers.map((layer, index) => oldWhereEqual(old.layers[index], layer))
    const sheets = layers.filter((layer, index) => layer !== old.layers[index]).length
    count.shapes += nodes.turned
    count.connectors += edges.turned
    count.layers += sheets
    if (nodes.turned + edges.turned + sheets > 0) count.diagrams += 1
    return { nodes: nodes.items, edges: edges.items, layers: sheets === 0 ? old.layers : layers }
  })
  const settings = oldWhereEqual(before.settings, after.settings)
  return count.diagrams === 0 && settings === before.settings ? before : { ...next, settings }
}

/**
 * A drawing with a brand laid on every diagram of it, with a count of what was written and what was left. Pure:
 * the drawing that is given is never changed.
 *
 * `kept` is what the drawing keeps of the brand that it is in: what still stands as that brand laid it is not
 * anybody's choice. The answered `kept` takes its place. `none` takes the brand off. A drawing that was turned
 * dark or neon is first as it was drawn; where the brand is taken off it is turned to that look again.
 *
 * @param id the brand's id in its workspace, for `kept`
 */
export function applyBrand(doc: ArchDocument, brand: Brand | 'none', kept?: BrandKept, id?: string): BrandTurn {
  const count: BrandCount = { shapes: 0, connectors: 0, layers: 0, diagrams: 0, left: { shapes: 0, connectors: 0, layers: 0, ids: [], settings: [] }, unread: { names: 0, connectors: 0 }, official: 0 }
  const laying = brand === 'none' ? undefined : brand
  if (!laying && !kept) return { doc, count }
  const look = doc.settings.palette
  const drawn = look === undefined ? doc : undressed(doc)
  const bare = settled(kept ? withoutBrand(drawn, kept) : drawn, laying, kept, count)
  let next = bare
  if (laying) {
    const ready = readied(laying)
    const drawing = shapesComeIn(bare)
    next = everyDiagram(bare, (content, inside) => {
      const canvas = groundsOfCanvas(settingsInside(bare.settings, inside === null ? undefined : bare.diagrams?.[inside]))
      return {
        nodes: eachOf(content.nodes, (node) => shapeLaid(node, ready, drawing, canvas, count)),
        edges: eachOf(content.edges, (edge) => connectorLaid(edge, ready, canvas, count)),
        layers: content.layers.map((layer) => layerLaid(layer, ready, count)),
      }
    })
  } else if (look !== undefined) {
    const turn = applyLook(bare, look)
    next = { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
  }
  const out: BrandTurn = { doc: keptWhereEqual(doc, next, count), count }
  if (!laying) return out
  out.kept = keptOfBrand(laying, id)
  if (laying.start && startViewOf(mainViews(doc)) === undefined) out.start = laying.start
  if (laying.font) out.font = laying.font
  return out
}

/** A drawing that was turned dark or neon, as it was drawn. */
export function undressed(doc: ArchDocument): ArchDocument {
  const turn = applyLook(doc, 'none', keptOf(doc.settings))
  return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
}

export const mainViews = (doc: ArchDocument): ArchDocument['views'] => diagramsOf(doc).flatMap(({ id, content }) => (id === null ? content.views : []))

/* ------------------------------------------------------------ what is made later */

/** What one new thing asks of the settings of its drawing. For a diagram with a background of its own: `settingsInside` (../model/backgroundOf.ts). */
export type InBrand = Partial<Pick<DocSettings, 'shapeTheme' | 'shapeFontSize' | 'palette' | 'paletteOver' | 'backgroundFrom' | 'backgroundTo' | 'backgroundDirection'>> &
  Pick<DocSettings, 'background'> & { brand?: BrandKept }

/** The canvas that a brand's colours are read against: while a look colours the drawing, the one that the look replaced. */
const canvasUnderLook = (drawing: InBrand): Color[] => groundsOfCanvas({ ...DEFAULT_SETTINGS, ...drawing, ...(drawing.palette !== undefined && drawing.paletteOver !== undefined && { background: drawing.paletteOver }) })

/** A new shape in the brand of its drawing: what the brand laid on the whole drawing makes of it. The very shape where the drawing is in none. */
export function shapeIntoBrand(node: NodeItem, drawing: InBrand): NodeItem {
  if (drawing.brand === undefined) return node
  return shapeLaid(node, readied(drawing.brand), { shapeTheme: drawing.shapeTheme ?? defaultShapeTheme(), shapeFontSize: drawing.shapeFontSize }, canvasUnderLook(drawing))
}

/** A new connector in the brand of its drawing. */
export function connectorIntoBrand(edge: EdgeItem, drawing: InBrand): EdgeItem {
  return drawing.brand === undefined ? edge : connectorLaid(edge, readied(drawing.brand), canvasUnderLook(drawing))
}

/** A new layer in the brand of its drawing. */
export function layerIntoBrand(layer: Layer, drawing: InBrand): Layer {
  return drawing.brand === undefined ? layer : layerLaid(layer, readied(drawing.brand))
}
