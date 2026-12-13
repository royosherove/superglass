import { closeSync, constants, openSync, readSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import type { Interface } from 'node:readline/promises'

/** The most that is read away of what a terminal holds when a question is asked, in bytes. */
const TYPED_AHEAD_MOST = 65_536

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

/** What was read away so far, in bytes. */
interface ReadAway {
  gone: number
}

/**
 * Reads an opening of the terminal that never waits until it holds nothing more: true then. False where a read
 * of it hands nothing (the end of input) and where more was read away in all than `TYPED_AHEAD_MOST`.
 */
function holdsNothingMore(terminal: number, read: ReadAway): boolean {
  const held = Buffer.alloc(4096)
  try {
    for (let more = -1; more !== 0 && read.gone <= TYPED_AHEAD_MOST; read.gone += more) more = readSync(terminal, held)
    return false
  } catch {
    // A read that would wait throws: the terminal holds nothing more.
    return true
  }
}

/**
 * Reads away the half line: what was typed with no Enter after it. A terminal that is read by lines hands it to
 * nobody until Enter, so standard input is turned from reading by lines for the time of this read and turned
 * back before anything is waited for. Where it cannot be turned, the half line stays.
 */
function halfLineIsGone(terminal: number, read: ReadAway): boolean {
  const input = process.stdin
  if (typeof input.setRawMode !== 'function') return true
  try {
    input.setRawMode(true)
  } catch {
    return true
  }
  try {
    return holdsNothingMore(terminal, read)
  } finally {
    try {
      input.setRawMode(false)
    } catch {
      // The terminal went away meanwhile: the read of the answer says so.
    }
  }
}

/**
 * Reads away what the terminal of standard input holds: it was typed before the question was asked, and is
 * nobody's answer. First the whole lines, then the half line after them. The terminal is opened a second time
 * so that reading it never waits; no program is started and nothing is written. False where it holds more than
 * is read away, and where a read of it hands nothing: the input ended before the question. A terminal that is
 * not read by lines and hands nothing while nobody types (VMIN 0) counts as ended too: the question is shown
 * and the answer is no at once, never a yes. Where a system cannot open it so (only Linux has this path),
 * nothing is read away.
 */
function typedAheadIsGone(): boolean {
  let terminal: number
  try {
    terminal = openSync('/proc/self/fd/0', constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOCTTY)
  } catch {
    return true
  }
  try {
    const read: ReadAway = { gone: 0 }
    return holdsNothingMore(terminal, read) && halfLineIsGone(terminal, read)
  } finally {
    closeSync(terminal)
  }
}

/**
 * One line that a person types at the keyboard after this is called, without its line break; empty where the
 * input ends before the line does (Ctrl+D, a terminal that closes, an end that came before the question) and
 * where more was typed ahead than is read away. Standard input is read to the end of that line and no further.
 *
 * What was typed before the question is no part of it, by two holds. Where the terminal can be opened a second
 * time, what it holds is read away, with Enter or without. And on every system a line that a terminal hands
 * sooner than `ANSWER_SOONEST_MS` after this was called (it is called right after the question was shown) is
 * thrown away whole: the wait goes on for a line that comes at least so long after the last one thrown away.
 * With the `TYPED_AHEAD_LINES_MOST`th such line the answer is empty. The time is read from `clock` alone, so a
 * test holds the bound with a clock of its own.
 */
export async function typedLine(clock: Clock = systemClock): Promise<string> {
  const input = process.stdin
  const terminal = input.isTTY === true
  // The question was shown just now: the bound runs from here, and anew from each line that is thrown away.
  let since = clock()
  if (terminal && !typedAheadIsGone()) return ''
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
