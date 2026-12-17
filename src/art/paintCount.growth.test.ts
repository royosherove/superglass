import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestAndLast, quickestOf, steadyMs } from '../testing/time'
import { mayReadLabel, paintOf } from './paintCount'
import {
  CARRIES_A_TEXT,
  colonsBehindEscapes,
  DASHED,
  dashPatternsBeforeBlanks,
  escapesBeforeOneColon,
  linesOfAPath,
  namesWithoutEnd,
  outlineNamedOnce,
  outlinesNamed,
  pointsOfALine,
} from './testing/longTexts'

/**
 * The count's own time grows with a text's length, not with its square. ./paintCount.work.test.ts holds the units
 * that the count looks at; a clock holds what those rows cannot see: what an engine pays beside the looks. A
 * question of the whole text that is asked before a loop and read inside it is asked again at every round, once
 * the engine has made the loop fast. A bound here is of how the time GROWS between two lengths, never of
 * milliseconds alone: a busy machine makes both lengths slower. This file never loads ./testing/lookedAt: that
 * instrument swaps methods of every string, and every later clock of its worker is untrue. The five rows of round
 * brackets stay the first rows: an engine that has counted one long label first keeps what makes the label's row
 * quick, over slow lines too, so a row before them that counts a long label could turn that row green by itself.
 * The two times are read on the processor's clock: on the wall's, the long text's runs wait for other programs
 * more often than the short text's, and the waiting counts as growth.
 */

const FEW = 16_384
const MANY = FEW * 16
/**
 * Sixteen times the text costs sixteen times the time by its length and 256 times by its square. The bound stands
 * four times away from each: a busy machine can make the runs of one length twice as slow as the other's, on the
 * processor's clock too.
 */
const DEAREST = 64

/**
 * How many times dearer the count of `write(MANY)` is than that of `write(FEW)`: the least of sixty runs of the
 * short text and of five of the long one. Two small texts come first, never a long one: they make the count's
 * loops fast the way that asks a question of the text again at every round, where an engine that meets a long
 * text first keeps the answer. The short text takes sixty runs because code is slower in its first dozens of runs
 * than it can be (../testing/time.ts), and a short text that is read too slow hides a square.
 */
function timesDearer(write: (count: number) => string): number {
  for (const small of [64, 1_024]) paintOf(write(small), () => 0)
  const [few, many] = [write(FEW), write(MANY)]
  const least = quickestOf(60, () => paintOf(few, () => 0), steadyMs)
  const { ms, last } = quickestAndLast(5, () => paintOf(many, () => 0), steadyMs)
  expect(last).toBeTypeOf('number')
  return ms / least
}

describe('the time that the count takes over a long text', () => {
  itByTheClock.each(Object.entries(CARRIES_A_TEXT))('grows with the round brackets in %s', (_place, carry) => {
    expect(timesDearer((pairs) => carry('()'.repeat(pairs)))).toBeLessThan(DEAREST)
  })

  itByTheClock('grows with the outlines that a text names and does not write', () => {
    expect(timesDearer((units) => outlinesNamed(units / 128))).toBeLessThan(DEAREST)
  })

  itByTheClock('grows with the dash patterns that an animation writes before blanks', () => {
    expect(timesDearer((units) => dashPatternsBeforeBlanks(units / 16))).toBeLessThan(DEAREST)
  })

  itByTheClock('grows with the names that a DOCTYPE begins and does not end', () => {
    expect(timesDearer((units) => namesWithoutEnd(units / 128))).toBeLessThan(DEAREST)
  })

  itByTheClock('grows with the letters behind an outline that a text names once', () => {
    expect(timesDearer((units) => outlineNamedOnce(units * 4))).toBeLessThan(DEAREST)
  })

  itByTheClock.each([
    ['the lines of a path', (units: number) => linesOfAPath(units)],
    ['the lines of a path under a dash', (units: number) => linesOfAPath(units, DASHED)],
    ['the points of a line', pointsOfALine],
  ])('grows with %s: each number of an outline is read once', (_, write) => {
    expect(timesDearer(write)).toBeLessThan(DEAREST)
  })

  itByTheClock('grows with the colons of a style that stand behind escapes', () => {
    expect(timesDearer((units) => colonsBehindEscapes(units / 16))).toBeLessThan(DEAREST)
  })

  itByTheClock('grows with the escapes of a style that stand before one colon', () => {
    expect(timesDearer((units) => escapesBeforeOneColon(units / 4))).toBeLessThan(DEAREST)
  })
})

describe('whether a text may read a label', () => {
  /** The reader as it stood before: the stroke is asked before the loop and read at every bracket. */
  function before(text: string): boolean {
    const escapes = text.includes('\\')
    for (let bracket = text.indexOf('('); bracket >= 0; bracket = text.indexOf('(', bracket + 1)) {
      if (escapes || /attr$/i.test(text.slice(0, bracket))) return true
    }
    return false
  }

  it('is answered as before for every text of up to six units over eight letters', () => {
    const LETTERS = ['\\', 'a', 't', 'r', 'T', 'x', '(', ')']
    const texts = ['']
    for (let at = 0; at < texts.length; at += 1) {
      if (texts[at].length < 6) for (const letter of LETTERS) texts.push(texts[at] + letter)
    }
    expect(texts).toHaveLength(299_593)
    expect(texts.filter((text) => mayReadLabel(text) !== before(text))).toEqual([])
  })
})
