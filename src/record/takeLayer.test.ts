import { describe, expect, it } from 'vitest'
import type { ID } from '../model/types'
import { TAKE_GAP_MS } from './take'
import type { At, Take } from './take'
import { layerAt, noteLayer, TAKE_LAYER_MOST } from './takeLayer'
import { stillTake } from './takeWrittenTestkit'

/** A take of the still drawing with this track of the layer in hand. */
const inHand = (layer: ReadonlyArray<At<ID>>): Take => ({ ...stillTake(), layer })

describe('the layer in hand at a millisecond of a take', () => {
  const take = inHand([
    { ms: 0, is: 'cellar' },
    { ms: 300, is: 'loft' },
  ])

  it.each([
    ['at the press', 0, 'cellar'],
    ['before the change', 299, 'cellar'],
    ['at the change', 300, 'loft'],
    ['after the last entry', 9_000, 'loft'],
  ])('is, %s, the last that was noted', (_, ms, layer) => {
    expect(layerAt(take, ms)).toBe(layer)
  })

  it('is none in a take that holds no track, and before the first entry of one that begins later', () => {
    expect(layerAt(stillTake(), 500)).toBeNull()
    expect(layerAt(inHand([{ ms: 40, is: 'loft' }]), 39)).toBeNull()
  })

  it('is found by halving: at most 16 entries read of as many as a track may hold', () => {
    const long = inHand(Array.from({ length: TAKE_LAYER_MOST }, (_, at) => ({ ms: at * 33, is: `floor-${at}` })))
    let read = 0
    expect(layerAt(long, 33 * 9_000, () => void (read += 1))).toBe('floor-9000')
    expect(read).toBeLessThanOrEqual(16)
  })
})

describe('the track of the layer in hand while a take is made', () => {
  it('begins with the layer at the press, and holds that entry alone where the layer never changes', () => {
    const noted = noteLayer('cellar')
    for (const ms of [40, 80, 5_000]) noted.looked(ms, 'cellar', false)
    noted.looked(6_000, 'cellar', true)
    expect(noted.track).toEqual([{ ms: 0, is: 'cellar' }])
  })

  it('takes a change with its whole millisecond, one a gap of the pace of a take, and the look at Stop however short the time', () => {
    const noted = noteLayer('cellar')
    noted.looked(100.7, 'loft', false)
    noted.looked(100.7 + TAKE_GAP_MS / 2, 'roof', false)
    noted.looked(110, 'cellar', true)
    expect(noted.track).toEqual([
      { ms: 0, is: 'cellar' },
      { ms: 100, is: 'loft' },
      { ms: 110, is: 'cellar' },
    ])
  })

  it('holds no entry where no layer is in hand', () => {
    const noted = noteLayer('')
    noted.looked(100, '', false)
    expect(noted.track).toEqual([])
  })

  it('takes no more entries than a track may hold', () => {
    const noted = noteLayer('cellar')
    for (let at = 1; at <= TAKE_LAYER_MOST + 5; at += 1) noted.looked(at * 40, at % 2 ? 'loft' : 'cellar', false)
    expect(noted.track).toHaveLength(TAKE_LAYER_MOST)
  })
})
