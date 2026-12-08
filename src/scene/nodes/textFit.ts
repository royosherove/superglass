import { holdsBoxCharacters, MONO_ADVANCE, MONO_LINE_HEIGHT } from '../../look/mono'
import type { ShapeFont } from '../../model/types'
import { bundledAdvance, estimatedAdvance, UNITS_PER_EM } from './fontMetrics'
import type { FontVariant } from './fontMetrics'
import { needsSystemFont } from './labelText'

/**
 * Predicts how a label will wrap, so a label that would not fit its shape can be given a smaller font
 * before it is drawn. The scene's text renderer lays text out asynchronously; working it out here first
 * means a label appears at its final size instead of jumping, and exports never catch it mid-way.
 *
 * The rules mirror the text renderer's (troika): break after white space and hyphens, break inside a word
 * only when it is wider than the line, ignore trailing white space. Kerning is not modelled; it only ever
 * makes real lines a little shorter, so the prediction errs toward wrapping early.
 */

/** Line height of a label, as a multiple of its font size, but for a frame in the monospace font (`lineHeightOf`). */
export const LINE_HEIGHT = 1.2

/**
 * True for words that the monospace font draws and that hold a box-drawing or a block character: the font draws
 * such characters to meet their neighbours, on their line and on the lines above and below.
 */
export function drawsFrames(text: string, font?: ShapeFont): boolean {
  return font === 'mono' && holdsBoxCharacters(text) && !needsSystemFont(text, font)
}

/**
 * Line height of a shape's words, as a multiple of their font size. Words in the monospace font that hold a
 * box-drawing or a block character stand at the font's own line distance, where the lines of a frame meet; every
 * other text keeps `LINE_HEIGHT`. The stage, the inline label editor and the exports ask here.
 */
export function lineHeightOf(text: string, font?: ShapeFont): number {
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
 * Width of one character as a fraction of the font size: read from the label font for every character it
 * draws (accented letters included), assumed for the rest, which the system's fonts draw.
 */
function advance(char: string, variant: FontVariant): number {
  const code = char.codePointAt(0) ?? 32
  if (code < 32) return 0
  return (bundledAdvance(code, variant) ?? estimatedAdvance(code)) / UNITS_PER_EM
}

export interface TextBlock {
  lines: number
  /** Width of the widest line, without trailing white space. */
  width: number
  height: number
  /** How many times a word had to be split because it is wider than a whole line. */
  brokenWords: number
}

/** The block a text occupies when wrapped at `maxWidth`, in the units of `fontSize`; `font` is the font its shape asks for. */
export function layoutText(text: string, fontSize: number, maxWidth: number, variant: FontVariant, font?: ShapeFont): TextBlock {
  // In the monospace font every character is that font's one advance wide, unless the system's fonts paint the text.
  const mono = font === 'mono' && !needsSystemFont(text, font)
  let lines = 1
  let widest = 0
  let brokenWords = 0
  let pen = 0 // where the next character goes on the current line
  let inked = 0 // right edge of the last visible character on the current line
  let count = 0 // characters on the current line
  let breakAt = -1 // pen position just after the last place this line may break, or −1
  let inkedAtBreak = 0
  let countAtBreak = 0
  let previousBreaks = false

  const newLine = () => {
    widest = Math.max(widest, inked)
    lines++
    pen = 0
    inked = 0
    count = 0
    breakAt = -1
    previousBreaks = false
  }

  for (const char of text) {
    if (char === '\n') {
      newLine()
      continue
    }
    const width = (mono ? MONO_ADVANCE : advance(char, variant)) * fontSize
    const isSpace = WHITE_SPACE.test(char)
    if (!isSpace && count > 0 && pen + width > maxWidth) {
      if (previousBreaks) {
        newLine()
      } else if (breakAt >= 0) {
        // carry the unfinished word over to the next line
        widest = Math.max(widest, inkedAtBreak)
        lines++
        pen -= breakAt
        inked = pen
        count -= countAtBreak
        breakAt = -1
      } else {
        newLine()
        brokenWords++
      }
    }
    pen += width
    count++
    if (!isSpace) inked = pen
    previousBreaks = BREAK_AFTER.test(char)
    if (previousBreaks) {
      breakAt = pen
      inkedAtBreak = inked
      countAtBreak = count
    }
  }
  widest = Math.max(widest, inked)
  // A trailing line break does not open a line of its own.
  if (count === 0 && lines > 1 && text.endsWith('\n')) lines--
  return { lines, width: widest, height: lines * lineHeightOf(text, font) * fontSize, brokenWords }
}

/**
 * The fraction of `fontSize` (1 down to `MIN_FIT`) at which the text fits a box `maxWidth` wide and
 * `maxHeight` tall. Sizes that keep every word whole are preferred; when nothing fits, `MIN_FIT`.
 */
export function fitScale(text: string, fontSize: number, maxWidth: number, maxHeight: number, variant: FontVariant, font?: ShapeFont): number {
  if (!Number.isFinite(maxHeight)) return 1
  let fitsWithBrokenWords: number | null = null
  for (let scale = 1; scale > MIN_FIT - 1e-6; scale -= FIT_STEP) {
    const block = layoutText(text, fontSize * scale, maxWidth, variant, font)
    if (block.height > maxHeight + 1e-6) continue
    if (block.brokenWords === 0) return scale
    fitsWithBrokenWords ??= scale
  }
  return fitsWithBrokenWords ?? MIN_FIT
}
