// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { useDoc } from '../../store/docStore'
import { chooseLayerNames, resetLayerNames } from '../../ui/settings/layerNameChoices'
import { framingIsAutomatic } from './Rig'
import { expectSamePlace, mount, stageForEachCase, standing, TO_REST } from './testing/keptViewStage'
import type { Kit } from './testing/keptViewStage'

/**
 * The names of the layers and the view, on a real rig in 3D: a view that follows the drawing holds the stack with
 * its name tabs whether the sheets are drawn or not, and is framed afresh when a person switches the names
 * (Settings). A view that a person placed never moves for it.
 */

stageForEachCase()
afterEach(() => resetLayerNames())

/** The sheets switched, and the frames of whatever the rig began. */
function sheets(made: Kit, on: boolean): void {
  useDoc.getState().updateSettings({ showLayerPlanes: on })
  made.frames(TO_REST)
}

/** The person's switch turned, and the frames of whatever the rig began. */
function names(made: Kit, shown: 'always' | 'never'): void {
  chooseLayerNames(shown)
  made.frames(TO_REST)
}

describe('a view that follows the drawing, in 3D', () => {
  it('does not move when the sheets are hidden while the names stay', () => {
    const made = mount('3d')
    const was = standing(made)
    sheets(made, false)
    expect(standing(made)).toBe(was)
  })

  it('goes closer, to the shapes alone, when the sheets are hidden with the names switched off', () => {
    const made = mount('3d')
    const was = made.cam.getZoomPercent()
    names(made, 'never')
    sheets(made, false)
    expect(made.cam.getZoomPercent()).toBeGreaterThan(was)
  })

  it('is framed afresh when the switch turns while the sheets are hidden: closer without the names, and back where it stood with them', () => {
    const made = mount('3d')
    sheets(made, false)
    const withNames = made.cam.getPose()
    const zoom = made.cam.getZoomPercent()
    names(made, 'never')
    expect(made.cam.getZoomPercent()).toBeGreaterThan(zoom)
    names(made, 'always')
    expectSamePlace(made.cam.getPose(), withNames)
    expect(framingIsAutomatic()).toBe(true)
  })

  it('is framed afresh too when the switch turns while the sheets are shown: closer in on the sheets, and back where it stood with the names', () => {
    const made = mount('3d')
    const withNames = made.cam.getPose()
    const zoom = made.cam.getZoomPercent()
    names(made, 'never')
    const sheetsAlone = made.cam.getZoomPercent()
    expect(sheetsAlone).toBeGreaterThan(zoom)
    names(made, 'always')
    expectSamePlace(made.cam.getPose(), withNames)
    names(made, 'never')
    sheets(made, false)
    expect(made.cam.getZoomPercent()).toBeGreaterThan(sheetsAlone)
  })
})

describe('a view that a person placed, and the flat view', () => {
  it('a placed view stays where it is when the switch turns while the sheets are hidden, and the framing stays theirs', () => {
    const made = mount('3d')
    sheets(made, false)
    made.cam.panBy(140, -60, { animate: false })
    made.cam.zoomBy(1.7, { animate: false })
    made.frames(TO_REST)
    const was = standing(made)
    expect(framingIsAutomatic()).toBe(false)
    names(made, 'never')
    names(made, 'always')
    expect(standing(made)).toBe(was)
  })

  it('the flat view does not move for the switch, with the sheets hidden or shown', () => {
    const made = mount('2d')
    sheets(made, false)
    const was = standing(made)
    names(made, 'never')
    expect(standing(made)).toBe(was)
  })
})
