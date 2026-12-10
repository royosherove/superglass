import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, ui } from './helpers.ts'

/**
 * A person who clicks a layer's tab and presses Backspace expects that layer to be deleted. A layer taken in
 * hand by a click on its tab (on the stage) or on its row (the Layers pane) goes with Backspace or Delete, as
 * "Delete layer" takes it; after a click anywhere else the key takes no layer (src/ui/layers/keyTakes.ts).
 */

const SAMPLE = 'sample=agent-platform-2027'

interface LayerSeen {
  id: string
  name: string
  shapes: string[]
}

/** What the walk reads of the open diagram. */
interface OnDrawing {
  layers: { id: string; name: string }[]
  nodes: Record<string, { id: string; layerId: string }>
}

const layersSeen = (page: Page): Promise<LayerSeen[]> =>
  page.evaluate(() => {
    const doc: OnDrawing = window.__app.useDoc.getState().doc
    return doc.layers.map((l) => ({ id: l.id, name: l.name, shapes: Object.values(doc.nodes).filter((n) => n.layerId === l.id).map((n) => n.id) }))
  })

const said = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().toasts.map((t: { message: string }) => t.message))

const selected = (page: Page) => ui<{ nodeIds: string[]; edgeIds: string[] }>(page, 'selection')

/** The middle of a layer's name tab on the page, read from the scene (as e2e/layer-tags.spec.ts reads the tags). */
const tabOnPage = (page: Page, layerId: string): Promise<{ x: number; y: number } | null> =>
  page.evaluate((id) => {
    const { scene, camera, gl } = window.__app.bridge.root
    const box = gl.domElement.getBoundingClientRect()
    let at: { x: number; y: number } | null = null
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((o: any) => {
      if (o.name !== 'sheet-tab' || o.userData.layerId !== id) return
      for (let up = o; up; up = up.parent) if (!up.visible) return
      o.updateWorldMatrix(true, false)
      const p = o.position.clone().set(o.userData.width / 2, o.userData.height / 2, 0).applyMatrix4(o.matrixWorld).project(camera)
      at = { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    })
    return at
  }, layerId)

/** A layer that holds shapes and is not the one in hand when the app opens: the one the walk deletes. */
async function layerToTake(page: Page): Promise<LayerSeen> {
  const active = await ui<string>(page, 'activeLayerId')
  const layer = (await layersSeen(page)).findLast((l) => l.id !== active && l.shapes.length > 0)
  expect(layer, 'a layer with shapes that is not the active one').toBeDefined()
  return layer!
}

async function clickTab(page: Page, layer: LayerSeen): Promise<void> {
  await expect.poll(() => tabOnPage(page, layer.id), { message: `the tab of ${layer.name} on the stage` }).not.toBeNull()
  const tab = (await tabOnPage(page, layer.id))!
  await page.mouse.click(tab.x, tab.y)
  await expect.poll(() => ui<string>(page, 'activeLayerId')).toBe(layer.id)
}

async function clickRow(page: Page, layer: LayerSeen): Promise<void> {
  const name = page.locator(`[data-layer-row="${layer.id}"] .layers__name`).first()
  await name.scrollIntoViewIfNeeded()
  await name.click()
  await expect.poll(() => ui<string>(page, 'activeLayerId')).toBe(layer.id)
}

/** The layer is gone with its shapes and the app says how many went; one Undo brings all of it back. */
async function goesAndComesBack(page: Page, layer: LayerSeen, key: 'Backspace' | 'Delete'): Promise<void> {
  const before = await layersSeen(page)
  await page.keyboard.press(key)
  await expect.poll(async () => (await layersSeen(page)).map((l) => l.id)).toEqual(before.filter((l) => l.id !== layer.id).map((l) => l.id))
  const count = layer.shapes.length
  expect((await said(page)).at(-1)).toContain(`Deleted layer “${layer.name}” with ${count} ${count === 1 ? 'shape' : 'shapes'}.`)
  expect((await said(page)).at(-1)).toContain('bring it back.')
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => layersSeen(page)).toEqual(before)
}

test('in 3D a click on a layer’s tab, then Backspace, deletes the layer; Undo brings it back with its shapes', async ({ page }) => {
  const errors = await openApp(page, `${SAMPLE}&mode=3d`)
  const layer = await layerToTake(page)
  await clickTab(page, layer)
  await goesAndComesBack(page, layer, 'Backspace')
  expect(errors).toEqual([])
})

for (const mode of ['2d', '3d']) {
  test(`in ${mode} a click on a layer’s row in the Layers pane, then Delete, deletes the layer; Undo brings it back`, async ({ page }) => {
    const errors = await openApp(page, `${SAMPLE}&mode=${mode}`)
    const layer = await layerToTake(page)
    await clickRow(page, layer)
    await goesAndComesBack(page, layer, 'Delete')
    expect(errors).toEqual([])
  })
}

test('after a click on a shape the key deletes the shape and never the layer whose row was clicked before', { tag: '@smoke' }, async ({ page }) => {
  // Flat, where a shape is under the pointer wherever its layer stands in the stack.
  const errors = await openApp(page, `${SAMPLE}&mode=2d`)
  const layer = await layerToTake(page)
  const before = await layersSeen(page)
  await clickRow(page, layer)
  const shape = await shapeOnPage(page, layer.shapes[0])
  await page.mouse.click(shape.x, shape.y)
  await expect.poll(async () => (await selected(page)).nodeIds).toEqual([layer.shapes[0]])
  await page.keyboard.press('Backspace')
  await expect.poll(async () => (await layersSeen(page)).find((l) => l.id === layer.id)?.shapes).toEqual(layer.shapes.slice(1))
  // The shape is gone and nothing is selected: a second press takes nothing, the layer least of all.
  await page.keyboard.press('Backspace')
  await page.waitForTimeout(300)
  expect((await layersSeen(page)).map((l) => l.id)).toEqual(before.map((l) => l.id))
  expect(errors).toEqual([])
})

test('a layer that was not clicked is never taken: Backspace with nothing selected leaves every layer', async ({ page }) => {
  const errors = await openApp(page, `${SAMPLE}&mode=3d`)
  const before = await layersSeen(page)
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Delete')
  await page.waitForTimeout(300)
  expect(await layersSeen(page)).toEqual(before)
  expect(await said(page)).toEqual([])
  expect(errors).toEqual([])
})

for (const [what, key] of [
  ['the chord of Story', 'Shift+2'],
  ['an arrow', 'ArrowRight'],
] as const) {
  test(`a layer in hand ends at any other key: after ${what}, Backspace leaves every layer`, async ({ page }) => {
    const errors = await openApp(page, `${SAMPLE}&mode=3d`)
    const layer = await layerToTake(page)
    await clickTab(page, layer)
    const before = await layersSeen(page)
    await page.keyboard.press(key)
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(300)
    expect(await layersSeen(page)).toEqual(before)
    expect(await said(page)).toEqual([])
    expect(errors).toEqual([])
  })
}

test('a lone Shift and the wheel leave the layer in hand: Backspace still deletes it', async ({ page }) => {
  const errors = await openApp(page, `${SAMPLE}&mode=3d`)
  const layer = await layerToTake(page)
  await clickTab(page, layer)
  await page.keyboard.press('Shift')
  await page.mouse.wheel(0, -240)
  await goesAndComesBack(page, layer, 'Backspace')
  expect(errors).toEqual([])
})

/**
 * With the keyboard inside the list of layers the two keys take the layer of the row the keyboard is on, with
 * the care they take on the stage: what is selected goes first, and a locked layer stays and says why.
 */

/** Where the keyboard is: the row it is on when it is in the list of layers, else the name of the control that has it. */
const keyboardOn = (page: Page): Promise<{ row: string | null; control: string }> =>
  page.evaluate(() => {
    const el = document.activeElement
    const inList = el?.classList.contains('layers__list') === true
    return { row: inList ? el.getAttribute('aria-activedescendant') : null, control: el?.getAttribute('aria-label') ?? '' }
  })

/** One press of a key that moves the keyboard, with the frame the app takes to move it (F6 moves it a frame after the press). */
async function pressToMove(page: Page, key: 'F6' | 'Tab'): Promise<void> {
  const from = await page.evaluateHandle(() => document.activeElement)
  await page.keyboard.press(key)
  await page.waitForFunction((was) => document.activeElement !== was, from)
}

/** The keyboard goes into the list as a person brings it there: F6 to the pane's first button, then Tab. */
async function keyboardIntoList(page: Page, layer: LayerSeen): Promise<void> {
  const firstButton = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'layer.addAbove')!.title)
  for (let press = 0; press < 9 && !(await keyboardOn(page)).control.startsWith(firstButton); press++) await pressToMove(page, 'F6')
  for (let press = 0; press < 6 && (await keyboardOn(page)).row === null; press++) await pressToMove(page, 'Tab')
  expect((await keyboardOn(page)).row, `the keyboard on the row of ${layer.name}`).toContain(layer.id)
}

test('with the keyboard inside the list of layers, Delete leaves a locked layer with its shapes and says why', async ({ page }) => {
  const errors = await openApp(page, `${SAMPLE}&mode=3d`)
  const layer = await layerToTake(page)
  await page.locator(`[data-layer-row="${layer.id}"] .layers__lock`).first().click()
  await clickRow(page, layer)
  await keyboardIntoList(page, layer)
  const before = await layersSeen(page)
  await page.keyboard.press('Delete')
  await expect.poll(() => said(page)).toEqual([`${layer.name} is locked: unlock it to delete it.`])
  expect(await layersSeen(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('with the keyboard inside the list of layers and a shape selected, Delete deletes the shape and leaves the row’s layer', async ({ page }) => {
  // Flat, where a shape is under the pointer wherever its layer stands in the stack.
  const errors = await openApp(page, `${SAMPLE}&mode=2d`)
  const layer = await layerToTake(page)
  const before = await layersSeen(page)
  const shape = await shapeOnPage(page, layer.shapes[0])
  await page.mouse.click(shape.x, shape.y)
  await expect.poll(async () => (await selected(page)).nodeIds).toEqual([layer.shapes[0]])
  await clickRow(page, layer)
  await keyboardIntoList(page, layer)
  expect((await selected(page)).nodeIds, 'the shape is still selected when the key is pressed').toEqual([layer.shapes[0]])
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await layersSeen(page)).find((l) => l.id === layer.id)?.shapes).toEqual(layer.shapes.slice(1))
  expect((await layersSeen(page)).map((l) => l.id)).toEqual(before.map((l) => l.id))
  expect(errors).toEqual([])
})
