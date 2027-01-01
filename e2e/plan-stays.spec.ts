import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'
import { pressChord } from './keys.ts'
import { keepPlansAtWork, layBakery } from './largeBakery.ts'

/*
 * While a large drawing is arranged or tidied its line with the button "Stop" is seen until the plan ends: another
 * message takes its place in the simple UI for as long as it takes to read. Undo stops it and takes nothing back.
 * Leaving the drawing ends it, which is said then and again when the person is back.
 */

const run = (page: Page, id: string) => page.evaluate((command) => void window.__app.runCommand(command), id)
const drawing = (page: Page) => page.evaluate(() => JSON.stringify([window.__app.useDoc.getState().doc.nodes, window.__app.useDoc.getState().doc.edges]))
/** A sentence of the app where a person reads it: the line of the simple UI, a pop-up of the full one. */
const said = (page: Page, words: string | RegExp) => page.locator('.lean-said__words, .chrome-toast__text').filter({ hasText: words, visible: true })
const stopButton = (page: Page) => page.locator('[data-command="arrange.stop"]')
const TIDYING = /^Tidying \d+ connectors…$/

/** The bakery with its connectors being tidied. */
async function tidying(page: Page, shell: 'full' | 'simple', theme: 'light' | 'dark' = 'dark'): Promise<string[]> {
  await keepPlansAtWork(page)
  const errors = await openApp(page, `sample=tiny&mode=2d&app=basic&theme=${theme}${shell === 'simple' ? '&shell=lean' : ''}`)
  await layBakery(page)
  await run(page, 'arrange.tidyConnectors')
  await expect(said(page, TIDYING)).toBeVisible()
  return errors
}

test('in the simple UI the line of a plan comes back with Stop after a file is saved, and the same press says it at once', async ({ page }) => {
  const errors = await tidying(page, 'simple')
  const was = await drawing(page)
  const saved = said(page, /^Downloaded /)
  const save = async (): Promise<void> => {
    const file = page.waitForEvent('download')
    await pressChord(page, 'Mod+S', 'windows')
    await file
    await expect(saved).toBeVisible()
    await expect(stopButton(page)).toHaveCount(0)
  }

  await save()
  await expect(said(page, TIDYING)).toBeVisible({ timeout: 15_000 })
  await expect(saved).toHaveCount(0)
  await expect(stopButton(page)).toBeVisible()

  await save()
  await run(page, 'arrange.tidyConnectors')
  await expect(said(page, TIDYING)).toBeVisible({ timeout: 2_000 })

  await stopButton(page).click()
  await expect(said(page, 'Stopped. Nothing was changed.')).toBeVisible()
  await expect(stopButton(page)).toHaveCount(0)
  expect(await drawing(page)).toBe(was)
  expect(errors).toEqual([])
})

for (const theme of ['light', 'dark'] as const) {
  test(`in the simple UI Stop stands inside the plate of its line (${theme})`, async ({ page }) => {
    const errors = await tidying(page, 'simple', theme)
    // A wide page, where the line stands whole, and a narrow one, where its sentence has given way.
    for (const width of [1280, 640]) {
      await page.setViewportSize({ width, height: 720 })
      const plate = (await page.getByTestId('lean-said').boundingBox())!
      const stop = (await stopButton(page).boundingBox())!
      const clear = [stop.x - plate.x, stop.y - plate.y, plate.x + plate.width - stop.x - stop.width, plate.y + plate.height - stop.y - stop.height]
      for (const room of clear) expect(room, `${width} px wide: left, top, right, bottom ${clear.map(Math.round)}`).toBeGreaterThanOrEqual(1.5)
    }
    expect(errors).toEqual([])
  })
}

test('in the full UI the line of a plan stays one pop-up at the same press, beside what is said meanwhile', async ({ page }) => {
  const errors = await tidying(page, 'full')
  await run(page, 'arrange.tidyConnectors')
  const file = page.waitForEvent('download')
  await pressChord(page, 'Mod+S', 'windows')
  await file
  await expect(said(page, /^Downloaded /)).toBeVisible()
  await expect(said(page, TIDYING)).toHaveCount(1)
  await expect(stopButton(page)).toHaveCount(1)
  expect(errors).toEqual([])
})

for (const shell of ['full', 'simple'] as const) {
  test(`in the ${shell} UI the first Undo stops a plan and the second takes the last change back`, async ({ page }) => {
    const errors = await tidying(page, shell)
    await stopButton(page).click()
    await expect(said(page, TIDYING)).toHaveCount(0)
    const label = () => page.evaluate(() => window.__app.useDoc.getState().doc.nodes.oven3.label)
    await page.evaluate(() => window.__app.useDoc.getState().updateNodes(['oven3'], { label: 'Pay desk' }))

    await run(page, 'arrange.tidyConnectors')
    await expect(said(page, TIDYING)).toBeVisible()
    await pressChord(page, 'Mod+Z', 'windows')
    await expect(said(page, /^Stopped\. .+ again takes back the last change\.$/)).toBeVisible()
    await expect(stopButton(page)).toHaveCount(0)
    expect(await label()).toBe('Pay desk')

    await pressChord(page, 'Mod+Z', 'windows')
    await expect.poll(label).toBe('Oven 3')
    // What it said of the next Undo is so no more.
    await expect(said(page, /again takes back/)).toHaveCount(0, { timeout: 2_000 })
    expect(errors).toEqual([])
  })
}

for (const shell of ['full', 'simple'] as const) {
  test(`in the ${shell} UI leaving the drawing ends a plan, which is said in the new tab and again on coming back`, async ({ page }) => {
    const errors = await tidying(page, shell)
    const was = await drawing(page)
    const left = said(page, 'Tidying stopped when you left the drawing.')

    await run(page, 'tabs.new')
    await expect(left).toBeVisible()
    await expect(stopButton(page)).toHaveCount(0)
    // Read and gone, or covered by what is said next, before the person goes back.
    await page.evaluate(() => window.__app.runCommand('view.3d'))
    if (shell === 'full') await expect(left).toHaveCount(0, { timeout: 15_000 })

    await run(page, 'tabs.previous')
    await expect(left).toBeVisible()
    expect(await drawing(page)).toBe(was)
    expect(errors).toEqual([])
  })
}

test('closing the tab of a plan says that it ended when the drawing is opened again', async ({ page }) => {
  const errors = await tidying(page, 'simple')
  await stopButton(page).click()
  await run(page, 'tabs.new')
  await run(page, 'tabs.previous')
  await run(page, 'arrange.tidyConnectors')
  await expect(said(page, TIDYING)).toBeVisible()

  await run(page, 'tabs.close')
  await expect(stopButton(page)).toHaveCount(0)
  await run(page, 'file.reopenPrevious')
  await expect(said(page, 'Tidying stopped when you left the drawing.')).toBeVisible()
  expect(errors).toEqual([])
})
