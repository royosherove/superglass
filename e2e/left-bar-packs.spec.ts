import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * By pack, the last row of the Library's index, "Show on left bar…", opens a tick for each pack of shapes in place
 * of the shapes. A pack without a tick leaves the left bar and nothing else, a ticked one stands there in its
 * place, and the browser keeps the choice. By category there is no such row and the bar is the categories'.
 */

const INTERFACES = [
  { name: 'AI factory', query: 'sample=tiny&mode=2d&shell=full' },
  { name: 'Basic', query: 'app=basic&sample=tiny&mode=2d&shell=full' },
]
/** The two general packs: no category of the bar, and no icon of it by pack until they are ticked. */
const GENERAL = ['Architecture', 'Flow']
/** The packs that are no icon of the bar until they are ticked: the two general ones, Cloud, which holds only zones, and Azure services, Cloudflare services, Data platforms, Files and programs, Google Cloud services, Incident response, Network and Threat modelling, which say that they stay off. */
const OFF_AT_FIRST = ['Architecture', 'Azure services', 'Cloud', 'Cloudflare services', 'Data platforms', 'Files and programs', 'Flow', 'Google Cloud services', 'Incident response', 'Network', 'Threat modelling']

/** Names from A to Z, capitals and marks not counted: the order of the ticks. */
const letters = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')
const fromAToZ = (names: readonly string[]) => [...names].sort((one, other) => (letters(one) < letters(other) ? -1 : 1))

const library = (page: Page) => page.locator('.rail-library')
const libraryButton = (page: Page) => page.locator('[data-rail="library"]')
const icon = (page: Page, name: string) => page.locator(`[data-rail="family"][data-family="${name}"]`)
const icons = (page: Page) => page.locator('[data-rail="family"]').evaluateAll((all) => all.map((one) => one.getAttribute('data-family') ?? ''))
const field = (page: Page) => page.getByRole('combobox', { name: 'Search concepts' })
const word = (page: Page, name: 'By pack' | 'By category') => page.getByRole('radiogroup', { name: 'Group shapes' }).getByRole('radio', { name, exact: true })
const shapes = (page: Page) => library(page).locator('[data-pick]')
const lit = (page: Page) => library(page).locator('[data-pick][data-active]')
/** The names of the index: every pack from A to Z, then AWS. */
const index = (page: Page) => library(page).locator('[data-section-jump]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-section-jump') ?? ''))
const row = (page: Page) => library(page).getByRole('button', { name: 'Show on left bar…', exact: true })
const list = (page: Page) => page.getByRole('group', { name: 'On the left bar', exact: true })
const tick = (page: Page, pack: string) => list(page).getByRole('checkbox', { name: pack, exact: true })
/** Each row of the list: every word of it, which is the pack's name, and whether it is ticked. */
const ticks = (page: Page) =>
  list(page)
    .getByRole('checkbox')
    .evaluateAll((all) => all.map((one) => [one.closest('label')?.textContent ?? '', (one as HTMLInputElement).checked] as const))
const back = (page: Page) => list(page).getByRole('button', { name: 'Back to all shapes' })
/** The Library grows to its full size for a moment as it opens: what is measured in it is measured once it stands. */
const grown = (page: Page) => library(page).evaluate((panel) => Promise.all((panel.closest('.k-popover') ?? panel).getAnimations().map((one) => one.finished)))
/** For each icon of the bar: whether the row of its pack in the list shows the same shape, drawn the same way. */
const alike = (page: Page) =>
  page.evaluate(() => {
    const drawn = (within: Element | null | undefined) => within?.querySelector('.art-icon svg, .shape-icon')?.innerHTML
    const faces = new Map([...document.querySelectorAll('[data-bar-chooser] label')].map((row) => [row.textContent, row.querySelector<HTMLElement>('[data-shows]')]))
    return [...document.querySelectorAll<HTMLElement>('[data-rail="family"]')].map((icon) => {
      const face = faces.get(icon.dataset.family ?? '')
      return face?.dataset.shows === icon.dataset.shows && drawn(face) !== undefined && drawn(face) === drawn(icon)
    })
  })

async function openLibrary(page: Page): Promise<void> {
  await libraryButton(page).click()
  await expect(field(page)).toBeFocused()
}

/** The Library open on the list "On the left bar". */
async function openList(page: Page): Promise<void> {
  await openLibrary(page)
  await row(page).click()
  await expect(list(page)).toBeVisible()
}

/** The page loaded anew at the address it has. */
async function reloaded(page: Page): Promise<void> {
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
}

for (const { name, query } of INTERFACES) {
  test(`${name}: "Show on left bar…" ends the Library's index and opens a tick for every pack in place of the shapes; without its tick Agents leaves the bar while the Library and the list after "/" still find Orchestrator, and a reload keeps it so`, async ({ page }) => {
    const errors = await openApp(page, query)
    const before = await icons(page)
    expect(before).toContain('Agents')
    for (const pack of OFF_AT_FIRST) expect(before, pack).not.toContain(pack)

    await openLibrary(page)
    const all = await shapes(page).count()
    const packs = (await index(page)).filter((section) => section !== 'AWS')
    await expect(library(page).locator('.rail-library__index button').last()).toHaveText('Show on left bar…')
    await row(page).click()
    await expect(list(page).getByRole('heading', { name: 'On the left bar', exact: true })).toBeVisible()
    await expect(shapes(page)).toHaveCount(0)
    // A tick for each pack of the index, from A to Z whatever the order of the index; the packs on the bar are the ticked ones.
    expect(await ticks(page)).toEqual(fromAToZ(packs).map((pack) => [pack, before.includes(pack)]))
    expect((await ticks(page)).flatMap(([pack, ticked]) => (ticked ? [] : [pack]))).toEqual(OFF_AT_FIRST)

    await tick(page, 'Agents').uncheck()
    expect(await icons(page)).toEqual(before.filter((pack) => pack !== 'Agents'))
    await back(page).click()
    await expect(shapes(page)).toHaveCount(all)
    await expect(field(page)).toBeFocused()

    // The shapes of Agents are where they were: the Library finds one, and in hand it lights the Library's icon.
    await field(page).fill('orchestrator')
    await expect(lit(page)).toHaveAttribute('data-pick', 'orchestrator')
    await field(page).press('Enter')
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)).toBe('orchestrator')
    await expect(libraryButton(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-rail="family"][aria-pressed="true"]')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().placing ?? null)).toBeNull()
    await page.keyboard.press('/')
    await page.keyboard.type('orchestrator')
    await expect(page.locator('[role="dialog"] [role="option"][aria-selected="true"]')).toContainText('Orchestrator')
    await page.keyboard.press('Escape')

    await reloaded(page)
    expect(await icons(page)).toEqual(before.filter((pack) => pack !== 'Agents'))
    await openList(page)
    await expect(tick(page, 'Agents')).not.toBeChecked()
    await tick(page, 'Agents').check()
    expect(await icons(page)).toEqual(before)
    expect(errors).toEqual([])
  })
}

test('a drawing that holds an Orchestrator opens as it did before Agents left the bar: the same shapes with the same pictures and names', async ({ page }) => {
  const errors = await openApp(page, 'sample=ai-software-factory&mode=2d&shell=full')
  const drawn = () =>
    page.evaluate(() => {
      const { nodes } = window.__app.useDoc.getState().doc
      return Object.keys(nodes).map((id) => [id, nodes[id].concept ?? null, nodes[id].kind, nodes[id].art ?? null, nodes[id].label])
    })
  const before = await drawn()
  expect(before.filter(([, concept]) => concept === 'orchestrator')).toHaveLength(1)

  await openList(page)
  await tick(page, 'Agents').uncheck()
  await reloaded(page)
  expect(await icons(page)).not.toContain('Agents')
  expect(await drawn()).toEqual(before)
  expect(errors).toEqual([])
})

test.describe('at 1280 by 720, where the bar and the index have more than they show', () => {
  test.use({ viewport: { width: 1280, height: 720 } })
  const foot = (page: Page) => library(page).locator('.rail-library__foot')
  const bottom = async (of: ReturnType<typeof foot>) => {
    const box = await of.boundingBox()
    return box ? box.y + box.height : Number.NaN
  }

  for (const { name, query } of INTERFACES) {
    test(`${name}: a tick on Flow puts its icon after Access and safety and rolls the bar to it; "Untick all" leaves the bar no icon of a pack, no arrows and no gap, with the Library lit for a shape in hand; then a tick on C4 model brings that icon alone, with the doors right under it`, async ({ page }) => {
      const errors = await openApp(page, query)
      const before = await icons(page)
      await expect(page.locator('.rail__pager')).toHaveCount(1)
      await openList(page)
      await tick(page, 'Flow').check()
      const withFlow = await icons(page)
      expect(withFlow.filter((pack) => pack !== 'Flow')).toEqual(before)
      expect(withFlow[withFlow.indexOf('Access and safety') + 1]).toBe('Flow')
      await expect(icon(page, 'Flow')).toBeInViewport({ ratio: 1 })

      await list(page).getByRole('button', { name: 'Untick all', exact: true }).click()
      expect(await icons(page)).toEqual([])
      expect((await ticks(page)).filter(([, ticked]) => ticked)).toEqual([])
      await expect(page.locator('.rail__families, .rail__pager, [data-rail="more-above"], [data-rail="more-below"]')).toHaveCount(0)
      // Where the strip stood, the three doors follow the tools at once.
      const parts = await page.locator('.rail > [role="group"]').evaluateAll((groups) => groups.map((group) => [group.getAttribute('aria-label'), group.getBoundingClientRect().top, group.getBoundingClientRect().bottom] as const))
      expect(parts.map(([label]) => label)).toEqual(['Tools', 'Basic shapes and the library', 'Help'])
      expect(parts[1][1] - parts[0][2], 'no gap between the tools and the doors').toBeLessThan(16)
      // The two words over the ticks stay as they are, whatever is ticked.
      await expect(list(page).getByRole('button', { name: 'Untick all', exact: true })).toBeVisible()
      await expect(list(page).getByRole('button', { name: 'Tick all', exact: true })).toHaveCount(0)

      // The Library is the way back, and it answers for every shape meanwhile.
      await back(page).click()
      await field(page).fill('orchestrator')
      await field(page).press('Enter')
      await expect(libraryButton(page)).toHaveAttribute('aria-pressed', 'true')
      await page.keyboard.press('Escape')
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().placing ?? null)).toBeNull()

      await openList(page)
      await tick(page, 'C4 model').check()
      expect(await icons(page)).toEqual(['C4 model'])
      await expect(icon(page, 'C4 model')).toBeInViewport({ ratio: 1 })
      await expect(page.locator('.rail__pager')).toHaveCount(0)
      // The strip is as tall as its one icon: Basic shapes, the Library and AWS follow it at once.
      const lone = await icon(page, 'C4 model').boundingBox()
      const doors = await page.locator('.rail__shapes').boundingBox()
      expect((doors?.y ?? Number.NaN) - ((lone?.y ?? 0) + (lone?.height ?? 0)), 'no gap under the one icon').toBeLessThan(16)
      expect(errors).toEqual([])
    })
  }

  /** How many ticked packs stand whole on the bar at this size before the arrows come: in AI factory the bar begins lower, under the views. */
  const WHOLE = { 'AI factory': 6, Basic: 7 }
  for (const { name, query } of INTERFACES) {
    const most = WHOLE[name as keyof typeof WHOLE]
    test(`${name}: six ticked packs stand whole on the bar with no arrows, each under the picture of its row in the list; pack ${most + 1} brings the arrows and stands whole in sight; "Reset" says what it does and puts the bar back as it began`, async ({ page }) => {
      const errors = await openApp(page, query)
      const began = await icons(page)
      await openList(page)
      await grown(page)
      // The rows of packs may roll at this size; the line under them stands outside what rolls and is in sight, and the last row can be brought into sight.
      await expect(list(page).getByText('AWS, Basic shapes and the Library never leave the bar.', { exact: true })).toBeInViewport({ ratio: 1 })
      await expect(list(page).getByRole('button', { name: 'Reset', exact: true })).toBeInViewport({ ratio: 1 })
      const lastRow = list(page).getByRole('checkbox').last()
      await lastRow.scrollIntoViewIfNeeded()
      await expect(lastRow).toBeInViewport({ ratio: 1 })
      await list(page).getByRole('button', { name: 'Untick all', exact: true }).click()

      // In the bar's own order, so that each tick puts its icon last.
      const packs = ['Agents', 'Harnesses', 'Kiro', 'Models', 'Tools', 'Tests', 'C4 model', 'Abstract bindings']
      for (let count = 1; count <= most; count++) {
        await tick(page, packs[count - 1]).check()
        await expect(page.locator('[data-rail="family"]')).toHaveCount(count)
        if (count < 6) continue
        await expect(page.locator('.rail__pager'), `${count} packs`).toHaveCount(0)
        for (const pack of packs.slice(0, count)) await expect(icon(page, pack), `${pack}, one of ${count}`).toBeInViewport({ ratio: 1 })
      }
      expect(await icons(page)).toEqual(packs.slice(0, most))
      expect(await alike(page)).toEqual(packs.slice(0, most).map(() => true))

      await tick(page, packs[most]).check()
      await expect(page.locator('.rail__pager')).toHaveCount(1)
      expect(await icons(page)).toEqual(packs.slice(0, most + 1))
      await expect(icon(page, packs[most])).toBeInViewport({ ratio: 1 })

      const reset = list(page).getByRole('button', { name: 'Reset', exact: true })
      await reset.hover()
      await expect(page.getByRole('tooltip')).toHaveText('Forgets your ticks: the left bar is as it began.')
      await reset.click()
      expect(await icons(page)).toEqual(began)
      expect(await alike(page)).toEqual(began.map(() => true))
      expect(await page.evaluate(() => window.localStorage.getItem('superglass.railPacks'))).toBeNull()
      expect(errors).toEqual([])
    })
  }

  test('the row keeps the foot of the index while the names roll under it, with the soft edge over the names above it, and a name that the keys light stops clear of it', async ({ page }) => {
    const errors = await openApp(page, INTERFACES[0].query)
    await openLibrary(page)
    await grown(page)
    const indexBar = library(page).locator('.rail-library__index')
    expect(await indexBar.evaluate((el) => el.scrollHeight > el.clientHeight), 'names follow under the fold').toBe(true)
    await expect(row(page)).toBeInViewport({ ratio: 1 })
    const stood = await foot(page).boundingBox()
    expect(await bottom(foot(page))).toBe(await bottom(indexBar))
    // The soft edge is there, and it ends where the row begins.
    expect(await indexBar.evaluate((el) => [el.hasAttribute('data-more-below'), parseFloat(getComputedStyle(el, '::after').bottom) + parseFloat(getComputedStyle(el).paddingBottom)])).toEqual([true, stood?.height])

    await indexBar.hover()
    await page.mouse.wheel(0, 2000)
    await expect.poll(() => indexBar.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1)).toBe(true)
    // The row is drawn on the same line of pixels as before, and the last name is whole over it. The row's box may rest
    // a part of a pixel higher: the index is not a whole number of pixels tall, and the browser rolls by whole ones.
    const rolled = await foot(page).boundingBox()
    expect(Math.round(rolled?.y ?? Number.NaN)).toBe(Math.round(stood?.y ?? 0))
    expect(await bottom(library(page).locator('[data-section-jump]').last())).toBeLessThanOrEqual(rolled?.y ?? 0)

    // Up from the first shape is the last one: its pack's name is brought into sight, clear of the row.
    await indexBar.evaluate((el) => (el.scrollTop = 0))
    await library(page).locator('[data-section-jump]').first().click()
    await field(page).press('ArrowUp')
    const current = library(page).locator('[data-section-jump][aria-current="true"]')
    await expect(current).toHaveAttribute('data-section-jump', (await index(page)).filter((section) => section !== 'AWS').slice(-1)[0])
    await expect.poll(() => bottom(current)).toBeLessThanOrEqual(stood?.y ?? 0)
    expect(errors).toEqual([])
  })
})

test('while the list stands, Esc brings the shapes back and leaves the Library open, a name of the index brings them back at its pack, and a typed word is searched', async ({ page }) => {
  const errors = await openApp(page, INTERFACES[0].query)
  await openList(page)
  // The pointer opened the list: the keys are still the search field's.
  await expect(field(page)).toBeFocused()
  await expect(row(page)).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  await expect(list(page)).toHaveCount(0)
  await expect(shapes(page).first()).toBeVisible()
  await expect(field(page)).toBeFocused()
  await expect(row(page)).toHaveAttribute('aria-expanded', 'false')

  await row(page).click()
  await library(page).locator('[data-section-jump="Kiro"]').click()
  await expect(list(page)).toHaveCount(0)
  await expect(library(page).locator('[data-section-jump][aria-current="true"]')).toHaveAttribute('data-section-jump', 'Kiro')
  await expect(lit(page)).toHaveAttribute('data-pick', /^kiro-/)
  await expect(lit(page)).toBeInViewport()

  await row(page).click()
  await page.keyboard.type('merge')
  await expect(list(page)).toHaveCount(0)
  await expect(lit(page)).toHaveAttribute('data-pick', 'merge-queue')
  // Esc takes the word back, and the next one closes the Library.
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(library(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('by keys alone: Shift+Tab from the search field is on "Show on left bar…", Enter opens the list with the keys on its first tick, Space takes the tick off, a typed letter goes on in the search field, and Esc goes back to the shapes and then closes the Library', async ({ page }) => {
  const errors = await openApp(page, INTERFACES[0].query)
  const before = await icons(page)
  await libraryButton(page).focus()
  await page.keyboard.press('Enter')
  await expect(field(page)).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(row(page)).toBeFocused()
  await page.keyboard.press('Enter')
  const [first, second] = await index(page)
  await expect(tick(page, first)).toBeFocused()
  await page.keyboard.press('Space')
  await expect(tick(page, first)).not.toBeChecked()
  expect(await icons(page)).toEqual(before.filter((pack) => pack !== first))
  await page.keyboard.press('Tab')
  await expect(tick(page, second)).toBeFocused()

  await page.keyboard.press('k')
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('k')
  await expect(list(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveValue('')

  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Enter')
  await expect(tick(page, first)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(list(page)).toHaveCount(0)
  await expect(field(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(library(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('by category the index has no such row, the bar shows the categories whatever was ticked, and the bar and the Library are named for a screen reader as before', async ({ page }) => {
  const errors = await openApp(page, INTERFACES[0].query)
  await expect(page.locator('.rail__families')).toHaveAttribute('aria-label', 'Packs of shapes')
  await expect(libraryButton(page)).toHaveAttribute('aria-label', 'Library. Search every shape')
  await openList(page)
  await list(page).getByRole('button', { name: 'Untick all', exact: true }).click()
  expect(await icons(page)).toEqual([])

  await word(page, 'By category').click()
  await expect(list(page)).toHaveCount(0)
  await expect(row(page)).toHaveCount(0)
  await expect(shapes(page).first()).toBeVisible()
  // The names of the index above “AWS”: under it stand the packs of cloud makers, which are no categories.
  const names = await index(page)
  const categories = names.slice(0, names.indexOf('AWS')).filter((section) => !GENERAL.includes(section))
  expect(await icons(page)).toEqual(categories)
  expect(categories).toContain('Agents')
  await expect(page.locator('.rail__families')).toHaveAttribute('aria-label', 'Factory shapes')
  await expect(libraryButton(page)).toHaveAttribute('aria-label', 'Library. Search every shape, with the flow and architecture sets')

  await word(page, 'By pack').click()
  await expect(row(page)).toBeVisible()
  expect(await icons(page)).toEqual([])
  expect(errors).toEqual([])
})
