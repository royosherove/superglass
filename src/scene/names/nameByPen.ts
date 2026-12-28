import { CUBIC } from '../../freehand/line'
import { FREEHAND_NAME_LINES, nameByHand } from '../../freehand/on'
import { nameSeed, penWidth, penWords } from '../../freehand/penWords'
import { goesOn } from '../../freehand/pieces'
import { labelInks } from '../../look/labelInks'
import { hasLineUnderName } from '../../model/linkedDiagram'
import type { Color, NodeItem } from '../../model/types'
import { bundledAdvance } from '../nodes/fontMetrics'
import { displayText } from '../nodes/labelText'
import type { NameLoad } from '../nodes/nameLoad'
import { fontVariant, textLines } from '../nodes/textFit'
import { NAME_RIM } from './nameRules'

/*
 * The readable name of a shape in the letters of the pen: whether it is written so, which is the answer that the
 * name of the drawing itself gets (src/freehand/on.ts), and the strokes of it on a canvas. Its strokes are those
 * of that name, so nothing changes its form as the one gives way to the other.
 */

/** The name of a shape as the drawing itself draws it. */
export interface NameOfDrawing {
  node: NodeItem
  /** The size it is drawn at, in units of the drawing. */
  drawnAt: number
  /** The room that breaks its lines. */
  wrapAt: number
  ink: Color
  /** The colour that its words lie on. */
  ground: Color
  /** Whether the pen writes the words that lie beside it, where it is a bar of a Sankey (`SmallName.besideByPen`). */
  besideByPen?: boolean
}

/**
 * The seed text of the readable name of a shape where the pen writes it; undefined where it keeps the usual
 * letters. It is asked of the whole label at the size of the drawing, never of the readable words nor of their
 * size: so a name is by the pen at every zoom or at none. A bar of a Sankey draws no name: its readable name is by
 * the pen where the words beside it are.
 */
export function penSeedOfName({ plan, names }: NameLoad, { node, drawnAt, wrapAt, ink, ground, besideByPen }: NameOfDrawing): string | undefined {
  if (!plan) return undefined
  const { style, kind, id } = node
  if (besideByPen !== undefined) return besideByPen ? nameSeed(id) : undefined
  const words = displayText(node.label, style.font)
  if (!nameByHand(plan, names, { words, font: style.font, kind, line: hasLineUnderName(node), inks: labelInks(words, style, ink, ground) !== undefined, size: drawnAt })) return undefined
  // Fewer letters than the most lines cannot be broken into more: most names are not broken for this.
  const tooManyLines = words.length > FREEHAND_NAME_LINES && textLines(words, drawnAt, wrapAt, fontVariant(style.bold, style.italic)).length > FREEHAND_NAME_LINES
  return tooManyLines ? undefined : nameSeed(id)
}

/** A readable name for the pen: its seed text and its lines, where they stand on its canvas, and its colours. */
export interface PenNameSet {
  seed: string
  lines: readonly string[]
  size: number
  bold: boolean
  italic: boolean
  ink: string
  rim: string
  /** How wide the usual letters of each line are: the room of the line. */
  widths: readonly number[]
  /** The left end of a line of this width. */
  leftOf: (width: number) => number
  baseline: (index: number) => number
}

/**
 * Strokes the lines of a readable name on a canvas: all their curves as one path, first wide in the colour behind
 * the words, soft at its edge, as the rim of a printed name, and then by the pen in the ink. The pen counts up
 * from the base line and a canvas counts down.
 *
 * A line keeps to the room of its usual letters: a page draws some pairs of those closer (an A before a V), which
 * the pen does not, so a line that comes out wider is drawn that much narrower.
 *
 * False, with nothing drawn, where the pen does not lay the words: they are then printed, whole.
 */
export function strokePenName(context: CanvasRenderingContext2D, { seed, lines, widths, size, bold, italic, ink, rim, leftOf, baseline }: PenNameSet): boolean {
  const laid = penWords(lines, size, fontVariant(bold, italic), seed, bundledAdvance)
  if (!laid) return false
  context.beginPath()
  laid.forEach(({ cubics, width }, index) => {
    const narrower = widths[index] > 0 ? Math.min(1, widths[index] / width) : 1
    const left = leftOf(width * narrower)
    const base = baseline(index)
    for (let cubic = 0; cubic * CUBIC < cubics.length; cubic++) {
      const [x0, y0, x1, y1, x2, y2, x3, y3] = cubics.subarray(cubic * CUBIC, (cubic + 1) * CUBIC).map((value, at) => (at % 2 === 0 ? left + value * narrower : base - value))
      if (cubic === 0 || !goesOn(cubics, cubic)) context.moveTo(x0, y0)
      context.bezierCurveTo(x1, y1, x2, y2, x3, y3)
    }
  })
  const pen = penWidth(size, bold)
  context.lineJoin = 'round'
  context.lineCap = 'round'
  context.strokeStyle = rim
  context.shadowColor = rim
  context.shadowBlur = 1.5
  context.lineWidth = pen + NAME_RIM * 2 - 1.5
  context.stroke()
  context.shadowBlur = 0
  context.shadowColor = 'transparent'
  context.strokeStyle = ink
  context.lineWidth = pen
  context.stroke()
  return true
}
