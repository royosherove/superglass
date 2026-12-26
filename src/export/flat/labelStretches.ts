import type { Color } from '../../model/types'
import type { FlatLabel } from './types'

/** A stretch of one line of a label, in one colour. */
export interface InkStretch {
  text: string
  colour: Color
}

const BLANK = /\s/

/**
 * The stretches of each line of a label that wears inks, for whichever wrapping made `lines`. The lines are
 * followed through the words that the inks count in, letter by letter, so a line that was wrapped keeps its
 * ink on every piece. A blank wears the ink of the letter before it, and the blanks that open a line the ink
 * of its first letter.
 *
 * A line that is drawn in the colour of the label alone, an empty line and a line of blanks are null: each is
 * written as a line of a label without inks. The answer is null as a whole for a label that wears no inks, and
 * where a line holds a letter that the words do not hold at that place: such a label is one ink, whole.
 */
export function lineStretches(label: Pick<FlatLabel, 'inks' | 'color'>, lines: readonly string[]): readonly (readonly InkStretch[] | null)[] | null {
  if (!label.inks) return null
  const { words, runs } = label.inks
  let at = 0
  let run = -1
  /** The colour of the letter at `at`: the starts of the runs rise, and so does `at`. */
  const colourHere = (): Color => {
    while (run + 1 < runs.length && runs[run + 1].start <= at) run++
    return run < 0 ? label.color : runs[run].colour
  }
  const out: (InkStretch[] | null)[] = []
  for (const line of lines) {
    const stretches: InkStretch[] = []
    let opening = ''
    for (const letter of line) {
      const last = stretches.at(-1)
      if (BLANK.test(letter)) {
        if (last) last.text += letter
        else opening += letter
        continue
      }
      while (at < words.length && BLANK.test(words[at])) at++
      if (!words.startsWith(letter, at)) return null
      const colour = colourHere()
      if (last?.colour === colour) last.text += letter
      else {
        stretches.push({ text: opening + letter, colour })
        opening = ''
      }
      at += letter.length
    }
    const plain = stretches.length === 0 || (stretches.length === 1 && stretches[0].colour === label.color)
    out.push(plain ? null : stretches)
  }
  return out
}
