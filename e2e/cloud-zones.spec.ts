import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, packSentence, stageCentre } from './helpers.ts'

/**
 * The seven zones of the pack "Cloud" are found by their names after "/" and in the Library under the pack's name,
 * in both interfaces. "Put in…" draws one round what is selected, a zone goes inside a zone, and each looks the
 * same in every icon set. The pack has no icon on the left bar until it is ticked in the list "On the left bar".
 */

const INTERFACES = [
  { name: 'AI factory', query: 'sample=tiny&mode=2d' },
  { name: 'Basic', query: 'app=basic&sample=tiny&mode=2d' },
]
/** The seven in the catalogue's order, each with its colour: Cloud account has the plain zone's own. */
const ZONES = [
  { concept: 'cloud-account', name: 'Cloud account', fill: undefined },
  { concept: 'cloud-region', name: 'Region', fill: '#45b6ff' },
  { concept: 'cloud-virtual-network', name: 'Virtual network', fill: '#8f7df2' },
  { concept: 'cloud-availability-zone', name: 'Availability zone', fill: '#8a94a6' },
  { concept: 'cloud-public-subnet', name: 'Public subnet', fill: '#2fc55e' },
  { concept: 'cloud-private-subnet', name: 'Private subnet', fill: '#3d6dff' },
  { concept: 'cloud-security-group', name: 'Security group', fill: '#ff9a3d' },
]
const NAMES = ZONES.map((zone) => zone.name)
const MORE = 'More kinds of zone'

type Laid = { concept: string; label: string; kind: string; art?: string; fill: string }
type Box = { minX: number; maxX: number; minZ: number; maxZ: number }

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const laid = (page: Page, id: string): Promise<Laid> =>
  page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art, fill: node.style.fill }
  }, id)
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
  test(`${name}: each of the seven zones of the pack "Cloud" is taken in hand by its name typed after "/", "vnet" takes the Virtual network, and a Region lands as a zone in its colour`, async ({ page }) => {
    const errors = await openApp(page, query)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))

    for (const zone of ZONES) {
      await takeByTyping(page, zone.name.toLowerCase(), zone.name, zone.concept)
      await page.keyboard.press('Escape')
      await expect.poll(() => inHand(page), zone.name).toBeNull()
    }
    await takeByTyping(page, 'vnet', 'Virtual network', 'cloud-virtual-network')
    await page.keyboard.press('Escape')

    await takeByTyping(page, 'region', 'Region', 'cloud-region')
    expect(await laid(page, await layAt(page, 260, 220))).toEqual({ concept: 'cloud-region', label: 'Region', kind: 'zone', art: undefined, fill: '#45b6ff' })
    expect(errors).toEqual([])
  })

  test(`${name}: the Library of the classic UI lists the seven under the pack's name "Cloud", "virtual network" lights the Virtual network, and the left bar has no icon for the pack`, async ({ page }) => {
    const errors = await openApp(page, `${query}&shell=full`)
    await page.locator('[data-rail="library"]').click()
    const field = page.getByRole('combobox', { name: 'Search concepts' })
    await expect(field).toBeFocused()

    const library = page.locator('.rail-library')
    const underCloud = library.locator('[data-section="Cloud"] [data-pick]')
    await expect(underCloud).toHaveCount(ZONES.length)
    expect(await underCloud.evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-pick')))).toEqual(ZONES.map((zone) => zone.concept))
    await expect(page.locator('[data-rail="family"][data-family="Cloud"]')).toHaveCount(0)

    await field.fill('virtual network')
    await expect(library.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', 'cloud-virtual-network')
    await library.locator('[data-pick="cloud-virtual-network"]').click()
    await expect.poll(() => inHand(page)).toBe('cloud-virtual-network')
    expect(await laid(page, await layAt(page, 260, 220))).toMatchObject({ concept: 'cloud-virtual-network', label: 'Virtual network', kind: 'zone', fill: '#8f7df2' })
    expect(errors).toEqual([])
  })
}

test('a tick on "Cloud" in the list "On the left bar" puts the pack’s icon on the bar, whole, drawn as its row in the list; the icon says the pack’s sentence on hover and opens the seven zones; "Reset" takes it off again', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
  const icon = page.locator('[data-rail="family"][data-family="Cloud"]')
  const list = page.getByRole('group', { name: 'On the left bar', exact: true })
  const tick = list.getByRole('checkbox', { name: 'Cloud', exact: true })
  const openList = async () => {
    await page.locator('[data-rail="library"]').click()
    await page.locator('.rail-library').getByRole('button', { name: 'Show on left bar…', exact: true }).click()
    await expect(list).toBeVisible()
  }
  /** What is drawn in a picture's place: the same for the icon and for its row where both show one shape one way. */
  const drawnIn = (within: Locator) => within.locator('.art-icon svg, .shape-icon').first().evaluate((picture) => picture.innerHTML)

  await expect(icon).toHaveCount(0)
  await openList()
  await expect(tick).not.toBeChecked()
  await tick.check()
  await expect(icon).toBeInViewport({ ratio: 1 })
  await expect(icon).toHaveAttribute('data-shows', 'cloud-account')
  await expect(icon).toHaveAttribute('aria-label', 'Cloud. Click to add Cloud account. Hold, right-click or press Right for all 7')
  const row = list.locator('label', { hasText: /^Cloud$/ })
  await expect(row.locator('[data-shows]')).toHaveAttribute('data-shows', 'cloud-account')
  expect(await drawnIn(icon)).toBe(await drawnIn(row))
  // The picture stands whole inside its button.
  const [button, picture] = [(await icon.boundingBox())!, (await icon.locator('.art-icon svg, .shape-icon').first().boundingBox())!]
  expect(picture.x).toBeGreaterThanOrEqual(button.x)
  expect(picture.y).toBeGreaterThanOrEqual(button.y)
  expect(picture.x + picture.width).toBeLessThanOrEqual(button.x + button.width)
  expect(picture.y + picture.height).toBeLessThanOrEqual(button.y + button.height)

  // Esc goes back to the shapes, and a second one closes the Library.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.locator('.rail-library')).toHaveCount(0)
  await icon.hover()
  await expect(page.locator('[data-tool-help] [data-help-line="pack"]')).toHaveText(packSentence('cloud'))
  await icon.click({ button: 'right' })
  expect(await page.locator('.rail-flyout [data-section]').evaluateAll((all) => all.map((one) => one.getAttribute('data-section')))).toEqual(['Cloud'])
  expect(await page.locator('.rail-flyout [data-pick]').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-pick')))).toEqual(ZONES.map((zone) => zone.concept))
  await page.keyboard.press('Escape')
  await expect(page.locator('.rail-flyout')).toHaveCount(0)

  await openList()
  await expect(tick).toBeChecked()
  await list.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(tick).not.toBeChecked()
  await expect(icon).toHaveCount(0)
  expect(await page.evaluate(() => window.localStorage.getItem('superglass.railPacks'))).toBeNull()
  expect(errors).toEqual([])
})

/** AI factory's Build on a new, empty drawing: "Put in…" is a command of AI factory. */
async function newDrawing(page: Page): Promise<string[]> {
  const errors = await openApp(page, 'app=factory&view=build&mode=2d')
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => nodeCount(page)).toBe(0)
  return errors
}

const putInMenu = (page: Page) => page.getByRole('menu', { name: 'Put in a zone' })
const rowNamed = (page: Page, name: string) => page.getByRole('menuitem').filter({ has: page.locator('.k-menu__label', { hasText: new RegExp(`^${name}$`) }) })

/**
 * Selects the shapes, opens "Put in…" by its key and takes the row of that name, among the first rows or behind "More kinds of zone": the names of the
 * first rows, of the rows behind "More kinds of zone" where they were opened, and the id of the zone it drew.
 */
async function putIn(page: Page, shapes: string[], name: string): Promise<{ first: string[]; more: string[]; zone: string }> {
  await page.evaluate((nodeIds) => window.__app.useUI.getState().select({ nodeIds }), shapes)
  const before = await nodeCount(page)
  await page.keyboard.press('Alt+i')
  await expect(putInMenu(page)).toBeVisible()
  const first = await putInMenu(page).locator('.k-menu__label').allTextContents()
  let more: string[] = []
  if (!first.includes(name)) {
    await rowNamed(page, MORE).hover()
    await expect(rowNamed(page, name)).toBeVisible()
    more = (await page.locator('[role="menu"] .k-menu__label').allTextContents()).slice(first.length)
  }
  await rowNamed(page, name).click()
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  const [zone] = await lastNodeIds(page, 1)
  return { first, more, zone }
}

test('"Put in…" offers three services what it offered before the pack came, and the seven zones of a cloud behind "More kinds of zone"; the Private subnet it draws holds the three', async ({ page }) => {
  const errors = await newDrawing(page)
  const services: string[] = []
  for (const dx of [-320, -40, 240]) {
    await takeByTyping(page, 'service', 'Service', 'service')
    services.push(await layAt(page, dx, 40))
  }

  const { first, more, zone } = await putIn(page, services, 'Private subnet')
  expect(first).toEqual(['Boundary', 'Tenant', 'Stage', MORE])
  expect(more.slice(-NAMES.length - 7)).toEqual([...NAMES, 'Site', 'Rack', 'VLAN', 'Data lake', 'Trust boundary', 'Legend', 'Zone'])
  expect(await laid(page, zone)).toMatchObject({ concept: 'cloud-private-subnet', label: 'Private subnet', kind: 'zone', fill: '#3d6dff' })
  for (const service of services) expect(await holds(page, zone, service), service).toBe(true)
  expect(errors).toEqual([])
})

test('a Private subnet drawn round a service goes inside an Availability zone, a Virtual network, a Region and a Cloud account, each round the last; the account moved by a key carries them all, and removed it leaves them', async ({ page }) => {
  const errors = await newDrawing(page)
  await takeByTyping(page, 'service', 'Service', 'service')
  const service = await layAt(page, -40, 40)

  const chain = [service]
  for (const name of ['Private subnet', 'Availability zone', 'Virtual network', 'Region', 'Cloud account']) {
    const { first, zone } = await putIn(page, [chain[chain.length - 1]], name)
    // With a zone of the pack selected, its zones stand among the first kinds, after Boundary and Tenant; a zone that is here already stands before the kinds.
    if (chain.length > 1) expect(first.slice(-5)).toEqual(['Boundary', 'Tenant', 'Cloud account', 'Region', MORE])
    expect(await laid(page, zone), name).toMatchObject({ label: name, kind: 'zone' })
    chain.push(zone)
  }
  for (let at = 1; at < chain.length; at++) expect(await holds(page, chain[at], chain[at - 1]), `the zone ${at} deep`).toBe(true)

  const account = chain[chain.length - 1]
  const before = await Promise.all(chain.map((id) => boxOf(page, id)))
  await page.evaluate((nodeIds) => window.__app.useUI.getState().select({ nodeIds }), [account])
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await boxOf(page, account)).minX).toBeGreaterThan(before[before.length - 1].minX)
  const by = (await boxOf(page, account)).minX - before[before.length - 1].minX
  const after = await Promise.all(chain.map((id) => boxOf(page, id)))
  expect(after).toEqual(before.map((box) => ({ ...box, minX: box.minX + by, maxX: box.maxX + by })))

  await page.keyboard.press('Delete')
  await expect.poll(() => nodeCount(page)).toBe(chain.length - 1)
  for (let at = 1; at < chain.length - 1; at++) expect(await holds(page, chain[at], chain[at - 1]), `the zone ${at} deep, after`).toBe(true)
  expect(errors).toEqual([])
})

test('a Region and a Security group that are laid look the same in every icon set: zones in their colours, with no picture', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await takeByTyping(page, 'region', 'Region', 'cloud-region')
  const region = await layAt(page, 260, 220)
  await takeByTyping(page, 'security group', 'Security group', 'cloud-security-group')
  const group = await layAt(page, -260, 220)

  const sets = await page.evaluate(() => (window.__app.art.shapeThemes() as Array<{ id: string }>).map((set) => set.id))
  expect(sets).toContain('classic')
  expect(sets.length).toBeGreaterThan(1)
  for (const set of sets) {
    await page.evaluate((theme) => window.__app.useDoc.getState().setShapeTheme(theme), set)
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.settings.shapeTheme), set).toBe(set)
    expect(await laid(page, region), set).toEqual({ concept: 'cloud-region', label: 'Region', kind: 'zone', art: undefined, fill: '#45b6ff' })
    expect(await laid(page, group), set).toEqual({ concept: 'cloud-security-group', label: 'Security group', kind: 'zone', art: undefined, fill: '#ff9a3d' })
  }
  expect(errors).toEqual([])
})
