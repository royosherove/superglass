import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../../model/types'
import type { Take, TakeLook } from '../../record/take'
import { stillTake } from '../../record/takeWrittenTestkit'
import { takeShowsSheetInHand } from './takeSheetInHand'

const looked = (flat: boolean): TakeLook => ({ flat, projection: 'perspective' })
const STILL = stillTake()
const [{ id: GROUND }] = STILL.drawing.layers
const IN_HAND = [{ ms: 0, is: GROUND }]
/** A take in the 3D view with its one layer in hand, and what a row turns of it. */
const take = (turned: Partial<Take> = {}): Take => ({ ...STILL, look: looked(false), layer: IN_HAND, ...turned })
const drawing = (layer: object, settings: object = {}): ArchDocument => ({ ...STILL.drawing, layers: STILL.drawing.layers.map((one) => ({ ...one, ...layer })), settings: { ...STILL.drawing.settings, ...settings } })
const HIDDEN = drawing({ visible: false })

describe('whether the film of a take can show which layer was in hand', () => {
  it.each<[string, Take, boolean]>([
    ['it stood in the 3D view with a layer in hand', take(), true],
    ['the sheet of that layer is outline only: its edge is drawn wide', take({ drawing: drawing({ outlineOnly: true }) }), true],
    ['it turned to the 3D view later', take({ look: looked(true), looks: [{ ms: 400, is: looked(false) }] }), true],
    ['the layer was hidden until a later state', take({ drawing: HIDDEN, states: [{ ms: 300, is: STILL.drawing }] }), true],
    ['the layer that has a sheet came in hand later', take({ layer: [{ ms: 0, is: 'long-gone' }, { ms: 500, is: GROUND }] }), true],
    ['it never stood in the 3D view', take({ look: looked(true) }), false],
    ['it does not say which layer was in hand', take({ layer: undefined }), false],
    ['the layer was hidden', take({ drawing: HIDDEN }), false],
    ['the sheets were hidden', take({ drawing: drawing({}, { showLayerPlanes: false }) }), false],
    ['the layer is not in the drawing', take({ layer: [{ ms: 0, is: 'long-gone' }] }), false],
    ['the view was flat while the layer showed, and the layer hidden while it was the 3D view', take({ look: looked(true), looks: [{ ms: 400, is: looked(false) }], states: [{ ms: 400, is: HIDDEN }] }), false],
  ])('where %s', (_, of, shows) => {
    expect(takeShowsSheetInHand(of)).toBe(shows)
  })

  it('is found once a take: asked a thousand times, no state of it is read again', () => {
    let read = 0
    const states = Array.from({ length: 300 }, (_, at) => ({
      ms: at + 1,
      get is() {
        read += 1
        return HIDDEN
      },
    }))
    const of = take({ drawing: HIDDEN, states })
    expect(takeShowsSheetInHand(of)).toBe(false)
    const once = read
    expect(once).toBeGreaterThan(0)
    for (let asked = 0; asked < 1000; asked++) takeShowsSheetInHand(of)
    expect(read).toBe(once)
  })
})
