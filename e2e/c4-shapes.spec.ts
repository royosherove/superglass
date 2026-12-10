import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The shapes of the C4 model are found by "c4" after "/" and in the Library, in both interfaces, and each lands as
 * its outline in its own colour, also in an icon set that draws other shapes as pictures.
 */

const INTERFACES = [
  { name: 'AI factory', query: 'sample=tiny&mode=2d' },
  { name: 'Basic', query: 'app=basic&sample=tiny&mode=2d' },
]
/** The five in the catalogue's order, each with the name under a new shape. */
const SHAPES = [
  { concept: 'c4-person', title: 'C4 person', label: 'Person' },
  { concept: 'c4-software-system', title: 'C4 software system', label: 'Software system' },
  { concept: 'c4-external-system', title: 'C4 external system', label: 'External system' },
  { concept: 'c4-container', title: 'C4 container', label: 'Container' },
  { concept: 'c4-component', title: 'C4 component', label: 'Component' },
]
const CONTAINER = { concept: 'c4-container', label: 'Container', kind: 'roundedBox', art: undefined, fill: '#45b6ff' }
const PERSON = { concept: 'c4-person', label: 'Person', kind: 'person', art: undefined, fill: '#3d6dff' }

type Laid = { concept?: string; label: string; kind: string; art?: string; fill: string }

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const laid = (page: Page, id: string): Promise<Laid> =>
  page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art, fill: node.style.fill }
  }, id)

/** Clicks the shape in hand onto the stage and answers the id of what landed. */
async function layAt(page: Page, dx: number, dy: number): Promise<string> {
  const before = await nodeCount(page)
  const centre = await stageCentre(page)
  await page.mouse.click(centre.x + dx, centre.y + dy)
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  const [id] = await lastNodeIds(page, 1)
  // The new shape's name is being edited: leave it as it is.
  await page.keyboard.press('Escape')
  return id
}

/** Takes a shape in hand by what is typed after "/". With a shape selected AI factory would lay it at once, joined to it. */
async function takeByTyping(page: Page, typed: string, title: string, concept: string): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  await page.keyboard.press('/')
  await page.keyboard.type(typed)
  await expect(lit(page), typed).toContainText(title)
  await page.keyboard.press('Enter')
  await expect.poll(() => inHand(page), typed).toBe(concept)
}

for (const { name, query } of INTERFACES) {
  test(`${name}: "c4" after "/" lists the five C4 shapes, and "c4 con" and Enter lays a container as its outline in Icon tiles`, async ({ page }) => {
    const errors = await openApp(page, query)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))

    await page.keyboard.press('/')
    await page.keyboard.type('c4')
    await expect(lit(page)).toContainText('C4 person')
    for (const { title } of SHAPES) await expect(page.locator('[role="dialog"] [role="option"]').filter({ hasText: title }).first(), title).toBeAttached()
    await page.keyboard.press('Escape')

    await takeByTyping(page, 'c4 con', 'C4 container', 'c4-container')
    expect(await laid(page, await layAt(page, 260, 220))).toEqual(CONTAINER)
    expect(errors).toEqual([])
  })

  test(`${name}: the Library of the classic UI finds the five by "c4", the person first, and the person picked there lands as its outline`, async ({ page }) => {
    const errors = await openApp(page, `${query}&shell=full`)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
    await page.locator('[data-rail="library"]').click()
    const field = page.getByRole('combobox', { name: 'Search concepts' })
    await expect(field).toBeFocused()
    await field.fill('c4')

    const library = page.locator('.rail-library')
    await expect(library.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', 'c4-person')
    expect(await library.locator('[data-pick]').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-pick')))).toEqual(SHAPES.map((shape) => shape.concept))

    await library.locator('[data-pick="c4-person"]').click()
    await expect.poll(() => inHand(page)).toBe('c4-person')
    expect(await laid(page, await layAt(page, 260, 220))).toEqual(PERSON)
    expect(errors).toEqual([])
  })
}

test('a C4 person and a C4 container that are laid stay their outline, in their colour, in every icon set', async ({ page }) => {
  const errors = await openApp(page)
  await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
  await takeByTyping(page, 'c4 person', 'C4 person', 'c4-person')
  const person = await layAt(page, 260, 220)
  await takeByTyping(page, 'c4 container', 'C4 container', 'c4-container')
  const container = await layAt(page, -320, 250)

  const sets = await page.evaluate(() => (window.__app.art.shapeThemes() as Array<{ id: string }>).map((set) => set.id))
  expect(sets).toContain('classic')
  expect(sets.length).toBeGreaterThan(1)
  for (const set of sets) {
    await page.evaluate((theme) => window.__app.useDoc.getState().setShapeTheme(theme), set)
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.settings.shapeTheme), set).toBe(set)
    expect(await laid(page, person), set).toEqual(PERSON)
    expect(await laid(page, container), set).toEqual(CONTAINER)
  }
  expect(errors).toEqual([])
})
