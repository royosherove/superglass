import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Scroll } from '../src/pointer/scroll.ts'
import * as T from '../src/scene/stage/wheelDevices.ts'
import type { SentWheel, WheelDevice, WheelWhere } from '../src/scene/stage/wheelDevices.ts'
import { openApp, openSettingsHeading, ui, viewAtRest } from './helpers.ts'

/**
 * Scrolling over the diagram (a scroll up or down with the mouse on the diagram zooms in or out),
 * and the choice of what a scroll does, on the reference drawing at 1280 x 720.
 *
 * Only W1 is a real wheel (Playwright's own, a notched wheel at a screen of 1). Every other device is ITS NUMBERS
 * SENT to the canvas from the table of devices (src/scene/stage/wheelDevices.ts): a stream in one turn of the
 * page, separate notches 450 ms apart. A Mac is `navigator.platform` set before the page's code runs, Safari a
 * `GestureEvent` on the window, a zoomed page or a dense screen the context's `deviceScaleFactor`: no Mac and no
 * WebKit is run. The zoom is read as a person sees it (how many pixels a stretch of the ground takes at the
 * pointer) and the view's place from where a shape stands.
 */

const REFERENCE = 'sample=agent-platform-2027&mode=2d'
/** One notch (`NOTCH_STEP` of src/scene/stage/constants.ts). */
const NOTCH = 1.2
/** How far a pixel of a continuous device zooms, and a pixel of a pinch (`WHEEL_RATE`, `PINCH_RATE` there). */
const byDistance = (px: number): number => Math.exp(px * 0.0018)
const byPinch = (px: number): number => Math.exp(px * 0.011)
/** How far Playwright's wheel is turned (W1's row): one notch a call, and far enough that a zoom by its distance would be no notch's. */
const TURN = 240
/** Longer than the gap that ends a gesture (`WHEEL_GESTURE_GAP` of src/scene/stage/input.ts). */
const APART = 450

const COMMANDS: Record<Scroll, string> = { zoom: 'settings.scrollZooms', pan: 'settings.scrollPans', byDevice: 'settings.scrollByDevice' }
const VALUES: readonly Scroll[] = ['zoom', 'pan', 'byDevice']

interface Point {
  x: number
  y: number
}

/** What a device's events must do: zoom about the pointer by a factor, pan by so many pixels each way, or change the zoom alone. */
type Does = { zooms: number } | { pans: [sideways: number, upAndDown: number] } | { zoomsBy: number }

/** Opens the reference as a device's browser has it, with a choice kept as a person's would be, and gives an empty place of the stage. */
async function open(page: Page, where: WheelWhere, scroll: Scroll = 'zoom', query = REFERENCE): Promise<Point> {
  await page.addInitScript(
    ({ mac, safari, scroll }) => {
      if (mac) Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' })
      if (safari) (window as unknown as { GestureEvent: unknown }).GestureEvent = class {}
      // Once: a reload keeps what the page kept since.
      if (scroll !== 'zoom' && window.localStorage.getItem('e2e.seeded') === null) window.localStorage.setItem('superglass.scroll', scroll)
      window.localStorage.setItem('e2e.seeded', '1')
    },
    { mac: where.mac, safari: where.safari, scroll },
  )
  await openApp(page, query)
  await viewAtRest(page)
  expect(await page.evaluate(() => window.devicePixelRatio)).toBeCloseTo(where.dpr, 3)
  const at = await page.evaluate(() => {
    const canvas = window.__app.bridge.root!.gl.domElement
    const box = canvas.getBoundingClientRect()
    for (const [fx, fy] of [[0.5, 0.86], [0.3, 0.86], [0.7, 0.86], [0.5, 0.5]]) {
      const place = { x: Math.round(box.left + box.width * fx), y: Math.round(box.top + box.height * fy) }
      if (document.elementFromPoint(place.x, place.y) === canvas) return place
    }
    return null
  })
  expect(at, 'an empty place of the stage').not.toBeNull()
  await page.mouse.move(at!.x, at!.y)
  return at!
}

/** The zoom at a place of the page, and where the drawing's first shape stands on it. */
const seen = (page: Page, at: Point) =>
  page.evaluate((at) => {
    const { useDoc, bridge } = window.__app
    const node = Object.values(useDoc.getState().doc.nodes)[0] as { position: { x: number; z: number } }
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(node.position.x, 0, node.position.z).project(camera)
    // The point of the ground under a place of the page.
    const ground = (x: number, y: number) => {
      const nx = ((x - rect.left) / rect.width) * 2 - 1
      const ny = 1 - ((y - rect.top) / rect.height) * 2
      const near = camera.position.clone().set(nx, ny, -1).unproject(camera)
      const far = camera.position.clone().set(nx, ny, 1).unproject(camera)
      return near.lerp(far, -near.y / (far.y - near.y))
    }
    const stretch = 100
    return {
      scale: stretch / ground(at.x, at.y).distanceTo(ground(at.x + stretch, at.y)),
      x: rect.left + ((v.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - v.y) / 2) * rect.height,
    }
  }, at)

const dispatch = (page: Page, at: Point, events: readonly SentWheel[]) =>
  page.evaluate(
    ({ events, at }) => {
      const canvas = window.__app.bridge.root!.gl.domElement
      for (const sent of events) canvas.dispatchEvent(new WheelEvent('wheel', { ...sent, clientX: at.x, clientY: at.y, bubbles: true, cancelable: true }))
    },
    { events, at },
  )

/** Sends a device's events as the table times them. */
async function send(page: Page, at: Point, device: WheelDevice): Promise<void> {
  if (device.apart < 100) return dispatch(page, at, device.events)
  for (const event of device.events) {
    await dispatch(page, at, [event])
    await page.waitForTimeout(APART)
  }
}

/** Safari's pinch: no wheel event. */
const pinchInSafari = (page: Page, at: Point) =>
  page.evaluate(
    ({ at, scale }) => {
      const canvas = window.__app.bridge.root!.gl.domElement
      const gesture = (type: string, scale: number) => Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale, clientX: at.x, clientY: at.y })
      canvas.dispatchEvent(gesture('gesturestart', 1))
      canvas.dispatchEvent(gesture('gesturechange', scale))
    },
    { at, scale: T.P2_SCALE },
  )

/** From the opening pose: does `act`, waits for the view to rest and holds what it did against what it must do. */
async function holds(page: Page, at: Point, name: string, act: () => Promise<unknown>, does: Does): Promise<void> {
  await page.evaluate(() => {
    const kept = window as unknown as { scrollHome?: unknown }
    kept.scrollHome ??= window.__app.bridge.camera.getPose()
    window.__app.bridge.camera.setPose(kept.scrollHome as never, { animate: false })
  })
  await viewAtRest(page)
  const before = await seen(page, at)
  await act()
  await viewAtRest(page)
  const after = await seen(page, at)
  const ratio = after.scale / before.scale
  if ('pans' in does) {
    expect(ratio, `${name}: no zoom`).toBeCloseTo(1, 3)
    expect(Math.abs(Math.abs(after.x - before.x) - does.pans[0]), `${name}: sideways by ${does.pans[0]} px, was ${after.x - before.x}`).toBeLessThanOrEqual(1)
    expect(Math.abs(Math.abs(after.y - before.y) - does.pans[1]), `${name}: up or down by ${does.pans[1]} px, was ${after.y - before.y}`).toBeLessThanOrEqual(1)
  } else if ('zooms' in does) {
    expect(Math.abs(ratio / does.zooms - 1), `${name}: zooms ${does.zooms} times, was ${ratio}`).toBeLessThanOrEqual(0.005)
    // About the pointer: the shape stands as far from it as before, times the zoom.
    const off = Math.hypot(after.x - at.x - ratio * (before.x - at.x), after.y - at.y - ratio * (before.y - at.y))
    expect(off, `${name}: the place under the pointer stays under it`).toBeLessThanOrEqual(4)
  } else {
    expect(Math.abs(ratio / does.zoomsBy - 1), `${name}: zooms ${does.zoomsBy} times, was ${ratio}`).toBeLessThanOrEqual(0.005)
  }
  // The next row is a gesture of its own.
  await page.waitForTimeout(APART)
}

const choose = (page: Page, scroll: Scroll) => page.evaluate((id) => window.__app.runCommand(id), COMMANDS[scroll])
const keptChoice = (page: Page) => page.evaluate(() => window.localStorage.getItem('superglass.scroll'))
const messages = async (page: Page): Promise<string[]> => (await ui<Array<{ message: string }>>(page, 'toasts')).map((toast) => toast.message)
const titleOf = (page: Page, scroll: Scroll): Promise<string> =>
  page.evaluate((id) => window.__app.allCommands().find((command: { id: string }) => command.id === id)!.title, COMMANDS[scroll])

const travelled = (device: WheelDevice, axis: 'deltaX' | 'deltaY'): number => Math.abs(device.events.reduce((sum, event) => sum + (event[axis] ?? 0), 0))
const pans = (device: WheelDevice): Does => ({ pans: [travelled(device, 'deltaX'), travelled(device, 'deltaY')] })
const sideways = (device: WheelDevice): Does => ({ pans: [travelled(device, 'deltaX'), 0] })
const notches = (device: WheelDevice): Does => ({ zooms: NOTCH ** device.events.length })
const distance = (device: WheelDevice): Does => ({ zooms: byDistance(travelled(device, 'deltaY')) })
/** A stream whose first event is taken for a notch: every later event zooms by its distance and no more. */
const notchThenDistance = (device: WheelDevice): Does => ({ zooms: NOTCH * byDistance(travelled({ ...device, events: device.events.slice(1) }, 'deltaY')) })

/** Chrome on a Mac, the page at 100 %: what each row of the table must do under each value. */
const ON_A_MAC: Record<Scroll, ReadonlyArray<[WheelDevice, Does]>> = {
  zoom: [
    [T.N1, notches(T.N1)],
    [T.C1, distance(T.C1)],
    [T.C2, distance(T.C2)],
    [T.C4, sideways(T.C4)],
    [T.C6, distance(T.C6)],
    [T.G1, notchThenDistance(T.G1)],
    // Events the page made: never a notch and never in.
    [T.M1[0], { zooms: 1 / byDistance(travelled(T.M1[0], 'deltaY')) }],
  ],
  pan: [T.N1, T.C1, T.C2, T.C4, T.C6, T.G1, T.M1[0]].map((device) => [device, pans(device)]),
  byDevice: [
    [T.N1, notches(T.N1)],
    [T.C1, pans(T.C1)],
    [T.C2, pans(T.C2)],
    [T.C4, pans(T.C4)],
    [T.C6, pans(T.C6)],
    [T.G1, notchThenDistance(T.G1)],
  ],
}

/** What zooms or pans the same under every value: a pinch, Cmd held, Shift held. */
const WHATEVER_THE_CHOICE: ReadonlyArray<[WheelDevice, Does]> = [
  [T.P1, { zooms: byPinch(travelled(T.P1, 'deltaY')) }],
  [T.K1[0], notches(T.K1[0])],
  [T.K1[2], distance(T.K1[2])],
  [T.H1[1], sideways(T.H1[1])],
]

for (const value of VALUES) {
  test(`Chrome on a Mac, "${value}" kept before the page loads: each device of the table zooms or pans as the choice has it; a pinch, Cmd and Shift do the same under it`, async ({ page }) => {
    test.setTimeout(180_000)
    const at = await open(page, T.MAC, value)
    for (const [device, does] of [...ON_A_MAC[value], ...WHATEVER_THE_CHOICE]) await holds(page, at, device.name, () => send(page, at, device), does)
    expect(await keptChoice(page)).toBe(value === 'zoom' ? null : value)
  })

  test(`a real wheel, "${value}" kept before the page loads: a notch a call (W1), a tilt wheel (T1) and Shift and a notch (H1)`, async ({ page }) => {
    const at = await open(page, T.ELSEWHERE, value)
    await holds(page, at, 'W1 in', () => page.mouse.wheel(0, -TURN), value === 'pan' ? { pans: [0, TURN] } : { zooms: NOTCH })
    if (value !== 'pan') await holds(page, at, 'W1 out', () => page.mouse.wheel(0, TURN), { zooms: 1 / NOTCH })
    await holds(page, at, T.T1.name, () => send(page, at, T.T1), sideways(T.T1))
    await holds(page, at, T.H1[0].name, () => send(page, at, T.H1[0]), sideways(T.H1[0]))
  })
}

test('Safari’s numbers, the choice turned by its commands: a slow notch (N3) is a notch, a stream that is not whole (C5) zooms a notch and then by its distance, a pinch (P2) zooms under every value', async ({ page }) => {
  test.setTimeout(120_000)
  const at = await open(page, T.SAFARI)
  const safari: Record<Scroll, ReadonlyArray<[WheelDevice, Does]>> = {
    zoom: [[T.N3, notches(T.N3)], [T.C5, notchThenDistance(T.C5)]],
    pan: [[T.N3, pans(T.N3)], [T.C5, pans(T.C5)]],
    // The price of reading a notch from a delta that is not whole: it zooms where two fingers should pan.
    byDevice: [[T.N3, notches(T.N3)], [T.C5, notchThenDistance(T.C5)]],
  }
  for (const value of VALUES) {
    await choose(page, value)
    for (const [device, does] of safari[value]) await holds(page, at, `${device.name} under ${value}`, () => send(page, at, device), does)
    await holds(page, at, `P2 under ${value}`, () => pinchInSafari(page, at), { zoomsBy: T.P2_SCALE })
  }
})

for (const device of [...T.N2, ...T.N5]) {
  test.describe(`a notched wheel where the browser divides its deltas: ${device.name}`, () => {
    test.use({ deviceScaleFactor: device.where.dpr })

    test('is one notch an event where a scroll zooms, and pans by its pixels where it pans', async ({ page }) => {
      const at = await open(page, device.where)
      await holds(page, at, 'under zoom', () => send(page, at, device), notches(device))
      await choose(page, 'byDevice')
      await holds(page, at, 'by device', () => send(page, at, device), notches(device))
      const withCmd = { ...device, events: device.events.map((event) => ({ ...event, metaKey: true })) }
      await choose(page, 'pan')
      await holds(page, at, 'under pan', () => send(page, at, device), pans(device))
      await holds(page, at, 'K1: under pan, Cmd held', () => send(page, at, withCmd), notches(device))
    })
  })
}

test('the choice by the row of Settings holds at the next scroll, is kept as a plain word, and "Zooms" keeps nothing', async ({ page }) => {
  const at = await open(page, T.ELSEWHERE)
  const give = async (name: string) => {
    await page.keyboard.press('ControlOrMeta+,')
    await openSettingsHeading(page, 'Mouse and track pad')
    await page.getByRole('combobox', { name: 'Scrolling on the diagram' }).press('Enter')
    await page.getByRole('option', { name, exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('combobox', { name: 'Scrolling on the diagram' })).toHaveCount(0)
    await page.mouse.move(at.x, at.y)
  }
  await give('Pans, as on a track pad')
  expect(await keptChoice(page)).toBe('pan')
  await holds(page, at, 'N4 under the row’s "Pans"', () => send(page, at, T.N4), pans(T.N4))
  await give('Zooms')
  expect(await keptChoice(page)).toBeNull()
  await holds(page, at, 'N4 under the row’s "Zooms"', () => send(page, at, T.N4), notches(T.N4))
})

test('in 3D a notch of a real wheel zooms in and back', async ({ page }) => {
  const at = await open(page, T.ELSEWHERE, 'zoom', 'sample=agent-platform-2027&mode=3d')
  await holds(page, at, 'in', () => page.mouse.wheel(0, -TURN), { zoomsBy: NOTCH })
  await holds(page, at, 'out', () => page.mouse.wheel(0, TURN), { zoomsBy: 1 / NOTCH })
})

test('Basic has the same choice and default: a notch zooms about the pointer and nothing is kept', async ({ page }) => {
  const at = await open(page, T.ELSEWHERE, 'zoom', `app=basic&${REFERENCE}`)
  await holds(page, at, 'W1', () => page.mouse.wheel(0, -TURN), { zooms: NOTCH })
  expect(await keptChoice(page)).toBeNull()
})

test('a notch over a name being typed is a notch: the editor hands the wheel on as it came', async ({ page }) => {
  await open(page, T.ELSEWHERE)
  const shape = await page.evaluate(() => {
    const { useDoc, bridge } = window.__app
    const camera = bridge.root!.camera
    const canvas = bridge.root!.gl.domElement
    const rect = canvas.getBoundingClientRect()
    for (const node of Object.values(useDoc.getState().doc.nodes) as Array<{ position: { x: number; z: number } }>) {
      const v = camera.position.clone().set(node.position.x, 0, node.position.z).project(camera)
      const place = { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
      if (place.x > 200 && place.x < 850 && place.y > 150 && place.y < 600 && document.elementFromPoint(place.x, place.y) === canvas) return place
    }
    return null
  })
  expect(shape, 'a shape in the open middle of the stage').not.toBeNull()
  await page.mouse.click(shape!.x, shape!.y)
  await page.keyboard.press('Shift+Enter')
  const typing = () =>
    page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null
      return active !== null && (active.isContentEditable || /^(INPUT|TEXTAREA)$/.test(active.tagName))
    })
  await expect.poll(typing).toBe(true)
  await viewAtRest(page)
  const box = await page.locator(':focus').boundingBox()
  const over = { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 }
  await page.mouse.move(over.x, over.y)
  await holds(page, over, 'in', () => page.mouse.wheel(0, -TURN), { zoomsBy: NOTCH })
  await holds(page, over, 'out', () => page.mouse.wheel(0, TURN), { zoomsBy: 1 / NOTCH })
  expect(await typing()).toBe(true)
})

test('while presenting a smooth stroke zooms and no message is said', async ({ page }) => {
  const at = await open(page, T.MAC, 'zoom', `${REFERENCE}&present=1`)
  expect(await page.evaluate(() => Boolean(window.__app.useUI.getState().presenting))).toBe(true)
  await holds(page, at, T.C1.name, () => send(page, at, T.C1), { zoomsBy: byDistance(travelled(T.C1, 'deltaY')) })
  expect((await messages(page)).filter((message) => message.startsWith('Scrolling'))).toEqual([])
})

test('the first smooth scroll that zooms is told the way back once, to the letter, and never after a reload', async ({ page }) => {
  test.setTimeout(120_000)
  const at = await open(page, T.MAC)
  const s1 = `Scrolling zooms the diagram. For a track pad's two fingers to pan as before: press / and choose “${await titleOf(page, 'byDevice')}”.`
  await send(page, at, T.C1)
  await expect.poll(() => messages(page)).toEqual([s1])
  await page.waitForTimeout(APART)
  await send(page, at, T.C1)
  expect(await messages(page)).toEqual([s1])
  // Kept only when the message has lived its life.
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem('superglass.scrollSaid')), { timeout: 60_000 }).not.toBeNull()
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root)
  await viewAtRest(page)
  await send(page, at, T.C1)
  await page.waitForTimeout(APART)
  expect(await messages(page)).toEqual([])
})

test('the list of commands finds the three by "scroll", the one in force ticked; the second row turns Zooms into the choice by device', async ({ page }) => {
  await open(page, T.ELSEWHERE)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('scroll')
  const rows = page.locator('.palette__rows [role="option"]')
  // The order of the list's rows: Zooms leads while it is in force; the row by device is the second.
  for (const [index, value] of (['zoom', 'byDevice', 'pan'] as const).entries()) {
    await expect(rows.nth(index)).toHaveAttribute('data-command', COMMANDS[value])
    await expect(rows.nth(index)).toContainText(await titleOf(page, value))
    await expect(rows.nth(index).locator('.palette__lead svg')).toHaveCount(value === 'zoom' ? 1 : 0)
  }
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect.poll(() => keptChoice(page)).toBe('byDevice')
})
