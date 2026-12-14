// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { framingIsAutomatic } from './Rig'
import { arrives, expectSamePlace, mount, SMALLER, stageForEachCase, text, TO_REST } from './testing/keptViewStage'
import type { Kit } from './testing/keptViewStage'

/**
 * A change to the flat view and back, on a real rig in 3D: a view that follows the drawing comes back where it
 * stood, whatever layer was raised or let down before the trip. A raise is a way of looking and frames
 * nothing, so the camera may stand elsewhere than a framing of everything would put it. Where something changed
 * in the flat view that the framing follows, the 3D view is framed afresh.
 */

stageForEachCase()
// The room under a layer is no part of the drawing: it stays on the stage until it is taken away.
afterEach(() => useDoc.getState().lowerAllLayers())

/** The view changed, and the frames of the way there. */
function view(made: Kit, mode: '2d' | '3d'): void {
  useUI.getState().setViewMode(mode)
  made.frames(TO_REST)
}

/** To the flat view and back, with nothing done between. */
function trip(made: Kit): void {
  view(made, '2d')
  view(made, '3d')
}

/** Room laid under the top layer, as a raise lays it, or taken away; and the frames of whatever the rig began. */
function raise(made: Kit, room: number): void {
  useDoc.getState().setLayerGap('top', room)
  made.frames(TO_REST)
}

/** Everything fitted, as a person asks for it, and the frames of the way there. */
function fit(made: Kit): void {
  made.cam.fit('all')
  made.frames(TO_REST)
}

describe('a view that follows the drawing, in 3D, through a change to the flat view and back', () => {
  it('comes back where it stood with no layer raised', () => {
    const made = mount('3d')
    const was = made.cam.getPose()
    trip(made)
    expectSamePlace(made.cam.getPose(), was)
    expect(framingIsAutomatic()).toBe(true)
  })

  it('does not move for a raise, nor for a letting down', () => {
    const made = mount('3d')
    const was = made.cam.getPose()
    raise(made, 300)
    expectSamePlace(made.cam.getPose(), was)
    raise(made, 0)
    expectSamePlace(made.cam.getPose(), was)
  })

  it('comes back where it stood with a layer raised before the trip, and still follows the drawing', () => {
    const made = mount('3d')
    const was = made.cam.getPose()
    raise(made, 300)
    trip(made)
    expectSamePlace(made.cam.getPose(), was)
    expect(framingIsAutomatic()).toBe(true)
    trip(made)
    expectSamePlace(made.cam.getPose(), was)
  })

  it('holds the raised layer in a fit that a person asks for, and comes back to that fit', () => {
    const made = mount('3d')
    const low = text(made.cam.getPose())
    raise(made, 300)
    fit(made)
    const fitted = made.cam.getPose()
    expect(text(fitted)).not.toBe(low)
    trip(made)
    expectSamePlace(made.cam.getPose(), fitted)
  })

  it('comes back to a fit made with a layer raised after the layer is let down', () => {
    const made = mount('3d')
    raise(made, 300)
    fit(made)
    const fitted = made.cam.getPose()
    raise(made, 0)
    trip(made)
    expectSamePlace(made.cam.getPose(), fitted)
  })

  it('is framed afresh, the raised layer in it, where a shape arrived in the flat view', () => {
    const made = mount('3d')
    raise(made, 300)
    const was = made.cam.getZoomPercent()
    view(made, '2d')
    arrives('far')
    made.frames(TO_REST)
    view(made, '3d')
    expect(made.cam.getZoomPercent()).toBeLessThan(was)
    const framed = made.cam.getPose()
    fit(made)
    expectSamePlace(made.cam.getPose(), framed)
  })

  it('is framed afresh, the raised layer in it, where the stage changed its size in the flat view', () => {
    const made = mount('3d')
    raise(made, 300)
    view(made, '2d')
    made.resize(...SMALLER)
    made.frames(TO_REST)
    view(made, '3d')
    const framed = made.cam.getPose()
    fit(made)
    expectSamePlace(made.cam.getPose(), framed)
  })
})

describe('a view that a person placed, in 3D, through a change to the flat view and back', () => {
  it('stays where it is, with a layer raised or not', () => {
    const made = mount('3d')
    made.cam.zoomBy(1.5, { animate: false })
    made.frames(TO_REST)
    const placed = made.cam.getPose()
    expect(framingIsAutomatic()).toBe(false)
    trip(made)
    expectSamePlace(made.cam.getPose(), placed)
    raise(made, 300)
    trip(made)
    expectSamePlace(made.cam.getPose(), placed)
    expect(framingIsAutomatic()).toBe(false)
  })

  it('keeps a framing of named shapes on a raised layer, where they are seen', () => {
    const made = mount('3d')
    raise(made, 300)
    made.cam.fit(['c'])
    made.frames(TO_REST)
    const framed = made.cam.getPose()
    trip(made)
    expectSamePlace(made.cam.getPose(), framed)
  })
})
