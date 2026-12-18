import { describe, expect, it } from 'vitest'
import { chance, seedOf, within } from './seed'

/** The first numbers of the generator that a text seeds. */
function numbersOf(text: string, count: number): number[] {
  const next = chance(seedOf(text))
  return Array.from({ length: count }, () => next())
}

describe('the seed of a text', () => {
  it('is FNV-1a over the text, as an unsigned number of 32 bits', () => {
    expect(seedOf('')).toBe(0x811c9dc5)
    expect(seedOf('a')).toBe(0xe40c292c)
    expect(seedOf('foobar')).toBe(0xbf9cf968)
  })

  it('reads every code unit, of a letter of two units too', () => {
    const twoUnits = String.fromCharCode(0xd83d, 0xde00)
    expect(seedOf(twoUnits)).not.toBe(seedOf(String.fromCharCode(0xd83d)))
    for (const text of [twoUnits, 'n1|side|0|3', String.fromCharCode(0xffff, 0)]) {
      const seed = seedOf(text)
      expect(Number.isInteger(seed)).toBe(true)
      expect(seed).toBeGreaterThanOrEqual(0)
      expect(seed).toBeLessThan(2 ** 32)
    }
  })
})

describe('the numbers of a seed', () => {
  it('are the same for the same text, twice and in a fresh generator', () => {
    const next = chance(seedOf('n1|side|0|0'))
    const once = [next(), next(), next(), next()]
    expect(numbersOf('n1|side|0|0', 4)).toEqual(once)
    expect(numbersOf('n1|side|0|0', 4)).toEqual(once)
  })

  it('are other numbers for another text', () => {
    expect(numbersOf('n1|side|0|1', 4)).not.toEqual(numbersOf('n1|side|0|0', 4))
    expect(numbersOf('n2|side|0|0', 4)).not.toEqual(numbersOf('n1|side|0|0', 4))
  })

  it('are these numbers on every machine', () => {
    expect(numbersOf('n1|side|0|0', 3)).toEqual([0.09941367548890412, 0.2502065876033157, 0.07421045028604567])
    expect(numbersOf('', 3)).toEqual([0.6112444521859288, 0.4935242917854339, 0.7740248835179955])
  })

  it('lie from 0 to under 1', () => {
    for (const value of numbersOf('n1|run|7', 20_000)) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    }
  })

  it('go on from a seed that is no whole number of 32 bits as from that number cut to 32 bits', () => {
    expect(chance(2 ** 32 + 5.75)()).toBe(chance(5)())
    expect(chance(Number.NaN)()).toBe(chance(0)())
  })
})

describe('a number within a reach', () => {
  it('takes one number and lies from -x to +x', () => {
    let taken = 0
    const real = chance(seedOf('n1|edge|2'))
    const next = (): number => {
      taken += 1
      return real()
    }
    for (let i = 0; i < 5_000; i++) expect(Math.abs(within(next, 1.6))).toBeLessThanOrEqual(1.6)
    expect(taken).toBe(5_000)
  })

  it('is the least at 0, nought at a half and nearly the most just under 1', () => {
    expect(within(() => 0, 2)).toBe(-2)
    expect(Math.abs(within(() => 0.5, 2))).toBe(0)
    expect(within(() => 0.75, 2)).toBe(1)
  })
})
