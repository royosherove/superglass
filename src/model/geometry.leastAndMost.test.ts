import { describe, expect, it } from 'vitest'
import { leastAndMost } from './geometry'

describe('the least and the most of a list of numbers', () => {
  it.each<[string, number[]]>([
    ['three numbers', [3, -2, 7.5]],
    ['one number', [4]],
    ['no number', []],
    ['both zeros', [0, -0]],
    ['a list with what is no number', [1, Number.NaN, 2]],
  ])('are what Math.min and Math.max answer for %s', (_, numbers) => {
    expect(leastAndMost(numbers)).toEqual({ least: Math.min(...numbers), most: Math.max(...numbers) })
  })

  it('are read from whatever hands its numbers one by one', () => {
    expect(leastAndMost(new Set([5, 1, 9]))).toEqual({ least: 1, most: 9 })
  })

  it('are found in a list of 200,000 numbers', () => {
    const numbers = Array.from({ length: 200_000 }, (_, at) => at - 100_000)
    expect(leastAndMost(numbers)).toEqual({ least: -100_000, most: 99_999 })
  })
})
