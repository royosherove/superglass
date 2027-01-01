import { monoCovers, monoText } from '../../look/mono'
import { lettersOf } from '../../model/letters'
import { isBrandType } from '../../look/brandType'
import type { WordFont } from '../../look/brandType'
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
export function displayText(label: string, font?: WordFont): string {
  // In the monospace font the white space inside a label is its columns (src/look/mono.ts).
  if (font === 'mono') return monoText(label)
  const text = label.trim()
  if (allBundled(text)) return text
  const visible = withoutInvisible(text).trim()
  return allBundled(visible) ? visible : text
}

/** True when drawing this (display) text takes more than the font that is bundled with the app, or than the font of the brand that is handed. */
export function needsSystemFont(text: string, font?: WordFont): boolean {
  if (isBrandType(font)) {
    for (const char of text) if (!WHITE_SPACE.test(char) && font.advance(char.codePointAt(0)!, false) === undefined) return true
    return false
  }
  return font === 'mono' ? !monoCovers(text) : !allBundled(text)
}

/* Laying such text out: the browser measures, these rules wrap. */

/** Measures the width of a run of text on one line. */
export type Measure = (text: string) => number

/** White space (but not the no-break space) and hyphens: where the scene's labels may break (see textFit.ts). */
const BREAK_AFTER = /[^\S\u00A0]|[-\u2010\u2012-\u2014]/

/**
 * The most letters of a word that stays whole. What is longer is no word of a language (an address, a made
 * text): it is cut between letters everywhere, so that one line of it does not make a drawing too wide to read.
 */
export const WHOLE_WORD_LETTERS = 60

/** A letter of a writing that puts no spaces between its words: Chinese, Japanese, Thai, Lao, Khmer, Burmese. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u
/** The first of those letters in Unicode: no letter before it is asked. */
const FIRST_UNSPACED = 0x0e00

/**
 * Whether the words of a text stay whole where one is wider than its line: such a word then stands in one piece
 * and its line runs wider than the room. They do unless the text holds a word of more than `WHOLE_WORD_LETTERS`
 * letters or a letter of a writing without spaces: that text is cut where a line ends. One answer for a whole
 * text, since the scene's text renderer takes one; a letter is a code point, and a word ends where a line may
 * break. The stage, its prediction (textFit.ts) and painted text (`wrapLines`) ask here.
 */
export function wordsStayWhole(text: string): boolean {
  let letters = 0
  for (const char of text) {
    if (WHITE_SPACE.test(char)) {
      letters = 0
      continue
    }
    if (++letters > WHOLE_WORD_LETTERS) return false
    if (char.codePointAt(0)! >= FIRST_UNSPACED && UNSPACED.test(char)) return false
    if (BREAK_AFTER.test(char)) letters = 0
  }
  return true
}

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

/** So many parts of a line are measured one after another; only in a longer line is the place where it ends searched. */
const WALKED_PARTS = 64

/**
 * How many of `parts` from `at` on still fit on a line that begins with `line`. Past `WALKED_PARTS` of them twice as
 * many are measured until they do not fit, and then halfway between: a line of thousands of words is measured some
 * eighty times, not once for every word. It ends where a walk ends, for no line is narrower than its beginning.
 * The words of a picture and of a 3D model (../../export) are broken by it too.
 */
export function partsThatFit(line: string, parts: readonly string[], at: number, fits: (line: string) => boolean): number {
  const left = parts.length - at
  let most = 0
  for (let walked = line; most < Math.min(WALKED_PARTS, left); most++) {
    walked += parts[at + most]
    if (!fits(walked)) return most
  }
  if (most === left) return most
  const fit = (count: number): boolean => fits(line + parts.slice(at, at + count).join(''))
  let tooMany = left + 1
  for (let more = most * 2; more < tooMany; more *= 2) {
    if (fit(more)) most = more
    else tooMany = more
  }
  while (tooMany - most > 1) {
    const halfway = (most + tooMany) >> 1
    if (fit(halfway)) most = halfway
    else tooMany = halfway
  }
  return most
}

/**
 * Wraps text at `maxWidth` by the rules of the scene's labels (textFit.ts): break after white space and
 * hyphens, keep a word that is wider than a whole line in one piece on a line of its own, or cut it where
 * the line ends in a text whose words do not stay whole (`wordsStayWhole`); ignore white space at the end of
 * a line. Line breaks in the text are kept.
 */
export function wrapLines(text: string, maxWidth: number, measure: Measure): string[] {
  const whole = wordsStayWhole(text)
  const fits = (line: string): boolean => measure(line.trimEnd()) <= maxWidth
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    const words = pieces(paragraph)
    for (let at = 0; at < words.length; at++) {
      const more = partsThatFit(line, words, at, fits)
      line += words.slice(at, at + more).join('')
      at += more
      if (at === words.length) break
      if (line.trimEnd() !== '') lines.push(line.trimEnd())
      line = words[at]
      if (whole) continue
      // A word wider than a whole line is cut where the line ends; a line holds one letter at the least.
      const letters = graphemes(words[at])
      for (let from = 0; from < letters.length; ) {
        if (from > 0) lines.push(line.trimEnd())
        const next = from + 1 + partsThatFit(letters[from], letters, from + 1, fits)
        line = letters.slice(from, next).join('')
        from = next
      }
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

/** The font the browser is asked for: that of a brand where one is handed, which stands upright, the label font for what it covers, the system's fonts for the rest. */
export function systemFont(pixels: number, bold: boolean, italic: boolean, font?: WordFont): string {
  const type = isBrandType(font) ? font : undefined
  return `${italic && !type ? 'italic ' : ''}${bold ? 700 : 500} ${pixels}px ${type ? `'${type.id}', ` : ''}${SYSTEM_FONT_FAMILY}`
}
