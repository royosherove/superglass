import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { LIST_THEM, listThemName, restWords } from '../src/ui/factory/picture/words.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * "List them" in Build's dock. On a drawing that is marked as not meant to run as a factory, the line that says
 * how many findings are not listed carries a button that the keyboard reaches. A press lists them; they stay
 * listed through a fix; another drawing opens with the line again.
 */

/** The ids of the findings that the dock lists. */
const listed = (page: Page): Promise<string[]> => page.evaluate(() => (window.__app.factory.build.findings() as Array<{ id: string }>).map((finding) => finding.id))

/**
 * Opens a marked drawing of three shapes that nothing joins, under an id of its own: two plain boxes and a chat
 * message. It has three findings about running it: nothing starts work, a box that work never reaches, and a
 * start that leads nowhere.
 */
async function openThreeFindings(page: Page, id: string): Promise<void> {
  await page.evaluate((drawing) => {
    const store = window.__app.useDoc.getState()
    const { doc } = store
    store.setDocument({ ...doc, id: drawing, name: drawing, nodes: {}, edges: {}, factory: { ...doc.factory, picture: true } })
    const layerId = window.__app.useDoc.getState().doc.layers[0].id
    window.__app.useDoc.getState().addNode({ id: 'first', kind: 'box', label: 'First step', layerId, x: 0, z: 0 })
    window.__app.useDoc.getState().addNode({ id: 'second', kind: 'box', label: 'Second step', layerId, x: 240, z: 0 })
    window.__app.useDoc.getState().addNode({ id: 'message', concept: 'chat-message', label: 'A message', layerId, x: 0, z: 240 })
  }, id)
}

test('the line of Build\'s dock lists its findings at a press of "List them", keeps them through a fix, and is back on another drawing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d&view=build')
  await viewAtRest(page)
  await openThreeFindings(page, 'three-findings')
  const dock = page.getByTestId('build-dock')
  if (!(await dock.isVisible())) {
    const key = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === 'factory.dock')!.keys![0])
    await pressChord(page, key, 'windows')
  }

  // The line says three, with its button; the empty list does not say one of the three beside it.
  const line = dock.getByTestId('build-dock-rest')
  const button = dock.getByRole('button', { name: listThemName(3), exact: true })
  await expect(line.locator('.build-dock__rest-words')).toHaveText(restWords(3))
  await expect(button).toHaveText(LIST_THEM)
  await expect(dock.locator('.build-fix__empty .k-empty__title')).toHaveText('Nothing to fix')
  await expect(dock).not.toContainText('Nothing starts work yet.')
  expect(await listed(page)).toEqual([])

  // The keyboard: Tab from the dock's close button comes to it, and Enter presses it.
  await dock.getByTestId('build-dock-close').focus()
  await page.keyboard.press('Tab')
  await expect(button).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(line).toHaveCount(0)
  await expect.poll(async () => (await listed(page)).length).toBe(3)
  await expect(dock.getByTestId('build-dock-count')).toHaveText('1')
  const all = await listed(page)

  // A fix of the one that is worth fixing, as the list applies it: the two others stay listed and the line stays away.
  await page.evaluate(async () => {
    type Fix = { label: string }
    const { findings, applyFix } = window.__app.factory.build as { findings: () => Array<{ level: string; fixes: Fix[] }>; applyFix: (finding: unknown, fix: Fix) => Promise<void> }
    const worth = findings().find((finding) => finding.level === 'warning')!
    await applyFix(worth, worth.fixes.find((fix) => fix.label === 'Make First step the start')!)
  })
  await expect(dock.getByTestId('build-dock-count')).toHaveText('0')
  const after = await listed(page)
  expect(after.length).toBeGreaterThanOrEqual(2)
  expect(all.filter((id) => !after.includes(id))).toHaveLength(1)
  await expect(line).toHaveCount(0)

  // Another drawing: nothing is listed and the line is back with its button.
  await openThreeFindings(page, 'another-drawing')
  await expect(line.locator('.build-dock__rest-words')).toHaveText(restWords(3))
  await expect(button).toBeVisible()
  expect(await listed(page)).toEqual([])
  expect(errors).toEqual([])
})
