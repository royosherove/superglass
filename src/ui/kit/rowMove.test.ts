import { describe, expect, it } from 'vitest'
import { rowMove } from './rowMove'

describe('rowMove', () => {
  it('goes one row up or down and stays at either end', () => {
    expect([0, 1, 2].map((from) => rowMove('ArrowDown', from, 3))).toEqual([1, 2, 2])
    expect([0, 1, 2].map((from) => rowMove('ArrowUp', from, 3))).toEqual([0, 0, 1])
  })

  it('Home and End go to the ends of the list', () => {
    expect(rowMove('Home', 1, 3)).toBe(0)
    expect(rowMove('End', 1, 3)).toBe(2)
  })

  it('any other key moves nothing', () => {
    expect(['Enter', ' ', 'ArrowLeft', 'PageDown'].map((key) => rowMove(key, 1, 3))).toEqual([null, null, null, null])
  })
})
