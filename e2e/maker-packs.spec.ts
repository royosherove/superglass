import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SHAPE } from '../src/factory/words/leanLines.ts'
import { byCategory, lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The packs of a cloud maker's services: the shapes of each are found after "/" by their whole names in both
 * interfaces, the Library lists them by pack and shows the pack's page, and the left bar has no icon for the pack
 * until its row in the list "On the left bar" is ticked.
 */

/**
 * Each pack by its folder, in the order in which the packs join the left bar, which is their order under "AWS" in
 * the Library: what three everyday words lit before the pack came (the title of each row). One more pack joins by one line.
 */
const FOLDERS: readonly { folder: string; stillLit: Readonly<Record<string, string>> }[] = [
  { folder: 'cloudflare', stillLit: { worker: 'Factory worker', queue: 'Queue', cache: 'Cache' } },
  { folder: 'azure', stillLit: { function: 'Function', storage: 'Storage', database: 'Database' } },
  { folder: 'gcp', stillLit: { cloud: 'Cloud', storage: 'Storage', function: 'Function' } },
]

const INTERFACES = [
  { name: 'AI factory', query: 'sample=tiny&mode=2d' },
  { name: 'Basic', query: 'app=basic&sample=tiny&mode=2d' },
]
const SHELLS = [
  { name: 'the simple UI', shell: 'lean' },
  { name: 'the classic UI', shell: 'full' },
]

const builtin = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../builtin/${path}`, import.meta.url), 'utf8')) as T
/** The shapes of a pack as their files say them, in the catalogue's order. */
const shapesOf = (folder: string) =>
  readdirSync(new URL(`../builtin/${folder}/shapes/`, import.meta.url))
    .map((file) => ({ id: file.replace(/\.json$/, ''), ...builtin<{ name: string; label: string; hint: string; order: number }>(`${folder}/shapes/${file}`) }))
    .sort((one, other) => one.order - other.order)
/** Each pack with what it says of itself in the small file of its folder, its shapes and the first of them, once for each interface. */
const CASES = FOLDERS.flatMap(({ folder, stillLit }) => {
  const PACK = builtin<{ name: string; about: string; use: string; together: string }>(`${folder}/superglass-pack.json`)
  const SHAPES = shapesOf(folder)
  return INTERFACES.map((ui) => ({ ...ui, PACK, SHAPES, FIRST: SHAPES[0], STILL_LIT: stillLit }))
})
/** The packs in their order, each by its name with its shapes. */
const MAKERS = FOLDERS.map(({ folder }) => ({ name: builtin<{ name: string }>(`${folder}/superglass-pack.json`).name, shapes: shapesOf(folder) }))

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const litRow = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const library = (page: Page) => page.locator('.rail-library')
const field = (page: Page) => page.getByRole('combobox', { name: 'Search concepts' })
const icons = (page: Page) => page.locator('[data-rail="family"]').evaluateAll((all) => all.map((one) => one.getAttribute('data-family') ?? ''))
const packPage = (page: Page) => library(page).locator('[data-pack-page]')
const list = (page: Page) => page.getByRole('group', { name: 'On the left bar', exact: true })
const tick = (page: Page, pack: string) => list(page).getByRole('checkbox', { name: pack, exact: true })

/** The icons of the left bar once their count stands still: the bar is drawn in more than one frame. */
async function iconsAtRest(page: Page): Promise<string[]> {
  let last = -1
  await expect.poll(async () => {
    const now = (await icons(page)).length
    const still = now === last
    last = now
    return still
  }).toBe(true)
  return icons(page)
}

async function openLibrary(page: Page): Promise<void> {
  await page.locator('[data-rail="library"]').click()
  await expect(field(page)).toBeFocused()
}

/** The Library open on the list "On the left bar". */
async function openList(page: Page): Promise<void> {
  await openLibrary(page)
  await library(page).getByRole('button', { name: 'Show on left bar…', exact: true }).click()
  await expect(list(page)).toBeVisible()
}

/** Types after "/" with nothing selected: with a shape selected AI factory would lay the new one at once, joined to it. */
async function typeAfterSlash(page: Page, typed: string): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  await page.keyboard.press('/')
  await page.keyboard.type(typed)
}

for (const { name, query, PACK, SHAPES, FIRST, STILL_LIT } of CASES) {
  for (const { name: ui, shell } of SHELLS) {
    test(`${name}, ${ui}: each shape of ${PACK.name} ${shell === 'lean' ? 'is put on the drawing' : 'is taken in hand'} by its whole name typed after the slash, and one that is laid is its own shape under the service's name; the everyday words still light the rows that they lit`, async ({ page }) => {
      // Every name of the pack is typed whole: a pack of forty names takes longer than a case's usual time on a busy machine.
      test.slow()
      const errors = await openApp(page, `${query}&shell=${shell}`)

      for (const { id, name: whole } of SHAPES) {
        await typeAfterSlash(page, whole.toLowerCase())
        await expect(litRow(page), whole).toContainText(whole)
        const shapes = await nodeCount(page)
        await page.keyboard.press('Enter')
        // In the simple UI the same Return puts the shape on the drawing, as a shape of its own.
        if (shell === 'lean') await expect.poll(async () => [await nodeCount(page), await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as { concept?: string }[]).at(-1)?.concept)], whole).toEqual([shapes + 1, id])
        else await expect.poll(() => inHand(page), whole).toBe(id)
        if (id === FIRST.id) continue
        // Escape lets the shape go again.
        await page.keyboard.press('Escape')
        await expect.poll(() => inHand(page), whole).toBeNull()
      }

      await typeAfterSlash(page, FIRST.name.toLowerCase())
      const before = await nodeCount(page)
      await page.keyboard.press('Enter')
      if (shell === 'full') {
        await expect.poll(() => inHand(page)).toBe(FIRST.id)
        const centre = await stageCentre(page)
        await page.mouse.click(centre.x + 260, centre.y + 220)
      }
      await expect.poll(() => nodeCount(page)).toBe(before + 1)
      const [laid] = await lastNodeIds(page, 1)
      // The new shape's name is being edited: leave it as it is.
      await page.keyboard.press('Escape')
      await expect
        .poll(() => page.evaluate((id) => (({ concept, label }) => ({ concept, label }))(window.__app.useDoc.getState().doc.nodes[id]), laid))
        .toEqual({ concept: FIRST.id, label: FIRST.label })

      for (const [typed, title] of Object.entries(STILL_LIT)) {
        await typeAfterSlash(page, typed)
        await expect(litRow(page), typed).toContainText(title)
        await page.keyboard.press('Escape')
        await expect(litRow(page)).toHaveCount(0)
      }
      expect(errors).toEqual([])
    })
  }

  test(`${name}: the Library by pack lists ${PACK.name} with its shapes and opens its page; the left bar has no icon for it until its row in On the left bar is ticked, and Reset takes the icon away again`, async ({ page }) => {
    const errors = await openApp(page, query)
    const began = await iconsAtRest(page)
    expect(began).not.toContain(PACK.name)

    await openLibrary(page)
    const index = await library(page).locator('[data-section-jump]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-section-jump')))
    // The index ends with “AWS” and then the packs of cloud makers in their order: none stands above “AWS”.
    expect(index.slice(index.indexOf('AWS'))).toEqual(['AWS', ...MAKERS.map((maker) => maker.name)])
    await library(page).locator(`[data-section-jump="${PACK.name}"]`).click()
    expect(await library(page).locator(`[data-section="${PACK.name}"] [data-pick]`).evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-pick')))).toEqual(SHAPES.map((shape) => shape.id))

    const title = await library(page).getByRole('button', { name: `About ${PACK.name}`, exact: true }).boundingBox()
    if (!title) throw new Error('the title of the pack is not in sight')
    await page.mouse.click(title.x + title.width / 2, title.y + title.height / 2)
    const pack = packPage(page)
    await expect(pack.getByRole('heading', { level: 3 })).toHaveText(PACK.name)
    await expect(pack.locator('p')).toHaveText([PACK.about, PACK.use, PACK.together])
    await expect(pack.locator('.pick__name')).toHaveText(SHAPES.map((shape) => shape.name))
    await expect(pack).not.toContainText('trademark')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(library(page)).toHaveCount(0)

    await openList(page)
    await expect(tick(page, PACK.name)).not.toBeChecked()
    await tick(page, PACK.name).check()
    await expect.poll(() => icons(page)).toHaveLength(began.length + 1)
    const icon = page.locator(`[data-rail="family"][data-family="${PACK.name}"]`)
    await expect(icon).toHaveAttribute('data-shows', FIRST.id)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await icon.click({ button: 'right' })
    expect(await page.locator('.rail-flyout [data-section]').evaluateAll((all) => all.map((one) => one.getAttribute('data-section')))).toEqual([PACK.name])
    expect(await page.locator('.rail-flyout [data-pick]').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-pick')))).toEqual(SHAPES.map((shape) => shape.id))
    await page.keyboard.press('Escape')

    await openList(page)
    await list(page).getByRole('button', { name: 'Reset', exact: true }).click()
    await expect.poll(() => icons(page)).toEqual(began)
    await expect(tick(page, PACK.name)).not.toBeChecked()
    expect(errors).toEqual([])
  })
}

test('the index of the Library ends with AWS and then each cloud maker’s pack with its count, by pack and by category, each maker’s row drawing its maker alone, whole beside its count, and heard under the pack’s whole name; by keys alone a maker’s name brings its section with its first shape lit, and a typed word lists its matches after those of AWS', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  // The one press of the pointer: every step after it is a key.
  await openLibrary(page)
  const names = MAKERS.map((maker) => maker.name)
  const word = (listing: string) => page.getByRole('radiogroup', { name: 'Group shapes' }).getByRole('radio', { name: listing, exact: true })
  /** The names of the index from “AWS” on, each with the count that it shows. */
  const area = async () => {
    const rows = await library(page).locator('[data-section-jump]').evaluateAll((all) => all.map((row) => [row.getAttribute('data-section-jump'), row.querySelector('.rail-library__count')?.textContent ?? null]))
    return rows.slice(rows.findIndex(([section]) => section === 'AWS'))
  }
  /** The sections of the list from “AWS” on, each with the count of its shapes. */
  const fromAws = async () => {
    const all = await library(page).locator('[data-section]').evaluateAll((sections) => sections.map((section) => [section.getAttribute('data-section'), String(section.querySelectorAll('[data-pick]').length)]))
    return all.slice(all.findIndex(([section]) => section === 'AWS'))
  }
  /** The keys from the search field to the name of the pack at `at`: Shift+Tab is on the index, End on its last row, Up walks the names. */
  const toName = async (at: number, rowsUnder: number) => {
    await field(page).press('Shift+Tab')
    await page.keyboard.press('End')
    for (let up = 0; up < names.length - 1 - at + rowsUnder; up++) await page.keyboard.press('ArrowUp')
    await expect(library(page).locator(`[data-section-jump="${names[at]}"]`)).toBeFocused()
  }

  for (const listing of ['By pack', 'By category']) {
    if (listing === 'By category') {
      await page.keyboard.press('Tab')
      await page.keyboard.press('ArrowRight')
      await expect(word(listing)).toBeChecked()
      await expect(field(page)).toBeFocused()
    }
    // By pack one row stands under the names: “Show on left bar…”.
    const rowsUnder = listing === 'By pack' ? 1 : 0
    const [aws, ...makers] = await area()
    expect([aws[0], Number(aws[1]) > 0], listing).toEqual(['AWS', true])
    expect(makers, listing).toEqual(MAKERS.map((maker) => [maker.name, String(maker.shapes.length)]))
    // A maker's row draws a word that begins the pack's name and is shorter; a screen reader hears the whole name with the count; no name of the area is cut.
    for (const maker of MAKERS) {
      const row = library(page).locator(`[data-section-jump="${maker.name}"]`)
      const drawn = (await row.locator('.rail-library__name').textContent()) ?? ''
      expect([drawn.length > 0 && drawn.length < maker.name.length, maker.name.startsWith(drawn)], `${listing}: ${maker.name} draws “${drawn}”`).toEqual([true, true])
      await expect(row, listing).toHaveAccessibleName(`${maker.name} ${maker.shapes.length}`)
    }
    const cut = await library(page).locator('[data-section-jump] .rail-library__name').evaluateAll((all) => all.filter((name) => name.scrollWidth > name.clientWidth).map((name) => name.textContent))
    expect(cut.filter((name) => name === 'AWS' || MAKERS.some((maker) => maker.name.startsWith(name ?? '?'))), `${listing}: names of the area that are cut`).toEqual([])

    for (const [at, maker] of MAKERS.entries()) {
      await toName(at, rowsUnder)
      await page.keyboard.press('Enter')
      await expect(field(page)).toBeFocused()
      await expect(library(page).locator('[data-section-jump][aria-current="true"]')).toHaveAttribute('data-section-jump', maker.name)
      await expect(library(page).locator('[data-pick][data-active]')).toHaveAttribute('data-pick', maker.shapes[0].id)
      await expect(library(page).locator(`[data-section="${maker.name}"] [data-pick]`).first()).toBeInViewport()
      if (listing !== 'By pack') continue
      // By pack the Right arrow on the name opens the pack's page, and Esc brings the shapes back.
      await toName(at, rowsUnder)
      await page.keyboard.press('ArrowRight')
      await expect(packPage(page).getByRole('heading', { level: 3 })).toHaveText(maker.name)
      await page.keyboard.press('Escape')
      await expect(packPage(page)).toHaveCount(0)
      await expect(field(page)).toBeFocused()
    }

    await page.keyboard.type('queue')
    // The counts of the index once they stand still.
    let last = ''
    await expect.poll(async () => {
      const now = JSON.stringify(await area())
      const still = now === last
      last = now
      return still
    }).toBe(true)
    const listed = await fromAws()
    expect(listed.map(([section]) => section), listing).toEqual(['AWS', ...names.filter((name) => listed.some(([section]) => section === name))])
    expect(listed.length, listing).toBeGreaterThan(1)
    const counts = new Map(listed.map(([section, count]) => [section, count]))
    expect(await area(), listing).toEqual(['AWS', ...names].map((name) => [name, counts.get(name) ?? null]))
    // The first Esc clears what was typed.
    await page.keyboard.press('Escape')
    await expect(field(page)).toHaveValue('')
  }
  expect(errors).toEqual([])
})

const COLUMN = '.lean-shapes .lean-shapes__names'
const ROLL = `${COLUMN} .lean-shapes__groups`
const AREA = `${COLUMN} .lean-shapes__cloud`
const NAMES = `${COLUMN} .lean-shapes__group:not(.lean-shapes__door)`
const DOOR = `${AREA} .lean-shapes__door`
const heardAs = (maker: (typeof MAKERS)[number]) => `${maker.name} ${maker.shapes.length}`
/** The list of shapes of the simple UI, open, its names at rest; how many they are. */
async function listOpen(page: Page, grouped: string): Promise<{ errors: string[]; names: number }> {
  if (grouped === 'by category') await byCategory(page)
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=lean')
  await page.locator(`[data-testid="lean-tools"] button:has(.k-btn__label:text-is("${SHAPE}"))`).click()
  await expect(page.locator('.lean-shapes input')).toBeFocused()
  await page.locator('.lean-shapes').evaluate((panel) => Promise.all(panel.getAnimations().map((one) => one.finished)))
  // The names once their count stands still.
  let last = -1
  await expect.poll(async () => {
    const now = await page.locator(NAMES).count()
    const still = now === last && now > 0
    last = now
    return still
  }).toBe(true)
  return { errors, names: last }
}
/** The box of one thing of the page, [its top, its foot], to a tenth of a pixel. */
const span = (page: Page, pick: string) => page.locator(pick).evaluate((el) => [el.getBoundingClientRect().top, el.getBoundingClientRect().bottom].map((n) => Math.round(n * 10) / 10))

test.describe('at 1280 by 720, where the names of the list of shapes are more than the room in which they roll', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  for (const grouped of ['by pack', 'by category']) {
    test(`the simple UI, ${grouped}: at the foot of the names of the list of shapes, under those that roll and in sight as the list opens, stand the words Cloud services, the door of AWS and then each cloud maker with the count of its shapes; by keys alone a maker’s name shows its pack’s shapes with the first lit, and the area stays where it stood`, async ({ page }) => {
      const { errors, names } = await listOpen(page, grouped)

      // The words stand once, right over the door, and take no press; the area ends the column: the door and then each maker, heard under its whole name; none of them rolls.
      const words = page.locator(`${AREA} .lean-shapes__area`)
      await expect(words).toHaveCount(1)
      expect(await words.evaluate((el) => [el.textContent, el.closest('button'), el.querySelector('button, [tabindex]'), el.getAttribute('tabindex'), el.nextElementSibling?.matches('.lean-shapes__door')])).toEqual(['Cloud services', null, null, null, true])
      const ends = await page.locator(`${COLUMN} button`).evaluateAll((all, makers) => all.slice(-1 - makers).map((one) => [one.classList.contains('lean-shapes__door') ? 'the door' : one.getAttribute('aria-label'), one.closest('.lean-shapes__groups') === null, one.closest('.lean-shapes__cloud') !== null]), MAKERS.length)
      expect(ends).toEqual([['the door', true, true], ...MAKERS.map((maker) => [heardAs(maker), true, true])])
      await expect(page.locator(`${ROLL} button[aria-label], ${ROLL} .lean-shapes__door`), 'no maker and no door among the names that roll').toHaveCount(0)
      for (const maker of MAKERS) {
        const name = page.locator(AREA).getByRole('button', { name: heardAs(maker), exact: true })
        const [drawn, room, needs] = await name.locator('.lean-shapes__group-name').evaluate((el) => [el.textContent ?? '', el.clientWidth, el.scrollWidth] as const)
        expect([drawn.length > 0 && drawn.length < maker.name.length, maker.name.startsWith(drawn), needs <= room], `${maker.name} draws “${drawn}”, whole`).toEqual([true, true, true])
      }
      // As the list opens, nothing rolled: the area is whole in the window, inside the list, with its words, the door and every maker.
      const [list, area] = [await span(page, '.lean-shapes'), await span(page, AREA)]
      expect([await page.locator(ROLL).evaluate((el) => el.scrollTop), area[0] >= list[0], area[1] <= list[1]], 'the area is inside the list').toEqual([0, true, true])
      await expect(words).toBeInViewport({ ratio: 1 })
      await expect(page.locator(DOOR)).toBeInViewport({ ratio: 1 })
      for (const maker of MAKERS) await expect(page.locator(AREA).getByRole('button', { name: heardAs(maker), exact: true })).toBeInViewport({ ratio: 1 })

      // By keys, with the keyboard in the field: Right until the last name is lit, where it stops; its pack's shapes stand at the right, the first lit.
      const lit = page.locator(`${NAMES}[aria-current="true"]`)
      for (let n = 0; n < names + 2; n++) await page.keyboard.press('ArrowRight')
      const [end, before] = [MAKERS.at(-1)!, MAKERS.at(-2)]
      await expect(lit).toHaveAccessibleName(heardAs(end))
      await expect(lit).toBeInViewport({ ratio: 1 })
      const rows = page.locator('.lean-shapes [role="option"]')
      await expect.poll(() => rows.evaluateAll((all) => all.map((row) => row.getAttribute('data-command')))).toEqual(end.shapes.map((shape) => `insert.concept.${shape.id}`))
      await expect(rows.first()).toHaveAttribute('aria-selected', 'true')
      // Left once: the maker before it, or the last name of the roll, which the roll brings into sight.
      await page.keyboard.press('ArrowLeft')
      if (before) await expect(lit).toHaveAccessibleName(heardAs(before))
      else expect(await lit.getAttribute('aria-label')).toBeNull()
      for (let n = 1; n < MAKERS.length; n++) await page.keyboard.press('ArrowLeft')
      await expect(page.locator(`${ROLL} .lean-shapes__group`).last()).toHaveAttribute('aria-current', 'true')
      await expect(lit).toBeInViewport({ ratio: 1 })
      expect([await span(page, AREA), await span(page, '.lean-shapes')], 'the area and the list stand where they stood').toEqual([area, list])
      // A press on the door opens AWS's services, and the list closes.
      await page.locator(DOOR).click()
      await expect(page.locator('.lean-shapes')).toHaveCount(0)
      expect(errors).toEqual([])
    })
  }

  test('the simple UI: with the door of AWS and three cloud makers, one to a line, the area takes no more than a third of the height of the names’ column, and what stands under the list stands where it stood before the list opened', async ({ page }) => {
    const under = () => page.locator('[data-testid="lean-tools"], [data-testid="lean-foot"]').evaluateAll((all) => all.map((one) => [one.getBoundingClientRect().top, one.getBoundingClientRect().bottom]))
    const errors = await openApp(page, 'sample=tiny&mode=2d&shell=lean')
    await expect(page.locator('[data-testid="lean-tools"]')).toBeVisible()
    const stood = await under()
    await page.locator(`[data-testid="lean-tools"] button:has(.k-btn__label:text-is("${SHAPE}"))`).click()
    await expect(page.locator('.lean-shapes input')).toBeFocused()
    await page.locator('.lean-shapes').evaluate((panel) => Promise.all(panel.getAnimations().map((one) => one.finished)))
    await expect(page.locator(`${AREA} .lean-shapes__makers > li`)).toHaveCount(MAKERS.length)
    expect([stood.length, await under()], 'the tool line and the foot line').toEqual([2, stood])
    // Where fewer than three makers come with the app, the last maker's row is drawn again until three stand: a measure, no row of the app.
    const [area, column, lines] = await page.locator(AREA).evaluate((el, short) => {
      const last = el.querySelector('.lean-shapes__makers > li:last-child')!
      for (let n = 0; n < short; n++) last.after(last.cloneNode(true))
      const tops = [...el.querySelectorAll('.lean-shapes__makers > li')].map((row) => Math.round(row.getBoundingClientRect().top))
      return [el.getBoundingClientRect().height, el.parentElement!.getBoundingClientRect().height, new Set(tops).size]
    }, Math.max(0, 3 - MAKERS.length))
    expect([lines, area <= column / 3], `the area is ${Math.round(area)} px of a column of ${Math.round(column)} px`).toEqual([Math.max(3, MAKERS.length), true])
    expect(errors).toEqual([])
  })

  for (const grouped of ['by pack', 'by category']) {
    test(`the simple UI, ${grouped}: the soft edge of the names that roll fades names of the roll alone: at the head, on the way and at the end of the roll the words Cloud services, the door of AWS and every cloud maker stand whole under the roll’s foot, where they stood, and the roll draws nothing outside its own box`, async ({ page }) => {
      const { errors } = await listOpen(page, grouped)
      /** The roll: its box, which of its edges are soft and how high each wash is; and the boxes of the area's rows. */
      const read = () =>
        page.locator(COLUMN).evaluate((column) => {
          const roll = column.querySelector('.lean-shapes__groups')!
          const tenth = (n: number) => Math.round(n * 10) / 10
          const boxOf = (el: Element) => [tenth(el.getBoundingClientRect().top), tenth(el.getBoundingClientRect().bottom)]
          const wash = (which: '::before' | '::after') => (getComputedStyle(roll, which).content === 'none' ? 0 : parseFloat(getComputedStyle(roll, which).height))
          return {
            roll: boxOf(roll),
            soft: [roll.hasAttribute('data-more-above'), roll.hasAttribute('data-more-below')],
            washes: [wash('::before') > 0, wash('::after') > 0],
            clips: getComputedStyle(roll).overflowY,
            rows: [...column.querySelectorAll('.lean-shapes__cloud .lean-shapes__area, .lean-shapes__cloud button')].map(boxOf),
          }
        })
      const clear = (now: Awaited<ReturnType<typeof read>>): boolean[] => now.rows.map(([top]) => top >= now.roll[1])
      // As the list opens the foot of the roll is soft: names follow under its fold.
      const opened = await read()
      expect([opened.soft, opened.washes, opened.clips, opened.rows.length], 'the foot alone is soft, and the roll cuts what it draws at its own box').toEqual([[false, true], [false, true], 'auto', 2 + MAKERS.length])
      expect(clear(opened), 'every row of the area begins under the roll’s foot').toEqual(opened.rows.map(() => true))
      for (const row of await page.locator(`${AREA} .lean-shapes__area, ${AREA} button`).all()) await expect(row).toBeInViewport({ ratio: 1 })
      // On the way both edges are soft, at the end the head alone: the area stands where it stood, clear of the roll.
      const [x, y] = await page.locator(ROLL).evaluate((el) => [el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2, el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2])
      await page.mouse.move(x, y, { steps: 3 })
      await page.mouse.wheel(0, 12)
      await expect.poll(async () => (await read()).soft, { message: 'on the way' }).toEqual([true, true])
      const onTheWay = await read()
      expect([onTheWay.washes, onTheWay.roll, onTheWay.rows, clear(onTheWay)]).toEqual([[true, true], opened.roll, opened.rows, opened.rows.map(() => true)])
      await page.mouse.wheel(0, 4000)
      await expect.poll(async () => (await read()).soft, { message: 'at the end' }).toEqual([true, false])
      const atTheEnd = await read()
      expect([atTheEnd.washes, atTheEnd.roll, atTheEnd.rows, clear(atTheEnd)]).toEqual([[true, false], opened.roll, opened.rows, opened.rows.map(() => true)])
      expect(errors).toEqual([])
    })
  }
})

test.describe('in a window 1280 wide and 480, 600 or 800 high, at the usual text and at 150 per cent, where the names of the list of shapes keep room for three names', () => {
  const TEXT_KEY = 'superglass.textSize'
  const HEIGHTS = [480, 600, 800]
  /** The two ends: the highest window at the usual text, where the area stands under the roll, and the lowest at the largest text, where it has given way. Between them the page says which. */
  const HIGH = { height: 800, text: 0 }
  const LOW = { height: 480, text: 150 }
  const said = ({ height, text }: { height: number; text: number }) => `1280 by ${height}${text ? ` with the text at ${text} per cent` : ''}`
  /** The list of shapes of the simple UI, open in a window that high, the text at that step. */
  async function listAt(page: Page, { height, text }: { height: number; text: number }, grouped: string) {
    await page.setViewportSize({ width: 1280, height })
    if (text) await page.addInitScript(([key, step]) => void (window === window.top && window.localStorage.setItem(key, JSON.stringify({ step }))), [TEXT_KEY, String(text)])
    return listOpen(page, grouped)
  }
  /** The names' column as the page lays it: whether the column itself rolls (the area has given way), the box in which the names roll, and what stands whole in it. */
  const read = (page: Page) =>
    page.locator(COLUMN).evaluate((column) => {
      const tenth = (n: number) => Math.round(n * 10) / 10
      const roll = column.querySelector('.lean-shapes__groups')!
      const gaveWay = getComputedStyle(column).overflowY === 'auto'
      const box = (gaveWay ? column : roll).getBoundingClientRect()
      const list = column.closest('.lean-shapes')!.getBoundingClientRect()
      const within = (el: Element, of: DOMRect) => el.getBoundingClientRect().top >= of.top - 0.5 && el.getBoundingClientRect().bottom <= Math.min(of.bottom, window.innerHeight) + 0.5
      const names = [...roll.querySelectorAll('.lean-shapes__group')]
      const area = [...column.querySelectorAll('.lean-shapes__cloud .lean-shapes__area, .lean-shapes__cloud button')]
      const lit = column.querySelector('[aria-current="true"]')
      return {
        gaveWay,
        rollsAlone: getComputedStyle(roll).overflowY === 'auto',
        room: tenth(box.height),
        name: tenth(names[0].getBoundingClientRect().height),
        names: names.length,
        wholeNames: names.filter((name) => within(name, box)).length,
        lit: lit ? [lit.getAttribute('aria-label') ?? lit.querySelector('.lean-shapes__group-name')?.textContent, within(lit, box)] : null,
        area: area.map((row) => [tenth(row.getBoundingClientRect().top), tenth(row.getBoundingClientRect().bottom)]),
        areaInList: area.map((row) => within(row, list)),
        areaInRoll: area.map((row) => within(row, box)),
        lastName: tenth(names.at(-1)!.getBoundingClientRect().bottom),
        keyboard: document.activeElement?.matches('.lean-shapes__door') ? 'the door' : document.activeElement?.tagName,
      }
    })
  /** The wheel, over the names, to the end of what rolls. */
  async function wheelToTheEnd(page: Page) {
    const [x, y] = await page.locator(ROLL).evaluate((el) => [el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2, el.getBoundingClientRect().top + 10])
    await page.mouse.move(x, y, { steps: 3 })
    await page.mouse.wheel(0, 4000)
    await expect
      .poll(
        () =>
          page.locator(COLUMN).evaluate((column) => {
            const box = getComputedStyle(column).overflowY === 'auto' ? column : column.querySelector('.lean-shapes__groups')!
            return box.scrollTop + box.clientHeight >= box.scrollHeight - 1
          }),
        { message: 'what rolls is at its end' },
      )
      .toBe(true)
  }
  const under = (page: Page) => page.locator('[data-testid="lean-tools"], [data-testid="lean-foot"]').evaluateAll((all) => all.map((one) => [one.getBoundingClientRect().top, one.getBoundingClientRect().bottom]))

  const SIZES = [...HEIGHTS.flatMap((height) => [0, 150].map((text) => ({ height, text, grouped: 'by pack' }))), { ...HIGH, grouped: 'by category' }, { ...LOW, grouped: 'by category' }]
  for (const size of SIZES) {
    test(`the simple UI, ${size.grouped}, at ${said(size)}: the names roll in the whole column or in room for three names at the least; where the cloud services stand under them they are whole in the list and stay where they stood; where they have given way they end the roll, and the wheel, the arrows and Tab reach the door of AWS and every cloud maker`, async ({ page }) => {
      const { errors, names } = await listAt(page, size, size.grouped)
      const opened = await read(page)
      const stood = await under(page)
      // The two ends are said, so that neither state is held by no size; between them the page says which it is.
      if (size.height === HIGH.height && size.text === HIGH.text) expect(opened.gaveWay, 'with room the area stands under the roll').toBe(false)
      if (size.height === LOW.height && size.text === LOW.text) expect(opened.gaveWay, 'without room the area has given way').toBe(true)
      // One box rolls, never both; it holds three names whole, or every name; the lit name is whole in it.
      expect([opened.rollsAlone, opened.names], 'the names alone roll, or the column does').toEqual([!opened.gaveWay, names - MAKERS.length])
      expect([opened.wholeNames >= Math.min(3, opened.names), opened.room >= Math.min(3, opened.names) * opened.name - 0.5, opened.lit?.[1]], `${opened.wholeNames} names whole in ${opened.room} px, a name ${opened.name} px`).toEqual([true, true, true])
      expect(opened.area.length).toBe(2 + MAKERS.length)

      if (!opened.gaveWay) {
        // The area stands under the roll: whole in the list and in the window, and in the same boxes after the names rolled to their end.
        expect(opened.areaInList, 'the words, the door and every maker are whole in the list').toEqual(opened.area.map(() => true))
        await wheelToTheEnd(page)
        const atTheEnd = await read(page)
        expect([atTheEnd.gaveWay, atTheEnd.area, atTheEnd.areaInList]).toEqual([false, opened.area, opened.areaInList])
        expect(await under(page), 'the tool line and the foot line').toEqual(stood)
        await page.keyboard.press('Escape')
        await expect(page.locator('.lean-shapes')).toHaveCount(0)
        expect([stood.length, await under(page)], 'the tool line and the foot line, as without the list').toEqual([2, stood])
        expect(errors).toEqual([])
        return
      }

      // The area has given way: the wheel to the end brings its words, the door and every maker whole into sight, in their order right under the last name.
      await wheelToTheEnd(page)
      const atTheEnd = await read(page)
      expect([atTheEnd.areaInRoll, atTheEnd.area.every(([top], at) => top >= (at === 0 ? atTheEnd.lastName : atTheEnd.area[at - 1][1]) - 0.5)], 'the area ends what rolls').toEqual([opened.area.map(() => true), true])
      expect(atTheEnd.area[0][0] - atTheEnd.lastName, 'right under the last name').toBeLessThan(atTheEnd.name)

      // Right from the field until the last name is lit stops on the last maker, whole in sight, its pack's shapes at the right with the first lit.
      await page.locator(ROLL).evaluate((el) => void el.parentElement!.scrollTo(0, 0))
      for (let n = 0; n < names + 1; n++) await page.keyboard.press('ArrowRight')
      const last = MAKERS.at(-1)!
      await expect.poll(async () => (await read(page)).lit).toEqual([heardAs(last), true])
      await expect(page.locator('.lean-shapes [role="option"]')).toHaveCount(last.shapes.length)
      await expect(page.locator('.lean-shapes [role="option"]').first()).toHaveAttribute('aria-selected', 'true')
      // Left once for each maker lights the last name that is no maker's, whole in sight.
      for (let n = 0; n < MAKERS.length; n++) await page.keyboard.press('ArrowLeft')
      const before = await read(page)
      expect([MAKERS.some((maker) => heardAs(maker) === before.lit?.[0]), before.lit?.[1]], `${before.lit?.[0]} is lit`).toEqual([false, true])

      // Tab from the field reaches the door, which is then whole in sight; the key that presses a button closes the list and opens the door.
      await page.locator(ROLL).evaluate((el) => void el.parentElement!.scrollTo(0, 0))
      for (let n = 0; n < names + 2 && (await read(page)).keyboard !== 'the door'; n++) await page.keyboard.press('Tab')
      const onTheDoor = await read(page)
      expect([onTheDoor.keyboard, onTheDoor.areaInRoll[1]], 'the keyboard is on the door, whole in sight').toEqual(['the door', true])
      expect(await under(page), 'the tool line and the foot line').toEqual(stood)
      await page.keyboard.press('Enter')
      await expect(page.locator('.lean-shapes')).toHaveCount(0)
      await expect(page.getByRole('combobox', { name: 'Search AWS services' })).toBeFocused()
      expect(errors).toEqual([])
    })
  }

  for (const size of [HIGH, LOW]) {
    test(`the simple UI, at ${said(size)}: the row of AWS ends in three dots and is heard as a row that opens a list of its own, with the cloud services ${size === HIGH ? 'under the names' : 'rolled with the names'}; a cloud maker is heard as before`, async ({ page }) => {
      const { errors } = await listAt(page, size, 'by pack')
      expect((await read(page)).gaveWay).toBe(size === LOW)
      const door = page.locator(DOOR)
      // What the row draws: the name of the command, right after it the dots that “Shape…” ends with, and the count at its right; the name with its dots needs no more room than it has.
      const drawn = await door.evaluate((row) => {
        const part = (pick: string) => row.querySelector(pick)!
        const box = (pick: string) => [part(pick).getBoundingClientRect().left, part(pick).getBoundingClientRect().right].map((n) => Math.round(n * 10) / 10)
        return { name: part('.lean-shapes__group-name').textContent ?? '', mark: part('.lean-shapes__opens').textContent, count: part('.lean-shapes__count').textContent ?? '', room: [part('.lean-shapes__group-name').clientWidth, part('.lean-shapes__group-name').scrollWidth], at: [box('.lean-shapes__group-name'), box('.lean-shapes__opens'), box('.lean-shapes__count')], row: [row.getBoundingClientRect().left, row.getBoundingClientRect().right] }
      })
      const [[, nameEnds], [markBegins, markEnds], [countBegins, countEnds]] = drawn.at
      expect([drawn.mark, drawn.name.length > 0, drawn.name.endsWith(SHAPE.slice(-1)), Number(drawn.count) > 0]).toEqual([SHAPE.slice(-1), true, false, true])
      expect([drawn.room[1] <= drawn.room[0], Math.abs(markBegins - nameEnds) <= 1, markEnds <= countBegins, countEnds <= drawn.row[1]], `the name needs ${drawn.room[1]} of ${drawn.room[0]} px; the name ends at ${nameEnds}, the dots stand ${markBegins} to ${markEnds}, the count ${countBegins} to ${countEnds}`).toEqual([true, true, true, true])
      // What a screen reader hears, before the press: the name, the count that the row draws, and that it opens a list of its own.
      await expect(page.locator(COLUMN).getByRole('button', { name: `${drawn.name} ${drawn.count}, opens its own list`, exact: true })).toHaveCount(1)
      expect(await door.getAttribute('aria-label')).toBe(`${drawn.name} ${drawn.count}, opens its own list`)
      for (const maker of MAKERS) await expect(page.locator(AREA).getByRole('button', { name: heardAs(maker), exact: true })).toHaveCount(1)
      await expect(page.locator(`${COLUMN} .lean-shapes__opens`)).toHaveCount(1)
      // One press on the door closes the list.
      await door.scrollIntoViewIfNeeded()
      await door.click()
      await expect(page.locator('.lean-shapes')).toHaveCount(0)
      expect(errors).toEqual([])
    })
  }
})
