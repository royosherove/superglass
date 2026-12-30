import type { jsPDF } from 'jspdf'
import { inkFor, mix, parseHex } from '../model/colors'
import { tellLeftOut, tellNobody } from '../art/drawn'
import type { Hears, NotInAPdf } from '../art/drawn'
import { isSvgAddress, readAlike } from '../art/imageText'
import { keptByAddress } from '../art/keptByAddress'
import type { ArchDocument, Color, ID } from '../model/types'
import { NAME } from '../name.mjs'
import { buildFlatDiagram, shapeExtent } from './flat/build'
import type { FlatOptions } from './flat/build'
import { dataUrlType, fitInside, isImageDataUrl, resolvePageBackground, shownDiagramName } from './flat/deck'
import type { HeroImage, PageBackground, Rect } from './flat/deck'
import { isBrandType } from '../look/brandType'
import type { BrandType } from '../look/brandType'
import { fontName } from '../model/deckFont'
import { cutIn, cutsUsed, hasAllOf, inBrand } from './brandInFiles'
import { brandFilesOf } from '../look/brandFiles'
import type { BrandFiles } from '../look/brandFiles'
import { bytesToBase64, cutOf, dataUrlBytes, FONT_CUTS, loadLabelFonts, woffToSfnt } from './flat/fonts'
import type { FontCut } from './flat/fonts'
import { withKeyLabels } from './flat/key'
import { withLayoutStandIns } from './flat/layoutless'
import { penRoom } from './flat/penNames'
import type { PenRoom } from './flat/penNames'
import { collectFadedArtPictures, pdfPictures } from './flat/pictures'
import { loadCanvasFonts, rasteriseLabel } from './flat/raster'
import { backPage, planSection } from './flat/pages'
import type { PagePlan } from './flat/pages'
import { picturesInOneColour } from './flat/runsOff'
import { tellOfBandsOnPages } from './flat/sankey'
import { collectSections, linkTargets, sectionStarts } from './flat/sections'
import type { DiagramSection } from './flat/sections'
import { modelPictures, shownPicture } from './flat/solid'
import type { FlatDiagram, FlatLabel } from './flat/types'
import { xmlSafe } from './flat/xml'
import { handsOnPixels, newPdfDocument, placesStandIns } from './pdfPixels'
import { pdfMeasure } from './pdfWidths'
import { renderFlatSvg } from './svg'
import { labelFontCovers, LINE_HEIGHT, measureText } from './text'
import type { TextMeasurer } from './text'
import { aTurnOfThePage } from './turn'

/**
 * The diagram as a PDF.
 *
 * Landscape pages: the picture of the view when the caller supplies one, the whole diagram as vector artwork
 * (followed by its parts when it is too large to be read on one page: flat/pages.ts), then one vector page
 * per layer (top layer first), in the frame and at the scale of the diagram's page where the diagram is one page and planned by itself where it is
 * shown in parts. The artwork is the SVG from svg.ts converted with
 * svg2pdf.js, so the PDF and the SVG are the same drawing: a band of a Sankey is its outline there, and its blend
 * a shading of the converter. Text stays text, set in the label font, which is
 * embedded in the file. Shapes made of artwork are vector too: the artwork's own outlines. The one exception
 * is artwork that is see-through: a PDF made this way cannot fade a group as a whole, and the artwork's
 * elements faded one by one would show through each other, so such a shape goes in as a picture of itself.
 *
 * The diagram is the one that is open on the stage. Every sub-diagram that can be reached from it follows as a
 * section of its own ("Inside: <name>", then its layers). A shape that has a diagram inside is a link to that
 * diagram's page, and "Back to <parent>" at the foot of a section's pages returns to where it was reached from.
 *
 * Needs a DOM for the conversion (DOMParser): any browser, or jsdom in tests.
 */

export interface PdfOptions {
  /** A rendered picture of the view on the stage for the first page. */
  heroImage?: HeroImage | null
  /** One page per layer after the diagram page, when there is more than one layer. Default true. */
  perLayerPages?: boolean
  /** Same as `perLayerPages` (the name the export dialog uses). */
  perLayer?: boolean
  /**
   * Pages for every sub-diagram reachable from the diagram through shapes that have a diagram inside, with links
   * from those shapes to them and back. Default true.
   */
  includeSubDiagrams?: boolean
  /** `'slide'` (16:9, default), `'a4'` or `'letter'`; always landscape. */
  pageSize?: 'slide' | 'a4' | 'letter'
  /** Page colour. Default `'document'`. `'transparent'` leaves the paper white. */
  background?: PageBackground
  /**
   * Title on the pages and in the file's properties. Default: the name of the diagram that is open (the
   * document's, or the open sub-diagram's).
   */
  title?: string
  /** Layers of the open diagram to include. Default: the visible layers. Sub-diagrams show their visible layers. */
  layerIds?: readonly ID[]
  /**
   * Show only: the shapes of the open diagram to draw (`useUI`'s `shownNodeIds`). Null or absent: every shape.
   * Sub-diagrams show everything; a shape that is not drawn leads to no section.
   */
  shownNodeIds?: readonly ID[] | null
  /** Let go by whoever asked for the PDF: its pictures are then asked of no further room. */
  signal?: AbortSignal
  /** Who hears of a picture that the PDF leaves out: the hearer of the export that makes it. Where none is named, whoever makes an export now. */
  tell?: Hears
}

export const PDF_MIME = 'application/pdf'

/** Landscape page sizes in points. */
const PAGE_SIZES: Record<NonNullable<PdfOptions['pageSize']>, [number, number]> = {
  slide: [960, 540],
  a4: [841.89, 595.28],
  letter: [792, 612],
}
const MARGIN = 30
/** The title of a page, in the bold cut: the file has that cut for its titles, whatever cuts the names of the drawing are in. */
const TITLE = { fontSize: 15, baseline: MARGIN + 13, band: 34, bold: true }
/** "Back to <parent>", in the margin below the diagram: text size, baseline above the page's foot, arrow size. */
const BACK = { fontSize: 9.5, rise: 11, arrow: 3 }

/** jsPDF's names for the four styles of a built-in font. */
const BUILT_IN_STYLE: Record<FontCut, string> = { regular: 'normal', bold: 'bold', italic: 'italic', boldItalic: 'bolditalic' }

/**
 * The label font's cuts in the PDF. Each is registered as a family of its own: jsPDF names an embedded font
 * after its family, and four different fonts that share one name confuse tools that merge fonts by name.
 */
const EMBEDDED_FAMILY: Record<FontCut, string> = {
  regular: 'BarlowSemiCondensed-Medium',
  bold: 'BarlowSemiCondensed-Bold',
  italic: 'BarlowSemiCondensed-MediumItalic',
  boldItalic: 'BarlowSemiCondensed-BoldItalic',
}

/** jsPDF's built-in Helvetica draws the Windows Latin-1 repertoire; of that, this much is safe to rely on. */
function builtInFontCovers(text: string): boolean {
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number
    if (cp === 0x0a || cp === 0x0d || cp === 0x09) continue
    if (!((cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff))) return false
  }
  return true
}

/* -------------------------------------------------------------------- fonts */

const sfntCache = new Map<FontCut, Promise<string>>()

/** A cut of the label font as base64 TrueType, converted once per session. */
function labelFontFile(cut: FontCut): Promise<string> {
  let file = sfntCache.get(cut)
  if (!file) {
    file = loadLabelFonts()
      .then((fonts) => woffToSfnt(dataUrlBytes(fonts[cut])))
      .then(bytesToBase64)
    // A failed conversion must not be remembered: the next export tries again.
    file.catch(() => sfntCache.delete(cut))
    sfntCache.set(cut, file)
  }
  return file
}

export interface PdfFont {
  /** jsPDF family and style that select a cut. */
  family: (bold: boolean, italic: boolean) => string
  style: (bold: boolean, italic: boolean) => string
  /** True when every cut is a family of its own (the embedded label font). */
  familyPerCut: boolean
  covers: (text: string) => boolean
}

const BUILT_IN_FONT: PdfFont = {
  family: () => 'helvetica',
  style: (bold, italic) => BUILT_IN_STYLE[cutOf(bold, italic)],
  familyPerCut: false,
  covers: builtInFontCovers,
}

const EMBEDDED_FONT: PdfFont = {
  family: (bold, italic) => EMBEDDED_FAMILY[cutOf(bold, italic)],
  style: () => 'normal',
  familyPerCut: true,
  covers: labelFontCovers,
}

/**
 * Puts the label font into the document. When that is not possible (no way to unpack the font files here),
 * the PDF falls back to the built-in Helvetica: wider, but every label is still measured and placed for it.
 * A story's pages (story/slides.ts) set their words in the same font, by the same way in.
 */
export async function registerFont(pdf: jsPDF): Promise<PdfFont> {
  try {
    const files = await Promise.all(FONT_CUTS.map(labelFontFile))
    FONT_CUTS.forEach((cut, i) => {
      const file = `${EMBEDDED_FAMILY[cut]}.ttf`
      pdf.addFileToVFS(file, files[i])
      pdf.addFont(file, EMBEDDED_FAMILY[cut], 'normal')
    })
    const known = pdf.getFontList()
    if (FONT_CUTS.every((cut) => known[EMBEDDED_FAMILY[cut]]?.includes('normal'))) return EMBEDDED_FONT
  } catch {
    // fall through to the built-in font
  }
  return BUILT_IN_FONT
}

/** The font of the drawing's brand as this document carries it: the family of each cut that its labels stand in. */
interface PdfBrand {
  type: BrandType
  family: (bold: boolean) => string
}

/** Puts the letters of the brand's font that the pages use into the document; null where nothing stands in it, or where the font does not go in: its words are then set in the label font, their lines as they are. */
function registerBrand(pdf: jsPDF, files: BrandFiles | null, flats: readonly FlatDiagram[]): PdfBrand | null {
  const labels = files ? flats.flatMap(inBrand) : []
  if (!files || labels.length === 0) return null
  const { type } = files
  // A family that no other font of the document bears, by the name that a reader of the file is shown.
  const familyOf = (bold: boolean): string => `${(fontName(type.name) ?? 'Brand').replace(/[^A-Za-z0-9]/g, '') || 'Brand'}-${cutIn(type, bold) === 'bold' ? 'Bold' : 'Regular'}-OfBrand`
  const cuts = cutsUsed(files, labels)
  try {
    for (const bold of [false, true]) {
      const bytes = cuts[cutIn(type, bold)]
      const family = familyOf(bold)
      if (!bytes || pdf.getFontList()[family]) continue
      pdf.addFileToVFS(`${family}.ttf`, bytesToBase64(bytes))
      pdf.addFont(`${family}.ttf`, family, 'normal')
    }
    const known = pdf.getFontList()
    if (labels.every(({ bold }) => known[familyOf(bold)]?.includes('normal'))) return { type, family: familyOf }
  } catch {
    // fall through to the label font
  }
  return null
}

/* --------------------------------------------------------------------- text */

/** A label as the PDF can draw it: as it is where the font covers its text, else as a picture, or with a question mark for each character that the font has not. */
function fitLabel<L extends FlatLabel | null>(label: L, font: PdfFont, brand: PdfBrand | null): L {
  const legible = (text: string) =>
    Array.from(text)
      .map((ch) => (font.covers(ch) ? ch : '?'))
      .join('')
  const own = label && isBrandType(label.font) ? label.font : null
  // Words that the font of the brand has whole are set in it; with a letter of another font among them they go in as the page draws them.
  if (own && brand && hasAllOf(own, label!.text)) return label
  // Words in the monospace font always go in as a picture: the PDF carries the label font alone.
  if (!label || (label.font !== 'mono' && !(own && brand) && font.covers(label.text))) return label
  const raster = rasteriseLabel(label)
  if (raster) return { ...label, raster }
  return { ...label, ...(own && { font: undefined }), text: legible(label.text), lines: label.lines.map(legible) }
}

/** Replaces the characters the PDF's font cannot draw with labels as pictures, or failing that with "?". */
function fitLabelsToFont(flat: FlatDiagram, font: PdfFont, brand: PdfBrand | null): FlatDiagram {
  const fit = (label: FlatLabel | null): FlatLabel | null => fitLabel(label, font, brand)
  return {
    ...flat,
    layers: flat.layers.map((layer) => ({
      ...layer,
      shapes: layer.shapes.map((shape) => (shape.label ? { ...shape, label: fit(shape.label) } : shape)),
      connectors: layer.connectors.map((connector) => (connector.label ? { ...connector, label: fit(connector.label) } : connector)),
      homeLoops: layer.homeLoops.map((loop) => (loop.labels ? { ...loop, labels: loop.labels.flatMap((label) => fit(label) ?? []) } : loop)),
      ...(layer.barWords && { barWords: layer.barWords.map((words) => ({ ...words, lines: words.lines.map((line) => fitLabel(line, font, brand)) })) }),
      ...(layer.rowName && { rowName: fitLabel(layer.rowName, font, brand) }),
    })),
  }
}

/** What a line of text needs to know of the page it is drawn on. */
export interface TextPage {
  pdf: jsPDF
  /** The page's width in points: the most a line drawn as a picture may take. */
  width: number
  font: PdfFont
}

interface Page extends TextPage {
  height: number
  background: Color | null
  ink: Color
  /** A quieter ink, for the "Back" links. */
  muted: Color
  measure: TextMeasurer
  brand: PdfBrand | null
  /** Pictures of the see-through artwork shapes (see `collectFadedArtPictures`). */
  artPictures: ReadonlyMap<string, string | null>
  /** The addresses from which this making's converter loads an image (`loadedBeside`). */
  loaded: RegExp
  /** The room that the names by the pen have left in this file: one for all its pages, so a page that finds it spent prints its names. */
  penRoom: PenRoom
  /** False until the file's first page, which is there from the start, has been taken. */
  begun: boolean
}

function rgb(color: Color): [number, number, number] {
  const { r, g, b } = parseHex(color)
  return [r, g, b]
}

function paintPage(page: Page): void {
  if (!page.background) return
  page.pdf.setFillColor(...rgb(page.background))
  page.pdf.rect(0, 0, page.width, page.height, 'F')
}

/** Moves on to a fresh page in the page colour: the file's first page, then a new one each time. */
function nextPage(page: Page): void {
  if (page.begun) page.pdf.addPage([page.width, page.height], 'landscape')
  page.begun = true
  paintPage(page)
}

/** A stretch of a line: words the page's font can draw, or words it cannot, with the spaces inside it. */
interface Stretch {
  text: string
  /** True when the font has every character of it. */
  set: boolean
}

/**
 * A line as the stretches it is drawn in. A space goes with the words the font can draw; between two words it
 * cannot draw it stays with them, so that words in another script go to the browser together and are put in
 * that script's order.
 */
function stretchesOf(text: string, covers: (text: string) => boolean): Stretch[] {
  const stretches: Stretch[] = []
  const tokens = text.split(/( +)/).filter((token) => token !== '')
  tokens.forEach((token, i) => {
    const space = token.trim() === ''
    const set = space ? i === 0 || i === tokens.length - 1 || covers(tokens[i - 1]) || covers(tokens[i + 1]) : covers(token)
    const last = stretches[stretches.length - 1]
    if (last && last.set === set) last.text += token
    else stretches.push({ text: token, set })
  })
  return stretches
}

/**
 * One line of text in the page's font, starting at `x` on `baseline`. Where the font lacks a character, the
 * words that have it go in as pictures drawn by the browser and the rest of the line stays text, which can be
 * selected and searched; where nothing can draw a picture, "?" stands in the character's place. Returns the
 * line's width.
 */
export function drawLine(page: TextPage, text: string, x: number, baseline: number, fontSize: number, bold: boolean, color: Color): number {
  const { pdf } = page
  const setText = (words: string, at: number): number => {
    pdf.setFont(page.font.family(bold, false), page.font.style(bold, false))
    pdf.setFontSize(fontSize)
    pdf.setTextColor(...rgb(color))
    pdf.text(words, at, baseline)
    return pdf.getTextWidth(words)
  }
  if (page.font.covers(text)) return setText(text, x)

  const lineHeight = fontSize * LINE_HEIGHT
  const stretches = stretchesOf(text, page.font.covers)
  const pictures = stretches.map((stretch) =>
    stretch.set
      ? null
      : rasteriseLabel({
          text: stretch.text,
          lines: [stretch.text],
          x: 0,
          y: baseline - fontSize * 0.95,
          align: 'start',
          valign: 'top',
          maxWidth: page.width,
          fontSize,
          lineHeight,
          bold,
          italic: false,
          color,
          width: page.width,
          height: lineHeight,
        }),
  )
  if (stretches.every((stretch, i) => stretch.set || pictures[i])) {
    let at = x
    stretches.forEach((stretch, i) => {
      const picture = pictures[i]
      if (!picture) {
        at += setText(stretch.text, at)
        return
      }
      pdf.addImage(picture.href, 'PNG', at + picture.x, picture.y, picture.width, picture.height)
      at += measureText(stretch.text, fontSize, bold, false)
    })
    return at - x
  }
  const legible = Array.from(text)
    .map((ch) => (page.font.covers(ch) ? ch : '?'))
    .join('')
  return setText(legible, x)
}

/** The page's title, top left, with an optional colour chip in front of it (the layer's colour). */
function drawTitle(page: Page, text: string, chip?: Color): void {
  const { pdf } = page
  let x = MARGIN
  if (chip) {
    const size = 9
    pdf.setFillColor(...rgb(chip))
    pdf.roundedRect(x, TITLE.baseline - size + 0.5, size, size, 2, 2, 'F')
    x += size + 7
  }
  const title = xmlSafe(text).replace(/\s+/g, ' ').trim()
  if (title) drawLine(page, title, x, TITLE.baseline, TITLE.fontSize, TITLE.bold, page.ink)
}

/** Makes an area of the current page a link to another page of the file, shown whole. */
function linkArea(page: Page, area: Rect, pageNumber: number): void {
  page.pdf.link(area.x, area.y, area.width, area.height, { pageNumber, magFactor: 'Fit' })
}

/** "Back to <parent>" at the foot of the page: a small arrow and the words, linked to the parent diagram's page. */
function drawBackLink(page: Page, parentName: string, pageNumber: number): void {
  const { pdf } = page
  const baseline = page.height - BACK.rise
  const middle = baseline - BACK.fontSize * 0.32
  pdf.setDrawColor(...rgb(page.muted))
  pdf.setLineWidth(0.9)
  pdf.lines(
    [
      [-BACK.arrow, BACK.arrow],
      [BACK.arrow, BACK.arrow],
    ],
    MARGIN + BACK.arrow,
    middle - BACK.arrow,
    [1, 1],
    'S',
    false,
  )
  const x = MARGIN + BACK.arrow + 5
  const text = `Back to ${xmlSafe(parentName).replace(/\s+/g, ' ').trim()}`
  const width = drawLine(page, text, x, baseline, BACK.fontSize, false, page.muted)
  linkArea(page, { x: MARGIN - 3, y: baseline - BACK.fontSize - 1, width: x + width + 6 - MARGIN, height: BACK.fontSize * 1.5 }, pageNumber)
}

function contentArea(page: Page): Rect {
  const top = MARGIN + TITLE.band
  return { x: MARGIN, y: top, width: page.width - 2 * MARGIN, height: page.height - top - MARGIN }
}

/** The converter, with what it is told: where the drawing lies on the page, and `loadImages`, the addresses from which it loads an image that the text names. */
type Svg2Pdf = (element: Element, pdf: jsPDF, options?: { x?: number; y?: number; width?: number; height?: number; loadImages?: RegExp }) => Promise<jsPDF>

/** The converter's own pattern of a data address, to the letter (svg2pdf.js, `dataUriRegex`): it reads each address that it loads by it. */
export const CONVERTERS_PATTERN = /^\s*data:(([^/,;]+\/[^/,;]+)(?:;([^,;=]+=[^,;=]+))?)?(?:;(base64))?,((?:.|\s)*)$/i

/** True where the engine gives the converter's pattern up on this address. */
function givenUp(address: string): boolean {
  try {
    address.match(CONVERTERS_PATTERN)
    return false
  } catch {
    return true
  }
}

/**
 * True for an address on which the engine gives the converter's pattern up: the pattern reads a body a letter at a
 * time, and the engine runs out of room for it on a long one (V8 past some eight million letters of body); the
 * converter then fails the whole PDF. The bound is the engine's, so the pattern itself is asked, as the converter
 * asks it, and no count of letters. It reads megabytes, and the converter asks for every image of every page: the
 * answer is kept by the address.
 */
export const pastTheConverter = keptByAddress(givenUp)

/**
 * True for an address that is too long for the converter whatever it holds: the engine gives the pattern up on
 * the plainest address with a body of that length. Asked of an address that the flat drawing does not write: the
 * pattern ends at a head that is not its own and reads no body behind it, so it says nothing of such an address
 * as it came. Not kept: the made address is no picture's, and would take the room of one that is.
 */
const tooLongForTheConverter = (address: string): boolean => givenUp(`data:,${'A'.repeat(address.length)}`)

/**
 * How a photo begins that the PDF's library holds: the library's own table of first bytes, to the letter (jspdf,
 * `imageFileTypeHeaders`), for each kind that it has a way with (`processPNG`, `processJPEG` and so on). It tells
 * a photo's kind by these bytes, whatever type the address names, and refuses any other kind; the converter then
 * goes on without the picture. Undefined: any byte.
 */
export const HELD_BY_THE_LIBRARY: Readonly<Record<string, ReadonlyArray<ReadonlyArray<number | undefined>>>> = {
  PNG: [[0x89, 0x50, 0x4e, 0x47]],
  JPEG: [
    [0xff, 0xd8, 0xff, 0xe0, undefined, undefined, 0x4a, 0x46, 0x49, 0x46, 0x00],
    [0xff, 0xd8, 0xff, 0xe1, undefined, undefined, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00],
    [0xff, 0xd8, 0xff, 0xdb],
    [0xff, 0xd8, 0xff, 0xee],
  ],
  GIF87a: [[0x47, 0x49, 0x46, 0x38, 0x37, 0x61]],
  GIF89a: [[0x47, 0x49, 0x46, 0x38, 0x39, 0x61]],
  WEBP: [[0x52, 0x49, 0x46, 0x46, undefined, undefined, undefined, undefined, 0x57, 0x45, 0x42, 0x50]],
  BMP: [
    [0x42, 0x4d],
    [0x42, 0x41],
    [0x43, 0x49],
    [0x43, 0x50],
    [0x49, 0x43],
    [0x50, 0x54],
  ],
}

/** The letters of base64 that say a photo's first twelve bytes: the longest beginning of `HELD_BY_THE_LIBRARY`. */
const FIRST_LETTERS = 16

/** What every reader of base64 passes among its letters, as `readAlike` does: a blank, a tab, a line break. */
const PASSED_AMONG_LETTERS = /[ \t\n\r]/

/**
 * The first bytes that a written address says in base64 behind its head: those of its first sixteen letters, past
 * what a reader of base64 passes among them, and no letter more is read. No bytes where those letters do not
 * decode: whatever the address holds, this answers.
 */
function firstBytesOf(written: string): string {
  let letters = ''
  for (let at = written.indexOf(',') + 1; at < written.length && letters.length < FIRST_LETTERS; at += 1) {
    if (!PASSED_AMONG_LETTERS.test(written[at])) letters += written[at]
  }
  try {
    return atob(letters)
  } catch {
    return ''
  }
}

/**
 * True where the PDF's library holds the picture of a written address that both patterns read: an SVG picture,
 * whose text the converter reads itself, or a photo that begins as a kind of `HELD_BY_THE_LIBRARY`: no kind
 * begins as no bytes. A photo's body is base64 there (`readAlike`).
 */
function heldByTheLibrary(written: string): boolean {
  if (written.trimStart().startsWith('data:image/svg+xml')) return true
  const first = firstBytesOf(written)
  return Object.values(HELD_BY_THE_LIBRARY).some((beginnings) => beginnings.some((bytes) => bytes.every((byte, at) => byte === undefined || byte === first.charCodeAt(at))))
}

/**
 * Why the converter loads no picture from what a flat drawing writes for an address (`written`; null where it
 * writes no image); null where it loads one. Too large: what is written is past the converter's pattern, or
 * nothing is written and the address is too long for the converter whatever it holds: a photo of more bytes than
 * the count reads, in a form that the writer would change. Else not taken, where nothing is written, where
 * `loaded` does not read what is (its head, and the scan of its body), or where the library holds no picture of
 * that kind.
 */
function whyNotLoaded(address: string, written: string | null, loaded: RegExp): NotInAPdf | null {
  if (written === null) return tooLongForTheConverter(address) ? 'too-large' : 'not-taken'
  if (pastTheConverter(written)) return 'too-large'
  return readAlike(written, loaded) && heldByTheLibrary(written) ? null : 'not-taken'
}

/** The addresses that the image shapes of these drawings hold as their own pictures. Any other picture of a shape is a body's: the app's own making. */
function picturesOfImageShapes(flats: readonly FlatDiagram[]): Set<string> {
  return new Set(flats.flatMap((flat) => flat.layers.flatMap((layer) => layer.shapes.flatMap(({ kind, image }) => (image && kind === 'image' ? [image.href] : [])))))
}

/**
 * The pictures of the shapes of these drawings that this making leaves out though no table told of them, by
 * their addresses, each with why (`whyNotLoaded`, of what the flat drawing writes with `pictures`, the PDF's own
 * table of what stands for a picture, and of `loaded`, this making's own pattern). Not taken is told of the
 * picture of an image shape alone: a body's picture is the app's own making, and its key is no address: where
 * none was made the shape stands as its base, and nothing is told. The patterns read an address whole, and a
 * photo is megabytes long: each address has a turn of the page before it, so that the page stands still for one
 * at the most, and a look at the export's `signal` behind that turn: a Cancel is heard between two addresses
 * (`heardBetweenPages`). `read` takes each written address that both patterns read: this making's converter is
 * answered of it at once.
 */
async function leftOutIn(
  flats: readonly FlatDiagram[],
  pictures: ReadonlyMap<string, string | null>,
  loaded: RegExp,
  read: Set<string>,
  signal: AbortSignal | undefined,
): Promise<Map<string, NotInAPdf>> {
  const ofImageShapes = picturesOfImageShapes(flats)
  const leftOut = new Map<string, NotInAPdf>()
  for (const address of new Set(flats.flatMap((flat) => flat.layers.flatMap((layer) => layer.shapes.flatMap(({ image }) => (image ? [image.href] : [])))))) {
    await heardBetweenPages(signal)
    const written = shownPicture(address, pictures)
    // The table told of a picture for which it holds nothing.
    if (written === null && pictures.has(address)) continue
    const why = whyNotLoaded(address, written, loaded)
    if (why === 'too-large' || (why === 'not-taken' && ofImageShapes.has(address) && !pictures.has(address))) leftOut.set(address, why)
    else if (why === null && written !== null) read.add(written)
  }
  return leftOut
}

/** The photos that a PDF of a drawing would leave out, each with why, and the shapes that were shown when they were asked. */
interface LeftOutOfAPdf {
  shown: FlatOptions['shownNodeIds']
  photos: ReadonlyArray<readonly [why: NotInAPdf, address: string]>
}

/**
 * What `photosThatAPdfLeavesOut` answered of a drawing the last time, kept by the drawing itself. A drawing is
 * never changed in place: every change lays another document in its store, so the same document with the same
 * shown shapes holds the same photos, and what a PDF leaves out of them is told by their addresses alone. An
 * entry holds a word for each photo that is left out, beside the address that the drawing holds itself, and
 * goes with its drawing.
 */
const lastLeftOut = new WeakMap<ArchDocument, LeftOutOfAPdf>()

/**
 * The photos of the image shapes of the open diagram that a PDF of the drawing would leave out, each with why
 * (`whyNotLoaded`, as a making asks it in `leftOutIn`). An SVG picture is not asked: what a PDF holds of one is
 * the word of the rooms that draw it while the file is made. Each address has a turn of the page before it, and
 * a look at `signal` behind that turn (`heardBetweenPages`). Asked again of the same drawing with the same
 * shown shapes, it answers what it answered before (`lastLeftOut`): no turn, and nothing is read.
 */
async function photosThatAPdfLeavesOut(doc: ArchDocument, shown: Pick<FlatOptions, 'shownNodeIds'>, signal: AbortSignal | undefined): Promise<LeftOutOfAPdf['photos']> {
  const last = lastLeftOut.get(doc)
  if (last && last.shown === shown.shownNodeIds) return last.photos
  const flat = buildFlatDiagram(doc, { ...shown, tell: tellNobody })
  const photos: Array<readonly [NotInAPdf, string]> = []
  for (const address of picturesOfImageShapes([flat])) {
    if (isSvgAddress(address)) continue
    await heardBetweenPages(signal)
    const why = whyNotLoaded(address, shownPicture(address, null), LOADED)
    if (why !== null) photos.push([why, address])
  }
  lastLeftOut.set(doc, { shown: shown.shownNodeIds, photos })
  return photos
}

/**
 * Tells `tell`, before any PDF is made, of each photo of an image shape of the open diagram that a PDF of the
 * drawing would leave out, with why: what a making tells once its file stands (`leftOutIn`). For the export
 * window's preview, which shows the photo and is drawn again for the same drawing whenever a choice changes its
 * picture: it is then told again what it was told before. The converter's pattern's answer is kept by the
 * address: the making that follows does not ask it of a photo again.
 */
export async function tellWhatAPdfLeavesOut(doc: ArchDocument, shown: Pick<FlatOptions, 'shownNodeIds'>, tell: Hears, signal?: AbortSignal): Promise<void> {
  for (const [why, address] of await photosThatAPdfLeavesOut(doc, shown, signal)) tell(why, address)
}

/** True for a picture whose address, as a flat drawing writes it where no table stands for the picture, is past the converter's pattern. */
function writtenPastTheConverter(address: string): boolean {
  const written = shownPicture(address, null)
  return written !== null && pastTheConverter(written)
}

/**
 * The addresses from which the converter loads an image: a data address of a type "image/…", written as the app
 * writes one, so the network is asked for nothing. The converter reads every type that begins "svg" as an SVG picture
 * and converts its text on this thread, where the app tells as an SVG picture, and counts, the type "image/svg+xml"
 * alone: so a type that begins "svg" is loaded only as "svg+xml". And a head that the converter's own pattern does not
 * read (two parameters, a parameter without "=") it asks for again and types by the address's last dot: so a head is
 * taken only as that pattern reads one, to its comma, behind the blanks that a browser takes off an address, and
 * with no "#" in a parameter: an address ends there for a browser, which draws nothing of what is left. And
 * the converter reads a body by its own rule, and fails on one that it cannot decode: so a body is taken only
 * where every reader reads the same bytes out of it (`readAlike`). And it fails on an address that its own
 * pattern cannot read for its length: so an address is taken only where that pattern reads it
 * (`pastTheConverter`). That is more than a pattern says, and the converter is handed a pattern alone: so the
 * pattern reads the head, and its `test` asks the rest too. An image of any other address is left out of the PDF.
 * `read`: the written addresses that passed this whole test where one making gathered its pictures (`leftOutIn`).
 * Nothing of them is read again while that making's pages are converted: the kept answers have a bound, and the
 * addresses of a drawing may pass it together; and a body is megabytes long on every page that shows it.
 */
class HeadAndBody extends RegExp {
  readonly read: ReadonlySet<string>

  constructor(head: RegExp, read: ReadonlySet<string>) {
    super(head)
    this.read = read
  }

  override test(address: string): boolean {
    return this.read.has(address) || (!pastTheConverter(address) && readAlike(address, this))
  }
}
export const LOADED: RegExp = new HeadAndBody(/^[ \t\n\r]*data:image\/(?!svg(?!\+xml[;,]))([a-z0-9.+-]+)(?:;[^,;=#]+=[^,;=#]+)?(;base64)?,/, new Set())

/** `LOADED` for one making, beside the addresses that it read where the making gathered its pictures: the set is the making's own and ends with it. */
const loadedBeside = (read: ReadonlySet<string>): RegExp => new HeadAndBody(LOADED, read)

/** The converter failed on a drawing: said in a sentence, with the converter's own error as the cause. */
class NotConverted extends Error {
  constructor(cause: unknown) {
    super('A picture of the drawing could not be converted for the PDF. Replace it with a PNG of it.', { cause })
  }
}

/**
 * Runs the conversion of one page with the document's list of fonts made once. The converter asks the document for
 * the list at every element that names a font, each line of a name among them, and jsPDF makes the list anew at
 * every asking; no font joins the document while a page is converted.
 */
async function withFontsListedOnce<T>(pdf: jsPDF, run: () => Promise<T>): Promise<T> {
  const listed = pdf.getFontList
  const fonts = pdf.getFontList()
  pdf.getFontList = () => fonts
  try {
    return await run()
  } finally {
    pdf.getFontList = listed
  }
}

/**
 * Draws a flat diagram on the current page as vector artwork, in the middle of the area below the title, at
 * `scale` points per diagram unit (or as large as fits there, when that is less). `links` says which page each sub-diagram starts on: a shape with one of them inside becomes a link to it.
 */
async function drawDiagram(page: Page, flat: FlatDiagram, scale: number, svg2pdf: Svg2Pdf, links: ReadonlyMap<ID, number>): Promise<void> {
  // The page is already painted; the artwork itself is drawn without a background.
  // The key of a page is made for that page (a layer, a part): its texts are fitted here, where the page is drawn.
  const states = flat.states && withKeyLabels(flat.states, (label) => fitLabel(label, page.font, page.brand))
  const { svg } = renderFlatSvg(
    { ...flat, ...(states && { states }), background: null },
    { measuredText: { measure: page.measure, fontFamily: page.font.family, styled: !page.font.familyPerCut, carried: { bold: TITLE.bold, italic: false }, ...(page.brand && { brandFamily: page.brand.family }) }, ungroupedOpacity: true, artPictures: page.artPictures, penRoom: page.penRoom },
  )
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = parsed.documentElement
  if (!root || root.nodeName.toLowerCase() !== 'svg' || parsed.querySelector('parsererror')) {
    throw new Error('The diagram could not be prepared for the PDF.')
  }
  const place = fitInside(flat.bounds.width, flat.bounds.height, contentArea(page), scale)
  // svg2pdf only switches font where an element differs from its parent, so it inherits whatever cut was
  // last used here (the bold title, the last measured label). Start it from the regular cut.
  page.pdf.setFont(page.font.family(false, false), page.font.style(false, false))
  placesStandIns(root, page.pdf)
  // The converter reads the text of an SVG picture and loads each image that the text names, from the addresses of
  // `page.loaded` alone: an image of an outside address is left out, as on the stage, where a browser that draws the
  // picture asks for none. What the converter throws is its own error and no sentence: it is kept as the cause.
  try {
    await withLayoutStandIns(page.pdf, () => withFontsListedOnce(page.pdf, () => svg2pdf(root, page.pdf, { x: place.x, y: place.y, width: place.width, height: place.height, loadImages: page.loaded })))
  } catch (cause) {
    throw new NotConverted(cause)
  }

  for (const layer of flat.layers) {
    for (const shape of layer.shapes) {
      const target = shape.inside ? links.get(shape.inside.diagramId) : undefined
      if (!target) continue
      // Everything the shape draws (its caption and its mark too), as an upright box on the page.
      const box = shapeExtent(shape)
      linkArea(
        page,
        {
          x: place.x + (box.minX - flat.bounds.x) * place.scale,
          y: place.y + (box.minY - flat.bounds.y) * place.scale,
          width: (box.maxX - box.minX) * place.scale,
          height: (box.maxY - box.minY) * place.scale,
        },
        target,
      )
    }
  }
}

function drawHero(page: Page, hero: HeroImage): void {
  const place = fitInside(hero.width, hero.height, contentArea(page))
  const type = dataUrlType(hero.dataUrl)
  const format = type === 'image/jpeg' || type === 'image/jpg' ? 'JPEG' : type === 'image/webp' ? 'WEBP' : 'PNG'
  page.pdf.addImage(hero.dataUrl, format, place.x, place.y, place.width, place.height, undefined, 'FAST')
}

/**
 * One turn of the page, then a look at the export's signal. A person's Cancel comes as a task of the page, and the
 * converter works a page of the PDF without a turn: so the look stands behind a turn, before each address where
 * the pictures that are too large are gathered, before each page and after the last. Nobody waits for the file of
 * an export that was let go: it ends there, as one that was let go.
 */
async function heardBetweenPages(signal: AbortSignal | undefined): Promise<void> {
  await aTurnOfThePage()
  signal?.throwIfAborted()
}

/**
 * The pages of one diagram, as planned (flat/pages.ts): the whole of it, its parts when it cannot be read on
 * one page, then its layers from the top down. `backTo` is the page its "Back" links lead to. `signal`: the
 * export's own: the converter begins no further page for an export that was let go (`heardBetweenPages`).
 */
async function drawSection(
  page: Page,
  section: DiagramSection,
  plans: readonly PagePlan[],
  svg2pdf: Svg2Pdf,
  backTo: number | null,
  links: ReadonlyMap<ID, number>,
  signal: AbortSignal | undefined,
): Promise<void> {
  const { parent } = section
  for (const plan of plans) {
    await heardBetweenPages(signal)
    nextPage(page)
    drawTitle(page, plan.title, plan.chip)
    await drawDiagram(page, plan.flat, plan.scale, svg2pdf, links)
    if (parent && backTo !== null) drawBackLink(page, parent.name, backTo)
  }
}

/* -------------------------------------------------------------------- build */

/**
 * Builds the PDF and returns it as a blob. Where the converter fails on a drawing, the PDF is made once more with
 * every SVG picture as the pixels that a frame drew of it: a picture's own text then reaches no converter. What a
 * making leaves out of the drawing's pictures is told on only once its file stands: the first making's file is
 * thrown away where the PDF is made once more, and what its table told is thrown away with it.
 */
export async function buildPdf(doc: ArchDocument, opts: PdfOptions = {}): Promise<Blob> {
  const made = async (allAsPixels: boolean): Promise<Blob> => {
    const told: Parameters<Hears>[] = []
    const pdf = await pdfOf(doc, opts, allAsPixels, (...leftOut) => {
      told.push(leftOut)
    })
    for (const leftOut of told) (opts.tell ?? tellLeftOut)(...leftOut)
    return pdf
  }
  try {
    return await made(false)
  } catch (failed) {
    if (!(failed instanceof NotConverted)) throw failed
    return made(true)
  }
}

/**
 * The PDF of a drawing; with `allAsPixels`, every SVG picture goes in as pixels where a frame stands apart from the
 * page. `tell` hears of each picture that this making leaves out.
 */
async function pdfOf(doc: ArchDocument, opts: PdfOptions, allAsPixels: boolean, tell: Hears): Promise<Blob> {
  if (typeof DOMParser === 'undefined') {
    throw new Error('PDF export needs a browser (or a DOM such as jsdom) to convert the drawing.')
  }
  const [{ jsPDF: JsPdf }, { svg2pdf }] = await Promise.all([import('jspdf'), import('svg2pdf.js/dist/svg2pdf.es.min.js')])

  const [width, height] = PAGE_SIZES[opts.pageSize && opts.pageSize in PAGE_SIZES ? opts.pageSize : 'slide']
  const background = resolvePageBackground(doc, opts.background)
  const title = (typeof opts.title === 'string' && opts.title.trim()) || shownDiagramName(doc) || 'Diagram'
  const perLayer = opts.perLayerPages ?? opts.perLayer ?? true
  const hero = opts.heroImage && isImageDataUrl(opts.heroImage.dataUrl) && opts.heroImage.width > 0 && opts.heroImage.height > 0 ? opts.heroImage : null

  // The open diagram, then the diagrams inside its shapes. The caller's choice of layers is about the open one.
  const layerIds = Array.isArray(opts.layerIds) ? opts.layerIds : undefined
  const modelsInHand = await modelPictures(doc)
  // The pages draw no fill of a picture that runs from one colour to the next: `tell` hears of each such shape.
  const flatOf = (diagram: ArchDocument, main: boolean) =>
    picturesInOneColour(buildFlatDiagram(diagram, { layerIds: main ? layerIds : undefined, shownNodeIds: main ? opts.shownNodeIds : null, background, states: true, bands: true, modelPictures: modelsInHand }), tell)
  const sections = collectSections(doc, title, flatOf, opts.includeSubDiagrams !== false)
  const pdf = newPdfDocument(JsPdf, width, height)
  pdf.setProperties({ title: xmlSafe(title), subject: 'Architecture diagram', creator: NAME.display })
  const font = await registerFont(pdf)
  const measure = pdfMeasure(pdf, font)
  const ink = inkFor(background ?? '#ffffff')
  const flats = sections.map((section) => section.flat)
  const brand = registerBrand(pdf, await brandFilesOf(doc), flats)
  const artPictures = new Map(await collectFadedArtPictures(flats))
  const read = new Set<string>()
  const page: Page = { pdf, width, height, background, ink, muted: mix(ink, background ?? '#ffffff', 0.38), font, measure, brand, artPictures, loaded: loadedBeside(read), penRoom: penRoom(), begun: false }

  // Text the PDF's font cannot draw, and words in the monospace font, go in as pictures drawn by the browser:
  // give it their fonts first.
  const texts = sections.flatMap((section) => [
    section.title,
    section.name,
    ...section.flat.layers.flatMap((l) => [l.name, l.rowName?.text ?? '', ...l.shapes.flatMap((s) => [s.label?.text ?? '', ...(s.marks ?? []).map((mark) => mark.word)]), ...l.connectors.map((c) => c.label?.text ?? ''), ...l.homeLoops.flatMap((h) => (h.labels ?? []).map((label) => label.text)), ...(l.barWords ?? []).flatMap((words) => words.lines.map((line) => line.text))]),
  ])
  const mono = sections.some((section) => section.flat.layers.some((layer) => [...layer.shapes, ...layer.connectors].some(({ label }) => label?.font === 'mono')))
  if (mono || texts.some((text) => !font.covers(text) || (brand && !hasAllOf(brand.type, text)))) await loadCanvasFonts(mono)

  // The pages of every diagram, planned before any is drawn: links are made before the pages they lead to.
  // The picture of the view, when there is one, is page 1.
  const plans = new Map(sections.map((section) => [section, planSection(section, perLayer, contentArea(page), 1, fitLabelsToFont(section.flat, font, brand))]))
  for (const [section, pages] of plans) tellOfBandsOnPages(section.flat, pages.map((planned) => planned.flat), tell)
  const starts = sectionStarts(sections, (section) => (plans.get(section) as PagePlan[]).length, hero ? 1 : 0)
  // The converter reads a plain SVG picture's own text on this thread and writes its outlines; any other goes in as
  // the pixels that a frame drew and packed, which the document hands on, and so does a plain one whose address
  // is past the converter's pattern. Each is asked of the room first: one that a room gave up is left out of the
  // PDF, as the stage shows none.
  const pictures = await pdfPictures(flats, tell, opts.signal, allAsPixels ? () => true : writtenPastTheConverter)
  for (const [address, shown] of pictures.shown) artPictures.set(address, shown)
  handsOnPixels(pdf, pictures.pixels)
  const links = linkTargets(starts)

  if (hero) {
    nextPage(page)
    drawTitle(page, title)
    drawHero(page, hero)
  }
  // A picture that the converter would not load stands on no page: each address is asked once here, before any
  // page, and this making's hearer is told of it with why, as of every picture that a PDF leaves out.
  for (const [address, why] of await leftOutIn(flats, artPictures, page.loaded, read, opts.signal)) {
    artPictures.set(address, null)
    tell(why, address)
  }
  for (const section of sections) await drawSection(page, section, plans.get(section) as PagePlan[], svg2pdf, backPage(section, plans, starts), links, opts.signal)
  // A Cancel that came while the last page was converted: no file is made of its pages.
  await heardBetweenPages(opts.signal)

  return new Blob([pdf.output('arraybuffer')], { type: PDF_MIME })
}
