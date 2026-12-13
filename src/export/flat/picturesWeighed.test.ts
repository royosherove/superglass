import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildSolid } from '../../solid/build'
import { picturesCounted } from './solid'
import { figure, onBase, shapeOf } from './figures.testkit'

// The real builder, with its calls counted.
vi.mock('../../solid/build', { spy: true })

/** More than any drawing of these rows needs: every sheet is weighed. */
const ALL = 1_000

describe('picturesCounted: a picture is weighed by the solid that its shape already has', () => {
  beforeEach(() => {
    vi.mocked(buildSolid).mockClear()
  })

  it('builds no solid for a hundred different figures, more than are remembered by their text', () => {
    // From 300 on: figures that no other row has built. Each on a long base: its sheet counts for several.
    const shapes = Array.from({ length: 100 }, (_, at) => onBase(shapeOf(`n_${at}`, 'l', figure(300 + at)), 600, 60))
    expect(vi.mocked(buildSolid)).toHaveBeenCalledTimes(100)
    vi.mocked(buildSolid).mockClear()
    expect(picturesCounted(shapes, ALL)).toBeGreaterThan(100)
    expect(vi.mocked(buildSolid)).not.toHaveBeenCalled()
  })

  it('counts a figure that stands forty times once, and builds no solid for it', () => {
    const same = Array.from({ length: 40 }, (_, at) => shapeOf(`s_${at}`, 'l', figure(299)))
    vi.mocked(buildSolid).mockClear()
    expect(picturesCounted(same, ALL)).toBe(1)
    expect(vi.mocked(buildSolid)).not.toHaveBeenCalled()
  })
})
