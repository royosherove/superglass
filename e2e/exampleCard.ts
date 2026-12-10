import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

/**
 * The card of an example in the open browser of examples, by the example's name. Only the cards of the tab in
 * front are on the page, and the tab chosen last stays in front until a reload: so the tabs of the strip are
 * pressed in turn, from its first, until the card is there.
 */
export async function exampleCard(page: Page, name: string): Promise<Locator> {
  const dialog = page.locator('.ex-dialog')
  const tabs = dialog.getByRole('tab')
  await expect(tabs.first()).toBeVisible()
  const card = dialog.locator('.ex-card').filter({ has: page.getByText(name, { exact: true }) })
  for (let n = 0; n < (await tabs.count()) && (await card.count()) === 0; n++) await tabs.nth(n).click()
  return card
}
