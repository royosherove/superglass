import { monoCovers, monoText } from '../../look/mono'
import { lettersOf } from '../../model/letters'
import type { ShapeFont } from '../../model/types'
import { BUNDLED_CODE_RANGES } from './fontMetrics'

/**
 * The text of a label, as far as the fonts are concerned. Pure: no React, no three.js, no DOM, so the
 * layout helpers that exporters and checks import (labelLayout.ts) can use it anywhere.
 *
 * The label font that ships with the app covers Latin text. `needsSystemFont` says when a label holds
 * something else (arrows, Greek, Hebrew, Chinese, emoji); how such a label is drawn is in systemText.ts.
 */

function isBundled(code: number): boolean {
  for (const [from, to] of BUNDLED_CODE_RANGES) {
    if (code < from) return false
    if (code <= to) return true
  }
  return false
}

/** White space never needs a glyph: the text renderer skips it (as long as it is not the first character). */
const WHITE_SPACE = /\s/
/** Characters that draw nothing: zero-width spaces and joiners, direction marks, variation selectors. */
const INVISIBLE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x034f, 0x034f],
  [0x061c, 0x061c],
  [0x180b, 0x180e],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x206f],
  [0xfe00, 0xfe0f],
  [0xfeff, 0xfeff],
]

function isInvisible(code: number): boolean {
  return INVISIBLE_RANGES.some(([from, to]) => code >= from && code <= to)
}

function withoutInvisible(text: string): string {
  let out = ''
  for (const char of text) if (!isInvisible(char.codePointAt(0)!)) out += char
  return out
}

function allBundled(text: string): boolean {
  for (const char of text) {
    if (!WHITE_SPACE.test(char) && !isBundled(char.codePointAt(0)!)) return false
  }
  return true
}

/**
 * The text of a label as it is drawn: without white space around it, and without invisible characters when
 * they are all that stands between the text and the bundled font.
 */
export function displayText(label: string, font?: ShapeFont): string {
  // In the monospace font the white space inside a label is its columns (src/look/mono.ts).
  if (font === 'mono') return monoText(label)
  const text = label.trim()
  if (allBundled(text)) return text
  const visible = withoutInvisible(text).trim()
  return allBundled(visible) ? visible : text
}

/** True when drawing this (display) text takes more than the font that is bundled with the app. */
export function needsSystemFont(text: string, font?: ShapeFont): boolean {
  return font === 'mono' ? !monoCovers(text) : !allBundled(text)
}

/* Laying such text out: the browser measures, these rules wrap. */

/** Measures the width of a run of text on one line. */
export type Measure = (text: string) => number

/** White space (but not the no-break space) and hyphens: where the scene's labels may break (see textFit.ts). */
const BREAK_AFTER = /[^\S\u00A0]|[-\u2010\u2012-\u2014]/

/** The pieces a line may be broken between: words with the white space or hyphen that ends them. */
function pieces(paragraph: string): string[] {
  const out: string[] = []
  let piece = ''
  for (const char of paragraph) {
    piece += char
    if (BREAK_AFTER.test(char)) {
      out.push(piece)
      piece = ''
    }
  }
  if (piece !== '') out.push(piece)
  return out
}

/** The characters of a word as a person counts them: an emoji made of several code points stays whole. */
function graphemes(word: string): string[] {
  return Array.from(lettersOf(word))
}

/**
 * Wraps text at `maxWidth` by the rules of the scene's labels (textFit.ts): break after white space and
 * hyphens, break inside a word only when it is wider than a whole line, ignore white space at the end of a
 * line. Line breaks in the text are kept.
 */
export function wrapLines(text: string, maxWidth: number, measure: Measure): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const piece of pieces(paragraph)) {
      if (measure((line + piece).trimEnd()) <= maxWidth) {
        line += piece
        continue
      }
      if (line.trimEnd() !== '') lines.push(line.trimEnd())
      line = ''
      // A word wider than a whole line is cut where the line ends.
      let part = ''
      for (const char of graphemes(piece)) {
        if (part !== '' && measure((part + char).trimEnd()) > maxWidth) {
          lines.push(part.trimEnd())
          part = ''
        }
        part += char
      }
      line = part
    }
    lines.push(line.trimEnd())
  }
  return lines
}

/**
 * The label font as the page knows it, with the system's fonts behind it (the same family the inline label
 * editor uses, `LABEL_FONT_FAMILY` in scene/fonts.ts; kept here as text so this file stays free of font files).
 */
export const SYSTEM_FONT_FAMILY = "'Barlow Semi Condensed', 'Barlow', system-ui, sans-serif"

/** The font the browser is asked for: the label font for what it covers, the system's fonts for the rest. */
export function systemFont(pixels: number, bold: boolean, italic: boolean): string {
  return `${italic ? 'italic ' : ''}${bold ? 700 : 500} ${pixels}px ${SYSTEM_FONT_FAMILY}`
}
