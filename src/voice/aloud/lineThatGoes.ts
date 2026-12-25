import { beginningOf, MOST_LINES, MOST_OF_A_LINE, whatIsRead } from './whatIsRead'
import type { AnswerBlock } from './whatIsRead'
import { LEFT_OUT, withoutSecrets } from './withoutSecrets'

/**
 * The one line of an agent's answer that goes to a speech service: one function from how the turn ended and the
 * text of the answer as it was written to that line, or to nothing. Only the beginning of the text is looked at.
 * Its lines are asked of the check for secrets (./withoutSecrets.ts) as they were written, BEFORE anything joins
 * them: a line that looks like a secret is left out with one sentence in its place, and only what the check
 * answered is read into blocks and made one line (./whatIsRead.ts). That line is asked of the check once more,
 * as the app's server asks it, so that the line that goes is to the letter what the server hands on.
 *
 * The page parts lines at a carriage return alone; the check of a whole text does not. So a beginning with
 * such a carriage return is asked of the check first as it was written, and where the check leaves anything out
 * of it, the sentence alone goes: the page hands on no more than the check of the whole text would.
 */

/** The longest line that the app's server hands to a speech service, in signs: the line is freed for that length. */
export const MOST_OF_THE_ROAD = 1000

/** The most signs of the beginning of an answer, its line breaks and the sentence counted: within it no line gives way but to the check. */
export const ROOM_OF_THE_BEGINNING = MOST_LINES * (MOST_OF_A_LINE + 1) + LEFT_OUT.length

const ENDS_A_LINE = /[\r\n]/

/**
 * The first lines of a text as they were written, parted at a line feed, at a carriage return and at the two
 * together, and whether they are all of it; with them the same beginning as one text, as it was written, and
 * whether a carriage return alone parts two of its lines. A line of more than `MOST_OF_A_LINE` signs gives its
 * beginning and ends the walk: no sign behind it is looked at, so a text of any length costs what its beginning
 * costs.
 */
function beginning(text: string): { lines: string[]; written: string; alone: boolean; whole: boolean } {
  const lines: string[] = []
  let at = 0
  let alone = false
  while (lines.length < MOST_LINES) {
    // One sign more than a line may have: a line that fills this much is too long.
    const ahead = text.slice(at, at + MOST_OF_A_LINE + 1)
    const end = ahead.search(ENDS_A_LINE)
    if (end < 0) {
      lines.push(beginningOf(ahead))
      return { lines, written: text.slice(0, at) + lines[lines.length - 1], alone, whole: ahead.length <= MOST_OF_A_LINE }
    }
    lines.push(ahead.slice(0, end))
    const ends = text[at + end] === '\n' ? 1 : text[at + end + 1] === '\n' ? 2 : 0
    // The last of the lines ends the beginning: what parts it from the rest parts no two lines of it.
    alone ||= ends === 0 && lines.length < MOST_LINES
    at += end + (ends || 1)
  }
  return { lines, written: text.slice(0, at), alone, whole: at >= text.length }
}

/**
 * The line that goes and whether the sentence `LEFT_OUT` stands in it for something that a check left out;
 * null where nothing is said: a turn that was stopped, a beginning with no words. `read` is the chat's reader
 * of blocks: it is handed what the check answered and nothing else. `asked` counts as `withoutSecrets` counts.
 */
export function lineThatGoes(
  turnEnded: 'done' | 'failed' | 'stopped',
  text: string,
  read: (freed: string) => readonly AnswerBlock[],
  asked: { times: number; signs?: number } = { times: 0 },
): { line: string; leftOut: boolean } | null {
  if (turnEnded === 'stopped') return null
  const { lines, written, alone, whole } = beginning(text)
  const came = lines.join('\n')
  const stoppedAsWritten = alone && withoutSecrets(written, ROOM_OF_THE_BEGINNING, asked) !== written
  const freed = stoppedAsWritten ? LEFT_OUT : withoutSecrets(came, ROOM_OF_THE_BEGINNING, asked)
  const said = whatIsRead(turnEnded, read(freed), whole)
  if (said === null) return null
  const line = withoutSecrets(said, MOST_OF_THE_ROAD, asked)
  return { line, leftOut: (freed !== came || line !== said) && line.includes(LEFT_OUT) }
}
