import { describe, expect, it } from 'vitest'
import { DEFAULT_NODE_STYLE, KINDS } from './defaults'
import { floorOpacity } from './floorOpacity'
import type { NodeStyle, ShapeKind } from './types'

/** A shape of a kind as the app makes it, with what is said over it. */
const shape = (kind: ShapeKind, more: Partial<NodeStyle> = {}) => ({ kind, style: { ...DEFAULT_NODE_STYLE, ...KINDS[kind].style, ...more } })
const NO_ZONES = (Object.keys(KINDS) as ShapeKind[]).filter((kind) => kind !== 'zone')

describe('how strongly the floor of a zone is drawn', () => {
  it('is half opacity for a zone as the app makes it whose fill runs: its own opacity is under a half', () => {
    expect(shape('zone').style.opacity).toBe(0.16)
    expect(floorOpacity(shape('zone'), true)).toBe(0.5)
  })

  it.each([
    [0, 0.5],
    [0.16, 0.5],
    [0.3, 0.5],
    [0.5, 0.5],
    [0.8, 0.8],
    [1, 1],
  ])('of a zone that says %s whose fill runs is %s: its own, and never under a half', (said, drawn) => {
    expect(floorOpacity(shape('zone', { opacity: said }), true)).toBe(drawn)
  })

  it.each([0, 0.16, 0.3, 0.5, 0.8, 1])('of a zone of one colour that says %s is what it says', (said) => {
    expect(floorOpacity(shape('zone', { opacity: said }), false)).toBe(said)
  })

  it.each(NO_ZONES)('leaves a %s as strong as it says, whether its fill runs or not', (kind) => {
    for (const said of [0.16, 0.3, 0.8, shape(kind).style.opacity]) {
      expect(floorOpacity(shape(kind, { opacity: said }), true)).toBe(said)
      expect(floorOpacity(shape(kind, { opacity: said }), false)).toBe(said)
    }
  })

  it('reads the opacity alone of a style and changes nothing of it', () => {
    const zone = Object.freeze({ kind: 'zone' as const, style: Object.freeze({ opacity: 0.2 }) })
    expect(floorOpacity(zone, true)).toBe(0.5)
    expect(zone.style).toEqual({ opacity: 0.2 })
  })
})
