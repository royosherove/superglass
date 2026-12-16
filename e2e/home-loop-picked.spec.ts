import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, homeLoopCount, homeLoopPoint, homeLoopTravellers, nodeCount, nodePosition, openApp, ui, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * A loop is picked by a click on its line, in the flat view: Backspace removes the picked loop and keeps both its
 * shapes, Undo brings it back, Escape lets it go. What is read is what the stage draws and which loop is picked.
 */

const drawn = (page: Page, loops: number) => expect.poll(() => homeLoopCount(page)).toBe(loops)
const picked = (page: Page, id: string | null) => expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(id)
const selected = (page: Page) =>
  page.evaluate(() => {
    const { nodeIds, edgeIds } = window.__app.useUI.getState().selection
    return nodeIds.length + edgeIds.length
  })

/** A point of the loop's drawn line on the page. */
async function onLine(page: Page, id: string): Promise<{ x: number; y: number }> {
  const at = await homeLoopPoint(page, id)
  expect(at).not.toBeNull()
  return at!
}

async function clickLine(page: Page, id: string): Promise<void> {
  const at = await onLine(page, id)
  await page.mouse.click(at.x, at.y)
}

test('click a loop, Backspace removes it and keeps its shapes, undo brings it back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'mode=2d&sample=loops')
  await viewAtRest(page)
  const deleteKey = process.platform === 'darwin' ? '⌫' : 'Backspace'

  await test.step('a click on its line picks the loop, and the status line says it by its two shapes', async () => {
    await drawn(page, 3)
    await picked(page, null)
    await clickLine(page, 'h_east')
    await picked(page, 'h_east')
    expect(await selected(page)).toBe(0)
    await expect(page.locator('.chrome-status__hint')).toHaveText(`Loop from "Home" to "East". Drag its line to bend it. Press ${deleteKey} to remove it.`)
  })

  await test.step('Backspace removes the picked loop and keeps its shapes; Undo brings it back, not picked', async () => {
    await page.keyboard.press('Backspace')
    await drawn(page, 2)
    expect(await nodeCount(page)).toBe(4)
    await picked(page, null)
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 3)
    await picked(page, null)
  })

  await test.step('Escape lets a picked loop go', async () => {
    await drawn(page, 3)
    await picked(page, null)
    await viewAtRest(page)
    await clickLine(page, 'h_east')
    await picked(page, 'h_east')
    await page.keyboard.press('Escape')
    await picked(page, null)
    await drawn(page, 3)
  })

  await test.step('a drag that begins on the line moves no shape and picks nothing', async () => {
    await drawn(page, 3)
    await picked(page, null)
    const stood = await Promise.all(['n_home', 'n_east'].map((id) => nodePosition(page, id)))
    const from = await onLine(page, 'h_east')
    await drag(page, from, { x: from.x + 60, y: from.y + 40 })
    expect(await Promise.all(['n_home', 'n_east'].map((id) => nodePosition(page, id)))).toEqual(stood)
    await picked(page, null)
    await viewAtRest(page)
  })

  await test.step('two clicks on the line drop no box there: they open the text of that half, and Escape closes the field before it lets the loop go', async () => {
    await drawn(page, 3)
    await picked(page, null)
    const at = await onLine(page, 'h_east')
    await page.mouse.dblclick(at.x, at.y)
    await picked(page, 'h_east')
    expect(await nodeCount(page)).toBe(4)
    await expect(page.getByTestId('label-editor')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('label-editor')).toBeHidden()
    await picked(page, 'h_east')
    await page.keyboard.press('Escape')
    await picked(page, null)
  })

  await test.step('the pick stays through the 3D view and back', async () => {
    await drawn(page, 3)
    await picked(page, null)
    await clickLine(page, 'h_east')
    await picked(page, 'h_east')
    for (const view of ['3d', '2d']) {
      await page.evaluate((mode) => window.__app.useUI.getState().setViewMode(mode), view)
      await drawn(page, 3)
      await viewAtRest(page)
      await picked(page, 'h_east')
    }
  })
})

test('a picked loop keeps its travellers while it plays, and Backspace takes them with it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'app=basic&mode=2d&sample=loops-play')
  await viewAtRest(page)
  const travellers = async (): Promise<number> => (await homeLoopTravellers(page)).count
  await drawn(page, 5)

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => page.evaluate(() => window.__app.sim.useSim.getState().playing)).toBe(true)
  await expect.poll(travellers).toBeGreaterThan(0)

  await clickLine(page, 'h_review')
  await picked(page, 'h_review')
  await expect.poll(travellers).toBeGreaterThan(0)

  await page.keyboard.press('Backspace')
  await drawn(page, 4)
  await picked(page, null)
  await expect.poll(travellers).toBeGreaterThan(0)
  expect(await page.evaluate(() => window.__app.sim.useSim.getState().playing)).toBe(true)
})
