import { CAP_HEIGHT, ITALIC_WIDTH_FACTOR } from './flat/metrics'
import type { LabelPlacement } from '../model/defaults'
import { bundledAdvance } from '../scene/nodes/fontMetrics'
import { partsThatFit, WHOLE_WORD_LETTERS, wordsStayWhole } from '../scene/nodes/labelText'

/**
 * Text measuring and wrapping for the flat exporters (SVG / PPTX / PDF).
 *
 * Labels are set in the app's label font, Barlow Semi Condensed (see scene/fonts.ts). In a browser where that
 * font is loaded, widths come from a canvas, so kerning and characters from fallback fonts are measured the way
 * they will be drawn. Where there is no canvas (Node, tests) they come from the font's own advance-width table,
 * which gives the same wrapping to within a fraction of a percent. `measureText` has the exact rules.
 */

/** The label font's family name. */
export const LABEL_FONT_NAME = 'Barlow Semi Condensed'

/**
 * `font-family` for exported labels: the label font, then the closest fonts most machines have.
 * Single quotes, so the list can sit in an XML attribute without escapes.
 */
export const LABEL_FONT_FAMILY = "'Barlow Semi Condensed', 'Arial Narrow', Arial, sans-serif"

/** CSS weights of the regular and the bold label cut (the two the app ships). */
export const LABEL_WEIGHT_REGULAR = 500
export const LABEL_WEIGHT_BOLD = 700

/** Distance between baselines, as a multiple of the font size. */
export const LINE_HEIGHT = 1.2

/** Measures a single line of text; returns its width in the same units as `fontSize`. */
export type TextMeasurer = (text: string, fontSize: number, bold: boolean, italic: boolean) => number

/* ------------------------------------------------------------------ table */

/** Width used for characters the label font does not have (they are drawn in some fallback font). */
const FALLBACK_WIDTH = 560
/** East Asian wide characters and emoji take a full em. */
const WIDE_WIDTH = 1000

function isZeroWidth(cp: number): boolean {
  return (
    (cp >= 0x0300 && cp <= 0x036f) || // combining diacritics
    (cp >= 0x0591 && cp <= 0x05c7 && cp !== 0x05be) || // Hebrew points
    (cp >= 0x064b && cp <= 0x065f) || // Arabic marks
    (cp >= 0x200b && cp <= 0x200f) || // zero-width space / joiners / direction marks
    (cp >= 0x202a && cp <= 0x202e) ||
    (cp >= 0x20d0 && cp <= 0x20ff) ||
    (cp >= 0xfe00 && cp <= 0xfe0f) || // variation selectors
    cp === 0xfeff
  )
}

function isWide(cp: number): boolean {
  return (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f000 && cp <= 0x1faff) ||
    (cp >= 0x20000 && cp <= 0x3fffd)
  )
}

/** Advance of one code point in the label font, in 1/1000 em, or null when the font has no glyph for it. */
function glyphWidth(cp: number, bold: boolean): number | null {
  return bundledAdvance(cp, bold ? 'bold' : 'regular') ?? null
}

/** True when the label font (the bundled Latin subset) has a glyph for every character of `text`. */
export function labelFontCovers(text: string): boolean {
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number
    if (cp === 0x0a || cp === 0x0d || cp === 0x09) continue
    if (glyphWidth(cp, false) === null) return false
  }
  return true
}

/** What one character adds to the width of a line in the label font, in 1/1000 em. */
function advanceOf(cp: number, bold: boolean): number {
  const known = glyphWidth(cp, bold)
  if (known !== null) return known
  if (cp < 0x20 || isZeroWidth(cp)) return 0
  return isWide(cp) ? WIDE_WIDTH : FALLBACK_WIDTH
}

/** The width of a line whose characters add up to `units` 1/1000 em. */
function widthOfUnits(units: number, fontSize: number, italic: boolean): number {
  return (units / 1000) * fontSize * (italic ? ITALIC_WIDTH_FACTOR : 1)
}

/** Width of a line from the label font's advance widths (no kerning). Works anywhere. */
export function measureTextFromTable(text: string, fontSize: number, bold = false, italic = false): number {
  let units = 0
  for (const ch of text) units += advanceOf(ch.codePointAt(0) as number, bold)
  return widthOfUnits(units, fontSize, italic)
}

/* ----------------------------------------------------------------- canvas */

/** Measuring at one large size and scaling keeps results free of small-size hinting and makes them cacheable. */
const CANVAS_PX = 100

/** CSS `font` shorthand for a cut of the label font (with its fallbacks) at a size in pixels. */
export function labelFontCss(bold: boolean, italic: boolean, sizePx: number): string {
  const weight = bold ? LABEL_WEIGHT_BOLD : LABEL_WEIGHT_REGULAR
  return `${italic ? 'italic ' : ''}${weight} ${sizePx}px ${LABEL_FONT_FAMILY}`
}

let canvasContext: CanvasRenderingContext2D | null | undefined

/** A 2D context to measure with, or null where there is none (Node, a DOM without rendering). */
function measuringContext(): CanvasRenderingContext2D | null {
  // A page that can render text has a font set; DOM emulations do not, and their canvas is a stub.
  if (typeof document === 'undefined' || !document.fonts || typeof document.fonts.check !== 'function') return null
  if (canvasContext === undefined) {
    try {
      canvasContext = document.createElement('canvas').getContext('2d')
    } catch {
      canvasContext = null
    }
  }
  return canvasContext ?? null
}

let familyDeclared = false

/**
 * True when the page has the label font ready, in this cut, for these characters. A canvas asked for a font
 * that is not loaded measures a fallback font without saying so.
 */
function labelFontReady(text: string, bold: boolean, italic: boolean): boolean {
  try {
    if (!familyDeclared) {
      // `check()` also says yes for a family the page has never heard of, so make sure it is declared.
      document.fonts.forEach((face) => {
        if (face.family.replace(/["']/g, '') === LABEL_FONT_NAME) familyDeclared = true
      })
      if (!familyDeclared) return false
    }
    const weight = bold ? LABEL_WEIGHT_BOLD : LABEL_WEIGHT_REGULAR
    return document.fonts.check(`${italic ? 'italic ' : ''}${weight} ${CANVAS_PX}px "${LABEL_FONT_NAME}"`, text)
  } catch {
    return false
  }
}

const cache = new Map<string, number>()
const CACHE_LIMIT = 4000

/**
 * Width of one line of label text.
 *
 * With a canvas and the label font loaded, the canvas measures (kerning included). Without the font, text the
 * font can draw is measured from its width table, which is exact, and only text with other characters (other
 * scripts, symbols, emoji: drawn by fallback fonts in any case) is left to the canvas. Without a canvas, the
 * table measures everything.
 */
export function measureText(text: string, fontSize: number, bold = false, italic = false): number {
  if (!text) return 0
  const ctx = measuringContext()
  if (!ctx) return measureTextFromTable(text, fontSize, bold, italic)
  const ready = labelFontReady(text, bold, italic)
  if (!ready && labelFontCovers(text)) return measureTextFromTable(text, fontSize, bold, italic)
  const key = `${ready ? 'L' : 'F'}${bold ? 'b' : 'r'}${italic ? 'i' : 'n'}${text}`
  let perPx = cache.get(key)
  if (perPx === undefined) {
    ctx.font = labelFontCss(bold, italic, CANVAS_PX)
    perPx = ctx.measureText(text).width / CANVAS_PX
    if (cache.size >= CACHE_LIMIT) cache.clear()
    cache.set(key, perPx)
  }
  return perPx * fontSize
}

/* --------------------------------------------------------------- wrapping */

export interface WrapOptions {
  italic?: boolean
  /** Replaces the default measurer (for a target that draws the text in another font). */
  measure?: TextMeasurer
  /** A word wider than the whole line stands in one piece on a line of its own (see `keepsWordsWhole`), unless it has more than `WHOLE_WORD_LETTERS` letters. */
  wholeWords?: boolean
}

/**
 * Whether a word of `text` that is wider than its line stays in one piece, by where the text stands. A name
 * under a shape, the title in the corner of a zone and the label of a line have nothing to stay on: there the
 * word is whole and its line runs wider than the room. A name on the face of a shape is as the app draws it
 * (`wordsStayWhole`): whole and past both edges of the shape, unless its text is one that the app cuts.
 */
export function keepsWordsWhole(place: LabelPlacement | 'line', text: string): boolean {
  return place !== 'face' || wordsStayWhole(text)
}

/** A line may also break after one of these, inside a word ("front-end" can wrap after the hyphen): as a pattern says them in a class. */
const BREAK_AFTER = '-|\\u2010\\u2012-\\u2014'
/** The parts of a word that a line may be broken between: each ends with one of `BREAK_AFTER`, but the last. */
const PARTS_OF_A_WORD = new RegExp(`[^${BREAK_AFTER}]*[${BREAK_AFTER}]|[^${BREAK_AFTER}]+`, 'g')

/** A stretch of a paragraph that stays on one line where it has room; `spaced` where a blank stands before it. */
interface Piece {
  text: string
  spaced: boolean
  /** Where each letter of the text begins and where the last one ends, once a line has had to cut it: see `letterStarts`. */
  starts?: number[]
}

/** Where each letter of a text begins in it, and where the last one ends. */
export function startsOfLetters(text: string): number[] {
  const starts = [0]
  for (const letter of text) starts.push(starts[starts.length - 1] + letter.length)
  return starts
}

/** Where each letter of a piece begins in its text, and where the last one ends: found once, whatever the sizes it is cut at. */
function letterStarts(piece: Piece): readonly number[] {
  piece.starts ??= startsOfLetters(piece.text)
  return piece.starts
}

/** The pieces a paragraph may be broken between: words, and the parts of a word that end in a hyphen. */
function breakablePieces(paragraph: string): Piece[] {
  const pieces: Piece[] = []
  for (const word of paragraph.split(/[ \t]+/)) {
    for (const [index, text] of (word.match(PARTS_OF_A_WORD) ?? []).entries()) pieces.push({ text, spaced: index === 0 })
  }
  return pieces
}

/** The paragraphs of a text as their pieces. They are the same at every size, so a text is taken apart once. */
function paragraphsOf(text: string): Piece[][] {
  return text.replace(/\r\n?/g, '\n').split('\n').map(breakablePieces)
}

interface Wrapped {
  /** The lines, or the first of them where the wrap was told that those are too many. */
  lines: string[]
  /** How many words are wider than a whole line: a word that stays whole counts once, a word that is cut once for every time it is split. */
  wideWords: number
}

/** A word of more letters than this is searched for the end of each line; a shorter one is walked a letter at a time. */
const WALKED_LETTERS = 200

/**
 * How many letters of a word that is too wide for a line stand on its next line, counted from the letter at
 * `from`: all that are left where they fit together, else those before the first beginning that does not fit,
 * and one at the least. `starts` says where each letter of `word` begins (`startsOfLetters`).
 *
 * A word of up to `WALKED_LETTERS` letters is walked: the whole rest is measured, then a beginning for every
 * letter more. A longer word is searched: beginnings of two, four, eight letters until one does not fit, then
 * halfway between the last that fits and that one. The search measures a few beginnings about as long as the
 * line and never the whole rest, and it finds the line of the walk wherever no text is narrower than its
 * beginning.
 */
export function lettersOnNextLine(word: string, starts: readonly number[], from: number, fits: (text: string) => boolean): number {
  const count = starts.length - 1
  const left = count - from
  const beginning = (length: number) => word.slice(starts[from], starts[from + length])
  if (left <= 1) return left
  if (count <= WALKED_LETTERS) {
    if (fits(beginning(left))) return left
    let fitting = 1
    while (fitting < left - 1 && fits(beginning(fitting + 1))) fitting++
    return fitting
  }
  let fitting = 1
  let tooWide = 2
  while (tooWide < left && fits(beginning(tooWide))) {
    fitting = tooWide
    tooWide *= 2
  }
  if (tooWide >= left) {
    if (fits(beginning(left))) return left
    tooWide = left
  }
  while (tooWide - fitting > 1) {
    const halfway = (fitting + tooWide) >> 1
    if (fits(beginning(halfway))) fitting = halfway
    else tooWide = halfway
  }
  return fitting
}

/**
 * Whether a line is no wider than `limit`, for the lines of one wrap.
 *
 * Where the table of the label font is what measures (the default measure where there is no canvas), a line is
 * read no further than the first character that takes it past the limit, and a line that begins with the last
 * one that fitted goes on from that one's width: a line that grows word by word has each character looked up
 * once. The widths add up in the same order as in `measureTextFromTable`, so the answer is the same.
 */
function fitter(measure: TextMeasurer, fontSize: number, bold: boolean, italic: boolean, limit: number): (line: string) => boolean {
  if (measure !== measureText || measuringContext() !== null) return (line) => measure(line, fontSize, bold, italic) <= limit
  let fitted = ''
  let fittedUnits = 0
  return (line) => {
    // The characters after the last line that fitted are read by themselves, unless that line ends in the first half of a pair.
    const last = fitted.charCodeAt(fitted.length - 1)
    const goesOn = line.startsWith(fitted) && !(last >= 0xd800 && last <= 0xdbff)
    let units = goesOn ? fittedUnits : 0
    for (let at = goesOn ? fitted.length : 0; at < line.length; ) {
      const cp = line.codePointAt(at) as number
      at += cp > 0xffff ? 2 : 1
      units += advanceOf(cp, bold)
      if (widthOfUnits(units, fontSize, italic) > limit) return false
    }
    if (!(widthOfUnits(units, fontSize, italic) <= limit)) return false
    fitted = line
    fittedUnits = units
    return true
  }
}

/**
 * The lines of a text, given as its paragraphs, at a width. With `tooMany`, the wrap ends at the first count
 * of lines that it says yes to, and the rest of the text is not measured: a caller that has no use for a block
 * of that many lines spends only the lines it asked about.
 */
function wrap(paragraphs: readonly Piece[][], maxWidth: number, fontSize: number, bold: boolean, options: WrapOptions, tooMany?: (lines: number) => boolean): Wrapped {
  const measure = options.measure ?? measureText
  const italic = options.italic ?? false
  const limit = Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth : Infinity
  const fits = fitter(measure, fontSize, bold, italic, limit)
  const lines: string[] = []
  let wideWords = 0
  /** Lays a line down; true where the lines are now too many, and the wrap ends. */
  const ends = (line: string) => {
    lines.push(line)
    return tooMany?.(lines.length) === true
  }

  for (const pieces of paragraphs) {
    if (pieces.length === 0) {
      if (ends('')) return { lines, wideWords }
      continue
    }
    let line = ''
    const joined = pieces.map(({ spaced, text }, at) => (at > 0 && spaced ? ` ${text}` : text))
    for (let at = 0; at < pieces.length; at++) {
      const more = partsThatFit(line, joined, at, fits)
      line += joined.slice(at, at + more).join('')
      at += more
      if (at === pieces.length) break
      const piece = pieces[at]
      if (line && ends(line)) return { lines, wideWords }
      // The piece starts a new line; when it is too wide even alone, peel off as many characters as fit,
      // unless words stay whole: then it is a line by itself, since nothing fits beside it.
      const alone = line === ''
      line = piece.text
      const starts = letterStarts(piece)
      const count = starts.length - 1
      // A piece that stood alone is known not to fit; one that only had no room beside others is measured.
      const wide = count > 1 && (alone || !fits(piece.text))
      if (wide) wideWords++
      if (options.wholeWords && count <= WHOLE_WORD_LETTERS) continue
      if (wide) {
        let from = 0
        for (let next = lettersOnNextLine(piece.text, starts, from, fits); next < count - from; next = lettersOnNextLine(piece.text, starts, from, fits)) {
          if (ends(piece.text.slice(starts[from], starts[from + next]))) return { lines, wideWords }
          from += next
        }
        line = piece.text.slice(starts[from])
      }
    }
    if (ends(line)) break
  }
  return { lines, wideWords }
}

/**
 * Breaks `text` into lines no wider than `maxWidth`.
 * Explicit line breaks are kept (an empty line stays an empty line); runs of spaces collapse; lines break
 * between words and after hyphens. A word wider than the whole line is split between characters, or with
 * `wholeWords`, and no more than 60 letters, stands in one piece on a line of its own. A `maxWidth` that is not
 * a positive finite number disables wrapping.
 */
export function wrapText(text: string, maxWidth: number, fontSize: number, bold = false, options: WrapOptions = {}): string[] {
  return wrap(paragraphsOf(text), maxWidth, fontSize, bold, options).lines
}

/** A label lying on a shape is never shrunk below this fraction of the font size the shape asks for. */
export const MIN_FIT = 0.6
/** Steps tried between full size and `MIN_FIT`. */
const FIT_STEP = 0.04

export interface FittedText {
  /** The font size that fits: the one asked for, or smaller. */
  fontSize: number
  lines: string[]
}

/**
 * Wraps `text` at `maxWidth` and steps its font down until the block is no taller than `maxHeight` and every
 * word has room across, the way the app fits a label onto the top of a shape (scene/nodes/textFit.ts: same
 * steps, same floor). Where no size gives every word room, whole words stand at the floor, and words that are
 * cut at the largest size at which the block is low enough. An infinite `maxHeight` means "never shrink".
 *
 * The text is taken apart into its words once for all sizes, and a size at which the block is too tall is left
 * at the first line too many: a text that is far too long for its shape is wrapped whole once, at the floor.
 */
export function fitText(text: string, fontSize: number, maxWidth: number, maxHeight: number, bold = false, options: WrapOptions = {}): FittedText {
  const paragraphs = paragraphsOf(text)
  if (!Number.isFinite(maxHeight)) return { fontSize, lines: wrap(paragraphs, maxWidth, fontSize, bold, options).lines }
  let withCutWords: FittedText | null = null
  for (let scale = 1; scale > MIN_FIT - 1e-6; scale -= FIT_STEP) {
    const size = fontSize * scale
    const tooTall = (count: number) => count * LINE_HEIGHT * size > maxHeight + 1e-6
    const { lines, wideWords } = wrap(paragraphs, maxWidth, size, bold, options, tooTall)
    if (tooTall(lines.length)) continue
    if (wideWords === 0) return { fontSize: size, lines }
    if (!options.wholeWords) withCutWords ??= { fontSize: size, lines }
  }
  if (withCutWords) return withCutWords
  const size = fontSize * MIN_FIT
  return { fontSize: size, lines: wrap(paragraphs, maxWidth, size, bold, options).lines }
}

/** Width of the widest line. */
export function blockWidth(lines: readonly string[], fontSize: number, bold: boolean, italic: boolean, measure: TextMeasurer = measureText): number {
  let width = 0
  for (const line of lines) width = Math.max(width, measure(line, fontSize, bold, italic))
  return width
}

/**
 * Baseline of line `index` in a block of `count` lines whose top edge is at `top`.
 * Lines are centred on their capitals rather than on the font's full ascent, which is what makes a label
 * look centred in a box.
 */
export function baselineOf(index: number, top: number, fontSize: number, lineHeight: number): number {
  return top + index * lineHeight + lineHeight / 2 + (CAP_HEIGHT * fontSize) / 2
}

/** Removes blank lines at the start and the end of a label and trailing spaces on every line. */
export function tidyLabel(label: string): string {
  const lines = label.replace(/\r\n?/g, '\n').split('\n').map((line) => line.trimEnd())
  while (lines.length && lines[0].trim() === '') lines.shift()
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop()
  return lines.join('\n')
}
