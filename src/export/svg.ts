import { artElementsMarkup, artFit, artGroup } from '../art'
import type { Artwork, NamesRun } from '../art'
import { tellLeftOut, tellNobody } from '../art/drawn'
import type { Hears } from '../art/drawn'
import { runInBox, runKey, runSvgUnder, sixDigits } from '../art/run'
import { sha256 } from '../files/sha256'
import type { ArchDocument, ArrowHead, Color, ID, NodeItem } from '../model/types'
import { wearsBoth } from '../scene/edges/layout'
import { artBox, buildFlatDiagram } from './flat/build'
import { drawnOnPages, heldByDiagrams, shapesDrawn } from './flat/drawn'
import { dashPattern, endDirections, headPath, headSize, headSizeOn, pairInset, pairMeasure, pairOfLines, polylineLength, shortenPolyline } from './flat/connectors'
import { insideTitle } from './flat/deck'
import type { PageBackground } from './flat/deck'
import { brandFaceCss, brandFamily, hasAllOf, inBrand, measureIn, weightIn } from './brandInFiles'
import type { BrandFiles } from '../look/brandFiles'
import { isBrandType } from '../look/brandType'
import { cutOf, fontFaceCss, loadedLabelFonts, loadLabelFonts } from './flat/fonts'
import type { FontCut } from './flat/fonts'
import { penStrokes, headByHand, connectorLineByHand } from './flat/freehand'
import { lineAroundLabel, piecesOf } from './flat/halfShown'
import { homeLoopHeadPath } from './flat/homeLoops'
import { keyLabels } from './flat/key'
import { lineStretches } from './flat/labelStretches'
import type { InkStretch } from './flat/labelStretches'
import { fmt, polygon, toSvgPath } from './flat/path'
import type { PathCommand, Pt } from './flat/path'
import { penNamePath, penRoom } from './flat/penNames'
import type { PenNamePath, PenRoom } from './flat/penNames'
import { artPictureKey } from './flat/pictures'
import { picturesInOneColour } from './flat/runsOff'
import { bandsInOneColour } from './flat/sankey'
import { shownPicture } from './flat/solid'

/** What `SvgOptions.solidPictures` takes, made in a step that is awaited: asked for where the SVG is asked for; and what those pictures count for before one is painted. */
export { picturesCounted, solidPictures } from './flat/solid'
/** What `SvgOptions.drawnPictures` takes, made in a step that is awaited: asked for where the page itself shows the SVG. */
export { drawnPictures } from './flat/pictures'
import type { FlatBand, FlatBarWords, FlatConnector, FlatDiagram, FlatHomeLoop, FlatInside, FlatKey, FlatLabel, FlatLayer, FlatMark, FlatPart, FlatShape, FlatSign, FlatZoneSign } from './flat/types'
import { escapeAttribute, escapeText } from './flat/xml'
import { measureMono, MONO_FONT_FAMILY } from './monoWords'
import { baselineOf, blockWidth, LABEL_FONT_FAMILY, LABEL_WEIGHT_BOLD, LABEL_WEIGHT_REGULAR, wrapText } from './text'
import type { TextMeasurer } from './text'

/**
 * The diagram that is open, as a standalone SVG seen from straight above.
 *
 * One `<g>` per layer (bottom layer first), each holding its zones, connectors, shapes, the signs of its loops
 * and connector labels in that order. A loop that says its logic wears the stage's sign on its line (a group
 * with `data-loop-sign`), titled with the words of its kind. Shapes are paths in a group that carries the shape's position and rotation; labels are real
 * `<text>`; arrowheads are plain filled paths rather than markers, so the file survives conversion to PDF and
 * import into drawing tools unchanged. A shape made of artwork (`data-kind="art"`) holds the artwork's own
 * elements, in a group that fits them into the shape without stretching them, with its name under it or on it. A shape that has a
 * diagram inside carries a small mark at its top-right corner (a group with `data-inside`), titled with that
 * diagram's name. A shape that has a state carries the mark of that state at its bottom-left corner (a group
 * with `data-state`), titled "State:" and the state. A drawing that shows a state ends with the key of its
 * states (a group with `data-key="states"`): the title "States" and a row for each state, a group with
 * `data-row` that holds the mark and, as text, the state and how many shapes have it.
 *
 * A band of a Sankey is a group with `data-band` (`band`, or `hairline` and `nought` for one too thin to be seen as
 * a band) that holds its outline as one path, after the zones of its layer and before its connectors. The name and
 * the amount of a bar are text in a group with `data-words-for`, after the shapes of the layer.
 */

export interface SvgOptions {
  /** Layers to draw. Default: the visible layers. */
  layerIds?: readonly ID[]
  /** Show only: the shapes to draw (`useUI`'s `shownNodeIds`). Null or absent: every shape. */
  shownNodeIds?: readonly ID[] | null
  /**
   * Page colour: a `#rgb` / `#rrggbb` colour, or null (or `'transparent'`) for no page at all. Default: the
   * document's background. `'light'` and `'dark'` work as in the paged exports. `'auto'` inks are resolved
   * against it, and against white when it is transparent.
   */
  background?: PageBackground
  /** Space around the drawing, in diagram units. Default 40. */
  padding?: number
  /** Multiplies the `width` / `height` of the SVG (the viewBox stays in diagram units). Default 1. */
  scale?: number
  /**
   * Put the label font inside the file so it looks the same on machines that do not have it.
   * The font files are loaded on demand: `await loadSvgFonts()` once before asking for this.
   */
  embedFont?: boolean
  /** The files of the font of the drawing's brand: `await brandFilesOf(doc)` (src/look/brandFiles.ts) before asking. With `embedFont` the letters that the drawing uses go into the file. */
  brandFiles?: BrandFiles | null
  /**
   * The pictures of the shapes of parts and of the 3D models in hand, by their keys: `await solidPictures(doc)`
   * (flat/solid.ts) before asking. Without them a shape of parts is drawn as its name alone, and a 3D model as
   * its base and its name.
   */
  solidPictures?: ReadonlyMap<string, string | null>
  /**
   * The SVG pictures of the image shapes as a room apart from the page drew them, by their addresses: `await
   * drawnPictures([doc], tell)` (flat/pictures.ts) before asking, wherever this page itself shows the text (a preview, a
   * printed page): the text then holds the room's pixels and never a picture's own text. Without them each picture
   * stands in the text as it came: the file that is written out.
   */
  drawnPictures?: ReadonlyMap<string, string | null>
  /**
   * The hearer of whoever makes the text, where it has one of its own (a preview, a printed page: the `tell` of their
   * table): it hears of a picture that the flat drawing leaves out (`FlatOptions.tell`), and of one for which the
   * text holds no image (`FlatSvgOptions.tell`). Without it whoever makes an export now is told: the file that is
   * written out.
   */
  tell?: Hears
  /**
   * How the bands of a Sankey are drawn where this text is the picture of a file of another format (the preview
   * of the export window): `'one-colour'`, each band in the colour halfway along it, as slides hold it; `tell`
   * hears of each. Left out, a band turns from the colour of one bar to that of the other.
   */
  bands?: 'one-colour'
  /**
   * How a fill of a picture, the fill of a shape and the canvas that run from one colour to the next are drawn
   * where this text is the picture of a file that holds them in one colour (the preview of a PDF and of slides):
   * `'one-colour'`, the colour at the middle of the run; `tell` hears of each shape and of the canvas. Left out,
   * each runs: its gradient lies in the head.
   */
  pictures?: 'one-colour'
  /** Asked once with how much the picture draws (`drawnOnPages`, flat/drawn.ts), before a letter of the text is made. What it throws ends the export. */
  beforeDrawing?: (drawn: number) => void
  /** Asked again and again while the picture is laid out (`FlatOptions.whileWorking`) and, once `beforeDrawing` has been asked, while its text is written (`FlatSvgOptions.whileWorking`). What it throws ends the export. */
  whileWorking?: () => void
}

export interface SvgResult {
  svg: string
  /** Size of the image in CSS pixels (the padded bounds times `scale`). */
  width: number
  height: number
}

/** Loads the label font so that `renderSvg(doc, { embedFont: true })` can embed it. Safe to call repeatedly. */
export async function loadSvgFonts(): Promise<void> {
  await loadLabelFonts()
}

/** What an SVG draws of a document, as the walk of src/export/flat/drawn.ts is asked: the layers that are asked for, and no diagram inside. */
const walkOfSvg = (opts: Pick<SvgOptions, 'layerIds'>) => [Array.isArray(opts.layerIds) ? opts.layerIds : undefined, false] as const

/** How much the diagram of an SVG holds, read from the document alone before anything is laid out: the open diagram, on the layers that are drawn, with the marks and the key of its states. */
export function heldBySvg(doc: ArchDocument, opts: Pick<SvgOptions, 'layerIds'> = {}): number {
  return heldByDiagrams(doc, ...walkOfSvg(opts), true)
}

/** The shapes that an SVG draws: those that `heldBySvg` counts. Their pictures are counted and painted where no shape that is not drawn should cost anything. */
export function shapesOfSvg(doc: ArchDocument, opts: Pick<SvgOptions, 'layerIds'> = {}): NodeItem[] {
  return shapesDrawn(doc, ...walkOfSvg(opts))
}

/** Renders the document's flat view as SVG. Pure and synchronous; works without a DOM. */
export function renderSvg(doc: ArchDocument, opts: SvgOptions = {}): SvgResult {
  const tell = opts.tell ?? tellLeftOut
  const laid = buildFlatDiagram(doc, {
    layerIds: Array.isArray(opts.layerIds) ? opts.layerIds : undefined,
    shownNodeIds: opts.shownNodeIds,
    background: opts.background,
    padding: opts.padding,
    states: true,
    bands: true,
    modelPictures: opts.solidPictures,
    tell,
    whileWorking: opts.whileWorking,
  })
  const banded = opts.bands === 'one-colour' ? bandsInOneColour(laid, tell) : laid
  const flat = opts.pictures === 'one-colour' ? picturesInOneColour(banded, tell) : banded
  opts.beforeDrawing?.(drawnOnPages([flat]))
  let fontCss: FlatSvgOptions['fontCss']
  if (opts.embedFont) {
    const fonts = loadedLabelFonts()
    if (!fonts) throw new Error('The label font is not loaded yet. Call "await loadSvgFonts()" before renderSvg with embedFont.')
    const files = opts.brandFiles ?? null
    const branded = files ? inBrand(flat) : []
    fontCss = (byPen) => [fontFaceCss(fonts, usedFontCuts(flat, byPen, files !== null)), files && branded.length > 0 ? brandFaceCss(files, branded) : ''].filter(Boolean).join('\n')
  }
  const pictures = opts.drawnPictures ? new Map([...(opts.solidPictures ?? []), ...opts.drawnPictures]) : opts.solidPictures
  return renderFlatSvg(flat, { scale: opts.scale, fontCss, artPictures: pictures, tell, whileWorking: opts.whileWorking })
}

/**
 * The font cuts that the labels of a diagram are printed in. `byPen`: the labels that a writer wrote by the pen
 * (`FlatSvgOptions.fontCss`): such a label is strokes in the file and asks for no cut. `brandIsHere`: the file carries
 * the font of its brand, and words that this font has whole ask for none either.
 */
export function usedFontCuts(flat: FlatDiagram, byPen: ReadonlySet<FlatLabel> = new Set(), brandIsHere = false): Set<FontCut> {
  const cuts = new Set<FontCut>()
  // Words in the monospace font ask for no cut of the label font.
  const printed = (label: FlatLabel | null | undefined): label is FlatLabel => !!label && label.font !== 'mono' && !byPen.has(label) && !(brandIsHere && isBrandType(label.font) && hasAllOf(label.font, label.text))
  for (const layer of flat.layers) {
    for (const { label } of layer.shapes) if (printed(label)) cuts.add(cutOf(label.bold, label.italic))
    for (const { label } of layer.connectors) if (printed(label)) cuts.add(cutOf(label.bold, label.italic))
    for (const words of layer.barWords ?? []) for (const line of words.lines) if (printed(line)) cuts.add(cutOf(line.bold, line.italic))
    if (printed(layer.rowName)) cuts.add(cutOf(layer.rowName.bold, layer.rowName.italic))
  }
  if (flat.states) for (const label of keyLabels(flat.states)) cuts.add(cutOf(label.bold, label.italic))
  return cuts
}

/**
 * Makes every line of text a separate, start-anchored `<text>` at a position measured here, instead of letting
 * the viewer centre lines with `text-anchor`. For converters that draw text in a font of their own and cannot
 * measure it through the DOM (the PDF exporter).
 */
export interface MeasuredText {
  /** Width of a line in the font the converter will draw it with. Labels are re-wrapped with it too. */
  measure: TextMeasurer
  /** `font-family` to write for a cut: a single family the converter knows. */
  fontFamily: (bold: boolean, italic: boolean) => string
  /**
   * Whether weight and slant are written as well (`font-weight="bold"`, `font-style="italic"`). False when
   * every cut has a family name of its own, which already says both.
   */
  styled: boolean
  /**
   * The cut in which the converter writes words of its own into its file (the titles of the pages of a PDF).
   * Words that are written and not painted (the words of a name by the pen) stand in it, so they bring no cut
   * into the file that its titles do not bring. Absent: such words stand in the cut of their name.
   */
  carried?: { bold: boolean; italic: boolean }
  /** The family of a cut of the font of the drawing's brand, where the converter's file carries it. Absent: its words stand in the font above, their lines as they are. */
  brandFamily?: (bold: boolean) => string
}

export interface FlatSvgOptions {
  scale?: number
  /**
   * The `@font-face` rules to embed, asked once the layers are written, with the labels that the pen wrote: which
   * name is strokes and which is printed is known only then.
   */
  fontCss?: (byPen: ReadonlySet<FlatLabel>) => string
  measuredText?: MeasuredText
  /**
   * Writes the opacity of a see-through artwork shape onto each element of the artwork instead of onto the
   * group around them. For converters that do not blend a group as a whole: svg2pdf.js hands a group's opacity
   * down to its children as a default, so an element with an opacity of its own would lose the shape's.
   */
  ungroupedOpacity?: boolean
  /**
   * Pictures of see-through artwork shapes, by `artPictureKey` (flat/pictures.ts). A shape that has one is
   * drawn as that picture, faded as a whole, instead of as the artwork's own elements. For the same
   * converters: faded one by one, elements that overlap show through each other, which a picture cannot.
   * Artwork that is not see-through is always drawn as its elements.
   */
  artPictures?: ReadonlyMap<string, string | null>
  /**
   * The hearer of whoever makes the text: it hears of the picture of an image shape for which the text holds no
   * image though `artPictures` says nothing of it: an address that the writer would change (flat/solid.ts,
   * `shownPicture`). Without it nobody is told: a diagram's small picture says nothing of what it leaves out, and
   * a PDF tells of each such picture itself before its pages are written.
   */
  tell?: Hears
  /** Asked again and again while the text is written: at every `WRITTEN_BETWEEN_ASKINGS`th thing of the layers. What it throws ends the writing. */
  whileWorking?: () => void
  /**
   * The room that the names by the pen have left in the file that this text becomes a part of (flat/penNames.ts).
   * Who writes several texts into one file hands the one room of that file to each of them. Without it the text
   * is a file by itself and has a room of its own.
   */
  penRoom?: PenRoom
}

/** How many things of the layers (a shape, a band, a line, a label) the text is written of between two askings of `whileWorking`. */
const WRITTEN_BETWEEN_ASKINGS = 200

/** What the writer of a layer tells of each thing before it writes it: `whileWorking` is asked at every `WRITTEN_BETWEEN_ASKINGS`th. */
function askedWhileWriting(whileWorking: (() => void) | undefined): () => void {
  let written = 0
  return () => {
    if (++written % WRITTEN_BETWEEN_ASKINGS === 0) whileWorking?.()
  }
}

/** Renders an already built flat diagram. */
export function renderFlatSvg(flat: FlatDiagram, options: FlatSvgOptions = {}): SvgResult {
  const scale = typeof options.scale === 'number' && Number.isFinite(options.scale) && options.scale > 0 ? options.scale : 1
  const { bounds } = flat
  const width = Number((bounds.width * scale).toFixed(2))
  const height = Number((bounds.height * scale).toFixed(2))
  const ctx: Context = {
    text: options.measuredText ?? null,
    ungroupedOpacity: options.ungroupedOpacity === true,
    artPictures: options.artPictures ?? null,
    tell: options.tell ?? tellNobody,
    writing: askedWhileWriting(options.whileWorking),
    id: idMaker(),
    signs: new Map(),
    run: (run) => runs.ofPicture(run),
    fillRun: (run) => runs.ofFill(run),
    penRoom: options.penRoom ?? penRoom(),
    byPen: new Set(),
  }
  const runs = runEntries(ctx.id)
  const signs = zoneSignsOf(flat)
  for (const artwork of signs.keys()) ctx.signs.set(artwork, ctx.id('picture', artwork, 'picture'))
  const hasPictures =
    (ctx.artPictures?.size ?? 0) > 0 ||
    flat.layers.some((l) => l.shapes.some((s) => s.image || s.label?.raster) || l.connectors.some((c) => c.label?.raster) || l.rowName?.raster) ||
    (flat.states !== undefined && keyLabels(flat.states).some((label) => label.raster))

  const out: string[] = []
  out.push(
    `<svg${attrs({
      xmlns: 'http://www.w3.org/2000/svg',
      'xmlns:xlink': hasPictures || signs.size > 0 ? 'http://www.w3.org/1999/xlink' : null,
      width,
      height,
      viewBox: `${fmt(bounds.x)} ${fmt(bounds.y)} ${fmt(bounds.width)} ${fmt(bounds.height)}`,
      'font-family': ctx.text ? ctx.text.fontFamily(false, false) : LABEL_FONT_FAMILY,
    })}>`,
  )
  out.push(`  <title>${escapeText(flat.name)}</title>`)
  const afterTitle = out.length
  // The picture of a sign lies here once, exactly as its artwork draws it: every zone that wears it points at it.
  if (signs.size > 0) out.push('  <defs>', ...Array.from(signs, ([artwork, art]) => `    <g${attrs({ id: ctx.signs.get(artwork) })}>${artElementsMarkup(art)}</g>`), '  </defs>')
  const afterSigns = out.length
  if (flat.background !== null) out.push(`  ${pageSvg(flat.bounds, flat.background, flat.canvasRun, ctx.fillRun)}`)
  // One line at a time: a layer may hold more lines than a call takes arguments.
  for (const layer of flat.layers) for (const line of indent(layerSvg(layer, ctx), 1)) out.push(line)
  if (flat.states) out.push(...indent(keySvg(flat.states, ctx), 1))
  // The gradients of the canvas, of the pictures and of the fills of shapes lie in the head, beside the signs: which ones the file holds is known once its shapes are written.
  if (runs.entries.length > 0) out.splice(afterSigns, 0, ['  <defs>', ...indent(runs.entries, 2), '  </defs>'].join('\n'))
  // The rules of the fonts lie first in the head: which cuts the file needs is known once its names are written.
  const fontCss = options.fontCss?.(ctx.byPen)
  if (fontCss) out.splice(afterTitle, 0, `  <defs><style>${escapeText(fontCss)}</style></defs>`)
  out.push('</svg>')
  return { svg: out.join('\n') + '\n', width, height }
}

/* ------------------------------------------------------------------ pieces */

interface Context {
  text: MeasuredText | null
  ungroupedOpacity: boolean
  artPictures: ReadonlyMap<string, string | null> | null
  tell: Hears
  /** Told of each thing of a layer before its text is written (`askedWhileWriting`). */
  writing: () => void
  /** Makes an id that reads well as a layer name in a drawing tool and is unique within this SVG. */
  id: (prefix: string, name: string, fallback: string) => string
  /** The id under which the picture of a sign lies in the head of the file, by the id of its artwork. */
  signs: Map<string, string>
  /** The id under which the gradient of a run of a picture lies in the head of the file. */
  run: NamesRun
  /** The id under which the gradient of a run of the fill of a shape lies in the head of the file. */
  fillRun: NamesRun
  /** The room that the names by the pen have left in this file (flat/penNames.ts). */
  penRoom: PenRoom
  /** The labels that the pen wrote in this file. */
  byPen: Set<FlatLabel>
}

const UTF8 = new TextEncoder()

/** How many digits of the sum of a gradient the id of a fill holds: 48 bits. */
const MARK_DIGITS = 12

/**
 * The mark of the gradient of a fill: the first digits of the SHA-256 of its key, so one gradient bears one mark
 * in every file and at every making, and two files bear one id only where both hold that gradient.
 */
const markOf = (key: string): string => sha256(UTF8.encode(key)).slice(0, MARK_DIGITS)

/**
 * The gradients of a file, in its head: each different run of a picture once and each different run of a fill
 * once (`runKey`), in the order in which the page and the shapes that are written name them. A fill is the body
 * of a shape or the page of a canvas that runs. A run is said in the units of what wears it, so one entry serves
 * every picture, or every shape and page of one size, that wears it.
 *
 * The gradient of a picture lies under a counted id of the file's own maker. The gradient of a fill lies under
 * the mark of the gradient itself; the maker still gives no id twice. Neither id holds anything of a picture, a
 * shape or a layer, and a fill never names the entry of a picture nor a picture that of a fill.
 */
function runEntries(id: Context['id']): { ofPicture: NamesRun; ofFill: NamesRun; entries: string[] } {
  const entries: string[] = []
  const namedBy = (idOf: (key: string) => string): NamesRun => {
    const ids = new Map<string, string>()
    return (run) => {
      const key = runKey(run)
      let name = ids.get(key)
      if (name === undefined) {
        name = idOf(key)
        ids.set(key, name)
        entries.push(runSvgUnder(run, name))
      }
      return name
    }
  }
  const marked = (key: string): string => {
    const mark = markOf(key)
    return id('run', mark, mark)
  }
  return { ofPicture: namedBy(() => id('run', '', 'fill')), ofFill: namedBy(marked), entries }
}

/** The pictures of the signs that the zones of a page wear, each once, by the id of its artwork. */
function zoneSignsOf(flat: FlatDiagram): Map<string, Artwork> {
  const signs = new Map<string, Artwork>()
  for (const layer of flat.layers) for (const { sign } of layer.shapes) if (sign) signs.set(sign.artwork, sign.art)
  return signs
}

/**
 * Ids are prefixed ("shape-…", "connector-…") so that they stay clear of a host page's own ids when the SVG
 * is put inline into a document.
 */
function idMaker(): Context['id'] {
  const used = new Set<string>()
  // The number to try next for each name: a thousand connectors between two shapes are not counted through again for each.
  const next = new Map<string, number>()
  return (prefix, name, fallback) => {
    const base = `${prefix}-${slug(name) || fallback}`
    let id = base
    let n = next.get(base) ?? 2
    while (used.has(id)) id = `${base}-${n++}`
    next.set(base, n)
    used.add(id)
    return id
  }
}

type AttributeValue = string | number | null | undefined | false

function attrs(map: Record<string, AttributeValue>): string {
  let out = ''
  for (const [name, value] of Object.entries(map)) {
    if (value === null || value === undefined || value === false) continue
    out += ` ${name}="${typeof value === 'number' ? fmt(value) : escapeAttribute(value)}"`
  }
  return out
}

function indent(lines: string[], levels: number): string[] {
  const pad = '  '.repeat(levels)
  return lines.map((l) => pad + l)
}

/** The name in lower-case ASCII letters, digits and dashes ("API gateway" gives "api-gateway"); may be empty. */
function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '')
}

function layerSvg(layer: FlatLayer, ctx: Context): string[] {
  const out: string[] = []
  out.push(`<g${attrs({ id: ctx.id(`layer-${layer.index + 1}`, layer.name, 'layer'), 'data-name': layer.name, 'data-layer-id': layer.id })}>`)
  const zones = layer.shapes.filter((s) => s.kind === 'zone')
  const others = layer.shapes.filter((s) => s.kind !== 'zone')
  /** Writes each of these things of the layer in its turn. */
  const write = <Thing>(things: readonly Thing[], text: (thing: Thing) => string[]): void => {
    for (const thing of things) {
      ctx.writing()
      out.push(...indent(text(thing), 1))
    }
  }
  write(zones, (shape) => shapeSvg(shape, ctx))
  write(layer.bands ?? [], (band) => bandSvg(band, ctx))
  write(layer.homeLoops, (loop) => homeLoopSvg(loop, ctx))
  write(layer.connectors, (connector) => connectorSvg(connector, ctx))
  write(others, (shape) => shapeSvg(shape, ctx))
  write(layer.barWords ?? [], (words) => barWordsSvg(words, ctx))
  // A sign is drawn over every line and shape of its layer and under the words that lie on a line.
  write(layer.connectors, (connector) => (connector.sign ? signSvg(connector, connector.sign, ctx) : []))
  write(layer.connectors, (connector) => (connector.label ? connectorLabelSvg(connector, connector.label, ctx) : []))
  if (layer.rowName) out.push(`  <g${attrs({ 'data-row-name': layer.id })}>`, ...indent(labelSvg(layer.rowName, ctx), 2), '  </g>')
  out.push('</g>')
  return out
}

/**
 * A band of a Sankey: its outline filled in the colour of its band, see-through as strongly as its style says.
 * A band that turns from the colour of one bar to that of the other is filled with a gradient that lies in its
 * own group, under an id that this file counts.
 */
function bandSvg(band: FlatBand, ctx: Context): string[] {
  const { blend, from, to } = band
  const gradient = blend ? ctx.id('blend', '', 'band') : null
  const strength = band.opacity < 1 ? band.opacity : null
  const out: string[] = [`<g${attrs({ id: ctx.id('band', band.name, 'band'), 'data-id': band.id, 'data-name': band.name, 'data-band': band.kind })}>`]
  if (blend && gradient) {
    const stops = blend.map((color, step) => `<stop${attrs({ offset: step / (blend.length - 1), 'stop-color': color })}/>`).join('')
    out.push(`  <linearGradient${attrs({ id: gradient, gradientUnits: 'userSpaceOnUse', x1: from.x, y1: from.y, x2: to.x, y2: to.y })}>${stops}</linearGradient>`)
  }
  out.push(`  <path${attrs({ d: toSvgPath(band.path), fill: gradient ? `url(#${gradient})` : band.colour.from, 'fill-opacity': strength })}/>`)
  for (const side of band.edge?.paths ?? []) out.push(`  <path${attrs({ d: toSvgPath(side), fill: band.edge?.color, 'fill-opacity': strength })}/>`)
  out.push('</g>')
  return out
}

/**
 * The words beside a bar of a Sankey: each line as text, over a piece of the page where bands run under them. By the
 * pen where every line of them is: a line that finds no room left for the pen in this file prints the others too.
 */
function barWordsSvg(words: FlatBarWords, ctx: Context): string[] {
  const out: string[] = [`<g${attrs({ id: ctx.id('words', words.lines[0]?.text ?? '', 'words'), 'data-words-for': words.barId })}>`]
  if (words.plate) {
    const { x, y, width, height, color } = words.plate
    out.push(`  <rect${attrs({ x, y, width, height, fill: color })}/>`)
  }
  const laid = words.lines.map((line) => layoutLabel(line, ctx))
  const pens = words.lines.map((line, at) => penOf(line, laid[at], ctx))
  const byPen = pens.every((pen) => pen !== null)
  words.lines.forEach((line, at) => out.push(...indent(labelSvg(line, ctx, laid[at], byPen ? pens[at] : null), 1)))
  out.push('</g>')
  return out
}

/**
 * What fills a part: the gradient of its run where the writer of the part names one, else its one colour. Behind
 * the name of a gradient stands that one colour, as six digits made here: a page in which the name finds no
 * gradient paints the part in it.
 */
function fillOf({ fill, run }: Pick<FlatPart, 'fill' | 'run'>, named?: NamesRun): string {
  const id = fill && run && named ? named(run) : null
  if (!fill || !id) return fill ?? 'none'
  const behind = sixDigits(fill)
  return behind ? `url(#${id}) ${behind}` : `url(#${id})`
}

/**
 * The page: one rect in the page colour over the bounds of the drawing. Where the canvas runs from one colour
 * into another, the rect is written about the middle of the page, as the body of a shape is about the middle of
 * its shape, and moved to its place: one size of page makes one gradient wherever the drawing lies. It names that
 * gradient with the page colour behind it. A run with an end out of the reach of a gradient leaves the page in
 * its one colour.
 */
function pageSvg({ x, y, width, height }: FlatDiagram['bounds'], colour: Color, canvasRun: FlatDiagram['canvasRun'], named: NamesRun): string {
  const about = { x: -width / 2, y: -height / 2, width, height }
  const run = canvasRun && runInBox(canvasRun, about)
  if (!run) return `<rect${attrs({ x, y, width, height, fill: colour })}/>`
  // Moved by what is left of the place once the corner is written to its two decimals: the rect lies where the page in one colour lies.
  const left = Number(fmt(about.x))
  const top = Number(fmt(about.y))
  return `<rect${attrs({ x: left, y: top, width, height, fill: fillOf({ fill: colour, run }, named), transform: `translate(${fmt(x - left)} ${fmt(y - top)})` })}/>`
}

function partSvg(part: FlatPart, fillOpacity = 1, opacity = 1, named?: NamesRun, lineOpacity = 1): string {
  const strokeOpacity = part.strokeOpacity ?? lineOpacity
  return `<path${attrs({
    d: toSvgPath(part.path),
    fill: fillOf(part, named),
    'fill-opacity': part.fill && fillOpacity < 1 ? fillOpacity : null,
    stroke: part.stroke,
    'stroke-width': part.stroke ? part.strokeWidth : null,
    'stroke-opacity': part.stroke && strokeOpacity < 1 ? strokeOpacity : null,
    'stroke-linejoin': part.stroke ? 'round' : null,
    // The strokes of a line drawn by hand end round, as a pen leaves them.
    'stroke-linecap': part.stroke && penStrokes(part) ? 'round' : null,
    'stroke-dasharray': part.stroke && part.dash ? part.dash.map((n) => fmt(n)).join(' ') : null,
    opacity: opacity < 1 ? opacity : null,
  })}/>`
}

/** The artwork with every element faded by `opacity`, on top of whatever opacity the element has itself. */
function fadedArtwork(art: Artwork, opacity: number): Artwork {
  return { ...art, elements: art.elements.map((element) => ({ ...element, opacity: element.opacity * opacity })) }
}

function shapeSvg(shape: FlatShape, ctx: Context): string[] {
  const transform = `translate(${fmt(shape.cx)} ${fmt(shape.cy)})`
  const out: string[] = []
  out.push(`<g${attrs({ id: ctx.id('shape', shape.name, slug(shape.kind) || 'shape'), 'data-id': shape.id, 'data-kind': shape.kind, 'data-name': shape.name, transform })}>`)
  // What is drawn of a rotated shape turns in a group of its own: its name is written beside that group, level with the page.
  const turned = (lines: string[]): string[] => (shape.rotation && lines.length ? [`<g${attrs({ transform: `rotate(${fmt(shape.rotation)})` })}>`, ...indent(lines, 1), '</g>'] : lines)
  const drawn: string[] = []

  // A see-through picture shape fades its card and its picture each on its own, as the stage, the PDF and a
  // deck do: the card shows through the picture. Faded together in a group, the picture would hide the card.
  const apart = shape.image && shape.opacity < 1 ? shape.opacity : 1
  const body: string[] = []
  for (const part of shape.parts) body.push(partSvg(part, part.fillOpacity ?? shape.fillOpacity, apart, ctx.fillRun, shape.strokeOpacity))
  if (shape.image) {
    const { x, y, width, height } = shape.image
    const href = shownPicture(shape.image.href, ctx.artPictures)
    // The picture lies on its card, whole and at its own proportions, as on the stage: its box already has
    // them when the picture's size could be read, and a viewer fits the picture into the box when it could not.
    if (href !== null) body.push(`<image${attrs({ x, y, width, height, preserveAspectRatio: 'xMidYMid meet', opacity: apart < 1 ? apart : null, 'xlink:href': href })}/>`)
    // No image is written for an address that the writer would change. Of an image shape's own picture the text's
    // maker is told, unless the table spoke of it: a table tells its own hearer of what it leaves out. A body's
    // picture goes by a key, which is the app's own making and never written.
    else if (shape.kind === 'image' && !ctx.artPictures?.has(shape.image.href)) ctx.tell('not-written', shape.image.href)
  }
  if (shape.art) {
    // The artwork exactly as it was drawn, fitted into the footprint; its group carries the opacity itself.
    const place = { cx: 0, cy: 0, width: shape.width, depth: shape.height, fill: shape.fill }
    const faded = ctx.ungroupedOpacity && shape.opacity < 1
    const picture = shape.opacity < 1 ? ctx.artPictures?.get(artPictureKey(shape) ?? '') : null
    if (picture) {
      // One picture, faded as a whole: nothing of the artwork shows through anything else of it.
      const box = artBox(shape)
      drawn.push(`<image${attrs({ x: box.minX, y: box.minY, width: box.maxX - box.minX, height: box.maxY - box.minY, opacity: shape.opacity, 'xlink:href': picture })}/>`)
    } else drawn.push(faded ? artGroup(fadedArtwork(shape.art, shape.opacity), place, ctx.run) : artGroup(shape.art, { ...place, opacity: shape.opacity }, ctx.run))
  } else if (body.length && shape.opacity < 1 && apart === 1) {
    drawn.push(`<g${attrs({ opacity: shape.opacity })}>`, ...indent(body, 1), '</g>')
  } else {
    drawn.push(...body)
  }
  out.push(...indent(turned(drawn), 1))

  if (shape.sign) out.push(...indent(zoneSignSvg(shape, shape.sign, ctx), 1))
  if (shape.label) out.push(...indent(labelSvg(shape.label, ctx), 1))
  if (shape.inside) out.push(...indent(turned(insideSvg(shape, shape.inside, ctx)), 1))
  for (const mark of shape.marks ?? []) out.push(...indent(turned(markSvg(shape, mark, ctx)), 1))
  out.push('</g>')
  return out
}

/** The mark of a diagram inside the shape. Its title is what a viewer shows when the pointer rests on it. */
function insideSvg(shape: FlatShape, inside: FlatInside, ctx: Context): string[] {
  return [
    `<g${attrs({ id: ctx.id('inside', shape.name, 'diagram'), 'data-inside': inside.diagramId, 'data-inside-name': inside.diagramName })}>`,
    `  <title>${escapeText(insideTitle(inside.diagramName))}</title>`,
    ...inside.parts.map((part) => `  ${partSvg(part)}`),
    '</g>',
  ]
}

/** A mark at a corner of the shape: the mark of its state. Its title is what a viewer shows when the pointer rests on it. */
function markSvg(shape: FlatShape, mark: FlatMark, ctx: Context): string[] {
  return [
    `<g${attrs({ id: ctx.id(mark.role, shape.name, mark.role), 'data-state': mark.word })}>`,
    `  <title>${escapeText(mark.says)}</title>`,
    ...mark.parts.map((part) => `  ${partSvg(part)}`),
    '</g>',
  ]
}

/**
 * The sign of a zone, before its title and level with the page as the title is: the picture that lies once in
 * the head of the file, at the sign's place and size. Its title is what a viewer shows when the pointer rests on it.
 */
function zoneSignSvg(shape: FlatShape, sign: FlatZoneSign, ctx: Context): string[] {
  const fit = artFit(sign.art, 2 * sign.radius, 2 * sign.radius)
  const transform = `translate(${fmt(sign.x - fit.width / 2)} ${fmt(sign.y - fit.depth / 2)}) scale(${fmt(fit.scale, 4)})`
  return [
    `<g${attrs({ id: ctx.id('zone-sign', shape.name, 'zone'), 'data-zone-sign': sign.artwork })}>`,
    `  <title>${escapeText(sign.says)}</title>`,
    `  <use${attrs({ 'xlink:href': `#${ctx.signs.get(sign.artwork)}`, transform })}/>`,
    '</g>',
  ]
}

/** The key of the states that the page shows: its title, a row for each state and the line that says how many more there are. */
function keySvg(key: FlatKey, ctx: Context): string[] {
  return [
    `<g${attrs({ id: ctx.id('key', 'states', 'states'), 'data-key': 'states' })}>`,
    ...indent(labelSvg(key.title, ctx), 1),
    ...key.rows.flatMap((row) => [`  <g${attrs({ 'data-row': row.word })}>`, ...row.parts.map((part) => `    ${partSvg(part)}`), ...indent(labelSvg(row.label, ctx), 2), '  </g>']),
    ...(key.more ? indent(labelSvg(key.more, ctx), 1) : []),
    '</g>',
  ]
}

/**
 * The two lines of a pair for a line as it was written: each run of the pen, read back from its moves and
 * lines, moved to either side (`pairOfLines`).
 */
function pairPaths(written: readonly PathCommand[], apart: number): [PathCommand[], PathCommand[]] {
  const sides: [PathCommand[], PathCommand[]] = [[], []]
  let run: Pt[] = []
  const lay = () => {
    pairOfLines(run, apart).forEach((line, side) => {
      // One command at a time: a run may hold more commands than a call takes arguments.
      for (const command of polygon(line, false)) sides[side].push(command)
    })
    run = []
  }
  for (const command of written) {
    if (command.op === 'M') lay()
    if (command.op === 'M' || command.op === 'L') run.push({ x: command.x, y: command.y })
  }
  lay()
  return sides
}

/**
 * A connector: one group that holds one path for its line and one for each of its heads. The line stops at the
 * plate of the label and goes on after it, as on the stage: the one path has a move for each stretch
 * (`lineAroundLabel`). `labelled` is the connector whose label the line gives way to: itself, or for a piece
 * of a connector with one end on the page the connector that it is a piece of. Its length says how large the
 * line ends are (`headSizeOn`): on a short connector as the stage sizes them, and the line gives way to them.
 *
 * A connector that says a pair (`FlatConnector.pair`) holds two paths for its line, each as wide as one line of
 * the pair: the line as it was shortened for its heads, cut at its label and drawn by the pen, moved to either
 * side. Both end inside their head (`pairInset`), and each carries the dashes of the one line from its own beginning.
 */
function connectorSvg(connector: FlatConnector, ctx: Context, labelled: FlatConnector = connector): string[] {
  // With one end on the page it is drawn as its pieces, each a connector of one strength (flat/halfShown.ts).
  if (connector.pieces) return piecesOf(connector).flatMap((piece) => connectorSvg(piece, ctx, connector))
  const { points, width, color } = connector
  const directions = endDirections(points)
  // Under a set that draws lines by hand an arrowhead is two strokes of the pen, and the line runs to its tip (flat/freehand.ts).
  const openStart = headByHand(connector, 'start')
  const openEnd = headByHand(connector, 'end')
  const { pair } = connector
  const roundEnds = connector.dash === 'dotted' || (connector.byHand !== undefined && connector.dash === 'solid')
  // A line end is whole beside a pair, whose two lines end inside it, and on the short line of a connector
  // between two layers, which is laid with room for it (`uprightMark`).
  const whole = pair !== undefined || connector.upright === true
  const length = polylineLength(labelled.points)
  const paired = wearsBoth(labelled.startHead, labelled.endHead)
  const size = (head: ArrowHead) => (whole ? headSize(head, width) : headSizeOn(head, width, length, paired))
  const inset = (head: ArrowHead): number => (pair ? pairInset(head, width, pair, roundEnds) : size(head).inset)
  const line = shortenPolyline(points, openStart ? 0 : inset(connector.startHead), openEnd ? 0 : inset(connector.endHead))
  const dash = dashPattern(connector.dash, width)
  // The plate of the label is the rect that `connectorLabelSvg` draws: the block as it is laid here and the room of its plate.
  const stretches = line
    ? lineAroundLabel(line, labelled, (label) => {
        const block = layoutLabel(label, ctx)
        return { width: block.width + 2 * (label.plate?.padX ?? 0), height: block.height + 2 * (label.plate?.padY ?? 0) }
      })
    : []
  // And each stretch is the pen's; a head that the pen does not draw stands where it stood.
  const byHand = stretches.map(({ points: stretch }) => connectorLineByHand(connector, stretch))
  const out: string[] = []
  out.push(
    `<g${attrs({
      id: ctx.id('connector', connector.name, 'connector'),
      'data-id': connector.id,
      'data-name': connector.name,
      opacity: connector.opacity < 1 ? connector.opacity : null,
    })}>`,
  )
  if (stretches.length > 0) {
    const written = stretches.flatMap(({ points: stretch }, i) => byHand[i] ?? polygon(stretch, false))
    const two = pair && pairMeasure(pair)
    for (const drawn of two ? pairPaths(written, two.apart) : [written]) {
      out.push(
        `  <path${attrs({
          d: toSvgPath(drawn),
          fill: 'none',
          stroke: color,
          'stroke-width': two ? two.line : width,
          'stroke-linejoin': 'round',
          // Round caps turn the near-zero dashes of a dotted line into dots, and end a solid stroke of the pen.
          'stroke-linecap': connector.dash === 'dotted' || (byHand.some(Boolean) && connector.dash === 'solid') ? 'round' : null,
          'stroke-dasharray': dash ? dash.map((n) => fmt(n)).join(' ') : null,
        })}/>`,
      )
    }
  }
  const start = openStart ?? headPath(connector.startHead, points[0], connector.startFacing ?? directions.start, width, size(connector.startHead))
  const end = openEnd ?? headPath(connector.endHead, points[points.length - 1], connector.endFacing ?? directions.end, width, size(connector.endHead))
  for (const head of [start, end]) {
    if (!head) continue
    const open = head === openStart || head === openEnd
    out.push(`  <path${attrs(open ? { d: toSvgPath(head), fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } : { d: toSvgPath(head), fill: color })}/>`)
  }
  out.push('</g>')
  return out
}

/** A loop: one group that holds a path for each stretch of its line and one for each of its arrowheads, and after it each text that it says, as the label of a connector. */
function homeLoopSvg(loop: FlatHomeLoop, ctx: Context): string[] {
  const { color, width } = loop
  return [
    `<g${attrs({ id: ctx.id('home-loop', loop.name, 'home-loop'), 'data-id': loop.id, 'data-name': loop.name })}>`,
    ...loop.stretches.map((stretch) => `  <path${attrs({ d: toSvgPath(polygon(stretch, false)), fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linejoin': 'round' })}/>`),
    ...loop.heads.map((head) => `  <path${attrs({ d: toSvgPath(homeLoopHeadPath(head, width)), fill: color })}/>`),
    '</g>',
    ...(loop.labels ?? []).flatMap((label) => connectorLabelSvg(loop, label, ctx)),
  ]
}

/**
 * The sign of the logic a loop says. Its title is what a viewer shows when the pointer rests on it and what a
 * reader of the screen is told. Its strokes end round, as the stage draws them.
 */
function signSvg(connector: FlatConnector, sign: FlatSign, ctx: Context): string[] {
  return [
    `<g${attrs({
      id: ctx.id('sign', connector.name, 'sign'),
      'data-sign-for': connector.id,
      'data-loop-sign': sign.logic,
      'stroke-linecap': 'round',
      opacity: connector.opacity < 1 ? connector.opacity : null,
    })}>`,
    `  <title>${escapeText(sign.words)}</title>`,
    ...sign.parts.map((part) => `  ${partSvg(part)}`),
    '</g>',
  ]
}

interface LabelLayout {
  lines: string[]
  width: number
  height: number
  left: number
  top: number
}

function layoutLabel(label: FlatLabel, ctx: Context): LabelLayout {
  let lines = label.lines
  let width = label.width
  // A label that goes in as a picture keeps the layout it was drawn with; so does a name by the pen, which the pen measured.
  if (ctx.text && isBrandType(label.font) && !label.raster) width = blockWidth(lines, label.fontSize, label.bold, label.italic, setIn(ctx.text, label).measure)
  else if (ctx.text && !label.raster && label.penSeed === undefined) {
    lines = wrapText(label.text, label.maxWidth, label.fontSize, label.bold, { italic: label.italic, measure: ctx.text.measure, wholeWords: label.wholeWords })
    width = blockWidth(lines, label.fontSize, label.bold, label.italic, ctx.text.measure)
  }
  const height = lines.length * label.lineHeight
  return {
    lines,
    width,
    height,
    left: label.align === 'middle' ? label.x - width / 2 : label.x,
    top: label.valign === 'middle' ? label.y - height / 2 : label.y,
  }
}

/**
 * The words of one line as the content of its text element: the line as it is, or, where it wears inks, each
 * stretch a span with its fill. Every word goes through `escapeText` and every colour through `attrs`. With
 * `from`, each span says where it begins: `from` answers that for the words before it on the line.
 */
function lineWords(line: string, stretches: readonly InkStretch[] | null | undefined, from?: (before: string) => number): string {
  if (!stretches) return escapeText(line)
  let before = ''
  return stretches
    .map(({ text, colour }) => {
      const span = `<tspan${attrs({ x: from ? from(before) : null, fill: colour })}>${escapeText(text)}</tspan>`
      before += text
      return span
    })
    .join('')
}

/** The strokes of a label that says the pen, where it stands; null where it is written in the usual letters (`penNamePath`). */
function penOf(label: FlatLabel, { lines, top }: LabelLayout, ctx: Context): PenNamePath | null {
  return label.raster || label.strength === 0 ? null : penNamePath(label, lines, top, ctx.penRoom)
}

/** How a converter sets a label: in the font of the brand where its file carries that, else in its own. */
function setIn(text: MeasuredText, { font }: FlatLabel): Pick<MeasuredText, 'measure' | 'fontFamily' | 'styled'> {
  return isBrandType(font) && text.brandFamily ? { measure: measureIn(font), fontFamily: text.brandFamily, styled: false } : text
}

function labelSvg(label: FlatLabel, ctx: Context, layout: LabelLayout = layoutLabel(label, ctx), pen: PenNamePath | null = penOf(label, layout, ctx)): string[] {
  // A title at a share of nought has no words in the file: a text that nobody sees would still be found there.
  if (label.strength === 0) return []
  if (label.raster) {
    const { x, y, width, height, href } = label.raster
    return [`<image${attrs({ x, y, width, height, 'xlink:href': href })}/>`]
  }
  const baseline = (i: number) => baselineOf(i, layout.top, label.fontSize, label.lineHeight)
  if (pen) {
    ctx.byPen.add(label)
    return penNameSvg(label, layout.lines, baseline, pen, ctx)
  }
  const inked = lineStretches(label, layout.lines)

  if (ctx.text) {
    const { measure, fontFamily, styled } = setIn(ctx.text, label)
    const font = {
      'font-family': fontFamily(label.bold, label.italic),
      'font-size': label.fontSize,
      'font-weight': styled ? (label.bold ? 'bold' : 'normal') : null,
      'font-style': styled ? (label.italic ? 'italic' : 'normal') : null,
      fill: label.color,
      'fill-opacity': label.strength,
    }
    const out: string[] = []
    layout.lines.forEach((line, i) => {
      if (!line) return
      const x = label.align === 'middle' ? label.x - measure(line, label.fontSize, label.bold, label.italic) / 2 : label.x
      const from = (before: string) => x + measure(before, label.fontSize, label.bold, label.italic)
      out.push(`<text${attrs({ x, y: baseline(i), ...font })}>${lineWords(line, inked?.[i], from)}</text>`)
    })
    return out
  }
  if (label.font === 'mono') return monoLabelSvg(label, layout.lines, baseline, inked)

  const font = {
    'font-family': label.font ? brandFamily(label.font) : null,
    'font-size': label.fontSize,
    'font-weight': label.font ? weightIn(label.font, label.bold) : label.bold ? LABEL_WEIGHT_BOLD : LABEL_WEIGHT_REGULAR,
    'font-style': label.italic ? 'italic' : null,
    fill: label.color,
    'fill-opacity': label.strength,
  }
  const anchor = label.align === 'middle' ? 'middle' : null
  const spans = layout.lines
    .map((line, i) => (line ? `<tspan${attrs({ x: label.x, y: baseline(i) })}>${lineWords(line, inked?.[i])}</tspan>` : ''))
    .join('')
  return spans ? [`<text${attrs({ 'text-anchor': anchor, ...font })}>${spans}</text>`] : []
}

/**
 * A name that the pen writes: one group, read as a picture that its title names. The title keeps the words of the
 * name as the label says them, each break of its lines one space, for a reader that does not see the strokes: a
 * word that the fit broke over two lines is one word there. The one path draws all its lines as round strokes in
 * the colour of the label, at the share of a title that is fainter than whole. One path: where strokes cross, a
 * fainter title is not drawn twice. A saved SVG holds no text element for the name; a converter is handed the
 * words once more (`unpaintedWords`).
 */
function penNameSvg(label: FlatLabel, lines: readonly string[], baseline: (i: number) => number, pen: PenNamePath, ctx: Context): string[] {
  const words = label.text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ')
  const strokes = { d: toSvgPath(pen.path), fill: 'none', stroke: label.color, 'stroke-width': pen.width, 'stroke-opacity': label.strength, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
  return [`<g${attrs({ id: ctx.id('name', words, 'name'), role: 'img' })}>`, `  <title>${escapeText(words)}</title>`, `  <path${attrs(strokes)}/>`, ...indent(unpaintedWords(label, lines, baseline, ctx), 1), '</g>']
}

/**
 * The words of a pen name for a converter, which keeps no title: a text element a line, in the order of the
 * lines, where the line stands and in its size, with no fill and no stroke, in the cut that the converter's file
 * carries. The converter writes such a text as every other and paints nothing of it, so the words are found,
 * copied and read aloud where the strokes are seen. None without a converter: a saved SVG says the words in the
 * title.
 */
function unpaintedWords(label: FlatLabel, lines: readonly string[], baseline: (i: number) => number, ctx: Context): string[] {
  if (!ctx.text) return []
  const { measure, fontFamily, styled, carried } = ctx.text
  const { bold, italic } = carried ?? label
  const font = {
    'font-family': fontFamily(bold, italic),
    'font-size': label.fontSize,
    'font-weight': styled ? (bold ? 'bold' : 'normal') : null,
    'font-style': styled ? (italic ? 'italic' : 'normal') : null,
    fill: 'none',
  }
  return lines.flatMap((line, i) => {
    if (!line) return []
    const x = label.align === 'middle' ? label.x - measure(line, label.fontSize, bold, italic) / 2 : label.x
    return [`<text${attrs({ x, y: baseline(i), ...font })}>${escapeText(line)}</text>`]
  })
}

/**
 * Words in the monospace font: one `<text>` a line, each with the width the app reckoned for it: from the
 * block's left edge, or centred on the place of a label that stands on its middle. The file carries no font for
 * them: a reader's own monospace font is drawn wider or narrower to fill that width, so the columns stand and the
 * lines of a frame of box characters still meet. A line that wears inks keeps its one `<text>` and its width:
 * its stretches are spans inside it.
 */
function monoLabelSvg(label: FlatLabel, lines: readonly string[], baseline: (i: number) => number, inked: ReturnType<typeof lineStretches>): string[] {
  const font = { 'font-family': MONO_FONT_FAMILY, 'font-size': label.fontSize, 'font-weight': label.bold ? LABEL_WEIGHT_BOLD : null, fill: label.color, 'fill-opacity': label.strength }
  return lines.flatMap((line, i) => {
    if (!line) return []
    const textLength = measureMono(line, label.fontSize, label.bold, label.italic)
    const x = label.align === 'middle' ? label.x - textLength / 2 : label.x
    return [`<text${attrs({ x, y: baseline(i), textLength, lengthAdjust: 'spacingAndGlyphs', ...font })}>${lineWords(line, inked?.[i])}</text>`]
  })
}

function connectorLabelSvg(connector: Pick<FlatConnector, 'id'>, label: FlatLabel, ctx: Context): string[] {
  const layout = layoutLabel(label, ctx)
  const out: string[] = [`<g${attrs({ id: ctx.id('label', label.lines[0] ?? '', 'label'), 'data-label-for': connector.id })}>`]
  if (label.plate && !label.plate.notDrawn) {
    const { padX, padY, radius, color, opacity } = label.plate
    out.push(
      `  <rect${attrs({
        x: layout.left - padX,
        y: layout.top - padY,
        width: layout.width + 2 * padX,
        height: layout.height + 2 * padY,
        rx: radius,
        fill: color,
        'fill-opacity': opacity < 1 ? opacity : null,
      })}/>`,
    )
  }
  out.push(...indent(labelSvg(label, ctx, layout), 1), '</g>')
  return out
}
