import { vi } from 'vitest'

/**
 * How many letters are handed to a pattern while `run` runs: every string that a pattern is run over counts
 * with its whole length, wherever in it the pattern stops. What a reading costs, said without a clock.
 */
export function lettersLookedAt(run: () => void): number {
  let letters = 0
  const exec = RegExp.prototype.exec
  const counted = vi.spyOn(RegExp.prototype, 'exec').mockImplementation(function (this: RegExp, text: string) {
    letters += String(text).length
    return exec.call(this, text)
  })
  try {
    run()
  } finally {
    counted.mockRestore()
  }
  return letters
}

/** A PNG by its first bytes that is as long as a picture may be at the most (`longest` characters), filled with one letter. */
export const largestPng = (longest: number, letter: string): string => {
  const head = 'data:image/png;base64,iVBORw0KGgo'
  return head + letter.repeat(longest - head.length)
}
