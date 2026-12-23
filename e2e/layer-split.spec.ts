import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { nameAtRest, names } from './layerNameOnStage.ts'

/**
 * "Split layer", with a real pointer on "Layered system" (bottom to top Data, Services and Experience) in a
 * window of 1280 x 720: the selected shapes of a layer go to a new layer beside it at the same height, each of
 * the two on a sheet of its own; the new half moves alone by its name; "Merge down" is the way back.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=layered-system&mode=3d'

/** What the drawing and the window know: the layers with their shapes, the place of each shape, Undo, the layer in hand and the selection. */
const drawn = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { doc, past } = useDoc.getState()
    const shapes = Object.values(doc.nodes) as Array<{ id: string; layerId: string; position: { x: number; z: number } }>
    const layers = doc.layers as Array<{ id: string; name: string }>
    return {
      layers: layers.map((layer) => ({ name: layer.name, shapes: shapes.filter((shape) => shape.layerId === layer.id).map((shape) => shape.id).sort() })),
      places: Object.fromEntries(shapes.map((shape) => [shape.id, { x: shape.position.x, z: shape.position.z }])),
      undo: past.length as number,
      drawing: JSON.stringify(doc),
      inHand: layers.find((layer) => layer.id === useUI.getState().activeLayerId)?.name,
      selected: [...useUI.getState().selection.nodeIds].sort() as string[],
    }
  })

/** Selects the three shapes of Services that stand furthest west, and answers their ids. */
const selectThreeOfServices = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { doc } = useDoc.getState()
    const services = doc.layers.find((layer: { name: string }) => layer.name === 'Services')
    const onIt = (Object.values(doc.nodes) as Array<{ id: string; layerId: string; position: { x: number } }>).filter((shape) => shape.layerId === services.id)
    const ids = onIt.sort((a, b) => a.position.x - b.position.x).slice(0, 3).map((shape) => shape.id)
    useUI.getState().select({ nodeIds: ids, edgeIds: [] })
    return ids.sort()
  }) as Promise<string[]>

/** Selects the shapes of Services that stand in its north row, and answers their ids. */
const selectNorthRowOfServices = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { doc } = useDoc.getState()
    const services = doc.layers.find((layer: { name: string }) => layer.name === 'Services')
    const onIt = (Object.values(doc.nodes) as Array<{ id: string; layerId: string; position: { z: number } }>).filter((shape) => shape.layerId === services.id)
    const north = Math.min(...onIt.map((shape) => shape.position.z))
    const ids = onIt.filter((shape) => shape.position.z === north).map((shape) => shape.id)
    useUI.getState().select({ nodeIds: ids, edgeIds: [] })
    return ids.sort()
  }) as Promise<string[]>

/** The ground that the box of the sheet of each layer covers, by the layer's name, for the layers that keep a box. */
const keptSheets = (page: Page) =>
  page.evaluate(() => {
    const layers = window.__app.useDoc.getState().doc.layers as Array<{ name: string; sheetX?: number; sheetZ?: number; sheetWidth?: number; sheetDepth?: number }>
    return Object.fromEntries(
      layers
        .filter((layer) => layer.sheetWidth !== undefined)
        .map((layer) => [layer.name, { west: layer.sheetX! - layer.sheetWidth! / 2, east: layer.sheetX! + layer.sheetWidth! / 2, north: layer.sheetZ! - layer.sheetDepth! / 2, south: layer.sheetZ! + layer.sheetDepth! / 2 }]),
    )
  }) as Promise<Record<string, { west: number; east: number; north: number; south: number }>>

/** How high the sheet of each layer lies on the stage, by the layer's name, as the stage has drawn it. */
const sheetHeights = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const layerNames: Record<string, string> = Object.fromEntries(useDoc.getState().doc.layers.map((l: { id: string; name: string }) => [l.id, l.name]))
    const found: Record<string, number> = {}
    // oxlint-disable-next-line typescript/no-explicit-any
    bridge.root.scene.traverse((o: any) => {
      const fill = o.name === 'layer-sheet' && o.getObjectByName('sheet-fill')
      if (fill) found[layerNames[o.userData.layerId]] = Math.round(fill.getWorldPosition(fill.position.clone()).y)
    })
    return found
  }) as Promise<Record<string, number>>

/** The rows of the Layers panel from the top: the name of each and the part of a bracket that it bears, if any. */
const panelRows = (page: Page) =>
  page.locator('.layers__list [data-layer-row]').evaluateAll((rows) =>
    rows.map((row) => [row.querySelector('.layers__name')?.textContent ?? '', row.querySelector<HTMLElement>('.layers__floor')?.dataset.floor ?? null]),
  )

const rowOf = (page: Page, layer: string) => page.locator('.layers__list [data-layer-row]').filter({ has: page.getByText(layer, { exact: true }) })

/** A click of the other button on a name of the stage, held as long as a hand holds it. */
async function rightClick(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.move(at.x - 4, at.y, { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 2 })
  await page.waitForTimeout(200)
  await page.mouse.down({ button: 'right' })
  await page.waitForTimeout(90)
  await page.mouse.up({ button: 'right' })
}

test('three selected shapes go to a new layer beside theirs by the menu of its name; the half moves alone; Merge down is the way back', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const before = await drawn(page)
  const went = await selectThreeOfServices(page)
  const stayed = before.layers[1].shapes.filter((id) => !went.includes(id))
  expect(stayed.length).toBeGreaterThan(0)

  await rightClick(page, await nameAtRest(page, 'Services'))
  const row = page.getByRole('menu', { name: 'Layer menu' }).getByRole('menuitem', { name: /^Split layer/ })
  await expect(row).toContainText('3 selected shapes go to a new layer beside this one')
  await row.click()

  await expect(page.getByText(/^Moved 3 shapes to the new layer “Services 2” beside “Services”\. .+ takes it back\.$/)).toBeVisible()
  const split = await drawn(page)
  expect(split.layers).toEqual([before.layers[0], { name: 'Services', shapes: stayed }, { name: 'Services 2', shapes: went }, before.layers[2]])
  expect([split.undo, split.inHand, split.selected, split.places]).toEqual([before.undo + 1, 'Services 2', went, before.places])

  // Two names at one height, each drawn, and they do not stand in one place.
  await expect.poll(async () => Object.keys(await names(page)).sort()).toEqual(['Data', 'Experience', 'Services', 'Services 2'])
  await viewAtRest(page)
  const heights = await sheetHeights(page)
  expect(heights['Services 2']).toBe(heights.Services)
  expect(new Set(Object.values(heights)).size).toBe(3)
  const tags = await names(page)
  expect(Math.hypot(tags.Services.x - tags['Services 2'].x, tags.Services.y - tags['Services 2'].y)).toBeGreaterThan(24)
  // The bracket joins the two rows of the storey in the panel, and no other row.
  expect(await panelRows(page)).toEqual([
    ['Experience', null],
    ['Services 2', 'first'],
    ['Services', 'last'],
    ['Data', null],
  ])

  // The new half moves alone by its name.
  const at = await nameAtRest(page, 'Services 2')
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(at.x - 150, at.y + 30, { steps: 6 })
  await page.mouse.up()
  const moved = await drawn(page)
  const by = (id: string) => ({ x: moved.places[id].x - split.places[id].x, z: moved.places[id].z - split.places[id].z })
  expect(Math.hypot(by(went[0]).x, by(went[0]).z)).toBeGreaterThan(0)
  expect(went.map(by)).toEqual(went.map(() => by(went[0])))
  expect(Object.keys(moved.places).filter((id) => !went.includes(id)).map(by)).toEqual(Object.keys(moved.places).filter((id) => !went.includes(id)).map(() => ({ x: 0, z: 0 })))

  // Merge down on the new half, from its row: one layer again, with every shape.
  await rowOf(page, 'Services 2').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /^Merge down/ }).click()
  await expect(page.getByText(/^Merged “Services 2” into “Services”\./)).toBeVisible()
  const merged = await drawn(page)
  expect(merged.layers).toEqual(before.layers)
  expect((await panelRows(page)).map(([, part]) => part)).toEqual([null, null, null])
  expect(errors).toEqual([])
})

test('Split layer and then Merge down, with nothing moved between, give the drawing as it was', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const before = await drawn(page)
  for (const select of [true, false]) {
    if (select) await selectThreeOfServices(page)
    else await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] }))
    await rowOf(page, 'Services').click({ button: 'right' })
    await page.getByRole('menuitem', { name: /^Split layer/ }).click()
    await expect.poll(async () => (await drawn(page)).layers.map((layer) => layer.name)).toEqual(['Data', 'Services', 'Services 2', 'Experience'])
    expect((await drawn(page)).drawing).not.toBe(before.drawing)

    await rowOf(page, 'Services 2').click({ button: 'right' })
    await page.getByRole('menuitem', { name: /^Merge down/ }).click()
    await expect.poll(async () => (await drawn(page)).layers).toEqual(before.layers)
    expect((await drawn(page)).drawing).toBe(before.drawing)
  }
  expect(errors).toEqual([])
})

test('the north row of Services, split off, lies on a sheet beside the sheet of Services with clear ground between; Merge down gives the drawing as it was', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const before = await drawn(page)
  const went = await selectNorthRowOfServices(page)
  expect(went.length).toBeGreaterThan(0)
  expect(went.length).toBeLessThan(before.layers[1].shapes.length)

  await rowOf(page, 'Services').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /^Split layer/ }).click()
  await expect.poll(async () => (await drawn(page)).layers.map((layer) => layer.name)).toEqual(['Data', 'Services', 'Services 2', 'Experience'])
  const split = await drawn(page)
  expect([split.layers[2].shapes, split.places]).toEqual([went, before.places])

  // The half lies north of Services, and no place of the ground is on both sheets.
  const sheets = await keptSheets(page)
  expect(Object.keys(sheets).sort()).toEqual(['Services', 'Services 2'])
  expect(sheets.Services.north - sheets['Services 2'].south).toBeGreaterThan(0)

  await rowOf(page, 'Services 2').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /^Merge down/ }).click()
  await expect.poll(async () => (await drawn(page)).layers).toEqual(before.layers)
  expect((await drawn(page)).drawing).toBe(before.drawing)
  expect(errors).toEqual([])
})

test('with nothing selected the row of a layer adds an empty layer beside it, and one Undo takes the split back whole', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const before = await drawn(page)
  expect(before.selected).toEqual([])

  await rowOf(page, 'Services').click({ button: 'right' })
  const row = page.getByRole('menuitem', { name: /^Split layer/ })
  await expect(row).toContainText('Adds an empty layer beside this one')
  await row.click()
  await expect(page.getByText(/^Added the empty layer “Services 2” beside “Services”\./)).toBeVisible()

  const split = await drawn(page)
  expect(split.layers).toEqual([before.layers[0], before.layers[1], { name: 'Services 2', shapes: [] }, before.layers[2]])
  expect([split.undo, split.inHand, split.places]).toEqual([before.undo + 1, 'Services 2', before.places])
  await expect.poll(async () => Object.keys(await names(page)).sort()).toEqual(['Data', 'Experience', 'Services', 'Services 2'])
  await viewAtRest(page)
  const heights = await sheetHeights(page)
  expect(heights['Services 2']).toBe(heights.Services)
  const tags = await names(page)
  expect(Math.hypot(tags.Services.x - tags['Services 2'].x, tags.Services.y - tags['Services 2'].y)).toBeGreaterThan(24)

  await page.evaluate(() => window.__app.runCommand('edit.undo'))
  const undone = await drawn(page)
  expect([undone.drawing, undone.undo]).toEqual([before.drawing, before.undo])
  expect(await panelRows(page)).toHaveLength(3)
  expect(errors).toEqual([])
})
