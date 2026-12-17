import { describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import type { NodeItem, ShapeKind } from '../../model/types'
import { tiedTo } from './tying'

/** A shape of 160 by 80 with its middle at the place given. */
const shape = (x: number, z: number, kind: ShapeKind = 'box', rotation = 0): NodeItem => createNode({ layerId: 'l1', kind, x, z, rotation, size: { width: 160, depth: 80 } })

const WITHIN = 10

describe('the rule of tying', () => {
  it('ties an end that lies on a shape to it', () => {
    expect(tiedTo({ x: 30, z: -10 }, [shape(500, 500), shape(0, 0)], WITHIN)).toBe(1)
  })

  it('ties an end 5 units from the side of the one shape near it', () => {
    expect(tiedTo({ x: 85, z: 0 }, [shape(0, 0), shape(500, 0)], WITHIN)).toBe(0)
  })

  it('ties an end that is as far from a side as the bound, and not one a unit further', () => {
    expect(tiedTo({ x: 90, z: 0 }, [shape(0, 0)], WITHIN)).toBe(0)
    expect(tiedTo({ x: 91, z: 0 }, [shape(0, 0)], WITHIN)).toBeNull()
  })

  it('measures from a corner along the straight line', () => {
    expect(tiedTo({ x: 86, z: 46 }, [shape(0, 0)], WITHIN)).toBe(0)
    expect(tiedTo({ x: 88, z: 48 }, [shape(0, 0)], WITHIN)).toBeNull()
  })

  it('ties an end near two shapes to neither', () => {
    expect(tiedTo({ x: 85, z: 0 }, [shape(0, 0), shape(170, 0)], WITHIN)).toBeNull()
  })

  it('ties an end that lies in a zone and near no shape to nothing', () => {
    expect(tiedTo({ x: 0, z: 0 }, [shape(0, 0, 'zone'), shape(500, 0)], WITHIN)).toBeNull()
  })

  it('ties an end that lies in a zone and on one shape to that shape', () => {
    expect(tiedTo({ x: 0, z: 0 }, [shape(0, 0, 'zone'), shape(0, 0)], WITHIN)).toBe(1)
  })

  it('asks the footprint of a turned shape as it stands', () => {
    // A quarter turn: 160 by 80 stands 80 wide and 160 deep.
    const turned = [shape(0, 0, 'box', 90)]
    expect(tiedTo({ x: 0, z: 75 }, turned, WITHIN)).toBe(0)
    expect(tiedTo({ x: 75, z: 0 }, turned, WITHIN)).toBeNull()
  })

  it('asks each of 1,000 shapes once for each of 2,000 ends', () => {
    let asked = 0
    const shapes = Array.from({ length: 1000 }, (_, at) =>
      Object.defineProperty(shape(at * 200, 0), 'kind', {
        get: (): ShapeKind => {
          asked++
          return 'box'
        },
      }),
    )
    let tied = 0
    for (let end = 0; end < 2000; end++) if (tiedTo({ x: (end % 1000) * 200, z: 500 }, shapes, WITHIN) !== null) tied++
    expect(tied).toBe(0)
    expect(asked).toBe(2_000_000)
  })
})
