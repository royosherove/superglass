import { ANSWER_SOONEST_MS, inputEnded, typedAheadIsGone, typedLine } from '../ask'
import type { Clock } from '../ask'

/**
 * Whether something was typed at the terminal before now, with Enter or without. It is read away here, as
 * `typedLine` reads it away at its question, so that the lines above a question can say that it was not read.
 * False where standard input is no terminal, cannot be turned from reading by lines, or has ended.
 */
export async function typedBefore(): Promise<boolean> {
  const input = process.stdin
  if (input.isTTY !== true || inputEnded()) return false
  let typed = false
  await typedAheadIsGone(input, () => {
    typed = true
  })
  return typed
}

/**
 * The line that a person typed at a question, without its line break, or null where nobody answered it: the
 * input ended before a line was typed (Ctrl+D, a terminal that closed), or every line that came was thrown
 * away as typed before the question. Enter alone is an answer: the empty line.
 *
 * `typedLine` says empty for all of these. What tells them apart is the clock that it reads: once when the
 * question is asked, and once more for each line that standard input hands, until one is the answer. Through
 * a pipe the line of the last reading is the answer. At a terminal it is the answer only where it came
 * `ANSWER_SOONEST_MS` or more after the reading before it: a line that came sooner was thrown away, and
 * `tooSoon` is called for each such line as it comes, while the question waits on.
 */
export async function answerTyped(clock: Clock = () => performance.now(), tooSoon: () => void = () => {}): Promise<string | null> {
  const read: number[] = []
  const terminal = process.stdin.isTTY === true
  const line = await typedLine(() => {
    const now = clock()
    const before = read.at(-1)
    if (terminal && before !== undefined && now - before < ANSWER_SOONEST_MS) tooSoon()
    read.push(now)
    return now
  })
  // With one reading no line came: the input ended.
  const [before, last] = read.slice(-2)
  return last !== undefined && (!terminal || last - before >= ANSWER_SOONEST_MS) ? line : null
}
