import { describe, expect, it } from 'vitest'
import type { StatesKey } from '../../cornerMark/key'
import { CARD_GAP, CARD_WIDTH, cardRoom, keyWithRoom } from './room'

/** A key of so many rows, "a" first, and so many states more. */
const keyOf = (rows: number, more = 0): StatesKey => ({ rows: Array.from({ length: rows }, (_, at) => ({ word: String.fromCharCode(97 + at), count: at + 1 })), more })

describe('how tall the card States may be', () => {
  const LOWER = 528
  const LEFT = 12

  it('has the stage down to its lower edge where nothing floats above it, less the gap at the top', () => {
    expect(cardRoom(LOWER, LEFT, [], 0)).toBe(LOWER - CARD_GAP)
  })

  it('ends under what floats in its column above its lower edge, with the gap between them', () => {
    const viewCard = { left: 12, top: 12, right: 352, bottom: 410 }
    expect(cardRoom(LOWER, LEFT, [viewCard], 0)).toBe(LOWER - 410 - CARD_GAP)
  })

  it('leaves free what is kept above it for the legend', () => {
    expect(cardRoom(LOWER, LEFT, [{ left: 12, top: 12, right: 352, bottom: 410 }], 42)).toBe(LOWER - 410 - CARD_GAP - 42)
  })

  it('lets be what stands beside its column, what begins under its lower edge and what has no size', () => {
    const beside = { left: LEFT + CARD_WIDTH, top: 12, right: 900, bottom: 500 }
    const runBar = { left: 12, top: LOWER + 4, right: 654, bottom: LOWER + 42 }
    const away = { left: 12, top: 300, right: 200, bottom: 300 }
    expect(cardRoom(LOWER, LEFT, [beside, runBar, away], 0)).toBe(LOWER - CARD_GAP)
  })

  it('has no room where something in its column reaches down past its lower edge', () => {
    expect(cardRoom(LOWER, LEFT, [{ left: 0, top: 400, right: 900, bottom: 584 }], 0)).toBe(-CARD_GAP)
  })
})

describe('the key as a card of so many lines shows it', () => {
  it('is the whole key where it has the room, and before anything is measured', () => {
    const key = keyOf(8, 3)
    expect(keyWithRoom(key, 9)).toBe(key)
    expect(keyWithRoom(key, Number.POSITIVE_INFINITY)).toBe(key)
    expect(keyWithRoom(keyOf(3), 3)).toEqual(keyOf(3))
  })

  it('gives its last line to the count of every state that has no row', () => {
    expect(keyWithRoom(keyOf(8, 3), 4)).toEqual({ rows: keyOf(3).rows, more: 8 })
    expect(keyWithRoom(keyOf(3), 2)).toEqual({ rows: keyOf(1).rows, more: 2 })
  })

  it('is no key where the room holds not even one row and the count: the card is away', () => {
    for (const lines of [1, 0, -3]) expect(keyWithRoom(keyOf(5, 1), lines)).toBeNull()
    expect(keyWithRoom(keyOf(2), 1)).toBeNull()
    expect(keyWithRoom(keyOf(1), 0)).toBeNull()
    // A key of one row needs one line.
    expect(keyWithRoom(keyOf(1), 1)).toEqual(keyOf(1))
  })
})
