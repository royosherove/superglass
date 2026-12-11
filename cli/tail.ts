import { isRecord } from '../src/api/fields'
import { tailLine } from '../src/api/tailLine'
import type { ChatEvent } from './bench/agent'

/** How long the agent may say nothing before the tail says that it still works. */
const QUIET_MS = 30_000

/** The most things done that the tail lists. A turn may do thousands: the chat in the app keeps them all. */
const MOST_LISTED = 300

/** The columns of a terminal that does not say how wide it is, or says what is no finite number of 1 or more. */
const USUAL_COLUMNS = 80

/** The fewest columns that a terminal is taken to have. */
const FEWEST_COLUMNS = 40

/**
 * The letters that a terminal draws two columns wide: the wide and full-width letters of East Asian writing as
 * Unicode 16 lists them, two Khmer letters that some terminals draw wide, and the blocks that hold the emoji,
 * each block whole. A private-use letter counts as two as well: its font chooses how wide it is. A narrow sign
 * in such a block counts as two: a line is cut a column too soon, never too late.
 */
const WIDE: readonly (readonly [first: number, last: number])[] = [
  [0x1100, 0x115f],
  [0x17a4, 0x17a4],
  [0x17d8, 0x17d8],
  [0x2300, 0x23ff],
  [0x25a0, 0x27bf],
  [0x2b00, 0x2bff],
  [0x2e80, 0xa4cf],
  [0xa960, 0xa97f],
  [0xac00, 0xd7a3],
  [0xe000, 0xf8ff],
  [0xf900, 0xfaff],
  [0xfe10, 0xfe19],
  [0xfe30, 0xfe6f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x16fe0, 0x1b2ff],
  [0x1d300, 0x1d37f],
  [0x1f000, 0x1fffd],
  [0x20000, 0x3fffd],
  [0xf0000, 0x10fffd],
]

/** How many columns of a terminal a letter takes. A mark of no width counts as one. */
function columnsOf(letter: string): number {
  const code = letter.codePointAt(0) ?? 0
  return WIDE.some(([first, last]) => code >= first && code <= last) ? 2 : 1
}

/** The letters from the start of `letters` that together take `most` columns or fewer. */
function within(letters: readonly string[], most: number): string[] {
  const kept: string[] = []
  let left = most
  for (const letter of letters) {
    left -= columnsOf(letter)
    if (left < 0) break
    kept.push(letter)
  }
  return kept
}

/**
 * Words in `most` columns of a terminal or fewer. Words that fit stay as they are. Wider ones are cut in the
 * middle: a third is kept from the start and the rest from the end, since a path ends with its file's name. The
 * cut goes by whole letters, so it leaves no half of a pair.
 */
function fitted(words: string, most: number): string {
  const letters = Array.from(words)
  if (within(letters, most).length === letters.length) return words
  const fromStart = Math.floor((most - 1) / 3)
  const end = within([...letters].reverse(), most - 1 - fromStart).reverse()
  return `${within(letters, fromStart).join('')}…${end.join('')}`
}

const two = (count: number): string => String(count).padStart(2, '0')

/** A stretch of time as a clock: 0:07, 12:40, 1:02:15. */
function clock(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  return `${hours > 0 ? `${hours}:${two(minutes)}` : minutes}:${two(seconds % 60)}`
}

export interface TerminalTail {
  /** Takes one event of the chat's stream and writes a line where it is a thing that the agent did. */
  heard: (event: ChatEvent) => void
  /** Ends the tail: nothing is written after. */
  end: () => void
}

/**
 * What an agent does, as lines that follow each other on a terminal: the time since the agent was asked and one
 * thing done, and `Still working` while it is quiet. Nothing is redrawn. Only a line of a thing done is taken
 * from the stream, each once, and it is a stranger's text (`tailLine`). `now` is a clock in milliseconds;
 * `columns` says how wide the terminal is at this moment, where it says so.
 */
export function terminalTail({ write, now, columns }: { write: (line: string) => void; now: () => number; columns: () => number | undefined }): TerminalTail {
  const asked = now()
  let written = asked
  let listed = 0
  let lastSeq = -1

  // A line never takes a second row of the terminal: that row would start with words of a stranger, with no
  // clock before them. The last column stays free, since some terminals start a new row once it is written.
  const say = (start: string, words: string): void => {
    written = now()
    const said = columns()
    const width = typeof said === 'number' && Number.isFinite(said) && said >= 1 ? said : USUAL_COLUMNS
    const room = Math.max(width, FEWEST_COLUMNS) - 1
    write(`${start}${fitted(words, room - start.length)}`)
  }
  const clocked = (): string => `  ${clock(now() - asked)}  `
  const timer = setInterval(() => {
    if (now() - written >= QUIET_MS) say(clocked(), 'Still working')
  }, 1000)
  // The tail never keeps the command alive by itself.
  timer.unref()

  let over = false
  return {
    heard: ({ name, data }) => {
      if (over || name !== 'activity' || !isRecord(data) || typeof data.line !== 'string') return
      // A stream that comes back sends the turn again from its start: what was said is not said twice.
      if (typeof data.seq === 'number') {
        if (data.seq <= lastSeq) return
        lastSeq = data.seq
      }
      const line = tailLine(data.line)
      if (line === '') return
      listed += 1
      if (listed <= MOST_LISTED) say(clocked(), line)
      else if (listed === MOST_LISTED + 1) say('  ', `The list stops here, after ${MOST_LISTED} steps. The agent is still working.`)
    },
    end: () => {
      over = true
      clearInterval(timer)
    },
  }
}
