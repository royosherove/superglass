import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { clientAndItsNorthDot, glide } from './dotPull.ts'
import type { Spot } from './dotPull.ts'
import { edgeCount, homeLoopCount, nodeCount, openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * A loop is made by a drag from a connection dot with Ctrl held (Cmd on a Mac) at the press, to another shape, in
 * the flat view: real drags with a real pointer on the tiny example (a box "Client", a diamond "Route" and a round
 * "Database" in a row). What is read is what the stage draws, which loop is picked and what the status line says.
 */

const drawn = (page: Page, loops: number) => expect.poll(() => homeLoopCount(page)).toBe(loops)
const picked = (page: Page) => ui<string | null>(page, 'pickedHomeLoopId')
const statusLine = (page: Page) => page.locator('.chrome-status__hint')
const selected = (page: Page) =>
  page.evaluate(() => {
    const { nodeIds, edgeIds } = window.__app.useUI.getState().selection
    return nodeIds.length + edgeIds.length
  })
const counts = async (page: Page) => [await nodeCount(page), await edgeCount(page)]

/**
 * Presses the north dot of "Client" and drags to `to`, with the key held at the press or without it; `held` runs
 * with the pointer still down there. The key is let go after the release.
 */
async function dragFromTheDot(page: Page, to: Spot | null, withKey: boolean, held: () => Promise<void> = async () => {}): Promise<void> {
  const client = await clientAndItsNorthDot(page)
  await page.mouse.move(client.middle.x, client.middle.y, { steps: 6 })
  await page.waitForTimeout(400)
  await glide(page, client.middle, client.dot)
  if (withKey) await page.keyboard.down('ControlOrMeta')
  await page.mouse.down()
  if (to) await glide(page, client.dot, to)
  await held()
  await page.mouse.up()
  if (withKey) await page.keyboard.up('ControlOrMeta')
}

test('a drag from a dot with the key held makes a loop between two shapes, and nothing anywhere else', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'mode=2d&sample=tiny')
  await viewAtRest(page)
  const deleteKey = process.platform === 'darwin' ? '⌫' : 'Backspace'
  const route = () => shapeOnPage(page, 'n_b')

  await test.step('a drag from a dot with the key held makes a loop, picked; Backspace removes it; undo and redo', async () => {
    await drawn(page, 0)
    await dragFromTheDot(page, await route(), true, async () => {
      // Nothing is made before the release: the ghost is no loop of the stage.
      expect(await homeLoopCount(page)).toBe(0)
      await expect(statusLine(page)).toHaveText('Release to make the loop to "Route". Esc cancels.')
    })
    await drawn(page, 1)
    expect(await picked(page)).not.toBeNull()
    expect(await selected(page)).toBe(0)
    await expect(statusLine(page)).toHaveText(`Loop from "Client" to "Route". Press ${deleteKey} to remove it.`)

    await page.keyboard.press('Backspace')
    await drawn(page, 0)
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 1)
    expect(await picked(page)).toBeNull()
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 0)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await drawn(page, 1)
    expect(await picked(page)).toBeNull()
  })

  await test.step('the same drag again', async () => {
    await viewAtRest(page)
    await dragFromTheDot(page, await route(), true, async () => {
      await expect(statusLine(page)).toHaveText('There is already a loop from "Client" to "Route". Esc cancels.')
    })
    await drawn(page, 1)
    expect(await picked(page)).toBeNull()
  })

  await test.step('let go on empty space', async () => {
    const before = await counts(page)
    const { dot } = await clientAndItsNorthDot(page)
    await dragFromTheDot(page, { x: dot.x - 60, y: dot.y - 110 }, true, async () => {
      await expect(statusLine(page)).toHaveText('Release on a shape to make the loop. Esc cancels.')
    })
    await drawn(page, 1)
    expect(await counts(page)).toEqual(before)
    // The release laid no step: one Undo takes the loop of the first drag away.
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 0)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await drawn(page, 1)
  })

  await test.step('Esc in the drag', async () => {
    const before = await counts(page)
    await dragFromTheDot(page, await shapeOnPage(page, 'n_c'), true, async () => {
      await expect(statusLine(page)).toHaveText('Release to make the loop to "Database". Esc cancels.')
      await page.keyboard.press('Escape')
    })
    await drawn(page, 1)
    expect(await counts(page)).toEqual(before)
  })

  await test.step('a click on the dot with the key held', async () => {
    const [shapes, connectors] = await counts(page)
    await dragFromTheDot(page, null, true)
    await expect.poll(() => counts(page)).toEqual([shapes + 1, connectors + 1])
    await drawn(page, 1)
    // The name of the new shape is open: Escape closes it and a second lets the shape go.
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
  })

  await test.step('the same drag without the key, to Database', async () => {
    await viewAtRest(page)
    const [shapes, connectors] = await counts(page)
    await dragFromTheDot(page, await shapeOnPage(page, 'n_c'), false, async () => {
      await expect(statusLine(page)).toHaveText(/ (Ctrl|Cmd) \+ drag a dot makes a loop\.$/)
    })
    await expect.poll(() => counts(page)).toEqual([shapes, connectors + 1])
    await drawn(page, 1)
  })
})
