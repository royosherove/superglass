import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { NPM_PACKAGE } from '../src/name.mjs'
import { CLOSE, DISCARD, PAUSE, PLAY, RECORD, RECORD_CORNER, SAVE, STOP } from '../src/ui/record/recordWords.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * The bar of a take that is looked at, in a real page: after Play the corner of Record holds Stop with the
 * time, Pause or Play and a track. One case lays the corner out at 760 and 1280 px, in the flat view and in 3D,
 * in the classic and the simple interface, at every size of the text: the corner lies inside the stage, no word
 * of a button is cut, the track keeps its least width, and the corner shares no pixel with the room of the view
 * cube, the list of hidden layers and the card of an update. One case works it by real keys: Space, the arrows
 * of the track and Escape. One case turns the tick Pointer on in the Export window and closes the window
 * without a saving: the look then draws the recorded pointer. Two cases rest a real pointer on a shape near the
 * corner: while a take is recorded and while it is held the card of the shape lies on no part of the corner, and
 * Stop is pressed while the card is up; while the take is looked at no card of the hand comes. One case for each
 * view looks at a take in which the pointer rested on a shape: its highlight, its card and the moving dots come with
 * no tick turned, they stand while the look stands, the card keeps off the bar, the page under
 * the card is reached through it, and nothing is left after the look. The words are read from their one file.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const track = (page: Page) => corner(page).getByRole('slider')
/** The buttons of the corner as they read, the time left out. */
const reads = async (page: Page) => (await corner(page).getByRole('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))
/** The moment of the take that the look is at, in milliseconds, as the track says it. */
const moment = async (page: Page) => Number(await track(page).getAttribute('aria-valuenow'))
/** Twenty frames of the page pass. */
const twentyFrames = (page: Page) =>
  page.evaluate(async () => {
    for (let frame = 0; frame < 20; frame += 1) await new Promise((next) => requestAnimationFrame(next))
  })

/** The two interfaces: the address that opens each, and the control that turns Record on in it. */
const INTERFACES = {
  classic: { query: 'app=basic&sample=tiny', record: (page: Page) => page.getByRole('radiogroup', { name: 'Interface', exact: true }).getByRole('radio', { name: RECORD, exact: true }) },
  simple: { query: 'app=basic&sample=tiny&shell=lean', record: (page: Page) => page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name: RECORD, exact: true }) },
} as const

/** What the corner reads while a take is held after Stop: Close too, where the app's server keeps the take. */
let HELD: string[] = []
test.beforeEach(async ({ request }) => void (HELD = await heldAfterStop(request)))
// No case leaves a kept take behind.
test.afterEach(({ page }) => forgetKeptTakes(page))

/** A take of `ms` in which the first shape is dragged, held after Stop. */
async function takeOf(page: Page, ms: number): Promise<void> {
  await corner(page).getByRole('button', { name: RECORD }).click()
  const shape = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes)[0])
  const from = await shapeOnPage(page, shape)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 60, from.y + 30, { steps: 5 })
  await page.mouse.up()
  await page.waitForTimeout(ms)
  await corner(page).getByRole('button', { name: new RegExp(`^${STOP}`) }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)
}

/** A server that says a newer version is out, and nothing else: the card of an update comes, and no take is kept, whatever server stands behind the page. */
async function newsOfAnUpdate(page: Page): Promise<void> {
  HELD = HELD.filter((words) => words !== CLOSE)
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
/** The least width of the track, in px: what `.record-review > .k-slider` keeps in recordCorner.css. */
const TRACK_LEAST = 72

/** What is wrong with the corner as it lies now; nothing where it lies well. `said` is given its width and the width of the track, `seen` what else of the stage's corner is in the page. */
async function lyingWrong(page: Page, view: string, said: (corner: number, track: number) => void, seen: (others: string[]) => void): Promise<string[]> {
  const stage = (await page.locator('.app__stage').boundingBox())!
  const box = (await corner(page).boundingBox())!
  const trackBox = (await track(page).boundingBox())!
  said(Math.round(box.width), Math.round(trackBox.width))
  const wrong: string[] = []
  if (box.x < stage.x || box.y < stage.y || box.x + box.width > stage.x + stage.width || box.y + box.height > stage.y + stage.height) wrong.push('the corner leaves the stage')
  if (trackBox.width < TRACK_LEAST) wrong.push(`the track is ${trackBox.width} px wide`)
  if (trackBox.x < box.x || trackBox.x + trackBox.width > box.x + box.width) wrong.push('the track leaves the corner')
  const cut = await corner(page)
    .getByRole('button')
    .evaluateAll((buttons, edges) => {
      const lies = (button: Element): boolean => {
        const { left, right } = button.getBoundingClientRect()
        const label = button.querySelector('.k-btn__label') ?? button
        return left < edges.left - 0.5 || right > edges.right + 0.5 || label.scrollWidth > label.clientWidth
      }
      return buttons.filter(lies).map((button) => button.textContent ?? '')
    }, { left: box.x, right: box.x + box.width })
  wrong.push(...cut.map((words) => `"${words}" is cut`))
  /** Where a thing of the stage's corner lies; null while it is not in the page. */
  const lies = async (selector: string): Promise<Box | null> => ((await page.locator(selector).isVisible()) ? page.locator(selector).boundingBox() : null)
  const others: Record<string, Box | null> = {
    'the list of hidden layers': await lies('.layers-hidden'),
    'the card of an update': await lies('[data-update-card]'),
    'the button that shows the side panel': await lies('.side-door'),
    'the room of the view cube': view === '3d' ? { x: stage.x + stage.width - CUBE_ROOM, y: stage.y, width: CUBE_ROOM, height: CUBE_ROOM } : null,
  }
  seen(Object.keys(others).filter((name) => others[name] !== null))
  for (const [name, other] of Object.entries(others)) if (other && shareAPixel(box, other)) wrong.push(`the corner lies on ${name}`)
  return wrong
}

test('the corner with the bar lies inside the stage with every word whole and a track that can be pulled, on nothing of the stage’s corner: 760 and 1280 px, flat and 3D, both interfaces, every text size', async ({ page }) => {
  // Four pages, a take on each, and eight layouts of each: the bound is this case's own.
  test.setTimeout(240_000)
  await newsOfAnUpdate(page)
  const wrong: string[] = []
  const widths: string[] = []
  const beside = new Set<string>()
  for (const [name, { query, record }] of Object.entries(INTERFACES)) {
    for (const view of ['2d', '3d']) {
      await page.setViewportSize({ width: 1280, height: 720 })
      const errors = await openApp(page, `${query}&mode=${view}`)
      await viewAtRest(page)
      await page.evaluate(() => window.__app.runCommand('settings.textUsual'))
      await record(page).click()
      // Two layers of this case's own are hidden in this window before the take: the list of hidden layers stands under the corner.
      await page.evaluate(() => {
        const { useDoc, useUI } = window.__app
        useUI.getState().setLayersAside(['Night shift', 'Returns'].map((layer) => useDoc.getState().addLayer({ name: layer })))
      })
      await takeOf(page, 2500)
      // The take is made once a page: it is looked at, stands at once, and the sizes are walked while it stands.
      await corner(page).getByRole('button', { name: PLAY }).click()
      await corner(page).getByRole('button', { name: PAUSE }).click()
      await expect.poll(() => reads(page)).toEqual([STOP, PLAY, DISCARD])
      for (const width of [1280, 760]) {
        await page.setViewportSize({ width, height: 720 })
        await page.evaluate(() => window.__app.runCommand('settings.textUsual'))
        for (const { step } of TEXT_STEPS) {
          await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')).toBe(step)
          const where = `${name}, ${view}, ${width} px, text ${step}`
          const lying = await lyingWrong(
            page,
            view,
            (cornerWide, trackWide) => void widths.push(`${where}: corner ${cornerWide} px, track ${trackWide} px`),
            (others) => others.forEach((other) => beside.add(other)),
          )
          wrong.push(...lying.map((what) => `${where}: ${what}`))
          await page.evaluate(() => window.__app.runCommand('settings.textLarger'))
        }
      }
      expect(await reads(page), `${name}, ${view}: the look still stands after the walk`).toEqual([STOP, PLAY, DISCARD])
      await page.evaluate(() => window.__app.runCommand('settings.textUsual'))
      await page.keyboard.press('Escape')
      await expect.poll(() => reads(page)).toEqual(HELD)
      await forgetKeptTakes(page)
      expect(errors, `${name}, ${view}`).toEqual([])
    }
  }
  test.info().annotations.push({ type: 'the widths of the corner with the bar', description: widths.join('; ') })
  test.info().annotations.push({ type: 'beside the corner in some layout', description: [...beside].join('; ') })
  expect(wrong).toEqual([])
})

test('the look draws the recorded pointer once the tick Pointer is turned on in the Export window, which is closed without a saving; the next window opens on the tick', async ({ page }) => {
  const errors = await openApp(page, `${INTERFACES.simple.query}&mode=2d`)
  await viewAtRest(page)
  await INTERFACES.simple.record(page).click()
  await takeOf(page, 1500)
  const marks = page.locator('canvas.record-look-marks')
  const tick = page.getByRole('dialog', { name: 'Export', exact: true }).getByRole('switch', { name: 'Pointer', exact: true })
  /** How many pixels of the canvas of the marks are drawn on. */
  const drawn = () =>
    marks.evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
      let count = 0
      for (let at = 3; at < data.length; at += 4) if (data[at] > 0) count += 1
      return count
    })

  // No tick was turned: a look has no marks.
  await corner(page).getByRole('button', { name: PLAY }).click()
  await expect(track(page)).toBeVisible()
  await expect(marks).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect.poll(() => reads(page)).toEqual(HELD)

  // The tick is turned on, and Escape closes the window: no video is saved.
  await corner(page).getByRole('button', { name: SAVE }).click()
  await expect(tick).not.toBeChecked()
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(tick).toHaveCount(0)

  // The look stands in the middle of the drag: the arrow is on the canvas of the marks.
  await corner(page).getByRole('button', { name: PLAY }).click()
  await corner(page).getByRole('button', { name: PAUSE }).click()
  await track(page).focus()
  await page.keyboard.press('Home')
  for (let step = 0; step < 3; step += 1) await page.keyboard.press('ArrowRight')
  await expect(marks).toHaveCount(1)
  await expect.poll(drawn).toBeGreaterThan(40)
  await page.keyboard.press('Escape')
  await expect.poll(() => reads(page)).toEqual(HELD)

  // The next window opens on the tick as it was turned.
  await corner(page).getByRole('button', { name: SAVE }).click()
  await expect(tick).toBeChecked()
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('by real keys: Space stands the look and runs it on, on the bar and on the canvas; an arrow on the track moves the time; Escape ends the look and the drawing is the person’s', async ({ page }) => {
  const errors = await openApp(page, `${INTERFACES.simple.query}&mode=2d`)
  await viewAtRest(page)
  await INTERFACES.simple.record(page).click()
  await takeOf(page, 4000)
  const person = () =>
    page.evaluate(() => {
      const { doc, past, dirty } = window.__app.useDoc.getState()
      const kept = window as unknown as { mine?: unknown; top?: unknown }
      kept.mine ??= doc
      kept.top ??= past[past.length - 1]
      return { itself: kept.mine === doc, steps: past.length, topItself: kept.top === past[past.length - 1], dirty }
    })
  const before = await person()

  /** Space stands the look: the time stands over twenty frames; Space again, and it runs. */
  const spaceStandsAndRuns = async (): Promise<void> => {
    await page.keyboard.press('Space')
    await expect.poll(() => reads(page)).toEqual([STOP, PLAY, DISCARD])
    const stood = await moment(page)
    await twentyFrames(page)
    expect(await moment(page)).toBe(stood)
    await page.keyboard.press('Space')
    await expect.poll(() => reads(page)).toEqual([STOP, PAUSE, DISCARD])
    await expect.poll(() => moment(page)).toBeGreaterThan(stood)
  }

  // After a press of the pointer on Play: Space stands the look wherever the keyboard is.
  await corner(page).getByRole('button', { name: PLAY }).click()
  await spaceStandsAndRuns()
  // With the keyboard on the canvas, moved there by focus: a press would end the look.
  await page.locator('canvas').first().focus()
  await spaceStandsAndRuns()

  // An arrow on the track moves the time, and Home goes back to the press.
  await page.keyboard.press('Space')
  await expect.poll(() => reads(page)).toEqual([STOP, PLAY, DISCARD])
  await track(page).focus()
  const stood = await moment(page)
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => moment(page)).toBeGreaterThan(stood)
  await page.keyboard.press('Home')
  await expect.poll(() => moment(page)).toBe(0)
  await expect(corner(page).getByRole('button', { name: new RegExp(`^${STOP}0:00$`) })).toBeVisible()
  expect(await reads(page)).toEqual([STOP, PLAY, DISCARD])

  // Escape ends the look, wherever the keyboard is: the drawing is the very object of before, with its steps of Undo.
  await page.keyboard.press('Escape')
  await expect.poll(() => reads(page)).toEqual(HELD)
  expect(await person()).toEqual(before)

  // The keyboard was on the track: it is on the one button again. Enter there begins a look with the keyboard on Pause, where Space is the press of that button.
  await expect(corner(page).getByRole('button', { name: PLAY })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(corner(page).getByRole('button', { name: PAUSE })).toBeFocused()
  await spaceStandsAndRuns()
  await page.keyboard.press('Escape')
  await expect.poll(() => reads(page)).toEqual(HELD)
  await expect(corner(page).getByRole('button', { name: PLAY })).toBeFocused()
  expect(await person()).toEqual(before)
  expect(errors).toEqual([])
})

/** Where the shape stands from the right edge and the top of the stage, in px, for each place of its card: left of the corner at its widest, and near enough for the card to come there. */
const NEAR_THE_CORNER = { corner: { right: 480, top: 130 }, beside: { right: 370, top: 30 } } as const

/** Lays the first shape of the drawing at that place of the stage as the camera sees it, and answers where it is on the page. */
async function layNearTheCorner(page: Page, { right, top }: { right: number; top: number }): Promise<{ x: number; y: number }> {
  const shape = await page.evaluate(
    (from) => {
      const { bridge, useDoc } = window.__app
      const { camera, gl } = bridge.root!
      const { width, height } = gl.domElement.getBoundingClientRect()
      const at = camera.position.clone().set(1 - (2 * from.right) / width, 1 - (2 * from.top) / height, 0).unproject(camera)
      const { doc, updateNode } = useDoc.getState()
      const id = Object.keys(doc.nodes)[0]
      updateNode(id, { position: { ...doc.nodes[id].position, x: at.x, z: at.z } })
      return id
    },
    { right, top },
  )
  await viewAtRest(page)
  return shapeOnPage(page, shape)
}

for (const [appears, place] of Object.entries(NEAR_THE_CORNER)) {
  test(`the card of a shape lies on no part of the corner while a take is recorded and held, and Stop is pressed with the card up: the card ${appears === 'corner' ? 'in the nearest corner' : 'beside the shape'}, both interfaces`, async ({ page }) => {
    await page.addInitScript((where) => window.localStorage.setItem('superglass.cardAppears', JSON.stringify({ appears: where })), appears)
    const card = page.locator('.whatis')
    for (const [name, { query, record }] of Object.entries(INTERFACES)) {
      const errors = await openApp(page, `${query}&mode=2d`)
      await viewAtRest(page)
      const at = await layNearTheCorner(page, place)
      await record(page).click()
      /** The pointer comes to rest on the shape, and its card comes and is clear of the corner. */
      const cardIsClear = async (phase: string): Promise<void> => {
        await page.mouse.move(at.x - 40, at.y + 120)
        await expect(card).toHaveCount(0)
        await page.mouse.move(at.x, at.y, { steps: 4 })
        await expect(card, `${name}, ${phase}: the card comes`).toBeVisible()
        await twentyFrames(page)
        expect(shareAPixel((await card.boundingBox())!, (await corner(page).boundingBox())!), `${name}, ${phase}: the card lies on the corner`).toBe(false)
      }

      await corner(page).getByRole('button', { name: RECORD }).click()
      await cardIsClear('recording')
      // The hand goes straight to Stop: the press lands on it, whatever is still on the stage.
      const stop = (await corner(page).getByRole('button', { name: new RegExp(`^${STOP}`) }).boundingBox())!
      await page.mouse.move(stop.x + stop.width / 2, stop.y + stop.height / 2)
      await page.mouse.down()
      await page.mouse.up()
      await expect.poll(() => reads(page)).toEqual(HELD)
      await cardIsClear('held')

      await corner(page).getByRole('button', { name: PLAY }).click()
      await corner(page).getByRole('button', { name: PAUSE }).click()
      await page.mouse.move(at.x - 40, at.y + 120)
      await page.mouse.move(at.x, at.y, { steps: 4 })
      await page.waitForTimeout(1000)
      await expect(page.locator('.whatis:not([data-filmed])'), `${name}, looked at: no card of the hand comes`).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect.poll(() => reads(page)).toEqual(HELD)
      await forgetKeptTakes(page)
      expect(errors, name).toEqual([])
    }
  })
}

/** So narrow is the stage that the bar of the data flow stands in a corner at its foot. */
const NARROW = { width: 640, height: 720 }

test('the card that Play shows in a corner at the foot of the stage lies on no part of the bar of the data flow', async ({ page }) => {
  await page.setViewportSize(NARROW)
  await page.addInitScript(() => window.localStorage.setItem('superglass.cardAppears', JSON.stringify({ appears: 'corner' })))
  const errors = await openApp(page, `${INTERFACES.simple.query}&mode=2d`)
  await viewAtRest(page)
  const stage = (await page.locator('.app__stage').boundingBox())!
  const at = await layNearTheCorner(page, { right: stage.width - 70, top: stage.height - 215 })
  await INTERFACES.simple.record(page).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await expect(page.locator('.whatis:not([data-filmed])')).toBeVisible()
  await page.waitForTimeout(1200)
  await corner(page).getByRole('button', { name: new RegExp(`^${STOP}`) }).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => reads(page)).toEqual(HELD)
  await page.mouse.move(stage.x + stage.width / 2, stage.y + 200)
  await corner(page).getByRole('button', { name: PLAY }).click()
  const card = page.locator('.whatis[data-filmed]')
  await expect(card).toBeVisible()
  await corner(page).getByRole('button', { name: PAUSE }).click()
  await twentyFrames(page)
  if (process.env.RECORD_KINDS_LOOK) await page.screenshot({ path: `${process.env.RECORD_KINDS_LOOK}/card-and-flow.png` })
  expect(shareAPixel((await card.boundingBox())!, (await page.getByTestId('flow-bar').boundingBox())!)).toBe(false)
  await page.keyboard.press('Escape')
  await expect.poll(() => reads(page)).toEqual(HELD)
  expect(errors).toEqual([])
})

/** A card stays this long, in ms of the take, before the look stands on it. */
const INTO_THE_CARD = 400
/** Where the shape stands from the right edge and the top of the stage, in px, for its card to have room in the top right corner beside it. */
const UNDER_THE_BAR = { right: 560, top: 130 }

for (const { view, ui, called } of [
  { view: '2d', ui: 'simple', called: 'the flat view' },
  { view: '2d', ui: 'classic', called: 'the flat view of the classic interface' },
  { view: '3d', ui: 'simple', called: '3D' },
] as const) {
  test(`the look shows what the pointer did with nothing turned on, in ${called}: the highlight, the card and the dots of its small map; they stand while the look stands, a pull brings them back, the bar is pressed with the card up, a press on the card is one on the canvas under it, and nothing is left behind`, async ({ page }) => {
    if (ui === 'classic') await page.setViewportSize({ width: 1600, height: 720 })
    // In the flat view the card comes to the nearest corner of the stage, in 3D beside the shape.
    await page.addInitScript((appears) => window.localStorage.setItem('superglass.cardAppears', JSON.stringify({ appears })), view === '2d' ? 'corner' : 'beside')
    const errors = await openApp(page, `${INTERFACES[ui].query}&mode=${view}`)
    await viewAtRest(page)
    // The shape stands near Record in the flat view, where the bar of the look is wider than the button that the live card kept off.
    const at = view === '2d' ? await layNearTheCorner(page, UNDER_THE_BAR) : await shapeOnPage(page, await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes)[0]))
    const stage = (await page.locator('.app__stage').boundingBox())!
    const away = { x: stage.x + 40, y: stage.y + stage.height - 80 }
    const [live, shown] = [page.locator('.whatis:not([data-filmed])'), page.locator('.whatis[data-filmed]')]
    await page.mouse.move(away.x, away.y)
    await INTERFACES[ui].record(page).click()
    await corner(page).getByRole('button', { name: RECORD }).click()
    await page.mouse.move(away.x, away.y, { steps: 3 })
    await page.waitForTimeout(400)
    await page.mouse.move(at.x, at.y, { steps: 4 })
    await expect(live.locator('.neighbours')).toHaveAttribute('data-flow', 'travel')
    const name = await live.locator('.whatis__name').textContent()
    await page.waitForTimeout(1500)
    await page.mouse.move(away.x, away.y, { steps: 3 })
    await expect(live).toHaveCount(0)
    await page.waitForTimeout(300)
    await corner(page).getByRole('button', { name: new RegExp(`^${STOP}`) }).click()
    await expect.poll(() => reads(page)).toEqual(HELD)

    // The look stands at the press, where no card is, and is pulled into the time of the card.
    await corner(page).getByRole('button', { name: PLAY }).click()
    await corner(page).getByRole('button', { name: PAUSE }).click()
    await track(page).focus()
    await page.keyboard.press('Home')
    await expect(shown).toHaveCount(0)
    const steps = async (count: number, key: string): Promise<void> => {
      for (let step = 0; step < count; step += 1) await page.keyboard.press(key)
    }
    // Step by step up to the moment at which the card came, at the most over the whole take.
    for (let step = 0; step < 60 && (await shown.count()) === 0; step += 1) {
      await page.keyboard.press('ArrowRight')
      await twentyFrames(page)
    }
    await expect(shown).toHaveCount(1)
    const came = await moment(page)
    while ((await moment(page)) < came + INTO_THE_CARD) await page.keyboard.press('ArrowRight')
    const stood = await moment(page)
    await expect(shown.locator('.whatis__name')).toHaveText(name!)
    await expect(shown).toHaveCSS('opacity', '1')
    await expect(shown.locator('.neighbours')).toHaveAttribute('data-flow', 'travel')
    expect(await page.evaluate(() => window.__app.useUI.getState().filmHover?.nodeId ?? null)).not.toBeNull()

    // It stands: two pictures of the stage a second apart are the same, and the moment comes again after a pull away from it.
    await twentyFrames(page)
    const picture = () => page.screenshot({ clip: stage })
    const first = await picture()
    await page.waitForTimeout(1000)
    expect((await picture()).equals(first), 'the stage a second later').toBe(true)
    if (process.env.HOVERPLAY_LOOK) await page.screenshot({ path: `${process.env.HOVERPLAY_LOOK}/play-${ui}-${view}.png` })
    await steps(2, 'ArrowRight')
    await twentyFrames(page)
    expect((await picture()).equals(first), 'the stage two steps on').toBe(false)
    await steps(2, 'ArrowLeft')
    await expect.poll(() => moment(page)).toBe(stood)
    await twentyFrames(page)
    expect((await picture()).equals(first), 'the stage at the same moment again').toBe(true)

    // What lies under the card is what is reached there, as at the press of the take, where no card is.
    const under = (await shown.boundingBox())!
    const middle = { x: under.x + under.width / 2, y: under.y + under.height * 0.7 }
    const reached = () => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 200), middle)
    const throughTheCard = await reached()
    await page.keyboard.press('Home')
    await expect(shown).toHaveCount(0)
    expect(await reached()).toBe(throughTheCard)
    while ((await moment(page)) < stood) await page.keyboard.press('ArrowRight')
    await expect(shown).toHaveCount(1)

    // Each button of the bar takes the press over it.
    const covered = await corner(page)
      .getByRole('button')
      .evaluateAll((buttons) =>
        buttons.filter((button) => {
          const { left, top, width, height } = button.getBoundingClientRect()
          // The card takes no pointer, so it is given one for this question: which of the two is painted on top.
          const card = document.querySelector<HTMLElement>('.whatis[data-filmed]')!
          card.inert = false
          card.style.pointerEvents = 'auto'
          const onTop = document.elementFromPoint(left + width / 2, top + height / 2)
          card.style.pointerEvents = ''
          card.inert = true
          return !button.contains(onTop)
        }).length,
      )
    expect(covered, 'buttons of the bar under the card').toBe(0)
    expect(shareAPixel((await shown.boundingBox())!, (await corner(page).boundingBox())!), 'the card lies on the bar').toBe(false)
    await corner(page).getByRole('button', { name: PLAY }).click()
    await expect.poll(() => moment(page)).toBeGreaterThan(stood)

    // The look ends by Escape, and in 3D by a press on the card, which is one on the canvas.
    if (view === '2d') await page.keyboard.press('Escape')
    else await page.mouse.click(middle.x, middle.y)
    await expect.poll(() => reads(page)).toEqual(HELD)
    await page.mouse.move(away.x, away.y)
    await expect(page.locator('.whatis')).toHaveCount(0)
    expect(await page.evaluate(() => (({ filmCard, filmHover, filmShowsHover, exporting }) => [filmCard, filmHover, filmShowsHover, exporting])(window.__app.useUI.getState()))).toEqual([null, null, false, false])
    // The hand points at the shape again, and its own card comes, with dots by the clock of the page.
    await page.mouse.move(at.x, at.y, { steps: 4 })
    await expect(live.locator('.neighbours')).toHaveAttribute('data-flow', 'travel')
    await expect(live.locator('.neighbours')).not.toHaveAttribute('data-flow-by')
    expect(errors).toEqual([])
  })
}
