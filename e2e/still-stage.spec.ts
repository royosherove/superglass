import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

/**
 * The still stage is read only. A page that only shows a drawing mounts the app's stage without the parts that
 * edit (src/embed/viewer) and holds the drawing read only at the door of the document store. Here a reader does
 * everything a hand can do to that page, in the flat view and in the 3D view: presses, double presses, the
 * other button, drags with every modifier, the wheel, keys, a finger and two. Then every press that an element
 * of the stage carries is pressed, and every handler that an object of the scene carries is called, whether the
 * pointer could reach it or not. Nothing of it moves the revision of the document, its history or its mark of
 * unsaved changes.
 *
 * The stage presents, which quiets the name tabs of the layers; one case wakes them and holds the same, so the
 * door is held alone. The last case lets the drawing go and does the same things: there the document changes,
 * which shows that what is done here does reach handlers that edit.
 *
 * The page is src/embed/viewer/look/still.html, which the development server alone serves.
 */

test.use({ viewport: { width: 1280, height: 720 }, hasTouch: true })

/** An example on three layers: in the 3D view of the app each wears a name tab that moves, raises and hides it. */
const LOOK = '/src/embed/viewer/look/still.html?sample=layered-system'

interface Still {
  useDoc: { getState: () => { doc: object; revision: number; past: unknown[]; future: unknown[]; dirty: boolean } }
  useUI: { getState: () => { viewMode: string; setPresenting: (on: boolean) => void; selection: { nodeIds: string[]; edgeIds: string[] } } }
  bridge: { camera: { getPose: () => Pose } | null; store: { getState: () => { scene: SceneObject; camera: object; gl: { domElement: HTMLCanvasElement }; internal: { hovered: Map<string, { eventObject: SceneObject }> } } } | null }
  holdReadOnly: (held: boolean) => void
}

interface Pose {
  position: [number, number, number]
  target: [number, number, number]
}

interface Place {
  x: number
  y: number
  z: number
  project: (camera: object) => Place
}

interface SceneObject {
  __r3f?: { handlers?: Record<string, ((event: object) => void) | undefined> }
  position: { constructor: new () => Place }
  getWorldPosition: (into: Place) => Place
  traverse: (visit: (object: SceneObject) => void) => void
}

type StillWindow = Window & { __still: Still; __first?: object }

/** Opens the page in a view and waits until the stage has drawn the drawing and what it draws stands still. */
async function open(page: Page, mode: '2d' | '3d'): Promise<void> {
  await page.goto(`${LOOK}&mode=${mode}`)
  await page.waitForFunction(() => (window as unknown as StillWindow).__still?.bridge.camera != null)
  const drawn = () =>
    page.evaluate(() => {
      let count = 0
      ;(window as unknown as StillWindow).__still.bridge.store?.getState().scene.traverse(() => (count += 1))
      return count
    })
  let before = -1
  await expect
    .poll(async () => {
      const now = await drawn()
      const still = now > 0 && now === before
      before = now
      return still
    }, { intervals: [400] })
    .toBe(true)
  expect(await page.evaluate(() => (window as unknown as StillWindow).__still.useUI.getState().viewMode)).toBe(mode)
  await page.evaluate(() => {
    const page = window as unknown as StillWindow
    page.__first = page.__still.useDoc.getState().doc
  })
}

/** What a change to the drawing would move. */
const held = (page: Page) =>
  page.evaluate(() => {
    const page = window as unknown as StillWindow
    const { doc, revision, past, future, dirty } = page.__still.useDoc.getState()
    return { revision, sameDocument: doc === page.__first, stepsBack: past.length, stepsForward: future.length, dirty }
  })

/** Places all over the stage. */
const PLACES = [160, 400, 640, 880, 1120].flatMap((x) => [120, 360, 600].map((y) => ({ x, y })))

/** A drag from a place, a button held, in a few moves. */
async function drag(page: Page, from: { x: number; y: number }, button: 'left' | 'middle' | 'right' = 'left'): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down({ button })
  for (const step of [1, 2, 3]) await page.mouse.move(from.x + step * 30, from.y + step * 20)
  await page.mouse.up({ button })
}

/** Everything a mouse does, at every place. */
async function byMouse(page: Page): Promise<void> {
  for (const at of PLACES) {
    await page.mouse.click(at.x, at.y)
    await page.mouse.dblclick(at.x, at.y)
    await page.mouse.click(at.x, at.y, { button: 'right' })
    await drag(page, at)
    await drag(page, at, 'middle')
    await drag(page, at, 'right')
    for (const modifier of ['Shift', 'Alt', 'ControlOrMeta']) {
      await page.keyboard.down(modifier)
      await drag(page, at)
      await page.mouse.click(at.x, at.y)
      await page.keyboard.up(modifier)
    }
    await page.mouse.wheel(0, 120)
    await page.mouse.wheel(0, -120)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -60)
    await page.mouse.wheel(0, 60)
    await page.keyboard.up('Control')
  }
}

const KEYS = [
  ...['Delete', 'Backspace', 'Enter', 'Escape', 'Space', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'],
  ...'abcdefghijklmnopqrstuvwxyz0123456789+-?/[].,'.split(''),
  ...['z', 'Shift+z', 'y', 'a', 'x', 'c', 'v', 'd', 'g', 'k', 'Enter', 'Backspace', 'ArrowUp', 'ArrowDown'].map((key) => `ControlOrMeta+${key}`),
  ...['Delete', 'Enter', 'Tab', 'ArrowUp', 'ArrowDown'].map((key) => `Shift+${key}`),
  ...['Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].map((key) => `Alt+${key}`),
]

/** Every key and chord, with the pointer over the drawing. */
async function byKeys(page: Page): Promise<void> {
  await page.mouse.move(640, 360)
  await page.mouse.click(640, 360)
  for (const key of KEYS) await page.keyboard.press(key)
}

/** A tap, one finger dragged, and two fingers pinched, at a few places. */
async function byTouch(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page)
  const touch = (type: string, points: { x: number; y: number }[]) =>
    session.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: points.map((point, id) => ({ ...point, id })) })
  for (const at of [PLACES[4], PLACES[7], PLACES[10]]) {
    await page.touchscreen.tap(at.x, at.y)
    await touch('touchStart', [at])
    for (const step of [1, 2, 3]) await touch('touchMove', [{ x: at.x + step * 30, y: at.y + step * 20 }])
    await touch('touchEnd', [])
    await touch('touchStart', [at, { x: at.x + 80, y: at.y }])
    for (const step of [1, 2, 3]) await touch('touchMove', [{ x: at.x - step * 15, y: at.y }, { x: at.x + 80 + step * 15, y: at.y }])
    await touch('touchEnd', [])
  }
  await session.detach()
}

/** Presses, by every kind of press, each element of the stage that could take one. Says how many. */
const byElements = (page: Page) =>
  page.evaluate(() => {
    const elements = [...document.querySelectorAll<HTMLElement>('[data-testid="still-stage"] :is(button, a, input, select, textarea, [role], [tabindex])')]
    for (const element of elements) {
      for (const type of ['pointerdown', 'pointerup', 'contextmenu', 'dblclick']) element.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1 }))
      element.click()
    }
    return elements.length
  })

/**
 * Calls every handler that an object of the scene carries, with an event made for it, and after each press
 * moves the pointer away and lets go. Says how many handlers it called, and where on the page each object that
 * carries one stands, for a real pointer to press there.
 */
const byHandlers = (page: Page) =>
  page.evaluate(() => {
    const { scene, camera, gl } = (window as unknown as StillWindow).__still.bridge.store!.getState()
    const canvas = gl.domElement.getBoundingClientRect()
    const KINDS: Record<string, string> = { onPointerDown: 'pointerdown', onPointerUp: 'pointerup', onPointerMove: 'pointermove', onPointerOver: 'pointerover', onPointerOut: 'pointerout', onPointerEnter: 'pointerenter', onPointerLeave: 'pointerleave', onClick: 'click', onDoubleClick: 'dblclick', onContextMenu: 'contextmenu', onWheel: 'wheel' }
    const places: { x: number; y: number }[] = []
    let called = 0
    scene.traverse((object) => {
      const handlers = Object.entries(object.__r3f?.handlers ?? {})
      if (handlers.length === 0) return
      const at = object.getWorldPosition(new object.position.constructor())
      const seen = object.getWorldPosition(new object.position.constructor()).project(camera)
      const x = canvas.left + ((seen.x + 1) / 2) * canvas.width
      const y = canvas.top + ((1 - seen.y) / 2) * canvas.height
      if (seen.z < 1 && x > 4 && x < canvas.right - 4 && y > 4 && y < canvas.bottom - 4) places.push({ x, y })
      const pointer = { bubbles: true, cancelable: true, button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y }
      for (const [name, handler] of handlers) {
        if (!handler) continue
        const nativeEvent = new PointerEvent(KINDS[name] ?? 'pointerdown', pointer)
        const event = { nativeEvent, object, eventObject: object, point: at, unprojectedPoint: at, intersections: [], distance: 0, delta: 0, camera, ...pointer, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, target: gl.domElement, currentTarget: gl.domElement, stopPropagation() {}, preventDefault() {} }
        called += 1
        try {
          handler(event)
        } catch {
          // A handler that wants more of an event than is made here has ended: it changed nothing after that.
        }
        for (const step of [1, 2, 3]) window.dispatchEvent(new PointerEvent('pointermove', { ...pointer, clientX: x + step * 40, clientY: y + step * 30 }))
        window.dispatchEvent(new PointerEvent('pointerup', { ...pointer, buttons: 0, clientX: x + 120, clientY: y + 90 }))
      }
    })
    return { called, places }
  })

/** Everything, in the order a reader could do it; then a real pointer at every object that carries a handler. Says how many handlers were called. */
async function everything(page: Page): Promise<number> {
  await byMouse(page)
  await byKeys(page)
  await byTouch(page)
  await byElements(page)
  const { called, places } = await byHandlers(page)
  for (const at of places) {
    await page.mouse.click(at.x, at.y)
    await drag(page, at)
    await page.keyboard.down('Shift')
    await drag(page, at)
    await page.keyboard.up('Shift')
  }
  await byElements(page)
  return called
}

for (const mode of ['2d', '3d'] as const) {
  test(`in the ${mode === '2d' ? 'flat' : '3D'} view no press, drag, wheel, key or finger changes the drawing`, async ({ page }) => {
    await open(page, mode)
    const first = await held(page)
    await byMouse(page)
    expect(await held(page), 'after the mouse').toEqual(first)
    await byKeys(page)
    expect(await held(page), 'after the keys').toEqual(first)
    await byTouch(page)
    expect(await held(page), 'after the fingers').toEqual(first)
    expect(await everything(page), 'handlers of the scene that were called').toBeGreaterThan(0)
    expect(await held(page), 'after every handler of the stage').toEqual(first)
  })
}

/** Where the camera looks, and from which side: the way from what it looks at to where it stands, as a length of one. */
const view = (page: Page) =>
  page.evaluate(() => {
    const { position, target } = (window as unknown as StillWindow).__still.bridge.camera!.getPose()
    const way = position.map((at, axis) => at - target[axis])
    const length = Math.hypot(...way)
    return { target, side: way.map((part) => part / length) }
  })

/** How far two points lie apart. */
const apart = (a: number[], b: number[]) => Math.hypot(...a.map((part, axis) => part - b[axis]))

test('a left drag on a shape or beside it moves the flat view and the 3D one and turns neither; a right drag turns the 3D one', async ({ page }) => {
  await open(page, '2d')
  const flat = await view(page)
  await drag(page, { x: 640, y: 360 })
  const moved = await view(page)
  expect(apart(moved.target, flat.target), 'the flat view moved').toBeGreaterThan(10)
  expect(apart(moved.side, flat.side), 'and did not turn').toBeLessThan(0.001)

  await open(page, '3d')
  const spatial = await view(page)
  await drag(page, { x: 640, y: 360 })
  const panned = await view(page)
  expect(apart(panned.target, spatial.target), 'the 3D view moved').toBeGreaterThan(10)
  expect(apart(panned.side, spatial.side), 'and did not turn').toBeLessThan(0.001)
  await drag(page, { x: 640, y: 360 }, 'right')
  const turned = await view(page)
  expect(apart(turned.side, panned.side), 'the right drag turned the 3D view').toBeGreaterThan(0.05)
})

/** What the stage holds as selected. */
const selected = (page: Page) =>
  page.evaluate(() => {
    const { nodeIds, edgeIds } = (window as unknown as StillWindow).__still.useUI.getState().selection
    return { shapes: nodeIds.length, connectors: edgeIds.length }
  })

/** A place where the pointer stands on a shape or a connector: a thing of the scene that takes a press and a double press hears the pointer there. */
async function onAThing(page: Page): Promise<{ x: number; y: number }> {
  for (const at of [640, 560, 720, 480, 800, 400, 880, 320, 960].flatMap((x) => [360, 280, 440, 200, 520].map((y) => ({ x, y })))) {
    await page.mouse.move(at.x, at.y)
    const hears = await page.evaluate(() =>
      [...((window as unknown as StillWindow).__still.bridge.store?.getState().internal.hovered.values() ?? [])].some(({ eventObject }) => {
        const handlers = eventObject.__r3f?.handlers
        return !!handlers?.onPointerDown && !!handlers.onDoubleClick
      }),
    )
    if (hears) return at
  }
  throw new Error('No thing of the drawing stands under any of the places.')
}

for (const mode of ['2d', '3d'] as const) {
  test(`in the ${mode === '2d' ? 'flat' : '3D'} view a press on a thing of the drawing selects nothing, and a drag that begins on it moves the view and turns nothing`, async ({ page }) => {
    await open(page, mode)
    const at = await onAThing(page)
    await page.mouse.down()
    expect(await selected(page), 'while the button is down').toEqual({ shapes: 0, connectors: 0 })
    await page.mouse.up()
    await page.mouse.dblclick(at.x, at.y)
    expect(await selected(page), 'after a press and a double press').toEqual({ shapes: 0, connectors: 0 })
    const before = await view(page)
    await drag(page, at)
    const after = await view(page)
    expect(apart(after.target, before.target), 'the view moved').toBeGreaterThan(10)
    expect(apart(after.side, before.side), 'and did not turn').toBeLessThan(0.001)
    expect(await selected(page), 'after the drag').toEqual({ shapes: 0, connectors: 0 })
    expect(await held(page)).toEqual({ revision: expect.any(Number), sameDocument: true, stepsBack: 0, stepsForward: 0, dirty: false })
  })
}

test('with the name tabs of the layers awake the drawing still does not change', async ({ page }) => {
  await open(page, '3d')
  const first = await held(page)
  await page.evaluate(() => (window as unknown as StillWindow).__still.useUI.getState().setPresenting(false))
  expect(await everything(page), 'handlers of the scene that were called').toBeGreaterThan(0)
  expect(await held(page)).toEqual(first)
})

test('the same hands change a drawing that is let go', async ({ page }) => {
  await open(page, '3d')
  const first = await held(page)
  await page.evaluate(() => {
    const { useUI, holdReadOnly } = (window as unknown as StillWindow).__still
    useUI.getState().setPresenting(false)
    holdReadOnly(false)
  })
  await everything(page)
  expect((await held(page)).revision).toBeGreaterThan(first.revision)
})
