import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * "Check the picture" and "Fix lines and layers" by hand, on a made-up bicycle shop with six things to find: the
 * list of commands opens the window of what was found, a row goes to a connector, one press mends the lines and
 * the layer with no shape moved, and one Undo brings all of it back.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Where a run keeps its pictures, when it is asked for them. */
const SHOTS = process.env.CHECK_PICTURE_SHOTS

const shot = async (page: Page, name: string): Promise<void> => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, animations: 'disabled' })
}
const drawing = (page: Page) =>
  page.evaluate(() => {
    const { doc, past } = window.__app.useDoc.getState()
    return {
      places: Object.values(doc.nodes as Record<string, { id: string; position: unknown }>).map(({ id, position }) => [id, position]),
      card: JSON.stringify(doc.edges.card),
      layers: doc.layers.length as number,
      steps: past.length as number,
    }
  })

async function runByName(page: Page, name: string, id: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(name)
  await expect(page.locator(`.palette__row[data-command="${id}"]`)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
}

test('a person checks the picture, goes to a line that runs through a shape, mends the lines and takes it back', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&theme=light')
  await page.evaluate(async (testkit) => {
    const { bicycleShop } = await import(testkit)
    window.__app.useDoc.getState().setDocument(bicycleShop())
    window.__app.bridge.camera.fit('all', { animate: false })
  }, '/src/ui/connectors/arrange/bicycleShopTestkit.ts')
  const before = await drawing(page)

  await runByName(page, 'check the picture', 'arrange.checkPicture')
  const found = page.getByRole('dialog', { name: 'Check the picture' })
  await expect(found).toContainText('6 things to look at')
  await expect(found.getByRole('listitem')).toHaveCount(6)
  await shot(page, 'list')
  await found.getByRole('button', { name: '“job card” runs through “Repair stand”.' }).click()
  await expect(found).toBeHidden()
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.edgeIds)).toEqual(['card'])
  await expect(page.getByText(/of 6: “job card” runs through “Repair stand”\./).first()).toBeVisible()
  await shot(page, 'finding')

  // Opened again, the window has the next row in hand, and offers the fix.
  await runByName(page, 'check the picture', 'arrange.checkPicture')
  await expect(found.getByRole('button', { name: 'The label “job card” lies on “Repair stand”.' })).toBeFocused()
  await found.getByRole('button', { name: 'Fix lines and layers' }).click()
  await expect(page.getByText(/^Fixed 3 things\. No shape moved\./).first()).toBeVisible()
  await expect(page.getByText(/of 6: “job card” runs through/)).toHaveCount(0)
  const fixed = await drawing(page)
  expect(fixed.places).toEqual(before.places)
  expect(fixed.card).not.toBe(before.card)
  expect([fixed.layers, fixed.steps]).toEqual([before.layers - 1, before.steps + 1])
  await shot(page, 'fixed')

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => { const { card, layers } = await drawing(page); return { card, layers } }).toEqual({ card: before.card, layers: before.layers })
  expect(errors).toEqual([])
})
