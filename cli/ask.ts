import { createInterface } from 'node:readline/promises'
import type { Interface } from 'node:readline/promises'
import { setImmediate as nextTurn, setTimeout as wait } from 'node:timers/promises'

/**
 * How long standard input is read away when a question is asked, in milliseconds: a terminal hands what it holds
 * at once, and a person answers far later (`ANSWER_SOONEST_MS`).
 */
export const TYPED_AHEAD_READ_MS = 50

/**
 * The soonest that a person answers a question after it was shown, in milliseconds: reading it and typing a line
 * takes longer. A terminal hands a line that was typed before the question at once.
 */
export const ANSWER_SOONEST_MS = 400

/** The most lines that are thrown away at one question as typed before it; with the last of them the answer is no. */
export const TYPED_AHEAD_LINES_MOST = 5

/** The time now, in milliseconds from a moment that stays the same while a question waits. */
export type Clock = () => number

/** The clock of the system, for whoever hands no other. */
const systemClock: Clock = () => performance.now()

/**
 * Reads away what the terminal of standard input holds: it was typed before the question was asked and is
 * nobody's answer, with Enter or without. A terminal that is read by lines hands a half line to nobody until
 * Enter, so standard input itself is turned from reading by lines for `TYPED_AHEAD_READ_MS`, what it hands in
 * that time is thrown away, and it is turned back before anything is waited for, in every way out. No program
 * is started and nothing is written. False where the input ended meanwhile. Where the terminal cannot be
 * turned, nothing is read away. `thrownAway` is called for each piece that is read away.
 */
export async function typedAheadIsGone(input: NodeJS.ReadStream, thrownAway: () => void = () => {}): Promise<boolean> {
  if (typeof input.setRawMode !== 'function') return true
  try {
    input.setRawMode(true)
  } catch {
    return true
  }
  let ended = false
  const end = (): void => {
    ended = true
  }
  // An earlier question left standard input paused: it hands nothing until it is told to go on.
  input.once('end', end).on('data', thrownAway).resume()
  try {
    await wait(TYPED_AHEAD_READ_MS)
    // One more turn of the loop: what the terminal held is handed even where the process stood still all that time.
    await nextTurn()
  } finally {
    input.off('data', thrownAway).off('end', end).pause()
    try {
      input.setRawMode(false)
    } catch {
      // The terminal went away meanwhile: the read of the answer says so.
    }
  }
  return !ended
}

/** Whether standard input has ended: no further question can be answered, and none is to be put. */
export function inputEnded(): boolean {
  return process.stdin.readableEnded || process.stdin.destroyed
}

/**
 * One line that a person types at the keyboard after this is called, without its line break; empty where the
 * input ends before the line does (Ctrl+D, a terminal that closes, an end that came while the question was
 * shown), and at once where it has ended before. Standard input is read to the end of that line and no further.
 *
 * What was typed before the question is no part of it, by two holds, at every question of a process. At a
 * terminal, standard input is first read away for `TYPED_AHEAD_READ_MS` with the terminal turned from reading
 * by lines, so a half line goes with the whole lines. And a line that a terminal hands sooner than
 * `ANSWER_SOONEST_MS` after this was called (it is called right after the question was shown) is thrown away
 * whole: the wait goes on for a line that comes at least so long after the last one thrown away. With the
 * `TYPED_AHEAD_LINES_MOST`th such line the answer is empty. The time of that bound is read from `clock` alone,
 * so a test holds it with a clock of its own.
 */
export async function typedLine(clock: Clock = systemClock): Promise<string> {
  const input = process.stdin
  if (inputEnded()) return ''
  const terminal = input.isTTY === true
  // The question was shown just now: the bound runs from here, and anew from each line that is thrown away.
  let since = clock()
  if (terminal && !(await typedAheadIsGone(input))) return ''
  let thrownAway = 0
  let answered = false
  let keyboard: Interface | undefined
  let ended = (): void => {}
  try {
    return await new Promise<string>((resolve) => {
      const answer = (line: string): void => {
        answered = true
        resolve(line)
      }
      ended = () => answer('')
      // Heard before the reader of lines hears it: that reader hands what the end of input cut short as a line.
      input.once('end', ended)
      keyboard = createInterface({ input })
      keyboard.on('line', (line) => {
        // Lines that come in one piece are handed one after the other before the answer is seen: the first answer stands.
        if (answered) return
        const now = clock()
        // Only a terminal is held to the bound: a pipe hands its line at once.
        if (!terminal || now - since >= ANSWER_SOONEST_MS) return answer(line)
        since = now
        thrownAway += 1
        if (thrownAway >= TYPED_AHEAD_LINES_MOST) answer('')
      })
      keyboard.once('close', ended)
    })
  } finally {
    input.off('end', ended)
    keyboard?.close()
  }
}
