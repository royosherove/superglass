import { describe, expect, it } from 'vitest'
import { candidates, firstCandidate, wish, type CandidatesOf } from './bar'

const stage = { width: 1000, height: 600 }
const size = { width: 400, height: 38 }
const at = (x: number, y: number, width = 100, height = 60) => ({ x, y, width, height })

describe('the first wish of a thing that follows the selection', () => {
  it('stands above the selection, centred on it, its gap away', () => {
    expect(wish(at(450, 300), size, stage, 'above', null, 28)).toEqual({ box: { x: 300, y: 234, ...size }, side: 'above' })
  })

  it('stands below where above has no room', () => {
    expect(wish(at(450, 40), size, stage, 'above', null, 28)).toEqual({ box: { x: 300, y: 128, ...size }, side: 'below' })
  })

  it('stays below while above offers less than 16 px, and goes back up at 16', () => {
    expect(wish(at(450, 89), size, stage, 'above', 'below', 28).side).toBe('below')
    expect(wish(at(450, 90), size, stage, 'above', 'below', 28).side).toBe('above')
    expect(wish(at(450, 89), size, stage, 'above', null, 28).side).toBe('above')
  })

  it('is pinned to the top edge, over the selection, where neither side has room', () => {
    expect(wish(at(100, 20, 800, 560), size, stage, 'above', null, 28)).toEqual({ box: { x: 300, y: 8, ...size }, side: 'above' })
  })

  it('is centred on the part of the selection in sight and kept 8 px inside the stage', () => {
    expect(wish(at(-300, 300, 400, 60), size, stage, 'above', null, 28).box.x).toBe(8)
    expect(wish(at(900, 300, 400, 60), size, stage, 'above', null, 28).box.x).toBe(592)
  })

  it('is centred on the stage where it is wider than the stage', () => {
    expect(wish(at(100, 300), { width: 1100, height: 38 }, stage, 'above', null, 28).box.x).toBe(-50)
  })

  it('wishes the other side first where its declaration says so', () => {
    expect(wish(at(450, 300), size, stage, 'below', null, 28)).toEqual({ box: { x: 300, y: 388, ...size }, side: 'below' })
  })
})

describe('the candidates, in the order tried', () => {
  const of: CandidatesOf = { bounds: at(450, 300), size, stage, wished: 'above', flips: true, slides: true, previous: null, gap: 28, off: [] }

  it('are the wish, then the other side', () => {
    expect(candidates(of).map(({ box, side }) => [box.x, box.y, side])).toEqual([[300, 234, 'above'], [300, 388, 'below']])
  })

  it('leave the other side out where the thing may not flip, or does not fit there', () => {
    expect(candidates({ ...of, flips: false })).toHaveLength(1)
    expect(candidates({ ...of, bounds: at(450, 520) })).toHaveLength(1)
  })

  it('go on with the places just off each box in the way, the nearest first, straight down or up before aside', () => {
    const inTheWay = { x: 250, y: 220, width: 300, height: 60 }
    const places = candidates({ ...of, flips: false, off: [inTheWay] }).slice(1).map(({ box }) => [box.x, box.y])
    expect(places.slice(0, 3)).toEqual([[300, 280], [300, 182], [550, 234]])
    expect(places).not.toContainEqual([300, 234])
  })

  it('never leave the stage but for its margin', () => {
    const places = candidates({ ...of, off: [{ x: 0, y: 0, width: 1000, height: 240 }, { x: 900, y: 500, width: 100, height: 100 }] })
    for (const { box } of places.slice(1)) {
      expect(box.x).toBeGreaterThanOrEqual(8)
      expect(box.x + box.width).toBeLessThanOrEqual(992)
      expect(box.y).toBeGreaterThanOrEqual(8)
      expect(box.y + box.height).toBeLessThanOrEqual(592)
    }
  })

  it('have no place aside for a thing that may not slide', () => {
    expect(candidates({ ...of, slides: false, off: [{ x: 250, y: 220, width: 300, height: 60 }] })).toHaveLength(2)
  })
})

describe('the first candidate that passes, asked without making them all', () => {
  /** Boxes to keep off, the same at every run: 40 of them over the stage, as the shapes of a crowded drawing lie. */
  const crowd = Array.from({ length: 40 }, (_, n) => at(20 + ((n * 197) % 900), 30 + ((n * 131) % 520), 60 + (n % 3) * 20, 40 + (n % 2) * 20))
  const lies = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
  const asked: CandidatesOf = { bounds: at(450, 300), size, stage, wished: 'above', flips: true, slides: true, previous: null, gap: 28, off: crowd }

  it.each([120, 200, 280, 400])('is the first of the whole list that passes, for a thing %i px wide among 40 boxes, whatever is asked', (width) => {
    const these = { ...asked, size: { width, height: 38 } }
    const clearOfAll = ({ box }: { box: typeof size & { x: number; y: number } }) => !crowd.some((one) => lies(box, one))
    const farRight = ({ box }: { box: { x: number } }) => box.x > 500
    for (const passes of [clearOfAll, farRight, () => true, () => false]) {
      expect(firstCandidate(these, passes)).toEqual(candidates(these).find(passes) ?? null)
    }
  })

  it('finds a place among those slid to only for a thing that may slide', () => {
    const noWishOrFlip = ({ box }: { box: { y: number } }) => box.y !== 234 && box.y !== 388
    expect(firstCandidate(asked, noWishOrFlip)).not.toBeNull()
    expect(firstCandidate({ ...asked, slides: false }, noWishOrFlip)).toBeNull()
  })
})
