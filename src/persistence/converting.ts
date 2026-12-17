import { create } from 'zustand'

/**
 * THE ONE PLACE THAT KNOWS THAT A FILE IS BEING CONVERTED INTO A DIAGRAM: what its bar says and how far it is, and
 * which file is being read. The door that opens such a file tells it (./files.ts) and the stage draws the bar from
 * it; nothing else of the app knows of a conversion. One file is converted at a time: while it is read, nothing
 * else is opened or added.
 */

/** What the bar shows: its words, and how far it is from 0 to 1; null where it shows activity alone. */
export interface Bar {
  label: string
  value: number | null
}

export interface ConvertingState {
  /** The bar, from the moment that a file is taken until its diagram was seen; null while there is none. */
  bar: Bar | null
  /** What a screen reader is told once: the first words of the bar, which stay while the bar's own words change. */
  said: string
  /** The name of the file that is being read. Null once its diagram stands or it was refused, also while its bar is still shown. */
  busy: string | null
}

const NONE: ConvertingState = { bar: null, said: '', busy: null }

export const useConverting = create<ConvertingState>()(() => NONE)

/** The thousandths of a second that the bar is shown at the least, from its first drawn frame: a small file is read in a few, and the bar is to be read once. */
export const SHOWN_AT_LEAST = 600

/** The thousandths of a second that a report waits for a frame at the most: a page that is hidden draws none, and the reading never stands still. */
export const FRAME_BOUND = 250

/** The thousandths of a second that the part of the page that reads the file is waited for at the most: past them the file is told that the part could not be loaded, and the next file is taken. */
export const LOAD_BOUND = 15_000

/** The thousandths of a second that the reading of a file is waited for at the most: past them the file is told that it took too long to read, and the next file is taken. */
export const READ_BOUND = 60_000

/** What the bar waits for: a drawn frame, a rest of so many thousandths of a second, and the time in them. */
export interface Waits {
  frame: () => Promise<void>
  rest: (ms: number) => Promise<void>
  now: () => number
}

/** The waits of a page. */
export const waits: Waits = {
  frame: () =>
    new Promise((resolve) => {
      const bound = setTimeout(resolve, FRAME_BOUND)
      // A turn of the timers after the frame: the frame's own callback runs before the frame is painted.
      requestAnimationFrame(() => {
        clearTimeout(bound)
        setTimeout(resolve, 0)
      })
    }),
  rest: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => performance.now(),
}

/** The conversion of one file, as the door that reads it tells of it. */
export interface Conversion {
  /** What `part` answers: the part of the page that reads the file, as it is being loaded. Null where it has not answered after `LOAD_BOUND`. */
  loaded: <Part>(part: Promise<Part>) => Promise<Part | null>
  /** What `reading` answers: what the reader made of the file. Null where it has not answered after `READ_BOUND`: what it answers later is heard by nobody. */
  read: <Read>(reading: Promise<Read>) => Promise<Read | null>
  /** The bar shows `bar`, and one frame is drawn before the answer, so that each report is seen. A report that comes after the end draws nothing. */
  tell: (bar: Bar) => Promise<void>
  /**
   * The reading is over. `opened`: the diagram stands, and the bar stays over it until a frame of it was drawn and
   * the bar was shown long enough; a next file is taken meanwhile. Else the bar goes at once. It never fails: where
   * a wait does, the bar goes then.
   */
  ends: (opened: boolean) => Promise<void>
}

/** The conversion that the bar is of: a bar that is only shown longer never ends or turns the bar of a later file. */
let latest = 0

/** The bar that is only shown longer goes at once: another file is opened. */
export function barGoes(): void {
  latest += 1
  useConverting.setState(NONE)
}

/**
 * A file of this name is being read from now on: nothing else is opened, and the bar stands from this moment with
 * `words`, which a screen reader is told, and with no per cent until the first report.
 */
export function convert(fileName: string, words: string, by: Waits = waits): Conversion {
  barGoes()
  const mine = latest
  const set = (next: Partial<ConvertingState>): void => {
    if (latest === mine) useConverting.setState(next)
  }
  /** When the first frame of a report was drawn: the bar was seen by then. */
  let seen: number | null = null
  /** Whether the reading is over: the bar is told nothing more. */
  let ended = false
  /** What is waited for, or null once so many thousandths of a second have passed. */
  const within = <Answer>(ms: number, answer: Promise<Answer>): Promise<Answer | null> => Promise.race([answer, by.rest(ms).then(() => null)])
  set({ bar: { label: words, value: null }, said: words, busy: fileName })
  return {
    loaded: (part) => within(LOAD_BOUND, part),
    read: (reading) => within(READ_BOUND, reading),
    tell: async (bar) => {
      if (ended) return
      set({ bar })
      await by.frame()
      seen ??= by.now()
    },
    ends: async (opened) => {
      ended = true
      if (!opened) return set(NONE)
      set({ busy: null })
      try {
        await by.frame()
        const left = seen === null ? 0 : SHOWN_AT_LEAST - (by.now() - seen)
        if (left > 0) await by.rest(left)
      } catch {
        // A wait that fails is over: there is nothing left to stay for.
      } finally {
        set(NONE)
      }
    },
  }
}
