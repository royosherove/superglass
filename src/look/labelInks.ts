import { contrast, isDark, parseHex } from '../model/colors'
import type { Color, NodeStyle } from '../model/types'

/**
 * The inks of a label: which run of its words wears which colour. The style of a shape says a short word under
 * `inks`, and the word that this build draws, `shell`, colours a label as the lines of a shell: a command in the
 * colour of the text with its sign in an accent ink, an answer in a soft ink. No colour is stored: both inks
 * come from the table here, by the ground that the words lie on. A painter asks `labelInks` and learns runs of
 * colour alone, so another rule can feed the same painters.
 */

/** The word under `inks` that colours a label as the lines of a shell. */
export const SHELL_INKS = 'shell'

/** The words under `inks` that this build draws. Any other short word is kept as written and drawn in one ink. */
export const INKS_DRAWN: readonly string[] = [SHELL_INKS]

/** The most runs of colour in one label. A label that would need more is drawn in one ink, whole. */
export const INK_RUNS_MOST = 400

/** One run of a label in one colour: from the character at `start` of the drawn text to the next run, line breaks counted. */
export interface InkRun {
  start: number
  colour: Color
}

/** The two inks beside the colour of the text: a soft one for an answer and an accent for the sign of a prompt. */
interface ShellInks {
  soft: Color
  accent: Color
}

/** Grey answers and a green sign, for a dark ground and for a pale one. */
const SHELL_TABLE: Readonly<Record<'dark' | 'pale', ShellInks>> = {
  dark: { soft: '#a4aebb', accent: '#6ee7a0' },
  pale: { soft: '#566170', accent: '#12703f' },
}

/** The least contrast against its ground at which an ink of the table is used. */
const INK_READS = 3

/**
 * The two inks on this ground. On a ground of the middle, where an ink of the table would be lost, that ink is
 * the colour of the text: the words read before they differ.
 */
export function shellInksOn(ground: Color, text: Color): ShellInks {
  const { soft, accent } = SHELL_TABLE[isDark(ground) ? 'dark' : 'pale']
  const reads = (ink: Color): Color => (contrast(ink, ground) >= INK_READS ? ink : text)
  return { soft: reads(soft), accent: reads(accent) }
}

/**
 * The rule of a shell: the first line and every line that begins with the sign is a command, in the colour of
 * the text, its sign in the accent ink; every other line is an answer in the soft ink. With no sign said, the
 * first line alone is a command. A new run starts only where the colour changes. Nothing where the label would
 * need more runs than one label may have.
 */
function shellRuns(text: string, sign: string | undefined, inks: ShellInks & { text: Color }): InkRun[] | undefined {
  const runs: InkRun[] = []
  const lay = (start: number, colour: Color) => {
    if (runs.at(-1)?.colour !== colour) runs.push({ start, colour })
  }
  let start = 0
  for (const [index, line] of text.split('\n').entries()) {
    if (sign && line.startsWith(sign)) {
      lay(start, inks.accent)
      lay(start + sign.length, inks.text)
    } else lay(start, index === 0 ? inks.text : inks.soft)
    if (runs.length > INK_RUNS_MOST) return undefined
    start += line.length + 1
  }
  return runs
}

/**
 * The runs of colour of a label: `text` is its words as they are drawn, `color` the colour of its text and
 * `ground` the colour that the words lie on. Nothing where the style says no word that this build draws: the
 * label is one ink, as it is where it would need too many runs.
 */
export function labelInks(text: string, style: Pick<NodeStyle, 'inks' | 'prompt'>, color: Color, ground: Color): readonly InkRun[] | undefined {
  if (style.inks !== SHELL_INKS) return undefined
  return shellRuns(text, style.prompt, { text: color, ...shellInksOn(ground, color) })
}

/** One channel of a colour, 0 to 255, as the byte of its linear value. */
function linearByte(byte: number): number {
  const share = byte / 255
  return Math.round(255 * (share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4))
}

/**
 * The runs as the renderer of the text takes them: a number of three bytes under the index where each run
 * starts. The renderer hands those bytes to its shader in the place of the colour of the material, which is
 * linear by then, so each channel goes as its linear value: the colour that is drawn is then the colour asked.
 */
export function asColorRanges(runs: readonly InkRun[]): Record<number, number> {
  return Object.fromEntries(
    runs.map(({ start, colour }) => {
      const { r, g, b } = parseHex(colour)
      return [start, (linearByte(r) << 16) | (linearByte(g) << 8) | linearByte(b)]
    }),
  )
}
