import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MARKS_NAME } from '../src/scene/cornerMarks/named.ts'
import { PART_TITLE } from '../src/ui/inspector/partNames.ts'
import { STATE_ROW } from '../src/ui/inspector/stateWords.ts'
import { SET_STATE, STATE_MENU_LABEL } from '../src/ui/setState/stateMenuWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * "Set state…" from the list of commands: a person selects two shapes, opens the list, types the command's title
 * and presses Enter; a small menu opens beside the shapes with the keyboard in its field. A word of their own
 * and Enter gives it to both shapes, which wear the mark; one Undo takes it from both; a ready state is set by
 * the arrows. By real keys and a real pointer.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const OWN_WORD = 'waits for Odile'

const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])
const statesOf = (page: Page, ids: string[]) => page.evaluate((all) => all.map((id) => (window.__app.useDoc.getState().doc.nodes[id].state as string | undefined) ?? null), ids)
const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
/** How many marks the stage draws now: none while no shape has a state. */
const marks = (page: Page): Promise<number> =>
  page.evaluate((name) => {
    const object = window.__app.bridge.root.scene.getObjectByName(name)
    return object ? (object.userData.seen() as unknown[]).length : 0
  }, MARKS_NAME)
const stateField = (page: Page) => page.getByTestId('inspector').getByRole('textbox', { name: STATE_ROW, exact: true })
const menuField = (page: Page) => page.getByRole('combobox', { name: STATE_MENU_LABEL, exact: true })
const menuRows = (page: Page) => page.locator('.state-menu [role="option"]')
const litRow = (page: Page) => page.locator('.state-menu [role="option"][aria-selected="true"]')

/** The first two shapes of the drawing that are no zone, selected by the pointer and brought near. */
async function selectTwo(page: Page): Promise<string[]> {
  const ids = await page.evaluate(() =>
    Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { id: string; kind: string }>)
      .filter((node) => node.kind !== 'zone')
      .slice(0, 2)
      .map((node) => node.id),
  )
  for (const [at, id] of ids.entries()) {
    const spot = await shapeOnPage(page, id)
    if (at > 0) await page.keyboard.down('Shift')
    await page.mouse.click(spot.x, spot.y)
    if (at > 0) await page.keyboard.up('Shift')
    await expect.poll(() => selected(page)).toEqual(ids.slice(0, at + 1))
  }
  await page.evaluate(() => window.__app.runCommand('view.fitSelection'))
  await viewAtRest(page)
  return ids
}

/** The list of commands, the command's title typed whole, Enter: the menu has the keyboard. */
async function openStateMenu(page: Page): Promise<void> {
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type('set state')
  await expect(page.locator('.palette__rows [role="option"]').first()).toContainText(SET_STATE)
  await page.keyboard.press('Enter')
  await expect(menuField(page)).toBeFocused()
}

for (const [name, query, folded] of [
  ['Basic', 'sample=layered-system&app=basic&mode=2d&theme=light', false],
  ['AI factory', 'sample=ai-software-factory&mode=2d', true],
] as const) {
  test(`in ${name}, two selected shapes get a typed state from the list of commands, one Undo takes it from both, and the arrows set a ready state`, async ({ page }) => {
    const errors = await openApp(page, query)
    const ids = await selectTwo(page)
    // In AI factory the row "State" of the side panel stands under a title that a press unfolds.
    if (folded) await page.getByTestId('inspector').getByRole('button', { name: PART_TITLE.name, exact: true }).click()
    await expect(stateField(page)).toHaveValue('')
    expect(await marks(page)).toBe(0)
    const before = await steps(page)

    // The menu opens beside the shapes, the first ready state lit: "None" is never lit at opening.
    await openStateMenu(page)
    await expect(menuRows(page)).toHaveText(['None', 'planned', 'built', 'tested', 'open', 'closed'])
    await expect(litRow(page)).toHaveText('planned')
    const shapes = await Promise.all(ids.map((id) => shapeOnPage(page, id)))
    const box = (await page.locator('.state-menu').boundingBox())!
    expect(box.x).toBeGreaterThan(Math.max(...shapes.map((shape) => shape.x)))

    // A word of their own: it is the one row, and Enter gives it to both shapes in one step.
    await page.keyboard.type(OWN_WORD)
    await expect(menuRows(page)).toHaveCount(1)
    await expect(litRow(page)).toContainText(OWN_WORD)
    await page.keyboard.press('Enter')
    await expect(page.locator('.state-menu')).toHaveCount(0)
    expect(await statesOf(page, ids)).toEqual([OWN_WORD, OWN_WORD])
    expect(await steps(page)).toBe(before + 1)
    await expect(stateField(page)).toHaveValue(OWN_WORD)
    await expect.poll(() => marks(page)).toBe(2)

    // One Undo from the stage takes the state and the mark from both.
    await page.keyboard.press('ControlOrMeta+z')
    expect(await statesOf(page, ids)).toEqual([null, null])
    await expect.poll(() => marks(page)).toBe(0)
    await expect(stateField(page)).toHaveValue('')

    // A ready state by the arrows; the menu then opens on it, ticked.
    await openStateMenu(page)
    await page.keyboard.press('ArrowDown')
    await expect(litRow(page)).toHaveText('built')
    await page.keyboard.press('Enter')
    expect(await statesOf(page, ids)).toEqual(['built', 'built'])
    await openStateMenu(page)
    await expect(litRow(page)).toHaveText('built')
    await expect(litRow(page).locator('.state-menu__tick')).toHaveCount(1)

    // Escape closes it and changes nothing.
    const after = await steps(page)
    await page.keyboard.press('Escape')
    await expect(page.locator('.state-menu')).toHaveCount(0)
    expect(await steps(page)).toBe(after)
    expect(errors).toEqual([])
  })
}

test('with nothing selected the command is greyed in the list and says what to do', async ({ page }) => {
  await openApp(page, 'sample=layered-system&app=basic&mode=2d')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('set state')
  const first = page.locator('.palette__rows [role="option"]').first()
  await expect(first).toContainText(SET_STATE)
  await expect(first).toContainText('Select a shape first')
  await page.keyboard.press('Enter')
  await expect(page.locator('.state-menu')).toHaveCount(0)
})
