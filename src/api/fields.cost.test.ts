import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { showLines, showWhole } from './fields'

/**
 * What a name of marks that are not seen costs to write out. Written out, a mark takes six letters, so such a
 * name is six times as long as it was: that is its length, and it stays. Its time is held here against the
 * time of a name of as many plain letters, both read as the quickest of several runs on the same machine.
 */

const B = String.fromCharCode(92)
const MARK = String.fromCharCode(0x202e)
/** The mark as it is written out: a backslash, the letter u and its four digits. */
const WRITTEN = `${B}u202e`

describe('a run of marks that are not seen', () => {
  it('is written out to the letter as mark by mark: six letters a unit, twice for a mark of two units', () => {
    expect(showWhole(`a${MARK.repeat(3)}b`)).toBe(`"a${WRITTEN.repeat(3)}b"`)
    expect(showWhole(`${MARK}${String.fromCodePoint(0xe0001)}${MARK}c`)).toBe(`"${WRITTEN}${B}udb40${B}udc01${WRITTEN}c"`)
    expect(showLines(`a\n${MARK}${MARK}\tb`)).toBe(`a\n${WRITTEN}${WRITTEN}\tb`)
    expect(showWhole(MARK.repeat(10_000))).toBe(`"${WRITTEN.repeat(10_000)}"`)
  })

  itByTheClock('is written out in one pass: ten thousand marks take under forty times what ten thousand letters take', () => {
    const hundredTimes = (name: string) => () => {
      for (let time = 0; time < 100; time += 1) showWhole(name)
    }
    const letters = quickestOf(15, hundredTimes('x'.repeat(10_000)), steadyMs)
    const marks = quickestOf(15, hundredTimes(MARK.repeat(10_000)), steadyMs)
    expect(marks).toBeLessThan(letters * 40)
  })
})
