import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, layerCount, openApp, viewAtRest } from './helpers.ts'

/**
 * A duplicated layer brings the loops between its shapes: on the testing example of two rows with one loop on
 * its one layer, in the 3D view, Duplicate layer is run from the list of commands. What is read is what the
 * stage draws.
 */

/** The count of loops that the stage draws, once it stands still at this figure. */
const loopsDrawn = (page: Page, count: number) => expect.poll(() => homeLoopCount(page)).toBe(count)

/** How many shapes stand on each layer, from the lowest layer up. */
const shapesByLayer = (page: Page): Promise<number[]> =>
  page.evaluate(() => {
    const { layers, nodes } = window.__app.useDoc.getState().doc as { layers: { id: string }[]; nodes: Record<string, { layerId: string }> }
    return layers.map((layer) => Object.values(nodes).filter((shape) => shape.layerId === layer.id).length)
  })

/** Runs a command from the list of commands by its title, as a person types it: the title is read from the command. */
async function runFromList(page: Page, id: string): Promise<void> {
  const title = await page.evaluate((command) => window.__app.allCommands().find((one: { id: string }) => one.id === command)!.title as string, id)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(title)
  await page.keyboard.press('Enter')
}

test('Duplicate layer from the list of commands: the copy one storey up has the loop of its shapes, and one Undo takes it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=3d&sample=loops-two-flows')
  await viewAtRest(page)
  await loopsDrawn(page, 1)
  expect(await shapesByLayer(page)).toEqual([6])

  await runFromList(page, 'layer.duplicate')
  await expect.poll(() => layerCount(page), { message: 'the copy of the layer arrives' }).toBe(2)
  expect(await shapesByLayer(page)).toEqual([6, 6])
  await viewAtRest(page)
  await loopsDrawn(page, 2)
  await page.screenshot({ path: test.info().outputPath('duplicated-layer.png') })

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => layerCount(page), { message: 'one Undo takes the layer' }).toBe(1)
  expect(await shapesByLayer(page)).toEqual([6])
  await loopsDrawn(page, 1)
  expect(errors).toEqual([])
})
