import { describe, expect, it } from 'vitest'
import type { Hover } from '../store/canvasToolsHidden'
import type { At, Take } from './take'
import { holdsHover, hoverAt, hoverOf, NOTHING_HOVERED, noteHover, sameHover, TAKE_HOVER_MOST, takeShowsHover, withBand, withLitLoop } from './takeHover'
import { stillTake } from './takeWrittenTestkit'

const shape = (nodeId: string): Hover => ({ nodeId, edgeId: null, loopId: null })
const line = (edgeId: string): Hover => ({ nodeId: null, edgeId, loopId: null })
const loop = (loopId: string): Hover => ({ nodeId: null, edgeId: null, loopId })
/** Nothing under the pointer and no loop picked, and this loop lit. */
const lit = (litLoopId: string): Hover => ({ ...NOTHING_HOVERED, litLoopId })
/** A take of the still drawing with this track of the hover. */
const hovering = (track: ReadonlyArray<At<Hover>>): Take => ({ ...stillTake(), hover: track })

describe('what was under the pointer at a millisecond of a take', () => {
  const oven = shape('oven')
  const chute = line('chute')
  const take = hovering([
    { ms: 200, is: oven },
    { ms: 450, is: chute },
    { ms: 700, is: loop('retry') },
  ])

  it.each([
    ['before the first entry', 199, NOTHING_HOVERED],
    ['at the first entry', 200, oven],
    ['between two entries', 449, oven],
    ['at the second entry', 450, chute],
    ['after the last entry', 9_000, take.hover?.[2].is],
  ])('is, %s, the object that the take holds', (_, ms, held) => {
    expect(hoverAt(take, ms)).toBe(held)
  })

  it('is nothing at every millisecond of a take that holds no track', () => {
    expect(hoverAt(stillTake(), 0)).toBe(NOTHING_HOVERED)
    expect(hoverAt(stillTake(), 500)).toBe(NOTHING_HOVERED)
  })

  it('reads at most 16 entries of a track of 18,001, and at most 11 of a track of 1,000', () => {
    const reads = (length: number): number => {
      const long = hovering(Array.from({ length }, (_, at) => ({ ms: at * 33, is: shape(`s${at}`) })))
      let most = 0
      for (const ms of [0, 1, 33 * (length >> 1), 33 * (length - 1), 33 * (length - 1) + 5]) {
        let read = 0
        hoverAt(long, ms, () => void (read += 1))
        most = Math.max(most, read)
      }
      return most
    }
    expect(TAKE_HOVER_MOST).toBe(18_001)
    expect(reads(TAKE_HOVER_MOST)).toBeLessThanOrEqual(16)
    expect(reads(1_000)).toBeLessThanOrEqual(11)
  })
})

describe('two entries of the hover', () => {
  it.each([
    ['the same object', oneShape(), undefined, true],
    ['the same three ids', { nodeId: 'oven', edgeId: 'chute', loopId: 'retry' }, { nodeId: 'oven', edgeId: 'chute', loopId: 'retry' }, true],
    ['another shape', shape('oven'), shape('sieve'), false],
    ['another connector', line('chute'), line('duct'), false],
    ['another loop', loop('retry'), loop('rework'), false],
    ['a shape and a connector of one id', shape('oven'), line('oven'), false],
    ['a shape and nothing', shape('oven'), NOTHING_HOVERED, false],
    ['the same lit loop', lit('reheat'), lit('reheat'), true],
    ['another lit loop', lit('reheat'), lit('rework'), false],
    ['a lit loop and nothing', lit('reheat'), NOTHING_HOVERED, false],
    ['a shape with a lit loop and the same shape without it', withLitLoop(shape('oven'), 'reheat'), shape('oven'), false],
    ['the same band', withBand(NOTHING_HOVERED, 'rent'), withBand(NOTHING_HOVERED, 'rent'), true],
    ['another band', withBand(NOTHING_HOVERED, 'rent'), withBand(NOTHING_HOVERED, 'food'), false],
    ['a band and nothing', withBand(NOTHING_HOVERED, 'rent'), NOTHING_HOVERED, false],
    ['a loop that is lit and the same loop picked', lit('reheat'), loop('reheat'), false],
  ])('say the same or not: %s', (_, a, b, same) => {
    expect(sameHover(a, b ?? a)).toBe(same)
  })

  it('hold something where a shape, a connector or a loop is named, and nothing else', () => {
    expect([shape('oven'), line('chute'), loop('retry'), NOTHING_HOVERED].map(holdsHover)).toEqual([true, true, true, false])
  })

  it('hold something where a lit loop alone is named', () => {
    expect(holdsHover(lit('reheat'))).toBe(true)
  })

  it('hold something where the band of a Sankey alone is named, and bear no key of it where none is', () => {
    expect(holdsHover(withBand(NOTHING_HOVERED, 'rent'))).toBe(true)
    expect(withBand(NOTHING_HOVERED, null)).toBe(NOTHING_HOVERED)
  })

  it('bear the loop that is lit as a fourth id, and no key of it where none is lit: then the entry is the very object that it was', () => {
    const held = shape('oven')
    expect(withLitLoop(held, null)).toBe(held)
    expect('litLoopId' in withLitLoop(held, null)).toBe(false)
    expect(withLitLoop(held, 'reheat')).toEqual({ nodeId: 'oven', edgeId: null, loopId: null, litLoopId: 'reheat' })
    expect(held).toEqual({ nodeId: 'oven', edgeId: null, loopId: null })
  })

  it('are read from the three fields of the store, and from nothing else', () => {
    const store = { hoveredNodeId: 'oven', hoveredEdgeId: null, pickedHomeLoopId: 'retry', selection: { nodeIds: ['sieve'], edgeIds: [] } }
    expect(hoverOf(store)).toEqual({ nodeId: 'oven', edgeId: null, loopId: 'retry' })
  })
})

function oneShape(): Hover {
  return shape('oven')
}

describe('whether a film of a take can show its hover', () => {
  it.each([
    ['a take with no track', undefined, false],
    ['a track of entries of nothing', [{ ms: 0, is: NOTHING_HOVERED }], false],
    ['a shape', [{ ms: 5, is: shape('oven') }], true],
    ['a connector', [{ ms: 5, is: line('chute') }], true],
    ['a loop after an entry of nothing', [{ ms: 0, is: NOTHING_HOVERED }, { ms: 5, is: loop('retry') }], true],
    ['a band and nothing else, of which a film draws nothing', [{ ms: 5, is: withBand(NOTHING_HOVERED, 'rent') }], false],
    ['a lit loop and nothing else', [{ ms: 5, is: lit('reheat') }, { ms: 9, is: NOTHING_HOVERED }], true],
  ])('%s', (_, track, shows) => {
    expect(takeShowsHover(track ? hovering(track) : stillTake())).toBe(shows)
  })

  it('is found once a take: asked again, no entry is read', () => {
    let read = 0
    const entry = { ms: 0, is: shape('oven') }
    const track = [
      Object.defineProperty({ ms: 0 }, 'is', {
        get: () => {
          read += 1
          return entry.is
        },
      }) as At<Hover>,
    ]
    const take = hovering(track)
    expect(takeShowsHover(take)).toBe(true)
    const first = read
    expect(takeShowsHover(take)).toBe(true)
    expect(read).toBe(first)
  })
})

describe('the track of the hover while a take is made', () => {
  it('begins with what stood at the press, at nought, and holds nothing where nothing stood', () => {
    const oven = shape('oven')
    const track = noteHover(oven).track
    expect(track).toEqual([{ ms: 0, is: oven }])
    expect(track[0].is).toBe(oven)
    expect(noteHover(NOTHING_HOVERED).track).toEqual([])
  })

  it('notes a change once a whole gap has passed, a leaving as an entry of nothing, and the same again not at all', () => {
    const noted = noteHover(NOTHING_HOVERED)
    noted.looked(100, shape('oven'), false)
    noted.looked(150, shape('oven'), false)
    noted.looked(200, NOTHING_HOVERED, false)
    expect(noted.track).toEqual([
      { ms: 100, is: shape('oven') },
      { ms: 200, is: NOTHING_HOVERED },
    ])
  })

  it('notes one entry of two changes inside one gap, and the look at Stop however short the gap', () => {
    const noted = noteHover(NOTHING_HOVERED)
    noted.looked(100, shape('oven'), false)
    noted.looked(110, line('chute'), false)
    noted.looked(120, loop('retry'), false)
    noted.looked(125.7, loop('rework'), true)
    expect(noted.track).toEqual([
      { ms: 100, is: shape('oven') },
      { ms: 125, is: loop('rework') },
    ])
  })

  it('notes a loop that lit up as the three are noted: once a whole gap has passed, its going as an entry of nothing, and the same again not at all', () => {
    const noted = noteHover(lit('reheat'))
    noted.looked(10, NOTHING_HOVERED, false)
    noted.looked(100, NOTHING_HOVERED, false)
    noted.looked(150, lit('rework'), false)
    noted.looked(190, lit('rework'), false)
    noted.looked(191.4, withLitLoop(shape('oven'), 'rework'), true)
    expect(noted.track).toEqual([
      { ms: 0, is: lit('reheat') },
      { ms: 100, is: NOTHING_HOVERED },
      { ms: 150, is: lit('rework') },
      { ms: 191, is: { nodeId: 'oven', edgeId: null, loopId: null, litLoopId: 'rework' } },
    ])
  })

  it('ends at its bound with an entry of nothing and takes no more, whatever comes', () => {
    const noted = noteHover(NOTHING_HOVERED)
    for (let at = 1; at <= TAKE_HOVER_MOST + 5; at += 1) noted.looked(at * 40, shape(`s${at}`), false)
    noted.looked((TAKE_HOVER_MOST + 9) * 40, shape('late'), true)
    expect(noted.track).toHaveLength(TAKE_HOVER_MOST)
    expect(noted.track[TAKE_HOVER_MOST - 2].is).toEqual(shape(`s${TAKE_HOVER_MOST - 1}`))
    expect(noted.track[TAKE_HOVER_MOST - 1]).toEqual({ ms: TAKE_HOVER_MOST * 40, is: NOTHING_HOVERED })
    expect(noted.track[TAKE_HOVER_MOST - 1].is).toBe(NOTHING_HOVERED)
  })
})
