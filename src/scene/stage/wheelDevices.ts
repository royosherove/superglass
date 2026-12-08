/**
 * What each device sends for a scroll, as the browsers' source and MDN have it (nothing here was seen on a Mac):
 * data only, for the unit cases of ./input.ts and the browser cases. `deltaY` and `deltaX` are in pixels unless
 * `deltaMode` says lines; `wheelDeltaY` and `wheelDeltaX` are the browsers' older words for the same turn.
 *
 * This file imports nothing, so that the browser cases read it as it is (their type check asks every import of
 * a file they read for its extension): where an event is made is typed here, and ./input.ts reads the type.
 */

/** Where a wheel event was made: what its numbers say depends on it. */
export interface WheelWhere {
  /** A Mac: there a continuous device's legacy delta is three times its delta, at any zoom of the page. */
  mac: boolean
  /** Safari: its legacy delta follows the system's accelerated delta, not the raw notch. */
  safari: boolean
  /** The screen's factor times the page's own zoom: Chromium divides a notch's legacy delta by it. */
  dpr: number
}

/** One wheel event as a device sends it: what is not named is 0 or false. */
export interface SentWheel {
  deltaX?: number
  deltaY?: number
  wheelDeltaX?: number
  wheelDeltaY?: number
  deltaMode?: number
  ctrlKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
}

export interface WheelDevice {
  /** The row's name in the table of devices: 'N2 at 110 %'. */
  name: string
  where: WheelWhere
  events: readonly SentWheel[]
  /** Milliseconds from one event to the next: 16 within one stroke, 450 between turns that are each a gesture of their own. */
  apart: number
}

/** Chrome on a Mac. */
export const MAC: WheelWhere = { mac: true, safari: false, dpr: 1 }
/** Safari on a Mac. */
export const SAFARI: WheelWhere = { mac: true, safari: true, dpr: 1 }
/** Chrome on Windows or Linux, the screen and the page at 100 %. */
export const ELSEWHERE: WheelWhere = { mac: false, safari: false, dpr: 1 }

const STROKE = 16
const APART = 450

/** A continuous device's legacy delta: three times the delta, the sign turned, cut to a whole number. */
const thrice = (delta: number): number => Math.trunc(-3 * delta) || 0

/** A stroke of a continuous device, up and down: how far each event went. */
const SMOOTH = [-1, -2, -4, -7, -5, -3, -1]

const upAndDown = (deltaY: number): SentWheel => ({ deltaY, wheelDeltaY: thrice(deltaY) })
const slanted = (deltaY: number, deltaX: number): SentWheel => ({ deltaY, deltaX, wheelDeltaY: thrice(deltaY), wheelDeltaX: thrice(deltaX) })

/** A slow notch of a wheel in Chrome on a Mac: 40 times the system's accelerated delta. */
const SLOW_NOTCH = -4.000244140625

/** N1: a notched wheel, Chrome on a Mac, the page at 100 %: a slow notch and a brisk one. */
export const N1: WheelDevice = { name: 'N1', where: MAC, apart: APART, events: [{ deltaY: SLOW_NOTCH, wheelDeltaY: 120 }, { deltaY: -22, wheelDeltaY: 120 }] }

/** N2: the same wheel after Cmd and plus or minus: both numbers are divided by the page's zoom. */
export const N2: readonly WheelDevice[] = [
  { zoom: 1.1, deltaY: -3.6366, wheelDeltaY: 109 },
  { zoom: 1.25, deltaY: -3.2002, wheelDeltaY: 96 },
  { zoom: 1.5, deltaY: -2.6668, wheelDeltaY: 80 },
  { zoom: 0.8, deltaY: -5.0003, wheelDeltaY: 150 },
].map(({ zoom, ...notch }) => ({ name: `N2 at ${Math.round(zoom * 100)} %`, where: { ...MAC, dpr: zoom }, apart: APART, events: [notch] }))

/** N3: a notched wheel in Safari, turned slowly: the legacy delta follows the accelerated delta. */
export const N3: WheelDevice = { name: 'N3', where: SAFARI, apart: APART, events: [{ deltaY: SLOW_NOTCH, wheelDeltaY: 12 }] }
/** The same turned briskly: its delta is whole, and nothing tells it from two fingers. */
export const N3_BRISK: WheelDevice = { name: 'N3 brisk', where: SAFARI, apart: APART, events: [{ deltaY: -22, wheelDeltaY: 66 }] }

/** N4: a notched wheel, Chrome on Windows or Linux. */
export const N4: WheelDevice = { name: 'N4', where: ELSEWHERE, apart: APART, events: [{ deltaY: -100, wheelDeltaY: 120 }] }

/** N5: the same with the page at 125 %, and on a screen of factor 2 as Playwright makes one. */
export const N5: readonly WheelDevice[] = [
  { name: 'N5 at 125 %', where: { ...ELSEWHERE, dpr: 1.25 }, apart: APART, events: [{ deltaY: -80, wheelDeltaY: 96 }] },
  { name: 'N5 on a screen of 2', where: { ...ELSEWHERE, dpr: 2 }, apart: APART, events: [{ deltaY: -240, wheelDeltaY: 60 }] },
]

/** N6: Firefox reports a notch as three lines. */
export const N6: WheelDevice = { name: 'N6', where: ELSEWHERE, apart: APART, events: [{ deltaY: -3, deltaMode: 1 }] }

/** C1: a wheel made smooth by its driver: one stroke. */
export const C1: WheelDevice = { name: 'C1', where: MAC, apart: STROKE, events: SMOOTH.map(upAndDown) }

/** C2, C3: a Magic Mouse and two fingers: the same stroke with a pixel sideways in some events and a tail of momentum. */
const WITH_A_TAIL: readonly SentWheel[] = [...SMOOTH, -1, -1].map((deltaY, i) => slanted(deltaY, i % 3 === 1 ? 1 : 0))
export const C2: WheelDevice = { name: 'C2', where: MAC, apart: STROKE, events: WITH_A_TAIL }
export const C3: WheelDevice = { name: 'C3', where: MAC, apart: STROKE, events: WITH_A_TAIL }

/** C4: a sideways swipe: the sideways part is the larger from its first event. */
export const C4: WheelDevice = { name: 'C4', where: MAC, apart: STROKE, events: [-2, -5, -9, -6, -3, -1].map((deltaX, i) => slanted(i % 2, deltaX)) }

/** C5: a continuous device in Safari, IF its deltas are not whole there (nothing read says they are). */
export const C5: WheelDevice = { name: 'C5', where: SAFARI, apart: STROKE, events: [-1.5, -2.5, -4.5, -7.5, -5.5, -3.5, -1.5].map(upAndDown) }

/** C6: a slanted stroke: in its middle events the sideways part is the larger. */
export const C6: WheelDevice = { name: 'C6', where: MAC, apart: STROKE, events: SMOOTH.map((deltaY, i) => slanted(deltaY, [0, 1, 6, 9, 7, 2, 0][i])) }

/** G1: a continuous stroke whose first event is exactly 40 px, the picture of a notch. */
export const G1: WheelDevice = { name: 'G1', where: MAC, apart: STROKE, events: [{ deltaY: -40, wheelDeltaY: 120 }, ...C1.events] }

/** M1: events a page made with no legacy field, as Chromium fills them: the whole part of the delta, THE SAME SIGN. */
const PAGE_MADE: readonly SentWheel[] = [{ deltaY: 4.0002, wheelDeltaY: 4 }, { deltaY: 100, wheelDeltaY: 100 }]
export const M1: readonly WheelDevice[] = [
  { name: 'M1 on a Mac', where: MAC, apart: APART, events: PAGE_MADE },
  { name: 'M1 elsewhere', where: ELSEWHERE, apart: APART, events: PAGE_MADE },
]

/** P1: a pinch in Chrome: Ctrl set though no key is down, a few pixels, a whole notch of legacy delta. */
export const P1: WheelDevice = { name: 'P1', where: MAC, apart: STROKE, events: [{ deltaY: -2.5, wheelDeltaY: 120, ctrlKey: true }] }

/** P2: a pinch in Safari is no wheel event: `gesturestart`, then `gesturechange` with this scale. */
export const P2_SCALE = 1.1

/** K1: Cmd held over a notch, a notch on a zoomed page and a smooth stroke. */
export const K1: readonly WheelDevice[] = [N1, N2[0], C1].map((device) => ({
  ...device,
  name: `K1 with ${device.name}`,
  events: device.events.map((event) => ({ ...event, metaKey: true })),
}))

/** H1: Shift and a notch: the system moves the turn to the sideways axis. */
export const H1: readonly WheelDevice[] = [
  { name: 'H1', where: ELSEWHERE, apart: APART, events: [{ deltaX: -100, wheelDeltaX: 120, shiftKey: true }] },
  { name: 'H1 on a Mac', where: MAC, apart: APART, events: [{ deltaX: SLOW_NOTCH, wheelDeltaX: 120, shiftKey: true }] },
]

/** T1: a tilt wheel. */
export const T1: WheelDevice = { name: 'T1', where: ELSEWHERE, apart: APART, events: [{ deltaX: 100, wheelDeltaX: -120 }] }

/** W1: Playwright's own `page.mouse.wheel(0, n)`: one notch a call whatever `n`. It is N4 and no other device. */
export const W1: WheelDevice = { name: 'W1', where: ELSEWHERE, apart: APART, events: [{ deltaY: -240, wheelDeltaY: 120 }] }
