import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The Title of the pack "Text blocks" is found after "/" by its name, in both interfaces, and lands as one text shape
 * in the monospace font: a line of letters in Classic shapes, in Icon tiles and in a set that a script writes, never
 * a tile. The Library by pack has a section for the pack, and the pack has no icon on the left bar until a person
 * ticks it.
 */

const SHELLS = [
  { name: 'the simple UI', shell: 'lean' },
  { name: 'the classic UI', shell: 'full' },
]
const CONCEPT = 'text-blocks-title'
/** A new Title as it lands, whatever the icon set of the drawing. */
const LANDED = { concept: CONCEPT, label: 'Title', kind: 'text', art: undefined, font: 'mono', fontSize: 28, width: 480, depth: 60 }
const SETS = ['classic', 'tiles', 'schematic']
const PACK = 'Text blocks'

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const barIcons = (page: Page) => page.locator('[data-rail="family"]')
/** Whether the page is in the simple UI, where the list's Return puts a shape on the drawing. */
const simple = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector('.app--lean') !== null)

/** Takes a Title by its name typed after "/": in the classic UI it waits in the hand, in the simple UI the same Return puts it on the drawing with its name open. */
async function takeByTyping(page: Page): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  const before = await nodeCount(page)
  await page.keyboard.press('/')
  await page.keyboard.type('title')
  await expect(lit(page)).toContainText('Title')
  await expect(lit(page)).toContainText('One large line in the monospace font')
  await page.keyboard.press('Enter')
  if (!(await simple(page))) {
    await expect.poll(() => inHand(page)).toBe(CONCEPT)
    return
  }
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  await expect(page.locator('[data-testid="label-editor"] textarea')).toBeFocused()
}

/** Clicks the shape in hand onto the stage where the classic UI holds one, and answers what the newest shape of the drawing is. */
async function landed(page: Page, place: number) {
  if (!(await simple(page))) {
    const before = await nodeCount(page)
    const centre = await stageCentre(page)
    await page.mouse.click(centre.x - 200, centre.y + 150 + place * 45)
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
  }
  const [id] = await lastNodeIds(page, 1)
  // The new shape's name is being edited: leave it as it is.
  await page.keyboard.press('Escape')
  return page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art, font: node.style.font, fontSize: node.style.fontSize, width: node.size.width, depth: node.size.depth }
  }, id)
}

for (const { name, shell } of SHELLS) {
  test(`AI factory, ${name}: "title" typed after "/" and Return lands one line of letters in the monospace font, in Classic shapes, in Icon tiles and in Schematic`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    for (const [place, set] of SETS.entries()) {
      await page.evaluate((id) => window.__app.useDoc.getState().setShapeTheme(id), set)
      const before = await nodeCount(page)
      await takeByTyping(page)
      expect(await landed(page, place), set).toEqual(LANDED)
      expect(await nodeCount(page), set).toBe(before + 1)
    }
    expect(errors).toEqual([])
  })
}

test('the Library by pack has a section Text blocks with one tile, leads with Title for "headline", and the left bar has no icon for the pack', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  // The bar stands still first: its count is read twice a moment apart.
  await expect.poll(async () => [await barIcons(page).count(), await barIcons(page).count()]).toEqual([22, 22])
  expect(await barIcons(page).evaluateAll((all) => all.map((one) => one.getAttribute('data-family')))).not.toContain(PACK)

  await page.locator('[data-rail="library"]').click()
  const field = page.getByRole('combobox', { name: 'Search concepts' })
  await expect(field).toBeFocused()
  const library = page.locator('.rail-library')
  await expect(page.getByRole('radiogroup', { name: 'Group shapes' }).getByRole('radio', { name: 'By pack', exact: true })).toBeChecked()
  const sections = await library.locator('[data-section]').evaluateAll((titles) => titles.map((title) => title.getAttribute('data-section')))
  expect(sections.slice(sections.indexOf('Tests'), sections.indexOf('Threat modelling') + 1)).toEqual(['Tests', PACK, 'Threat modelling'])
  expect(await library.locator('[data-pick^="text-blocks-"]').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-pick')))).toEqual([CONCEPT])

  await field.fill('headline')
  await expect(library.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', CONCEPT)
  expect(errors).toEqual([])
})
