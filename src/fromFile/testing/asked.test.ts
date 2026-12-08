import { describe, expect, it } from 'vitest'
import { timesAsked, unitsAsked } from './asked'

describe('the units of text that patterns are asked of', () => {
  it('counts an ask to where its match ends, and to the end of the text where it finds none', () => {
    expect(unitsAsked(() => /b/.test('abc'))).toBe(2)
    expect(unitsAsked(() => /x/.test('abc'))).toBe(3)
  })

  it('counts each ask of a pattern that goes through a text from where the ask before it ended', () => {
    expect(unitsAsked(() => 'ab  cd'.replace(/\s+/g, ' '))).toBe(6)
    expect(unitsAsked(() => Array.from('a bc d'.matchAll(/[a-z]+/g)))).toBe(6)
  })

  it('counts a split by a pattern as the engine works it: one place for each ask that finds nothing there', () => {
    expect(unitsAsked(() => `${'b'.repeat(1000)}a`.split(/a/))).toBe(1001)
  })

  it('counts the asks themselves: empty lines are asked many times of no unit', () => {
    const asks = () => ['', '', ''].map((line) => /a/.test(line))
    expect(unitsAsked(asks)).toBe(0)
    expect(timesAsked(asks)).toBe(3)
  })

  it('counts nothing where no pattern is asked, and leaves the engine as it was where the function throws', () => {
    const exec = RegExp.prototype.exec
    expect(unitsAsked(() => 'a b'.split(' '))).toBe(0)
    expect(() =>
      unitsAsked(() => {
        throw new Error('stopped')
      }),
    ).toThrow('stopped')
    expect(RegExp.prototype.exec).toBe(exec)
  })
})
