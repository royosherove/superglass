import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SHAPE } from '../src/factory/words/leanLines.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { openApp } from './helpers.ts'

/**
 * The names of the list of shapes of the simple UI roll in a box of their own. The last of them is whole in sight
 * once it is brought into sight, however many names roll and at every text size: the heights of the names need
 * not add up to whole pixels, and the box rolls by whole pixels.
 */

const ROLL = '.lean-shapes .lean-shapes__groups'
const NAMES = `${ROLL} .lean-shapes__group`
const SHAPE_BUTTON = `[data-testid="lean-tools"] button.lean-tools__button:not(.lean-tools__play):has(.k-btn__label:text-is("${SHAPE}"))`

/** How many names the roll shows now. */
const shown = (page: Page): Promise<number> => page.locator(NAMES).evaluateAll((names) => names.filter((name) => (name.closest('li') ?? name).getClientRects().length > 0).length)

/** Lays one name fewer or one more in the roll, as a pack fewer or more would: the first name hidden, or a copy of it before it. */
async function lay(page: Page, more: number): Promise<void> {
  await page.locator(ROLL).evaluate((roll, by) => {
    const first = roll.querySelector('.lean-shapes__group')?.closest('li') ?? roll.firstElementChild
    if (!(first instanceof HTMLElement)) return
    if (by < 0) first.style.display = 'none'
    if (by > 0) roll.insertBefore(first.cloneNode(true), first)
  }, more)
}

test('the simple UI at 1280 by 720: the last name of the names that roll in the list of shapes is whole in sight once it is brought into sight, with one name fewer than the app has, with as many and with one more, at every text size', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=lean')
  for (const [at, { said }] of TEXT_STEPS.entries()) {
    if (at > 0) await page.evaluate(() => window.__app.runCommand('settings.textLarger'))
    for (const more of [-1, 0, 1]) {
      await page.locator(SHAPE_BUTTON).click()
      await expect(page.locator(ROLL)).toBeVisible()
      const names = await shown(page)
      await lay(page, more)
      expect(await shown(page), `${said}, ${more}`).toBe(names + more)
      const last = page.locator(NAMES).last()
      await page.locator(ROLL).evaluate((roll) => roll.scrollTo(0, 0))
      await last.evaluate((name) => name.scrollIntoView({ block: 'nearest' }))
      await expect(last, `${said}, ${more}`).toBeInViewport({ ratio: 1 })
      await page.keyboard.press('Escape')
      await expect(page.locator(ROLL)).toHaveCount(0)
    }
  }
  expect(errors).toEqual([])
})
