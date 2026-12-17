import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IMPORT_LIMITS } from '../limits'
import { laidOut } from './index'
import { inTowers } from './testing/drawn'

// Every question whether a place lies in a zone is counted; the answer is the real one.
const asked = vi.hoisted(() => ({ times: 0 }))
vi.mock('../../model/geometry', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../model/geometry')>()
  const pointInFootprint: typeof real.pointInFootprint = (node, point) => {
    asked.times++
    return real.pointInFootprint(node, point)
  }
  return { ...real, pointInFootprint }
})

/** How often a place is held against a zone while a drawing of a hundred zones with so many shapes and connectors is laid out. */
function questions(shapes: number, connectors: number): number {
  asked.times = 0
  const out = laidOut('plan.mmd', inTowers(shapes, connectors))
  if ('refused' in out) throw new Error(out.refused.kind)
  return asked.times
}

describe('what laying a drawing out asks of its zones', () => {
  beforeEach(() => {
    asked.times = 0
  })

  it('asks about twice as much for twice the shapes and connectors, up to the bound', () => {
    const most = IMPORT_LIMITS.laidOfEach
    const half = questions((most - 100) / 2, most / 2)
    const whole = questions(most - 100, most)
    expect(half).toBeGreaterThan(0)
    expect(whole / half).toBeLessThan(2.5)
  })

  it('holds no shape against a zone more than once at the bound, and no zone more than twice, in both arrangements together', () => {
    const most = IMPORT_LIMITS.laidOfEach
    expect(questions(most - 100, most)).toBeLessThanOrEqual((most - 100) * 100 + 2 * 100 * 100)
  })
})
