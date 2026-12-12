import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { marksOfShapesThatOpen } from './openMarks.ts'

/**
 * The two people of "A bike share in three levels" each open one task of theirs: how a rider takes a bike and
 * how a mechanic repairs one. A person gets there from the card on the tab C4, sees on the Rider and on the
 * Mechanic the mark of a shape that opens, opens one by that mark and the other by the key, and reads above
 * the stage where they are.
 */

const MODEL = 'A bike share in three levels'
const OPEN_KEY = 'ControlOrMeta+Enter'

/** The shapes of the diagram on the stage by the first line of their names: the id of each. */
const shapesByName = (page: Page): Promise<Record<string, string>> =>
  page.evaluate(() => {
    const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>
    return Object.fromEntries(nodes.map((node) => [node.label.split('\n')[0], node.id]))
  })

/** Where on the page each mark of a shape that opens stands, by the id of the shape that wears it. */
const marks = async (page: Page): Promise<Record<string, { x: number; y: number }>> =>
  Object.fromEntries((await marksOfShapesThatOpen(page)).map((mark) => [mark.id, { x: mark.x, y: mark.y }]))

/** The path above the stage, as a person reads it from left to right. */
const path = (page: Page) => page.locator('.chrome-crumbs__trail')

/** One press of the pointer at a place of the page, come to as a hand comes. */
async function press(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.move(at.x - 30, at.y - 30, { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
}

/** The card of the model on the tab C4, opened: the system context is on the stage. */
async function atTheContext(page: Page): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator('.ex-dialog').getByRole('tab', { name: 'C4', exact: true }).click()
  await (await exampleCard(page, MODEL)).click()
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)).toBe(MODEL)
  await viewAtRest(page)
  return errors
}

test('the Rider of the bike share wears the mark of a shape that opens; a press on the mark opens how a rider takes a bike, and the path above the stage ends with that diagram', async ({ page }) => {
  const errors = await atTheContext(page)
  const mark = (await marks(page))[(await shapesByName(page)).Rider]
  expect(mark, 'the mark on the Rider').toBeDefined()
  await press(page, mark)
  await expect(path(page)).toContainText('A rider takes a bike')
  await viewAtRest(page)
  expect(Object.keys(await shapesByName(page))).toEqual(['Rider', "Rider's app", 'Gateway', 'Rentals', 'Dock'])
  // A box of a task opens nothing: none wears a mark.
  expect(await marks(page)).toEqual({})
  await expect(path(page)).toHaveText(new RegExp(`^${MODEL}.*A rider takes a bike$`))
  expect(errors).toEqual([])
})

test('the Mechanic of the bike share wears the mark of a shape that opens; selected, the key opens how a mechanic finds broken bikes, and the path above the stage ends with that diagram', async ({ page }) => {
  const errors = await atTheContext(page)
  const mechanic = (await shapesByName(page)).Mechanic
  expect((await marks(page))[mechanic], 'the mark on the Mechanic').toBeDefined()
  await press(page, await shapeOnPage(page, mechanic))
  await page.keyboard.press(OPEN_KEY)
  await expect(path(page)).toContainText('A mechanic finds broken bikes')
  await viewAtRest(page)
  expect(Object.keys(await shapesByName(page))).toEqual(['Mechanic', 'Workshop page', 'Gateway', 'Rentals', 'Rentals database'])
  expect(await marks(page)).toEqual({})
  await expect(path(page)).toHaveText(new RegExp(`^${MODEL}.*A mechanic finds broken bikes$`))
  expect(errors).toEqual([])
})
