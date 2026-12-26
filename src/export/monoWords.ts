import { MONO_ADVANCE } from '../look/mono'
import { labelWords } from '../model/noteDocPlain'
import type { EdgeItem, NodeItem } from '../model/types'
import { displayText, needsSystemFont } from '../scene/nodes/labelText'
import { xmlSafe } from './flat/xml'
import { LABEL_WEIGHT_BOLD } from './text'
import type { TextMeasurer } from './text'

/**
 * A shape's words in the monospace font (src/look/mono.ts), as an export sets them: by the stage's own rules
 * and by the font's one advance, never by the canvas of a machine that may not have the font.
 */

/**
 * `font-family` for such words: the app's font, then the monospace fonts that machines have.
 * Single quotes, so the list can sit in an XML attribute without escapes.
 */
export const MONO_FONT_FAMILY = "'DejaVu Sans Mono', ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace"

/**
 * The face a deck names for such words. A deck cannot carry a font, and this monospace face is on the machines
 * that open one; its characters are 1229 of 2048 units wide where the app's are 1233, so the reckoned lines hold.
 */
export const MONO_DECK_FACE = 'Courier New'

/** Width of one line of such words: every character is one advance wide, in both cuts. */
export const measureMono: TextMeasurer = (text, fontSize) => Array.from(text).length * MONO_ADVANCE * fontSize

/**
 * The words of a shape as the stage draws them in the monospace font, or null where it does not: the shape asks
 * for the usual font, or its words hold a character the font has not and are painted with the system's fonts.
 */
export function monoWords(node: NodeItem): string | null {
  if (node.style.font !== 'mono') return null
  const words = displayText(xmlSafe(node.label), 'mono')
  return needsSystemFont(words, 'mono') ? null : words
}

/**
 * The same for the words that the label of a shape says (src/model/noteDocPlain.ts): a note that is a small
 * document is asked by its words without marks.
 */
export function monoNameWords(node: NodeItem): string | null {
  const words = labelWords(node)
  return monoWords(words === node.label ? node : { ...node, label: words })
}

/**
 * True where the stage draws these words of a connector's label in the monospace font: the connector says the
 * font and the font holds every character of them.
 */
export function lineInMono(edge: Pick<EdgeItem, 'style'>, text: string): boolean {
  return edge.style.font === 'mono' && !needsSystemFont(text, 'mono')
}

/** CSS `font` shorthand for such words at a size in pixels, for a canvas that draws them. */
export function monoFontCss(bold: boolean, sizePx: number): string {
  return `${bold ? LABEL_WEIGHT_BOLD : 400} ${sizePx}px ${MONO_FONT_FAMILY}`
}
