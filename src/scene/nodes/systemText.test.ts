import { describe, expect, it } from 'vitest'
import { LABEL_FONT_FAMILY } from '../fonts'
import { SYSTEM_FONT_FAMILY, systemFont, wrapLines } from './labelText'

/** Every character is 10 wide. */
const measure = (text: string) => Array.from(text).length * 10

describe('wrapping text that is painted with the system’s fonts', () => {
  it('keeps a text that fits on one line', () => {
    expect(wrapLines('Orders שלום', 200, measure)).toEqual(['Orders שלום'])
  })

  it('breaks after white space, and white space at the end of a line takes no room', () => {
    expect(wrapLines('one two three', 70, measure)).toEqual(['one two', 'three'])
    expect(wrapLines('one two   three', 70, measure)).toEqual(['one two', 'three'])
  })

  it('breaks after a hyphen', () => {
    expect(wrapLines('read-only → store', 90, measure)).toEqual(['read-only', '→ store'])
    expect(wrapLines('read-only', 60, measure)).toEqual(['read-', 'only'])
  })

  it('cuts a text without spaces where the line ends, and keeps a word whole on a line wider than the room', () => {
    expect(wrapLines('京都京都京都京都', 30, measure)).toEqual(['京都京', '都京都', '京都'])
    expect(wrapLines('go abcdefgh → stop', 40, measure)).toEqual(['go', 'abcdefgh', '→', 'stop'])
  })

  it('cuts a word of more than 60 letters where the line ends', () => {
    const made = String.fromCodePoint(0x61).repeat(61)
    expect(wrapLines(made, 400, measure)).toEqual([made.slice(0, 40), made.slice(40)])
  })

  it('keeps the line breaks of the text, empty lines included', () => {
    expect(wrapLines('שלום\n\nעולם', 200, measure)).toEqual(['שלום', '', 'עולם'])
  })

  it('never splits an emoji made of several code points', () => {
    const family = '👨‍👩‍👧'
    // Thirteen of them are more than 60 code points: no word, so the line is cut, between two of them.
    const lines = wrapLines(family.repeat(13), 10, () => 100)
    expect(lines).toEqual(Array.from({ length: 13 }, () => family))
  })

  it('always puts at least one character on a line, however narrow', () => {
    const made = String.fromCodePoint(0x61).repeat(61)
    expect(wrapLines(made, 1, measure)).toEqual(Array.from(made))
  })
})

describe('the font asked of the browser', () => {
  it('is the label font at the label’s weight and slant, with the system’s fonts behind it', () => {
    expect(systemFont(48, false, false)).toMatch(/^500 48px 'Barlow Semi Condensed'/)
    expect(systemFont(48, true, true)).toMatch(/^italic 700 48px /)
    expect(systemFont(48, false, false)).toMatch(/system-ui/)
  })

  it('is the family the inline label editor uses, so a label looks the same while it is typed', () => {
    expect(SYSTEM_FONT_FAMILY).toBe(LABEL_FONT_FAMILY)
  })
})
