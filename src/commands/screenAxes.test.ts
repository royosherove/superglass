import { describe, expect, it } from 'vitest'
import { DIAGRAM_AXES, directionVector, planAxes, sideFacing } from './screenAxes'

/** Right vector of a camera standing at the given compass bearing (degrees, 0 = south of the scene looking north). */
function cameraRight(bearing: number) {
  const a = (bearing * Math.PI) / 180
  return { x: Math.cos(a), z: -Math.sin(a) }
}

/** The direction on the plane that runs up the screen for that camera (it looks toward the scene centre). */
function cameraAway(bearing: number) {
  const a = (bearing * Math.PI) / 180
  return { x: -Math.sin(a), z: -Math.cos(a) }
}

describe('planAxes', () => {
  it('is the flat-diagram mapping for a camera looking straight on', () => {
    expect(planAxes({ x: 1, z: 0 }, { x: 0, z: -1 })).toEqual(DIAGRAM_AXES)
  })

  it('keeps the flat-diagram mapping from the usual corners', () => {
    for (const bearing of [-45, -30, 0, 31, 45]) {
      expect(planAxes(cameraRight(bearing), cameraAway(bearing))).toEqual(DIAGRAM_AXES)
    }
  })

  it('follows the camera round to the side and the back', () => {
    // From the east side, looking west: screen-right is north (−z), away is west (−x).
    expect(planAxes(cameraRight(90), cameraAway(90))).toEqual({ right: { x: 0, z: -1 }, up: { x: -1, z: 0 } })
    // From behind: everything is mirrored.
    expect(planAxes(cameraRight(180), cameraAway(180))).toEqual({ right: { x: -1, z: 0 }, up: { x: 0, z: 1 } })
    // From the west side.
    expect(planAxes(cameraRight(-90), cameraAway(-90))).toEqual({ right: { x: 0, z: 1 }, up: { x: 1, z: 0 } })
  })

  it('flips up when the layer is seen from underneath', () => {
    expect(planAxes({ x: 1, z: 0 }, { x: 0, z: 1 })).toEqual({ right: { x: 1, z: 0 }, up: { x: 0, z: 1 } })
  })

  it('falls back to the flat-diagram mapping without a usable camera direction', () => {
    expect(planAxes({ x: 0, z: 0 }, { x: 0, z: 0 })).toEqual(DIAGRAM_AXES)
    // No lean either way (looking exactly level, edge-on): assume the camera is above.
    expect(planAxes({ x: 1, z: 0 }, { x: 0, z: 0 })).toEqual(DIAGRAM_AXES)
  })
})

describe('directionVector', () => {
  it('maps screen directions onto layer axes', () => {
    expect(directionVector('right', DIAGRAM_AXES)).toEqual({ x: 1, z: 0 })
    expect(directionVector('left', DIAGRAM_AXES)).toEqual({ x: -1, z: 0 })
    expect(directionVector('up', DIAGRAM_AXES)).toEqual({ x: 0, z: -1 })
    expect(directionVector('down', DIAGRAM_AXES)).toEqual({ x: 0, z: 1 })
  })

  it('uses the flat-diagram mapping when there is no scene', () => {
    expect(directionVector('up')).toEqual({ x: 0, z: -1 })
  })
})

describe('sideFacing', () => {
  it('names the side of a shape that faces a direction', () => {
    expect(sideFacing({ x: 1, z: 0 })).toBe('e')
    expect(sideFacing({ x: -1, z: 0 })).toBe('w')
    expect(sideFacing({ x: 0, z: -1 })).toBe('n')
    expect(sideFacing({ x: 0, z: 1 })).toBe('s')
  })
})
