import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, homeLoopCount, nodePosition, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * A loop follows its shapes, in the flat view of the testing example of one home ("Home") and three ends with a
 * loop from the home to each: a shape that is deleted takes its loops with it, one Undo brings shape and loops
 * back, and a shape that is dragged keeps them.
 */

const drawn = (page: Page, loops: number) => expect.poll(() => homeLoopCount(page)).toBe(loops)

async function deleteShape(page: Page, id: string): Promise<void> {
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y)
  await page.keyboard.press('Backspace')
}

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')

test('delete an end, the loop is gone; undo, it is back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'mode=2d&sample=loops')
  await viewAtRest(page)

  await test.step('an end that is deleted takes its loop, and Undo brings both back', async () => {
    await drawn(page, 3)
    await deleteShape(page, 'n_east')
    await drawn(page, 2)
    await undo(page)
    await drawn(page, 3)
  })

  await test.step('a new shape with the id of the deleted end wears no loop', async () => {
    await drawn(page, 3)
    await deleteShape(page, 'n_east')
    await drawn(page, 2)
    await page.evaluate(() => window.__app.useDoc.getState().addNode({ id: 'n_east', layerId: 'l_ground', x: 560, z: 0, label: 'East again' }))
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.nodes.n_east?.label)).toBe('East again')
    await viewAtRest(page)
    await drawn(page, 2)
    await undo(page)
    await undo(page)
    await drawn(page, 3)
  })

  await test.step('the home that is deleted takes all its loops, and one Undo brings them back', async () => {
    await drawn(page, 3)
    await deleteShape(page, 'n_home')
    await drawn(page, 0)
    await undo(page)
    await drawn(page, 3)
  })

  await test.step('an end that is dragged keeps its loop, and one Undo puts it back where it stood', async () => {
    await drawn(page, 3)
    const stood = await nodePosition(page, 'n_east')
    const grab = await shapeOnPage(page, 'n_east')
    await drag(page, grab, { x: grab.x + 60, y: grab.y + 90 })
    const moved = await nodePosition(page, 'n_east')
    expect(Math.hypot(moved.x - stood.x, moved.z - stood.z)).toBeGreaterThan(20)
    await drawn(page, 3)
    await undo(page)
    await expect.poll(async () => Math.hypot((await nodePosition(page, 'n_east')).x - stood.x, (await nodePosition(page, 'n_east')).z - stood.z)).toBeLessThan(0.01)
    await drawn(page, 3)
  })
})
