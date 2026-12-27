import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * In the list of commands the row that adds a product whose tile recalls its logo shows that drawing where it
 * showed a chip of colour: the mark alone on a square of the tile's colour, in the room of the chip. A product
 * whose mark does not read so small keeps its chip, and so does every row under “Classic shapes”, where the shape
 * placed is the plain one. Typing into the list fetches no set of pictures.
 */

/** A product whose row shows its drawing, and one whose row keeps its chip: the words a person types and the shape each row adds. */
const DRAWN = { typed: 'telegram', command: 'insert.concept.telegram' }
const KEPT = { typed: 'claude code', command: 'insert.concept.claude-code' }
/** Three more products whose rows show their drawing, each typed by its whole name. */
const ALSO_DRAWN = [
  { typed: 'slack', command: 'insert.concept.slack' },
  { typed: 'clickhouse', command: 'insert.concept.clickhouse' },
  { typed: 'iceberg table', command: 'insert.concept.iceberg-table' },
]

/** The address of a set of pictures that comes later: the chunk of a build, or the module of src/art/official served as it is. */
const LATER_SET = /\/(?:(?:rest|resources)[-.][^/]*\.js|art\/official\/(?:rest|resources)\.ts)(\?|$)/

/** Counts, from before the page loads, the requests for a set of pictures that comes later. */
function laterSetsAsked(page: Page): () => number {
  let asked = 0
  page.on('request', (request) => {
    if (LATER_SET.test(request.url())) asked += 1
  })
  return () => asked
}

/** Opens the list of commands with its key, types into it and answers the row of a command, found by its id. */
async function rowFor(page: Page, { typed, command }: { typed: string; command: string }): Promise<Locator> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(typed)
  const row = page.getByRole('listbox', { name: 'Commands' }).locator(`[data-command="${command}"]`)
  await expect(row).toBeVisible()
  return row
}

/** The room a row takes: its height and where its title begins. */
async function roomOf(row: Locator): Promise<{ height: number; titleLeft: number }> {
  const [box, title] = [await row.boundingBox(), await row.locator('.palette__title').boundingBox()]
  return { height: box!.height, titleLeft: title!.x }
}

const setIconSet = (page: Page, id: string) => page.evaluate((set) => window.__app.useDoc.getState().setShapeTheme(set), id)

test('the row that adds a product shows the drawing that recalls its logo, in the room of the chip, and typing fetches no pictures', async ({ page }, testInfo) => {
  const asked = laterSetsAsked(page)
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await setIconSet(page, 'tiles')
  expect(asked()).toBe(0)

  const drawn = await rowFor(page, DRAWN)
  const lead = drawn.locator('.palette__lead')
  await expect(lead.locator('.palette__swatch')).toHaveCount(0)
  const square = lead.locator('.palette__mark')
  // The square and the drawing in it take the whole slot: 16 by 16 px of the screen.
  expect(await square.boundingBox()).toMatchObject({ width: 16, height: 16 })
  expect(await square.locator('svg').boundingBox()).toMatchObject({ width: 16, height: 16 })
  expect(await square.locator('svg > *').count()).toBeGreaterThan(0)
  expect(await square.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
  const roomOfDrawn = await roomOf(drawn)
  await page.screenshot({ path: testInfo.outputPath('product-row-drawn.png') })
  // From the first typed letter to the last, no set of pictures was sent for.
  expect(asked()).toBe(0)
  await page.keyboard.press('Escape')

  // A product whose mark does not read at this size keeps the chip, and its row takes the same room.
  const kept = await rowFor(page, KEPT)
  await expect(kept.locator('.palette__lead .palette__swatch')).toHaveCount(1)
  await expect(kept.locator('.palette__lead .palette__mark')).toHaveCount(0)
  expect(await roomOf(kept)).toEqual(roomOfDrawn)
  await page.keyboard.press('Escape')

  // Under “Classic shapes” the shape placed is the plain one: the same row shows the chip.
  await setIconSet(page, 'classic')
  const plain = await rowFor(page, DRAWN)
  await expect(plain.locator('.palette__lead .palette__swatch')).toHaveCount(1)
  await expect(plain.locator('.palette__lead .palette__mark')).toHaveCount(0)
  expect(await roomOf(plain)).toEqual(roomOfDrawn)
  expect(asked()).toBe(0)
  expect(errors).toEqual([])
})

test('the rows that add Slack, ClickHouse and Iceberg table show their drawing in the room that the row of Telegram takes, and typing fetches no pictures', async ({ page }) => {
  const asked = laterSetsAsked(page)
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await setIconSet(page, 'tiles')
  const roomOfDrawn = await roomOf(await rowFor(page, DRAWN))
  await page.keyboard.press('Escape')

  for (const product of ALSO_DRAWN) {
    const row = await rowFor(page, product)
    const lead = row.locator('.palette__lead')
    await expect(lead.locator('.palette__swatch')).toHaveCount(0)
    const square = lead.locator('.palette__mark')
    expect(await square.boundingBox()).toMatchObject({ width: 16, height: 16 })
    expect(await square.locator('svg').boundingBox()).toMatchObject({ width: 16, height: 16 })
    expect(await square.locator('svg > *').count()).toBeGreaterThan(0)
    expect(await roomOf(row)).toEqual(roomOfDrawn)
    await page.keyboard.press('Escape')
  }
  // From before the page loaded to the last typed letter, no set of pictures was sent for.
  expect(asked()).toBe(0)
  expect(errors).toEqual([])
})
