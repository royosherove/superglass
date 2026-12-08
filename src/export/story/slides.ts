import type { jsPDF } from 'jspdf'
import type { Storyboard, StoryFrame } from '../../factory/story'
import type { StoryPicture } from '../../factory/story/storyboard'
import { ONE_PIECE } from '../../factory/words/shellNames'
import { inkFor, isHexColor, mix, parseHex, toHex } from '../../model/colors'
import { TONE_COLORS } from '../../model/factory'
import type { Color } from '../../model/types'
import { NAME as PRODUCT_NAME } from '../../name.mjs'
import { dataUrlType, fitInside, isImageDataUrl } from '../flat/deck'
import type { Rect } from '../flat/deck'
import { addText, hex, singleLine } from '../flat/pptxSlide'
import type { Slide, TextOptions } from '../flat/pptxSlide'
import { loadCanvasFonts } from '../flat/raster'
import { xmlSafe } from '../flat/xml'
import { drawLine, PDF_MIME, registerFont } from '../pdf'
import type { PdfFont } from '../pdf'
import { newPdfDocument } from '../pdfPixels'
import { loadPptxGen, PPTX_MIME } from '../pptx'
import { baselineOf, fitText, labelFontCovers, LINE_HEIGHT, measureText, measureTextFromTable, tidyLabel, wrapText } from '../text'
import type { FittedText, TextMeasurer } from '../text'

/**
 * A story as slides (docs/design/ai-factory-spec.md, 9.9 and 13): a deck for PowerPoint and the same slides as
 * the pages of a PDF.
 *
 * One slide for each frame of the board, in the board's order. The picture of the stage at that frame fills
 * the slide; the words lie over it: on the title slide and on the last one a heading, what is said and a line
 * of facts on a band along the bottom; on the slide of a stop its number and title at the top left, and its
 * caption and facts on the band. Nothing of the stage is drawn a second time: the scene is the picture, and
 * the exporter adds words only. In the deck every word is a text box that can be edited ("Title", "Caption",
 * "Facts") and a stop's notes and its hop in words are the slide's notes; in the PDF the words are text in the
 * label font, so they can be selected and searched.
 *
 * Both files are laid out by one function, in points on a page of 960 by 540, so a word is in the same place
 * in the one as in the other. They are made in the browser and in Node alike.
 */

export interface StorySlidesOptions {
  /** The diagram's background colour: the band behind the words and their ink come from it. Default `'#0f172a'`. */
  background?: Color
  /** The deck's font (see `PptxOptions.fontFace`). The PDF sets its words in the label font. */
  fontFace?: string
}

/* ------------------------------------------------------------------ layout */

/** A slide of 16:9 in points: the page of the PDF. The deck's inches are a seventy-second of these. */
const PAGE = { width: 960, height: 540 } as const
const POINTS_PER_INCH = 72
/** The words' margin from the left and the right edge. */
const SIDE = 36
const COLUMN = PAGE.width - 2 * SIDE
/**
 * Lines are broken as if their box were this much narrower. A deck cannot carry its font, and the one
 * PowerPoint sets the words in has nearly, not exactly, the label font's widths: with this to spare a
 * caption takes the lines it was given room for there too.
 */
const ROOM = 0.94
/**
 * Words in bold have more to spare: they are names and titles, often a word or two of capitals ("CI", "MERGED
 * TO MAIN"), which the deck's font sets up to a tenth wider than the label font does. With this much such a
 * title stays on the lines, and so on the plate, that it was measured for.
 */
const ROOM_BOLD = 0.88
/** The band along the bottom: its insets above and below the words, the space between two blocks of them. */
const BAND = { top: 14, bottom: 16, gap: 6, opacity: 0.85, stripe: 6 } as const
/**
 * A stop's number and title at the top left ("9  In the inbox"), on a plate of the band's colour so that they
 * read on any picture. The plate ends at `right` however long the title is: the corner beyond it is the
 * legend's while a story's pictures are taken (the plate of the stage's key stands at the top right then, 240
 * pixels of the stage wide at the most and 16 inside its frame: three tenths of the slide's width hold it
 * whenever the stage is 854 pixels wide or 480 high, or larger).
 */
const PLATE = { x: 24, y: 20, padX: 12, padY: 5, gap: '  ', right: PAGE.width * 0.7 } as const
/** Font sizes in points, and the lines each block may take before it is set smaller. */
const NAME = { size: 34, lines: 2 } as const
const HEADING = { size: 24, lines: 1 } as const
const STEP_TITLE = { size: 20, lines: 2 } as const
const CAPTION = { size: 20, lines: 3 } as const
const FACTS = { size: 13, lines: 1 } as const
/** However much is written, no word is set smaller than this. */
const SMALLEST = 5
const DEFAULT_BACKGROUND: Color = '#0f172a'
const DEFAULT_FONT = 'Arial Narrow'
const HOW_IT_WENT = 'How it went'

type Part = 'Title' | 'Caption' | 'Facts'

/** One block of words: a text box of the deck, lines of text on a page of the PDF. */
interface Words {
  part: Part
  /** The words as the deck's text box holds them: one run, its paragraphs kept. */
  text: string
  /** The same words broken into lines, as the PDF sets them. */
  lines: string[]
  fontSize: number
  bold: boolean
  color: Color
  box: Rect
  /**
   * The first block on the band: it has only the picture above it, so in the deck it hangs from the bottom of
   * its box (see `addPage`).
   */
  hangs?: boolean
}

interface Page {
  picture: { dataUrl: string; place: Rect; alt: string } | null
  /** Behind the words along the bottom; null on a slide with nothing to say there. */
  band: Rect | null
  /** The tone of the frame, down the band's left edge; null for a plain one. */
  stripe: Color | null
  /** Behind a stop's number and title; null where the title is on the band, or there is none. */
  plate: Rect | null
  words: Words[]
  /** The slide's notes: the presenter's notes, a blank line, the hop in words. */
  notes: string
}

interface Inks {
  background: Color
  ink: Color
  muted: Color
}

function inksOf(opts: StorySlidesOptions): Inks {
  const given: unknown = opts.background
  const background = typeof given === 'string' && isHexColor(given) ? toHex(parseHex(given)) : DEFAULT_BACKGROUND
  const ink = inkFor(background)
  return { background, ink, muted: mix(ink, background, 0.38) }
}

/** Text as a slide can carry it: no character XML cannot hold, line breaks as `\n`, no blank lines round it. */
function paragraphs(text: unknown): string {
  return typeof text === 'string' ? tidyLabel(xmlSafe(text)).trim() : ''
}

const oneLine = (text: unknown): string => (typeof text === 'string' ? singleLine(text) : '')

/**
 * Sets `text` in a box `width` wide: at `fontSize` when it then takes no more than `lines` lines, else smaller
 * until it has that much room, and where even that is not enough smaller still, until it takes no more than
 * `most` points of the page's height. It is never cut.
 */
function fit(text: string, fontSize: number, width: number, lines: number, bold: boolean, measure: TextMeasurer, most: number): FittedText {
  const within = width * (bold ? ROOM_BOLD : ROOM)
  let fitted = fitText(text, fontSize, within, lines * fontSize * LINE_HEIGHT, bold, { measure })
  while (fitted.lines.length * fitted.fontSize * LINE_HEIGHT > most && fitted.fontSize > SMALLEST) {
    const size = Math.max(SMALLEST, fitted.fontSize * 0.92)
    fitted = { fontSize: size, lines: wrapText(text, within, size, bold, { measure }) }
  }
  // A size PowerPoint can hold (hundredths of a point are its limit), never larger than the one that fits.
  return { fontSize: Math.floor(fitted.fontSize * 10) / 10, lines: fitted.lines }
}

const heightOf = (fitted: FittedText): number => fitted.lines.length * fitted.fontSize * LINE_HEIGHT

/** "One piece of work: Acme, March close. Starts Monday 09:00 at Month-end.": each sentence left out when it is empty. */
function leadLine(lead: string, facts: string): string {
  const said = lead ? `${ONE_PIECE}: ${lead}${/[.!?]$/.test(lead) ? '' : '.'}` : ''
  return [said, facts].filter(Boolean).join(' ')
}

/** The frame a board with no frames is shown by: its name and what it shows. */
function titleFrame(board: Storyboard): StoryFrame {
  return { kind: 'title', beat: -1, number: null, title: board.name, say: board.about, notes: '', moves: '', tone: 'plain', facts: '' }
}

/** Where everything of one frame goes on its slide. `measure` is the width of a line in the font of the file. */
function layoutOf(board: Storyboard, frame: StoryFrame, picture: StoryPicture | undefined, inks: Inks, measure: TextMeasurer): Page {
  const step = frame.kind === 'step'
  const title = oneLine(frame.title) || (frame.kind === 'title' ? oneLine(board.name) : frame.kind === 'end' ? HOW_IT_WENT : '')
  const say = paragraphs(frame.say) || (frame.kind === 'title' ? paragraphs(board.about) : '')
  const facts = frame.kind === 'title' ? leadLine(oneLine(board.lead), oneLine(frame.facts)) : oneLine(frame.facts)
  const number = step && typeof frame.number === 'number' && Number.isFinite(frame.number) ? String(frame.number) : ''

  const page: Page = { picture: null, band: null, stripe: null, plate: null, words: [], notes: '' }

  if (picture && isImageDataUrl(picture.dataUrl) && picture.width > 0 && picture.height > 0) {
    // Edge to edge when it has the slide's proportions (a capture has); whole and in the middle when it has not.
    const place = fitInside(picture.width, picture.height, { x: 0, y: 0, width: PAGE.width, height: PAGE.height })
    page.picture = { dataUrl: picture.dataUrl.trim(), place, alt: title || (number ? `Step ${number}` : oneLine(board.name)) }
  }

  // A stop's number and title, at the top left: one line of text, so that it is one thing to edit and to move.
  let top = 0
  if (step && (number || title)) {
    const text = number && title ? number + PLATE.gap + title : number || title
    const room = PLATE.right - PLATE.x
    const fitted = fit(text, STEP_TITLE.size, room - 2 * PLATE.padX, STEP_TITLE.lines, true, measure, PAGE.height / 4)
    // Breaking into lines makes one space of several: the number keeps its distance from the title.
    if (number && title && fitted.lines[0].startsWith(`${number} `)) fitted.lines[0] = number + PLATE.gap + fitted.lines[0].slice(number.length + 1)
    const widest = Math.max(...fitted.lines.map((line) => measure(line, fitted.fontSize, true, false)))
    const box: Rect = {
      x: PLATE.x,
      y: PLATE.y,
      width: Math.min(room, widest / ROOM_BOLD + 2 * PLATE.padX),
      height: heightOf(fitted) + 2 * PLATE.padY,
    }
    page.plate = box
    page.words.push({ part: 'Title', text, lines: fitted.lines, fontSize: fitted.fontSize, bold: true, color: inks.ink, box })
    top = box.y + box.height
  }

  // The band: on the title slide and the last one the heading too; then what is said; then the facts.
  const blocks: Array<{ part: Part; text: string; size: number; lines: number; bold: boolean; color: Color }> = []
  if (!step && title) {
    const heading = frame.kind === 'title' ? NAME : HEADING
    blocks.push({ part: 'Title', text: title, size: heading.size, lines: heading.lines, bold: true, color: inks.ink })
  }
  if (say) blocks.push({ part: 'Caption', text: say, size: CAPTION.size, lines: CAPTION.lines, bold: false, color: inks.ink })
  if (facts) blocks.push({ part: 'Facts', text: facts, size: FACTS.size, lines: FACTS.lines, bold: false, color: inks.muted })

  if (blocks.length > 0) {
    // What the page has for the band, shared out when there is more to say than it holds.
    const insets = BAND.top + BAND.bottom + BAND.gap * (blocks.length - 1)
    const most = (PAGE.height - top - insets) / blocks.length
    const fitted = blocks.map((block) => fit(block.text, block.size, COLUMN, block.lines, block.bold, measure, most))
    const height = insets + fitted.reduce((sum, block) => sum + heightOf(block), 0)
    const band: Rect = { x: 0, y: PAGE.height - height, width: PAGE.width, height }
    page.band = band
    let y = band.y + BAND.top
    blocks.forEach((block, i) => {
      const box: Rect = { x: SIDE, y, width: COLUMN, height: heightOf(fitted[i]) }
      page.words.push({ part: block.part, text: block.text, lines: fitted[i].lines, fontSize: fitted[i].fontSize, bold: block.bold, color: block.color, box, hangs: i === 0 })
      y += box.height + BAND.gap
    })
    if (frame.tone !== 'plain' && Object.hasOwn(TONE_COLORS, frame.tone)) page.stripe = TONE_COLORS[frame.tone]
  }

  page.notes = [paragraphs(frame.notes), paragraphs(frame.moves)].filter(Boolean).join('\n\n')
  return page
}

/** The frames to draw and the picture of each, by its place in the board. */
function framesOf(board: Storyboard, pictures: readonly StoryPicture[]): Array<{ frame: StoryFrame; picture: StoryPicture | undefined }> {
  const byFrame = new Map<number, StoryPicture>()
  for (const picture of Array.isArray(pictures) ? pictures : []) {
    if (picture && Number.isInteger(picture.frame) && !byFrame.has(picture.frame)) byFrame.set(picture.frame, picture)
  }
  const frames = Array.isArray(board.frames) ? board.frames : []
  if (frames.length === 0) return [{ frame: titleFrame(board), picture: byFrame.get(0) }]
  return frames.map((frame, i) => ({ frame, picture: byFrame.get(i) }))
}

/* -------------------------------------------------------------------- deck */

/**
 * The width of a line as the deck is laid out for it: from the label font's own table where that font has
 * every character, which is to the last digit the width the PDF's embedded font gives the line, so that the
 * two files break a caption at the same words and set it at the same size in a browser as in Node (a canvas
 * measures with kerning, a little narrower). Words the label font cannot draw are measured as the browser
 * draws them, as the PDF measures them.
 */
const deckMeasure: TextMeasurer = (text, fontSize, bold, italic) =>
  labelFontCovers(text) ? measureTextFromTable(text, fontSize, bold, italic) : measureText(text, fontSize, bold, italic)

/** Points as the deck's inches, fine enough that the slide's whole width comes out as exactly that. */
const inches = (points: number): number => Number((points / POINTS_PER_INCH).toFixed(6))

function addPage(slide: Slide, page: Page, inks: Inks, fontFace: string): void {
  slide.background = { color: hex(inks.background) }
  const veil = { color: hex(inks.background), transparency: Math.round((1 - BAND.opacity) * 100) }

  if (page.picture) {
    const { place } = page.picture
    slide.addImage({
      data: page.picture.dataUrl,
      x: inches(place.x),
      y: inches(place.y),
      w: inches(place.width),
      h: inches(place.height),
      objectName: 'Picture',
      altText: page.picture.alt,
    })
  }
  if (page.band) {
    const { band } = page
    slide.addShape('rect', { x: inches(band.x), y: inches(band.y), w: inches(band.width), h: inches(band.height), fill: veil, objectName: 'Band' })
    if (page.stripe) {
      slide.addShape('rect', { x: inches(band.x), y: inches(band.y), w: inches(BAND.stripe), h: inches(band.height), fill: { color: hex(page.stripe) }, objectName: 'Tone' })
    }
  }

  for (const words of page.words) {
    const onPlate = words.box === page.plate
    // A deck cannot carry its font. Where a program has not got it and sets the words in a wider one, they must
    // not leave their place for it. A title that was measured on one line stays on one line: its box does not
    // wrap and is made to hold its text, so the line gets longer on its plate (and the plate goes with it in a
    // program that sizes such a box as it opens, and in any once the title is edited). The first block on the
    // band hangs from the bottom of its box: a line more goes up, over the picture, and not down onto the
    // block under it. At the widths the slide was laid out for, each block fills its box and stands where the
    // PDF has it either way.
    const single = onPlate && words.lines.length === 1
    const options: TextOptions = {
      x: inches(words.box.x),
      y: inches(words.box.y),
      w: inches(words.box.width),
      h: inches(words.box.height),
      fontFace,
      fontSize: words.fontSize,
      bold: words.bold,
      color: hex(words.color),
      align: 'left',
      valign: onPlate ? 'middle' : words.hangs ? 'bottom' : 'top',
      // Insets in points: left, right, bottom, top.
      margin: onPlate ? [PLATE.padX, PLATE.padX, PLATE.padY, PLATE.padY] : 0,
      wrap: !single,
      fit: single ? 'resize' : 'shrink',
      isTextBox: true,
      objectName: words.part,
    }
    if (onPlate) options.fill = veil
    addText(slide, words.text, options)
  }
  if (page.notes) slide.addNotes(page.notes)
}

/** A deck: one slide for each frame of the board, the picture of that frame under words that can be edited. */
export async function buildStoryPptx(board: Storyboard, pictures: readonly StoryPicture[], opts: StorySlidesOptions = {}): Promise<Blob> {
  const PptxGen = await loadPptxGen()
  const inks = inksOf(opts)
  const fontFace = (typeof opts.fontFace === 'string' && opts.fontFace.replace(/["<>&]/g, '').trim()) || DEFAULT_FONT

  const pptx = new PptxGen()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.title = oneLine(board.name) || 'Story'
  pptx.subject = 'Story'
  pptx.author = PRODUCT_NAME.display
  pptx.company = PRODUCT_NAME.display
  pptx.theme = { headFontFace: fontFace, bodyFontFace: fontFace }

  for (const { frame, picture } of framesOf(board, pictures)) addPage(pptx.addSlide(), layoutOf(board, frame, picture, inks, deckMeasure), inks, fontFace)

  const bytes = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer
  return new Blob([bytes], { type: PPTX_MIME })
}

/* --------------------------------------------------------------------- pdf */

function rgb(color: Color): [number, number, number] {
  const { r, g, b } = parseHex(color)
  return [r, g, b]
}

interface Sheet {
  pdf: jsPDF
  width: number
  font: PdfFont
  /** Paints what follows at this much of its colour, until it is set again. */
  opacity: (value: number) => void
}

function fill(sheet: Sheet, box: Rect, color: Color, opacity = 1): void {
  const { pdf } = sheet
  if (opacity < 1) {
    pdf.saveGraphicsState()
    sheet.opacity(opacity)
  }
  pdf.setFillColor(...rgb(color))
  pdf.rect(box.x, box.y, box.width, box.height, 'F')
  if (opacity < 1) pdf.restoreGraphicsState()
}

function drawPage(sheet: Sheet, page: Page, inks: Inks): void {
  const { pdf } = sheet
  fill(sheet, { x: 0, y: 0, width: PAGE.width, height: PAGE.height }, inks.background)

  if (page.picture) {
    const { place, dataUrl } = page.picture
    const type = dataUrlType(dataUrl)
    const format = type === 'image/jpeg' || type === 'image/jpg' ? 'JPEG' : type === 'image/webp' ? 'WEBP' : 'PNG'
    try {
      pdf.addImage(dataUrl, format, place.x, place.y, place.width, place.height, undefined, 'FAST')
    } catch {
      // A picture that cannot be read is left out: the page keeps its words.
    }
  }
  if (page.band) {
    fill(sheet, page.band, inks.background, BAND.opacity)
    if (page.stripe) fill(sheet, { x: page.band.x, y: page.band.y, width: BAND.stripe, height: page.band.height }, page.stripe)
  }
  if (page.plate) fill(sheet, page.plate, inks.background, BAND.opacity)

  for (const words of page.words) {
    const onPlate = words.box === page.plate
    const lineHeight = words.fontSize * LINE_HEIGHT
    const left = words.box.x + (onPlate ? PLATE.padX : 0)
    const top = words.box.y + (onPlate ? PLATE.padY : 0)
    words.lines.forEach((line, i) => {
      // A line that is followed by another ends in the space it was broken at: a search for words that span the two finds them.
      const text = i < words.lines.length - 1 ? `${line} ` : line
      if (line) drawLine(sheet, text, left, baselineOf(i, top, words.fontSize, lineHeight), words.fontSize, words.bold, words.color)
    })
  }
}

/** The same slides as pages, the words as text that can be selected and searched. */
export async function buildStoryPdf(board: Storyboard, pictures: readonly StoryPicture[], opts: StorySlidesOptions = {}): Promise<Blob> {
  const { jsPDF: JsPdf, GState } = await import('jspdf')
  const inks = inksOf(opts)

  const pdf = newPdfDocument(JsPdf, PAGE.width, PAGE.height)
  pdf.setProperties({ title: xmlSafe(oneLine(board.name) || 'Story'), subject: 'Story', creator: PRODUCT_NAME.display })
  const font = await registerFont(pdf)
  // A line the page's font cannot draw is measured as the browser will draw it.
  const measure: TextMeasurer = (text, fontSize, bold, italic) => {
    if (!font.covers(text)) return measureText(text, fontSize, bold, italic)
    pdf.setFont(font.family(bold, italic), font.style(bold, italic))
    pdf.setFontSize(fontSize)
    return pdf.getTextWidth(text)
  }
  const sheet: Sheet = { pdf, width: PAGE.width, font, opacity: (value) => pdf.setGState(new GState({ opacity: value })) }

  const pages = framesOf(board, pictures).map(({ frame, picture }) => layoutOf(board, frame, picture, inks, measure))
  // Words the PDF's font cannot draw go in as pictures drawn by the browser: give it the label font first.
  if (pages.some((page) => page.words.some((words) => !font.covers(words.text)))) await loadCanvasFonts()

  pages.forEach((page, i) => {
    if (i > 0) pdf.addPage([PAGE.width, PAGE.height], 'landscape')
    drawPage(sheet, page, inks)
  })
  return new Blob([pdf.output('arraybuffer')], { type: PDF_MIME })
}

/* ----------------------------------------------------------------- capture */

/** However much one slide has to say, the words are never taken to leave less of the picture than this. */
const LEAST_CLEAR = 0.6

/**
 * How much of a slide's height, from the top, the bands of words leave free on every slide of the board: the
 * part of the picture to frame the stage into while a story's slides are captured, so that the lowest shapes
 * do not lie under the words (0.73 for a title slide with a name, two lines of what the story shows and its
 * lead). One number for the whole story, so that the stage stands in the same place on every slide.
 */
export function clearOfWords(board: Storyboard): number {
  const inks = inksOf({})
  const tops = framesOf(board, []).map(({ frame }) => layoutOf(board, frame, undefined, inks, deckMeasure).band?.y ?? PAGE.height)
  return Math.max(LEAST_CLEAR, Math.min(PAGE.height, ...tops) / PAGE.height)
}
