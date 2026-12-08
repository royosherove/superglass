import { describe, expect, it } from 'vitest'
import type { CameraPose } from '../model/types'
import { poseOnStage } from './pose'

const lens: CameraPose = { position: [3452, 4720, 3622], target: [-70, 390, 100], projection: 'perspective', zoom: 1 }

const distance = (pose: CameraPose): number => Math.hypot(...pose.position.map((at, i) => at - pose.target[i]))

describe('a pose that waited in a tab while the stage changed height', () => {
  it('stands nearer on a lower stage by the two heights’ ratio, about the same target', () => {
    const lower = poseOnStage(lens, 614, 584)
    expect(lower.target).toEqual(lens.target)
    expect(distance(lower) / distance(lens)).toBeCloseTo(584 / 614, 12)
  })

  it('is what it was after the strip came and went ten times: the stage’s own resize undoes each giving', () => {
    // The stage scales the lens's distance by new height / old height when it changes size.
    const resized = (pose: CameraPose, from: number, to: number): CameraPose => poseOnStage(pose, from, to)
    let pose = lens
    for (let round = 0; round < 10; round++) {
      // Taken with one diagram open (614), given back under the strip (584), and the strip goes (the stage's resize).
      pose = resized(poseOnStage(pose, 614, 584), 584, 614)
    }
    pose.position.forEach((at, i) => expect(at).toBeCloseTo(lens.position[i], 6))
  })

  it('is the same pose where the stage is as tall as it was, where a height is not known, and without a lens', () => {
    expect(poseOnStage(lens, 584, 584)).toBe(lens)
    expect(poseOnStage(lens, null, 584)).toBe(lens)
    expect(poseOnStage(lens, 614, null)).toBe(lens)
    const flat: CameraPose = { ...lens, projection: 'orthographic' }
    expect(poseOnStage(flat, 614, 584)).toBe(flat)
  })
})
