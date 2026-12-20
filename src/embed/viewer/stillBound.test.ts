import { describe, expect, it } from 'vitest'
import { overTheBound, SHAPES_BOUND } from './stillBound'

const things = (count: number): object => Object.fromEntries(Array.from({ length: count }, (_, index) => [`t_${index}`, {}]))

describe('the bound of the still stage', () => {
  it('lets a diagram through at the bound of its shapes and of its connectors', () => {
    expect(overTheBound({ nodes: things(SHAPES_BOUND), edges: things(2 * SHAPES_BOUND) })).toBe(false)
  })

  it('refuses one shape more, and one connector more', () => {
    expect(overTheBound({ nodes: things(SHAPES_BOUND + 1), edges: {} })).toBe(true)
    expect(overTheBound({ nodes: {}, edges: things(2 * SHAPES_BOUND + 1) })).toBe(true)
  })

  it('stands at 2,000 shapes: a number that only goes up', () => {
    expect(SHAPES_BOUND).toBeGreaterThanOrEqual(2000)
  })
})
