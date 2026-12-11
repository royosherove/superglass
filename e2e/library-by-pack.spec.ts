import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { byCategory, openApp, packSentence } from './helpers.ts'

/**
 * The Library lists its shapes by pack, and by category once "By category" is chosen beside its search field. The
 * choice is kept in the browser, and a typed word lights the same shape either way. The left bar follows the
 * choice: one icon a pack, or one a category.
 */

const INTERFACES = [
  { name: 'AI factory', query: 'sample=tiny&mode=2d&shell=full' },
  { name: 'Basic', query: 'app=basic&sample=tiny&mode=2d&shell=full' },
]
const CATEGORIES = [
  'Agents', 'Agent processes', 'People', 'Channels', 'Triggers', 'Workflows', 'Harnesses', 'Models', 'Decisions', 'Context', 'Extensions', 'Tools',
  'Work and code', 'CI/CD', 'Tests', 'Environments', 'Access and safety', 'Flow', 'Architecture',
]
const PACKS = [
  'Abstract bindings', 'Access and safety', 'Agent processes', 'Agents', 'Architecture', 'C4 model', 'Channels', 'CI/CD', 'Context', 'Decisions', 'Environments',
  'Extensions', 'Flow', 'Harnesses', 'Kiro', 'Models', 'Open Factory Spec', 'People', 'Strands', 'Tests', 'Tools', 'Triggers', 'Work and code', 'Workflows',
]

/** The left bar's icons by category: every category but the two general ones. */
const BAR_CATEGORIES = CATEGORIES.filter((name) => name !== 'Architecture' && name !== 'Flow')
/** By pack: the same in their places, Kiro and Strands after Harnesses, C4 model, Open Factory Spec and Abstract bindings last. */
const BAR_PACKS = [...BAR_CATEGORIES.slice(0, 7), 'Kiro', 'Strands', ...BAR_CATEGORIES.slice(7), 'C4 model', 'Open Factory Spec', 'Abstract bindings']
/** By category, a shape of Kiro or of Strands in each of the six categories that their shapes say. */
const IN_CATEGORY = { Harnesses: 'kiro-crew', Decisions: 'strands-decider', Context: 'strands-stash', Extensions: 'strands-labs', Tests: 'strands-evals', Tools: 'strands-box' }

const library = (page: Page) => page.locator('.rail-library')
const icon = (page: Page, name: string) => page.locator(`[data-rail="family"][data-family="${name}"]`)
const icons = (page: Page) => page.locator('[data-rail="family"]').evaluateAll((all) => all.map((one) => one.getAttribute('data-family')))
const titles = (page: Page) => page.locator('.rail-flyout [data-section]').evaluateAll((all) => all.map((one) => one.getAttribute('data-section')))
const field = (page: Page) => page.getByRole('combobox', { name: 'Search concepts' })
const words = (page: Page) => page.getByRole('radiogroup', { name: 'Group shapes' })
const word = (page: Page, name: 'By pack' | 'By category') => words(page).getByRole('radio', { name, exact: true })
const index = (page: Page) => library(page).locator('[data-section-jump]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-section-jump')))
const sections = (page: Page) => library(page).locator('[data-section]').evaluateAll((titles) => titles.map((title) => title.getAttribute('data-section')))
const lit = (page: Page) => library(page).locator('[data-pick][data-active]')

async function openLibrary(page: Page): Promise<void> {
  await page.locator('[data-rail="library"]').click()
  await expect(field(page)).toBeFocused()
}

/** The page loaded anew at the address it has, with its Library open. */
async function reloaded(page: Page): Promise<void> {
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await openLibrary(page)
}

for (const { name, query } of INTERFACES) {
  test(`${name}: the Library lists by pack, with Kiro, Strands, C4 model, Open Factory Spec and Abstract bindings under their own names; "By category" lists as before, and the choice is kept over a reload`, async ({ page }) => {
    const errors = await openApp(page, query)
    await expect(words(page), 'the two words are no part of the window while the Library is closed').toHaveCount(0)
    await openLibrary(page)
    await expect(word(page, 'By pack')).toBeChecked()
    expect(await sections(page)).toEqual(PACKS)
    expect(await index(page)).toEqual([...PACKS, 'AWS'])
    for (const pack of ['Kiro', 'Strands', 'C4 model', 'Open Factory Spec', 'Abstract bindings']) expect(CATEGORIES, pack).not.toContain(pack)

    await word(page, 'By category').click()
    await expect(word(page, 'By category')).toBeChecked()
    await expect(field(page), 'the keys go on in the list').toBeFocused()
    expect(await sections(page)).toEqual(CATEGORIES)
    expect(await index(page)).toEqual([...CATEGORIES, 'AWS'])

    await reloaded(page)
    await expect(word(page, 'By category')).toBeChecked()
    expect(await index(page)).toEqual([...CATEGORIES, 'AWS'])

    await word(page, 'By pack').click()
    expect(await index(page)).toEqual([...PACKS, 'AWS'])
    await reloaded(page)
    await expect(word(page, 'By pack')).toBeChecked()
    expect(await sections(page)).toEqual(PACKS)
    expect(errors).toEqual([])
  })

  test(`${name}: "merge" lights Merge queue by pack and by category, and the same shapes are found; the shape that is lit stays lit when the two words change`, async ({ page }) => {
    const errors = await openApp(page, query)
    await openLibrary(page)
    await field(page).fill('merge')
    await expect(lit(page)).toHaveAttribute('data-pick', 'merge-queue')
    const found = await library(page).locator('[data-pick]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-pick')).sort())
    await word(page, 'By category').click()
    await expect(lit(page)).toHaveAttribute('data-pick', 'merge-queue')
    expect(await library(page).locator('[data-pick]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-pick')).sort())).toEqual(found)

    // With nothing typed: a shape of a pack that is no category of its own, lit by the index and one key.
    await field(page).fill('')
    await word(page, 'By pack').click()
    await library(page).locator('[data-section-jump="Kiro"]').click()
    await field(page).press('ArrowDown')
    const shape = await lit(page).getAttribute('data-pick')
    expect(shape).toMatch(/^kiro-/)
    await word(page, 'By category').click()
    await expect(lit(page)).toHaveAttribute('data-pick', shape ?? '')
    await expect(lit(page)).toBeInViewport()
    await word(page, 'By pack').click()
    await expect(lit(page)).toHaveAttribute('data-pick', shape ?? '')
    await expect(library(page).locator('[data-section-jump][aria-current="true"]')).toHaveAttribute('data-section-jump', 'Kiro')
    expect(errors).toEqual([])
  })
}

test.describe('at 1280 by 720, where the index by pack has more names than room', () => {
  test.use({ viewport: { width: 1280, height: 720 } })
  const indexBar = (page: Page) => library(page).locator('.rail-library__index')
  /** The index's edges that say it goes on, each by its mark and by its paint: [head, foot]. */
  const goesOn = (page: Page) =>
    indexBar(page).evaluate((el) => [
      [el.hasAttribute('data-more-above'), getComputedStyle(el, '::before').content !== 'none'],
      [el.hasAttribute('data-more-below'), getComputedStyle(el, '::after').content !== 'none'],
    ])

  for (const { name, query } of INTERFACES) {
    test(`${name}: by pack the index shows that it goes on, at its foot while names follow under its fold and at its head once it has rolled; by category it shows nothing`, async ({ page }) => {
      const errors = await openApp(page, query)
      await openLibrary(page)
      expect(await indexBar(page).evaluate((el) => el.scrollHeight > el.clientHeight), 'names follow under the fold').toBe(true)
      expect(await goesOn(page)).toEqual([[false, false], [true, true]])
      const rows = await indexBar(page).evaluate((el) => [el.scrollHeight, el.querySelectorAll('[data-section-jump]').length])

      await indexBar(page).hover()
      await page.mouse.wheel(0, 2000)
      await expect.poll(() => goesOn(page)).toEqual([[true, true], [false, false]])
      // The soft edge is paint: it takes no room and adds no row.
      expect(await indexBar(page).evaluate((el) => [el.scrollHeight, el.querySelectorAll('[data-section-jump]').length])).toEqual(rows)

      await word(page, 'By category').click()
      expect(await index(page)).toEqual([...CATEGORIES, 'AWS'])
      expect(await goesOn(page)).toEqual([[false, false], [false, false]])
      expect(errors).toEqual([])
    })
  }
})

test.describe('in a window 1200 px high, with room for the icons of the 17 categories and not of the 22 packs', () => {
  test.use({ viewport: { width: 1280, height: 1200 } })

  for (const { name, query } of INTERFACES) {
    test(`${name}: the left bar shows one icon a pack, 22 with each new pack beside its relatives, and rolls to the last; the Library's two words change the bar with the Library at once, and the bar's arrows go when every icon is in sight`, async ({ page }) => {
      const errors = await openApp(page, query)
      expect(await icons(page)).toEqual(BAR_PACKS)
      expect(BAR_PACKS).toHaveLength(22)
      await expect(icon(page, 'Abstract bindings')).not.toBeInViewport()
      await page.locator('[data-rail="more-below"]').click()
      await expect(icon(page, 'Abstract bindings')).toBeInViewport({ ratio: 1 })

      await openLibrary(page)
      await word(page, 'By category').click()
      expect(await icons(page)).toEqual(BAR_CATEGORIES)
      expect(await index(page)).toEqual([...CATEGORIES, 'AWS'])
      await expect(page.locator('.rail__pager')).toHaveCount(0)
      await word(page, 'By pack').click()
      expect(await icons(page)).toEqual(BAR_PACKS)
      await expect(page.locator('.rail__pager')).toHaveCount(1)
      expect(errors).toEqual([])
    })
  }
})

test('an icon of the left bar opens its pack under one title, the pack’s name; a shape taken from C4 model lights that icon, a shape of Architecture the Library’s', async ({ page }) => {
  const errors = await openApp(page, INTERFACES[0].query)
  await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
  const c4 = icon(page, 'C4 model')
  await expect(c4).toHaveAttribute('aria-label', 'C4 model. Click to add C4 person. Hold, right-click or press Right for all 10')
  await c4.click({ button: 'right' })
  expect(await titles(page)).toEqual(['C4 model'])
  await expect(page.locator('.rail-flyout [data-pick]')).toHaveCount(10)
  await page.locator('.rail-flyout [data-pick="c4-container"]').click()
  await expect(c4).toHaveAttribute('aria-pressed', 'true')
  await expect(c4).toHaveAttribute('data-shows', 'c4-container')
  await expect(page.locator('[data-rail="library"]')).not.toHaveAttribute('aria-pressed', 'true')

  // Architecture has no icon by pack: the Library answers for its shapes.
  await openLibrary(page)
  await field(page).fill('database')
  await expect(lit(page)).toHaveAttribute('data-pick', 'database')
  await field(page).press('Enter')
  await expect(page.locator('[data-rail="library"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-rail="family"][aria-pressed="true"]')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a pointer at rest on a pack is told what it is: on its name in the index, on its title over its shapes and on the title of the shapes that its icon opens; the two words say what they group', async ({ page }) => {
  const errors = await openApp(page, INTERFACES[0].query)
  const says = `${packSentence('c4')} 10 shapes.`
  const told = page.getByRole('tooltip')
  await openLibrary(page)

  await library(page).locator('[data-section-jump="C4 model"]').hover()
  await expect(told).toHaveText(says)
  await library(page).locator('[data-section="C4 model"] .picks__title span').hover()
  await expect(told).toHaveText(says)
  // Beside the title's words, not over the search field.
  const beside = (await told.boundingBox())!
  const search = (await field(page).boundingBox())!
  expect(beside.y).toBeGreaterThanOrEqual(search.y + search.height)

  await word(page, 'By pack').hover()
  await expect(told).toHaveText('Groups the shapes by pack, in the Library and on the left bar.')
  await word(page, 'By category').hover()
  await expect(told).toHaveText('Groups the shapes by category, in the Library and on the left bar. The bar then shows the categories, not the packs you ticked.')
  // Never by the browser's own tooltip.
  await expect(page.locator('.rail-flyout [title]')).toHaveCount(0)

  await page.keyboard.press('Escape')
  await icon(page, 'C4 model').click({ button: 'right' })
  await page.locator('.rail-flyout .picks__title span').hover()
  await expect(told).toHaveText(says)
  expect(errors).toEqual([])
})

test('a browser that chose "By category" has the left bar of the 17 categories, with the shapes of Kiro and of Strands in the six categories that they say', async ({ page }) => {
  await byCategory(page)
  const errors = await openApp(page, INTERFACES[0].query)
  expect(await icons(page)).toEqual(BAR_CATEGORIES)
  for (const [category, shape] of Object.entries(IN_CATEGORY)) {
    const button = icon(page, category)
    await button.scrollIntoViewIfNeeded()
    await button.click({ button: 'right' })
    expect(await titles(page), category).toEqual([category])
    await expect(page.locator(`.rail-flyout [data-pick="${shape}"]`), category).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.rail-flyout')).toHaveCount(0)
  }
  expect(errors).toEqual([])
})

test('by keys alone: Tab goes from the search field to the two words, an arrow chooses the other one, and the field has the keys again', async ({ page }) => {
  const errors = await openApp(page, INTERFACES[0].query)
  await openLibrary(page)
  await page.keyboard.press('Tab')
  await expect(word(page, 'By pack')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(word(page, 'By category')).toBeChecked()
  await expect(field(page)).toBeFocused()
  expect(await index(page)).toEqual([...CATEGORIES, 'AWS'])
  expect(errors).toEqual([])
})

test('a browser that chose "By category" opens the Library by category, and its last name of the index stays in sight when it is lit', async ({ page }) => {
  await byCategory(page)
  const errors = await openApp(page, INTERFACES[0].query)
  await openLibrary(page)
  await expect(word(page, 'By category')).toBeChecked()
  expect(await sections(page)).toEqual(CATEGORIES)

  await word(page, 'By pack').click()
  await library(page).locator('[data-section-jump="Abstract bindings"]').click()
  // Up from the first row is the last one: its name is under the fold of the index until it is lit.
  await field(page).press('ArrowUp')
  const current = library(page).locator('[data-section-jump][aria-current="true"]')
  await expect(current).toHaveAttribute('data-section-jump', 'Workflows')
  await expect(current).toBeInViewport({ ratio: 1 })
  expect(errors).toEqual([])
})
