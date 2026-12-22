import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, pressIsOver, viewAtRest } from './helpers.ts'

/**
 * A column of layer names draws twelve names at the most. Under a column that leaves names out, one more plate
 * says how many more layers there are. A person opens "Layered system" in a window of 1280 x 720; the drawing then
 * gets twelve more layers on the storey of its lowest, fifteen in all, whose sheets lie over one another.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const LAYERS = 15

type Box = [left: number, top: number, right: number, bottom: number]

/** Puts every layer of the drawing on one storey, adds layers to it until there are fifteen, and fits the view. */
async function fifteenOnOneStorey(page: Page): Promise<void> {
  await page.evaluate((layers) => {
    const { useDoc, runCommand } = window.__app
    const doc = structuredClone(useDoc.getState().doc)
    for (let at = doc.layers.length; at < layers; at++) doc.layers.push({ ...doc.layers[0], id: `annex${at}`, name: `Annex ${at}` })
    doc.layers.forEach((layer: { beside?: boolean }, at: number) => {
      if (at > 0) layer.beside = true
    })
    useDoc.getState().setDocument(doc)
    runCommand('view.fit')
  }, LAYERS)
  await viewAtRest(page)
}

/** The plates of the stage that are drawn: the layer of each name tab, and of each plate that counts its words and its box on the page. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { scene, camera, gl } = window.__app.bridge.root
    const canvas = gl.domElement.getBoundingClientRect()
    const tabs: string[] = []
    const counts: { says: string; box: number[] }[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((o: any) => {
      if (o.name !== 'sheet-tab' && o.name !== 'sheet-more') return
      for (let up = o; up; up = up.parent) if (!up.visible) return
      if (o.name === 'sheet-tab') return void tabs.push(o.userData.layerId)
      o.updateWorldMatrix(true, false)
      const { width, height, says } = o.userData
      const corners = [
        [0, 0],
        [width, 0],
        [0, height],
        [width, height],
      ].map(([x, y]) => {
        const p = o.position.clone().set(x, y, 0).applyMatrix4(o.matrixWorld).project(camera)
        return [canvas.left + ((p.x + 1) / 2) * canvas.width, canvas.top + ((1 - p.y) / 2) * canvas.height]
      })
      const across = corners.map((corner) => corner[0])
      const down = corners.map((corner) => corner[1])
      counts.push({ says, box: [Math.min(...across), Math.min(...down), Math.max(...across), Math.max(...down)] })
    })
    return { tabs, counts }
  }) as Promise<{ tabs: string[]; counts: { says: string; box: Box }[] }>

/** What a press may change: the shapes that are selected, the layer in hand, and whether a menu stands open. */
const inHand = (page: Page) =>
  page.evaluate(() => {
    const { selection, activeLayerId } = window.__app.useUI.getState()
    return { selected: selection.nodeIds.length, layer: activeLayerId, menus: document.querySelectorAll('[role="menu"]').length }
  })

/** Selects one shape of the drawing, as a click on it would. */
const selectOne = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    useUI.setState({ selection: { nodeIds: [Object.keys(useDoc.getState().doc.nodes)[0]], edgeIds: [] } })
  })

async function clickAt(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.up()
  await pressIsOver(page)
}

test('a column of fifteen names draws twelve tabs and one plate that reads 3 more layers, whole in the window after a fit', async ({ page }) => {
  await openApp(page, 'sample=layered-system&mode=3d')
  await fifteenOnOneStorey(page)
  // The plates come with their font and the fit follows them: the count is read once it stands still.
  await expect.poll(async () => (await onStage(page)).counts.map((count) => count.says)).toEqual(['3 more layers'])
  await viewAtRest(page)
  const { tabs, counts } = await onStage(page)
  expect(new Set(tabs).size).toBe(12)
  expect(tabs).toHaveLength(12)
  const [left, top, right, bottom] = counts[0].box
  expect(left).toBeGreaterThanOrEqual(0)
  expect(top).toBeGreaterThanOrEqual(0)
  expect(right).toBeLessThanOrEqual(1280)
  expect(bottom).toBeLessThanOrEqual(720)
  // A plate, not a speck: as high on the page as a name can be read at.
  expect(bottom - top).toBeGreaterThanOrEqual(12)
})

test('a press on the plate that counts does what a press on the empty stage does: the selection goes, and the layer in hand stays', async ({ page }) => {
  await openApp(page, 'sample=layered-system&mode=3d')
  await fifteenOnOneStorey(page)
  await expect.poll(async () => (await onStage(page)).counts).toHaveLength(1)
  await viewAtRest(page)
  const before = await inHand(page)

  // On the empty stage, a little outside the plate at its left: what a press there does is the measure.
  const [left, top, right, bottom] = (await onStage(page)).counts[0].box
  await selectOne(page)
  await clickAt(page, left - 12, (top + bottom) / 2)
  const onEmpty = await inHand(page)
  expect(onEmpty).toEqual({ selected: 0, layer: before.layer, menus: 0 })

  // On the plate itself, at its middle and near its upper edge, where the name above it is a few pixels away.
  for (const y of [(top + bottom) / 2, top + 2]) {
    await selectOne(page)
    await clickAt(page, (left + right) / 2, y)
    expect(await inHand(page)).toEqual(onEmpty)
  }
  expect((await onStage(page)).tabs).toHaveLength(12)
})
