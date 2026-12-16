import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { byCategory, openApp } from './helpers.ts'

/*
 * A family's flyout in a short window: the list of tiles scrolls inside the flyout, so the names of its last row, which may take two lines, are
 * whole in sight once the list is scrolled to its end. Access and safety is the family with the most shapes. The simple UI has the left bar once
 * its classic bars are shown.
 */
const FAMILY = 'Access and safety'
const LIST = '.rail-flyout .rail-flyout__list'
const CLASSIC_BARS = 'view.shell.bars'

/** The names of the last row of tiles, each with whether all of it is in sight inside the list. */
function lastRow(page: Page): Promise<{ name: string; whole: boolean }[]> {
  return page.locator(LIST).evaluate((list) => {
    const room = list.getBoundingClientRect()
    const tiles = [...list.querySelectorAll('[data-pick]')]
    const top = Math.max(...tiles.map((tile) => tile.getBoundingClientRect().top))
    return tiles
      .filter((tile) => tile.getBoundingClientRect().top === top)
      .map((tile) => {
        const name = tile.querySelector('.pick__name') ?? tile
        const box = name.getBoundingClientRect()
        return { name: name.textContent ?? '', whole: box.top >= room.top - 0.5 && box.bottom <= room.bottom + 0.5 }
      })
  })
}

test.use({ viewport: { width: 1280, height: 720 } })

for (const [ui, shell] of [['the classic UI', 'full'], ['the simple UI', 'lean']] as const) {
  test(`${ui}, 1,280 by 720: every name of the last row of the flyout of ${FAMILY} is whole in sight once the flyout is scrolled to its end`, async ({ page }) => {
    await byCategory(page)
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    if (shell === 'lean') await page.evaluate((command) => window.__app.runCommand(command), CLASSIC_BARS)
    const icon = page.locator(`[data-rail="family"][data-family="${FAMILY}"]`)
    await expect(icon).toBeVisible()
    await icon.scrollIntoViewIfNeeded()
    await icon.click({ button: 'right' })
    const list = page.locator(LIST)
    await expect(list).toBeVisible()
    await list.evaluate((one) => one.scrollTo(0, one.scrollHeight))
    const row = await lastRow(page)
    expect(row.length).toBeGreaterThan(0)
    expect(row.filter((name) => !name.whole)).toEqual([])
    expect(errors).toEqual([])
  })
}
