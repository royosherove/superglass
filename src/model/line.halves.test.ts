import { describe, expect, it } from 'vitest'
import { cleanerOf, cleanText, oneLine, withoutLoneHalves, withoutTagMarks } from './line'
import { regionFlag } from './testing/tagBlock'

const made = (...units: number[]): string => String.fromCharCode(...units)
/** The two halves of one letter (U+1F600), a joiner, a control character and the first half of every tag mark. */
const FIRST = 0xd83d
const SECOND = 0xde00
const JOINER = 0x200d
const CONTROL = 0x07
const TAG_FIRST = 0xdb40
const LETTER = made(FIRST, SECOND)
const MEGABYTE = 1 << 20

describe('a text without half of a pair of surrogates whose other half is not beside it', () => {
  it('leaves out a first half with no second half after it: inside a word, before it and after it', () => {
    expect(withoutLoneHalves(`a${made(FIRST)}b`)).toBe('ab')
    expect(withoutLoneHalves(`${made(FIRST)}ab`)).toBe('ab')
    expect(withoutLoneHalves(`ab${made(FIRST)}`)).toBe('ab')
  })

  it('leaves out a second half with no first half before it: inside a word, before it and after it', () => {
    expect(withoutLoneHalves(`a${made(SECOND)}b`)).toBe('ab')
    expect(withoutLoneHalves(`${made(SECOND)}ab`)).toBe('ab')
    expect(withoutLoneHalves(`ab${made(SECOND)}`)).toBe('ab')
  })

  it('keeps the two that stand together: a text of whole letters is answered as it came', () => {
    const text = `a${LETTER}b${LETTER}${LETTER}`
    expect(withoutLoneHalves(text)).toBe(text)
  })

  it('leaves out the halves on both sides of a whole letter, which stays, and two halves in the wrong order', () => {
    expect(withoutLoneHalves(made(FIRST, FIRST, SECOND, SECOND))).toBe(LETTER)
    expect(withoutLoneHalves(`a${made(SECOND, FIRST)}b`)).toBe('ab')
  })

  it('leaves out the halves on both sides of a joiner or of a control character, which stay', () => {
    expect(withoutLoneHalves(`a${made(FIRST, JOINER, SECOND)}b`)).toBe(`a${made(JOINER)}b`)
    expect(withoutLoneHalves(`a${made(FIRST, CONTROL, SECOND)}b`)).toBe(`a${made(CONTROL)}b`)
  })

  it('keeps a flag of a region whole, and leaves out the first half of a tag mark that has no second half', () => {
    const flag = regionFlag('gbsct')
    expect(withoutLoneHalves(`${flag}${made(TAG_FIRST)}a${made(TAG_FIRST, TAG_FIRST)}`)).toBe(`${flag}a`)
  })

  it('leaves out a megabyte of halves and keeps the letters around them; a megabyte of whole letters is answered as it came', () => {
    expect(withoutLoneHalves(`x${made(FIRST).repeat(MEGABYTE)}y`)).toBe('xy')
    expect(withoutLoneHalves(`x${made(SECOND).repeat(MEGABYTE)}y`)).toBe('xy')
    expect(withoutLoneHalves(`x${made(FIRST, FIRST, SECOND).repeat(MEGABYTE / 4)}y`)).toBe(`x${LETTER.repeat(MEGABYTE / 4)}y`)
    const whole = LETTER.repeat(MEGABYTE / 2)
    expect(withoutLoneHalves(whole)).toBe(whole)
  })

  it('answers what it cleaned once the same way again', () => {
    for (const text of [made(FIRST), made(SECOND, FIRST), made(FIRST, CONTROL, SECOND), made(FIRST, JOINER, SECOND), made(TAG_FIRST, FIRST, SECOND, SECOND)]) {
      expect(withoutLoneHalves(withoutLoneHalves(text))).toBe(withoutLoneHalves(text))
    }
  })
})

describe('a cleaning that takes such halves out together with other units and with the tag marks', () => {
  const clean = cleanerOf({ dropped: new RegExp(String.raw`\u0007`), tagBlock: true, loneHalves: true })

  it('reads a half with the units that go left out, as a flag is read: two halves with a control character between them are one letter', () => {
    expect(clean(made(FIRST, CONTROL, SECOND))).toBe(LETTER)
    expect(clean(`a${made(FIRST, CONTROL, CONTROL)}b${made(CONTROL, SECOND)}`)).toBe('ab')
  })

  it('keeps a flag of a region whole, and leaves out a second half that stands after it and the first half of a tag mark with no second', () => {
    const flag = regionFlag('gbsct')
    expect(clean(`${flag}${made(SECOND)}a${made(TAG_FIRST)}`)).toBe(`${flag}a`)
  })
})

describe('the cleaners that do not ask for it', () => {
  it.each([
    ['a label', (text: string) => cleanText(text, 'label')],
    ['a name', (text: string) => cleanText(text, 'name')],
    ['a text said as one line', oneLine],
    ['the tag marks alone', withoutTagMarks],
  ])('%s keeps a half of a pair that stands alone', (_name, clean) => {
    const text = `a${made(FIRST)}b${made(SECOND)}c`
    expect(clean(text)).toBe(text)
  })
})
