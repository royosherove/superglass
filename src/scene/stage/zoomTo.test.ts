// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount, stageForEachCase, TO_REST } from './testing/keptViewStage'
import type { Kit } from './testing/keptViewStage'

/**
 * A zoom to a per cent (`CameraApi.zoomTo`), on a real rig: it rests at that per cent whatever move is in flight
 * under it, because it is reckoned from what the read-out says where the view comes to rest and not from what it
 * says on the way. Who asks it ("Zoom to 100%", an agent's zoom to a percent) is src/remote/viewReach.test.ts.
 * Through the lens the read-out under a zoom of the person's own is carried frame by frame: zoomGlide.test.ts.
 */

stageForEachCase()

/** A stage whose view stands at rest at a quarter of its fit: a fit asked from there glides a long way. */
function farOut(mode: '2d' | '3d'): Kit {
  const made = mount(mode)
  made.cam.zoomBy(0.25, { animate: false })
  made.frames(TO_REST)
  return made
}

/** The per cent the read-out says once whatever moves has landed. */
function atRest(made: Kit): number {
  made.frames(TO_REST)
  return made.cam.getZoomPercent()
}

describe.each(['2d', '3d'] as const)('a zoom to a per cent (%s)', (mode) => {
  it.each([0, 1, 3])('asked %i frames into a fit that glides, rests at that per cent', (frames) => {
    const made = farOut(mode)
    made.cam.fit('all')
    made.frames(frames)
    made.cam.zoomTo(100)
    expect(atRest(made)).toBeCloseTo(100, 6)
  })

  it('asked with the view at rest, zooms by the factor from what the read-out says', () => {
    const made = farOut(mode)
    const [shown, scale] = [made.cam.getZoomPercent(), made.inside.camera.scale]
    made.cam.zoomTo(100)
    made.frames(TO_REST)
    expect(made.inside.camera.scale / scale).toBeCloseTo(100 / shown, 6)
  })

  it('asked with the view at rest, says that per cent at rest', () => {
    const made = farOut(mode)
    made.cam.zoomTo(100)
    expect(atRest(made)).toBeCloseTo(100, 6)
  })

  it('asked under a zoom by a key that still glides, rests at that per cent', () => {
    const made = farOut(mode)
    made.cam.zoomBy(3)
    made.frames(1)
    made.cam.zoomTo(100)
    expect(atRest(made)).toBeCloseTo(100, 6)
  })
})
