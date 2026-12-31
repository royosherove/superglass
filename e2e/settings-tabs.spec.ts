import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { SETTINGS_TABS } from '../src/ui/settings/tabs.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { RESET, SAVED_WITH_THE_DRAWING, THIS_DRAWING } from '../src/ui/settings/words.ts'
import { openApp, openSettingsHeading, toSettingsTab } from './helpers.ts'

/**
 * The tabs of the dialog "Settings": "General", "Look", "Agent" and "Packs" across its top. A person opens the dialog with
 * its key in a window of 1280 x 720, in the classic and in the simple interface, and moves in it by real keys.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: 'sample=tiny&mode=2d', simple: 'sample=tiny&mode=2d&shell=lean' }
const TABS = ['General', 'Look', 'Agent', 'Packs']
/** The command that makes the words of the window one step larger. */
const TEXT_LARGER = 'settings.textLarger'

/** What stands on the tab "Look", top to bottom, with these headings open and the others closed: a part by its id, a heading by its words. */
const linesOfLook = (...open: string[]): string[] =>
  SETTINGS_TABS.filter((one) => one.id === 'look').flatMap((one) => one.lines).flatMap((line) => (typeof line === 'string' ? [line] : [line.heading, ...(open.includes(line.heading) ? line.parts : [])]))

const dialog = (page: Page): Locator => page.locator('.k-dialog.settings')
const tab = (page: Page, name: string): Locator => dialog(page).getByRole('tab', { name, exact: true })
/** The box of something on the page, in whole pixels. */
const boxOf = (one: Locator) => one.evaluate((el) => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) } })

async function openSettings(page: Page, query: string): Promise<void> {
  await openApp(page, query)
  await page.keyboard.press('ControlOrMeta+Comma')
  await expect(dialog(page)).toBeVisible()
}

/** Where the keyboard is: the name of a tab, else the part of Settings it is in, else what the control says. */
const keyboardOn = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const at = document.activeElement
    if (at?.getAttribute('role') === 'tab') return `tab ${at.textContent}`
    return at?.closest('[data-settings-part]')?.getAttribute('data-settings-part') ?? at?.getAttribute('aria-label') ?? at?.textContent ?? ''
  })

for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('the tabs stand on one line and no word of them is cut, at each of the four interface text sizes', async ({ page }) => {
      await openSettings(page, query)
      for (const { step, said } of TEXT_STEPS) {
        const strip = await dialog(page).getByRole('tablist').evaluate((list) => {
          const inside = list.getBoundingClientRect()
          return [...list.querySelectorAll('[role="tab"]')].map((one) => {
            const box = one.getBoundingClientRect()
            const label = one.querySelector('.k-tabs__label')!
            return { words: one.textContent, top: Math.round(box.top), cut: label.scrollWidth > label.clientWidth || box.left < inside.left || box.right > inside.right }
          })
        })
        expect(strip.map((one) => one.words), said).toEqual(TABS)
        expect(new Set(strip.map((one) => one.top)).size, `${said}: the tabs on one line`).toBe(1)
        expect(strip.filter((one) => one.cut), `${said}: tabs that are cut`).toEqual([])
        if (step !== TEXT_STEPS[TEXT_STEPS.length - 1].step) await page.evaluate((larger) => window.__app.runCommand(larger), TEXT_LARGER)
      }
    })

    test('the box, the strip and the foot stand where they stood on every tab: a change of tab moves only the rows', async ({ page }) => {
      await openSettings(page, query)
      const stands = async () => ({ box: await boxOf(dialog(page)), strip: await boxOf(dialog(page).getByRole('tablist')), foot: await boxOf(dialog(page).locator('.k-dialog__foot')) })
      // The dialog comes up growing for a moment: it is read once it has its place.
      await expect.poll(() => boxOf(dialog(page))).toEqual({ left: 340, top: 24, width: 600, height: 672 })
      const first = await stands()
      for (const words of ['Look', 'Agent', 'Packs', 'General']) {
        await toSettingsTab(page, words)
        expect(await stands(), words).toEqual(first)
        // The rows that show are that tab's alone, under the strip and over the foot.
        const rows = await boxOf(dialog(page).locator('[role="tabpanel"]:visible'))
        expect(await dialog(page).locator('[role="tabpanel"]:visible').getAttribute('aria-labelledby'), words).toBe(await tab(page, words).getAttribute('id'))
        expect(rows.top, words).toBeGreaterThanOrEqual(first.strip.top + first.strip.height)
        expect(rows.top + rows.height, words).toBeLessThanOrEqual(first.foot.top)
      }
    })

    test('it opens with the keyboard on the first row of “General”, the chosen size of “Interface text size”; Shift+Tab from that row is on the strip; Tab then walks the rows that show, the foot and the x, and never a row of a tab that does not show', async ({ page }) => {
      await openSettings(page, query)
      await expect(dialog(page).locator('[data-settings-part="textSize"]').getByRole('radio', { name: TEXT_STEPS[0].said, exact: true })).toBeFocused()
      expect(await dialog(page).locator('[role="tabpanel"]:visible [data-settings-part]').first().getAttribute('data-settings-part')).toBe('textSize')
      await page.keyboard.press('Shift+Tab')
      await expect(tab(page, 'General')).toBeFocused()
      await page.keyboard.press('ArrowRight')
      await expect(tab(page, 'Look')).toBeFocused()
      await expect(tab(page, 'Look')).toHaveAttribute('aria-selected', 'true')

      // Once round the dialog by Tab, from the strip back to the strip.
      const stops: string[] = []
      for (let tabs = 0; tabs < 80; tabs++) {
        await page.keyboard.press('Tab')
        const on = await keyboardOn(page)
        if (on === 'tab Look') break
        if (stops[stops.length - 1] !== on) stops.push(on)
      }
      expect(stops).toEqual([...linesOfLook(), RESET, 'Done', 'Close'])
    })

    test('“Look” opens with its headings closed, and nothing scrolls, at each of the four interface text sizes; “This drawing”, opened, begins with the sentence that says where its parts are kept, and they follow it', async ({ page }) => {
      await openSettings(page, query)
      await toSettingsTab(page, 'Look')
      const look = dialog(page).locator('[role="tabpanel"]:visible')
      /** What stands on the tab now: a part by its id, a heading that holds parts by its words. */
      const lines = () => look.locator('.settings__part-head:visible').evaluateAll((heads) => heads.map((head) => head.closest('.settings__part')?.getAttribute('data-settings-part') ?? head.textContent))
      for (const { step, said } of TEXT_STEPS) {
        // The page names its size only where it is not the usual one.
        await expect.poll(() => page.evaluate((usual) => document.documentElement.getAttribute('data-text-size') ?? usual, TEXT_STEPS[0].step), said).toBe(step)
        expect(await lines(), said).toEqual(linesOfLook())
        expect(await look.evaluate((panel) => panel.scrollHeight <= panel.clientHeight), `${said}: the lines are no higher than their room`).toBe(true)
        if (step !== TEXT_STEPS[TEXT_STEPS.length - 1].step) await page.evaluate((larger) => window.__app.runCommand(larger), TEXT_LARGER)
      }
      await openSettingsHeading(page, THIS_DRAWING)
      await expect(look.locator('.settings-fold__rows:visible > p')).toHaveText(SAVED_WITH_THE_DRAWING)
      expect(await lines()).toEqual(linesOfLook(THIS_DRAWING))
    })
  })
}
