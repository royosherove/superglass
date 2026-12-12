import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, homeLoopPoint, homeLoopReach, nodeCount, openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * A loop between two shapes on different layers, in the flat view of the example "Every shape": its layers
 * "Shapes" and "Upper" lie on one another, and "Directly above" of Upper stands at the very place of "Rounded box"
 * of Shapes. What is read is what the stage draws and which loop is picked.
 */

/** How many loops the stage draws, once the count stands still. */
async function drawn(page: Page, loops: number): Promise<void> {
  await expect.poll(() => homeLoopCount(page)).toBe(loops)
  await viewAtRest(page)
  expect(await homeLoopCount(page)).toBe(loops)
}
const picked = (page: Page) => ui<string | null>(page, 'pickedHomeLoopId')
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)
const statusLine = (page: Page) => page.locator('.chrome-status__hint')
const deleteKey = process.platform === 'darwin' ? '⌫' : 'Backspace'
/** The eye of the layer Upper in the list of layers: a click hides the layer, the next shows it. */
const eyeOfUpper = (page: Page) => page.getByRole('grid', { name: 'Layers, top layer first' }).getByRole('row', { name: /^Upper/ }).getByRole('button', { name: /^(Hide|Show) layer/ })

async function clickShape(page: Page, id: string): Promise<void> {
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y)
}

/** Opens the list of commands with its key, types the word and runs the row that leads. */
async function addALoop(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type('loop')
  await expect(page.getByRole('listbox', { name: 'Commands' }).getByRole('option').first()).toHaveAttribute('data-command', 'insert.homeLoop')
  await page.keyboard.press('Enter')
}

async function everyShape(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'sample=kitchen&mode=2d')
  await viewAtRest(page)
  await drawn(page, 0)
}

test('a loop between two shapes of two layers that stand apart is made, drawn and picked as any loop, and it goes while one of its layers is hidden', async ({ page }) => {
  await everyShape(page)

  await test.step('"Diamond" of Shapes, then Shift and "Directly above" of Upper, and "Add a loop": the loop is drawn and picked', async () => {
    await clickShape(page, 'n_diamond')
    await page.keyboard.down('Shift')
    await clickShape(page, 'n_up1')
    await page.keyboard.up('Shift')
    await expect.poll(() => selected(page)).toEqual(['n_diamond', 'n_up1'])
    await addALoop(page)
    await drawn(page, 1)
    expect(await picked(page)).not.toBeNull()
    await expect(statusLine(page)).toHaveText(`Loop from "Diamond" to "Directly above". Press ${deleteKey} to remove it.`)
  })

  await test.step('with the layer Upper hidden no loop is drawn and none is picked; shown again, the loop is back', async () => {
    await eyeOfUpper(page).click()
    await drawn(page, 0)
    expect(await picked(page)).toBeNull()
    await eyeOfUpper(page).click()
    await drawn(page, 1)
  })

  await test.step('Undo takes the loop away', async () => {
    // The eye's two clicks are steps of their own: the third Undo is the loop's.
    for (const loops of [0, 1, 0]) {
      await page.keyboard.press('ControlOrMeta+z')
      await drawn(page, loops)
    }
    expect(await picked(page)).toBeNull()
  })
})

test('a loop between a shape and the shape of another layer that lies over it is made and shows beside the two: a click on its line picks it and Backspace removes it', async ({ page }) => {
  await everyShape(page)
  const shapes = await nodeCount(page)
  let loop: string | null = null

  await test.step('"Directly above", "Add a loop", the name of "Rounded box" and Enter: the loop is made and picked, and no sentence refuses it', async () => {
    await clickShape(page, 'n_up1')
    await expect.poll(() => selected(page)).toEqual(['n_up1'])
    await addALoop(page)
    await expect(page.getByRole('combobox', { name: 'Type the name of the shape the loop goes to' })).toBeFocused()
    await page.keyboard.type('Rounded')
    await page.keyboard.press('Enter')
    await drawn(page, 1)
    loop = await picked(page)
    expect(loop).not.toBeNull()
    await expect(statusLine(page)).toHaveText(`Loop from "Directly above" to "Rounded box". Press ${deleteKey} to remove it.`)
    await expect(page.getByText('No room for a loop', { exact: false })).toHaveCount(0)
  })

  await test.step('its line shows beside the two shapes: a point of it lies outside their outline on the page', async () => {
    const reach = await homeLoopReach(page, loop!)
    expect(reach).not.toBeNull()
    expect(reach!.width).toBeGreaterThan(20)
    expect(reach!.depth).toBeGreaterThan(20)
    const at = await homeLoopPoint(page, loop!)
    expect(at).not.toBeNull()
    // The two shapes are 160 wide and 80 deep at one place. How far "Diamond" stands from them, on the page and in the diagram, gives the size of a unit on the page.
    const [middle, other] = [await shapeOnPage(page, 'n_up1'), await shapeOnPage(page, 'n_diamond')]
    const apart = await page.evaluate(() => {
      const { n_up1, n_diamond } = window.__app.useDoc.getState().doc.nodes as Record<string, { position: { x: number; z: number } }>
      return Math.hypot(n_diamond.position.x - n_up1.position.x, n_diamond.position.z - n_up1.position.z)
    })
    const unit = Math.hypot(other.x - middle.x, other.y - middle.y) / apart
    expect(unit).toBeGreaterThan(0)
    const outside = Math.abs(at!.x - middle.x) > 80 * unit || Math.abs(at!.y - middle.y) > 40 * unit
    expect(outside).toBe(true)
  })

  await test.step('Escape lets the loop go; a click on its line picks it again', async () => {
    await page.keyboard.press('Escape')
    await expect.poll(() => picked(page)).toBeNull()
    const at = await homeLoopPoint(page, loop!)
    await page.mouse.click(at!.x, at!.y)
    await expect.poll(() => picked(page)).toBe(loop)
  })

  await test.step('Backspace removes the loop and keeps every shape', async () => {
    await page.keyboard.press('Backspace')
    await drawn(page, 0)
    expect(await picked(page)).toBeNull()
    expect(await nodeCount(page)).toBe(shapes)
  })
})
