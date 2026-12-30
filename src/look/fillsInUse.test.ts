import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { fillNamed, fillsInUse } from './fillsInUse'
import { lookGround, shapeIntoLook } from './palette'

const AS_DRAWN = { background: '#ffffff' }
const NEON = { palette: 'neon', background: lookGround('neon') } as const

const wearing = (id: string, fill: string, more: Partial<NodeItem> = {}): NodeItem => {
  const made = createNode({ id, kind: more.kind ?? 'box', layerId: 'floor', x: 0, z: 0, label: id })
  return { ...made, ...more, style: { ...made.style, fill } }
}
const counts = (shapes: NodeItem[]) => fillsInUse(shapes, AS_DRAWN).map(({ colour, count }) => [colour, count])

describe('the fills in use', () => {
  it('are listed the most worn first, each once however it is spelt', () => {
    expect(counts([wearing('a', '#102030'), wearing('b', '#abc'), wearing('c', '#AABBCC')])).toEqual([['#aabbcc', 2], ['#102030', 1]])
  })

  it('hold the fill of a later phase, and none of a text', () => {
    expect(counts([wearing('a', '#102030', { later: [{ from: 'next', style: { fill: '#405060' } }] }), wearing('b', '#708090', { kind: 'text' })])).toEqual([['#102030', 1], ['#405060', 1]])
  })

  it('are the colours that were chosen, each with how the look of the drawing draws it', () => {
    const teal = shapeIntoLook(wearing('a', '#1fc8b8'), NEON)
    const own = shapeIntoLook(wearing('b', '#123456'), NEON)
    const fills = fillsInUse([teal, own], NEON)
    expect(fills.map((fill) => fill.colour)).toEqual(['#1fc8b8', '#123456'])
    expect(fills[0].seen).toEqual({ fill: teal.style.fill, line: teal.style.stroke })
    expect(fills[0].seen.fill).not.toBe('#1fc8b8')
    expect(fills[1].seen).toEqual({ fill: '#123456' })
  })

  it('are found by the colour that was chosen and by the colour that is seen', () => {
    const teal = shapeIntoLook(wearing('a', '#1fc8b8'), NEON)
    const fills = fillsInUse([teal], NEON)
    expect([fillNamed(fills, '#1fc8b8'), fillNamed(fills, teal.style.fill), fillNamed(fills, '#708090')]).toEqual([fills[0], fills[0], undefined])
  })
})
