import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { NPM_PACKAGE } from '../src/name.mjs'
import { DISCARD, PAUSE, PLAY, RECORD, RECORD_CORNER, STOP } from '../src/ui/record/recordWords.ts'
import { openApp, shapeOnPage, stageCentre, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * Record in Basic, in the simple interface, by a real pointer at 1280 x 720: the tab after "Basic" puts one
 * button at the top right of the canvas; a take holds a shape that is dragged and a zoom; Play shows both again
 * on the canvas, in the order they were made; and after the replay the drawing is the very object of before,
 * with its steps of Undo, its mark, the view and what the browser keeps. The words are read from their one file.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BASIC = 'app=basic&sample=tiny&mode=2d&shell=lean'
const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const tabs = (page: Page) => page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab')
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name, exact: true })
/** The buttons of the corner as they read, the time left out. */
const reads = async (page: Page) => (await corner(page).getByRole('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))
/** What the corner reads while a take is held after Stop: Close too, where the app's server keeps the take. */
let HELD: string[] = []
test.beforeEach(async ({ request }) => void (HELD = await heldAfterStop(request)))
// No case leaves a kept take behind.
test.afterEach(({ page }) => forgetKeptTakes(page))

/** The first shape of the drawing. */
const firstShape = (page: Page) => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes)[0])
/** Where the stage has the shape, and how far the camera is zoomed in: what a replay is seen by. */
type Sight = { x: number; z: number; zoom: number }
/** What the page notes of a replay for `shownInReplay`. */
type Noted = { replayShown: Sight[] }

/**
 * What the stage shows of the shape now. With `inReplay` the page also notes it at every frame from now on while
 * a replay runs, wherever it differs from the frame before, and stops when that replay has ended.
 */
const seen = (page: Page, id: string, inReplay = false) =>
  page.evaluate(
    ([shape, watch]) => {
      const { useDoc, useUI, bridge } = window.__app
      const now = (): Sight => {
        const { x, z } = useDoc.getState().doc.nodes[shape].position
        return { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, zoom: Math.round(bridge.camera.getZoomPercent()) }
      }
      if (!watch) return now()
      const shown: Sight[] = ((window as unknown as Noted).replayShown = [])
      let ran = false
      const look = (): void => {
        const runs = useUI.getState().exporting
        if (ran && !runs) return
        ran = runs
        const sight = now()
        if (runs && JSON.stringify(sight) !== JSON.stringify(shown.at(-1))) shown.push(sight)
        requestAnimationFrame(look)
      }
      look()
      return now()
    },
    [id, inReplay] as const,
  )
/** Before a replay is started: a moment of a take may stand for less time than lies between two looks from outside the page, so the page itself looks. */
const watchReplay = (page: Page, id: string) => seen(page, id, true)
/** What the replay showed since `watchReplay`, in the order it was shown. */
const shownInReplay = (page: Page) => page.evaluate(() => (window as unknown as Noted).replayShown)

/** Everything of the person that a replay leaves as it was, as one text; the drawing itself is kept in the page to be held by its identity. */
const person = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    const { doc, past, future, dirty, inGesture } = useDoc.getState()
    const { viewMode, projection, selection, exporting } = useUI.getState()
    const page = window as unknown as { mine?: unknown; top?: unknown }
    page.mine ??= doc
    page.top ??= past[past.length - 1]
    const pose = bridge.camera.getPose()
    const round = (numbers: number[]) => numbers.map((value) => Math.round(value * 1000) / 1000)
    return JSON.stringify({
      itself: page.mine === doc,
      steps: past.length,
      topItself: page.top === past[past.length - 1],
      redo: future.length,
      dirty,
      held: inGesture(),
      look: [viewMode, projection, exporting],
      selection,
      pose: [round(pose.position), round(pose.target), pose.projection, Math.round(pose.zoom * 1000) / 1000],
      kept: Object.keys(localStorage)
        .sort()
        .map((key) => [key, localStorage.getItem(key)]),
    })
  })

test('Record stands after “Basic”; a take of a dragged shape and a zoom plays again on the canvas, and the drawing, Undo, the view and the browser are as before', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  expect(await tabs(page).allTextContents()).toEqual(['Basic', RECORD, 'AI factory'])
  await expect(corner(page)).toHaveCount(0)

  await tab(page, RECORD).click()
  await expect(tab(page, RECORD)).toHaveAttribute('aria-selected', 'true')
  // The corner is a part of the app that is loaded when the tab is first on.
  await expect(corner(page).getByRole('button', { name: RECORD })).toBeVisible()
  expect(await reads(page)).toEqual([RECORD])
  // The top right of the canvas: inside the stage, against its right edge.
  const stage = (await page.locator('.app__stage').boundingBox())!
  const box = (await corner(page).boundingBox())!
  expect(stage.x + stage.width - (box.x + box.width)).toBeLessThan(24)
  expect(box.y - stage.y).toBeLessThan(24)

  const shape = await firstShape(page)
  const atPress = await seen(page, shape)
  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))

  // A shape is dragged, then the view is zoomed in.
  const from = await shapeOnPage(page, shape)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 60, from.y + 30, { steps: 4 })
  await page.mouse.move(from.x + 120, from.y + 60, { steps: 4 })
  await page.mouse.up()
  const dragged = await seen(page, shape)
  expect([dragged.x, dragged.z]).not.toEqual([atPress.x, atPress.z])
  await page.waitForTimeout(400)
  const centre = await stageCentre(page)
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.wheel(0, -600)
  await viewAtRest(page)
  const zoomed = await seen(page, shape)
  expect(zoomed.zoom).toBeGreaterThan(dragged.zoom)
  await page.waitForTimeout(400)

  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
  const before = await person(page)
  expect(JSON.parse(before)).toMatchObject({ itself: true, steps: 1, dirty: true, held: false, look: ['2d', expect.any(String), false] })

  // Play: the first moment is the press, then the shape stands where it was dragged to under the first zoom, then the zoom comes.
  await watchReplay(page, shape)
  await corner(page).getByRole('button', { name: PLAY }).click()
  expect(JSON.parse(await person(page))).toMatchObject({ itself: false, steps: 1, held: true, look: ['2d', expect.any(String), true] })
  expect(await reads(page)).toEqual([STOP, PAUSE, DISCARD])

  // The take ends by itself: the drawing, Undo, the mark, the view, the selection and the browser's keys are the person's.
  await expect.poll(() => reads(page), { timeout: 30_000 }).toEqual(HELD)
  const shown = await shownInReplay(page)
  expect(shown[0]).toEqual(atPress)
  expect(shown).toContainEqual(dragged)
  expect(shown.at(-1)).toEqual(zoomed)
  await viewAtRest(page)
  expect(await person(page)).toBe(before)

  // Undo is theirs: it takes the drag back, as it would have before the replay.
  await page.locator('canvas').first().focus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => [(await seen(page, shape)).x, (await seen(page, shape)).z]).toEqual([atPress.x, atPress.z])

  // Discard gives the button back; a press on "Basic" takes the corner off the canvas.
  await corner(page).getByRole('button', { name: DISCARD }).click()
  expect(await reads(page)).toEqual([RECORD])
  await tab(page, 'Basic').click()
  await expect(corner(page)).toHaveCount(0)
  await expect(tab(page, 'Basic')).toHaveAttribute('aria-selected', 'true')
  expect(errors).toEqual([])
})

test('a key ends a replay before it does anything: Escape ends it alone, and the drawing is the person’s again at once', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  await tab(page, RECORD).click()
  const shape = await firstShape(page)
  await corner(page).getByRole('button', { name: RECORD }).click()
  const from = await shapeOnPage(page, shape)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 90, from.y + 40, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(1500)
  await corner(page).getByRole('button', { name: STOP }).click()
  await viewAtRest(page)
  const before = await person(page)

  await corner(page).getByRole('button', { name: PLAY }).click()
  expect(JSON.parse(await person(page))).toMatchObject({ itself: false, held: true })
  await page.keyboard.press('Escape')
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
  expect(await person(page)).toBe(before)
  // The tab is still on: Escape ended the replay and nothing else.
  await expect(tab(page, RECORD)).toHaveAttribute('aria-selected', 'true')
  expect(errors).toEqual([])
})

/* ------------------------------------------------------------- the classic interface */

const CLASSIC = 'app=basic&sample=tiny'
const parts = (page: Page) => page.getByRole('radiogroup', { name: 'Interface', exact: true }).getByRole('radio')
const part = (page: Page, name: string) => page.getByRole('radiogroup', { name: 'Interface', exact: true }).getByRole('radio', { name, exact: true })

test('the classic switch has a third part “Record”: pressed, Basic stays and the corner stands; “Basic” turns it off; from AI factory one press goes to Basic with Record on', async ({ page }) => {
  const errors = await openApp(page, `${CLASSIC}&mode=2d`)
  await viewAtRest(page)
  expect(await parts(page).allTextContents()).toEqual(['AI factory', 'Basic', RECORD])

  await part(page, RECORD).click()
  await expect(part(page, RECORD)).toHaveAttribute('aria-checked', 'true')
  await expect(corner(page).getByRole('button', { name: RECORD })).toBeVisible()
  expect(await page.evaluate(() => window.__app.useUI.getState().appMode)).toBe('basic')

  await part(page, 'Basic').click()
  await expect(part(page, 'Basic')).toHaveAttribute('aria-checked', 'true')
  await expect(corner(page)).toHaveCount(0)

  // The way to AI factory leaves Record; from there one press on the part is Basic with Record on.
  await part(page, RECORD).click()
  await expect(corner(page)).toHaveCount(1)
  await part(page, 'AI factory').click()
  await expect(part(page, 'AI factory')).toHaveAttribute('aria-checked', 'true')
  await expect(corner(page)).toHaveCount(0)
  await part(page, RECORD).click()
  await expect(part(page, RECORD)).toHaveAttribute('aria-checked', 'true')
  await expect(corner(page).getByRole('button', { name: RECORD })).toBeVisible()
  expect(await page.evaluate(() => window.__app.useUI.getState().appMode)).toBe('basic')
  expect(errors).toEqual([])
})

/** A server that says a newer version is out, and nothing else: the card of an update comes (e2e/update-card.spec.ts holds the card itself). */
async function newsOfAnUpdate(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      if (pathname === '/api/health') return route.fulfill({ json: { ok: true, name: 'arch3d', api: 1 } })
      if (pathname !== '/api/update') return route.fulfill({ status: 204, body: '' })
      return route.fulfill({ json: { package: NPM_PACKAGE, version: '0.3.0', installed: 'global', check: 'on', state: 'newer', latest: '0.4.0', line: `npm install -g ${NPM_PACKAGE}@0.4.0` } })
    },
  )
}

interface Box {
  x: number
  y: number
  width: number
  height: number
}
const shareAPixel = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
/** How far in and down from the stage's top right the view cube reaches in the 3D view, in px. */
const CUBE_ROOM = 120

for (const view of ['2d', '3d']) {
  test(`without Record the list of hidden layers and the card of an update share no pixel: ${view}`, async ({ page }) => {
    await newsOfAnUpdate(page)
    const errors = await openApp(page, `${CLASSIC}&mode=${view}`)
    await viewAtRest(page)
    await page.evaluate(() => {
      const { useDoc, useUI } = window.__app
      useUI.getState().setLayersAside(['Back office', 'Deliveries'].map((name) => useDoc.getState().addLayer({ name })))
    })
    const list = page.locator('.layers-hidden')
    const card = page.locator('[data-update-card]')
    await expect(list.getByRole('button')).toHaveCount(2)
    await expect(card).toBeVisible({ timeout: 20_000 })
    expect(shareAPixel((await list.boundingBox())!, (await card.boundingBox())!)).toBe(false)
    expect(errors).toEqual([])
  })
}

for (const { view, width } of [
  { view: '2d', width: 1280 },
  { view: '3d', width: 1280 },
  { view: '2d', width: 760 },
  { view: '3d', width: 760 },
]) {
  test(`the corner of Record, the list of hidden layers and the card of an update share no pixel, and the button of Record stays where it is when layers are hidden in mid take: ${view} at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 })
    await newsOfAnUpdate(page)
    const errors = await openApp(page, `${CLASSIC}&mode=${view}`)
    await viewAtRest(page)
    await part(page, RECORD).click()
    await corner(page).getByRole('button', { name: RECORD }).click()
    await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
    const before = await corner(page).boundingBox()

    // Two layers of this case's own are hidden in this window while the take runs.
    await page.evaluate(() => {
      const { useDoc, useUI } = window.__app
      useUI.getState().setLayersAside(['Back office', 'Deliveries'].map((name) => useDoc.getState().addLayer({ name })))
    })
    const list = page.locator('.layers-hidden')
    const card = page.locator('[data-update-card]')
    await expect(list.getByRole('button')).toHaveCount(2)
    await expect(card).toBeVisible({ timeout: 20_000 })
    expect(await reads(page)).toEqual([STOP])
    expect(await corner(page).boundingBox()).toEqual(before)

    const stage = (await page.locator('.app__stage').boundingBox())!
    const column: Record<string, Box> = {
      'the corner of Record': (await corner(page).boundingBox())!,
      'the list of hidden layers': (await list.boundingBox())!,
      'the card of an update': (await card.boundingBox())!,
    }
    // What has the stage's corner itself: the view cube's room in the 3D view, and the button that shows the side panel while it stands.
    const cornerOfStage: Record<string, Box> = {}
    if (view === '3d') cornerOfStage['the room of the view cube'] = { x: stage.x + stage.width - CUBE_ROOM, y: stage.y, width: CUBE_ROOM, height: CUBE_ROOM }
    const sideButton = page.locator('.side-door')
    if (await sideButton.isVisible()) cornerOfStage['the button that shows the side panel'] = (await sideButton.boundingBox())!
    const names = Object.keys(column)
    const lying = names.flatMap((one, at) =>
      Object.entries({ ...Object.fromEntries(names.slice(at + 1).map((other) => [other, column[other]])), ...cornerOfStage })
        .filter(([, box]) => shareAPixel(column[one], box))
        .map(([other]) => `${one} on ${other}`),
    )
    expect(lying).toEqual([])
    expect(errors).toEqual([])
  })
}
