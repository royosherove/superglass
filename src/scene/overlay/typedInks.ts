import { lineStretches } from '../../export/flat/labelStretches'
import { inksOf } from '../../export/savedInks'
import { inkFor, labelOnBackground, resolveTextColor } from '../../model/colors'
import type { Color, NodeItem } from '../../model/types'

/** The layer in the box of the field that holds the words in their inks, over the field. */
export const INKS_LAYER = 'so-editor__inks'

/** What the box of the field says while its layer holds the words: the letters of the field itself are clear then. */
export const INKED = 'data-inked'

/** The colour of the words of a shape in its field, and the colour that they are read against. */
export interface FieldColours {
  ink: Color
  ground: Color
}

/**
 * The colours of the name of a shape while it is typed, as the stage hands them to its label. Lying, the ink
 * for what the name lies on: the fill under a name on a face, the canvas under free text, a caption and a
 * title. Standing up on a tag, the ink for the fill of the shape, on that fill.
 */
export function fieldColours(node: NodeItem, canvas: Color, onTag: boolean): FieldColours {
  const { fill, textColor } = node.style
  if (onTag) return { ink: textColor === 'auto' ? inkFor(fill) : textColor, ground: fill }
  return { ink: resolveTextColor(node, canvas), ground: labelOnBackground(node) ? canvas : fill }
}

/** A stretch of the words of the field in one colour: it may run over the ends of lines. */
export interface TypedSpan {
  text: string
  colour: Color
}

/** True where two answers would write the same layer. */
export function sameInks(a: readonly TypedSpan[] | null, b: readonly TypedSpan[] | null): boolean {
  if (a === null || b === null) return a === b
  return a.length === b.length && a.every((span, index) => span.text === b[index].text && span.colour === b[index].colour)
}

const INK_SHOWS = /\S/

/**
 * The words of the field as stretches in the inks that the stage draws them in once the typing ends: every
 * letter of `typed` once, in its order. Asked of the one place for the inks of a label, with the shape as it is
 * and the words of the field as its label; the lines are those that were typed, since the field breaks them at
 * its room itself. Null where the stage draws the words in one ink: the field then shows its own letters.
 *
 * A line without inks is written in the colour of the text. An empty line and a line of blanks show no ink and
 * join the stretch before them, those at the head of the words the stretch behind them, and stretches of one
 * colour that meet are one: the answer never holds more stretches than the words change colour.
 */
export function typedInks(node: NodeItem, typed: string, canvas: Color, onTag: boolean): readonly TypedSpan[] | null {
  const { ink, ground } = fieldColours(node, canvas, onTag)
  const inks = inksOf({ ...node, label: typed }, ink, ground)
  const lines = typed.split('\n')
  const inked = lineStretches({ inks: inks ?? undefined, color: ink }, lines)
  if (!inked) return null

  const spans: TypedSpan[] = []
  /** The letters that no stretch holds yet: the empty lines and the blanks before the first ink. */
  let waiting = ''
  lines.forEach((line, index) => {
    const lead = index === 0 ? '' : '\n'
    const last = spans.at(-1)
    if (!INK_SHOWS.test(line)) {
      if (last) last.text += lead + line
      else waiting += lead + line
      return
    }
    const stretches = inked[index] ?? [{ text: line, colour: ink }]
    stretches.forEach(({ text, colour }, nth) => {
      const before = spans.at(-1)
      const letters = nth === 0 ? lead + text : text
      if (before?.colour === colour) before.text += letters
      else {
        spans.push({ text: waiting + letters, colour })
        waiting = ''
      }
    })
  })
  return spans
}
