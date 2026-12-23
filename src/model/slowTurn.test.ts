import { describe, expect, it } from 'vitest'
import { loadedWith } from '../testing/imports'
import { poseOfTurn, turnedAfter, turnIsOver } from './slowTurn'
import type { CameraPose } from './types'

const SAVED: CameraPose = { position: [640, 520, -310], target: [40, 30, 70], projection: 'perspective', zoom: 1 }
/** A sixteenth of a second: a frame whose degrees add up with no rest. */
const FRAME = 1 / 16

/** The degrees turned after this many seconds of frames. */
function after(seconds: number): number {
  let degrees = 0
  for (let frame = 0; frame < seconds / FRAME; frame++) degrees = turnedAfter(degrees, FRAME)
  return degrees
}

/** How far the camera is from the point it looks at, and how steeply it looks down, in degrees. */
function sight(pose: CameraPose): { distance: number; tilt: number } {
  const [dx, dy, dz] = pose.position.map((at, axis) => at - pose.target[axis])
  return { distance: Math.hypot(dx, dy, dz), tilt: (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI }
}

describe('the degrees of a slow turn', () => {
  it.each([
    [0, 0],
    [15, 90],
    [30, 180],
    [60, 360],
  ])('after %d seconds of frames are %d', (seconds, degrees) => {
    expect(after(seconds)).toBe(degrees)
  })

  it('never pass once round', () => {
    expect(after(75)).toBe(360)
  })

  it('count one frame of five seconds as a tenth of a second', () => {
    expect(turnedAfter(0, 5)).toBe(turnedAfter(0, 0.1))
    expect(turnedAfter(0, 5)).toBeCloseTo(0.6, 9)
  })

  it.each([0, -3, Number.NaN])('stand for a frame of %d seconds', (seconds) => {
    expect(turnedAfter(10, seconds)).toBe(10)
  })
})

describe('whether a slow turn is over', () => {
  it('is no until the camera has gone once round', () => {
    expect([0, 180, 359.99].map(turnIsOver)).toEqual([false, false, false])
    expect(turnIsOver(after(60))).toBe(true)
  })
})

describe('the camera of a slow turn', () => {
  const steps = Array.from({ length: 24 }, (_, step) => step * 15)

  it('is the saved one at the start and, to the number, once the turn is over', () => {
    expect(poseOfTurn(SAVED, 0)).toEqual(SAVED)
    expect(poseOfTurn(SAVED, after(60))).toBe(SAVED)
  })

  it.each(steps)('keeps its height, its tilt, its distance and the point it looks at after %d degrees', (degrees) => {
    const turned = poseOfTurn(SAVED, degrees)
    expect(turned.position[1]).toBe(SAVED.position[1])
    expect(turned.target).toEqual(SAVED.target)
    expect(sight(turned).distance).toBeCloseTo(sight(SAVED).distance, 6)
    expect(sight(turned).tilt).toBeCloseTo(sight(SAVED).tilt, 6)
  })

  it('goes clockwise seen from above: a quarter of the way round it stands where a shape turned by 90 would', () => {
    const [x, , z] = poseOfTurn(SAVED, 90).position
    const [dx, dz] = [SAVED.position[0] - SAVED.target[0], SAVED.position[2] - SAVED.target[2]]
    expect(x).toBeCloseTo(SAVED.target[0] - dz, 9)
    expect(z).toBeCloseTo(SAVED.target[2] + dx, 9)
  })

  it('keeps the lens and the zoom of the saved one', () => {
    const flatLens: CameraPose = { ...SAVED, projection: 'orthographic', zoom: 2.5 }
    expect(poseOfTurn(flatLens, 45)).toMatchObject({ projection: 'orthographic', zoom: 2.5 })
  })
})

describe('the file of the slow turn', () => {
  it('loads no other file and no package: nothing that draws', () => {
    const { files, packages, others } = loadedWith('src/model/slowTurn.ts')
    expect(files).toEqual(['src/model/slowTurn.ts'])
    expect([...packages.keys(), ...others.keys()]).toEqual([])
  })
})
