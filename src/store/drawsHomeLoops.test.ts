import { describe, expect, it } from 'vitest'
import { drawsHomeLoops } from './drawsHomeLoops'

describe('which view draws loops', () => {
  it('the flat view draws loops and the 3D view draws none', () => {
    expect(drawsHomeLoops('2d')).toBe(true)
    expect(drawsHomeLoops('3d')).toBe(false)
  })
})
