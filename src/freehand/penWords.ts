import { FREEHAND } from './line'
import { PEN_LETTERS, type PenCut, type PenStroke, penInked, penJoined, penStretch, penStrokes, penWidth } from './penSigns'
import { chance, seedOf, within, type Next } from './seed'

/** The words of a name as the pen reads them and the width of the pen for a name of a size, for whoever breaks and strokes the lines that this pen lays. */
export { penJoined, penWidth }

/*
 * The pen for words: the lines of a name as strokes of the letters of the pen (penSigns.ts). Each sign stands in
 * the advance that the caller says for it and is drawn a little off its place, as a hand writes it. The lines
 * come as the caller broke them: nothing is wrapped here and no width of a room is read.
 *
 * What the hand does to a sign is chance by a seed: the seed text of the name, a bar, and the count of the inked
 * signs before it in the whole name. So a sign keeps its strokes at every drawing and at every size, and where
 * the same name is broken into other lines or holds more spaces.
 */

/** The seed text of a name, by the id of its shape or of its connector: the same text on the stage and in every saved file, so the name has the same strokes in each. */
export function nameSeed(id: string): string {
  return `${id}|name`
}

/** The advance of a sign in a cut, in thousandths of the size of the text; nothing for a sign that the usual letters do not draw. */
export type PenAdvance = (code: number, cut: PenCut) => number | undefined

/** One line of a name as the pen lays it, in the units that the size of the text is said in. */
export interface PenLine {
  /**
   * Its cubics, 8 numbers each (x0 y0 x1 y1 x2 y2 x3 y3): x from the left end of the line, y from its base line
   * and rising. Within a stroke a cubic begins where the one before it ends, to the bit.
   */
  cubics: Float64Array
  /** Its width: the sum of the advances of its signs. */
  width: number
  /** How many of its signs are inked. */
  inked: number
}

/** Where a sign stands on its line, in thousandths of the size: its left edge, its advance in its cut and in the regular cut, which the table is drawn in. */
interface Cell {
  left: number
  advance: number
  regular: number
}

type Point = readonly [number, number]

/** An advance that a sign can stand in: a finite number above nought. */
function isAdvance(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0
}

/** The point at a share of the way from one point to another. */
function towards(from: Point, to: Point, share: number): Point {
  return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]
}

/**
 * The strokes of one sign as cubics, appended. The hand takes two numbers for the sign (how far its base line is
 * off, how far it leans) and two for every point of its strokes, in the order of the table. A straight step is
 * the cubic along it, a curve of one bending point the cubic that is the same curve. `slant` is the lean of a
 * slanted cut, laid over the sign as the hand left it; `unit` turns thousandths into the units of the size.
 */
function laySign(strokes: readonly PenStroke[], next: Next, cell: Cell, slant: number, unit: number, out: number[]): void {
  const off = within(next, FREEHAND.penOff * PEN_LETTERS.units)
  const lean = within(next, FREEHAND.penLean)
  const push = FREEHAND.penPush * PEN_LETTERS.units
  const placed = (x: number, y: number): Point => {
    const across = within(next, push)
    const high = y + off + within(next, push - Math.abs(across))
    return [(cell.left + penStretch(x, cell.regular, cell.advance) + lean * y + across + slant * high) * unit, high * unit]
  }
  for (const stroke of strokes) {
    let from = placed(stroke.from[0], stroke.from[1])
    for (const step of stroke.steps) {
      const bend = step.length === 4 ? placed(step[0], step[1]) : null
      const to = step.length === 4 ? placed(step[2], step[3]) : placed(step[0], step[1])
      const first = bend ? towards(from, bend, 2 / 3) : towards(from, to, 1 / 3)
      const second = bend ? towards(to, bend, 2 / 3) : towards(from, to, 2 / 3)
      out.push(from[0], from[1], first[0], first[1], second[0], second[1], to[0], to[1])
      from = to
    }
  }
}

/**
 * The lines of a name as the pen lays them, one answer a line; a line without an inked sign has no cubic.
 * `size` is the size of the text, `cut` its cut, `seedText` what names the name (the same text gives the same
 * strokes), and `advanceOf` the widths of the usual letters, so that a pen name is as wide as a printed one. A letter
 * and the accent that comes after it as a sign of its own are laid as the one letter that they make.
 *
 * Null for a name that the pen does not lay, whole: a name with a sign that is neither a space nor a sign of the
 * table, with more inked signs than a name may have, or with a sign that has no advance; and for a size that is
 * no finite number above nought.
 */
export function penWords(said: readonly string[], size: number, cut: PenCut, seedText: string, advanceOf: PenAdvance): PenLine[] | null {
  const lines = said.map(penJoined)
  if (!Number.isFinite(size) || size <= 0 || penInked(lines) === null) return null
  const unit = size / PEN_LETTERS.units
  const slant = cut === 'italic' || cut === 'boldItalic' ? PEN_LETTERS.lean : 0
  const laid: PenLine[] = []
  let before = 0
  for (const line of lines) {
    const cubics: number[] = []
    let left = 0
    let inked = 0
    for (let at = 0; at < line.length; at++) {
      const code = line.charCodeAt(at)
      const advance = advanceOf(code, cut)
      if (!isAdvance(advance)) return null
      const strokes = penStrokes(code)
      if (strokes) {
        const regular = advanceOf(code, 'regular')
        if (!isAdvance(regular)) return null
        laySign(strokes, chance(seedOf(`${seedText}|${before + inked}`)), { left, advance, regular }, slant, unit, cubics)
        inked++
      }
      left += advance
    }
    before += inked
    laid.push({ cubics: Float64Array.from(cubics), width: left * unit, inked })
  }
  return laid
}
