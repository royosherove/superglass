import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * A loop comes with its two shapes into a copy: on the testing example of two rows with one loop, from "Pack" to
 * "Inspect", the two are copied and pasted, then duplicated, by the keys; and a zone that is laid round the two
 * and selected alone is copied and pasted with them and with their loop. What is read is what the stage draws.
 */

/** The count of loops that the stage draws, once it stands still at this figure. */
const loopsDrawn = (page: Page, count: number) => expect.poll(() => homeLoopCount(page)).toBe(count)

/** The shapes of the drawing by their names, zones among them. */
const names = (page: Page): Promise<string[]> => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes).map((shape) => (shape as { label: string }).label))

/** Where a place of the ground is on the page. */
const onPage = (page: Page, x: number, z: number): Promise<{ x: number; y: number }> =>
  page.evaluate(
    ([wx, wz]) => {
      const { root } = window.__app.bridge
      const camera = root!.camera
      camera.updateMatrixWorld()
      const stage = root!.gl.domElement.getBoundingClientRect()
      const seen = camera.position.clone().set(wx, 0, wz).project(camera)
      return { x: Math.round(stage.left + ((seen.x + 1) / 2) * stage.width), y: Math.round(stage.top + ((1 - seen.y) / 2) * stage.height) }
    },
    [x, z],
  )

test('two shapes with a loop between them are copied and pasted, then duplicated: each copy has its loop, and one Undo takes the last', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=loops-two-flows')
  await viewAtRest(page)
  await loopsDrawn(page, 1)

  const pack = await shapeOnPage(page, 'n_pack')
  await page.mouse.click(pack.x, pack.y)
  const inspect = await shapeOnPage(page, 'n_inspect')
  await page.keyboard.down('Shift')
  await page.mouse.click(inspect.x, inspect.y)
  await page.keyboard.up('Shift')
  expect((await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds.sort()).toEqual(['n_inspect', 'n_pack'])

  await page.keyboard.press('ControlOrMeta+c')
  await page.keyboard.press('ControlOrMeta+v')
  await expect.poll(async () => (await names(page)).length, { message: 'the two copies arrive' }).toBe(8)
  await viewAtRest(page)
  await loopsDrawn(page, 2)
  await page.screenshot({ path: test.info().outputPath('pasted-pair.png') })

  // The copies are the selection: the key duplicates them, with their loop.
  await page.keyboard.press('ControlOrMeta+d')
  await expect.poll(async () => (await names(page)).length).toBe(10)
  await loopsDrawn(page, 3)

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await names(page)).length, { message: 'one Undo takes the last copies' }).toBe(8)
  await loopsDrawn(page, 2)
  expect(errors).toEqual([])
})

test('a zone that is selected alone, with two shapes on it and their loop, is copied and pasted: the copy of the zone stands with its two shapes and their loop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=loops-two-flows')
  const zone = await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { n_pack: pack, n_inspect: inspect } = useDoc.getState().doc.nodes as Record<string, { position: { x: number; z: number }; size: { width: number; depth: number } }>
    const size = { width: pack.size.width + 140, depth: inspect.position.z - pack.position.z + pack.size.depth + 140 }
    const at = { x: pack.position.x, z: (pack.position.z + inspect.position.z) / 2 }
    const id = useDoc.getState().addNode({ layerId: useUI.getState().activeLayerId, kind: 'zone', ...at, label: 'Bench', size }) as string
    window.__app.runCommand('view.fit')
    return { id, ...at, ...size }
  })
  await viewAtRest(page)
  await loopsDrawn(page, 1)

  // A zone is taken by its edge: its left edge, half-way between its two shapes, where no line crosses it.
  const edge = await onPage(page, zone.x - zone.width / 2 + 4, zone.z)
  await page.mouse.move(edge.x - 40, edge.y - 30, { steps: 3 })
  await page.mouse.move(edge.x, edge.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds, { message: 'the zone is selected alone' }).toEqual([zone.id])

  await page.keyboard.press('ControlOrMeta+c')
  await page.keyboard.press('ControlOrMeta+v')
  await expect.poll(async () => (await names(page)).length, { message: 'the zone arrives with its two shapes' }).toBe(10)
  expect((await names(page)).slice(7).sort()).toEqual(['Bench', 'Inspect', 'Pack'])
  await viewAtRest(page)
  await loopsDrawn(page, 2)
  await page.screenshot({ path: test.info().outputPath('copied-zone.png') })

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await names(page)).length, { message: 'one Undo takes the zone, its shapes and their loop' }).toBe(7)
  await loopsDrawn(page, 1)
  expect(errors).toEqual([])
})
