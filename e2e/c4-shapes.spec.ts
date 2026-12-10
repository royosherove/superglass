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
/** The ten in the catalogue's order, each with the name under a new shape. */
const SHAPES = [
  { concept: 'c4-person', title: 'C4 person', label: 'Person' },
  { concept: 'c4-software-system', title: 'C4 software system', label: 'Software system' },
  { concept: 'c4-external-system', title: 'C4 external system', label: 'External system' },
  { concept: 'c4-container', title: 'C4 container', label: 'Container' },
  { concept: 'c4-database', title: 'C4 database', label: 'Database' },
  { concept: 'c4-queue', title: 'C4 message queue', label: 'Queue' },
  { concept: 'c4-component', title: 'C4 component', label: 'Component' },
  { concept: 'c4-boundary', title: 'C4 boundary', label: 'System boundary' },
  { concept: 'c4-deployment-node', title: 'C4 deployment node', label: 'Deployment node' },
  { concept: 'c4-infrastructure-node', title: 'C4 infrastructure node', label: 'Infrastructure node' },
]
const CONTAINER = { concept: 'c4-container', label: 'Container', kind: 'roundedBox', art: undefined, fill: '#45b6ff' }
const PERSON = { concept: 'c4-person', label: 'Person', kind: 'person', art: undefined, fill: '#3d6dff' }
const DATABASE = { concept: 'c4-database', label: 'Database', kind: 'cylinder', art: undefined, fill: '#45b6ff' }
const QUEUE = { concept: 'c4-queue', label: 'Queue', kind: 'pipe', art: undefined, fill: '#45b6ff' }

type Laid = { concept: string; label: string; kind: string; art?: string; fill: string }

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
  test(`${name}: "c4" after "/" lists the ten C4 shapes, and "c4 con" and Enter lays a container as its outline in Icon tiles`, async ({ page }) => {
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

  test(`${name}: the Library of the classic UI finds the ten by "c4", the person first, and the person picked there lands as its outline`, async ({ page }) => {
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

/** Lays two shapes in Icon tiles, each by its name typed after "/", and holds each to what it landed as in every icon set. */
async function layTwoAndWalkTheSets(page: Page, [first, second]: readonly [readonly [string, Laid], readonly [string, Laid]]): Promise<void> {
  await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
  await takeByTyping(page, first[0].toLowerCase(), first[0], first[1].concept)
  const one = await layAt(page, 260, 220)
  await takeByTyping(page, second[0].toLowerCase(), second[0], second[1].concept)
  const other = await layAt(page, -320, 250)

  const sets = await page.evaluate(() => (window.__app.art.shapeThemes() as Array<{ id: string }>).map((set) => set.id))
  expect(sets).toContain('classic')
  expect(sets.length).toBeGreaterThan(1)
  for (const set of sets) {
    await page.evaluate((theme) => window.__app.useDoc.getState().setShapeTheme(theme), set)
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.settings.shapeTheme), set).toBe(set)
    expect(await laid(page, one), set).toEqual(first[1])
    expect(await laid(page, other), set).toEqual(second[1])
  }
}

test('a C4 person and a C4 container that are laid stay their outline, in their colour, in every icon set', async ({ page }) => {
  const errors = await openApp(page)
  await layTwoAndWalkTheSets(page, [['C4 person', PERSON], ['C4 container', CONTAINER]])
  expect(errors).toEqual([])
})

test('a C4 database and a C4 message queue that are laid stay a cylinder and a pipe, in the colour of a container, in every icon set', async ({ page }) => {
  const errors = await openApp(page)
  await layTwoAndWalkTheSets(page, [['C4 database', DATABASE], ['C4 message queue', QUEUE]])
  expect(errors).toEqual([])
})

/** AI factory's Build on a new, empty drawing: "Put in…" is a command of AI factory. */
async function newDrawing(page: Page): Promise<string[]> {
  const errors = await openApp(page, 'app=factory&view=build&mode=2d')
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => nodeCount(page)).toBe(0)
  return errors
}

type Box = { minX: number; maxX: number; minZ: number; maxZ: number }
const boxOf = (page: Page, id: string): Promise<Box> =>
  page.evaluate((nodeId) => {
    const { position, size } = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { minX: position.x - size.width / 2, maxX: position.x + size.width / 2, minZ: position.z - size.depth / 2, maxZ: position.z + size.depth / 2 }
  }, id)
/** True where the first shape's box holds the second's whole. */
const holds = async (page: Page, zone: string, shape: string): Promise<boolean> => {
  const [outer, inner] = [await boxOf(page, zone), await boxOf(page, shape)]
  return outer.minX < inner.minX && outer.maxX > inner.maxX && outer.minZ < inner.minZ && outer.maxZ > inner.maxZ
}
const putInMenu = (page: Page) => page.getByRole('menu', { name: 'Put in a zone' })

/** Selects the shapes, opens "Put in…" by its key and takes the row of that name: the names of the menu's rows and the id of the zone it drew. */
async function putIn(page: Page, shapes: string[], name: string): Promise<{ rows: string[]; zone: string }> {
  await page.evaluate((nodeIds) => window.__app.useUI.getState().select({ nodeIds }), shapes)
  const before = await nodeCount(page)
  await page.keyboard.press('Alt+i')
  await expect(putInMenu(page)).toBeVisible()
  const rows = await putInMenu(page).locator('.k-menu__label').allTextContents()
  await putInMenu(page).getByRole('menuitem').filter({ has: page.locator('.k-menu__label', { hasText: new RegExp(`^${name}$`) }) }).click()
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  const [zone] = await lastNodeIds(page, 1)
  return { rows, zone }
}

test('"Put in…" offers three C4 shapes Boundary, Tenant, System boundary and Deployment node first, and the System boundary it draws holds the three', async ({ page }) => {
  const errors = await newDrawing(page)
  await takeByTyping(page, 'c4 container', 'C4 container', 'c4-container')
  const container = await layAt(page, -320, 40)
  await takeByTyping(page, 'c4 database', 'C4 database', 'c4-database')
  const database = await layAt(page, -40, 40)
  await takeByTyping(page, 'c4 message queue', 'C4 message queue', 'c4-queue')
  const queue = await layAt(page, 240, 40)

  const { rows, zone } = await putIn(page, [container, database, queue], 'System boundary')
  expect(rows).toEqual(['Boundary', 'Tenant', 'System boundary', 'Deployment node', 'More kinds of zone'])
  expect(await laid(page, zone)).toMatchObject({ concept: 'c4-boundary', label: 'System boundary', kind: 'zone' })
  for (const shape of [container, database, queue]) expect(await holds(page, zone, shape), shape).toBe(true)
  expect(errors).toEqual([])
})

test('a Deployment node drawn round a C4 container goes inside a second Deployment node', async ({ page }) => {
  const errors = await newDrawing(page)
  await takeByTyping(page, 'c4 container', 'C4 container', 'c4-container')
  const container = await layAt(page, -40, 40)

  const inner = (await putIn(page, [container], 'Deployment node')).zone
  const outer = (await putIn(page, [inner], 'Deployment node')).zone
  for (const node of [inner, outer]) expect(await laid(page, node)).toMatchObject({ concept: 'c4-deployment-node', label: 'Deployment node', kind: 'zone', fill: '#45b6ff' })
  expect(await holds(page, inner, container)).toBe(true)
  expect(await holds(page, outer, inner)).toBe(true)
  expect(errors).toEqual([])
})
