import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { PART_TITLE } from '../src/ui/inspector/partNames.ts'
import { OPACITY_LEAVES_FLOOR, REMOVE_ZONE_STRENGTHS, ZONE_STRENGTH_ROWS, ZONE_STRENGTHS_FOLD } from '../src/ui/inspector/zoneStrengthRowWords.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * A person sets how strong the floor, the frame and the title of a zone are drawn: the row Opacity of the Design
 * tab bears one small button over a selected zone, which unfolds the rows Floor, Frame and Title. On a made-up
 * drawing of one zone and one box, with real keys and a real pointer; the three words are read from the drawing
 * each time.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const MOAT = 'z_moat'
const KEEP = 'bx_keep'
type Part = keyof typeof ZONE_STRENGTH_ROWS

/** Lays the made-up drawing with the store's own steps, as a person would draw it. */
const layDrawing = (page: Page) =>
  page.evaluate(
    ({ moat, keep }) => {
      const { useDoc, runCommand } = window.__app
      useDoc.getState().newDocument('Castle')
      const store = useDoc.getState()
      const layerId = store.doc.layers[0].id
      store.addNode({ id: moat, layerId, kind: 'zone', x: 0, z: 0, label: 'Moat', size: { width: 360, depth: 280 } })
      store.addNode({ id: keep, layerId, kind: 'box', x: 520, z: 0, label: 'Keep' })
      runCommand('view.fit')
    },
    { moat: MOAT, keep: KEEP },
  )

const select = (page: Page, id: string) => page.evaluate((nodeId) => window.__app.useUI.getState().select({ nodeIds: [nodeId], edgeIds: [] }), id)

/** What the drawing keeps under the three words of the zone (null: no word), and how many steps Undo holds. */
const kept = (page: Page): Promise<{ floor: number | null; frame: number | null; title: number | null; steps: number }> =>
  page.evaluate((id) => {
    const { useDoc } = window.__app
    const { style } = useDoc.getState().doc.nodes[id]
    return { floor: style.fillOpacity ?? null, frame: style.strokeOpacity ?? null, title: style.labelOpacity ?? null, steps: useDoc.getState().past.length }
  }, MOAT)

const words = async (page: Page) => {
  const { floor, frame, title } = await kept(page)
  return [floor, frame, title]
}
const steps = async (page: Page) => (await kept(page)).steps

const rightBar = (page: Page) => page.getByRole('complementary', { name: 'Layers and properties' })
const fold = (within: Locator) => within.getByRole('button', { name: ZONE_STRENGTHS_FOLD, exact: true })
const slider = (within: Locator, part: Part) => within.getByRole('slider', { name: ZONE_STRENGTH_ROWS[part].heard, exact: true })
const opacity = (within: Locator) => within.getByRole('slider', { name: 'Opacity', exact: true })
const remove = (within: Locator) => within.getByRole('button', { name: REMOVE_ZONE_STRENGTHS, exact: true })
/** The line under the row Opacity. */
const lineUnder = (within: Locator) => within.locator('.k-field', { has: within.page().getByRole('slider', { name: 'Opacity', exact: true }) }).locator('.k-field__hint')

/** How many lines the words of a paragraph stand on. */
const linesOf = (paragraph: Locator): Promise<number> =>
  paragraph.evaluate((line) => {
    const words = document.createRange()
    words.selectNodeContents(line)
    return new Set([...words.getClientRects()].map((box) => Math.round(box.top))).size
  })

/** Each of these stands whole between the left and the right edge of what holds it. */
async function standsInside(holder: Locator, parts: Locator[]): Promise<void> {
  const room = (await holder.boundingBox())!
  for (const part of parts) {
    await part.scrollIntoViewIfNeeded()
    const box = (await part.boundingBox())!
    expect(box.width).toBeGreaterThan(0)
    expect(box.x).toBeGreaterThanOrEqual(room.x)
    expect(box.x + box.width).toBeLessThanOrEqual(room.x + room.width)
  }
}

/** The right bar over the selected zone of the made-up drawing, its part Look open. */
async function lookOfTheZone(page: Page): Promise<Locator> {
  await layDrawing(page)
  await viewAtRest(page)
  await select(page, MOAT)
  const bar = rightBar(page)
  // The part Look of the right bar stands folded until a person opens it.
  await bar.getByRole('button', { name: PART_TITLE.colours, exact: true }).click()
  await expect(opacity(bar)).toBeVisible()
  return bar
}

test('by the keyboard: Tab reaches the button of the row Opacity, Enter unfolds the three sliders Floor, Frame and Title, the arrow keys move them, one line under Opacity says that the floor follows Floor, Undo and Redo hold each act, Remove takes all three off; a box has no button', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  const bar = await lookOfTheZone(page)
  await expect(fold(bar)).toHaveCount(1)
  await expect(fold(bar)).toHaveAttribute('aria-expanded', 'false')
  await expect(slider(bar, 'floor')).toHaveCount(0)

  // What three presses of a key cost on the slider of the row Opacity: Floor must cost the same.
  await opacity(bar).focus()
  const atOpacity = await steps(page)
  for (let press = 0; press < 3; press++) await page.keyboard.press('ArrowRight')
  const ofOpacity = (await steps(page)) - atOpacity
  expect(ofOpacity).toBeGreaterThan(0)

  await page.keyboard.press('Tab')
  await expect(fold(bar)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(fold(bar)).toHaveAttribute('aria-expanded', 'true')
  await expect(fold(bar)).toBeFocused()
  expect(await words(page)).toEqual([null, null, null])

  await page.keyboard.press('Tab')
  await expect(slider(bar, 'floor')).toBeFocused()
  const atFloor = await steps(page)
  for (let press = 0; press < 3; press++) await page.keyboard.press('ArrowRight')
  expect((await steps(page)) - atFloor).toBe(ofOpacity)
  await page.keyboard.press('Home')
  for (let press = 0; press < 6; press++) await page.keyboard.press('Shift+ArrowRight')
  expect(await words(page)).toEqual([0.6, null, null])
  await expect(slider(bar, 'floor')).toHaveAttribute('aria-valuetext', '60%')
  // The row Opacity moves no floor now, and one line under it says so.
  await expect(lineUnder(bar)).toHaveText(OPACITY_LEAVES_FLOOR)
  expect(await linesOf(lineUnder(bar))).toBe(1)

  await page.keyboard.press('Tab')
  await expect(slider(bar, 'frame')).toBeFocused()
  await page.keyboard.press('Home')
  for (let press = 0; press < 3; press++) await page.keyboard.press('Shift+ArrowRight')
  expect(await words(page)).toEqual([0.6, 0.3, null])

  await pressChord(page, 'Mod+Z', 'windows')
  expect(await words(page)).toEqual([0.6, 0.2, null])
  await expect(slider(bar, 'frame')).toHaveAttribute('aria-valuetext', '20%')
  await pressChord(page, 'Shift+Mod+Z', 'windows')
  expect(await words(page)).toEqual([0.6, 0.3, null])

  await slider(bar, 'frame').focus()
  await page.keyboard.press('Tab')
  await expect(slider(bar, 'title')).toBeFocused()
  await expect(slider(bar, 'title')).toHaveAttribute('aria-valuetext', '100%')
  await page.keyboard.press('Home')
  for (let press = 0; press < 4; press++) await page.keyboard.press('Shift+ArrowRight')
  expect(await words(page)).toEqual([0.6, 0.3, 0.4])
  await pressChord(page, 'Mod+Z', 'windows')
  expect(await words(page)).toEqual([0.6, 0.3, 0.3])
  await pressChord(page, 'Shift+Mod+Z', 'windows')
  expect(await words(page)).toEqual([0.6, 0.3, 0.4])

  // The open fold stands whole inside the right bar: no control and no number is cut off at its edge.
  await standsInside(bar, [fold(bar), slider(bar, 'floor'), slider(bar, 'frame'), slider(bar, 'title'), remove(bar), ...(await bar.locator('.insp-zone-strengths .k-slider__value').all())])
  await expect(bar.locator('.insp-zone-strengths .k-slider__value')).toHaveText(['60%', '30%', '40%'])

  await slider(bar, 'title').focus()
  await page.keyboard.press('Tab')
  await expect(remove(bar)).toBeFocused()
  const atRemove = await steps(page)
  await page.keyboard.press('Enter')
  expect(await kept(page)).toEqual({ floor: null, frame: null, title: null, steps: atRemove + 1 })
  await expect(remove(bar)).toHaveCount(0)
  await expect(lineUnder(bar)).toHaveCount(0)
  await expect(fold(bar)).toBeFocused()
  await pressChord(page, 'Mod+Z', 'windows')
  expect(await words(page)).toEqual([0.6, 0.3, 0.4])
  await expect(remove(bar)).toBeVisible()

  await select(page, KEEP)
  await expect(opacity(bar)).toBeVisible()
  await expect(fold(bar)).toHaveCount(0)
  await expect(slider(bar, 'floor')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('by the pointer: a press unfolds the three rows, a whole drag of Floor and one of Title are each one step of Undo, and a second press folds them away', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  const bar = await lookOfTheZone(page)
  await fold(bar).click()
  await expect(slider(bar, 'frame')).toBeVisible()
  await expect(slider(bar, 'title')).toBeVisible()

  const track = (await slider(bar, 'floor').boundingBox())!
  const before = await steps(page)
  await page.mouse.move(track.x + track.width * 0.2, track.y + track.height / 2)
  await page.mouse.down()
  for (const share of [0.4, 0.6, 0.8]) await page.mouse.move(track.x + track.width * share, track.y + track.height / 2)
  await page.mouse.up()
  const { floor, steps: after } = await kept(page)
  expect(after).toBe(before + 1)
  expect(floor).toBeGreaterThan(0.6)
  expect(floor).toBeLessThan(1)
  await pressChord(page, 'Mod+Z', 'windows')
  expect(await words(page)).toEqual([null, null, null])

  const titleTrack = (await slider(bar, 'title').boundingBox())!
  await page.mouse.move(titleTrack.x + titleTrack.width * 0.8, titleTrack.y + titleTrack.height / 2)
  await page.mouse.down()
  for (const share of [0.6, 0.4, 0.2]) await page.mouse.move(titleTrack.x + titleTrack.width * share, titleTrack.y + titleTrack.height / 2)
  await page.mouse.up()
  const faint = await kept(page)
  expect(faint.steps).toBe(before + 1)
  expect(faint.title).toBeGreaterThan(0)
  expect(faint.title).toBeLessThan(0.4)
  expect([faint.floor, faint.frame]).toEqual([null, null])
  await pressChord(page, 'Mod+Z', 'windows')
  expect(await words(page)).toEqual([null, null, null])

  await fold(bar).click()
  await expect(fold(bar)).toHaveAttribute('aria-expanded', 'false')
  await expect(slider(bar, 'floor')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('in the simple interface the word Look of a selected zone opens the same button and rows', async ({ page }) => {
  const errors = await openApp(page, 'shell=lean&sample=tiny&mode=2d')
  await layDrawing(page)
  await viewAtRest(page)
  await select(page, MOAT)
  await page.locator('[data-testid="lean-tools"] [data-testid="lean-pressed"]').getByRole('button', { name: PART_TITLE.colours, exact: true }).click()
  const panel = page.locator('.lean-part')
  await expect(fold(panel)).toHaveAttribute('aria-expanded', 'false')
  await fold(panel).focus()
  await page.keyboard.press('Enter')
  await slider(panel, 'floor').press('Home')
  // The frame shows the whole while the zone says no word: brought to nothing and back, the whole is laid as 1.
  await slider(panel, 'frame').press('Home')
  await slider(panel, 'frame').press('End')
  await slider(panel, 'title').press('Home')
  expect(await words(page)).toEqual([0, 1, 0])
  await standsInside(panel, [fold(panel), slider(panel, 'floor'), slider(panel, 'frame'), slider(panel, 'title'), remove(panel), lineUnder(panel)])
  await expect(lineUnder(panel)).toHaveText(OPACITY_LEAVES_FLOOR)
  expect(await linesOf(lineUnder(panel))).toBe(1)
  expect(errors).toEqual([])
})
