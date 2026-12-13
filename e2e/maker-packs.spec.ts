import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The packs of a cloud maker's services: the shapes of each are found after "/" by their whole names in both
 * interfaces, the Library lists them by pack and shows the pack's page, and the left bar has no icon for the pack
 * until its row in the list "On the left bar" is ticked.
 */

/**
 * Each pack by its folder: the sections that stand before and after it in the Library by pack, and what three
 * everyday words lit before the pack came (the title of each row). One more pack joins by one line.
 */
const FOLDERS: readonly { folder: string; between: readonly [string, string]; stillLit: Readonly<Record<string, string>> }[] = [
  { folder: 'cloudflare', between: ['Cloud', 'Context'], stillLit: { worker: 'Factory worker', queue: 'Queue', cache: 'Cache' } },
  { folder: 'azure', between: ['Architecture', 'C4 model'], stillLit: { function: 'Function', storage: 'Storage', database: 'Database' } },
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
const CASES = FOLDERS.flatMap(({ folder, between, stillLit }) => {
  const PACK = builtin<{ name: string; about: string; use: string; together: string }>(`${folder}/superglass-pack.json`)
  const SHAPES = shapesOf(folder)
  return INTERFACES.map((ui) => ({ ...ui, PACK, SHAPES, FIRST: SHAPES[0], STILL_LIT: stillLit, between }))
})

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

for (const { name, query, PACK, SHAPES, FIRST, STILL_LIT, between } of CASES) {
  for (const { name: ui, shell } of SHELLS) {
    test(`${name}, ${ui}: each shape of ${PACK.name} is taken in hand by its whole name typed after the slash, and one that is laid is its own shape under the service's name; the everyday words still light the rows that they lit`, async ({ page }) => {
      const errors = await openApp(page, `${query}&shell=${shell}`)

      for (const { id, name: whole } of SHAPES) {
        await typeAfterSlash(page, whole.toLowerCase())
        await expect(litRow(page), whole).toContainText(whole)
        await page.keyboard.press('Enter')
        await expect.poll(() => inHand(page), whole).toBe(id)
        if (id === FIRST.id) continue
        // Escape lets the shape go again.
        await page.keyboard.press('Escape')
        await expect.poll(() => inHand(page), whole).toBeNull()
      }

      await typeAfterSlash(page, FIRST.name.toLowerCase())
      await page.keyboard.press('Enter')
      await expect.poll(() => inHand(page)).toBe(FIRST.id)
      const before = await nodeCount(page)
      const centre = await stageCentre(page)
      await page.mouse.click(centre.x + 260, centre.y + 220)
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
    expect(index.slice(index.indexOf(between[0]), index.indexOf(between[1]) + 1)).toEqual([between[0], PACK.name, between[1]])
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
