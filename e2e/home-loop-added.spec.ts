import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, nodeCount, openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * "Add a loop" from the list of commands, in the flat view of the tiny example (Client, Route and Database in a
 * row, no loop): with one shape selected the loop goes to a shape chosen by its name, with two from the first
 * selected to the second. The new loop is picked. What is read is what the stage draws and which loop is picked.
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

async function clickShape(page: Page, id: string): Promise<void> {
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y)
}

/** Selects two shapes by real clicks, the second with Shift held. */
async function selectTwo(page: Page, first: string, second: string): Promise<void> {
  await clickShape(page, first)
  await page.keyboard.down('Shift')
  await clickShape(page, second)
  await page.keyboard.up('Shift')
  await expect.poll(() => selected(page)).toEqual([first, second])
}

/** Opens the list of commands with its key, types the word and runs the row that leads. */
async function addALoop(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type('loop')
  await expect(page.getByRole('listbox', { name: 'Commands' }).getByRole('option').first()).toHaveAttribute('data-command', 'insert.homeLoop')
  await page.keyboard.press('Enter')
}

async function tinyExample(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'sample=tiny&mode=2d')
  await viewAtRest(page)
  await drawn(page, 0)
}

test('keys alone: one shape, the list of commands, loop, Enter, a name, Enter: the loop is there and picked, and Backspace takes it back', async ({ page }) => {
  await tinyExample(page)
  await clickShape(page, 'n_a')
  await expect.poll(() => selected(page)).toEqual(['n_a'])

  await test.step('the command opens the list of shapes, and no loop is drawn yet', async () => {
    await addALoop(page)
    const field = page.getByRole('combobox', { name: 'Type the name of the shape the loop goes to' })
    await expect(field).toBeFocused()
    await expect(page.getByRole('dialog')).toContainText('Add a loop from Client to…')
    await drawn(page, 0)
  })

  await test.step('a name and Enter lay the loop: it is picked, nothing is selected, and the status line names it', async () => {
    await page.keyboard.type('data')
    await page.keyboard.press('Enter')
    await drawn(page, 1)
    expect(await picked(page)).not.toBeNull()
    expect(await selected(page)).toEqual([])
    await expect(statusLine(page)).toHaveText(`Loop from "Client" to "Database". Press ${deleteKey} to remove it.`)
  })

  await test.step('Backspace, with no click before it, takes the loop back and keeps the shapes', async () => {
    await page.keyboard.press('Backspace')
    await drawn(page, 0)
    expect(await picked(page)).toBeNull()
    expect(await nodeCount(page)).toBe(3)
  })
})

test('two shapes: from the first selected to the second, and a second time it says that the loop is there', async ({ page }) => {
  await tinyExample(page)

  await test.step('the loop runs from the shape that was selected first', async () => {
    await selectTwo(page, 'n_b', 'n_c')
    await addALoop(page)
    await drawn(page, 1)
    expect(await picked(page)).not.toBeNull()
    await expect(statusLine(page)).toHaveText(`Loop from "Route" to "Database". Press ${deleteKey} to remove it.`)
  })

  await test.step('the same two again: no second loop, and one sentence says why', async () => {
    await selectTwo(page, 'n_b', 'n_c')
    await addALoop(page)
    await expect(page.getByText('There is already a loop from "Route" to "Database".', { exact: true }).first()).toBeVisible()
    await drawn(page, 1)
  })

  await test.step('one Undo takes the loop away, and nothing is picked', async () => {
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 0)
    expect(await picked(page)).toBeNull()
  })
})
