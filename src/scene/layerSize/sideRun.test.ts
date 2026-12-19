import { describe, expect, it } from 'vitest'
import { SHEET_SHAPES } from '../../model/layerSheet'
import { sheetOutline } from '../../model/sheetPlace'
import type { Vec2 } from '../../model/types'
import { sideRun, SIDES } from './sides'
import type { Side } from './sides'

/** Which part of the rim of a sheet each side of its box takes: every point of the rim goes with the nearest side. */

const RECT = { minX: -400, maxX: 800, minZ: 100, maxZ: 700 }
const MIDDLE = { x: 200, z: 400 }
const SHAPED = SHEET_SHAPES.filter((shape) => shape !== 'square')

/** The side of the box that a place is nearest to, each way counted in halves of the box; null on a diagonal. */
function nearest(place: Vec2): Side | null {
  const across = (place.x - MIDDLE.x) / 600
  const down = (place.z - MIDDLE.z) / 300
  if (Math.abs(Math.abs(across) - Math.abs(down)) < 1e-9) return null
  if (Math.abs(across) > Math.abs(down)) return across > 0 ? 'maxX' : 'minX'
  return down > 0 ? 'maxZ' : 'minZ'
}

const length = (run: readonly Vec2[]): number => run.slice(1).reduce((sum, point, i) => sum + Math.hypot(point.x - run[i].x, point.z - run[i].z), 0)

describe('the run of a rim that a side takes', () => {
  it('is the edge of the box itself for the square', () => {
    expect(sideRun(RECT, null, 'minX')).toEqual([{ x: -400, z: 100 }, { x: -400, z: 700 }])
    expect(sideRun(RECT, null, 'maxX')).toEqual([{ x: 800, z: 100 }, { x: 800, z: 700 }])
    expect(sideRun(RECT, null, 'minZ')).toEqual([{ x: -400, z: 100 }, { x: 800, z: 100 }])
    expect(sideRun(RECT, null, 'maxZ')).toEqual([{ x: -400, z: 700 }, { x: 800, z: 700 }])
  })

  it.each(SHAPED)('goes with the nearest side at every point of the rim of a %s sheet', (shape) => {
    const rim = sheetOutline(shape, RECT)!
    for (const side of SIDES) {
      const run = sideRun(RECT, rim, side)
      expect(run.length).toBeGreaterThanOrEqual(2)
      // Every stretch of the run lies nearest to its own side: its middle says so (its ends may lie on a diagonal).
      run.slice(1).forEach((point, i) => expect(nearest({ x: (point.x + run[i].x) / 2, z: (point.z + run[i].z) / 2 })).toBe(side))
      // It begins and ends on the two diagonals of the box.
      expect(nearest(run[0])).toBeNull()
      expect(nearest(run[run.length - 1])).toBeNull()
    }
  })

  it.each(SHAPED)('leaves no part of the rim of a %s sheet without a side, and none with two', (shape) => {
    const rim = sheetOutline(shape, RECT)!
    const whole = length([...rim, rim[0]])
    const taken = SIDES.reduce((sum, side) => sum + length(sideRun(RECT, rim, side)), 0)
    expect(taken).toBeCloseTo(whole, 6)
  })

  it('gives the right side of a diamond the two halves of the edges that meet at its right corner', () => {
    const run = sideRun(RECT, sheetOutline('diamond', RECT)!, 'maxX')
    expect(run).toHaveLength(3)
    expect(run[1]).toEqual({ x: 800, z: 400 })
    for (const end of [run[0], run[2]]) expect(end.x).toBeCloseTo(500, 9)
    expect([run[0].z, run[2].z].sort((a, b) => a - b)).toEqual([250, 550])
  })
})
