// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NOTCH_STEP, WHEEL_MAX_STEP } from './constants'
import { attachInput, isPinch, notchesOf, scrollDoes, wheelKind, wheelNotches, wheelStep } from './input'
import type { InputHost, WheelLike } from './input'
import { eyeHost } from './sheets/eyeHost'
import type { StageControls } from './StageControls'
import { C1, C5, C6, ELSEWHERE, G1, M1, MAC, N2, N3, N3_BRISK, N5, SAFARI, T1 } from './wheelDevices'

const wheel = (over: Partial<WheelLike>): WheelLike => ({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, shiftKey: false, ...over })

describe('wheel zoom', () => {
  it('zooms one step a notch whatever the platform makes of a notch', () => {
    // Windows and Linux: 100 px
    expect(Math.exp(wheelStep(wheel({ deltaY: -100, wheelDeltaY: 120 }), 'mouse'))).toBeCloseTo(1.2, 6)
    // macOS, a slow click of an ordinary mouse wheel: 4 px
    expect(Math.exp(wheelStep(wheel({ deltaY: -4.000244140625, wheelDeltaY: 120 }), 'mouse'))).toBeCloseTo(1.2, 6)
    // macOS, the same click made briskly: more pixels, still one notch
    expect(Math.exp(wheelStep(wheel({ deltaY: -22, wheelDeltaY: 120 }), 'mouse'))).toBeCloseTo(1.2, 6)
    // Firefox: three lines
    expect(Math.exp(wheelStep(wheel({ deltaY: -3, deltaMode: 1 }), 'mouse'))).toBeCloseTo(1.2, 6)
    // and out again by the same amount
    expect(Math.exp(wheelStep(wheel({ deltaY: 4.000244140625, wheelDeltaY: -120 }), 'mouse'))).toBeCloseTo(1 / 1.2, 6)
  })

  it('counts notches from the legacy delta, the line count, and Shift + wheel on the sideways axis', () => {
    expect(wheelNotches(wheel({ deltaY: -200, wheelDeltaY: 240 }))).toBe(2)
    expect(wheelNotches(wheel({ deltaY: 6, deltaMode: 1 }))).toBe(-2)
    expect(wheelNotches(wheel({ deltaX: -100, wheelDeltaX: 120, wheelDeltaY: 0, shiftKey: true }))).toBe(1)
    // a trackpad's deltas are not whole notches, and an event without the legacy field does not say
    expect(wheelNotches(wheel({ deltaY: -7, wheelDeltaY: 21 }))).toBeNull()
    expect(wheelNotches(wheel({ deltaY: -100 }))).toBeNull()
  })

  it('never zooms by more than the limit in one event, however fast the wheel was spun', () => {
    expect(wheelStep(wheel({ deltaY: -1200, wheelDeltaY: 1440 }), 'mouse')).toBe(WHEEL_MAX_STEP)
    expect(wheelStep(wheel({ deltaY: 1200, wheelDeltaY: -1440 }), 'mouse')).toBe(-WHEEL_MAX_STEP)
    expect(NOTCH_STEP).toBeLessThan(WHEEL_MAX_STEP)
  })

  it('keeps zooming by distance for a pinch, for Cmd + two fingers, and for a wheel that reports no notches', () => {
    // a trackpad pinch: ctrl + wheel with small deltas
    const pinch = wheelStep(wheel({ deltaY: -5, wheelDeltaY: 15, ctrlKey: true }), 'trackpad')
    expect(pinch).toBeCloseTo(0.055, 6)
    // Cmd + two-finger scroll
    expect(wheelStep(wheel({ deltaY: -40, wheelDeltaY: 120 }), 'trackpad')).toBeCloseTo(0.072, 6)
    // no legacy delta at all: 100 px is still about 20 %
    expect(Math.exp(wheelStep(wheel({ deltaY: -100 }), 'mouse'))).toBeCloseTo(1.197, 3)
  })
})

describe('a trackpad pinch as Chromium sends it', () => {
  // ctrl + wheel, deltaY = 100 · ln(scale) a little at a time, and the legacy delta of a whole notch on every event
  const pinchEvent = (deltaY: number) => wheel({ deltaY, wheelDeltaY: deltaY < 0 ? 120 : -120, ctrlKey: true })
  /** The zoom factor a run of pinch events adds up to, taken for a mouse as `wheelKind` used to take them. */
  const zoomOf = (deltas: number[]) => Math.exp(deltas.reduce((sum, deltaY) => sum + wheelStep(pinchEvent(deltaY), 'mouse'), 0))

  it('zooms by how far the fingers travelled, not by a notch an event', () => {
    expect(isPinch(pinchEvent(-2.5))).toBe(true)
    expect(wheelStep(pinchEvent(-2.5), 'mouse')).toBeCloseTo(0.0275, 6)
    // ten such events: about a third, where ten notches would be more than six times
    expect(zoomOf(Array.from({ length: 10 }, () => -2.5))).toBeCloseTo(Math.exp(0.275), 6)
    // a pinch of x1.5 as the browser delivered it: sixteen events that add up to 100 · ln(1.5) = 40.55 px
    const open = [-1.002, -1.911, -3.215, -6.278, -4.1, -3.9, -3.3, -2.9, -2.6, -2.3, -2.1, -1.9, -1.7, -1.5, -1.2, -0.644]
    expect(open.reduce((a, b) => a + b, 0)).toBeCloseTo(-40.55, 2)
    expect(zoomOf(open)).toBeGreaterThan(1.4)
    expect(zoomOf(open)).toBeLessThan(1.6)
    // and closing the fingers again undoes it
    expect(zoomOf(open) * zoomOf(open.map((deltaY) => -deltaY))).toBeCloseTo(1, 6)
  })

  it('is not mistaken for Ctrl held over a mouse wheel, which still zooms a notch', () => {
    // Windows and Linux: a notch is far more than a pinch event ever is
    const notch = wheel({ deltaY: -100, wheelDeltaY: 120, ctrlKey: true })
    expect(isPinch(notch)).toBe(false)
    expect(wheelStep(notch, 'mouse')).toBeCloseTo(NOTCH_STEP, 9)
    // macOS: a slow click of the wheel is 4 px, the picture of a pinch event; the Control key being down tells them apart
    const slow = wheel({ deltaY: -4.000244140625, wheelDeltaY: 120, ctrlKey: true })
    expect(isPinch(slow, true)).toBe(false)
    expect(wheelStep(slow, 'mouse', true)).toBeCloseTo(NOTCH_STEP, 9)
    // a wheel that reports lines is never a pinch, and neither is a wheel event without Ctrl
    expect(isPinch(wheel({ deltaY: -3, deltaMode: 1, ctrlKey: true }))).toBe(false)
    expect(isPinch(wheel({ deltaY: -4.000244140625, wheelDeltaY: 120 }))).toBe(false)
  })

  it('counts as the trackpad: two fingers that slide straight after it pan, even when a delta looks like a notch', () => {
    const event = (timeStamp: number, over: Partial<WheelLike>) => ({ timeStamp, ...wheel(over) }) as unknown as WheelEvent
    // a mouse wheel first, so the verdict to overturn is "mouse"
    expect(wheelKind(event(10_000, { deltaY: -100, wheelDeltaY: 120 }))).toBe('mouse')
    // a pinch, well after it: taken for the trackpad although its legacy delta is a whole notch
    const first = event(11_000, { deltaY: -2.5, wheelDeltaY: 120, ctrlKey: true })
    expect(wheelKind(first, isPinch(first))).toBe('trackpad')
    // then two fingers slide, 40 px at a time (a legacy delta of exactly 120): still the trackpad, so it pans
    expect(wheelKind(event(11_100, { deltaY: 40, wheelDeltaY: -120 }))).toBe('trackpad')
    // without the pinch the same event, on its own, is a notch of a mouse wheel
    expect(wheelKind(event(20_000, { deltaY: 40, wheelDeltaY: -120 }))).toBe('mouse')
  })
})

describe('a wheel turned with the pointer on a layer’s eye', () => {
  /** What the stage was asked to zoom by, and where: one entry for each wheel event that zoomed. */
  let zooms: Array<{ step: number; x: number; y: number }>
  let canvas: HTMLCanvasElement
  let eye: HTMLElement
  let detach: () => void
  let gestures = 0

  beforeEach(() => {
    document.body.innerHTML =
      '<main class="app__stage"><div class="app__canvas"><canvas></canvas></div><div class="app__overlay"><div data-testid="legend"></div></div></main>'
    canvas = document.querySelector('canvas')!
    zooms = []
    const nothing = () => {}
    const host: InputHost = {
      controls: { addEventListener: nothing, removeEventListener: nothing } as unknown as StageControls,
      acceptsInput: () => true,
      setModifiers: nothing,
      wheel: (step, x, y) => zooms.push({ step, x, y }),
      holdDrag: nothing,
      dragStarted: nothing,
      dragChanged: nothing,
      dragEnded: nothing,
    }
    detach = attachInput(host, canvas)
    // An eye is HTML in the overlay of the eyes, beside the canvas and not inside it (sheets/eyeHost.ts).
    eye = eyeHost(canvas)!.appendChild(document.createElement('button'))
  })

  afterEach(() => detach())

  /** One notch of a mouse wheel turned on an element, the pointer at 482, 416 of the window: whether the stage took it from the page. */
  function notchOn(on: Element): boolean {
    const notch = new WheelEvent('wheel', { deltaY: -100, clientX: 482, clientY: 416, bubbles: true, cancelable: true })
    // A gesture of its own, long after the last: what it is taken for is read from this event alone (`wheelKind`).
    Object.defineProperty(notch, 'timeStamp', { value: 1e6 * ++gestures })
    on.dispatchEvent(notch)
    return notch.defaultPrevented
  }

  it('is the stage’s wheel: it zooms where the pointer is and never scrolls the page, as one turned on the canvas', () => {
    expect(notchOn(canvas)).toBe(true)
    expect(notchOn(eye)).toBe(true)
    expect(zooms).toHaveLength(2)
    expect(zooms[1]).toEqual(zooms[0])
    expect(zooms[1]).toMatchObject({ x: 482, y: 416 })
    expect(zooms[1].step).toBeGreaterThan(0)
  })

  it('is let go of with the canvas’s when the stage lets go of its input', () => {
    detach()
    expect(notchOn(eye)).toBe(false)
    expect(zooms).toEqual([])
  })

  it('leaves the wheel of a bar or a card of the stage its own: the legend scrolls inside itself', () => {
    expect(notchOn(document.querySelector('[data-testid="legend"]')!)).toBe(false)
    expect(zooms).toEqual([])
  })
})

describe('a notch of a wheel where the browser does not say 120', () => {
  /** A wheel event at a time of the page's clock: `wheelKind` reads the first of a gesture when the times are far apart. */
  const at = (timeStamp: number, over: Partial<WheelLike>) => ({ timeStamp, ...wheel(over) }) as unknown as WheelEvent
  let clock = 100_000
  const alone = (over: Partial<WheelLike>) => at((clock += 10_000), over)

  it.each([...N2, N3, ...N5])('$name is one notch in, a mouse’s, and zooms one step: a negative deltaY zooms in', ({ where, events: [notch] }) => {
    expect(notchesOf(wheel(notch), where)).toBe(1)
    expect(wheelKind(alone(notch), false, where)).toBe('mouse')
    expect(Math.exp(wheelStep(wheel(notch), 'mouse', false, where))).toBeCloseTo(1.2, 6)
  })

  it.each([...N2, N3, ...N5])('$name turned the other way is one notch out: the count’s sign is the delta’s turned', ({ where, events: [notch] }) => {
    const out = wheel({ deltaY: -notch.deltaY!, wheelDeltaY: -notch.wheelDeltaY! })
    expect(notchesOf(out, where)).toBe(-1)
    expect(Math.exp(wheelStep(out, 'mouse', false, where))).toBeCloseTo(1 / 1.2, 6)
  })

  it('is told only from an event that came slowly: 20 ms after another it zooms by its distance', () => {
    for (const { where, events: [notch] } of [N2[0], N3]) {
      expect(notchesOf(wheel(notch), where, 20)).toBeNull()
      expect(notchesOf(wheel(notch), where, 30)).toBe(1)
      expect(wheelStep(wheel(notch), 'mouse', false, where, 20)).toBeCloseTo(-notch.deltaY! * 0.0018, 9)
    }
    // a whole notch needs no such care: 120 is 120 however fast the wheel turns
    expect(notchesOf(wheel({ deltaY: -100, wheelDeltaY: 120 }), ELSEWHERE, 5)).toBe(1)
  })

  it('is never read from a continuous device: three times the delta on a Mac, small numbers elsewhere', () => {
    for (const sent of C1.events) expect(notchesOf(wheel(sent), MAC)).toBeNull()
    expect(notchesOf(wheel({ deltaY: -7, wheelDeltaY: 7 }), ELSEWHERE)).toBeNull()
    expect(notchesOf(wheel({ deltaY: -7, wheelDeltaY: 21 }), { ...ELSEWHERE, dpr: 2 })).toBeNull()
    // Safari's brisk notch has a whole delta: not told from two fingers
    expect(notchesOf(wheel(N3_BRISK.events[0]), SAFARI)).toBeNull()
  })

  it('M1: a legacy delta of the delta’s own sign is a page’s making: never a notch, and it zooms out, never in', () => {
    for (const { where, events } of M1) {
      for (const sent of events) {
        expect(notchesOf(wheel(sent), where)).toBeNull()
        expect(wheelStep(wheel(sent), 'mouse', false, where)).toBeLessThan(0)
      }
    }
    // on main this one zoomed IN by a notch
    expect(wheelStep(wheel({ deltaY: 120, wheelDeltaY: 120 }), 'mouse', false, ELSEWHERE)).toBeCloseTo(-120 * 0.0018, 9)
  })

  it('G1 and C5: the first event is a notch, no later event of the stroke is', () => {
    for (const { where, events: [first, ...rest] } of [G1, C5]) {
      expect(notchesOf(wheel(first), where)).toBe(1)
      for (const sent of rest) expect(notchesOf(wheel(sent), where, 16)).toBeNull()
    }
  })

  it('takes a gesture by its first event: lines for a mouse, two parts for a track pad, a notch for a mouse, a believed legacy delta for a track pad', () => {
    expect(wheelKind(alone({ deltaY: -3, deltaMode: 1 }), false, MAC)).toBe('mouse')
    expect(wheelKind(alone({ deltaY: -100, deltaX: 3, wheelDeltaY: 120 }), false, ELSEWHERE)).toBe('trackpad')
    expect(wheelKind(alone(T1.events[0]), false, ELSEWHERE)).toBe('mouse')
    expect(wheelKind(alone(C1.events[0]), false, MAC)).toBe('trackpad')
    expect(wheelKind(alone(N3_BRISK.events[0]), false, SAFARI)).toBe('trackpad')
    // no believed legacy delta: main's last rule
    expect(wheelKind(alone(M1[0].events[0]), false, MAC)).toBe('trackpad')
    expect(wheelKind(alone(M1[0].events[1]), false, MAC)).toBe('mouse')
  })

  it('zooms by nothing for an event with no vertical part, unless Shift moved a wheel’s turn sideways', () => {
    expect(wheelStep(wheel(T1.events[0]), 'mouse', false, ELSEWHERE)).toBe(0)
    expect(wheelStep(wheel({ deltaX: -100, wheelDeltaX: 120, shiftKey: true }), 'mouse', false, ELSEWHERE)).toBeCloseTo(NOTCH_STEP, 9)
  })
})

describe('what a scroll with no key held does, by a person’s choice', () => {
  const upAndDown = wheel({ deltaY: -7, wheelDeltaY: 21 })
  const sideways = wheel({ deltaX: -9, deltaY: -2 })

  it('zooms under “Zooms” whatever the device, and by the device only for a mouse', () => {
    expect(scrollDoes(upAndDown, 'trackpad', 'zoom')).toBe('zoom')
    expect(scrollDoes(upAndDown, 'mouse', 'zoom')).toBe('zoom')
    expect(scrollDoes(upAndDown, 'mouse', 'byDevice')).toBe('zoom')
    expect(scrollDoes(upAndDown, 'trackpad', 'byDevice')).toBe('pan')
  })

  it('pans under “Pans” whatever the device and whatever the gesture did before', () => {
    expect(scrollDoes(upAndDown, 'mouse', 'pan')).toBe('pan')
    expect(scrollDoes(upAndDown, 'trackpad', 'pan', 'zoom')).toBe('pan')
  })

  it('pans sideways for a gesture that begins more sideways than up and down, and only for such a one', () => {
    expect(scrollDoes(sideways, 'trackpad', 'zoom')).toBe('sideways')
    expect(scrollDoes(wheel({ deltaX: -2, deltaY: -2 }), 'trackpad', 'zoom')).toBe('zoom')
  })

  it('C6: a gesture keeps what its first event made it: a slanted stroke zooms throughout', () => {
    let held: 'zoom' | 'sideways' | null = null
    for (const sent of C6.events) {
      held = scrollDoes(wheel(sent), 'trackpad', 'zoom', held) as 'zoom' | 'sideways'
      expect(held).toBe('zoom')
    }
    expect(scrollDoes(upAndDown, 'trackpad', 'zoom', 'sideways')).toBe('sideways')
  })
})
