import { copyFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PAUSE, PLAY, RECORD, RECORD_CORNER, SAVE, STOP } from '../src/ui/record/recordWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * A drawing with several layers in 3D keeps its strength in a recording while the view is out at a neighbour that
 * the hand pointed at in the small map of a card: by a real pointer at 1280 x 720, how solid each layer is is read
 * from the stage as each picture is drawn. On the page every layer is whole; so it is in Play, stepped to such a
 * moment and pulled straight to it, and in each picture of a GIF with the tick Hover on and of a WebM with it off.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** How much of its strength a layer may miss once Play has come to rest. */
const TOLERANCE = 0.01

const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const track = (page: Page) => corner(page).getByRole('slider')
const exportWindow = (page: Page) => page.getByRole('dialog', { name: 'Export', exact: true })
const hoverTick = (page: Page) => exportWindow(page).getByRole('switch', { name: 'Hover', exact: true })
let held: string[] = []
test.beforeEach(async ({ request }) => void (held = await heldAfterStop(request)))
test.afterEach(({ page }) => forgetKeptTakes(page))
const takeIsHeld = (page: Page) => expect(page.locator('.record-corner').locator('button')).toHaveCount(held.length)

/** What the stage showed as it drew a picture: how solid its faintest layer was, and where the camera stood. */
interface Drawn {
  least: number
  at: number[]
}

/** The page writes down what each picture of the stage shows. */
async function layWatch(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { layerPresence } = await import('/src/scene/layerDive.ts' as string)
    const { scene } = window.__app.bridge.root!
    const now = () => ({
      least: Math.min(...window.__app.useDoc.getState().doc.layers.map((layer: { id: string }) => layerPresence(layer.id))),
      at: window.__app.bridge.camera.getPose().position,
    })
    const drawn: unknown[] = []
    const after = scene.onAfterRender
    scene.onAfterRender = (...told: unknown[]) => {
      ;(after as (...told: unknown[]) => void).apply(scene, told)
      drawn.push(now())
    }
    Object.assign(window, { caseWatches: { now, drawn } })
  })
}
const shownNow = (page: Page) => page.evaluate(() => (window as unknown as { caseWatches: { now: () => Drawn } }).caseWatches.now())
/** The pictures since the last asking. */
const pictures = (page: Page) => page.evaluate(() => (window as unknown as { caseWatches: { drawn: Drawn[] } }).caseWatches.drawn.splice(0))
const apart = (a: number[], b: number[]) => Math.hypot(...a.map((value, at) => value - b[at]))

/** A picture of the page for a look, where the run names a folder. */
async function look(page: Page, name: string): Promise<void> {
  if (process.env.RECORD_KINDS_LOOK) await page.screenshot({ path: join(process.env.RECORD_KINDS_LOOK, name) })
}

/** The hand finds the shape in 3D: straight up from its place on the ground, until the scene says that the pointer is on it. */
async function placeOf(page: Page, id: string): Promise<{ x: number; y: number }> {
  const from = await shapeOnPage(page, id)
  for (let up = 0; up <= 160; up += 4) {
    await page.mouse.move(from.x, from.y - up)
    await page.waitForTimeout(50)
    if ((await page.evaluate(() => window.__app.useUI.getState().hoveredNodeId)) === id) return { x: from.x, y: from.y - up - 2 }
  }
  throw new Error('The pointer did not find the shape above its place on the ground.')
}

/** The video of the take in this kind, and a copy of it for a look. */
async function saved(page: Page, format: string): Promise<void> {
  await corner(page).getByRole('button', { name: SAVE }).click()
  await exportWindow(page).locator(`[role="option"][data-format="${format}"]`).click()
  await pictures(page)
  const coming = page.waitForEvent('download')
  await exportWindow(page).getByRole('button', { name: /^Export / }).click()
  const path = await (await coming).path()
  await expect(exportWindow(page)).toBeHidden()
  await takeIsHeld(page)
  if (process.env.RECORD_KINDS_LOOK) copyFileSync(path, join(process.env.RECORD_KINDS_LOOK, `view-out.${format}`))
}

test('a drawing with several layers keeps its strength in Play and in a video while the view is out at a neighbour', async ({ page }) => {
  test.setTimeout(180_000)
  // In its corner the card of this shape has room for the tiles of its map.
  await page.addInitScript(() => window.localStorage.setItem('superglass.cardAppears', JSON.stringify({ appears: 'corner' })))
  const errors = await openApp(page, 'app=basic&sample=ai-software-factory&mode=3d&shell=lean')
  await viewAtRest(page)
  await layWatch(page)
  const stage = (await page.locator('canvas').first().boundingBox())!
  const away = { x: stage.x + 40, y: stage.y + stage.height - 60 }
  const agent = await page.evaluate(() => Object.values<{ id: string; label: string }>(window.__app.useDoc.getState().doc.nodes).find(({ label }) => label === 'Coding agent')!.id)
  const on = await placeOf(page, agent)
  await page.mouse.move(away.x, away.y)
  const card = page.locator('.whatis')
  // The card that the finding of the shape may have called comes and goes first.
  await page.waitForTimeout(1300)
  await expect(card).toHaveCount(0)
  const home = await shownNow(page)

  // A take: the hand rests on the shape until its card comes, then on a neighbour in the card until the view is there, and leaves.
  await page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name: RECORD, exact: true }).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  await page.mouse.move(on.x, on.y, { steps: 3 })
  await expect(card.locator('.neighbours')).toBeVisible()
  await page.waitForTimeout(400)
  const tile = (await card.locator('button.neighbours__tile[data-shape]').last().boundingBox({ timeout: 10_000 }))!
  await pictures(page)
  await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2, { steps: 8 })
  await expect.poll(async () => apart((await shownNow(page)).at, home.at)).toBeGreaterThan(100)
  await viewAtRest(page)
  await page.waitForTimeout(400)
  await look(page, 'view-out-page.png')
  const out = await shownNow(page)
  await page.mouse.move(away.x, away.y, { steps: 6 })
  await expect(card).toHaveCount(0)
  await viewAtRest(page)
  expect(apart((await shownNow(page)).at, home.at)).toBeLessThan(1)
  await page.waitForTimeout(300)
  await corner(page).getByRole('button', { name: new RegExp(`^${STOP}`) }).click()
  await takeIsHeld(page)
  // On the page no picture showed a layer that was less than whole.
  expect(Math.min(...(await pictures(page)).map(({ least }) => least))).toBe(1)

  // The middle of the time that the view stood at the neighbour, from the track of the take.
  const ms = await page.evaluate(async (at) => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    const poses: Array<{ ms: number; is: { position: number[] } }> = useTake.getState().take.poses
    const isThere = poses.map(({ is }) => Math.hypot(...is.position.map((value, axis) => value - at[axis])) < 1)
    const came = isThere.indexOf(true)
    const left = isThere.indexOf(false, came)
    return (poses[came].ms + poses[left].ms) / 2
  }, out.at)

  const now = async () => Number(await track(page).getAttribute('aria-valuenow'))
  /** Pulls the track with one press to this moment, and answers what the stage shows there at rest. */
  const pulledTo = async (moment: number): Promise<Drawn> => {
    const box = (await track(page).boundingBox())!
    const most = Number(await track(page).getAttribute('aria-valuemax'))
    await page.mouse.click(box.x + 6 + (box.width - 12) * (moment / most), box.y + box.height / 2)
    await page.waitForTimeout(700)
    return shownNow(page)
  }
  const said: Record<string, unknown> = { ms, home, out }
  for (const hover of [true, false]) {
    if (!hover) {
      await corner(page).getByRole('button', { name: SAVE }).click()
      await hoverTick(page).focus()
      await page.keyboard.press('Space')
      await expect(hoverTick(page)).not.toBeChecked()
      await page.keyboard.press('Escape')
      await expect(exportWindow(page)).toBeHidden()
    }
    await corner(page).getByRole('button', { name: PLAY }).click()
    await corner(page).getByRole('button', { name: PAUSE }).click()
    // Pulled straight to the moment, from the press and from the end.
    for (const from of [0, 1e9]) {
      await track(page).focus()
      await page.keyboard.press(from === 0 ? 'Home' : 'End')
      await page.waitForTimeout(400)
      const shown = await pulledTo(ms)
      expect(apart(shown.at, out.at), 'the camera is at the neighbour').toBeLessThan(5)
      expect(shown.least, `pulled to ${from === 0 ? 'from the press' : 'from the end'}, Hover ${hover}`).toBeGreaterThan(1 - TOLERANCE)
    }
    await look(page, `view-out-play-${hover ? 'hover' : 'plain'}.png`)
    // Stepped to it by the key of the track, and on to the end: no picture on the way shows less.
    await track(page).focus()
    await page.keyboard.press('Home')
    await page.waitForTimeout(400)
    await pictures(page)
    while ((await now()) < ms) await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(300)
    expect((await shownNow(page)).least).toBeGreaterThan(1 - TOLERANCE)
    await page.keyboard.press('End')
    await page.waitForTimeout(400)
    const stepped = (await pictures(page)).map(({ least }) => least)
    said[`stepped, Hover ${hover}`] = Math.min(...stepped)
    expect(Math.min(...stepped), `stepped to, Hover ${hover}`).toBeGreaterThan(1 - TOLERANCE)
    await page.keyboard.press('Escape')
    await takeIsHeld(page)
    // A GIF looks at moments all along the take before its first picture; a WebM does not.
    const format = hover ? 'gif' : 'webm'
    await saved(page, format)
    const film = await pictures(page)
    const there = film.filter(({ at }) => apart(at, out.at) < 5)
    expect(there.length, `${format}: pictures at the neighbour`).toBeGreaterThan(3)
    said[format] = Math.min(...film.map(({ least }) => least))
    expect(Math.min(...film.map(({ least }) => least)), format).toBeGreaterThan(1 - TOLERANCE)
  }
  // Nothing of it is left: the stage of the person is as it was.
  expect(await shownNow(page)).toEqual({ least: 1, at: expect.anything() })
  if (process.env.RECORD_KINDS_LOOK) writeFileSync(join(process.env.RECORD_KINDS_LOOK, 'view-out.json'), JSON.stringify(said, null, 1))
  expect(errors).toEqual([])
})
