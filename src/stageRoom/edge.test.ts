import { describe, expect, it } from 'vitest'
import { atEdge, atHome } from './edge'

const free = { x: 0, y: 40, width: 900, height: 500 }
const size = { width: 200, height: 80 }
const first = (edge: 'above' | 'below' | 'left' | 'right', along: 'start' | 'center' | 'end') => {
  const { box } = atEdge(free, size, { at: 'edge', edge, along }, 12, false, [])[0]
  return [box.x, box.y]
}

describe('a sign at an edge of the free part', () => {
  it('wishes its edge, its gap inside, at the start, the middle or the end of it', () => {
    expect(first('above', 'start')).toEqual([12, 52])
    expect(first('above', 'center')).toEqual([350, 52])
    expect(first('above', 'end')).toEqual([688, 52])
    expect(first('below', 'start')).toEqual([12, 448])
    expect(first('left', 'center')).toEqual([12, 250])
    expect(first('right', 'end')).toEqual([688, 448])
  })

  it('slides along its edge alone, just off each box in its way, the nearest first', () => {
    const inTheWay = [{ x: 0, y: 40, width: 300, height: 100 }, { x: 600, y: 0, width: 50, height: 400 }]
    const places = atEdge(free, size, { at: 'edge', edge: 'above', along: 'start' }, 12, true, inTheWay).map(({ box, side }) => [box.x, box.y, side])
    expect(places).toEqual([[12, 52, 'above'], [300, 52, 'above'], [400, 52, 'above'], [650, 52, 'above']])
  })

  it('has its wish alone where it may not slide', () => {
    expect(atEdge(free, size, { at: 'edge', edge: 'left', along: 'start' }, 12, false, [{ x: 0, y: 0, width: 400, height: 400 }])).toHaveLength(1)
  })
})

describe('a thing at a place of the drawing', () => {
  it('wishes its home, kept whole inside the free part', () => {
    expect(atHome(free, size, { x: 400, y: 300, width: 200, height: 80 }, 'below', false, [])[0].box).toEqual({ x: 400, y: 300, ...size })
    expect(atHome(free, size, { x: 850, y: 530, width: 200, height: 80 }, 'below', false, [])[0].box).toEqual({ x: 700, y: 460, ...size })
    expect(atHome(free, size, { x: -90, y: 0, width: 200, height: 80 }, 'above', false, [])[0]).toEqual({ box: { x: 0, y: 40, ...size }, side: 'above' })
  })

  it('goes on with the nearest places just off each box in its way, none outside the free part', () => {
    const places = atHome(free, size, { x: 400, y: 440, width: 200, height: 80 }, 'below', true, [{ x: 350, y: 430, width: 300, height: 110 }]).map(({ box }) => [box.x, box.y])
    expect(places).toEqual([[400, 440], [400, 350], [650, 440], [150, 440], [650, 350], [150, 350]])
  })
})
