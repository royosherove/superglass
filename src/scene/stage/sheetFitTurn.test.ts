// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { useDoc } from '../../store/docStore'
import { chooseSheetFit, resetSheetFit } from '../../ui/settings/sheetFitChoices'
import type { SheetFit } from '../../ui/settings/sheetFitChoices'
import { framingIsAutomatic } from './Rig'
import { mount, stageForEachCase, standing, TO_REST } from './testing/keptViewStage'
import type { Kit } from './testing/keptViewStage'

/**
 * What a layer sheet fits and the view, on a real rig in 3D: a view that follows the drawing is framed afresh
 * when a person turns the choice (Settings), because the stack of sheets is another box then. A view that a
 * person placed never moves for it, and neither does the flat view, which has no sheet.
 */

stageForEachCase()
afterEach(() => resetSheetFit())

/** The wide ground layer hidden: the sheet of the layer that shows is far smaller than the one sheet around all the shapes. */
function hideTheWideLayer(made: Kit): void {
  const doc = useDoc.getState().doc
  useDoc.setState({ doc: { ...doc, layers: doc.layers.map((layer) => (layer.id === 'base' ? { ...layer, visible: false } : layer)) } })
  made.frames(TO_REST)
}

/** The person's choice turned, and the frames of whatever the rig began. */
function fit(made: Kit, to: SheetFit): void {
  chooseSheetFit(to)
  made.frames(TO_REST)
}

/** Where the camera stands and what it looks at. */
const placeOf = (made: Kit): number[] => [...made.cam.getPose().position, ...made.cam.getPose().target]

describe('a view that follows the drawing, in 3D', () => {
  it('is framed afresh when the choice turns: closer around the sheet of the one layer that shows, and back where it stood around sheets as large as the whole drawing', () => {
    const made = mount('3d')
    hideTheWideLayer(made)
    fit(made, 'whole')
    const whole = placeOf(made)
    const zoom = made.cam.getZoomPercent()
    fit(made, 'own')
    expect(made.cam.getZoomPercent()).toBeGreaterThan(zoom)
    fit(made, 'whole')
    placeOf(made).forEach((value, index) => expect(value, `number ${index} of the pose`).toBeCloseTo(whole[index], 2))
    expect(framingIsAutomatic()).toBe(true)
  })
})

describe('a view that a person placed, and the flat view', () => {
  it('a placed view stays where it is when the choice turns, and the framing stays theirs', () => {
    const made = mount('3d')
    hideTheWideLayer(made)
    made.cam.panBy(140, -60, { animate: false })
    made.cam.zoomBy(1.7, { animate: false })
    made.frames(TO_REST)
    const was = standing(made)
    expect(framingIsAutomatic()).toBe(false)
    fit(made, 'whole')
    fit(made, 'own')
    expect(standing(made)).toBe(was)
  })

  it('the flat view does not move for the choice', () => {
    const made = mount('2d')
    hideTheWideLayer(made)
    const was = standing(made)
    fit(made, 'whole')
    expect(standing(made)).toBe(was)
  })
})
