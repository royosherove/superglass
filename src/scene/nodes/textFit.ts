import { holdsBoxCharacters, MONO_ADVANCE, MONO_LINE_HEIGHT } from '../../look/mono'
import { isBrandType, typeInHand } from '../../look/brandType'
import type { BrandType, WordFont } from '../../look/brandType'
import { bundledAdvance, estimatedAdvance, UNITS_PER_EM } from './fontMetrics'
import type { FontVariant } from './fontMetrics'
import { needsSystemFont, wordsStayWhole } from './labelText'

/**
 * Predicts how a label will wrap, so a label that would not fit its shape can be given a smaller font
 * before it is drawn. The scene's text renderer lays text out asynchronously; working it out here first
 * means a label appears at its final size instead of jumping, and exports never catch it mid-way.
 *
 * The rules mirror the text renderer's (troika): break after white space and hyphens, ignore trailing white
 * space. A word wider than the line stays in one piece and its line runs wider than the room, unless the words
 * of the text do not stay whole (`wordsStayWhole`): then it is cut where the line ends. Kerning is not
 * modelled; it only ever makes real lines a little shorter, so the prediction errs toward wrapping early.
 */

/** Line height of a label, as a multiple of its font size, but for a frame in the monospace font (`lineHeightOf`). */
export const LINE_HEIGHT = 1.2

/**
 * True for words that the monospace font draws and that hold a box-drawing or a block character: the font draws
 * such characters to meet their neighbours, on their line and on the lines above and below.
 */
export function drawsFrames(text: string, font?: WordFont): boolean {
  return font === 'mono' && holdsBoxCharacters(text) && !needsSystemFont(text, font)
}

/**
 * Line height of a shape's words, as a multiple of their font size. Words in the monospace font that hold a
 * box-drawing or a block character stand at the font's own line distance, where the lines of a frame meet; every
 * other text keeps `LINE_HEIGHT`. The stage, the inline label editor and the exports ask here.
 */
export function lineHeightOf(text: string, font?: WordFont): number {
  return drawsFrames(text, font) ? MONO_LINE_HEIGHT : LINE_HEIGHT
}
/** A label is never shrunk below this fraction of the font size its shape asks for. */
export const MIN_FIT = 0.6
/** Steps tried between full size and `MIN_FIT`. */
const FIT_STEP = 0.04

const WHITE_SPACE = /[^\S\u00A0]/
const BREAK_AFTER = /[^\S\u00A0]|[-\u007C\u00AD\u2010\u2012-\u2014\u2027\u2056\u2E17\u2E40]/

export function fontVariant(bold: boolean, italic: boolean): FontVariant {
  if (bold) return italic ? 'boldItalic' : 'bold'
  return italic ? 'italic' : 'regular'
}

/**
 * Width of one character as a fraction of the font size: what the drawing keeps of the font of its brand, else
 * read from the label font for every character it draws (accented letters included), assumed for the rest, which
 * the system's fonts draw.
 */
export function advance(char: string, variant: FontVariant, type?: BrandType): number {
  const code = char.codePointAt(0) ?? 32
  if (code < 32) return 0
  return type?.advance(code, variant === 'bold' || variant === 'boldItalic') ?? (bundledAdvance(code, variant) ?? estimatedAdvance(code)) / UNITS_PER_EM
}

export interface TextBlock {
  lines: number
  /** Width of the widest line, without trailing white space: more than the room where a whole word is wider. */
  width: number
  height: number
  /** How many words are wider than a whole line; a word that is cut counts once for every cut. */
  wideWords: number
}

/** The block a text occupies when wrapped at `maxWidth`, in the units of `fontSize`; `font` is the font its shape asks for. Absent: that of the brand of the drawing in hand, else the usual one. */
export function layoutText(text: string, fontSize: number, maxWidth: number, variant: FontVariant, font?: WordFont): TextBlock {
  return laidOut(text, fontSize, maxWidth, variant, font, wordsStayWhole(text))
}

/**
 * The lines of a text as `layoutText` breaks them at `maxWidth`, as texts: as many as its block counts. A line
 * comes without the white space that ends it, so the widths of its characters add up to its inked width.
 */
export function textLines(text: string, fontSize: number, maxWidth: number, variant: FontVariant, font?: WordFont): string[] {
  const lines: string[] = []
  laidOut(text, fontSize, maxWidth, variant, font, wordsStayWhole(text), lines)
  return lines
}

/**
 * Ends a line that is collected: its first `count` characters go `into` the list, without the white space at
 * their end. Answers the characters after them, which the next line begins with.
 */
function closed(into: string[], line: string[], count: number): string[] {
  let end = count
  while (end > 0 && WHITE_SPACE.test(line[end - 1])) end--
  into.push(line.slice(0, end).join(''))
  return line.slice(count)
}

/**
 * `layoutText` for a caller that knows already whether the words of the text stay `whole`. Where a list is
 * handed, the lines are collected `into` it as the walk breaks them.
 */
function laidOut(text: string, fontSize: number, maxWidth: number, variant: FontVariant, font: WordFont | undefined, whole: boolean, into?: string[]): TextBlock {
  // In the monospace font every character is that font's one advance wide, unless the system's fonts paint the text.
  const mono = font === 'mono' && !needsSystemFont(text, font)
  const type = font === undefined ? typeInHand() : isBrandType(font) ? font : undefined
  let lines = 1
  let widest = 0
  let wideWords = 0
  let wide = false // the word being walked is wider than its line already
  let pen = 0 // where the next character goes on the current line
  let inked = 0 // right edge of the last visible character on the current line
  let count = 0 // characters on the current line
  let breakAt = -1 // pen position just after the last place this line may break, or −1
  let inkedAtBreak = 0
  let countAtBreak = 0
  let previousBreaks = false
  let line: string[] = [] // the characters of the current line, kept only where the lines are collected

  const newLine = () => {
    if (into) line = closed(into, line, line.length)
    widest = Math.max(widest, inked)
    lines++
    pen = 0
    inked = 0
    count = 0
    breakAt = -1
    previousBreaks = false
    wide = false
  }

  for (const char of text) {
    if (char === '\n') {
      newLine()
      continue
    }
    const width = (mono ? MONO_ADVANCE : advance(char, variant, type)) * fontSize
    const isSpace = WHITE_SPACE.test(char)
    if (!isSpace && count > 0 && pen + width > maxWidth) {
      if (previousBreaks) {
        newLine()
      } else if (breakAt >= 0) {
        // carry the unfinished word over to the next line
        if (into) line = closed(into, line, countAtBreak)
        widest = Math.max(widest, inkedAtBreak)
        lines++
        pen -= breakAt
        inked = pen
        count -= countAtBreak
        breakAt = -1
      } else if (!whole) {
        newLine()
        wideWords++
      } else if (!wide) {
        wide = true
        wideWords++
      }
    }
    pen += width
    count++
    if (into) line.push(char)
    if (!isSpace) inked = pen
    previousBreaks = BREAK_AFTER.test(char)
    if (previousBreaks) {
      breakAt = pen
      inkedAtBreak = inked
      countAtBreak = count
      wide = false
    }
  }
  widest = Math.max(widest, inked)
  // A trailing line break does not open a line of its own.
  if (count === 0 && lines > 1 && text.endsWith('\n')) lines--
  else if (into) closed(into, line, line.length)
  return { lines, width: widest, height: lines * lineHeightOf(text, font) * fontSize, wideWords }
}

/**
 * The fraction of `fontSize` (1 down to `MIN_FIT`) at which the text fits a box `maxWidth` wide and
 * `maxHeight` tall: the largest size at which the block is low enough and every word has room across. Where
 * no size gives every word room, `MIN_FIT`: a whole word then runs over the box the least. A text whose words
 * are cut (`wordsStayWhole`) takes the largest size at which its block is low enough instead.
 */
export function fitScale(text: string, fontSize: number, maxWidth: number, maxHeight: number, variant: FontVariant, font?: WordFont): number {
  if (!Number.isFinite(maxHeight)) return 1
  const whole = wordsStayWhole(text)
  let fitsWithCutWords: number | null = null
  for (let scale = 1; scale > MIN_FIT - 1e-6; scale -= FIT_STEP) {
    const block = laidOut(text, fontSize * scale, maxWidth, variant, font, whole)
    if (block.height > maxHeight + 1e-6) continue
    if (block.wideWords === 0) return scale
    if (!whole) fitsWithCutWords ??= scale
  }
  return fitsWithCutWords ?? MIN_FIT
}
