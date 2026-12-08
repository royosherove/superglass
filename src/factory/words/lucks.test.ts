import { describe, expect, it } from 'vitest'
import { luckNumbers, lucksCount, lucksNamed, lucksOf, spanRange } from './lucks'

const HOUR = 3600
const DAY = 86_400

describe('a count of lucks in words', () => {
  it('is a count with its noun: never a share, never "37/40", never "always" or "never"', () => {
    expect(lucksOf(37, 40)).toBe('37 of 40 runs')
    expect(lucksOf(40, 40)).toBe('all 40 runs')
    expect(lucksOf(0, 40)).toBe('none of 40 runs')
    expect(lucksOf(1, 40)).toBe('1 of 40 runs')
    for (let n = 0; n <= 40; n++) expect(lucksOf(n, 40)).not.toMatch(/%|\/|always|never/)
  })

  it('says the count alone where the sentence has named the lucks', () => {
    expect(lucksCount(37, 40)).toBe('37')
    expect(lucksCount(40, 40)).toBe('all 40')
    expect(lucksCount(0, 40)).toBe('none')
  })

  it('names lucks by their numbers, ten at most where a list is cut', () => {
    expect(lucksNamed([17])).toBe('run 17')
    expect(lucksNamed([4, 15, 20])).toBe('runs 4, 15, 20')
    expect(luckNumbers([19, 32])).toBe('19, 32')
    expect(lucksNamed([3, 4, 5, 8, 9, 13, 15, 18, 19, 20, 21, 22], 10)).toBe('runs 3, 4, 5, 8, 9, 13, 15, 18, 19, 20 and 2 more')
  })

  it('says two lengths of time as one range, with the unit once where they share it', () => {
    expect(spanRange(3.1 * DAY, 7.1 * DAY)).toBe('3.1 to 7.1 days')
    expect(spanRange(2.3 * HOUR, 3.1 * HOUR)).toBe('2.3 to 3.1 h')
    expect(spanRange(51 * 60, 1.9 * HOUR)).toBe('51 min to 1.9 h')
    expect(spanRange(1 * DAY, 3 * DAY)).toBe('1 to 3 days')
    expect(spanRange(8 * HOUR, 8 * HOUR)).toBe('8 h')
  })
})
