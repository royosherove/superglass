import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The four shapes of the pack "Identity parts" are found after "/" by their names, in both interfaces, and each lands
 * as a tile of its own in Icon tiles. The Library by pack has a section for the pack, and the pack has no icon on
 * the left bar until a person ticks it. The words that name a part of AWS lead after "/" with what they led with.
 */

const SHELLS = [
  { name: 'the simple UI', shell: 'lean' },
  { name: 'the classic UI', shell: 'full' },
]
const FILL = '#8fd9c4'
/** The four in the catalogue's order, each as it lands in Icon tiles. */
const SHAPES = ['Role', 'Token', 'Permission', 'Group'].map((label) => {
  const concept = `identity-parts-${label.toLowerCase()}`
  return { concept, label, kind: 'art', art: `tiles/${concept}`, fill: FILL }
})
const PACK = 'Identity parts'

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const barIcons = (page: Page) => page.locator('[data-rail="family"]')
/** Whether the page is in the simple UI, where the list's Return puts a shape on the drawing. */
const simple = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector('.app--lean') !== null)

/** Takes a shape by its name typed after "/": in the classic UI it waits in the hand, in the simple UI the same Return puts it on the drawing with its name open. */
async function takeByTyping(page: Page, title: string, concept: string): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  const before = await nodeCount(page)
  await page.keyboard.press('/')
  await page.keyboard.type(title.toLowerCase())
  await expect(lit(page), title).toContainText(title)
  await page.keyboard.press('Enter')
  if (!(await simple(page))) {
    await expect.poll(() => inHand(page), title).toBe(concept)
    return
  }
  await expect.poll(() => nodeCount(page), title).toBe(before + 1)
  await expect(page.locator('[data-testid="label-editor"] textarea'), title).toBeFocused()
}

/** Clicks the shape in hand onto the stage where the classic UI holds one, and answers what the newest shape of the drawing is. */
async function landed(page: Page, place: number) {
  if (!(await simple(page))) {
    const before = await nodeCount(page)
    const centre = await stageCentre(page)
    await page.mouse.click(centre.x - 340 + place * 75, centre.y + 220)
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
  }
  const [id] = await lastNodeIds(page, 1)
  // The new shape's name is being edited: leave it as it is.
  await page.keyboard.press('Escape')
  return page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art, fill: node.style.fill }
  }, id)
}

for (const { name, shell } of SHELLS) {
  test(`AI factory, ${name}: the four shapes of the pack Identity parts are each taken by the name typed after "/" and land as their own tiles in Icon tiles`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))

    for (const [place, shape] of SHAPES.entries()) {
      await takeByTyping(page, shape.label, shape.concept)
      expect(await landed(page, place), shape.label).toEqual(shape)
    }
    expect(errors).toEqual([])
  })
}

test('the Library by pack has a section Identity parts with four tiles, leads with Role for "assume", and the left bar has no icon for the pack', async ({ page }) => {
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
  expect(sections.slice(sections.indexOf('Harnesses'), sections.indexOf('Incident response') + 1)).toEqual(['Harnesses', PACK, 'Incident response'])
  expect(await library.locator('[data-pick^="identity-parts-"]').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-pick')))).toEqual(SHAPES.map((one) => one.concept))

  await field.fill('assume')
  await expect(library.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', 'identity-parts-role')
  expect(errors).toEqual([])
})

for (const { name, shell } of SHELLS) {
  test(`AI factory, ${name}: "iam role" typed after "/" leads with the service of AWS, as before the pack, and "policy" with an Access policy`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    for (const [typed, leads] of [['iam role', 'AWS Identity and Access Management'], ['policy', 'Access policy']]) {
      await page.keyboard.press('/')
      await page.keyboard.type(typed)
      await expect(lit(page), typed).toContainText(leads)
      await page.keyboard.press('Escape')
      await expect(page.locator('[role="dialog"] [role="option"]')).toHaveCount(0)
    }
    expect(errors).toEqual([])
  })
}
