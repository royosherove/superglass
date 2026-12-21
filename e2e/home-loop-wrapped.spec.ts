import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * A loop travels with its two shapes: on the testing example of two rows with one loop, from "Pack" to "Inspect",
 * the two are wrapped in a new shape and the loop goes inside with them; a wrap of one of the two with a third
 * shape lets the loop go and the toast counts it. What is read is what the stage draws and what the app says.
 */

/** Selects these shapes with the pointer (a click, then Shift with a click) and wraps them by the dialog's own button. */
async function wrap(page: Page, shapes: string[], name: string): Promise<void> {
  for (const [at, id] of shapes.entries()) {
    const spot = await shapeOnPage(page, id)
    if (at > 0) await page.keyboard.down('Shift')
    await page.mouse.click(spot.x, spot.y)
    if (at > 0) await page.keyboard.up('Shift')
  }
  expect((await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds.sort()).toEqual([...shapes].sort())
  await page.evaluate(() => window.__app.runCommand('diagram.wrap'))
  const dialog = page.getByRole('dialog')
  await dialog.locator('[data-wrap-name]').fill(name)
  await dialog.getByRole('button', { name: /^Wrap/ }).click()
  await expect(dialog).toBeHidden()
}

/** The count of loops that the stage draws, once it stands still at this figure. */
const loopsDrawn = (page: Page, count: number) => expect.poll(() => homeLoopCount(page)).toBe(count)

const toast = (page: Page, text: string) => page.locator('.chrome-toast__text', { hasText: text })

test('two shapes with a loop are wrapped: the loop goes inside with them, and one Undo puts it back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=loops-two-flows')
  await viewAtRest(page)
  await loopsDrawn(page, 1)

  await wrap(page, ['n_pack', 'n_inspect'], 'Desk')
  await expect(toast(page, 'Wrapped 2 shapes in “Desk”.')).toBeVisible()
  await expect(toast(page, 'Wrapped 2 shapes in “Desk”.')).not.toContainText('loop')
  await viewAtRest(page)
  await loopsDrawn(page, 0)

  // The new shape is the selection: its diagram is opened, and the loop stands there between its two shapes.
  await page.evaluate(() => window.__app.runCommand('diagram.open'))
  await viewAtRest(page)
  await loopsDrawn(page, 1)
  await page.screenshot({ path: test.info().outputPath('wrapped-inside.png') })

  await page.evaluate(() => window.__app.runCommand('diagram.close'))
  await viewAtRest(page)
  await loopsDrawn(page, 0)
  await page.evaluate(() => window.__app.runCommand('edit.undo'))
  await viewAtRest(page)
  await loopsDrawn(page, 1)
  expect(errors).toEqual([])
})

test('one of the two shapes of a loop is wrapped with a third shape: the loop is let go and the toast counts it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=loops-two-flows')
  await viewAtRest(page)
  await loopsDrawn(page, 1)

  await wrap(page, ['n_pack', 'n_ship'], 'Dock')
  await expect(toast(page, '1 loop was let go: its two shapes are no longer in one diagram.')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('wrapped-let-go.png') })
  await viewAtRest(page)
  await loopsDrawn(page, 0)
  expect(errors).toEqual([])
})
