import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * In the C4 model of the bike share the queue opens its messages and the database its tables: each wears the
 * sign of a shape that opens, and the path above the stage says how deep a person is.
 */

const DIALOG = '.ex-dialog'
const openDiagram = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc.openDiagramId ?? null) as string | null)
/** The path above the stage, from the whole drawing to the diagram on the stage. */
const path = (page: Page) => page.locator('[data-testid="diagram-breadcrumb"] .chrome-crumbs__crumb').allTextContents()
/** The shapes on the stage by the first line of their names: the id of each and the diagram it opens, if any. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string; explodesTo?: string }>
    return Object.fromEntries(nodes.map((node) => [node.label.split('\n')[0], { id: node.id, opens: node.explodesTo ?? null }]))
  })
/** How many signs of a shape that opens are drawn on the stage. */
const signsDrawn = (page: Page) =>
  page.evaluate(() => {
    let signs = 0
    window.__app.bridge.root!.scene.traverse((thing: { name: string }) => {
      if (thing.name === 'node-badge') signs += 1
    })
    return signs
  })

/** Where the sign of the shape stands on the page: of the signs drawn, the one nearest the middle of the shape. */
async function signOnPage(page: Page, id: string): Promise<{ x: number; y: number }> {
  const middle = await shapeOnPage(page, id)
  return page.evaluate((shape) => {
    const { root } = window.__app.bridge
    const rect = root!.gl.domElement.getBoundingClientRect()
    const signs: Array<{ x: number; y: number }> = []
    root!.scene.traverse((thing: { name: string; getWorldPosition: (into: unknown) => { project: (camera: unknown) => { x: number; y: number } } }) => {
      if (thing.name !== 'node-badge') return
      const seen = thing.getWorldPosition(root!.camera.position.clone()).project(root!.camera)
      signs.push({ x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height })
    })
    const far = (sign: { x: number; y: number }) => Math.hypot(sign.x - shape.x, sign.y - shape.y)
    return signs.sort((a, b) => far(a) - far(b))[0]
  }, middle)
}

/** Opens the diagram inside a shape as a person does who sees its sign: a press on the sign. */
async function openBySign(page: Page, id: string, diagram: string): Promise<void> {
  const sign = await signOnPage(page, id)
  await page.mouse.click(sign.x, sign.y)
  await expect.poll(() => openDiagram(page)).toBe(diagram)
  await viewAtRest(page)
}

test('in “A bike share in three levels” the queue and the database each wear the sign of a shape that opens; a press on the sign of the queue opens its messages, and Ctrl or Cmd with Enter the tables of the database, each three steps deep in the path above the stage', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator(DIALOG).getByRole('tab', { name: 'C4', exact: true }).click()
  await (await exampleCard(page, 'A bike share in three levels')).click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)).toBe('A bike share in three levels')
  await viewAtRest(page)

  await openBySign(page, (await onStage(page))['Bike share'].id, 'g_containers')
  const containers = await onStage(page)
  expect([containers['Dock events'].opens, containers['Rentals database'].opens]).toEqual(['g_m_dock_events', 'g_t_database'])
  // Every container that opens wears the sign, and no other.
  await expect.poll(() => signsDrawn(page)).toBe(Object.values(containers).filter((shape) => shape.opens).length)

  await openBySign(page, containers['Dock events'].id, 'g_m_dock_events')
  expect(await path(page)).toEqual(['A bike share in three levels', 'Containers of the bike share', 'Messages on Dock events'])
  const messages = await onStage(page)
  expect(Object.keys(messages)).toEqual(['Gateway', 'Bike taken', 'Bike returned', 'Dock fault', 'Rentals'])
  // A box of this diagram opens no further: none wears the sign.
  expect(Object.values(messages).map((shape) => shape.opens)).toEqual([null, null, null, null, null])
  expect(await signsDrawn(page)).toBe(0)

  // Back to the containers by the path, then the database by the key of the command that opens the diagram inside.
  await page.locator('[data-testid="diagram-breadcrumb"] .chrome-crumbs__crumb', { hasText: 'Containers of the bike share' }).click()
  await expect.poll(() => openDiagram(page)).toBe('g_containers')
  await viewAtRest(page)
  await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [id] }), containers['Rentals database'].id)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect.poll(() => openDiagram(page)).toBe('g_t_database')
  await viewAtRest(page)
  expect(await path(page)).toEqual(['A bike share in three levels', 'Containers of the bike share', 'Tables of the rentals database'])
  expect(Object.keys(await onStage(page))).toEqual(['Rides', 'Riders', 'Bikes', 'Docks', 'Repairs'])
  expect(await signsDrawn(page)).toBe(0)
  expect(errors).toEqual([])
})
