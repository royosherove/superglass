/**
 * The steps a reader of text takes, counted while it reads. No clock is asked: a count is the same on a busy
 * machine. A step is one character that the reader cuts out of a text (`slice`), one character that it passes
 * over while it looks for a piece of text (`indexOf`), or one asking of a pattern. What a pattern does inside
 * one asking is not seen from here: it is bounded where the pattern says its own bounds, and a reader that asks a
 * pattern only where it can be found is held by the count of its askings (`askingsOf`).
 */

const { slice, indexOf } = String.prototype
const { exec } = RegExp.prototype

/** The most steps a reader of marks takes for each character of its text: the largest counted is under 10. */
export const MOST_STEPS_A_CHARACTER = 40

/** The steps that `reading` takes, and how many of them are askings of a pattern. The three tools of text are counted while it runs and are their own selves after it, whatever it does. */
function countsOf(reading: () => unknown): { steps: number; askings: number } {
  let steps = 0
  let askings = 0
  String.prototype.slice = function (this: string, start?: number, end?: number): string {
    const cut = slice.call(this, start, end)
    steps += cut.length
    return cut
  }
  String.prototype.indexOf = function (this: string, sought: string, from = 0): number {
    const found = indexOf.call(this, sought, from)
    const begun = Math.min(Math.max(from, 0), this.length)
    steps += (found < 0 ? this.length : found + sought.length) - begun
    return found
  }
  RegExp.prototype.exec = function (this: RegExp, text: string): RegExpExecArray | null {
    steps += 1
    askings += 1
    return exec.call(this, text)
  }
  try {
    reading()
  } finally {
    String.prototype.slice = slice
    String.prototype.indexOf = indexOf
    RegExp.prototype.exec = exec
  }
  return { steps, askings }
}

/** How many steps `reading` takes. */
export const stepsOf = (reading: () => unknown): number => countsOf(reading).steps

/** How often `reading` asks a pattern, whatever the pattern then reads. */
export const askingsOf = (reading: () => unknown): number => countsOf(reading).askings
