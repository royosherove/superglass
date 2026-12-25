import { describe, expect, it } from 'vitest'
import { madePlain, withoutUnseen } from './unseenSigns'

const from = (...points: number[]): string => String.fromCodePoint(...points)

describe('a copy of a text without the signs that draw nothing', () => {
  it.each([
    ['a space of no width', 0x200b],
    ['a non-joiner and a joiner of no width', 0x200c],
    ['a mark of direction', 0x200f],
    ['an override of direction', 0x202e],
    ['a joiner of words', 0x2060],
    ['a times sign that is not drawn', 0x2062],
    ['a mark of the byte order', 0xfeff],
    ['a soft hyphen', 0xad],
    ['a null', 0x0],
    ['an escape', 0x1b],
    ['a delete', 0x7f],
    ['a control sign of the second set', 0x85],
    ['a selector of a variant', 0xfe0f],
    ['a joiner of graphemes', 0x34f],
    ['a tag', 0xe0041],
  ])('has no %s', (_name, point) => {
    expect(withoutUnseen(`ab${from(point)}cd`)).toBe('abcd')
  })

  it('keeps the line feed, the carriage return and the tab, so that its lines are the lines of the text', () => {
    const text = `one\ttwo\r\nthree${from(0x200b)}\n${from(0xfeff)}four`
    expect(withoutUnseen(text)).toBe('one\ttwo\r\nthree\nfour')
    expect(withoutUnseen(text).split('\n')).toHaveLength(text.split('\n').length)
  })

  it('keeps every sign that draws: letters of other scripts, an emoji, a line separator, a blank that does not break', () => {
    const text = `caf${from(0xe9)} ${from(0x4f60, 0x597d)} ${from(0x1f600)}${from(0x2028)}${from(0xa0)}end`
    expect(withoutUnseen(text)).toBe(text)
  })
})

describe('what a check for secrets reads of a text', () => {
  it.each([
    ['letters and digits of full width', [0xff21, 0xff42, 0xff13], 'Ab3'],
    ['letters and digits of one width of the mathematical set', [0x1d670, 0x1d68b, 0x1d7f9], 'Ab3'],
    ['bold letters of the mathematical set', [0x1d400, 0x1d41b], 'Ab'],
    ['letters in a circle', [0x24b6, 0x24d1], 'Ab'],
    ['a mark of full width', [0xff1d, 0xff3f, 0xff0d], '=_-'],
  ])('reads %s as the plain ones', (_name, points, plain) => {
    expect(madePlain(from(...points))).toBe(plain)
  })

  it('has no sign that draws nothing, also between two letters of full width', () => {
    expect(madePlain(`${from(0xff21, 0x200b, 0xff42)}c${from(0xad)}d`)).toBe('Abcd')
  })

  it('keeps the lines of the text: no sign becomes a line feed or a carriage return', () => {
    const text = `one\r\ntwo${from(0x2028)}three\n${from(0xff21)}`
    expect(madePlain(text).split('\n')).toHaveLength(3)
    for (let point = 0; point < 0x110000; point += point === 0xd7ff ? 0x801 : 1) {
      if (point === 10 || point === 13) continue
      if (/[\n\r]/.test(from(point).normalize('NFKC'))) throw new Error(`the sign ${point.toString(16)} becomes a line end`)
    }
  })
})
