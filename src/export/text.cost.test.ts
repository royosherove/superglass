import { describe, expect, it } from 'vitest'
import { LIMITS } from '../model/validate'
import { quickestAndLast, quickestOf, steadyMs } from '../testing/time'
import { measureText, wrapText } from './text'
import type { TextMeasurer } from './text'

/** A mark that joins the letter before it and has no width of its own. */
const MARK = '\u0301'

/** The letters that the wrap hands to its measure for one text: every letter is as wide as the font is high, a mark has no width. */
function lettersMeasured(text: string, lettersOnALine: number): number {
  let handed = 0
  const measure: TextMeasurer = (line, fontSize) => {
    const letters = Array.from(line)
    handed += letters.length
    return letters.filter((letter) => letter !== MARK).length * fontSize
  }
  wrapText(text, lettersOnALine, 1, false, { measure })
  return handed
}

describe('the cost of wrapping a word that has no place to break', () => {
  // Held: how the work grows with the word, the longest that a file may say in a label against a tenth of it,
  // counted in the letters that the measure is handed, so no clock is read.
  it('ten times the letters of one word hand the measure under 25 times as many letters, at any width', () => {
    const plain = (letters: number) => 'a'.repeat(letters)
    const marksFirst = (letters: number) => `a${MARK.repeat(letters / 2)}${'a'.repeat(letters / 2 - 1)}`
    const words: [string, (letters: number) => string, (letters: number) => number][] = [
      ['one letter a line', plain, () => 1],
      ['twenty letters a line', plain, () => 20],
      ['half the word a line', plain, (letters) => letters / 2],
      ['a word that begins with marks of no width, twenty letters a line', marksFirst, () => 20],
    ]
    for (const [name, word, onALine] of words) {
      const [ofMany, ofFew] = [LIMITS.label, LIMITS.label / 10].map((letters) => lettersMeasured(word(letters), onALine(letters)))
      expect(ofMany / ofFew, `${name}: ${ofMany} letters measured against ${ofFew}`).toBeLessThan(25)
    }
  })

  // Held as a multiple of two times that are read here, one after the other, on the processor's clock.
  it('one word of 10,000 letters takes under 10 times as long to wrap as the same letters in words of ten', () => {
    const word = 'a'.repeat(10_000)
    const words = Array.from({ length: 1_000 }, () => 'a'.repeat(10)).join(' ')
    const size = 13
    const width = measureText('a'.repeat(20), size)
    const ofWord = quickestAndLast(7, () => wrapText(word, width, size), steadyMs)
    const ofWords = quickestOf(7, () => wrapText(words, width, size), steadyMs)
    expect(ofWord.last.join('')).toBe(word)
    expect(ofWord.ms / ofWords, `${ofWord.ms.toFixed(2)} ms against ${ofWords.toFixed(2)} ms`).toBeLessThan(10)
  })
})
