import type { Page } from '@playwright/test'
import { MORE } from '../src/factory/words/leanLines.ts'

/** The words of what is pressed, at the right end of the simple UI's tool line. */
const PRESSED = '[data-testid="lean-tools"] [data-testid="lean-pressed"]'
/** The row of "Options…" in the list that "More" of the pressed shape opens. */
const OPTIONS_ROW = '.k-menu [data-menu-command="edit.options"]'

/**
 * Opens the options of the one pressed shape as a person does in the interface in use: by Return in the classic
 * UI; in the simple UI, where Return opens the shape's name in Build and on a plain diagram, by "Options…" of
 * the shape's own "More" on the tool line.
 */
export async function openOptionsOfPressed(page: Page, simple: boolean): Promise<void> {
  if (!simple) {
    await page.keyboard.press('Enter')
    return
  }
  await page.locator(PRESSED).getByRole('button', { name: MORE, exact: true }).click()
  await page.locator(OPTIONS_ROW).click()
}
