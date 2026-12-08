import { describe, expect, it } from 'vitest'
import { SKETCH, wallSketch } from './zoneWallSketch'
import type { Face } from './zoneWallSketch'

/** The sketch of a walled zone that Settings paints: what is in it, in which order, and that it follows the walls' size. */

const TURN = -0.45
/** How tall the first upright face of a wall is on the picture. */
const wallTall = (faces: Face[]): number => {
  const [low, , , high] = faces.find((face) => face.of === 'wall')!.corners
  return low[1] - high[1]
}

describe('the sketch of a walled zone', () => {
  it('paints the floor, the two walls beyond the shapes, the two shapes, then the two walls before them: a near wall lies over a shape, see-through', () => {
    const side = ['wall', 'wall', 'wall', 'line']
    const shape = ['shape', 'shape', 'shape']
    expect(wallSketch(1, TURN).map((face) => face.of)).toEqual(['floor', ...side, ...side, ...shape, ...shape, ...side, ...side])
  })

  it('a wall is see-through and its line nearly solid; a shape is solid', () => {
    const strengths = new Map(wallSketch(1, TURN).map((face) => [face.of, face.strength]))
    expect([...strengths]).toEqual([
      ['floor', 0.16],
      ['wall', 0.38],
      ['line', 0.9],
      ['shape', 1],
    ])
  })

  it('a wall of twice the size stands twice as tall on the picture', () => {
    expect(wallTall(wallSketch(1, TURN)) / wallTall(wallSketch(0.5, TURN))).toBeCloseTo(2, 6)
    expect(wallTall(wallSketch(1.5, TURN)) / wallTall(wallSketch(0.5, TURN))).toBeCloseTo(3, 6)
  })

  it('with no walls the zone is its floor and a flat frame, and the shapes', () => {
    expect(wallSketch(0, TURN).map((face) => face.of)).toEqual(['floor', 'frame', 'frame', 'frame', 'frame', 'shape', 'shape', 'shape', 'shape', 'shape', 'shape'])
  })

  it('stays within the picture at every turn, with the largest walls too', () => {
    for (let twelfth = 0; twelfth < 12; twelfth++) {
      for (const { corners } of wallSketch(1.5, (twelfth * Math.PI) / 6)) {
        for (const [x, y] of corners) {
          expect(x).toBeGreaterThanOrEqual(0)
          expect(x).toBeLessThanOrEqual(SKETCH.width)
          expect(y).toBeGreaterThanOrEqual(0)
          expect(y).toBeLessThanOrEqual(SKETCH.height)
        }
      }
    }
  })
})
