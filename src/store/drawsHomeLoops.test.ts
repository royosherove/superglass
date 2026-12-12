import { describe, expect, it } from 'vitest'
import { drawsHomeLoops } from './drawsHomeLoops'

describe('in which view a hand makes and picks loops', () => {
  it('in the flat view, and not in the 3D view', () => {
    expect(drawsHomeLoops('2d')).toBe(true)
    expect(drawsHomeLoops('3d')).toBe(false)
  })
})
