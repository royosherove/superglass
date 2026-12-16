import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { handle, homeLoopPlaces, homeLoopPoint, homeLoopReach, openApp, settled, ui, viewAtRest } from './helpers.ts'
import type { OnPage } from './helpers.ts'
import { PLATE_FAR, plateDrawn } from '../src/scene/handles/metrics.ts'
import { sizesOf } from '../src/ui/settings/textSizeChoice.ts'

/**
 * The squares of a picked loop in the 2D view, on the example of a home with three loops, in both interfaces: the
 * loop from Home to South-west, which passes no shape and which no other loop holds: it takes every width from
 * the thinnest to a circle. By a real pointer and real keys; what is read is what the stage draws of the loop,
 * once it stands still, where its handles are on the page, and what the plate beside a square says.
 */

const INTERFACES = { advanced: 'sample=loops&mode=2d', simple: 'sample=loops&mode=2d&shell=lean' }
const LOOP = 'h_southwest'

test.use({ viewport: { width: 1280, height: 800 } })

/** How far the line of the loop reaches, from west to east and from north to south together, once two looks in a row find the same: what a frame draws stands still. A loop that lies thinner reaches less. */
async function reachAtRest(page: Page, id = LOOP): Promise<number> {
  let was = ''
  for (let look = 0; look < 100; look++) {
    const now = await homeLoopReach(page, id)
    const said = JSON.stringify(now)
    if (now && said === was) return now.width + now.depth
    was = said
    await settled(page)
  }
  throw new Error('What the stage draws of the loop did not come to rest.')
}

/** How many pixels of the page a unit of the drawing is. */
const pixelsPerUnit = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { camera, gl } = window.__app.bridge.root!
    camera.updateMatrixWorld()
    const east = (x: number): number => ((camera.position.clone().set(x, 0, 0).project(camera).x + 1) / 2) * gl.domElement.getBoundingClientRect().width
    return (east(100) - east(0)) / 100
  })

/** The point `pixels` from a place of the page towards another, kept inside the window. */
function towards(from: OnPage, to: OnPage, pixels: number): OnPage {
  const far = Math.hypot(to.x - from.x, to.y - from.y)
  const clamp = (value: number, most: number): number => Math.max(6, Math.min(most - 6, value))
  return { x: clamp(from.x + ((to.x - from.x) / far) * pixels, 1280), y: clamp(from.y + ((to.y - from.y) / far) * pixels, 800) }
}

/** A handle of the picked loop on the page, by its id. */
async function at(page: Page, id: string): Promise<OnPage> {
  await expect.poll(() => handle(page, id)).not.toBeNull()
  return (await handle(page, id)) as OnPage
}

const steps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length)
/** The plate beside a square: the one thing on the page that begins with the word of the width. */
const plate = (page: Page) => page.getByText(/^Width \d+/)

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`${name} UI: a picked loop wears a square outside each arch: dragged in, the loop gets thinner down to the thinnest; dragged out, rounder up to a circle; the plate says the width; Esc puts it back, a drag is one step of Undo and a double click gives the plain loop`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    const plain = await reachAtRest(page)

    // A click on its line picks the loop: it wears its two round handles and a square outside each arch.
    const line = (await homeLoopPoint(page, LOOP)) as OnPage
    await page.mouse.click(line.x, line.y)
    await expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(LOOP)
    const [out, back] = [await at(page, 'loopWidth:out'), await at(page, 'loopWidth:back')]
    const ends = [await at(page, 'loopEnd:home'), await at(page, 'loopEnd:end')]
    const apart = (): Promise<number> => Promise.all([at(page, 'loopWidth:out'), at(page, 'loopWidth:back')]).then(([one, other]) => Math.hypot(other.x - one.x, other.y - one.y))
    const pixel = await pixelsPerUnit(page)

    // At rest under the pointer a square says the width and what a drag does; this loop says no width, so nothing of a double click.
    await page.mouse.move(out.x, out.y)
    await expect(plate(page)).toHaveText(/^Width \d+\. Drag in for thinner, out for rounder\.$/)
    // Each square stands 12 px outside the line at the middle of its arch: the two are the width of the loop and 24 px apart.
    const width = Number(((await plate(page).textContent()) as string).match(/\d+/)?.[0])
    expect(Math.abs((await apart()) - (width * pixel + 24))).toBeLessThan(3)

    // Towards the middle in ten steps: thinner at every step, and the plate says the width.
    await page.mouse.down()
    let last = plain
    for (let step = 1; step <= 10; step++) {
      const to = towards(out, back, step * 5)
      await page.mouse.move(to.x, to.y)
      await expect(plate(page)).toHaveText(/^Width \d+$/)
      const reach = await reachAtRest(page)
      expect(reach).toBeLessThan(last)
      last = reach
    }
    // On through the middle and far beyond: the thinnest, two lines 24 apart, and the loop has not turned over.
    const beyond = towards(out, back, 420)
    await page.mouse.move(beyond.x, beyond.y, { steps: 4 })
    await expect(plate(page)).toHaveText(/^Width 24, the thinnest$/)
    await reachAtRest(page)
    expect(Math.abs((await apart()) - (24 * pixel + 24))).toBeLessThan(3)
    const [thinOut, thinBack] = [await at(page, 'loopWidth:out'), await at(page, 'loopWidth:back')]
    expect((thinBack.x - thinOut.x) * (back.x - out.x) + (thinBack.y - thinOut.y) * (back.y - out.y)).toBeGreaterThan(0)
    // Esc: the loop of the beginning, and nothing to undo.
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect([await reachAtRest(page), await steps(page)]).toEqual([plain, 0])
    await expect(plate(page)).toHaveCount(0)

    // Outward far past the circle, and let go: one step.
    await page.mouse.move(out.x, out.y)
    await page.mouse.down()
    const past = towards(out, back, -260)
    await page.mouse.move(past.x, past.y, { steps: 6 })
    await expect(plate(page)).toHaveText(/^Width \d+, a circle$/)
    await page.mouse.up()
    const circle = await reachAtRest(page)
    expect(circle).toBeGreaterThan(plain + 20)
    expect([await steps(page), await ui(page, 'pickedHomeLoopId')]).toEqual([1, LOOP])

    // Undo by its key: the loop of the beginning; Redo: the circle.
    await page.keyboard.press('ControlOrMeta+z')
    expect(await reachAtRest(page)).toBe(plain)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    expect(await reachAtRest(page)).toBe(circle)

    // A press on a square that does not travel changes nothing.
    const onCircle = await at(page, 'loopWidth:back')
    await page.mouse.move(onCircle.x, onCircle.y)
    await page.mouse.down()
    await page.mouse.up()
    expect([await reachAtRest(page), await steps(page)]).toEqual([circle, 1])
    // The loop says a width now, and the square at rest says what a double click does. A double click: the loop of the beginning, to the number.
    await expect(plate(page)).toHaveText(/Double-click for the plain width\.$/)
    await page.mouse.dblclick(onCircle.x, onCircle.y)
    expect([await reachAtRest(page), await steps(page), await ui(page, 'pickedHomeLoopId')]).toEqual([plain, 2, LOOP])
    // The two round handles stand where they stood.
    expect([await at(page, 'loopEnd:home'), await at(page, 'loopEnd:end')]).toEqual(ends)

    // The same address in the 3D view: the two round handles and no square.
    await openApp(page, query.replace('mode=2d', 'mode=3d'))
    await viewAtRest(page)
    await page.evaluate((id) => window.__app.useUI.getState().pickHomeLoop(id), LOOP)
    await at(page, 'loopEnd:home')
    await at(page, 'loopEnd:end')
    expect([await handle(page, 'loopWidth:out'), await handle(page, 'loopWidth:back')]).toEqual([null, null])
    expect(errors).toEqual([])
  })
}

test('a loop that passes a shape on one trip has one square, on its other side: dragged in, the loop gets thinner, and Esc puts it back', async ({ page }) => {
  const errors = await openApp(page, 'sample=loops-through&mode=2d')
  await viewAtRest(page)
  const plain = await reachAtRest(page, 'h_merge')
  await page.evaluate((id) => window.__app.useUI.getState().pickHomeLoop(id), 'h_merge')
  const square = await at(page, 'loopWidth:back')
  expect(await handle(page, 'loopWidth:out')).toBeNull()

  // The middle of the loop lies about half way between its two round handles: towards it is thinner.
  const [home, end] = [await at(page, 'loopEnd:home'), await at(page, 'loopEnd:end')]
  const inward = towards(square, { x: (home.x + end.x) / 2, y: (home.y + end.y) / 2 }, 30)
  await page.mouse.move(square.x, square.y)
  await page.mouse.down()
  await page.mouse.move(inward.x, inward.y, { steps: 3 })
  await expect(plate(page)).toHaveText(/^Width \d+$/)
  expect(await reachAtRest(page, 'h_merge')).toBeLessThan(plain)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect([await reachAtRest(page, 'h_merge'), await steps(page)]).toEqual([plain, 0])
  expect(errors).toEqual([])
})

/** Where the lines that the stage draws of its loops run on the page right now, by the id of each loop. */
async function linesOnPage(page: Page): Promise<Record<string, OnPage[]>> {
  const places = await homeLoopPlaces(page)
  return page.evaluate((plan) => {
    const { camera, gl } = window.__app.bridge.root!
    camera.updateMatrixWorld()
    const stage = gl.domElement.getBoundingClientRect()
    const onPage = ({ x, z }: { x: number; z: number }): { x: number; y: number } => {
      const seen = camera.position.clone().set(x, 0, z).project(camera)
      return { x: stage.left + ((seen.x + 1) / 2) * stage.width, y: stage.top + ((1 - seen.y) / 2) * stage.height }
    }
    return Object.fromEntries(Object.entries(plan).map(([id, points]) => [id, points.map(onPage)]))
  }, places)
}

/** What the plate of a square of a picked loop lies on: the loops whose line has a point in its box, and whether the box lies whole over the stage. */
async function plateLiesOn(page: Page): Promise<{ loops: string[]; onStage: boolean } | null> {
  const box = await plate(page).boundingBox()
  if (!box) return null
  const lines = await linesOnPage(page)
  const inBox = ({ x, y }: OnPage): boolean => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height
  const stage = (await page.locator('canvas').first().boundingBox()) as { x: number; y: number; width: number; height: number }
  return {
    loops: Object.keys(lines).filter((id) => lines[id].some(inBox)),
    onStage: box.x >= stage.x && box.y >= stage.y && box.x + box.width <= stage.x + stage.width && box.y + box.height <= stage.y + stage.height,
  }
}

for (const [name, shell] of Object.entries({ advanced: '', simple: '&shell=lean' })) {
  test(`${name} UI: the plate of a square stands clear of the loops and of the bars`, async ({ page }) => {
    const errors = await openApp(page, `sample=loops&mode=2d${shell}`)
    await viewAtRest(page)
    for (const loop of Object.keys(await homeLoopPlaces(page))) {
      await page.evaluate((id) => window.__app.useUI.getState().pickHomeLoop(id), loop)
      await expect.poll(() => handle(page, 'loopEnd:home')).not.toBeNull()
      for (const [id, other] of [['loopWidth:out', 'loopWidth:back'], ['loopWidth:back', 'loopWidth:out']]) {
        const [square, across] = [await handle(page, id), await handle(page, other)]
        if (!square || !across) continue
        // At rest under the pointer, then in hand over ten moves towards the middle of the loop.
        await page.mouse.move(square.x, square.y)
        await expect(plate(page)).toHaveText(/^Width \d+\. /)
        await expect.poll(() => plateLiesOn(page), { message: `${loop} ${id} at rest` }).toEqual({ loops: [], onStage: true })
        await page.mouse.down()
        for (let step = 1; step <= 10; step++) {
          const to = towards(square, across, step * 5)
          await page.mouse.move(to.x, to.y)
          await expect(plate(page)).toHaveText(/^Width \d+/)
          await expect.poll(() => plateLiesOn(page), { message: `${loop} ${id} in hand, move ${step}` }).toEqual({ loops: [], onStage: true })
        }
        await page.keyboard.press('Escape')
        await page.mouse.up()
      }
    }
    expect(errors).toEqual([])
  })
}

/** Picks a loop of the drawing and waits for its handles. */
async function pick(page: Page, loop: string): Promise<void> {
  await page.evaluate((id) => window.__app.useUI.getState().pickHomeLoop(id), loop)
  await expect.poll(() => handle(page, 'loopEnd:home')).not.toBeNull()
}

/** How much wider and taller the plate is reckoned for its words, `type` px large (the usual size where none is told), than the page draws it. */
async function spare(page: Page, type?: number): Promise<number[]> {
  const [box, reckoned] = [await plate(page).boundingBox(), plateDrawn((await plate(page).textContent()) ?? '', type)]
  // To a tenth of a pixel: the page says a box that stands between two pixels a hair wider than it is.
  return box ? [reckoned.wide - box.width, reckoned.tall - box.height].map((pixels) => Math.round(pixels * 10) / 10) : []
}

/**
 * Squares whose plate finds room when it is placed by the size it is drawn at: the drawing, the loop, its square,
 * and how far the square is dragged towards the other square of its loop, one move after another in one press
 * (under nought: away from it), before the plate is read.
 */
const FINDS_ROOM: [query: string, loop: string, square: string, dragged: number[]][] = [
  ['sample=loops-nested&mode=2d', 'h_ci', 'loopWidth:out', [12, -40]],
  ['sample=loops-nested&mode=2d', 'h_ticket', 'loopWidth:out', [12]],
  ['sample=loops-nested&mode=2d&shell=lean', 'h_ci', 'loopWidth:out', [12, -40]],
]

test('the plate of a square is no smaller on the page than it is reckoned, and lies on no line of a loop where it found room', async ({ page }) => {
  test.slow()
  let found = 0
  for (const query of ['sample=loops-nested&mode=2d', 'sample=loops-nested&mode=2d&shell=lean', 'sample=loops&mode=2d', 'sample=loops&mode=2d&shell=lean']) {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    // Every square at rest: the page draws its plate no larger than it is reckoned for its words, and smaller by two pixels at the most.
    for (const loop of Object.keys(await homeLoopPlaces(page))) {
      await pick(page, loop)
      for (const id of ['loopWidth:out', 'loopWidth:back']) {
        const square = await handle(page, id)
        if (!square) continue
        await page.mouse.move(square.x, square.y)
        await expect(plate(page)).toHaveText(/^Width \d+\. /)
        await expect.poll(async () => (await spare(page)).map((pixels) => pixels >= 0 && pixels <= 2), { message: `${query} ${loop} ${id}` }).toEqual([true, true])
      }
    }
    for (const [, loop, id, dragged] of FINDS_ROOM.filter(([where]) => where === query)) {
      await pick(page, loop)
      const [square, across] = [await at(page, id), await at(page, id === 'loopWidth:out' ? 'loopWidth:back' : 'loopWidth:out')]
      await page.mouse.move(square.x, square.y)
      await expect(plate(page)).toHaveText(/^Width \d+\. /)
      await page.mouse.down()
      for (const pixels of dragged) {
        const to = towards(square, across, pixels)
        await page.mouse.move(to.x, to.y, { steps: 5 })
        await expect(plate(page)).toHaveText(/^Width \d+(,|$)/)
      }
      await expect.poll(() => plateLiesOn(page), { message: `${query} ${loop} ${id} ${dragged.join(' ')}` }).toEqual({ loops: [], onStage: true })
      await page.keyboard.press('Escape')
      await page.mouse.up()
      found++
    }
    expect(errors).toEqual([])
  }
  expect(found).toBe(FINDS_ROOM.length)
})

/** The squares of the drawing of loops inside each other whose plate has no room beside them: it stands beyond the loops around its own. */
const STANDS_BEYOND: [loop: string, square: string][] = [
  ['h_checks', 'loopWidth:out'],
  ['h_checks', 'loopWidth:back'],
  ['h_ci', 'loopWidth:out'],
  ['h_ci', 'loopWidth:back'],
]

/** Rests the pointer on a square of a loop and waits for the sentence of its plate at rest. */
async function restOn(page: Page, loop: string, id: string): Promise<OnPage> {
  await pick(page, loop)
  const square = await at(page, id)
  await page.mouse.move(square.x, square.y)
  await expect(plate(page)).toHaveText(/^Width \d+\. /)
  return square
}

for (const [name, shell] of Object.entries({ advanced: '', simple: '&shell=lean' })) {
  test(`${name}: with no room beside its square the plate stands just beyond the loops around its own, on no line and not far from the square`, async ({ page }) => {
    test.slow()
    const errors = await openApp(page, `sample=loops-nested&mode=2d${shell}`)
    await viewAtRest(page)
    for (const [loop, id] of STANDS_BEYOND) {
      const square = await restOn(page, loop, id)
      await expect.poll(() => plateLiesOn(page), { message: `${loop} ${id}` }).toEqual({ loops: [], onStage: true })
      // The nearest edge of the plate from the middle of its square, along the page's two ways.
      const box = (await plate(page).boundingBox()) as { x: number; y: number; width: number; height: number }
      const away = Math.max(box.x - square.x, square.x - (box.x + box.width), box.y - square.y, square.y - (box.y + box.height))
      expect(away, `${loop} ${id}`).toBeLessThanOrEqual(PLATE_FAR + 1)
    }
    expect(errors).toEqual([])
  })
}

for (const step of ['115', '150'] as const) {
  test(`at the text size ${step} the plate of a square is no smaller on the page than it is reckoned for words of that size`, async ({ page }) => {
    test.slow()
    await page.addInitScript((kept) => window.localStorage.setItem('superglass.textSize', kept), JSON.stringify({ step }))
    for (const query of ['sample=loops-nested&mode=2d', 'sample=loops&mode=2d&shell=lean']) {
      const errors = await openApp(page, query)
      await viewAtRest(page)
      for (const loop of Object.keys(await homeLoopPlaces(page))) {
        await pick(page, loop)
        for (const id of ['loopWidth:out', 'loopWidth:back']) {
          const square = await handle(page, id)
          if (!square) continue
          await page.mouse.move(square.x, square.y)
          await expect(plate(page)).toHaveText(/^Width \d+\. /)
          // A line is reckoned in whole pixels: larger than drawn by under a pixel a line, and the sentence has five lines at the most.
          await expect.poll(async () => (await spare(page, sizesOf(step).sm)).map((pixels) => pixels >= 0 && pixels <= 5), { message: `${query} ${loop} ${id}` }).toEqual([true, true])
        }
      }
      expect(errors).toEqual([])
    }
  })
}
