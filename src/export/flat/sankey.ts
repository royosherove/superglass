import { Color as Paint } from 'three'
import { bandBetween, bandCuts, bandOutline, bandPoint, type Band } from '../../geometry/sankeyBand'
import { sankeyLaid, type SankeyLaid } from '../../geometry/sankeyLaid'
import type { Hears } from '../../art/drawn'
import { shownOnPage } from '../../model/backgroundOf'
import { inkFor, isHexColor, parseHex, toHex } from '../../model/colors'
import { sankeysOf } from '../../model/sankey'
import { bandStrengthOn, sankeyColours } from '../../model/sankeyColours'
import { SANKEY_PICTURE, sankeyStyleOf } from '../../model/sankeyStyle'
import type { ArchDocument, Color, ID, NodeItem, Vec3 } from '../../model/types'
import { bandsDrawn, drawnThin, type BandDrawn } from '../../scene/sankey/bandArrays'
import { barHue } from '../../scene/sankey/barHue'
import { barWords, type BarWords } from '../../scene/sankey/labelPlace'
import { thinArrays, thinBands, thinLine, type ThinBand } from '../../scene/sankey/thinBands'
import { polygon } from './path'
import type { PathCommand, Pt } from './path'
import type { FlatBand, FlatBarWords, FlatDiagram, FlatLabel } from './types'
import { xmlSafe } from './xml'

/**
 * The Sankeys of a drawing as a flat writer draws them: a filled outline for each band and the words beside
 * each bar. The bars themselves are shapes and are laid as shapes.
 *
 * NOTHING IS RECKONED HERE. A band is the band that the stage draws (`bandsDrawn`, `thinBands` and `thinLine`
 * of ../../scene/sankey), its outline the one of ../../geometry/sankeyBand.ts seen from above, and the words
 * lie where `barWords` puts them. The stage is asked about the drawing as the page shows it: on the colour of
 * the page, with the layers that the page draws. The stage asks the heights of the layers once a bar: the flat
 * drawing hands in a drawing whose list of shapes is held still (./heldStill), for which they are reckoned once.
 *
 * `whileWorking` is asked before a Sankey is laid out, before and after each step that the stage does for it,
 * at each band, once a bar while the stage measures the words of the bars (`askingOnceABar`) and at the words
 * of each bar: whoever bounds the work of an export hears of it between any two of those.
 *
 * A band turns from the colour of the bar it leaves to the colour of the bar it reaches along the straight
 * line between the middles of its two ends, where the stage turns it along its own way: the two agree at
 * both ends and differ a little between them on a band that bends.
 */

const { size: SIZE, line: LINE, platePad: PAD } = SANKEY_PICTURE.words

/** At how many even steps a band that turns from one colour to another says its colour, both ends among them. */
const BLEND_STEPS = 5

/** One line of the words beside a bar by the pen: its text as the pen reads it, and its seed text. */
export type PenLineBeside = Pick<FlatLabel, 'text'> & Required<Pick<FlatLabel, 'penSeed'>>

/** What of a drawing a page shows. */
export interface SankeyPage {
  /** The shapes that the page draws, by their ids. */
  shapes: ReadonlyMap<ID, NodeItem>
  /** The place in the stack of each layer that the page draws. */
  layers: ReadonlyMap<ID, number>
  /** The colour that the page is read on. */
  canvas: Color
  /** The short name of a shape, as a file can carry it. */
  nameOf: (shape: NodeItem) => string
  /** The lines of the words beside a bar where the pen writes them, else null. Handed in, so that a file without words loads no pen; none for a page whose words keep the usual letters. */
  byPen?: (words: BarWords) => readonly PenLineBeside[] | null
}

/** The bands and the words of a page, each with the layer it lies with. */
export interface SankeysOnPage {
  bands: { layerId: ID; band: FlatBand }[]
  words: { layerId: ID; words: FlatBarWords }[]
  /** The bands that the stage draws where no file holds a place, by their ids: they are laid with no layer. */
  farOut: ID[]
}

/** Every Sankey of a drawing as it lies, in the order made: `whileWorking` is asked before each is laid out. */
function laidInTurn(doc: ArchDocument, whileWorking?: () => void): SankeyLaid[] {
  return sankeysOf(doc).flatMap(({ id }) => {
    whileWorking?.()
    return sankeyLaid(doc, id) ?? []
  })
}

/** The connectors of a drawing that are bands of a Sankey and the shapes that are its bars. */
export function sankeyMembers(doc: ArchDocument, whileWorking?: () => void): { bands: ReadonlySet<ID>; bars: ReadonlySet<ID> } {
  const laid = laidInTurn(doc, whileWorking)
  return { bands: new Set(laid.flatMap(({ layout }) => [...layout.bands.keys()])), bars: new Set(laid.flatMap(({ bars }) => bars.map((bar) => bar.id))) }
}

/** A colour as a file may hold it: a colour of six digits, and the ink of the page for what is none. */
const colourOn = (canvas: Color) => (colour: string): Color => (isHexColor(colour) ? toHex(parseHex(colour)) : inkFor(canvas))

const seenFromAbove = ({ x, z }: Vec3): Pt => ({ x, y: z })

/** The corners of an outline, in the order written. */
const cornersOf = (path: readonly PathCommand[]): Pt[] => path.flatMap((one) => (one.op === 'Z' ? [] : [{ x: one.x, y: one.y }]))

/** Farther out than this no file holds a place: far past every place that a drawing holds. */
const FARTHEST = 1e7

/** A point that a file can hold: both its numbers are numbers, and neither is farther out than `FARTHEST`. */
const isPlace = ({ x, y }: Pt): boolean => Math.abs(x) <= FARTHEST && Math.abs(y) <= FARTHEST

/** The closed outline between two edges that run the same way: along one, and back along the other. */
const between = (one: readonly Vec3[], other: readonly Vec3[]): PathCommand[] => polygon([...one, ...other.toReversed()].map(seenFromAbove))

/** The outline of a band: its edge toward -z from the bar it leaves, and its edge toward +z back. */
function outlineOf(band: Band): PathCommand[] {
  const { minus, plus } = bandOutline(band)
  return between(minus, plus)
}

/** The fine line inside each long side of a band, as thick as the picture says and no thicker than half the band. */
function hairlines(band: Band): PathCommand[][] {
  const inner = Math.max(0, 1 - (SANKEY_PICTURE.hairline * 2) / band.width)
  const cuts = bandCuts(band)
  const side = (across: number): Vec3[] => cuts.map((cut) => bandPoint(band, cut, across))
  return [between(side(-1), side(-inner)), between(side(inner), side(1))]
}

/** The colours of a band on its way, as the stage mixes them: none where both ends wear one colour. */
function blendOf(from: Color, to: Color): Color[] | undefined {
  if (from === to) return undefined
  const first = new Paint(from)
  const last = new Paint(to)
  return Array.from({ length: BLEND_STEPS }, (_, step) => (step === 0 ? from : step === BLEND_STEPS - 1 ? to : `#${first.clone().lerp(last, step / (BLEND_STEPS - 1)).getHexString()}`))
}

/** The strips of a thin line as closed outlines: the points of its mesh, each strip from its first cut to its last. */
function stripsOf(line: ThinBand): PathCommand[] {
  const { points, corners } = thinArrays([line])
  const at = (point: number): Vec3 => ({ x: points[point * 3], y: points[point * 3 + 1], z: points[point * 3 + 2] })
  /** The cuts that go on from the cut before them: every piece of the mesh names the first point of its second cut third. */
  const goesOn = new Set<number>()
  for (let piece = 0; piece < corners.length; piece += 6) goesOn.add(corners[piece + 2] / 2)
  const strips: PathCommand[] = []
  let minus: Vec3[] = []
  let plus: Vec3[] = []
  const laid = () => {
    if (minus.length > 1) strips.push(...between(minus, plus))
  }
  for (let cut = 0; cut < points.length / 6; cut++) {
    if (!goesOn.has(cut)) {
      laid()
      minus = []
      plus = []
    }
    minus.push(at(cut * 2))
    plus.push(at(cut * 2 + 1))
  }
  laid()
  return strips
}

/** The drawing as the page shows it to the stage: on the colour of the page, and a layer seen where the page draws it. */
function asThePageShows(doc: ArchDocument, { layers, canvas }: SankeyPage): ArchDocument {
  return { ...shownOnPage(doc, canvas), layers: doc.layers.map((layer) => ({ ...layer, visible: layers.has(layer.id) })) }
}

/** The bands of one Sankey as the page lays them: the wide ones widest first, two of one width in the order made, then the thin ones. */
function bandsOf(shown: ArchDocument, laid: SankeyLaid, page: SankeyPage, whileWorking?: () => void): Pick<SankeysOnPage, 'bands' | 'farOut'> {
  const { sankey } = laid
  const sound = colourOn(page.canvas)
  const opacity = bandStrengthOn(sankeyStyleOf(sankey.style), page.canvas)
  const ends = new Map(laid.bands.map((band) => [band.id, { from: page.shapes.get(band.source.nodeId), to: page.shapes.get(band.target.nodeId) }]))
  whileWorking?.()
  const drawn = bandsDrawn(shown, sankey.id)
  whileWorking?.()
  const thin = new Map(thinBands(shown, sankey.id).map((line) => [line.id, line]))
  const farOut: ID[] = []
  const tooFar = (band: ID): [] => {
    farOut.push(band)
    return []
  }

  const lay = (band: BandDrawn): SankeysOnPage['bands'] => {
    whileWorking?.()
    const { from, to } = ends.get(band.id) ?? {}
    if (!band.ends || !from || !to) return []
    const [start, end] = [seenFromAbove(band.ends.from), seenFromAbove(band.ends.to)]
    // Nothing is reckoned of a band whose ends are no places.
    if (![start, end].every(isPlace)) return tooFar(band.id)
    const line = thin.get(band.id)
    const whole = line ? thinLine(line) : bandBetween(band.ends.from, band.ends.to, band.width, band.bow, band.course)
    const path = line ? stripsOf(line) : outlineOf(whole)
    const edge = !line && band.edge !== undefined ? hairlines(whole) : []
    if (path.length === 0) return []
    if (!cornersOf([path, ...edge].flat()).every(isPlace)) return tooFar(band.id)
    const colour = line ? { from: inkFor(page.canvas), to: inkFor(page.canvas) } : { from: sound(band.colour.from), to: sound(band.colour.to) }
    const blend = blendOf(colour.from, colour.to)
    const flat: FlatBand = {
      id: band.id,
      name: `${page.nameOf(from)} to ${page.nameOf(to)}`,
      sourceId: from.id,
      targetId: to.id,
      kind: line ? line.kind : 'band',
      path,
      colour,
      ...(blend ? { blend } : {}),
      from: start,
      to: end,
      opacity: line ? 1 : opacity,
      ...(band.edge !== undefined && edge.length > 0 ? { edge: { color: sound(band.edge), paths: edge } } : {}),
    }
    // Under both its bars, as on the stage, where a bar stands higher than its bands lie.
    const lower = (page.layers.get(from.layerId) ?? 0) <= (page.layers.get(to.layerId) ?? 0) ? from : to
    return [{ layerId: lower.layerId, band: flat }]
  }

  const wide = drawn.filter((band) => !drawnThin(band)).toSorted((a, b) => b.width - a.width)
  return { bands: [...wide, ...drawn.filter(drawnThin)].flatMap(lay), farOut }
}

/**
 * The drawing as the stage is handed it where it measures the words of the bars: it asks `whileWorking` each
 * time its list of shapes is taken up, which the stage does once a bar, for the height at which the words of
 * the bar lie. The stage gives no other hand inside that step, and it measures every name whole: the names of
 * the bars of one Sankey can take seconds. The tables are those of `shown`, so what is remembered of them holds.
 */
function askingOnceABar(shown: ArchDocument, whileWorking: () => void): ArchDocument {
  return Object.defineProperty({ ...shown }, 'nodes', {
    enumerable: true,
    get: () => {
      whileWorking()
      return shown.nodes
    },
  })
}

/** The words beside one bar as labels of one line each. The pen stands its signs in the widths that the words were placed by, so a line by the pen keeps its place and its width. */
function wordsOf(words: BarWords, color: Color, canvas: Color, byPen: SankeyPage['byPen']): FlatBarWords {
  const { min, max } = words.box
  const lineHeight = SIZE * LINE
  const pen = byPen?.(words)
  return {
    barId: words.id,
    plate: words.plate ? { x: min.x - PAD, y: min.z - PAD, width: max.x - min.x + PAD * 2, height: max.z - min.z + PAD * 2, color: canvas } : null,
    lines: words.lines.map((line, nth): FlatLabel => {
      const text = xmlSafe(pen?.[nth].text ?? line.text)
      return { text, lines: [text], x: line.x, y: line.z, align: 'start', valign: 'middle', maxWidth: Infinity, fontSize: SIZE, lineHeight, bold: line.bold, italic: false, color, ...(pen && { penSeed: pen[nth].penSeed }), width: line.width, height: lineHeight }
    }),
  }
}

/**
 * The bands and the words of every Sankey of a drawing on a page. A band is laid where both its bars are
 * drawn, with the lower of their two layers, so that it lies under both; the words of a bar where the bar is drawn and they have room
 * among the words of their column, with the layer of the bar. A band that lies where no file holds a place is laid
 * nowhere and named in `farOut`.
 */
export function sankeysOnPage(doc: ArchDocument, page: SankeyPage, whileWorking?: () => void): SankeysOnPage {
  const shown = asThePageShows(doc, page)
  const sound = colourOn(page.canvas)
  const on: SankeysOnPage = { bands: [], words: [], farOut: [] }
  const measured = whileWorking ? askingOnceABar(shown, whileWorking) : shown
  for (const laid of laidInTurn(shown, whileWorking)) {
    const { bands, farOut } = bandsOf(shown, laid, page, whileWorking)
    on.bands.push(...bands)
    on.farOut.push(...farOut)
    whileWorking?.()
    for (const words of barWords(measured, laid.sankey.id)) {
      whileWorking?.()
      const bar = page.shapes.get(words.id)
      const places = words.lines.flatMap((line) => [line.x, line.z, line.width])
      if (!bar || !words.fits || !places.every(Number.isFinite)) continue
      const { theme, style } = laid.sankey
      on.words.push({ layerId: bar.layerId, words: wordsOf(words, sound(sankeyColours({ theme, style, fill: barHue(shown, bar), canvas: page.canvas }).words), page.canvas, page.byPen) })
    }
  }
  return on
}

/**
 * The bands of every Sankey of a drawing on a page, as `sankeysOnPage` lays them, for a writer that draws no
 * words beside the bars: nothing of the words is measured.
 */
export function sankeyBandsOnPage(doc: ArchDocument, page: SankeyPage, whileWorking?: () => void): Pick<SankeysOnPage, 'bands' | 'farOut'> {
  const shown = asThePageShows(doc, page)
  const on: Pick<SankeysOnPage, 'bands' | 'farOut'> = { bands: [], farOut: [] }
  for (const laid of laidInTurn(shown, whileWorking)) {
    const { bands, farOut } = bandsOf(shown, laid, page, whileWorking)
    on.bands.push(...bands)
    on.farOut.push(...farOut)
  }
  return on
}

/**
 * A flat drawing for a writer that cannot blend two colours along a shape: each band that the stage blends is
 * in the colour halfway along it, and `tell` hears of it by its id.
 */
export function bandsInOneColour(flat: FlatDiagram, tell: Hears): FlatDiagram {
  const plain = (band: FlatBand): FlatBand => {
    if (!band.blend) return band
    tell('band-one-colour', band.id)
    const { blend, ...rest } = band
    const middle = blend[Math.floor(blend.length / 2)]
    return { ...rest, colour: { from: middle, to: middle } }
  }
  return { ...flat, layers: flat.layers.map((layer) => (layer.bands ? { ...layer, bands: layer.bands.map(plain) } : layer)) }
}

const bandIds = (flat: FlatDiagram): ID[] => flat.layers.flatMap((layer) => (layer.bands ?? []).map((band) => band.id))

/**
 * Tells of the bands of a drawing once the pages of its file are planned. A band that no page draws is left
 * out of the file: the drawing is shown in parts, and nothing of the band lies in the part of the bar it
 * leaves. Of the bands `inOneColour` (those that a writer gave one colour) it tells those that a page draws.
 */
export function tellOfBandsOnPages(whole: FlatDiagram, pages: readonly FlatDiagram[], tell: Hears, inOneColour?: ReadonlySet<ID>): void {
  const drawn = new Set(pages.flatMap(bandIds))
  for (const band of bandIds(whole)) {
    if (!drawn.has(band)) tell('band-on-no-page', band)
    else if (inOneColour?.has(band)) tell('band-one-colour', band)
  }
}
