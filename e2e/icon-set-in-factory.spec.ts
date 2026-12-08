import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ICON_SET } from '../src/commands/defs/themeWords.ts'
import { MORE_ROWS } from '../src/factory/words/leanLines.ts'
import { openApp, viewAtRest } from './helpers.ts'

/*
 * The icon set is the person's to choose in the factory too: in the AI factory interface, as in Basic, a
 * person can still choose the icon set they use. In Build, at 1280 x 720, by a real pointer and real keys:
 * the simple UI's "More" has the row "Icon set"; the classic UI's View menu has "Icon set" too, where it stands
 * in Basic; and the list of commands finds the sets by "icon set". In each, another set draws the shapes
 * differently and the first set chosen again draws them as they were. The sets and the commands' titles are
 * read from the app.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BUILD = 'sample=ai-software-factory&mode=2d'
const LEAN = `${BUILD}&shell=lean`
/** A list of the kit that is open: the first is the list itself, the last a small list of one of its rows. */
const LIST = '.k-menu'
const TICKED = '.k-menu__item[aria-checked="true"] .k-menu__label'
const OPTION = '[role="listbox"] [role="option"]'

interface IconSet {
  id: string
  name: string
}

/** The set the drawing is drawn in, and every shape as the document holds it. */
const drawn = (page: Page): Promise<{ set: string; shapes: string }> =>
  page.evaluate(() => {
    const doc = window.__arch3d.useDoc.getState().doc
    return { set: doc.settings.shapeTheme as string, shapes: JSON.stringify(doc.nodes) }
  })

/** The drawing's own set and the first other one of the app's sets. */
async function twoSets(page: Page): Promise<{ own: IconSet; other: IconSet }> {
  const sets: IconSet[] = await page.evaluate(() => (window.__arch3d.art.shapeThemes() as IconSet[]).map(({ id, name }) => ({ id, name })))
  const { set } = await drawn(page)
  return { own: sets.find((one) => one.id === set)!, other: sets.find((one) => one.id !== set)! }
}

/** The row of the innermost open list that says the words. */
const row = (page: Page, words: string) =>
  page
    .locator(LIST)
    .last()
    .locator('.k-menu__item')
    .filter({ has: page.locator('.k-menu__label', { hasText: new RegExp(`^${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) })

/** In the small list of the sets that is open: the drawing's own set is the one ticked; a press on `set` closes every list. */
async function chooseInList(page: Page, set: IconSet, ticked: IconSet): Promise<void> {
  await expect(page.locator(LIST)).toHaveCount(2)
  await expect(page.locator(LIST).last().locator(TICKED)).toHaveText([ticked.name])
  await row(page, set.name).click()
  await expect(page.locator(LIST)).toHaveCount(0)
}

/** Another set draws the shapes differently; the first set chosen again draws them as they were. */
async function thereAndBack(page: Page, choose: (set: IconSet, ticked: IconSet) => Promise<void>): Promise<void> {
  const first = await drawn(page)
  const { own, other } = await twoSets(page)
  await choose(other, own)
  const second = await drawn(page)
  expect([second.set, second.shapes === first.shapes]).toEqual([other.id, false])
  await choose(own, other)
  expect(await drawn(page)).toEqual(first)
}

test('the simple UI, in Build: “More”, then “Icon set”, lists the sets with the drawing’s own ticked and “Next icon set” at its foot; another set draws the shapes differently, and the first chosen again draws them as they were', async ({ page }) => {
  const errors = await openApp(page, LEAN)
  await viewAtRest(page)
  await thereAndBack(page, async (set, ticked) => {
    await page.locator('[data-testid="lean-more"] button').click()
    await row(page, MORE_ROWS.iconSet).click()
    await expect(page.locator(LIST).last().locator('.k-menu__item').last().locator('.k-menu__label')).toHaveText(MORE_ROWS.nextIconSet)
    await chooseInList(page, set, ticked)
  })
  expect(errors).toEqual([])
})

test('the classic UI, in Build: the View menu’s “Icon set” lists the sets, where it stands in Basic; another set draws the shapes differently, and the first chosen again draws them as they were', async ({ page }) => {
  const errors = await openApp(page, BUILD)
  await viewAtRest(page)
  await thereAndBack(page, async (set, ticked) => {
    await page.getByRole('menuitem', { name: 'View', exact: true }).click()
    await row(page, ICON_SET).click()
    await chooseInList(page, set, ticked)
  })
  expect(errors).toEqual([])
})

for (const [shell, query] of [['simple', LEAN], ['classic', BUILD]] as const) {
  test(`the list of commands finds every set by “icon set”, in Build, in the ${shell} UI; the arrows and Return on one draw the drawing in it`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    const titles: Record<string, string> = await page.evaluate(() => Object.fromEntries((window.__arch3d.allCommands() as Array<{ id: string; title: string }>).map((one) => [one.id, one.title])))
    const sets: IconSet[] = await page.evaluate(() => (window.__arch3d.art.shapeThemes() as IconSet[]).map(({ id, name }) => ({ id, name })))
    await thereAndBack(page, async (set) => {
      await page.keyboard.press('ControlOrMeta+k')
      await page.keyboard.type('icon set')
      await expect(page.locator(OPTION).first()).toBeVisible()
      const found = await page.locator(OPTION).allTextContents()
      for (const one of sets) expect(found.some((words) => words.startsWith(titles[`theme.${one.id}`])), one.name).toBe(true)
      for (let down = found.findIndex((words) => words.startsWith(titles[`theme.${set.id}`])); down > 0; down -= 1) await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await expect(page.locator(OPTION)).toHaveCount(0)
    })
    expect(errors).toEqual([])
  })
}
