import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { rowSaid, showingOnlySaid, STATES_TITLE } from '../src/ui/states/words.ts'
import { inSimpleInterface, nodeCount, openApp, ui, viewAtRest } from './helpers.ts'

/*
 * The card "States" of the stage: the key to the marks that shapes with a state wear. It stands at the bottom
 * left of the stage only while a shape that the stage draws has a state, in the advanced interface and in the
 * simple one, on nothing else that floats there: it gives way where the stage has no room for it. It stays where it
 * is when a run begins to play. A row is a button: a press shows only the shapes of that state.
 */

test.use({ viewport: { width: 1280, height: 720 } })

interface Box {
  x: number
  y: number
  width: number
  height: number
}

const boxOf = async (on: Locator): Promise<Box> => (await on.boundingBox())!
/** True where two boxes lie on each other. */
const meet = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
/** True where the first box lies inside the second. */
const within = (a: Box, b: Box): boolean => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height

const card = (page: Page) => page.getByTestId('states-card')
const rows = (page: Page) => page.getByRole('list', { name: STATES_TITLE, exact: true }).getByRole('listitem')
/** What a screen reader hears of each row: the label of its button. */
const said = (page: Page): Promise<(string | null)[]> => rows(page).evaluateAll((all) => all.map((row) => row.querySelector('button')?.getAttribute('aria-label') ?? null))
/** The button of the row of a state. */
const row = (page: Page, word: string, count: number) => rows(page).getByRole('button', { name: rowSaid({ word, count }), exact: true })
const shownAlone = (page: Page) => ui<string[] | null>(page, 'shownNodeIds')

test('a drawing with states has the card States at the bottom left of the stage in both interfaces, clear of the legend and of the run bar, and a drawing with none has no card', async ({ page }) => {
  const errors = await openApp(page, 'sample=ai-software-factory&mode=2d')
  // What the card floats on: the layer of the stage that holds its bars and cards.
  const stage = card(page).locator('xpath=..')
  const legend = page.getByTestId('legend')
  const runBar = page.getByTestId('playback-bar')
  await viewAtRest(page)
  await expect(card(page)).toHaveCount(0)
  const legendAlone = await boxOf(legend)

  // Three shapes are given a state in one step: two planned, one built.
  await page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    const [first, second, third] = Object.values(store.doc.nodes as Record<string, { id: string; kind: string }>).filter((node) => node.kind !== 'zone')
    store.updateNodes([first.id, second.id], { state: 'planned' })
    store.updateNode(third.id, { state: 'built' })
  })
  await expect(card(page)).toBeVisible()
  expect(await said(page)).toEqual([rowSaid({ word: 'planned', count: 2 }), rowSaid({ word: 'built', count: 1 })])
  await expect(card(page).getByRole('button')).toHaveCount(2)
  await expect(card(page).locator('a, input, [tabindex]')).toHaveCount(0)

  // At the left edge of the stage, where the legend stood: the legend now stands on top of it, and the run bar is clear of both.
  await expect.poll(async () => (await boxOf(legend)).y).toBeLessThan(legendAlone.y)
  const [inFull, legendNow, bar, room] = await Promise.all([boxOf(card(page)), boxOf(legend), boxOf(runBar), boxOf(stage)])
  expect(within(inFull, room)).toBe(true)
  expect(inFull.x).toBe(legendAlone.x)
  expect(legendNow.y + legendNow.height).toBeLessThanOrEqual(inFull.y)
  expect(meet(inFull, bar)).toBe(false)
  expect(inFull.y + inFull.height).toBeLessThanOrEqual(bar.y)
  for (const mark of await card(page).locator('svg').all()) expect((await boxOf(mark)).width).toBeGreaterThanOrEqual(14)

  // Undo takes the two states off one after the other: the card goes with the last and the legend stands where it stood.
  await page.evaluate(() => window.__app.runCommand('edit.undo'))
  expect(await said(page)).toEqual([rowSaid({ word: 'planned', count: 2 })])
  await page.evaluate(() => window.__app.runCommand('edit.undo'))
  await expect(card(page)).toHaveCount(0)
  await expect.poll(async () => (await boxOf(legend)).y).toBe(legendAlone.y)
  await page.evaluate(() => window.__app.runCommand('edit.redo'))
  await page.evaluate(() => window.__app.runCommand('edit.redo'))
  await expect(rows(page)).toHaveCount(2)

  // The card of Simulate reaches far down the same edge: the card States lies on nothing there, and in a low window,
  // where not even one row and the count have room under that card, it is away until the window is tall again.
  await page.evaluate(() => window.__app.runCommand('factory.view.simulate'))
  const viewCard = page.locator('.factory-card')
  await expect(viewCard).toBeVisible()
  await expect(card(page)).toBeVisible()
  expect(meet(await boxOf(card(page)), await boxOf(viewCard))).toBe(false)
  await page.setViewportSize({ width: 1280, height: 560 })
  await expect(card(page)).toHaveCount(0)
  await page.setViewportSize({ width: 1280, height: 720 })
  await expect(card(page)).toBeVisible()
  expect(meet(await boxOf(card(page)), await boxOf(viewCard))).toBe(false)
  await page.evaluate(() => window.__app.runCommand('factory.view.build'))
  await expect(viewCard).toBeHidden()

  // The simple interface has the same card at the same edge of its stage.
  await page.evaluate(() => window.__app.runCommand('view.shell.lean'))
  await expect.poll(() => inSimpleInterface(page)).toBe(true)
  await viewAtRest(page)
  await expect(card(page)).toBeVisible()
  expect(await said(page)).toEqual([rowSaid({ word: 'planned', count: 2 }), rowSaid({ word: 'built', count: 1 })])
  const inSimple = await boxOf(card(page))
  expect(within(inSimple, await boxOf(stage))).toBe(true)

  // A run begins to play and its bar comes: the card stands where it stood, above the bar.
  await page.getByTestId('lean-tools').locator('button.lean-tools__play').click()
  await expect(runBar).toBeVisible()
  await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null)
  expect(await boxOf(card(page))).toEqual(inSimple)
  expect(meet(inSimple, await boxOf(runBar))).toBe(false)
  expect(errors).toEqual([])
})

test('a press on a row of the card States shows only the shapes of that state, by the pointer and by the keys, and the same row again or Esc shows everything, in both interfaces', async ({ page }) => {
  const errors = await openApp(page, 'sample=ai-software-factory&mode=2d')
  await viewAtRest(page)
  const [first, second, third] = await page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    const ids = Object.values(store.doc.nodes as Record<string, { id: string; kind: string }>)
      .filter((node) => node.kind !== 'zone')
      .slice(0, 3)
      .map((node) => node.id)
    store.updateNodes(ids.slice(0, 2), { state: 'planned' })
    store.updateNode(ids[2], { state: 'built' })
    return ids
  })
  const total = await nodeCount(page)
  const planned = row(page, 'planned', 2)
  const built = row(page, 'built', 1)

  // By the pointer: the two planned shapes alone, the row says that it is pressed, and the page says how many show and the ways back.
  await planned.click()
  expect(await shownAlone(page)).toEqual([first, second])
  await expect(planned).toHaveAttribute('aria-pressed', 'true')
  await expect(built).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByText(showingOnlySaid('planned', { shown: 2, total }), { exact: true }).first()).toBeVisible()

  // By the keys: Tab comes to the next row, Enter presses it, and Space on the row that is on shows everything.
  await page.keyboard.press('Tab')
  await expect(built).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await shownAlone(page)).toEqual([third])
  await expect(built).toHaveAttribute('aria-pressed', 'true')
  await expect(planned).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Space')
  expect(await shownAlone(page)).toBeNull()
  await expect(built).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Space')
  expect(await shownAlone(page)).toEqual([third])

  // Esc shows everything.
  await page.keyboard.press('Escape')
  expect(await shownAlone(page)).toBeNull()
  await expect(built).toHaveAttribute('aria-pressed', 'false')

  // The simple interface: the same press, and Esc.
  await page.evaluate(() => window.__app.runCommand('view.shell.lean'))
  await expect.poll(() => inSimpleInterface(page)).toBe(true)
  await viewAtRest(page)
  await planned.click()
  expect(await shownAlone(page)).toEqual([first, second])
  await expect(planned).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  expect(await shownAlone(page)).toBeNull()
  expect(errors).toEqual([])
})
