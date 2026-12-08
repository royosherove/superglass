import { describe, expect, it } from 'vitest'
import { orbitPoseAbout } from '../../export/video'
import type { CameraPose } from '../../model/types'
import { orbitDegrees, turnedAbout } from './orbit'

const POSE: CameraPose = { position: [400, 900, 1200], target: [-50, 20, 80], projection: 'perspective', zoom: 1 }

describe('an orbit about a pivot', () => {
  it('is the rule of the video export’s turn, for any pivot and any angle', () => {
    for (const pivot of [{ x: 0, z: 0 }, { x: -50, z: 80 }, { x: 700, z: -300 }]) {
      for (const degrees of [-170, -6, 0, 12, 90, 360, 725]) expect(turnedAbout(POSE, pivot, degrees)).toEqual(orbitPoseAbout(POSE, pivot, degrees))
    }
  })

  it('at 0 degrees is the pose itself, and keeps the camera’s height and its distance at every angle', () => {
    expect(turnedAbout(POSE, { x: 3, z: 4 }, 0)).toEqual(POSE)
    const far = (pose: CameraPose): number => Math.hypot(...pose.position.map((n, i) => n - pose.target[i]))
    const turned = turnedAbout(POSE, { x: 3, z: 4 }, 47)
    expect(turned.position[1]).toBe(POSE.position[1])
    expect(far(turned)).toBeCloseTo(far(POSE), 9)
  })

  it('turns steadily: so many degrees a second, either way, from the moment it begins', () => {
    expect([0, 1, 2.5].map((seconds) => orbitDegrees(seconds, 6))).toEqual([0, 6, 15])
    expect(orbitDegrees(2, -30)).toBe(-60)
    expect(orbitDegrees(-1, 6)).toBe(0)
  })
})
