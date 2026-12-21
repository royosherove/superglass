import { KINDS } from '../../model/defaults'
import { SHAPE_TEXT_SIZE } from '../../model/textSize'
import type { ShapeKind } from '../../model/types'
import { PLANTUML_LIMITS } from '../plantuml/limits'

/** A width and a depth on the ground. */
export interface Size2 {
  width: number
  depth: number
}

/**
 * The figures of a side. The stage wraps a label at the room of its face and draws the words smaller where their
 * lines are deeper than that room, so a shape that wears its label on its face grows for it, up to a most.
 */
const SIDES = {
  /** A side grows in whole steps: two cells of the usual grid, so that the middle stays on it. */
  step: 40,
  /** The room of one letter along a line, and of one line, at the usual size of the text on shapes. */
  letter: 0.6 * SHAPE_TEXT_SIZE,
  line: 1.2 * SHAPE_TEXT_SIZE,
  /** The room beside the longest line, both sides together, and above and under the lines. */
  besideLine: 40,
  besideLines: 32,
  /** The most that a label makes of the width. */
  mostWidth: 480,
} as const

/** As many letters as one line of the widest shape holds: a longer line counts as the lines it wraps to. */
export const LETTERS_ACROSS = Math.floor((SIDES.mostWidth - SIDES.besideLine) / SIDES.letter)

const steps = (value: number): number => Math.ceil(value / SIDES.step) * SIDES.step
const linesOf = (letters: number): number => Math.max(1, Math.ceil(letters / LETTERS_ACROSS))
const depthFor = (lines: number): number => steps(lines * SIDES.line + SIDES.besideLines)

/** The figures of the rule of sizes. */
export const LAID_SIZES = {
  ...SIDES,
  /** The most that a label makes of the depth: what the largest label that a reader of boxes keeps asks, a name over its lines. */
  mostDepth: depthFor(1 + PLANTUML_LIMITS.memberLines * linesOf(PLANTUML_LIMITS.memberCharacters)),
} as const

/**
 * The size of a shape of a drawing that is laid out here: the usual size of its kind, wider for the longest line
 * of its label and deeper for its lines where the kind wears the label on its face. A kind that draws its label
 * beside it keeps its usual size. `least`: a size that the shape is never smaller than, over the usual one of its
 * kind: the one that its concept says.
 */
export function laidSize(kind: ShapeKind, label: string, least?: Partial<Size2>): Size2 {
  const { width, depth } = { ...KINDS[kind].size, ...least }
  if (KINDS[kind].labelPlacement !== 'face' || label === '') return { width, depth }
  let longest = 0
  let lines = 0
  for (const line of label.split('\n')) {
    longest = Math.max(longest, Math.min(line.length, LETTERS_ACROSS))
    lines += linesOf(line.length)
  }
  return {
    width: Math.max(width, Math.min(LAID_SIZES.mostWidth, steps(longest * LAID_SIZES.letter + LAID_SIZES.besideLine))),
    depth: Math.max(depth, Math.min(LAID_SIZES.mostDepth, depthFor(lines))),
  }
}
