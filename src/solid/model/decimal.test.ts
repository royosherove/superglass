import { describe, expect, it } from 'vitest'
import { Decimal, NUMBER_LETTERS } from './decimal'

const number = new Decimal()

/** What the reader makes of these characters; null where it refuses one of them. */
function read(text: string): number | null {
  number.begin()
  for (let at = 0; at < text.length; at++) if (!number.take(text.charCodeAt(at))) return null
  return number.value()
}

describe('a decimal number is read from its characters', () => {
  it.each([
    ['0', 0],
    ['7', 7],
    ['-12.5', -12.5],
    ['+.5', 0.5],
    ['1.', 1],
    ['1e5', 100_000],
    ['1E5', 100_000],
    ['2.5e-1', 0.25],
    ['2.5e+1', 25],
    ['-0', -0],
    ['0e999', 0],
    ['1e-999', 0],
    ['000123', 123],
    ['16777217', 16_777_216],
    ['0.1', Math.fround(0.1)],
    ['3.4028234663852886e38', 3.4028234663852886e38],
  ])('%s', (text, value) => {
    expect(read(text)).toBe(value)
  })

  it('rounded to 32 bits, as the engine reads the same characters and rounds them', () => {
    let seed = 7
    const next = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647
    for (let n = 0; n < 4000; n++) {
      const value = (next() - 0.5) * 10 ** Math.round(40 * next() - 20)
      for (const text of [String(value), String(Math.fround(value)), value.toExponential(6), value.toPrecision(9), value.toFixed(5)]) {
        if (text.length <= NUMBER_LETTERS) expect([text, read(text)]).toEqual([text, Math.fround(Number(text))])
      }
    }
  })

  it('a number too large for 32 bits is not finite', () => {
    expect(read('1e39')).toBe(Number.POSITIVE_INFINITY)
    expect(read('-1e39')).toBe(Number.NEGATIVE_INFINITY)
  })

  it('of 32 characters at the most', () => {
    expect(read(`1.${'0'.repeat(30)}`)).toBe(1)
    expect(read(`1.${'0'.repeat(31)}`)).toBeNull()
  })

  it.each(['', '.', '-', '+', '+.', '1e', '1e+', '1.5e-'])('"%s" is not yet a number', (text) => {
    expect(read(text)).toBeNaN()
  })

  it.each(['NaN', 'Infinity', 'abc', '1.2.3', '1e5.', '1e5e5', '--1', '1-', '1e--5', 'e5', '.e5', '1,5', '0x10', ' 1', '1 '])('"%s" holds a character that no number has there', (text) => {
    expect(read(text)).toBeNull()
  })

  it('begins anew, with nothing of the number before', () => {
    expect(read('-1.5e-3')).toBe(Math.fround(-0.0015))
    expect(read('2')).toBe(2)
  })
})
