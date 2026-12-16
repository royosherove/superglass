import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopPoint, homeLoopReach, openApp, settled, ui, viewAtRest } from './helpers.ts'
import type { OnPage } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * The way back of a loop that was given a width, in both interfaces, on the example of a home with three loops:
 * the loop from Home to South-west, which passes no shape. The command of the list and the row of the menu of the
 * loop, by real keys and a real pointer; what is read is how far the stage draws the loop, once it stands still.
 */

const INTERFACES = { advanced: 'sample=loops&mode=2d', simple: 'sample=loops&mode=2d&shell=lean' }
const LOOP = 'h_southwest'
const THIN = 0.1
const ROW = 'Put back to its plain shape'

test.use({ viewport: { width: 1280, height: 800 } })

/** How far the line of the loop reaches, from west to east and from north to south together, once two looks in a row find the same. A loop that lies thinner reaches less. */
async function reachAtRest(page: Page): Promise<number> {
  let was = ''
  for (let look = 0; look < 100; look++) {
    const now = await homeLoopReach(page, LOOP)
    const said = JSON.stringify(now)
    if (now && said === was) return now.width + now.depth
    was = said
    await settled(page)
  }
  throw new Error('What the stage draws of the loop did not come to rest.')
}

const menu = (page: Page) => page.getByRole('menu', { name: 'Loop menu' })
const row = (page: Page) => menu(page).getByRole('menuitem', { name: ROW })
const picked = (page: Page) => expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(LOOP)
/** A point of the line of the loop on the page, as the stage draws it now. */
const onLine = async (page: Page): Promise<OnPage> => {
  await reachAtRest(page)
  return (await homeLoopPoint(page, LOOP)) as OnPage
}
/** A click of the other button on the loop: its menu is open. */
async function openMenu(page: Page): Promise<void> {
  const line = await onLine(page)
  await page.mouse.click(line.x, line.y, { button: 'right' })
  await expect(menu(page)).toBeVisible()
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`${name} UI: a loop that was given a width goes back to its plain shape by the command of the list and by the row of its menu; one Undo gives the width back; on a plain loop the row is grey and says why`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    const plain = await reachAtRest(page)

    // The loop is given a thin width as a file or an agent gives it: one step, no drag. It lies thinner.
    await page.evaluate(([id, wide]) => void window.__app.useDoc.getState().updateHomeLoop(id, { wide }), [LOOP, THIN] as const)
    await expect.poll(() => reachAtRest(page)).toBeLessThan(plain * 0.9)
    const thin = await reachAtRest(page)

    // A click on its line picks it; the command of the list puts it back, and it stays picked.
    const line = await onLine(page)
    await page.mouse.click(line.x, line.y)
    await picked(page)
    await pressChord(page, 'Mod+K', 'windows')
    await expect(page.locator('.palette__field input')).toBeFocused()
    await page.keyboard.type('plain shape')
    await expect(page.getByRole('option', { selected: true })).toContainText('Put the loop back to its plain shape')
    await page.keyboard.press('Enter')
    await expect.poll(() => reachAtRest(page)).toBe(plain)
    await picked(page)

    // One Undo gives the width back.
    await pressChord(page, 'Mod+Z', 'windows')
    await expect.poll(() => reachAtRest(page)).toBe(thin)

    // The menu of the loop has eight rows, this one under the row that adds a point, between the two that hide a part and Delete; a press on it puts the loop back.
    await openMenu(page)
    await expect(menu(page).getByRole('menuitemcheckbox')).toHaveText(['Hide the arch', 'Hide the shadow'])
    await expect(menu(page).getByRole('menuitem')).toHaveText([/^Text/, /^Colour/, /^Reverse/, /^Add a point/, new RegExp(`^${ROW}`), /^Delete/])
    await expect(row(page)).toBeEnabled()
    await row(page).click()
    await expect.poll(() => reachAtRest(page)).toBe(plain)
    await picked(page)

    // On the plain loop the row stands grey and says why.
    await openMenu(page)
    await expect(row(page)).toBeDisabled()
    await expect(row(page)).toContainText('This loop has its plain shape already')
    await page.keyboard.press('Escape')
    expect(errors).toEqual([])
  })
}
