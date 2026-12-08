import { CameraControlsImpl } from '@react-three/drei'
import { describe, expect, it } from 'vitest'
import { cameraButtons, configureControls, dragKind, heldKind, rightButtonKind } from './StageControls'
import type { ControlState, DragKind } from './StageControls'

const A = CameraControlsImpl.ACTION

/** The buttons of a browser's `PointerEvent.buttons`. */
const LEFT = 1
const RIGHT = 2
const MIDDLE = 4

/** A state of the editor with nothing held: the Select tool, no key, no left drag handed over. */
function state(over: Partial<ControlState> = {}): ControlState {
  return { spatial: true, parallel: false, hand: false, alt: false, shift: false, leftDrag: null, rightDrag: 'orbit', holding: false, viewportHeight: 720, ...over }
}

/** Stands where the library's controls do: `configureControls` only writes fields on it. */
function configured(over: Partial<ControlState>): CameraControlsImpl {
  const controls = { mouseButtons: {}, touches: {} } as unknown as CameraControlsImpl
  configureControls(controls, state(over))
  return controls
}

/** What a drag of each button does once the controls are configured, read as the library holds it. */
function configuredButtons(over: Partial<ControlState>): Record<'left' | 'middle' | 'right', DragKind | null> {
  const { mouseButtons } = configured(over)
  return { left: dragKind(mouseButtons.left), middle: dragKind(mouseButtons.middle), right: dragKind(mouseButtons.right) }
}

const EITHER = [false, true] as const

describe('the camera’s buttons before the table of gestures, which is the table’s arrangement with the pan on the right button and no left drag handed over', () => {
  const before = (over: Partial<ControlState>) => configuredButtons({ leftDrag: null, rightDrag: 'pan', ...over })

  it('holds for every tool, key and view: left only with Alt, the Hand tool or Space; middle orbits in 3D; right pans, and orbits in 3D with Shift', () => {
    for (const spatial of EITHER) {
      for (const hand of EITHER) {
        for (const alt of EITHER) {
          for (const shift of EITHER) {
            expect(before({ spatial, hand, alt, shift })).toEqual({
              left: alt ? (spatial ? 'orbit' : 'pan') : hand ? 'pan' : null,
              middle: spatial ? 'orbit' : 'pan',
              right: spatial && shift ? 'orbit' : 'pan',
            })
          }
        }
      }
    }
  })

  it('leaves the wheel to the rig, and a finger orbits in 3D and pans in the flat view or with the Hand tool', () => {
    expect(configured({}).mouseButtons.wheel).toBe(A.NONE)
    expect(configured({ spatial: true }).touches.one).toBe(A.TOUCH_ROTATE)
    expect(configured({ spatial: true, hand: true }).touches.one).toBe(A.TOUCH_TRUCK)
    expect(configured({ spatial: false }).touches.one).toBe(A.TOUCH_TRUCK)
  })
})

describe('cameraButtons', () => {
  it('is what the controls are configured with', () => {
    for (const spatial of EITHER) {
      for (const leftDrag of [null, 'pan', 'orbit'] as const) {
        for (const rightDrag of ['pan', 'orbit'] as const) {
          const over = { spatial, leftDrag, rightDrag }
          expect(configuredButtons(over)).toEqual(cameraButtons(state(over)))
        }
      }
    }
  })

  it('leaves the left button to the stage at rest: nothing moves the view until a press is handed over', () => {
    expect(cameraButtons(state()).left).toBeNull()
  })

  it('gives the left button the drag that was handed over, in 3D as it was asked', () => {
    expect(cameraButtons(state({ leftDrag: 'pan' })).left).toBe('pan')
    expect(cameraButtons(state({ leftDrag: 'orbit' })).left).toBe('orbit')
  })

  it('keeps Alt, the Hand tool and Space in front of a drag handed over', () => {
    expect(cameraButtons(state({ leftDrag: 'pan', alt: true })).left).toBe('orbit')
    expect(cameraButtons(state({ leftDrag: 'orbit', hand: true })).left).toBe('pan')
    expect(cameraButtons(state({ leftDrag: 'pan', alt: true, hand: true })).left).toBe('orbit')
  })

  it('turns the 3D view with the right button where the table says so, and with Shift under every arrangement', () => {
    expect(cameraButtons(state({ rightDrag: 'orbit' })).right).toBe('orbit')
    expect(cameraButtons(state({ rightDrag: 'pan' })).right).toBe('pan')
    expect(cameraButtons(state({ rightDrag: 'pan', shift: true })).right).toBe('orbit')
  })

  it('never turns the flat view: an orbit asked there pans, on every button', () => {
    for (const shift of EITHER) {
      for (const alt of EITHER) {
        expect(cameraButtons(state({ spatial: false, leftDrag: 'orbit', rightDrag: 'orbit', shift, alt }))).toEqual({ left: 'pan', middle: 'pan', right: 'pan' })
      }
    }
  })
})

describe('rightButtonKind', () => {
  it('is what the table gives the right button, and an orbit with Shift whatever the table gives', () => {
    for (const rightDrag of ['orbit', 'pan'] as const) {
      expect(rightButtonKind(false, rightDrag)).toBe(rightDrag)
      expect(rightButtonKind(true, rightDrag)).toBe('orbit')
    }
  })
})

describe('heldKind', () => {
  const buttons = { left: A.TRUCK, middle: A.ROTATE, right: A.ROTATE, wheel: A.NONE } as CameraControlsImpl['mouseButtons']

  it('is the kind of the button that is held, by the buttons as they are set now', () => {
    expect(heldKind(buttons, LEFT)).toBe('pan')
    expect(heldKind(buttons, RIGHT)).toBe('orbit')
    expect(heldKind(buttons, MIDDLE)).toBe('orbit')
    expect(heldKind({ ...buttons, left: A.NONE }, LEFT)).toBeNull()
  })

  it('is nothing with no button held', () => {
    expect(heldKind(buttons, 0)).toBeNull()
  })

  it('is an orbit where two held buttons ask for both, as the library turns before it pans', () => {
    expect(heldKind(buttons, LEFT | RIGHT)).toBe('orbit')
  })
})
