import { labelInks } from '../look/labelInks'
import { readsAsMarkdown } from '../model/noteDoc'
import type { Color, NodeItem } from '../model/types'
import { displayText, needsSystemFont } from '../scene/nodes/labelText'
import type { InkStretch } from './flat/labelStretches'
import type { FlatInks } from './flat/types'

/**
 * The inks of the words of a shape in a saved file, where the stage draws them in more than one: asked of the
 * one place for them with what the stage asks it with, the words as the stage draws them, the colour of the
 * text and `ground`, the colour that the words lie on (the canvas under free text, a caption and a title; the
 * fill of the shape under a name on its face and on a tag). Null where the stage draws one ink: a note that is
 * a small document, words that the system's fonts paint, and whatever that place answers with no runs.
 */
export function inksOf(node: NodeItem, color: Color, ground: Color): FlatInks | null {
  if (readsAsMarkdown(node)) return null
  const words = displayText(node.label, node.style.font)
  if (needsSystemFont(words, node.style.font)) return null
  const runs = labelInks(words, node.style, color, ground)
  return runs?.some((run) => run.colour !== color) ? { words, runs } : null
}

/**
 * Writes one line of a label that wears inks on a canvas, a stretch at a time from `left`, where the whole
 * line begins: each stretch in its colour, where `widthOf` says that the letters before it end. It leaves the
 * pen writing from the left in the colour of the last stretch.
 */
export function writeStretches(
  pen: Pick<CanvasRenderingContext2D, 'fillStyle' | 'textAlign' | 'fillText'>,
  stretches: readonly InkStretch[],
  left: number,
  baseline: number,
  widthOf: (letters: string) => number,
): void {
  let before = ''
  pen.textAlign = 'left'
  for (const { text, colour } of stretches) {
    pen.fillStyle = colour
    pen.fillText(text, left + widthOf(before), baseline)
    before += text
  }
}
