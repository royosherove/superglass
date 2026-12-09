// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount, stageForEachCase } from './testing/keptViewStage'
import type { Kit } from './testing/keptViewStage'

/**
 * A zoom of the person's own that glides (a key, a button: `CameraApi.zoomBy`), through the lens, on a real rig.
 * There the read-out is carried frame by frame (`followZoom`), so it says the whole factor only where the step of
 * the frame in which the view lands is carried too. The longer a frame takes, the larger that step.
 */

stageForEachCase()

/** More frames than a key's zoom lasts, at either length of a frame. */
const FRAMES = 30

/** Draws frames of one length, in seconds: the controls first, then the rig, as the stage does. */
function framesOf(made: Kit, seconds: number): void {
  for (let i = 0; i < FRAMES; i++) {
    made.rig.controls.update(seconds)
    made.rig.frame(seconds)
  }
}

describe('a zoom by a key that glides, through the lens', () => {
  it.each([
    ['a sixtieth', 1 / 60],
    ['a tenth', 1 / 10],
  ])('carries the read-out by its whole factor, at frames of %s of a second', (_length, seconds) => {
    const made = mount('3d')
    const shown = made.cam.getZoomPercent()
    made.cam.zoomBy(1.25)
    framesOf(made, seconds)
    expect(made.inside.motion.moving).toBe(false)
    expect(made.cam.getZoomPercent() / shown).toBeCloseTo(1.25, 6)
  })
})
