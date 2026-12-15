import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, settled, stageCentre } from './helpers.ts'

/**
 * AWS account is a zone among the shapes of AWS: its name typed after “/” takes it in hand, it lands as a region under its name and holds a shape
 * dropped into it, and the Library and AWS services lead to it by the same words.
 */

const SHELLS = [
  ['the simple UI', 'lean'],
  ['the classic UI', 'full'],
] as const

const ZONE = 'aws-account'
const SERVICE = 'aws-lambda'

/** The titles of the rows that add the two shapes: read from the app, which writes each once. */
const titles = (page: Page): Promise<string[]> =>
  page.evaluate((ids) => ids.map((id) => window.__app.allCommands().find((command: { id: string }) => command.id === `insert.concept.${id}`)?.title ?? ''), [ZONE, SERVICE])

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const tiles = (page: Page) => page.locator('.rail-library--aws [data-pick]')

/** The shapes of the drawing that are of a concept, each with its kind and its label. */
const shapesOf = (page: Page, concept: string) =>
  page.evaluate((id) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ concept?: string; kind: string; label: string }>).filter((node) => node.concept === id).map((node) => ({ kind: node.kind, label: node.label })), concept)

/** True where the first shape's box holds the second's whole. */
const holds = (page: Page, zone: string, shape: string): Promise<boolean> =>
  page.evaluate(
    ([outer, inner]) => {
      const box = (id: string) => {
        const { position, size } = window.__app.useDoc.getState().doc.nodes[id]
        return { minX: position.x - size.width / 2, maxX: position.x + size.width / 2, minZ: position.z - size.depth / 2, maxZ: position.z + size.depth / 2 }
      }
      const [a, b] = [box(outer), box(inner)]
      return a.minX < b.minX && a.maxX > b.maxX && a.minZ < b.minZ && a.maxZ > b.maxZ
    },
    [zone, shape],
  )

/** Takes a shape in hand by what is typed after “/”. With a shape selected AI factory would lay it at once, joined to it. */
async function takeByTyping(page: Page, typed: string, title: string, concept: string): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  await page.keyboard.press('/')
  await page.keyboard.type(typed)
  await expect(lit(page), typed).toContainText(title)
  await page.keyboard.press('Enter')
  await expect.poll(() => inHand(page), typed).toBe(concept)
}

/** Clicks the shape in hand onto the middle of the stage and answers the id of what landed. */
async function layInTheMiddle(page: Page): Promise<string> {
  const before = await nodeCount(page)
  const centre = await stageCentre(page)
  await page.mouse.click(centre.x, centre.y)
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  const [id] = await lastNodeIds(page, 1)
  // The new shape's name is being edited: leave it as it is.
  await page.keyboard.press('Escape')
  return id
}

for (const [name, shell] of SHELLS) {
  test(`aws account typed after the slash takes the zone AWS account in hand; laid, it is a zone that holds a shape dropped into it; the Library and AWS services lead to it by the same words (${name})`, async ({ page }) => {
    const errors = await openApp(page, `mode=2d&shell=${shell}`)
    const [zoneTitle, serviceTitle] = await titles(page)
    expect([zoneTitle, serviceTitle].filter((title) => title === '')).toEqual([])

    await takeByTyping(page, zoneTitle.toLowerCase(), zoneTitle, ZONE)
    const zone = await layInTheMiddle(page)
    await expect.poll(() => shapesOf(page, ZONE)).toEqual([{ kind: 'zone', label: zoneTitle }])

    // A service of AWS dropped onto the middle of the zone stands inside it.
    await takeByTyping(page, serviceTitle.toLowerCase(), serviceTitle, SERVICE)
    const service = await layInTheMiddle(page)
    await expect.poll(() => holds(page, zone, service)).toBe(true)
    await expect.poll(() => shapesOf(page, ZONE)).toHaveLength(1)

    // The Library stands on the left bar, which the classic UI has.
    if (shell === 'full') {
      await page.locator('[data-rail="library"]').click()
      const library = page.getByRole('combobox', { name: 'Search concepts' })
      await expect(library).toBeFocused()
      await library.fill(zoneTitle.toLowerCase())
      await expect(page.locator('.rail-library [data-pick][data-active]')).toHaveAttribute('data-pick', ZONE)
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      await expect(page.locator('.rail-library')).toHaveCount(0)
    }

    await page.keyboard.press('Alt+a')
    const field = page.getByRole('combobox', { name: 'Search AWS services' })
    await expect(field).toBeFocused()
    await field.fill('account')
    // Read once the tiles stand still.
    await expect(async () => {
      const first = await tiles(page).count()
      await settled(page)
      expect(await tiles(page).count()).toBe(first)
      expect(first).toBeGreaterThan(0)
    }).toPass()
    await expect(page.locator('.rail-library--aws [data-pick][data-active]')).toHaveAttribute('data-pick', ZONE)
    expect(errors).toEqual([])
  })
}
