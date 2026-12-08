import { describe, expect, it } from 'vitest'
import { ISO_AZIMUTH, ISO_POLAR } from '../stage/constants'
import { poseToView } from '../stage/math'
import type { View } from '../stage/math'
import { fastestBetween, secondsFollowed } from './pace'

const PICTURE = { width: 1920, height: 1080 }
const FLAT = { picture: PICTURE, tanHalf: null }

/** A view of a flat picture that shows one unit of the diagram as one pixel, looking at (x, 0, 0). */
function lookingAt(x: number, azimuth = ISO_AZIMUTH): View {
  const view: View = { ...poseToView({ position: [0, 1000, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }, PICTURE.height), perspective: 0, flat: 0 }
  view.target.set(x, 0, 0)
  view.azimuth = azimuth
  view.polar = ISO_POLAR
  view.scale = 1
  return view
}

describe('how fast a way in moves the picture, measured on the picture', () => {
  const still = lookingAt(0)
  const shape = still.target.clone().set(10, 0, 10)

  it('is nothing where the camera stands, and on a way that takes no time', () => {
    expect(fastestBetween(() => lookingAt(0), 0, 2, [shape], FLAT)).toEqual({ widths: 0, degrees: 0 })
    expect(fastestBetween((second) => lookingAt(second * 500), 3, 3, [shape], FLAT)).toEqual({ widths: 0, degrees: 0 })
  })

  it('counts how far the shapes in the picture move, in the picture’s widths a second', () => {
    // The point looked at travels one width of the picture in two seconds: every shape in it crosses half a width a second.
    const { widths, degrees } = fastestBetween((second) => lookingAt((second * PICTURE.width) / 2), 0, 2, [shape], FLAT)
    expect(widths).toBeGreaterThan(0.3)
    expect(widths).toBeLessThanOrEqual(0.5 + 1e-9)
    expect(degrees).toBeCloseTo(0, 9)
  })

  it('follows the point looked at where no shape is in the picture', () => {
    const far = still.target.clone().set(1e6, 0, 1e6)
    expect(fastestBetween((second) => lookingAt(second * 100), 0, 1, [far], FLAT).widths).toBeGreaterThan(0)
  })

  it('gives a way in the time the eye needs on the picture, with a little room, and leaves a way the eye follows its own', () => {
    // One width of the picture at an even pace: in two seconds the shapes cross it faster than the third of a width a second the eye follows; in four they do not.
    const across = (seconds: number) => (second: number) => lookingAt((second / seconds) * PICTURE.width)
    const needed = secondsFollowed(2, across(2), [shape], FLAT)
    expect(needed).toBeGreaterThan(2)
    const pace = fastestBetween(across(needed), 0, needed, [shape], FLAT).widths
    expect(pace).toBeLessThan(1 / 3)
    expect(pace).toBeGreaterThan(0.3)
    expect(secondsFollowed(4, across(4), [shape], FLAT)).toBe(4)
  })

  it('counts how fast the line of sight turns, in degrees a second', () => {
    const quarter = Math.PI / 2
    const { degrees } = fastestBetween((second) => lookingAt(0, ISO_AZIMUTH + quarter * second), 0, 1, [], FLAT)
    // A quarter turn of the heading in a second, seen at the usual tilt: the sight turns by the heading as far as the tilt lets it.
    expect(degrees).toBeGreaterThan(60)
    expect(degrees).toBeLessThanOrEqual(90 + 1e-6)
  })
})
