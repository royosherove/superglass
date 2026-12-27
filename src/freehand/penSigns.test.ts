import { describe, expect, it } from 'vitest'
import { ASCII_ADVANCES, bundledAdvance, type FontVariant } from '../scene/nodes/fontMetrics'
import { FREEHAND } from './line'
import { PEN_LETTERS, PEN_SIGNS, type PenCut, type PenStroke, penInked, penSteps, penStretch, penStrokes, penStrokesRead, penWidth } from './penSigns'

/** The cuts of the table of widths: the letters of the pen name the same four. */
const CUTS: readonly PenCut[] = Object.keys(ASCII_ADVANCES) as FontVariant[]

const between = (first: string, last: string): number[] =>
  Array.from({ length: last.charCodeAt(0) - first.charCodeAt(0) + 1 }, (_, index) => first.charCodeAt(0) + index)

/** The signs that are drawn: the 94 inked signs of ASCII, from the exclamation mark to the tilde. */
const DRAWN = between('!', '~')

const strokesOf = (code: number): PenStroke[] => penStrokes(code) ?? []

/** Every point of a stroke, the points that bend a curve among them. */
function pointsOf(stroke: PenStroke): [number, number][] {
  const points: [number, number][] = [[stroke.from[0], stroke.from[1]]]
  for (const step of stroke.steps) for (let at = 0; at < step.length; at += 2) points.push([step[at], step[at + 1]])
  return points
}

/** The room of a text over and under its base line, so that two lines of a name never touch. */
const HEIGHTS = { under: -250, over: 800 } as const

/** How far a point of a sign may stand beside its cell and past the heights of a line once the hand has moved it, as shares of the size. */
const BEYOND = { aside: 0.12, heights: 0.06 } as const

/** The most that the hand moves a point of the table across: by its lean at the height of the point, and by its push. */
const handAcross = (y: number): number => FREEHAND.penLean * Math.abs(y) + FREEHAND.penPush * PEN_LETTERS.units

/** The most that the hand moves a point of the table up or down: by the offset of its sign, and by its push. */
const HAND_UP = (FREEHAND.penOff + FREEHAND.penPush) * PEN_LETTERS.units

/** The points of strokes that the hand can move further beside the cell of a sign in a cut, or further past the heights of a line, than a point may stand. */
function outsideCell(strokes: readonly PenStroke[], code: number, cut: PenCut): string[] {
  const regular = bundledAdvance(code, 'regular') ?? 0
  const advance = bundledAdvance(code, cut) ?? 0
  const past = BEYOND.heights * PEN_LETTERS.units
  return strokes
    .flatMap(pointsOf)
    .filter(([x, y]) => {
      const stretched = penStretch(x, regular, advance)
      const room = BEYOND.aside * PEN_LETTERS.units - handAcross(y)
      return stretched < -room || stretched > advance + room || y - HAND_UP < HEIGHTS.under - past || y + HAND_UP > HEIGHTS.over + past
    })
    .map(([x, y]) => `${String.fromCharCode(code)} ${cut} ${x} ${y}`)
}

/** What a sign weighs: its strokes, its straight lines, its curves, and its straight pieces in the two reckonings. */
function weightOf(code: number) {
  const steps = strokesOf(code).flatMap((stroke) => stroke.steps)
  const lines = steps.filter((step) => step.length === 2).length
  const curves = steps.length - lines
  return {
    code,
    strokes: strokesOf(code).length,
    lines,
    curves,
    /** As a line of the pen is cut today: a line is one piece, a curve as many as the look of the pen says. */
    pieces: lines + curves * FREEHAND.pieces,
    /** With every line cut as a curve is. */
    piecesAsCurves: (lines + curves) * FREEHAND.pieces,
  }
}

const sum = (numbers: readonly number[]): number => numbers.reduce((total, n) => total + n, 0)

describe('the letters of the pen', () => {
  it('holds the 94 inked signs of ASCII, each by its number, and no other key', () => {
    expect(Object.keys(PEN_SIGNS).map(Number)).toEqual(DRAWN)
    expect(penStrokes(32)).toBeNull()
    expect(penStrokes(127)).toBeNull()
    expect(DRAWN).toHaveLength(94)
  })

  it('writes every sign as one to four strokes of M, L and Q with whole numbers on the grid of ten', () => {
    expect(DRAWN.filter((code) => penStrokes(code) === null).map((code) => String.fromCharCode(code))).toEqual([])
  })

  it('reads no text with a fifth stroke, a number off the grid, another letter or a stroke without a step', () => {
    expect(penStrokesRead('M 0 0 L 10 10')).toEqual([{ from: [0, 0], steps: [[10, 10]] }])
    expect(penStrokesRead('M 0 0 Q 10 20 30 -40')).toEqual([{ from: [0, 0], steps: [[10, 20, 30, -40]] }])
    expect(penStrokesRead('M 0 0 L 10 10 M 0 0 L 10 10 M 0 0 L 10 10 M 0 0 L 10 10')).not.toBeNull()
    expect(penStrokesRead('M 0 0 L 10 10 M 0 0 L 10 10 M 0 0 L 10 10 M 0 0 L 10 10 M 0 0 L 10 10')).toBeNull()
    for (const text of ['M 0 0 L 10 15', 'M 0 0 L 10 1.5', 'M 0 0 L 10 010', 'M 0 0 L 10 -0', 'M 0 0 C 10 10 20 20 30 30', 'M 0 0 l 10 10', 'M 0 0', 'L 10 10', 'M 0 0 L 10', '', 'M 0 0 L 10 10 ', 'M 0 0  L 10 10']) {
      expect(penStrokesRead(text), text).toBeNull()
    }
  })

  it('names the four cuts of the table of widths', () => {
    expect(CUTS).toEqual(['regular', 'bold', 'italic', 'boldItalic'])
  })

  it('keeps every point of every sign, in all four cuts and however the hand moves it, within 0.12 of the size beside its cell and 0.06 past the heights of a line', () => {
    expect(BEYOND).toEqual({ aside: 0.12, heights: 0.06 })
    expect(CUTS.flatMap((cut) => DRAWN.flatMap((code) => outsideCell(strokesOf(code), code, cut)))).toEqual([])
  })

  it('finds a point that stands out of its cell or out of the heights', () => {
    const small = 'l'.charCodeAt(0)
    expect(outsideCell(penStrokesRead('M 60 0 L 60 500') ?? [], small, 'regular')).toEqual([])
    expect(outsideCell(penStrokesRead('M -100 0 L -50 500') ?? [], small, 'regular')).toEqual(['l regular -100 0'])
    expect(outsideCell(penStrokesRead('M 100 0 Q 280 500 100 500') ?? [], small, 'regular')).toEqual(['l regular 280 500'])
    expect(outsideCell(penStrokesRead('M 100 -240 L 100 790') ?? [], small, 'italic')).toEqual([])
    expect(outsideCell(penStrokesRead('M 100 -250 L 100 800') ?? [], small, 'italic')).toEqual(['l italic 100 -250', 'l italic 100 800'])
  })

  it('stretches an x by the advance of its cut over the regular one, and draws a bold name with a wider pen', () => {
    expect(penStretch(100, 500, 550)).toBe(110)
    expect(penStretch(100, 500, 500)).toBe(100)
    expect(penWidth(100, false)).toBeCloseTo(9.5, 9)
    expect(penWidth(100, true)).toBeCloseTo(13.8, 9)
  })

  it('weighs what its signs weigh: the strokes, the lines, the curves and the straight pieces in both reckonings', () => {
    const weights = DRAWN.map(weightOf)
    expect({
      signs: weights.length,
      strokes: sum(weights.map((weight) => weight.strokes)),
      lines: sum(weights.map((weight) => weight.lines)),
      curves: sum(weights.map((weight) => weight.curves)),
      pieces: sum(weights.map((weight) => weight.pieces)),
      mostPieces: Math.max(...weights.map((weight) => weight.pieces)),
      piecesAsCurves: sum(weights.map((weight) => weight.piecesAsCurves)),
      mostPiecesAsCurves: Math.max(...weights.map((weight) => weight.piecesAsCurves)),
    }).toEqual({ signs: 94, strokes: 152, lines: 166, curves: 178, pieces: 1234, mostPieces: 55, piecesAsCurves: 2064, mostPiecesAsCurves: 60 })
  })

  it('says how many steps the strokes of a sign have: 344 in the 94 signs, and none for a sign that the table lacks', () => {
    expect(sum(DRAWN.map(penSteps))).toBe(344)
    expect(DRAWN.filter((code) => penSteps(code) !== weightOf(code).lines + weightOf(code).curves)).toEqual([])
    expect([32, 10, 127, 233, -1, 0.5, Number.NaN].map(penSteps)).toEqual([0, 0, 0, 0, 0, 0, 0])
  })

  it('counts the inked signs of a name, and none for a name with a sign that the table lacks or with more signs than a name may have', () => {
    expect(penInked(['Oven 3', '', ' no. 4 '])).toBe(9)
    expect(penInked([])).toBe(0)
    expect(penInked(['a'.repeat(PEN_LETTERS.signs)])).toBe(PEN_LETTERS.signs)
    expect(penInked(['a'.repeat(PEN_LETTERS.signs - 1), ' a', 'a'])).toBeNull()
    for (const code of [9, 10, 127, 160, 233, 1488]) expect(penInked([`Oven${String.fromCharCode(code)}`]), String(code)).toBeNull()
  })
})
