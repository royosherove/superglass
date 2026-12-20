import { KINDS } from '../../model/defaults'
import { SHAPE_TEXT_SIZE } from '../../model/textSize'
import type { ShapeKind } from '../../model/types'

/** A width and a depth on the ground. */
export interface Size2 {
  width: number
  depth: number
}

/**
 * The figures of the rule of sizes. The stage draws a label at its own lines and never shrinks it to its shape, so
 * a shape that wears its label on its face grows for it, up to a most.
 */
export const LAID_SIZES = {
  /** A side grows in whole steps: two cells of the usual grid, so that the middle stays on it. */
  step: 40,
  /** The room of one letter along a line, and of one line, at the usual size of the text on shapes. */
  letter: 0.6 * SHAPE_TEXT_SIZE,
  line: 1.2 * SHAPE_TEXT_SIZE,
  /** The room beside the longest line, both sides together, and above and under the lines. */
  besideLine: 40,
  besideLines: 32,
  /** The most that a label makes of a side. */
  mostWidth: 480,
  mostDepth: 400,
} as const

/** As many letters as one line of the widest shape holds: a longer line counts as the lines it wraps to. */
export const LETTERS_ACROSS = Math.floor((LAID_SIZES.mostWidth - LAID_SIZES.besideLine) / LAID_SIZES.letter)

const steps = (value: number): number => Math.ceil(value / LAID_SIZES.step) * LAID_SIZES.step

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
    lines += Math.max(1, Math.ceil(line.length / LETTERS_ACROSS))
  }
  return {
    width: Math.max(width, Math.min(LAID_SIZES.mostWidth, steps(longest * LAID_SIZES.letter + LAID_SIZES.besideLine))),
    depth: Math.max(depth, Math.min(LAID_SIZES.mostDepth, steps(lines * LAID_SIZES.line + LAID_SIZES.besideLines))),
  }
}
