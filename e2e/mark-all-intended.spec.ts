import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { canBeLeftWords, MARK_ALL, MARK_ALL_ID, MARK_ALL_TITLE, markAllName, markedAllSaid, NONE_CAN_BE_LEFT } from '../src/factory/words/allIntended.ts'
import { chordOf, openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * "Mark all as intended" in Build's dock and "Mark all findings as intended" in the list of commands. On a
 * drawing with three listed findings that can be left as they are, one of them inside a shape, and one that
 * will not run: one press marks the three, one Undo brings them back, and the command does the same.
 */

/** The ids of the findings that the dock lists. */
const listed = (page: Page): Promise<string[]> => page.evaluate(() => (window.__app.factory.build.findings() as Array<{ id: string }>).map((finding) => finding.id))
const messages = (page: Page): Promise<string[]> => page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))
const openDiagram = (page: Page): Promise<string | null> => page.evaluate(() => (window.__app.useDoc.getState().doc.openDiagramId as string | undefined) ?? null)
const steps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length as number)

/**
 * Opens a herb nursery. Order form hands to Potting agent, Root check and Market stall; Potting agent calls
 * Spare trowel, which takes no part in a run. Inside Potting agent, Tray plan hands to Label check and nothing
 * leads to Cold frame, which hands to Garden gate. Worth fixing: two checks whose failed work has no way on
 * and, inside, no way in to Cold frame. Will not run: the call into Spare trowel.
 */
async function openNursery(page: Page): Promise<void> {
  await page.evaluate(() => {
    const store = () => window.__app.useDoc.getState()
    store().setDocument({ ...store().doc, id: 'herb-nursery', name: 'Herb nursery', nodes: {}, edges: {} })
    const shapes = (row: Array<[id: string, concept: string, label: string]>): void => {
      const layerId = store().doc.layers[0].id
      row.forEach(([id, concept, label], at) => store().addNode({ id, concept, label, layerId, x: at * 240, z: 0 }))
    }
    const line = (source: string, target: string, role: 'flow' | 'call'): void => {
      const id = store().addEdge({ source, target })
      store().updateEdge(id, { factory: { role } })
    }
    shapes([
      ['order', 'webhook', 'Order form'],
      ['potter', 'ephemeral-agent', 'Potting agent'],
      ['roots', 'unit-tests', 'Root check'],
      ['stall', 'production', 'Market stall'],
      ['trowel', 'monitoring', 'Spare trowel'],
    ])
    store().updateNode('trowel', { factory: { role: 'none' } })
    line('order', 'potter', 'flow')
    line('potter', 'roots', 'flow')
    line('roots', 'stall', 'flow')
    line('potter', 'trowel', 'call')
    store().createSubDiagram('potter')
    store().enterDiagram('potter')
    shapes([
      ['tray', 'planning', 'Tray plan'],
      ['label', 'unit-tests', 'Label check'],
      ['frame', 'staging', 'Cold frame'],
      ['gate', 'production', 'Garden gate'],
    ])
    line('tray', 'label', 'flow')
    line('frame', 'gate', 'flow')
    store().exitDiagram()
  })
}

/** Opens the list of commands, types the title of the command and gives its row, which leads. */
async function rowOfCommand(page: Page) {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(MARK_ALL_TITLE)
  const row = page.locator(`.palette__row[data-command="${MARK_ALL_ID}"]`)
  await expect(row).toHaveAttribute('aria-selected', 'true')
  await expect(row).toContainText(MARK_ALL_TITLE)
  return row
}

test('one press in Build\'s dock marks every listed finding that can be left as it is, one Undo brings them back, and the command does the same', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=tiny&mode=2d&view=build')
  await viewAtRest(page)
  await openNursery(page)
  const dock = page.getByTestId('build-dock')
  if (!(await dock.isVisible())) await pressChord(page, await chordOf(page, 'factory.dock'), 'windows')

  // The line counts the three that can be left, on one line with its button; the head counts the four to fix.
  const line = dock.getByTestId('build-dock-leave')
  const words = line.locator('.build-dock__rest-words')
  const button = dock.getByRole('button', { name: markAllName(3), exact: true })
  await expect(words).toHaveText(canBeLeftWords(3))
  await expect(button).toHaveText(MARK_ALL)
  await expect(dock.getByTestId('build-dock-count')).toHaveText('4')
  const before = await listed(page)
  expect(before.some((id) => id.includes('/'))).toBe(true)
  const [wordsBox, buttonBox] = [await words.boundingBox(), await button.boundingBox()]
  expect(buttonBox!.x).toBeGreaterThanOrEqual(wordsBox!.x + wordsBox!.width)
  expect(buttonBox!.y).toBeLessThan(wordsBox!.y + wordsBox!.height)

  // The keyboard: Tab from the dock's close button comes to the button, and Enter presses it.
  const past = await steps(page)
  await dock.getByTestId('build-dock-close').focus()
  await page.keyboard.press('Tab')
  await expect(button).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(line).toHaveCount(0)
  await expect(dock.getByTestId('build-dock-count')).toHaveText('1')
  const left = await listed(page)
  expect(left).toHaveLength(before.length - 3)
  expect(await steps(page)).toBe(past + 1)
  expect(await openDiagram(page)).toBeNull()
  // Said once, with what is still listed and the way back; the list has the keyboard.
  const [counts] = markedAllSaid(3, 1, '').split(' Undo')
  const said = await messages(page)
  expect(said).toHaveLength(1)
  expect(said[0].startsWith(counts)).toBe(true)
  expect(said[0]).toMatch(/ Undo \(\S+\) brings them back\.$/)
  await expect(dock.getByTestId('build-fixlist')).toBeFocused()

  // Undo, by its chord: every row and the line are back.
  await pressChord(page, await chordOf(page, 'edit.undo'), 'windows')
  await expect(words).toHaveText(canBeLeftWords(3))
  expect(await listed(page)).toEqual(before)

  // The list of commands finds the command by its title and runs it: the same.
  const row = await rowOfCommand(page)
  await expect(row).not.toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Enter')
  await expect(line).toHaveCount(0)
  await expect(dock.getByTestId('build-dock-count')).toHaveText('1')
  expect(await listed(page)).toEqual(left)
  expect(await openDiagram(page)).toBeNull()

  // After it the command is greyed and says why.
  const greyed = await rowOfCommand(page)
  await expect(greyed).toHaveAttribute('aria-disabled', 'true')
  await expect(greyed).toContainText(NONE_CAN_BE_LEFT)
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})
