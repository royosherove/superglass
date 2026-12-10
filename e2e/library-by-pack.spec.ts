import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { byCategory, openApp } from './helpers.ts'

/**
 * The Library lists its shapes by pack, and by category once "By category" is chosen beside its search field. The
 * choice is kept in the browser, and a typed word lights the same shape either way.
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
  'Agents', 'Agent processes', 'People', 'Channels', 'Triggers', 'Workflows', 'Harnesses', 'Kiro', 'Strands', 'Models', 'Decisions', 'Context', 'Extensions',
  'Tools', 'Work and code', 'CI/CD', 'Tests', 'Environments', 'Access and safety', 'Flow', 'Architecture', 'C4 model', 'Abstract bindings',
]

const library = (page: Page) => page.locator('.rail-library')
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
  test(`${name}: the Library lists by pack, with Kiro, Strands, C4 model and Abstract bindings under their own names; "By category" lists as before, and the choice is kept over a reload`, async ({ page }) => {
    const errors = await openApp(page, query)
    await expect(words(page), 'the two words are no part of the window while the Library is closed').toHaveCount(0)
    await openLibrary(page)
    await expect(word(page, 'By pack')).toBeChecked()
    expect(await sections(page)).toEqual(PACKS)
    expect(await index(page)).toEqual([...PACKS, 'AWS'])
    for (const pack of ['Kiro', 'Strands', 'C4 model', 'Abstract bindings']) expect(CATEGORIES, pack).not.toContain(pack)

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
  await library(page).locator('[data-section-jump="Agents"]').click()
  // Up from the first row is the last one: its name is under the fold of the index until it is lit.
  await field(page).press('ArrowUp')
  const current = library(page).locator('[data-section-jump][aria-current="true"]')
  await expect(current).toHaveAttribute('data-section-jump', 'Abstract bindings')
  await expect(current).toBeInViewport({ ratio: 1 })
  expect(errors).toEqual([])
})
