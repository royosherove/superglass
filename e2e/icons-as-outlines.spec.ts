import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * "Icons as outlines" by the keyboard: with three icon tiles selected, one of them a picture of AWS, the list of
 * commands typed towards the title leads with the row, Enter draws the three as outlines in one undo step, and
 * "Icons as made" takes the outlines off again and leaves no key.
 */

/** A figure, a tile whose sign stands on a plate, and a maker's picture. */
const TILES = ['kite_figure', 'kite_plate', 'kite_maker']

const titleOf = (page: Page, id: string) => page.evaluate((command) => window.__app.allCommands().find((one: { id: string }) => one.id === command).title as string, id)

/** Opens the list of commands, types the words and presses Enter on the row that leads, which is the command's. */
async function runByWords(page: Page, words: string, id: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(words)
  await expect(page.locator('.palette__row[aria-selected="true"]')).toContainText(await titleOf(page, id))
  await page.keyboard.press('Enter')
}

test('"icons as o" and Enter draws three selected tiles as outlines in one undo step, and "icons as" and Enter gives them back as made with no key left', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  await page.evaluate(([figure, plate, maker]) => {
    const { useDoc, runCommand } = window.__app
    const store = () => useDoc.getState() as unknown as { doc: { layers: { id: string }[] }; newDocument(name: string): void; addNode(node: unknown): string }
    store().newDocument('Kites')
    const layerId = store().doc.layers[0].id
    store().addNode({ id: figure, layerId, concept: 'developer', theme: 'tiles', x: 0, z: 0 })
    store().addNode({ id: plate, layerId, concept: 'always-on-agent', theme: 'tiles', x: 220, z: 0 })
    store().addNode({ id: maker, layerId, concept: 'aws-lambda', theme: 'tiles', x: 440, z: 0 })
    runCommand('view.fit')
  }, TILES)
  await viewAtRest(page)
  const select = () => page.evaluate((nodeIds) => window.__app.useUI.getState().select({ nodeIds }), TILES)
  const modes = () => page.evaluate((ids) => ids.map((id) => (window.__app.useDoc.getState().doc.nodes[id].style as { iconMode?: string }).iconMode ?? null), TILES)
  const keyed = () => page.evaluate((ids) => ids.map((id) => 'iconMode' in window.__app.useDoc.getState().doc.nodes[id].style), TILES)
  const steps = () => page.evaluate(() => window.__app.useDoc.getState().past.length)

  await select()
  const before = await steps()
  await runByWords(page, 'icons as o', 'look.icons.outline')
  expect(await modes()).toEqual(['outline', 'outline', 'outline'])
  expect(await steps()).toBe(before + 1)

  // One Undo takes the three outlines back, and the same words lay them again.
  await page.evaluate(() => window.__app.useDoc.getState().undo())
  expect(await keyed()).toEqual([false, false, false])
  await select()
  await runByWords(page, 'icons as o', 'look.icons.outline')
  expect(await modes()).toEqual(['outline', 'outline', 'outline'])

  // "icons as" leads with "Icons as made": the three are as made and no key is left.
  await select()
  await runByWords(page, 'icons as', 'look.icons.made')
  expect(await modes()).toEqual([null, null, null])
  expect(await keyed()).toEqual([false, false, false])
})
