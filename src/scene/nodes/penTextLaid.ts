import { FREEHAND_NAME_LINES, nameLong } from '../../freehand/on'
import { nameSeed, penJoined, penWidth, penWords } from '../../freehand/penWords'
import { strokesOf } from '../../freehand/pieces'
import { seedOf } from '../../freehand/seed'
import { strokeRibbon } from '../../geometry/strokeRibbon'
import type { StrokeRibbon } from '../../geometry/strokeRibbon'
import type { ID } from '../../model/types'
import { bundledAdvance } from './fontMetrics'
import { fontVariant, LINE_HEIGHT, textLines } from './textFit'

/*
 * The name of a shape in the letters of the pen, as numbers. The words are broken into the lines that the layout
 * of a text reckons (textFit.ts), each line is written by the pen for words in the widths of the usual letters,
 * and the lines stand where the usual letters stand: 1.2 sizes apart, from the left under a left anchor and each
 * centred by its own inked width under a centre anchor. Nothing here draws: penText.tsx makes the mesh.
 */

/**
 * How far the base line of a line lies under the top of its line box, as a share of the size of the text: one
 * size, where the text renderer of the stage reports the base line of the usual letters. A line box is 1.2 sizes
 * high, so the tail of a letter ends a little under its box.
 */
export const PEN_BASE_LINE = 1

/** The words of a name and how they are set, as the painters of the usual letters are told them. */
export interface PenTextAsked {
  text: string
  /** The size that the words are drawn at. */
  fontSize: number
  bold: boolean
  italic: boolean
  /** The width of the room: a line that would be wider is broken. */
  maxWidth: number
  anchorX: 'left' | 'center'
  anchorY: 'top' | 'middle' | 'bottom'
  /** The id of the shape whose name the words are: the same id writes the same strokes. */
  shapeId: string
}

/** A name as the pen laid it. */
export interface PenTextLaid {
  /** The block of the words by the two anchors, as the text renderer reports one: left, bottom, right, top. */
  block: [number, number, number, number]
  /**
   * The strokes of every line as one ribbon that faces up: x to the right, z down the text. Turned a quarter
   * about x it stands in the plane of the text. Null for words without an inked sign.
   */
  ribbon: StrokeRibbon | null
}

/**
 * The words of a name as the pen lays them, or null where it does not lay them whole: the usual letters then
 * draw the words. Words that are too long for the pen are asked first, before a line is made of them, and
 * again by the lines that the room breaks them into; the pen for words says which other words it leaves, and
 * a ribbon that cannot be made is one more.
 */
export function penTextLaid({ text: said, fontSize, bold, italic, maxWidth, anchorX, anchorY, shapeId }: PenTextAsked): PenTextLaid | null {
  const text = penJoined(said)
  if (nameLong(text)) return null
  const cut = fontVariant(bold, italic)
  const broken = textLines(text, fontSize, maxWidth, cut)
  if (broken.length > FREEHAND_NAME_LINES) return null
  const lines = penWords(broken, fontSize, cut, nameSeed(shapeId), bundledAdvance)
  if (!lines) return null
  let width = 0
  let numbers = 0
  for (const line of lines) {
    width = Math.max(width, line.width)
    numbers += line.cubics.length
  }
  const height = lines.length * LINE_HEIGHT * fontSize
  const left = anchorX === 'left' ? 0 : -width / 2
  const bottom = anchorY === 'bottom' ? 0 : anchorY === 'top' ? -height : -height / 2
  const block: PenTextLaid['block'] = [left, bottom, left + width, bottom + height]
  if (numbers === 0) return { block, ribbon: null }

  const cubics = new Float64Array(numbers)
  let at = 0
  lines.forEach((line, index) => {
    const x = anchorX === 'left' ? left : -line.width / 2
    const baseLine = bottom + height - (index * LINE_HEIGHT + PEN_BASE_LINE) * fontSize
    for (let i = 0; i < line.cubics.length; i += 2) {
      cubics[at++] = x + line.cubics[i]
      cubics[at++] = -(baseLine + line.cubics[i + 1])
    }
  })
  const ribbon = strokeRibbon(strokesOf(cubics), penWidth(fontSize, bold), 0)
  return ribbon.indices.length === 0 || ribbon.left > 0 ? null : { block, ribbon }
}

/**
 * What the strokes of a name leave in the stencil where they have drawn, and draw nothing over: where two strokes
 * of a ribbon meet or cross, a see-through name is blended once, so a faint name is as faint there as on the rest
 * of its strokes. The bits are the names' own, all but the one of a connector that has stepped back
 * (edges/fade.ts): a name and a connector each draw where the other has, and take no mark of the other away. It
 * takes a stencil buffer behind the picture; where there is none every piece is drawn, as without the mark.
 */
export const PEN_BITS = 0xfe

/** How many marks the bits of the names tell apart. */
const PEN_MARKS = PEN_BITS / 2

/** The mark of the name of one shape: a number of its own among 127, so that a name draws where another name has. */
export function penMark(shapeId: ID): number {
  return 2 * (1 + (seedOf(shapeId) % PEN_MARKS))
}
