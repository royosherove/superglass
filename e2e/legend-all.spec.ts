import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * Basic's data flow, where data starts at more shapes than the list of colours above the play bar names: the line
 * that counts the rest is a button that lists them all, the browser keeps the list whole, and "Show fewer" folds it.
 */

const STARTS = 8
const block = (page: Page) => page.locator('[data-testid="flow-marks"]')
const lines = (page: Page) => block(page).getByRole('button', { name: /^from / })
const more = (page: Page) => block(page).getByRole('button', { name: /^and 2 more/ })
const fewer = (page: Page) => block(page).getByRole('button', { name: 'Show fewer', exact: true })
const playing = (page: Page) => page.evaluate(() => window.__app.sim.useSim.getState().playing as boolean)
const written = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
/** The keys under which the browser keeps that the list is whole: one while it is, none while it is folded. */
const keptWhole = (page: Page) => page.evaluate(() => Object.keys(window.localStorage).filter((key) => key.endsWith('.flowList')))

/** A new drawing of a person's own, made in the page: each of `count` shapes sends to a shape of its own. */
const draw = (page: Page, count: number) =>
  page.evaluate((starts) => {
    window.__app.useDoc.getState().newDocument('Starting points')
    const doc = window.__app.useDoc.getState()
    const layerId = doc.doc.layers[0].id
    for (let row = 0; row < starts; row++) {
      const from = doc.addNode({ kind: 'box', layerId, label: `Source ${row + 1}`, x: 0, z: row * 150 })
      const to = doc.addNode({ kind: 'box', layerId, label: `Store ${row + 1}`, x: 260, z: row * 150 })
      doc.addEdge({ source: from, target: to })
    }
  }, count)

async function play(page: Page): Promise<void> {
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => playing(page)).toBe(true)
}

/** Reaches a button of the list by Tab: the keyboard is put on the first line, steps back out of the list and walks in again. */
async function tabTo(page: Page, target: ReturnType<typeof fewer>): Promise<void> {
  await lines(page).first().focus()
  await page.keyboard.press('Shift+Tab')
  for (let i = 0; i < STARTS + 2 && !(await target.evaluate((button) => button === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(target).toBeFocused()
}

for (const [ui, shell] of [
  ['the advanced UI', ''],
  ['the simple UI', '&shell=lean'],
] as const) {
  test(`in Basic a click on and 2 more lists every starting point in the list of colours, the whole list is kept by a reload, and Show fewer folds it to six again (${ui})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    // No example in the address: the browser keeps this drawing, as it keeps a person's own.
    const errors = await openApp(page, `app=basic&mode=2d${shell}`)
    await draw(page, STARTS)
    await viewAtRest(page)
    const [drawing, steps] = [await written(page), await undoSteps(page)]

    // Played: six lines and the count, which is a button that is not expanded.
    await play(page)
    await expect(lines(page)).toHaveCount(6)
    await expect(more(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(fewer(page)).toHaveCount(0)

    // A click on it: every starting point, and "Show fewer" where the count stood.
    await more(page).click()
    await expect(lines(page)).toHaveCount(STARTS)
    await expect(more(page)).toHaveCount(0)
    await expect(fewer(page)).toHaveAttribute('aria-expanded', 'true')
    const [list, stage, bar] = [await block(page).boundingBox(), await page.locator('canvas').first().boundingBox(), await page.locator('[data-testid="flow-bar"]').boundingBox()]
    expect(list!.y, 'the list begins inside the stage').toBeGreaterThanOrEqual(stage!.y)
    expect(list!.y + list!.height, 'the list ends above the play bar').toBeLessThanOrEqual(bar!.y)
    expect(list!.height, 'the list is no higher than about a third of the stage').toBeLessThanOrEqual(stage!.height / 3 + 1)

    expect(await written(page)).toBe(drawing)
    expect(await undoSteps(page)).toBe(steps)

    // The browser holds the drawing and the choice: after a reload the list is whole at the first Play.
    expect(await keptWhole(page)).toHaveLength(1)
    await page.waitForFunction((last) => Object.values(window.localStorage).some((value) => value.includes(last)), `Source ${STARTS}`)
    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
    await viewAtRest(page)
    const [broughtBack, stepsAfter] = [await written(page), await undoSteps(page)]
    await play(page)
    await expect(lines(page)).toHaveCount(STARTS)
    await expect(fewer(page)).toHaveAttribute('aria-expanded', 'true')

    // By the keyboard: Tab to "Show fewer" and the key of a press fold the list, and the keyboard stays on the button.
    await tabTo(page, fewer(page))
    await page.keyboard.press('Enter')
    await expect(lines(page)).toHaveCount(6)
    await expect(more(page)).toBeFocused()
    await expect(more(page)).toHaveAttribute('aria-expanded', 'false')

    // A way of looking: the drawing is what it was, Undo has no step more, and a folded list keeps nothing.
    expect(await written(page)).toBe(broughtBack)
    expect(await undoSteps(page)).toBe(stepsAfter)
    expect(await keptWhole(page)).toEqual([])
    expect(errors).toEqual([])
  })
}
