import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The shapes of the pack "Network" are found after "/" by their names and in the Library, in both interfaces.
 * Each of the eight devices lands as a tile of its own in Icon tiles, shows the picture of a built-in shape in
 * the other sets that have pictures, and is its outline in Classic shapes. A zone looks the same in every set.
 * The pack has no icon on the left bar until a person ticks it.
 */

const INTERFACES = [
  { name: 'AI factory', query: 'sample=tiny&mode=2d' },
  { name: 'Basic', query: 'app=basic&sample=tiny&mode=2d' },
]
const SHELLS = [
  { name: 'the simple UI', shell: 'lean' },
  { name: 'the classic UI', shell: 'full' },
]
/** The eleven in the catalogue's order, each with the title of its row. */
const SHAPES = [
  { concept: 'net-router', title: 'Router' },
  { concept: 'net-switch', title: 'Switch' },
  { concept: 'net-firewall', title: 'Firewall' },
  { concept: 'net-load-balancer', title: 'Load balancer' },
  { concept: 'net-server', title: 'Server' },
  { concept: 'net-access-point', title: 'Access point' },
  { concept: 'net-modem', title: 'Modem' },
  { concept: 'net-internet', title: 'Internet' },
  { concept: 'net-site', title: 'Site' },
  { concept: 'net-rack', title: 'Rack' },
  { concept: 'net-vlan', title: 'VLAN' },
]
const ROUTER = { concept: 'net-router', label: 'Router', kind: 'art', art: 'tiles/net-router', fill: '#6f8cff' }
const FIREWALL = { concept: 'net-firewall', label: 'Firewall', kind: 'art', art: 'tiles/net-firewall', fill: '#ff6b5a' }
const SITE = { concept: 'net-site', label: 'Site', kind: 'zone', art: undefined, fill: '#2fc55e' }

type Laid = { concept?: string; label: string; kind: string; art?: string; fill: string }

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const barIcons = (page: Page) => page.locator('[data-rail="family"]')
const laid = (page: Page, id: string): Promise<Laid> =>
  page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art, fill: node.style.fill }
  }, id)

/** Clicks the shape in hand onto the stage and answers the id of what landed; in the simple UI, the id of the shape that the list has just put on the drawing. */
async function layAt(page: Page, dx: number, dy: number): Promise<string> {
  // In the simple UI the list's Return has put the shape on the drawing already: nothing is in the hand to click down.
  if (!(await simple(page))) {
    const before = await nodeCount(page)
    const centre = await stageCentre(page)
    await page.mouse.click(centre.x + dx, centre.y + dy)
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
  }
  const [id] = await lastNodeIds(page, 1)
  // The new shape's name is being edited: leave it as it is.
  await page.keyboard.press('Escape')
  return id
}

/** Whether the page is in the simple UI, where the list's Return puts a shape on the drawing. */
const simple = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector('.app--lean') !== null)

/**
 * Takes a shape by what is typed after "/". In the classic UI it waits in the hand (with a shape selected AI factory
 * would lay it at once, joined to it). In the simple UI the same Return puts it on the drawing as a shape of its own,
 * its name open.
 */
async function takeByTyping(page: Page, typed: string, title: string, concept: string): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  const before = await nodeCount(page)
  await page.keyboard.press('/')
  await page.keyboard.type(typed)
  await expect(lit(page), typed).toContainText(title)
  await page.keyboard.press('Enter')
  if (!(await simple(page))) {
    await expect.poll(() => inHand(page), typed).toBe(concept)
    return
  }
  await expect.poll(() => nodeCount(page), typed).toBe(before + 1)
  await expect(page.locator('[data-testid="label-editor"] textarea'), typed).toBeFocused()
  const [id] = await lastNodeIds(page, 1)
  expect(await page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId].concept, id), typed).toBe(concept)
}

for (const { name, query } of INTERFACES) {
  for (const { name: ui, shell } of SHELLS) {
    test(`${name}, ${ui}: each of the eleven shapes of the pack ${shell === 'lean' ? 'is put on the drawing' : 'is taken in hand'} by its name typed after "/", and the Router lands as its own tile in Icon tiles`, async ({ page }) => {
      // Eleven names, each typed letter by letter into a list that is made anew for every letter.
      test.slow()
      const errors = await openApp(page, `${query}&shell=${shell}`)
      await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))

      for (const { concept, title } of SHAPES.filter((one) => one.concept !== ROUTER.concept)) {
        await takeByTyping(page, title.toLowerCase(), title, concept)
        // Escape lets the shape go again.
        await page.keyboard.press('Escape')
        await expect.poll(() => inHand(page), title).toBeNull()
      }
      await takeByTyping(page, 'router', 'Router', ROUTER.concept)
      expect(await laid(page, await layAt(page, 260, 220))).toEqual(ROUTER)
      expect(errors).toEqual([])
    })
  }

  test(`${name}: the Library of the classic UI leads with the Firewall for "firewall", and the Firewall picked there lands as its own tile; the left bar has no icon for the pack`, async ({ page }) => {
    const errors = await openApp(page, `${query}&shell=full`)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
    // The bar stands still first: its count is read twice a moment apart.
    await expect.poll(async () => [await barIcons(page).count(), await barIcons(page).count()]).toEqual([22, 22])
    expect(await barIcons(page).evaluateAll((all) => all.map((one) => one.getAttribute('data-family')))).not.toContain('Network')

    await page.locator('[data-rail="library"]').click()
    const field = page.getByRole('combobox', { name: 'Search concepts' })
    await expect(field).toBeFocused()
    await field.fill('firewall')
    const library = page.locator('.rail-library')
    await expect(library.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', 'net-firewall')
    await library.locator('[data-pick="net-firewall"]').click()
    await expect.poll(() => inHand(page)).toBe('net-firewall')
    expect(await laid(page, await layAt(page, 260, 220))).toEqual(FIREWALL)
    expect(errors).toEqual([])
  })
}

test('a Router and a Firewall that are laid are their own tiles in Icon tiles, show another shape\'s picture in the other sets with pictures, and are their outlines in Classic shapes; a Site looks the same in every set', async ({ page }) => {
  const errors = await openApp(page)
  await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
  await takeByTyping(page, 'router', 'Router', 'net-router')
  const router = await layAt(page, 260, 220)
  await takeByTyping(page, 'firewall', 'Firewall', 'net-firewall')
  const firewall = await layAt(page, -320, 250)
  await takeByTyping(page, 'site', 'Site', 'net-site')
  const site = await layAt(page, 0, -220)

  const sets = await page.evaluate(() => (window.__app.art.shapeThemes() as Array<{ id: string }>).map((set) => set.id))
  expect(sets).toContain('classic')
  expect(sets).toContain('tiles')
  expect(sets.length).toBeGreaterThan(2)
  for (const set of sets) {
    await page.evaluate((theme) => window.__app.useDoc.getState().setShapeTheme(theme), set)
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.settings.shapeTheme), set).toBe(set)
    const [asRouter, asFirewall] = [await laid(page, router), await laid(page, firewall)]
    if (set === 'classic') {
      expect(asRouter, set).toEqual({ concept: 'net-router', label: 'Router', kind: 'ellipse', art: undefined, fill: '#6f8cff' })
      expect(asFirewall, set).toEqual({ concept: 'net-firewall', label: 'Firewall', kind: 'box', art: undefined, fill: '#ff6b5a' })
    } else {
      expect(asRouter, set).toMatchObject({ concept: 'net-router', label: 'Router', kind: 'art', art: `${set}/net-router` })
      expect(asFirewall, set).toMatchObject({ concept: 'net-firewall', label: 'Firewall', kind: 'art', art: `${set}/net-firewall` })
    }
    if (set === 'tiles') expect([asRouter.fill, asFirewall.fill], set).toEqual(['#6f8cff', '#ff6b5a'])
    expect(await laid(page, site), set).toEqual(SITE)
  }
  expect(errors).toEqual([])
})
