import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Object3D } from 'three'
import { clientAndItsNorthDot, glide } from './dotPull.ts'
import type { Spot } from './dotPull.ts'
import { edgeCount, nodeCount, openApp, viewAtRest } from './helpers.ts'
import { RENDER_ORDER } from '../src/scene/interaction/view/screen.ts'

/**
 * A new connector pulled out of a shape's connection dot and let go on the empty drawing opens the list of shapes
 * beside that place, with the keyboard in its search: real pulls with a real pointer on the tiny example (a box
 * "Client", a diamond "Route" and a round "Database" in a row), in the flat view of both interfaces and once in 3D.
 */

/**
 * Pulls a connector out of the north dot of "Client" and lets go on the empty drawing up and to the left of it,
 * `by` pixels from the dot.
 * @returns where on the page it was let go
 */
async function pullOntoTheEmptyDrawing(page: Page, by: Spot = { x: -60, y: -110 }): Promise<Spot> {
  const client = await clientAndItsNorthDot(page)
  await page.mouse.move(client.middle.x, client.middle.y, { steps: 6 })
  await page.waitForTimeout(400)
  await glide(page, client.middle, client.dot)
  await page.mouse.down()
  const empty = { x: client.dot.x + by.x, y: client.dot.y + by.y }
  await glide(page, client.dot, empty)
  await page.mouse.up()
  return empty
}

const counts = async (page: Page) => [await nodeCount(page), await edgeCount(page)]
const search = (page: Page) => page.getByRole('combobox', { name: 'Choose a shape to connect to' })
const firstRow = (page: Page) => page.locator('.palette [role="option"]').first()

/** How many loose ends of a connector that is being pulled are drawn at this moment (ConnectionPreview.tsx). */
const looseEndsDrawn = (page: Page): Promise<number> =>
  page.evaluate((order) => {
    let drawn = 0
    window.__arch3d.bridge.root!.scene.traverseVisible((thing: Object3D) => {
      if (thing.type === 'Mesh' && thing.renderOrder === order) drawn += 1
    })
    return drawn
  }, RENDER_ORDER.preview + 1)

/** The shape that is selected: what it is, how "Client" is joined to it, and whether its name is open. */
const landed = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__arch3d
    const doc = useDoc.getState().doc
    const [id] = useUI.getState().selection.nodeIds
    const node = doc.nodes[id]
    const client = (Object.values(doc.nodes) as { id: string; label: string; kind: string }[]).find((one) => one.label === 'Client')!
    const joins = (Object.values(doc.edges) as { source: { nodeId: string; side: string }; target: { nodeId: string } }[]).filter(
      (edge) => edge.source.nodeId === client.id && edge.target.nodeId === id,
    )
    return {
      arms: node?.concept ? `insert.concept.${node.concept}` : `insert.${node?.kind}`,
      likeClient: node?.kind === client.kind,
      joinedFromClient: joins.length,
      fromSide: joins[0]?.source.side ?? null,
      nameOpen: useUI.getState().editing?.id === id,
    }
  })

const selection = (page: Page) => page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds)

for (const [name, query] of [
  ['AI factory', 'app=factory&view=build&sample=tiny&mode=2d'],
  ['Basic', 'app=basic&sample=tiny&mode=2d'],
] as const) {
  test.describe(`a new connector let go on the empty drawing, in ${name}`, () => {
    test('opens the list of shapes beside that place with the keyboard in its search, the connector still drawn; Enter gives the same shape again, joined', async ({ page }) => {
      const errors = await openApp(page, query)
      await viewAtRest(page)
      const before = await counts(page)
      const letGo = await pullOntoTheEmptyDrawing(page)

      await expect(search(page)).toBeFocused()
      await expect(search(page)).toHaveValue('')
      await expect(firstRow(page)).toContainText('The same shape again')
      await expect(firstRow(page)).toHaveAttribute('aria-selected', 'true')
      await expect(page.locator('.palette__joins-says')).toHaveText('Connects from Client')
      // Nothing is made yet, and the pulled connector still ends where it was let go.
      expect(await counts(page)).toEqual(before)
      expect(await looseEndsDrawn(page)).toBe(1)
      // The list stands inside the window, beside the place and not on it.
      const list = (await page.locator('.palette').boundingBox())!
      const view = page.viewportSize()!
      expect(list.x).toBeGreaterThanOrEqual(0)
      expect(list.y).toBeGreaterThanOrEqual(0)
      expect(list.x + list.width).toBeLessThanOrEqual(view.width)
      expect(list.y + list.height).toBeLessThanOrEqual(view.height)
      const beside = Math.hypot(Math.max(list.x - letGo.x, 0, letGo.x - (list.x + list.width)), Math.max(list.y - letGo.y, 0, letGo.y - (list.y + list.height)))
      expect(beside).toBeGreaterThan(4)
      expect(beside).toBeLessThan(40)

      await page.keyboard.press('Enter')
      await expect(search(page)).toHaveCount(0)
      expect(await counts(page)).toEqual([before[0] + 1, before[1] + 1])
      expect(await landed(page)).toMatchObject({ likeClient: true, joinedFromClient: 1, fromSide: 'n', nameOpen: true })
      expect(await looseEndsDrawn(page)).toBe(0)
      expect(errors).toEqual([])
    })

    test('three letters and Enter give the shape they find, there, joined; one undo takes the shape and its connector away', async ({ page }) => {
      const errors = await openApp(page, query)
      await viewAtRest(page)
      const before = await counts(page)
      await pullOntoTheEmptyDrawing(page)
      await expect(search(page)).toBeFocused()

      await page.keyboard.type('cyl')
      await expect(firstRow(page)).toHaveAttribute('aria-selected', 'true')
      const typed = await firstRow(page).getAttribute('data-command')
      expect(typed).toMatch(/^insert\./)
      await page.keyboard.press('Enter')
      await expect(search(page)).toHaveCount(0)
      expect(await counts(page)).toEqual([before[0] + 1, before[1] + 1])
      expect(await landed(page)).toMatchObject({ arms: typed, joinedFromClient: 1, fromSide: 'n', nameOpen: true })

      // Enter keeps the name as it stands; the shape and its connector are then one step to undo.
      await page.keyboard.press('Enter')
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => counts(page)).toEqual(before)
      expect(errors).toEqual([])
    })

    test('Escape makes nothing: no shape, no connector, the pulled connector gone and the selection as it was', async ({ page }) => {
      const errors = await openApp(page, query)
      await viewAtRest(page)
      const before = await counts(page)
      const selected = await selection(page)
      await pullOntoTheEmptyDrawing(page)
      await expect(search(page)).toBeFocused()

      await page.keyboard.press('Escape')
      await expect(search(page)).toHaveCount(0)
      expect(await counts(page)).toEqual(before)
      expect(await looseEndsDrawn(page)).toBe(0)
      expect(await selection(page)).toEqual(selected)
      expect(errors).toEqual([])
    })
  })
}

test('in the 3D view a new connector let go on the empty layer opens the list too, and Enter lays the same shape again there, joined', async ({ page }) => {
  const errors = await openApp(page, 'app=factory&view=build&sample=tiny&mode=3d')
  await viewAtRest(page)
  const before = await counts(page)
  await pullOntoTheEmptyDrawing(page, { x: -70, y: -50 })

  await expect(search(page)).toBeFocused()
  await expect(firstRow(page)).toContainText('The same shape again')
  expect(await counts(page)).toEqual(before)
  expect(await looseEndsDrawn(page)).toBe(1)

  await page.keyboard.press('Enter')
  await expect(search(page)).toHaveCount(0)
  expect(await counts(page)).toEqual([before[0] + 1, before[1] + 1])
  expect(await landed(page)).toMatchObject({ likeClient: true, joinedFromClient: 1, nameOpen: true })
  expect(errors).toEqual([])
})
