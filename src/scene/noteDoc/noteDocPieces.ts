import { MONO_ADVANCE } from '../../look/mono'
import type { ExplanationRun, ShapeFont } from '../../model/types'
import { bundledAdvance, estimatedAdvance, UNITS_PER_EM } from '../nodes/fontMetrics'
import type { FontVariant } from '../nodes/fontMetrics'
import { needsSystemFont } from '../nodes/labelText'
import { fontVariant, LINE_HEIGHT } from '../nodes/textFit'
import type { PageStyle } from './noteDocCut'
import type { NoteDocRow } from './noteDocRows'

/*
 * Strong, slanted and code words inside a line of a note's document: the row as pieces, each a text of one
 * face, set side by side by the advance tables of the fonts. Pure: no canvas and no scene.
 *
 * The tables hold for what the label font draws, so only a row that it covers whole is laid so. Such a row
 * takes its line breaks here, and its one text carries them: drawn as pieces or as one text, a word stands on
 * the same line and the row is as high. A text costs a frame what it costs whatever its length, so the pieces
 * of the whole stage are counted (`sharedPieces`), and a page that gets none draws a text a row.
 */

/** The most texts that pieces make on the whole stage. */
export const PIECES_ON_STAGE = 300
/** The most texts that the pieces of one note make. */
export const PIECES_A_NOTE = 40

/** How large code is set inside a line, in sizes of the words about it: the monospace font draws its letters larger than the label font. */
export const CODE_SCALE = 0.9
/**
 * How far under the top of its line the baseline of a text stands, in sizes of the text, as the text renderer
 * sets a line: half the height of the line and half of what the font's ascender is more than its descender
 * (800 of the 1000 units of the label font, 1064 of the 2048 of the monospace font).
 */
const LABEL_BASELINE = (LINE_HEIGHT + 800 / 1000) / 2
const MONO_BASELINE = (LINE_HEIGHT + 1064 / 2048) / 2
/** How far code is set under the top of its line, in sizes of the words about it: its baseline is theirs. */
const CODE_DROP = LABEL_BASELINE - CODE_SCALE * MONO_BASELINE

/** Where a word ends and where a line may break after a character, as the text of a label is laid (`textFit.ts`). */
const WHITE_SPACE = /[^\S\u00A0]/
const BREAK_AFTER = /[^\S\u00A0]|[-\u007C\u00AD\u2010\u2012-\u2014\u2027\u2056\u2E17\u2E40]/

/** How words are drawn: the cut of the font and the font. */
interface Face {
  bold: boolean
  italic: boolean
  font: ShapeFont | undefined
}

/** One text of a row that is laid as pieces: neighbouring words of one face on one line. */
export interface NotePiece extends Face {
  text: string
  /** How far from the left of the page it begins, in sizes of the row's text. */
  x: number
  /** Which line of the row it stands on, the first being 0. */
  line: number
  /** How large it is set, in sizes of the row's text. */
  size: number
  /** How far under the top of its line it is set, in sizes of the row's text. */
  drop: number
}

/** A row as a page sets it: with its pieces where it is laid as pieces. */
export interface SetRow extends NoteDocRow {
  pieces?: readonly NotePiece[]
}

interface Letter {
  char: string
  face: Face
  /** How wide the letter is in its own face, in sizes of the text. */
  own: number
  /** The room it takes on a line: what its own face or the row's face asks, whichever is more. */
  room: number
}

/** The monospace font has no slanted cut: words in it stand upright. */
const variantOf = (face: Face): FontVariant => fontVariant(face.bold, face.italic && face.font !== 'mono')
const sameFace = (a: Face, b: Face): boolean => a.font === b.font && variantOf(a) === variantOf(b)

/** How wide a letter is in sizes of the row's text. Words in the monospace font are code here: a note in that font has no pieces. */
function advance(char: string, face: Face): number {
  const code = char.codePointAt(0) ?? 32
  if (code < 32) return 0
  if (face.font === 'mono') return MONO_ADVANCE * CODE_SCALE
  return (bundledAdvance(code, variantOf(face)) ?? estimatedAdvance(code)) / UNITS_PER_EM
}

/** The letters of a row's runs, each in the face of its run on the ground of the row's own. */
function lettersOf(runs: readonly ExplanationRun[], ground: Face): Letter[] {
  return runs.flatMap((run) => {
    const marked: Face = { bold: ground.bold || run.strong === true, italic: ground.italic || run.em === true, font: run.code ? 'mono' : ground.font }
    const face = sameFace(marked, ground) ? ground : marked
    return Array.from(run.text, (char) => {
      const own = advance(char, face)
      return { char, face, own, room: Math.max(own, advance(char, ground)) }
    })
  })
}

/**
 * The letters as lines no wider than `width` sizes of the text, broken as a label is: after white space and
 * hyphens, and a word that is wider than the page where the line ends. White space never opens a line.
 */
function linesOf(letters: readonly Letter[], width: number): Letter[][] {
  const lines: Letter[][] = []
  let line: Letter[] = []
  let pen = 0
  /** How many letters of the line stand before the last place where it may break. */
  let breakAt = 0
  const close = (kept: number): void => {
    lines.push(line.slice(0, kept))
    line = line.slice(kept)
    pen = line.reduce((sum, letter) => sum + letter.room, 0)
    breakAt = 0
  }
  for (const letter of letters) {
    if (letter.char === '\n') {
      close(line.length)
      continue
    }
    if (!WHITE_SPACE.test(letter.char)) while (line.length > 0 && pen + letter.room > width) close(breakAt > 0 ? breakAt : line.length)
    line.push(letter)
    pen += letter.room
    if (BREAK_AFTER.test(letter.char)) breakAt = line.length
  }
  lines.push(line)
  return lines
}

const textOf = (letters: readonly Letter[]): string => letters.map((letter) => letter.char).join('')

/** The pieces of one line: its neighbouring letters of one face, each piece from its first letter that is no white space to its last. */
function piecesOfLine(letters: readonly Letter[], line: number): NotePiece[] {
  const pieces: NotePiece[] = []
  let x = 0
  let open: { face: Face; text: string; x: number } | null = null
  const close = (): void => {
    if (open) pieces.push({ ...open.face, text: open.text.trimEnd(), x: open.x, line, ...(open.face.font === 'mono' ? { size: CODE_SCALE, drop: CODE_DROP } : { size: 1, drop: 0 }) })
    open = null
  }
  for (const letter of letters) {
    if (open && letter.face !== open.face) close()
    if (open) open.text += letter.char
    else if (!WHITE_SPACE.test(letter.char)) open = { face: letter.face, text: letter.char, x }
    x += letter.own
  }
  close()
  return pieces
}

/**
 * `row` as a page `width` wide sets it. A row whose runs are of more than one face, all drawn by the label
 * font, has its line breaks in its text and its pieces beside it. Every other row is as it is: one text, as
 * the page lays it. Words in the monospace font are their columns and are never laid as pieces.
 */
export function rowInPieces(row: NoteDocRow, style: PageStyle, width: number): SetRow {
  const { runs, ...plain } = row
  if (runs === undefined) return row
  if (style.font === 'mono') return plain
  const ground: Face = { bold: row.bold || style.bold, italic: style.italic, font: style.font }
  const letters = lettersOf(runs, ground)
  // The label font draws the row whole, as its one text is drawn, and the monospace font every letter of its code.
  const drawn = !needsSystemFont(row.text, style.font) && letters.every((letter) => !needsSystemFont(letter.char, letter.face.font))
  if (!drawn || letters.every((letter) => letter.face === ground)) return plain
  const lines = linesOf(letters, width / (style.fontSize * row.scale))
  return { ...plain, text: lines.map((line) => textOf(line).trimEnd()).join('\n'), pieces: lines.flatMap(piecesOfLine) }
}

/**
 * Which rows of a page are laid as pieces, by how many pieces each has (none for a row that is one text): its
 * rows from the top while their pieces together are no more than `most`.
 */
export function inPieces(counts: readonly number[], most: number): boolean[] {
  let left = most
  return counts.map((count) => {
    if (count === 0) return false
    const fits = count <= left
    left = fits ? left - count : 0
    return fits
  })
}

/** What a page asks of the stage's count of pieces. */
export interface PieceClaim {
  /** How many pieces each of its rows has, down the page. */
  counts: readonly number[]
  /** The note is in the person's hand: it comes before every other. */
  inHand: boolean
  /** How far the page is from the reader: a nearer page comes before a farther one. */
  far: number
}

const piecesMade = (counts: readonly number[], most: number): number => inPieces(counts, most).reduce((sum, made, at) => (made ? sum + counts[at] : sum), 0)

/** How many texts the pieces of each page may make: the note in hand first, then the nearest, under the two counts. */
export function sharedPieces<Page>(claims: Iterable<readonly [Page, PieceClaim]>): Map<Page, number> {
  const shares = new Map<Page, number>()
  let left = PIECES_ON_STAGE
  for (const [page, claim] of [...claims].sort(([, a], [, b]) => Number(b.inHand) - Number(a.inHand) || a.far - b.far)) {
    const made = piecesMade(claim.counts, Math.min(PIECES_A_NOTE, left))
    shares.set(page, made)
    left -= made
  }
  return shares
}

const sameClaim = (a: PieceClaim | undefined, b: PieceClaim | null): boolean =>
  a === undefined || b === null ? a === undefined && b === null : a.inHand === b.inHand && a.far === b.far && a.counts.length === b.counts.length && a.counts.every((count, at) => count === b.counts[at])

/** The stage's count of pieces: the pages say what they ask as they are drawn, and each is told its share. */
export interface PieceShares<Page> {
  /**
   * What `page` asks now, or null where it asks for nothing: said once a frame. True where that differs from what
   * it asked before. The shares are made anew when a page asks a second time, of what was asked until then: once
   * a frame, of the frame before.
   */
  claim: (page: Page, claim: PieceClaim | null) => boolean
  /** `page` is gone or has other rows: it asks for nothing until it says what it asks again. */
  release: (page: Page) => void
  /** How many texts the pieces of `page` may make. */
  shareOf: (page: Page) => number
}

export function pieceShares<Page>(): PieceShares<Page> {
  const claims = new Map<Page, PieceClaim>()
  const asked = new Set<Page>()
  let shares = new Map<Page, number>()
  let stale = false
  return {
    claim(page, claim) {
      if (asked.has(page)) {
        asked.clear()
        if (stale) shares = sharedPieces(claims)
        stale = false
      }
      asked.add(page)
      if (sameClaim(claims.get(page), claim)) return false
      if (claim) claims.set(page, claim)
      else claims.delete(page)
      stale = true
      return true
    },
    release(page) {
      stale ||= claims.delete(page)
    },
    shareOf: (page) => shares.get(page) ?? 0,
  }
}
