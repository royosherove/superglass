// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SCROLLS } from '../../pointer/scroll'
import type { Scroll } from '../../pointer/scroll'
import { memoryStorage } from '../../store/testkit'
import { chooseScroll } from '../../ui/settings/scrollChoices'
import { bridge } from '../bridge'
import { NOTCH_STEP, PINCH_RATE, WHEEL_RATE } from './constants'
import { attachInput } from './input'
import type { InputHost } from './input'
import type { StageControls } from './StageControls'
import { C1, C2, C3, C4, C5, C6, ELSEWHERE, G1, H1, K1, M1, N1, N2, N3, N3_BRISK, N4, N5, N6, P1, P2_SCALE, T1, W1 } from './wheelDevices'
import type { SentWheel, WheelDevice, WheelWhere } from './wheelDevices'

/**
 * The table of devices (./wheelDevices.ts), row by row through the stage's own wheel listener, under each thing
 * a person may have chosen for scrolling: what the stage was asked to zoom by and what the view was panned by.
 */

const mac = vi.hoisted(() => ({ is: false }))
vi.mock('../../commands/registry', async (original) => ({
  ...(await original<typeof import('../../commands/registry')>()),
  get IS_MAC() {
    return mac.is
  },
}))

/** What one wheel event did: the zoom asked of the stage (natural log), or the pixels the view was panned by. */
type Did = { zoom: number } | { pan: [number, number] }

let did: Did[]
let canvas: HTMLCanvasElement
let detach: () => void
/** The page's clock, in milliseconds: every device's first event is a gesture of its own. */
let clock = 0
const camera = bridge.camera

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  document.body.innerHTML = '<main class="app__stage"><div class="app__canvas"><canvas></canvas></div></main>'
  canvas = document.querySelector('canvas')!
  did = []
  const nothing = () => {}
  const host: InputHost = {
    controls: { addEventListener: nothing, removeEventListener: nothing } as unknown as StageControls,
    acceptsInput: () => true,
    setModifiers: nothing,
    wheel: (zoom) => did.push({ zoom }),
    holdDrag: nothing,
    dragStarted: nothing,
    dragChanged: nothing,
    dragEnded: nothing,
  }
  bridge.camera = { panBy: (dx: number, dy: number) => did.push({ pan: [dx, dy] }) } as unknown as typeof bridge.camera
  detach = attachInput(host, canvas)
})

afterEach(() => {
  detach()
  bridge.camera = camera
  chooseScroll('zoom')
  setWhere(ELSEWHERE)
  vi.unstubAllGlobals()
})

/** Makes this window the browser a device's numbers are from. */
function setWhere(where: WheelWhere): void {
  mac.is = where.mac
  if (where.safari) Object.defineProperty(window, 'GestureEvent', { value: class {}, configurable: true })
  else Reflect.deleteProperty(window, 'GestureEvent')
  Object.defineProperty(window, 'devicePixelRatio', { value: where.dpr, configurable: true })
}

/** One wheel event on the canvas as a device sends it, `after` milliseconds after the event before. */
function turn(sent: SentWheel, after: number): void {
  const { wheelDeltaX = 0, wheelDeltaY = 0, ...init } = sent
  const event = new WheelEvent('wheel', { ...init, clientX: 482, clientY: 416, bubbles: true, cancelable: true })
  clock += after
  Object.defineProperties(event, { timeStamp: { value: clock }, wheelDeltaX: { value: wheelDeltaX }, wheelDeltaY: { value: wheelDeltaY } })
  canvas.dispatchEvent(event)
}

/** A device's events under a choice, a gesture of its own: what each did, in order. */
function sends(device: WheelDevice, choice: Scroll): Did[] {
  chooseScroll(choice)
  setWhere(device.where)
  did = []
  device.events.forEach((sent, i) => turn(sent, i === 0 ? 10_000 : device.apart))
  return did
}

const zoomOf = (entry: Did | undefined): number => (entry && 'zoom' in entry ? entry.zoom : NaN)
const panOf = (entry: Did | undefined): [number, number] | null => (entry && 'pan' in entry ? entry.pan : null)
/** How far an event zooms by its distance alone. */
const byDistance = (sent: SentWheel): number => -(sent.deltaY ?? 0) * WHEEL_RATE
const ZOOMING: readonly Scroll[] = ['zoom', 'byDevice']

describe('a notched wheel, whatever the browser and the page’s zoom make of a notch', () => {
  const notched = [N1, ...N2, N3, N4, ...N5, N6, W1]

  it.each(ZOOMING)('zooms one step a notch when scrolling is set to %s, and a negative deltaY zooms in', (choice) => {
    for (const device of notched) {
      const zooms = sends(device, choice).map(zoomOf)
      expect(zooms, device.name).toHaveLength(device.events.length)
      for (const zoom of zooms) expect(zoom, device.name).toBeCloseTo(NOTCH_STEP, 9)
    }
  })

  it.each(ZOOMING)('zooms out again by the same step when turned the other way, set to %s', (choice) => {
    const back = (sent: SentWheel): SentWheel => ({ ...sent, deltaY: -sent.deltaY!, wheelDeltaY: sent.wheelDeltaY === undefined ? undefined : -sent.wheelDeltaY })
    for (const device of notched) {
      for (const zoom of sends({ ...device, events: device.events.map(back) }, choice).map(zoomOf)) expect(zoom, device.name).toBeCloseTo(-NOTCH_STEP, 9)
    }
  })

  it('pans by the event’s own pixels where every scroll pans, a wheel in lines by 16 px a line', () => {
    for (const device of [N1, ...N2, N3, N4, ...N5, W1]) {
      expect(sends(device, 'pan').map(panOf), device.name).toEqual(device.events.map((sent) => [0, sent.deltaY]))
    }
    expect(sends(N6, 'pan').map(panOf)).toEqual([[0, -48]])
  })

  it('in Safari, turned briskly, is not told from two fingers: it zooms by its distance, and pans by the device', () => {
    expect(sends(N3_BRISK, 'zoom').map(zoomOf)[0]).toBeCloseTo(22 * WHEEL_RATE, 9)
    expect(sends(N3_BRISK, 'byDevice').map(panOf)).toEqual([[0, -22]])
  })
})

describe('a continuous device: a smooth wheel, a Magic Mouse, two fingers', () => {
  it.each([C1, C2, C3])('$name zooms by how far it went and the view never slides, when scrolling zooms', (device) => {
    const all = sends(device, 'zoom')
    expect(all.map(panOf).filter(Boolean)).toEqual([])
    all.forEach((entry, i) => expect(zoomOf(entry)).toBeCloseTo(byDistance(device.events[i]), 9))
    expect(all).toHaveLength(device.events.length)
  })

  it.each([C1, C2, C3])('$name pans by its pixels where scrolling pans and by the device', (device) => {
    for (const choice of ['pan', 'byDevice'] as const) {
      expect(sends(device, choice).map(panOf)).toEqual(device.events.map((sent) => [sent.deltaX ?? 0, sent.deltaY]))
    }
  })

  it('C6, a slanted stroke, zooms at every event and never slides, though its middle goes more sideways', () => {
    const all = sends(C6, 'zoom')
    expect(all.map(panOf).filter(Boolean)).toEqual([])
    all.forEach((entry, i) => expect(zoomOf(entry)).toBeCloseTo(byDistance(C6.events[i]), 9))
  })

  it('C4, a sideways swipe, pans and never zooms: sideways alone where scrolling zooms', () => {
    expect(sends(C4, 'zoom').map(panOf)).toEqual(C4.events.map((sent) => [sent.deltaX, 0]))
    for (const choice of ['pan', 'byDevice'] as const) {
      expect(sends(C4, choice).map(panOf)).toEqual(C4.events.map((sent) => [sent.deltaX, sent.deltaY]))
    }
  })

  it('T1, a tilt wheel, pans sideways under every choice', () => {
    for (const choice of SCROLLS) expect(sends(T1, choice).map(panOf)).toEqual([[100, 0]])
  })

  it.each(ZOOMING)('G1 and C5, misread at their first event, zoom one notch there and no later event more than its distance (%s)', (choice) => {
    for (const device of [G1, C5]) {
      const [first, ...rest] = sends(device, choice).map(zoomOf)
      expect(first, device.name).toBeCloseTo(NOTCH_STEP, 9)
      rest.forEach((zoom, i) => expect(zoom, device.name).toBeCloseTo(byDistance(device.events[i + 1]), 9))
    }
  })

  it('C5 pans where every scroll pans', () => {
    expect(sends(C5, 'pan').map(panOf)).toEqual(C5.events.map((sent) => [0, sent.deltaY]))
  })
})

describe('M1, events a page made with no legacy delta of its own', () => {
  it.each(M1)('$name: never a notch and never in: both zoom out by their distance when scrolling zooms', (device) => {
    const zooms = sends(device, 'zoom').map(zoomOf)
    expect(zooms[0]).toBeCloseTo(-4.0002 * WHEEL_RATE, 9)
    expect(zooms[1]).toBeCloseTo(-100 * WHEEL_RATE, 9)
  })

  it.each(M1)('$name: by the device the small one pans and the large one zooms out; where scrolling pans both pan', (device) => {
    const [small, large] = sends(device, 'byDevice')
    expect(panOf(small)).toEqual([0, 4.0002])
    expect(zoomOf(large)).toBeCloseTo(-100 * WHEEL_RATE, 9)
    expect(sends(device, 'pan').map(panOf)).toEqual([[0, 4.0002], [0, 100]])
  })
})

describe('what zooms and what pans under every choice', () => {
  it.each(SCROLLS)('P1, a pinch in Chrome, zooms by how far the fingers went (%s)', (choice) => {
    expect(sends(P1, choice).map(zoomOf)[0]).toBeCloseTo(2.5 * PINCH_RATE, 9)
  })

  it.each(SCROLLS)('P2, a pinch in Safari, zooms by its scale (%s)', (choice) => {
    chooseScroll(choice)
    canvas.dispatchEvent(new Event('gesturestart', { cancelable: true }))
    canvas.dispatchEvent(Object.assign(new Event('gesturechange', { cancelable: true }), { scale: P2_SCALE }))
    expect(did.map(zoomOf)[0]).toBeCloseTo(Math.log(P2_SCALE), 9)
  })

  it.each(SCROLLS)('K1, Cmd held: a notch is a notch on a zoomed page too, a smooth stroke zooms by its distance (%s)', (choice) => {
    const [notch, zoomedPage, smooth] = K1
    for (const zoom of sends(notch, choice).map(zoomOf)) expect(zoom).toBeCloseTo(NOTCH_STEP, 9)
    expect(sends(zoomedPage, choice).map(zoomOf)[0]).toBeCloseTo(NOTCH_STEP, 9)
    sends(smooth, choice).forEach((entry, i) => expect(zoomOf(entry)).toBeCloseTo(byDistance(smooth.events[i]), 9))
  })

  it.each(SCROLLS)('H1, Shift and a notch, pans sideways and never zooms, also 100 ms after a plain notch (%s)', (choice) => {
    for (const device of H1) {
      const sideways = device.events[0].deltaX
      expect(sends(device, choice).map(panOf), device.name).toEqual([[sideways, 0]])
      sends(N4, choice)
      did = []
      turn(H1[0].events[0], 100)
      expect(did.map(panOf)).toEqual([[-100, 0]])
    }
  })

  it('a wheel in lines that Shift left on the vertical axis pans sideways', () => {
    expect(sends({ ...N6, events: [{ ...N6.events[0], shiftKey: true }] }, 'zoom').map(panOf)).toEqual([[-48, 0]])
  })
})

describe('a notch told by a sign that can err', () => {
  it.each([N2[0], N3])('$name, 20 ms after another event, zooms by its distance and not a notch', (device) => {
    const twice = { ...device, events: [device.events[0], device.events[0]], apart: 20 }
    const [first, second] = sends(twice, 'zoom').map(zoomOf)
    expect(first).toBeCloseTo(NOTCH_STEP, 9)
    expect(second).toBeCloseTo(byDistance(device.events[0]), 9)
  })
})

describe('the gesture’s axis', () => {
  it('is held while events come within 400 ms of each other, and asked anew after that', () => {
    chooseScroll('zoom')
    setWhere(ELSEWHERE)
    turn({ deltaY: -100, wheelDeltaY: 120 }, 10_000)
    // a tilt in the middle of an up and down gesture does nothing: the gesture zooms
    turn({ deltaX: 100, wheelDeltaX: -120 }, 300)
    expect(did).toHaveLength(1)
    // the same tilt as a gesture of its own pans sideways
    turn({ deltaX: 100, wheelDeltaX: -120 }, 450)
    expect(panOf(did[1])).toEqual([100, 0])
  })
})
