import { describe, expect, it } from 'vitest'
import { LIMITS } from '../model/validate'
import { itByTheClock } from '../testing/time'
import { fitText, LINE_HEIGHT, measureText, MIN_FIT, tidyLabel, wrapText } from './text'
import type { TextMeasurer } from './text'

/** A mark that joins the letter before it and has no width of its own. */
const MARK = '\u0301'

/** The letters that `work` hands to the measure it is given: every letter is as wide as the font is high, a mark has no width. */
function lettersHanded(work: (measure: TextMeasurer) => void): number {
  let handed = 0
  work((line, fontSize) => {
    const letters = Array.from(line)
    handed += letters.length
    return letters.filter((letter) => letter !== MARK).length * fontSize
  })
  return handed
}

/** The letters that the wrap hands to its measure for one text. */
function lettersMeasured(text: string, lettersOnALine: number, wholeWords = false): number {
  return lettersHanded((measure) => wrapText(text, lettersOnALine, 1, false, { measure, wholeWords }))
}

/** The letters that the fit hands to its measure for one text on a shape with room for so many lines of so many letters at the size asked for. */
function lettersFitted(text: string, lettersOnALine: number, lines: number): number {
  return lettersHanded((measure) => fitText(text, 1, lettersOnALine, lines * LINE_HEIGHT, false, { measure }))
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

  // Held as a multiple of two counts: the letters that the measure is handed for each of the two texts.
  it('one word of 10,000 letters hands the measure under 10 times as many letters as the same letters in words of ten', () => {
    const word = 'a'.repeat(10_000)
    const words = Array.from({ length: 1_000 }, () => 'a'.repeat(10)).join(' ')
    const size = 13
    expect(wrapText(word, measureText('a'.repeat(20), size), size).join('')).toBe(word)
    const [ofWord, ofWords] = [lettersMeasured(word, 20), lettersMeasured(words, 20)]
    expect(ofWord / ofWords, `${ofWord} letters measured against ${ofWords}`).toBeLessThan(10)
  })

  // Held as two counts: the letters that the measure is handed for the same word, with whole words asked for and without.
  it('asking for whole words hands the measure no more letters, for a word of 60 letters that stays whole and for the longest label, which is cut', () => {
    const room = measureText('a'.repeat(20), 13)
    expect(wrapText('a'.repeat(60), room, 13, false, { wholeWords: true })).toHaveLength(1)
    expect(wrapText('a'.repeat(LIMITS.label), room, 13, false, { wholeWords: true })).toEqual(wrapText('a'.repeat(LIMITS.label), room, 13))
    for (const letters of [60, LIMITS.label]) {
      const word = 'a'.repeat(letters)
      expect(lettersMeasured(word, 20, true), `${letters} letters`).toBeLessThanOrEqual(lettersMeasured(word, 20))
    }
  })
})

it('5,000 words of one letter wrapped on one line hand the measure fewer than 200,000 letters', () => {
  expect(lettersMeasured('a '.repeat(5000), 10_000)).toBeLessThan(200_000)
})

describe('the cost of fitting a text that has no room on its shape', () => {
  const inWords = (letters: number) => 'gateway of orders '.repeat(letters / 18)
  const oneWord = (letters: number) => 'a'.repeat(letters)
  const withMarks = (letters: number) => `a${MARK}`.repeat(letters / 2)
  const texts: [string, (letters: number) => string][] = [
    ['in words', inWords],
    ['as one word', oneWord],
    ['of letters that each carry a mark', withMarks],
  ]

  // Held as two counts: the letters that the measure is handed by the fit, which tries eleven sizes and finds
  // the text too long at each, and by one wrap of the same text at the smallest of them.
  it('a text of 2,000 letters on a shape of five lines of twenty hands the measure under five times what one wrap of it at the smallest size does', () => {
    for (const [name, text] of texts) {
      const fitted = lettersFitted(text(2_000), 20, 5)
      const wrapped = lettersHanded((measure) => wrapText(text(2_000), 20, MIN_FIT, false, { measure }))
      expect(fitted / wrapped, `${name}: ${fitted} letters measured against ${wrapped}`).toBeLessThan(5)
    }
  })

  it('the longest label hands the measure under 12 times as many letters as a tenth of it', () => {
    for (const [name, text] of texts) {
      const [ofMany, ofFew] = [LIMITS.label, LIMITS.label / 10].map((letters) => lettersFitted(text(letters), 20, 5))
      expect(ofMany / ofFew, `${name}: ${ofMany} letters measured against ${ofFew}`).toBeLessThan(12)
    }
  })

  it('a text that has room at the size asked for is wrapped once', () => {
    const text = inWords(180)
    expect(lettersFitted(text, 20, 40)).toBe(lettersMeasured(text, 20))
  })
})

describe('the cost of tidying a label', () => {
  // Held in seconds, with much room: a run of blanks read again from each of its places takes many seconds.
  itByTheClock('a label of many long runs of blanks comes back as it was, in one go', () => {
    const label = Array.from({ length: 100 }, () => `a${' '.repeat(LIMITS.label - 2)}b`).join('\n')
    const from = performance.now()
    expect(tidyLabel(label)).toBe(label)
    expect(performance.now() - from).toBeLessThan(2_000)
  })
})
