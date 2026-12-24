import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { openApp, viewAtRest } from './helpers.ts'

/** The example of the kind Network that is drawn on two layers, as a person opens it from the browser of examples. */

const DIALOG = '.ex-dialog'
const NAME = 'An office network in layers'
const cardNames = (page: Page) => page.locator(`${DIALOG} .ex-card__name`).allTextContents()

/** The view mode, the layers from the top down, and where the camera stands beside the saved view of the whole. */
const stage = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    const { doc } = useDoc.getState()
    return {
      name: doc.name as string,
      mode: useUI.getState().viewMode as string,
      layers: [...doc.layers].reverse().map((layer) => layer.name as string),
      camera: bridge.camera?.getPose().position.map(Math.round),
      whole: (doc.views as Array<{ name: string; pose: { position: number[] } }>).find((view) => view.name === 'Overview')?.pose.position,
      shapes: Object.keys(doc.nodes).length,
    }
  })

test('the card “An office network in layers”, the second of the tab Network, opens its drawing in 3D by itself from a flat stage, on its saved view of the whole, with its two layers one over the other; the key 2 then shows the same drawing flat', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  expect((await stage(page)).mode).toBe('2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator(DIALOG).getByRole('tab', { name: 'Network', exact: true }).click()
  expect(await cardNames(page)).toEqual(['Bike stations on the network', NAME])
  await (await exampleCard(page, NAME)).click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(async () => (await stage(page)).name).toBe(NAME)
  await viewAtRest(page)

  const opened = await stage(page)
  expect(opened).toMatchObject({ mode: '3d', layers: ['Who shares a network', 'What is plugged into what'], shapes: 11 })
  expect(opened.camera).toEqual(opened.whole)

  await page.keyboard.press('2')
  await expect.poll(async () => (await stage(page)).mode).toBe('2d')
  await viewAtRest(page)
  expect(await stage(page)).toMatchObject({ name: NAME, shapes: 11 })
  expect(errors).toEqual([])
})
