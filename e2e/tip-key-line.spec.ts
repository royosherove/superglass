import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { CONNECT, TEXT } from '../src/factory/words/leanLines.ts'
import { openApp, viewAtRest } from './helpers.ts'

/*
 * A TIP WITH A KEY CAP IS AS WIDE AS ITS WORDS AND THE CAP NEED, at 1280 x 720, by a real pointer at rest on the
 * button: the words of a tip stand on as many lines with the cap as without it. The tip of “Connect” is the one
 * whose sentence all but fills a tip; the tip of “Text” beside it is held with it.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const PLAIN_WITH_SHAPES = 'shell=lean&app=basic&sample=tiny&mode=2d'
const LETTERS = 'view.shell.letters'
const LINE = '[data-testid="lean-tools"]'
const TIP = '.k-tooltip'

/** The tip of a button once the pointer rests on it: how many key caps it prints and on how many lines its words stand. */
async function tipOf(page: Page, button: Locator): Promise<{ caps: number; lines: number }> {
  await page.mouse.move(2, 2)
  await expect(page.locator(TIP)).toBeHidden()
  await button.hover()
  await expect(page.locator(TIP)).toBeVisible()
  return page.locator(TIP).evaluate((tip) => {
    const words = tip.querySelector('span')!
    return { caps: tip.querySelectorAll('.k-kbd__key').length, lines: Math.round(words.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(words).lineHeight)) }
  })
}

test('the tips of “Connect” and “Text” stand on one line where they show no key, and on one line when each shows its key', async ({ page }) => {
  const errors = await openApp(page, PLAIN_WITH_SHAPES)
  await viewAtRest(page)
  const buttons = [CONNECT, TEXT].map((name) => page.locator(LINE).getByRole('button', { name: new RegExp(`^${name}`) }))

  // A typed letter starts a name here, so a tip shows no key.
  for (const button of buttons) expect(await tipOf(page, button)).toEqual({ caps: 0, lines: 1 })

  // The letters given to the shortcuts: each tip shows its tool's letter, beside the same one line.
  await page.evaluate((id) => window.__app.runCommand(id), LETTERS)
  for (const button of buttons) expect(await tipOf(page, button)).toEqual({ caps: 1, lines: 1 })

  expect(errors).toEqual([])
})
