import type { ScenarioStep } from '../../model/types'
import { wrapText } from '../../scene/factory/plateLayout'
import { lineWidth } from '../../scene/names/nameRules'

/**
 * Whether a step's caption or title will be cut on the stage, BY THE STAGE'S OWN WRAP (`wrapText`), for whoever
 * writes a story without seeing it: an agent is told so by `setScenario` before it takes a picture.
 *
 * The stage shows a caption on three lines, none longer than 64 characters nor wider than 64 times six tenths
 * of the letter size (`captionLines` and `captionWidest` of src/scene/factory/stageText.ts, which this folder
 * cannot read: the test holds these numbers equal to those). This file reckons ON THE STAGE AT ITS WIDEST: a
 * narrow picture, or presenting, cuts sooner. The letters are measured with the label font's own widths, the
 * bold table (the caption is painted at weight 500, between the regular and the bold: the wider is taken, so
 * that a warning speaks where the widest picture cuts and never later).
 */

/** A caption is three lines at the most, none longer than this many characters. */
export const CAPTION_LINES = 3
export const CAPTION_CHARS = 64
/** A line is no wider than `CAPTION_CHARS` letters of this share of the letter size each. */
export const CAPTION_LETTER = 0.6
/** A title is one line, in letters of this share of the caption's. */
const TITLE_LETTERS = 0.8

/** A line's width in the caption's letter sizes; a line of more than 64 characters fits nowhere. */
const widthOf = (letters: number) => (line: string): number => (line.length > CAPTION_CHARS ? Number.POSITIVE_INFINITY : lineWidth(line, letters, 'bold'))

/** The room of a line at the widest, in the caption's letter sizes. */
const ROOM = CAPTION_CHARS * CAPTION_LETTER

/** How much of a text is shown when it is cut. */
export interface Cut {
  /** How many characters the text has, its white space run together as the stage runs it. */
  of: number
  /** How many of them a picture shows. */
  shown: number
  /** The last words shown: what stands before the "…". */
  ends: string
}

/** The last few words of what is shown, from the start of a word. */
function lastWords(shown: string, about = 16): string {
  if (shown.length <= about) return shown
  const tail = shown.slice(-about)
  const wordStart = shown[shown.length - about - 1] === ' ' ? 0 : tail.indexOf(' ') + 1
  return tail.slice(wordStart)
}

function cutOf(text: string, lines: number, letters: number): Cut | null {
  const measure = widthOf(letters)
  if (wrapText(text, ROOM, measure).length <= lines) return null
  const shown = wrapText(text, ROOM, measure, lines)
    .join(' ')
    .replace(/…$/, '')
  const whole = text.replace(/\s+/g, ' ').trim()
  return { of: whole.length, shown: shown.length, ends: lastWords(shown) }
}

/** How a caption is cut on the stage at its widest; null for one that is shown whole there. */
export function captionCut(text: string): Cut | null {
  return cutOf(text, CAPTION_LINES, 1)
}

/** How a step's title is cut on the stage at its widest (it has one line); null for one that is shown whole there. */
export function titleCut(text: string): Cut | null {
  return cutOf(text, 1, TITLE_LETTERS)
}

/** The warning's lines for one step, `number` as the scenario's text numbers it: one for a caption that will be cut, one for a title. */
export function cutWords(number: number, step: Pick<ScenarioStep, 'say' | 'title'>): string[] {
  const line = (what: string, cut: Cut | null): string[] => (cut ? [`Step ${number}'s ${what} will be cut: ${cut.of} characters, a picture shows it as far as "…${cut.ends}" (${cut.shown}).`] : [])
  return [...line('caption', captionCut(step.say)), ...line('title', step.title === undefined ? null : titleCut(step.title))]
}

/** The rule, said once under the warnings. */
export const CAPTION_RULE = `A caption shows on three lines of at most ${CAPTION_CHARS} characters, fewer with wide letters, in a narrow picture or presenting; nothing was shortened.`

/** The same for a tool's description and a command's help. */
export const CAPTION_LIMIT = `A caption shows on three lines of at most ${CAPTION_CHARS} characters (about 180 of ordinary words); a longer one is cut with "…".`

const numbered = (numbers: readonly number[]): string => (numbers.length === 1 ? `step ${numbers[0]}` : `steps ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`)

/**
 * What an operation that wrote steps of a story says of their captions and titles, on the story as it stands
 * afterwards: a line for each step it `wrote` that will be cut, then the rule once, then the other steps of the
 * story that are cut too. Nothing where no step it wrote is cut.
 */
export function cutWarnings(steps: readonly ScenarioStep[], wrote: (step: ScenarioStep) => boolean): string[] {
  const said: string[] = []
  const also: number[] = []
  steps.forEach((step, index) => {
    const words = cutWords(index + 1, step)
    if (wrote(step)) said.push(...words)
    else if (words.length > 0) also.push(index + 1)
  })
  if (said.length === 0) return []
  return [...said, CAPTION_RULE, ...(also.length > 0 ? [`Also cut: ${numbered(also)}.`] : [])]
}
