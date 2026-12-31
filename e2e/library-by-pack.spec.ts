import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { byCategory, openApp, packSentence, ui } from './helpers.ts'

/**
 * The Library lists its shapes by pack, and by category once "By category" is chosen beside its search field. The
 * choice is kept in the browser, and a typed word lights the same shape either way. The left bar follows the
 * choice: one icon a pack, or one a category. By pack, a pack's title over its shapes opens the pack's page.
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
  'Abstract bindings', 'Access and safety', 'Agent processes', 'Agents', 'Architecture', 'Business apps', 'C4 model', 'Channels', 'CI/CD', 'Cloud', 'Context', 'Data parts', 'Data platforms', 'Decisions',
  'Environments', 'Everyday things', 'Extensions', 'Files and programs', 'Flow', 'Harnesses', 'Identity parts', 'Incident response', 'Kiro', 'Models', 'Network', 'Open Factory Spec', 'People', 'Strands', 'Tests', 'Text blocks', 'Threat modelling', 'Tools', 'Triggers', 'Work and code',
  'Workflows',
]
/** The packs of cloud makers' services, in the order in which they join the left bar: their sections end the list either way. */
const MAKERS = ['Cloudflare services', 'Azure services', 'Google Cloud services']
/** The index beside `sections`: their names, then "AWS" and the cloud makers' packs under it. */
const indexOf = (sections: readonly string[]) => [...sections, 'AWS', ...MAKERS]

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
    expect(await sections(page)).toEqual([...PACKS, ...MAKERS])
    expect(await index(page)).toEqual(indexOf(PACKS))
    for (const pack of ['Kiro', 'Strands', 'C4 model', 'Open Factory Spec', 'Abstract bindings']) expect(CATEGORIES, pack).not.toContain(pack)

    await word(page, 'By category').click()
    await expect(word(page, 'By category')).toBeChecked()
    await expect(field(page), 'the keys go on in the list').toBeFocused()
    expect(await sections(page)).toEqual([...CATEGORIES, ...MAKERS])
    expect(await index(page)).toEqual(indexOf(CATEGORIES))

    await reloaded(page)
    await expect(word(page, 'By category')).toBeChecked()
    expect(await index(page)).toEqual(indexOf(CATEGORIES))

    await word(page, 'By pack').click()
    expect(await index(page)).toEqual(indexOf(PACKS))
    await reloaded(page)
    await expect(word(page, 'By pack')).toBeChecked()
    expect(await sections(page)).toEqual([...PACKS, ...MAKERS])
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
    test(`${name}: the index shows that it goes on, at its foot while names follow under its fold and at its head once it has rolled, by pack and by category`, async ({ page }) => {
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
      expect(await index(page)).toEqual(indexOf(CATEGORIES))
      // By category the index is rolled to its head again and goes on under its fold; no row stands at its foot, so the edge is the index's own.
      await indexBar(page).evaluate((el) => el.scrollTo(0, 0))
      await expect.poll(() => goesOn(page)).toEqual([[false, false], [true, true]])
      await indexBar(page).hover()
      await page.mouse.wheel(0, 2000)
      await expect.poll(() => goesOn(page)).toEqual([[true, true], [false, false]])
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
      expect(await index(page)).toEqual(indexOf(CATEGORIES))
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
  expect(await index(page)).toEqual(indexOf(CATEGORIES))
  expect(errors).toEqual([])
})

test('a browser that chose "By category" opens the Library by category, and its last name of the index stays in sight when it is lit', async ({ page }) => {
  await byCategory(page)
  const errors = await openApp(page, INTERFACES[0].query)
  await openLibrary(page)
  await expect(word(page, 'By category')).toBeChecked()
  expect(await sections(page)).toEqual([...CATEGORIES, ...MAKERS])

  await word(page, 'By pack').click()
  await library(page).locator('[data-section-jump="Abstract bindings"]').click()
  // Up from the first row is the last one: its name is under the fold of the index until it is lit.
  await field(page).press('ArrowUp')
  const current = library(page).locator('[data-section-jump][aria-current="true"]')
  await expect(current).toHaveAttribute('data-section-jump', MAKERS[MAKERS.length - 1])
  await expect(current).toBeInViewport({ ratio: 1 })
  expect(errors).toEqual([])
})

/** What a file under builtin/ says. */
const builtin = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../builtin/${path}`, import.meta.url), 'utf8')) as T
/** What a pack that ships says of itself in the small file of its folder. */
const packWords = (folder: string) => builtin<{ name: string; about: string; use: string; together: string }>(`${folder}/superglass-pack.json`)
/** The shapes of a pack as their files say them, in the catalogue's order. */
const packShapes = (folder: string) =>
  readdirSync(new URL(`../builtin/${folder}/shapes/`, import.meta.url))
    .map((file) => ({ id: file.replace(/\.json$/, ''), ...builtin<{ name: string; hint: string; order: number }>(`${folder}/shapes/${file}`) }))
    .sort((one, other) => one.order - other.order)

const packPage = (page: Page) => library(page).locator('[data-pack-page]')
const aboutButton = (page: Page, pack: string) => library(page).getByRole('button', { name: `About ${pack}`, exact: true })
const backButton = (page: Page) => packPage(page).getByRole('button', { name: 'Back to all shapes' })
const shapesList = (page: Page) => library(page).locator('.rail-flyout__list')
const litName = (page: Page) => library(page).locator('[data-section-jump][aria-current="true"]')
/** The shape that the place tool holds. */
const inHand = async (page: Page) => (await ui<{ concept?: string } | null>(page, 'placing'))?.concept
/** The Library opens growing: what is measured in it is measured once no motion runs on it. */
const libraryAtRest = (page: Page) => library(page).evaluate((panel) => Promise.all((panel.closest('.k-popover') ?? panel).getAnimations().map((one) => one.finished)))

/** How far the list of shapes is rolled, once it has come to rest. */
async function rolled(page: Page): Promise<number> {
  let last = -1
  await expect
    .poll(async () => {
      const was = last
      last = await shapesList(page).evaluate((list) => list.scrollTop)
      return last === was
    })
    .toBe(true)
  return last
}

/**
 * A press of the pointer on a pack's title where it stands now, as a person presses it. (A click by its locator
 * would first roll the list to the title's own place over its section, and the list would not stand where it stood.)
 */
async function pressTitle(page: Page, pack: string): Promise<void> {
  const title = await aboutButton(page, pack).boundingBox()
  if (!title) throw new Error(`the title of ${pack} is not in sight`)
  await page.mouse.click(title.x + title.width / 2, title.y + title.height / 2)
}

/** By keys alone, from the search field: into the index at its foot, and Down from name to name (the first follows the foot) to the name of `pack`. */
async function keysOnName(page: Page, pack: string): Promise<void> {
  await page.keyboard.press('Shift+Tab')
  const name = library(page).locator(`[data-section-jump="${pack}"]`)
  for (let step = 0; step < 40 && !(await name.evaluate((row) => row === document.activeElement)); step++) await page.keyboard.press('ArrowDown')
  await expect(name).toBeFocused()
}

for (const { name, query } of INTERFACES) {
  test(`${name}: a click on a pack's title in the Library shows the pack's page in place of the shapes: its name, its sentence, when to use it, how its shapes go together, its count and a row for each shape; "Back to all shapes" brings the list back where it stood, and a press on a row takes its shape in hand: the Library then opens again on its list, with that shape lit`, async ({ page }) => {
    const errors = await openApp(page, query)
    const says = packWords('c4')
    const shapes = packShapes('c4')
    await openLibrary(page)
    await libraryAtRest(page)
    // The list as a person leaves it: at the pack, rolled on a little by the wheel.
    await library(page).locator('[data-section-jump="C4 model"]').click()
    await shapesList(page).hover()
    await page.mouse.wheel(0, 40)
    await expect.poll(() => shapesList(page).evaluate((list) => list.scrollTop)).toBeGreaterThan(0)
    const stood = { rolled: await rolled(page), lit: await lit(page).getAttribute('data-pick'), name: await litName(page).getAttribute('data-section-jump') }

    await pressTitle(page, 'C4 model')
    const pack = packPage(page)
    await expect(pack.getByRole('heading', { level: 3 })).toHaveText(says.name)
    await expect(pack.locator('p')).toHaveText([says.about, says.use, says.together])
    await expect(pack.getByRole('heading', { level: 4 })).toHaveText(['When to use it', 'How the shapes go together', `${shapes.length} shapes`])
    await expect(pack.locator('[data-pick]')).toHaveCount(shapes.length)
    await expect(pack.locator('.pick__name')).toHaveText(shapes.map((shape) => shape.name))
    await expect(pack.locator('.pick__hint')).toHaveText(shapes.map((shape) => shape.hint))
    await expect(shapesList(page)).toHaveCount(0)
    await expect(litName(page)).toHaveAttribute('data-section-jump', 'C4 model')
    await expect(field(page), 'the pointer opened it: the keys stay in the search field').toBeFocused()

    await backButton(page).click()
    await expect(pack).toHaveCount(0)
    expect({ rolled: await rolled(page), lit: await lit(page).getAttribute('data-pick'), name: await litName(page).getAttribute('data-section-jump') }).toEqual(stood)
    await expect(field(page)).toBeFocused()

    await pressTitle(page, 'C4 model')
    await pack.locator('[data-pick="c4-container"]').click()
    await expect(page.locator('.rail-flyout')).toHaveCount(0)
    expect(await inHand(page)).toBe('c4-container')
    // The page went with the Library.
    await openLibrary(page)
    await expect(pack).toHaveCount(0)
    await expect(lit(page)).toHaveAttribute('data-pick', 'c4-container')
    await expect(lit(page)).toBeInViewport({ ratio: 1 })
    expect(errors).toEqual([])
  })

  test(`${name}: by keys alone: the Right arrow on a pack's name in the index opens its page with the keys on its rows; Tab goes on to "Back to all shapes", Esc brings the list back with the keys in the search field, and Down and Enter take a shape in hand`, async ({ page }) => {
    const errors = await openApp(page, query)
    const shapes = packShapes('c4')
    await openLibrary(page)
    const pack = packPage(page)

    await keysOnName(page, 'C4 model')
    await page.keyboard.press('ArrowRight')
    await expect(pack.getByRole('heading', { level: 3 })).toHaveText('C4 model')
    await expect(pack.getByRole('listbox')).toBeFocused()
    await expect(pack.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', shapes[0].id)
    await expect(pack.locator('p').first(), 'the keys go to the rows and the page stays at its head').toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Tab')
    await expect(backButton(page)).toBeFocused()
    await expect(pack.locator('.picks[data-keyboard]'), 'the keys have left the rows: no row wears their mark').toHaveCount(0)
    await page.keyboard.press('Shift+Tab')
    await expect(pack.locator('.picks[data-keyboard] [data-pick][data-active]'), 'and wear it again as the keys come back').toHaveAttribute('data-pick', shapes[0].id)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(pack).toHaveCount(0)
    await expect(field(page)).toBeFocused()

    await keysOnName(page, 'C4 model')
    await page.keyboard.press('ArrowRight')
    await expect(pack.getByRole('listbox')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(pack).toHaveCount(0)
    await expect(shapesList(page), 'Esc leaves the Library open').toBeVisible()
    await expect(field(page)).toBeFocused()

    await keysOnName(page, 'C4 model')
    await page.keyboard.press('ArrowRight')
    await expect(pack.getByRole('listbox')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(pack.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', shapes[1].id)
    await page.keyboard.press('Enter')
    await expect(page.locator('.rail-flyout')).toHaveCount(0)
    expect(await inHand(page)).toBe(shapes[1].id)
    expect(errors).toEqual([])
  })
}

test.describe('at 1280 by 720, where the page of a pack has more rows than room', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  test('the page of Abstract bindings rolls between its name and "Back to all shapes", which stay where they are, with a soft edge where it goes on, and ends with its last shape whole in sight', async ({ page }) => {
    const errors = await openApp(page, INTERFACES[0].query)
    await openLibrary(page)
    await libraryAtRest(page)
    await pressTitle(page, 'Abstract bindings')
    const pack = packPage(page)
    const body = pack.locator('.rail-pack__body')
    const last = pack.locator('[data-pick]').last()
    /** The page's edges that say it goes on, each by its mark and by its paint: [head, foot]. */
    const goesOn = () =>
      body.evaluate((el) => [
        [el.hasAttribute('data-more-above'), getComputedStyle(el, '::before').content !== 'none'],
        [el.hasAttribute('data-more-below'), getComputedStyle(el, '::after').content !== 'none'],
      ])
    const stays = async () => [await pack.getByRole('heading', { level: 3 }).boundingBox(), await backButton(page).boundingBox()]

    await expect(pack.locator('[data-pick]')).toHaveCount(packShapes('abstract').length)
    expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight), 'rows follow under the fold').toBe(true)
    expect(await goesOn()).toEqual([[false, false], [true, true]])
    await expect(last).not.toBeInViewport()
    const stood = await stays()

    await body.hover()
    await page.mouse.wheel(0, await body.evaluate((el) => el.scrollHeight))
    await expect.poll(goesOn).toEqual([[true, true], [false, false]])
    await expect(last).toBeInViewport({ ratio: 1 })
    expect(await stays()).toEqual(stood)
    await expect(pack.getByRole('heading', { level: 3 })).toBeInViewport({ ratio: 1 })
    await expect(backButton(page)).toBeInViewport({ ratio: 1 })
    expect(errors).toEqual([])
  })

  test('by Tab, the keys come from the search field to the rows of a page that the pointer opened: the first row is lit, and the page stays at its head', async ({ page }) => {
    const errors = await openApp(page, INTERFACES[0].query)
    await openLibrary(page)
    await libraryAtRest(page)
    await library(page).locator('[data-section-jump="C4 model"]').click()
    await pressTitle(page, 'C4 model')
    const pack = packPage(page)
    const rows = pack.getByRole('listbox')
    await expect(pack.getByRole('heading', { level: 3 })).toHaveText('C4 model')
    await expect(pack.locator('[data-pick][data-active]'), 'the pointer opened it: no row is lit').toHaveCount(0)
    for (let stop = 0; stop < 8 && !(await rows.evaluate((list) => list === document.activeElement)); stop++) await page.keyboard.press('Tab')
    await expect(rows).toBeFocused()
    await expect(pack.locator('.picks[data-keyboard] [data-pick][data-active]')).toHaveAttribute('data-pick', packShapes('c4')[0].id)
    await expect(pack.locator('[data-pick][data-active]')).toBeInViewport({ ratio: 1 })
    expect(await pack.locator('.rail-pack__body').evaluate((rolls) => rolls.scrollTop), 'what the pack says stays in sight over its rows').toBe(0)
    await expect(pack.locator('p').first()).toBeInViewport({ ratio: 1 })
    expect(errors).toEqual([])
  })

  test('by keys, each row of the page of Abstract bindings that Down or Up lights is whole in sight and clear of the soft edge where the page goes on; back on its first row, the page stands at its head again', async ({ page }) => {
    const errors = await openApp(page, INTERFACES[0].query)
    const shapes = packShapes('abstract')
    await openLibrary(page)
    await libraryAtRest(page)
    await keysOnName(page, 'Abstract bindings')
    await page.keyboard.press('ArrowRight')
    const pack = packPage(page)
    const body = pack.locator('.rail-pack__body')
    await expect(pack.getByRole('listbox')).toBeFocused()
    await expect(pack.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', shapes[0].id)
    expect(await body.evaluate((rolls) => rolls.scrollTop), 'the page opens at its head, with what the pack says in sight').toBe(0)
    await expect(pack.locator('p').first()).toBeInViewport({ ratio: 1 })
    /**
     * Whether the row `shape` is lit and stands whole in what rolls, 18 px (the soft edge) clear of an edge where
     * the page goes on, to half a pixel.
     */
    const litAndClear = (shape: string) =>
      body.evaluate((rolls, id) => {
        const row = rolls.querySelector('[data-pick][data-active]')
        if (row?.getAttribute('data-pick') !== id) return false
        const within = rolls.getBoundingClientRect()
        const box = row.getBoundingClientRect()
        const head = box.top - within.top - (rolls.hasAttribute('data-more-above') ? 18 : 0)
        const foot = within.bottom - box.bottom - (rolls.hasAttribute('data-more-below') ? 18 : 0)
        return head >= -0.5 && foot >= -0.5
      }, shape)

    for (const shape of shapes.slice(1)) {
      await page.keyboard.press('ArrowDown')
      await expect.poll(() => litAndClear(shape.id), shape.id).toBe(true)
    }
    await expect.poll(() => body.evaluate((rolls) => rolls.scrollTop), 'the page has rolled to its last row').toBeGreaterThan(0)
    for (const shape of shapes.slice(0, -1).reverse()) {
      await page.keyboard.press('ArrowUp')
      await expect.poll(() => litAndClear(shape.id), shape.id).toBe(true)
    }
    await expect.poll(() => body.evaluate((rolls) => rolls.scrollTop)).toBe(0)
    await expect(pack.locator('p').first()).toBeInViewport({ ratio: 1 })
    expect(errors).toEqual([])
  })
})

test('a pack’s page opens from the pack’s title in the Library alone: a name of the index still jumps, by category no title is a button, and the title over the shapes that an icon of the bar opens is none; a word typed while the page stands is searched', async ({ page }) => {
  const errors = await openApp(page, INTERFACES[0].query)
  await openLibrary(page)
  await library(page).locator('[data-section-jump="Kiro"]').click()
  await expect(lit(page)).toHaveAttribute('data-pick', /^kiro-/)
  await expect(packPage(page)).toHaveCount(0)

  await word(page, 'By category').click()
  await expect(library(page).locator('.picks__title').first()).toBeVisible()
  await expect(library(page).locator('.picks__title button')).toHaveCount(0)
  await word(page, 'By pack').click()

  await pressTitle(page, 'Kiro')
  await expect(packPage(page).getByRole('heading', { level: 3 })).toHaveText('Kiro')
  await page.keyboard.type('merge')
  await expect(packPage(page)).toHaveCount(0)
  await expect(lit(page)).toHaveAttribute('data-pick', 'merge-queue')

  await field(page).fill('')
  await page.keyboard.press('Escape')
  await icon(page, 'C4 model').click({ button: 'right' })
  await expect(page.locator('.rail-flyout .picks__title')).toHaveText('C4 model')
  await expect(page.locator('.rail-flyout .picks__title button')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a word that finds no shape: under the sentence the Library says that shapes of one’s own can be added, with one button that opens the dialog of its name; Tab reaches the button from the search field and Enter presses it; a word that finds a shape shows no such line', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await openLibrary(page)
  const door = library(page).locator('[data-own-shapes-door]')
  await field(page).fill('merge')
  await expect(lit(page)).toHaveAttribute('data-pick', 'merge-queue')
  await expect(door).toHaveCount(0)

  await field(page).fill('zzqx')
  await expect(library(page).locator('[data-pick]')).toHaveCount(0)
  await expect(door).toBeVisible()
  const button = door.getByRole('button')
  await expect(button).toHaveCount(1)
  await expect(button).toBeInViewport({ ratio: 1 })
  const title = await button.innerText()

  // By keys alone, from the search field.
  for (let tabs = 0; tabs < 40 && !(await button.evaluate((el) => el === document.activeElement)); tabs++) await page.keyboard.press('Tab')
  await expect(button).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog').getByRole('heading', { name: title, exact: true })).toBeVisible()
  await expect(library(page)).toHaveCount(0)
  expect(errors).toEqual([])
})
