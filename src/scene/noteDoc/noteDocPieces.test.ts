import { describe, expect, it } from 'vitest'
import { blocksOfMarks } from '../../model/explanationMarks'
import { AS_NOTE } from '../../model/explanationRead'
import { MONO_ADVANCE } from '../../look/mono'
import type { ExplanationRun } from '../../model/types'
import { fontVariant, layoutText, LINE_HEIGHT } from '../nodes/textFit'
import type { PageStyle } from './noteDocCut'
import { CODE_SCALE, inPieces, PIECES_A_NOTE, PIECES_ON_STAGE, pieceShares, rowInPieces, sharedPieces } from './noteDocPieces'
import type { NotePiece, PieceClaim } from './noteDocPieces'
import { noteDocRows } from './noteDocRows'
import type { NoteDocRow } from './noteDocRows'

const PLAIN: PageStyle = { fontSize: 14, bold: false, italic: false }
const WIDTHS = [60, 90, 126, 200, 333]
const SAMPLE =
  'The intake desk takes every request, well-formed or not, and hands it to the **planner of the week** who cuts it into *small steps* and runs `plan --dry` before anything supercalifragilistic is promised to anyone.'

/** The rows of a text typed as Markdown, as a page `width` wide sets them. */
const set = (typed: string, width: number, style = PLAIN) => noteDocRows(blocksOfMarks(typed, [], AS_NOTE).blocks, style.font).map((row) => rowInPieces(row, style, width))
const one = (typed: string, width = 400, style = PLAIN) => set(typed, width, style)[0]
const row = (runs: readonly ExplanationRun[]): NoteDocRow => ({ text: runs.map((run) => run.text).join(''), scale: 1, bold: false, runs })

/** How wide the tables say a piece is, in sizes of its text. */
const across = (piece: NotePiece): number => layoutText(piece.text, piece.size, Infinity, fontVariant(piece.bold, piece.italic), piece.font).width
const linesAt = (text: string, width: number, style = PLAIN): number => layoutText(text, style.fontSize, width, fontVariant(style.bold, style.italic), style.font).lines

describe('a row of a note as pieces', () => {
  it('leaves a row with no mark as it is: the one text of today', () => {
    const plain = noteDocRows(blocksOfMarks('Words with no mark at all.', [], AS_NOTE).blocks)[0]
    expect(rowInPieces(plain, PLAIN, 60)).toBe(plain)
    expect(plain.runs).toBeUndefined()
  })

  it('makes a piece of the neighbouring words of one face, each in its cut: strong bold, emphasis slanted, code in the monospace font', () => {
    const { text, pieces } = one('Ship the **first** cut *today* with `npm test`.')
    expect(text).toBe('Ship the first cut today with npm test.')
    expect(pieces?.map((piece) => [piece.text, piece.bold, piece.italic, piece.font])).toEqual([
      ['Ship the', false, false, undefined],
      ['first', true, false, undefined],
      ['cut', false, false, undefined],
      ['today', false, true, undefined],
      ['with', false, false, undefined],
      ['npm test', false, false, 'mono'],
      ['.', false, false, undefined],
    ])
  })

  it('sets code a little smaller than the words about it and lower in its line, so that its baseline is theirs', () => {
    const { pieces } = one('Run `npm test` now.')
    expect(pieces?.map((piece) => piece.size)).toEqual([1, CODE_SCALE, 1])
    // The baseline of the label font is one size under the top of a line; that of the monospace font 0.8598 of its own.
    const baseline = (piece: NotePiece): number => piece.drop + (piece.font === 'mono' ? (piece.size * (LINE_HEIGHT + 1064 / 2048)) / 2 : 1)
    for (const piece of pieces ?? []) expect(baseline(piece)).toBeCloseTo(1)
    expect(pieces?.[1].drop).toBeGreaterThan(0.2)
    // Eight letters of code, each the one advance of the font at the size of code, then a blank of the label font.
    const after = (pieces?.[2].x ?? 0) - (pieces?.[1].x ?? 0) - 8 * MONO_ADVANCE * CODE_SCALE
    expect(after).toBeGreaterThan(0.1)
    expect(after).toBeLessThan(0.4)
  })

  it('joins a run that has no mark of its own to its neighbour: a link and the words after it are one piece', () => {
    const { pieces } = one('See [the plan](https://example.com/plan) for **more** of it.')
    expect(pieces?.map((piece) => piece.text)).toEqual(['See the plan (example.com) for', 'more', 'of it.'])
  })

  it('sets every piece where the tables of the fonts end the words before it on its line', () => {
    const { pieces } = one('Ship the **first** cut.')
    const before = (words: string, bold: boolean): number => layoutText(`${words}|`, 1, Infinity, fontVariant(bold, false)).width - layoutText('|', 1, Infinity, fontVariant(bold, false)).width
    expect(pieces?.map((piece) => piece.line)).toEqual([0, 0, 0])
    expect(pieces?.[0].x).toBe(0)
    expect(pieces?.[1].x).toBeCloseTo(before('Ship the ', false))
    expect(pieces?.[2].x).toBeCloseTo(before('Ship the ', false) + before('first ', true) - before(' ', true) + before(' ', false))
  })

  it('breaks the lines of a row whose marked letters are as wide as plain ones exactly as the one text of today breaks', () => {
    // White space is as wide slanted as upright: a row that is marked in one blank alone has the widths of a row with no mark.
    const words = SAMPLE.replace(/[*`]/g, '').split(' ')
    const marked = row(words.flatMap((word, at) => (at === 0 ? [{ text: word }] : [{ text: ' ', em: true as const }, { text: word }])))
    for (const width of WIDTHS) {
      const laid = rowInPieces(marked, PLAIN, width)
      expect(laid.pieces).toBeDefined()
      // Where every word has room on a line the count of lines is that of the one text; a word without room is cut by the page itself.
      if (layoutText(marked.text, PLAIN.fontSize, width, 'regular').wideWords === 0) expect(laid.text.split('\n')).toHaveLength(linesAt(marked.text, width))
      expect(laid.text.replace(/\s/g, '')).toBe(marked.text.replace(/\s/g, ''))
    }
  })

  it('lays no piece outside the page, and its one text stands on the same lines: no line of it breaks again', () => {
    for (const width of WIDTHS) {
      const { text, pieces } = one(SAMPLE, width)
      const lines = text.split('\n')
      expect(linesAt(text, width)).toBe(lines.length)
      expect(pieces?.length).toBeGreaterThan(3)
      for (const piece of pieces ?? []) {
        expect(piece.x).toBeGreaterThanOrEqual(0)
        expect((piece.x + across(piece)) * PLAIN.fontSize).toBeLessThanOrEqual(width + 1e-6)
        expect(lines[piece.line]).toContain(piece.text)
      }
      expect(Math.max(...(pieces ?? []).map((piece) => piece.line))).toBe(lines.length - 1)
      // As high as the row of one text: its lines, each a line of a label high.
      expect(layoutText(text, PLAIN.fontSize, width, 'regular').height).toBeCloseTo(lines.length * LINE_HEIGHT * PLAIN.fontSize)
    }
  })

  it('cuts a word that is wider than the page where the line ends, as the page does', () => {
    const { text, pieces } = one(`**${'W'.repeat(30)}** end`, 70)
    expect(text.split('\n').length).toBeGreaterThan(2)
    expect(text.replace(/\s/g, '')).toBe(`${'W'.repeat(30)}end`)
    for (const piece of pieces ?? []) expect((piece.x + across(piece)) * PLAIN.fontSize).toBeLessThanOrEqual(70 + 1e-6)
  })

  it('keeps the items of a list one a line, each after its dot, with the strong words of an item as a piece', () => {
    const { text, pieces } = one('- one **two**\n- three')
    expect(text.split('\n')).toHaveLength(2)
    expect(pieces?.map((piece) => [piece.text, piece.line, piece.bold])).toEqual([
      [`${String.fromCodePoint(0x2022)} one`, 0, false],
      ['two', 0, true],
      [`${String.fromCodePoint(0x2022)} three`, 1, false],
    ])
  })

  it('leaves a row that the label font does not draw whole as one text with its words as they are: Hebrew, Greek, an arrow, an emoji', () => {
    const hebrew = String.fromCodePoint(0x5e9, 0x5dc, 0x5d5, 0x5dd)
    const greek = String.fromCodePoint(0x3b1, 0x3b2, 0x3b3)
    const arrow = String.fromCodePoint(0x2192)
    const emoji = String.fromCodePoint(0x1f600)
    for (const strange of [hebrew, greek, arrow, emoji]) {
      const laid = one(`A **strong** word and ${strange} beside it, on a line that is long enough to break.`, 90)
      expect(laid.pieces).toBeUndefined()
      expect(laid.runs).toBeUndefined()
      expect(laid.text).toBe(`A strong word and ${strange} beside it, on a line that is long enough to break.`)
    }
    expect(one(`Run \`a ${arrow} b\` now.`).pieces).toBeUndefined()
  })

  it('makes no pieces where a mark changes nothing: strong words in a heading or in a bold note, and any mark in a monospace note', () => {
    expect(one('# A **strong** heading').pieces).toBeUndefined()
    expect(one('A **strong** word.', 400, { ...PLAIN, bold: true }).pieces).toBeUndefined()
    expect(one('A **strong** word and `code`.', 400, { ...PLAIN, font: 'mono' }).pieces).toBeUndefined()
    expect(one('# A *slanted* heading').pieces?.map((piece) => [piece.text, piece.bold, piece.italic])).toEqual([
      ['A', true, false],
      ['slanted', true, true],
      ['heading', true, false],
    ])
  })
})

describe('the count of pieces', () => {
  const claim = (counts: readonly number[], far: number, inHand = false): PieceClaim => ({ counts, inHand, far })

  it('lays the rows of a page as pieces from the top while their pieces together are within the count', () => {
    expect(inPieces([3, 0, 5, 40, 2], 40)).toEqual([true, false, true, false, false])
    expect(inPieces([3, 0, 5], 8)).toEqual([true, false, true])
    expect(inPieces([3, 5], 0)).toEqual([false, false])
  })

  it('gives a note forty at the most and the stage three hundred, the nearest pages first', () => {
    expect([PIECES_A_NOTE, PIECES_ON_STAGE]).toEqual([40, 300])
    const pages = Array.from({ length: 20 }, (_, at) => [at, claim([10, 10, 10, 10, 10], 20 - at)] as const)
    const shares = sharedPieces(pages)
    expect([...shares.values()].reduce((sum, share) => sum + share, 0)).toBe(300)
    // The nearest seven have forty each, the eighth what is left in whole rows, every other none.
    expect(pages.map(([page]) => shares.get(page))).toEqual([...Array.from({ length: 12 }, () => 0), 20, ...Array.from({ length: 7 }, () => 40)])
  })

  it('gives the note in hand its pieces before a nearer page', () => {
    const shares = sharedPieces([...Array.from({ length: 8 }, (_, at) => [`near ${at}`, claim([40], at)] as const), ['in hand', claim([30], 900, true)] as const])
    expect(shares.get('in hand')).toBe(30)
    expect([...shares.values()].reduce((sum, share) => sum + share, 0)).toBe(270)
    expect(shares.get('near 6')).toBe(0)
  })

  it('makes the shares anew once a round of asking, of what was asked in the round before', () => {
    const shares = pieceShares<string>()
    expect(shares.claim('a', claim([4], 1))).toBe(true)
    expect(shares.claim('b', claim([6], 2))).toBe(true)
    expect([shares.shareOf('a'), shares.shareOf('b')]).toEqual([0, 0])
    // The second round: the first page that asks again begins it; the same claims change nothing.
    expect(shares.claim('a', claim([4], 1))).toBe(false)
    expect([shares.shareOf('a'), shares.shareOf('b')]).toEqual([4, 6])
    expect(shares.claim('b', claim([6], 2))).toBe(false)
    // A page that asks for more is told so a round later, not in the round in which it asks.
    expect(shares.claim('a', claim([4, 5], 1))).toBe(true)
    expect(shares.shareOf('a')).toBe(4)
    expect(shares.claim('b', claim([6], 2))).toBe(false)
    expect(shares.claim('a', claim([4, 5], 1))).toBe(false)
    expect([shares.shareOf('a'), shares.shareOf('b')]).toEqual([9, 6])
    // A page that is gone has none from the next round on, and one that asks for nothing neither.
    shares.release('a')
    expect(shares.claim('b', null)).toBe(true)
    expect(shares.claim('b', null)).toBe(false)
    expect([shares.shareOf('a'), shares.shareOf('b')]).toEqual([0, 0])
  })

  it('gives back the pieces of the pages that go after a frame in which another page moved', () => {
    const shares = pieceShares<string>()
    const gone = Array.from({ length: 8 }, (_, page) => `goes ${page}`)
    const frame = (living: readonly string[], far: number): void => {
      for (const page of living) shares.claim(page, claim([PIECES_A_NOTE], 1))
      shares.claim('stays', claim([PIECES_A_NOTE], far))
    }
    frame(gone, 2)
    frame(gone, 2)
    expect(shares.shareOf('stays')).toBe(0)
    frame(gone, 3)
    for (const page of gone) shares.release(page)
    frame([], 3)
    frame([], 3)
    expect(shares.shareOf('stays')).toBe(PIECES_A_NOTE)
  })
})
