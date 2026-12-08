import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

/**
 * A shape's right-click menu keeps most of its rows one level down (src/scene/overlay/contextMenu.ts). How a
 * browser test reaches such a row as a person does: by the pointer, or by the keys alone.
 */

/** The menu of the shape that was right-clicked, or of what is selected where its key opened it. */
export const shapeMenu = (page: Page): Locator => page.getByRole('menu', { name: 'Shape menu', exact: true })

/** The row a list has in hand: under the pointer, or where the arrows have come. */
export const rowInHand = (list: Locator): Locator => list.locator('.k-menu__item[data-active]')

/** With a shape's menu open: a press on its row with these words opens what stands under it. Answers that list. */
export async function openUnder(page: Page, opener: string): Promise<Locator> {
  await shapeMenu(page).getByRole('menuitem', { name: opener, exact: true }).click()
  const under = page.getByRole('menu', { name: opener, exact: true })
  await expect(under).toBeVisible()
  return under
}

/** Down arrow until the row this list has in hand says these words. */
export async function arrowTo(page: Page, list: Locator, words: string | RegExp): Promise<void> {
  const rows = await list.locator('.k-menu__item').count()
  for (let press = 0; press < rows && (await rowInHand(list).filter({ hasText: words }).count()) === 0; press += 1) await page.keyboard.press('ArrowDown')
  await expect(rowInHand(list)).toContainText(words)
}

/** The same as `openUnder` by the keys alone: the arrows to the row, then Right arrow into what stands under it. */
export async function openUnderByKeys(page: Page, opener: string): Promise<Locator> {
  await arrowTo(page, shapeMenu(page), opener)
  await page.keyboard.press('ArrowRight')
  const under = page.getByRole('menu', { name: opener, exact: true })
  await expect(under).toBeVisible()
  return under
}
