import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { BACK_ROW, copiedAsTable, COPY_TABLE_ROW, NO_RING, PLAIN_CONNECTOR_ROW, SANKEY, SELECT_WHOLE, TIDY_ROW } from '../src/commands/defs/sankeyWords.ts'
import { openApp, settled, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * The rest of the right-click rows of a Sankey, each by a real right click in the flat view. The case pastes a
 * table of its own by the key of the page: two wells that feed two tanks, and a small band from the first tank
 * back to its well, which closes a ring. Held: under “Sankey” on a bar, “Tidy the order” stands the bars so that
 * no bands cross and one Undo takes it back; “Copy as a table” writes the rows between tabs to the clipboard at
 * the press and changes nothing; “Select the whole Sankey” selects its four bars and three bands. On a band,
 * “This band goes back” is greyed with its reason where the band closes no ring, and sends a band of the ring
 * back in one step that Undo takes back; “Make it a plain connector” leaves a connector, and Undo a band again.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = String.fromCodePoint(0x09)
const TABLE = [
  ['Well A', 'Tank A', '10'],
  ['Well B', 'Tank B', '10'],
  ['Tank A', 'Well A', '4'],
]
  .map((row) => row.join(TAB))
  .join('\n')

/** What the drawing holds of the pasted Sankey, by the names of its bars. */
const held = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { nodes, edges } = useDoc.getState().doc
    const bars = Object.values(nodes) as Array<{ id: string; label: string; position: { z: number } }>
    const named = (id: string) => nodes[id]?.label as string
    const bands = (Object.values(edges) as Array<{ id: string; sankey?: string; back?: true; source: { nodeId: string }; target: { nodeId: string } }>).filter((edge) => named(edge.source.nodeId)?.match(/^(Well|Tank) /))
    const { selection, toasts } = useUI.getState()
    return {
      bar: Object.fromEntries(bars.map((bar) => [bar.label, bar.id])) as Record<string, string>,
      across: Object.fromEntries(bars.map((bar) => [bar.label, bar.position.z])) as Record<string, number>,
      band: Object.fromEntries(bands.map((band) => [`${named(band.source.nodeId)} to ${named(band.target.nodeId)}`, { id: band.id, sankey: band.sankey !== undefined, back: band.back === true }])),
      selected: [selection.nodeIds.length, selection.edgeIds.length],
      said: (toasts as Array<{ message: string }>).map((toast) => toast.message),
      steps: useDoc.getState().past.length as number,
    }
  })

/** Whether the bands from the wells to the tanks cross: the wells stand in the other order than their tanks. */
const crossed = (across: Record<string, number>): boolean => across['Well A'] < across['Well B'] !== across['Tank A'] < across['Tank B']

/** Where the plate with the amount of a band is on the page: the band is picked for it, and let go again. */
async function bandOnPage(page: Page, id: string): Promise<{ x: number; y: number }> {
  const pick = async (edgeIds: string[]) => {
    await page.evaluate((edgeIds) => window.__app.useUI.getState().select({ nodeIds: [], edgeIds }), edgeIds)
    await settled(page)
  }
  await pick([id])
  const spot = await page.evaluate((id) => {
    const { root, store } = window.__app.bridge
    const plate = store!.getState().scene.getObjectByName(`sankey-amount:${id}`)
    if (!plate) return null
    const camera = root!.camera
    camera.updateMatrixWorld()
    const rect = root!.gl.domElement.getBoundingClientRect()
    const at = plate.getWorldPosition(camera.position.clone()).project(camera)
    return { x: rect.left + ((at.x + 1) / 2) * rect.width, y: rect.top + ((1 - at.y) / 2) * rect.height }
  }, id)
  await pick([])
  expect(spot, 'the plate of the picked band').not.toBeNull()
  return spot!
}

/** A right click there, and the menu that it opens. */
async function rightClick(page: Page, at: { x: number; y: number }): Promise<Locator> {
  await page.mouse.click(at.x, at.y, { button: 'right' })
  const menu = page.getByRole('menu').first()
  await menu.waitFor()
  return menu
}

/** A right click on a bar, and what stands under the row “Sankey” of its menu. */
async function underSankey(page: Page, bar: string): Promise<Locator> {
  const menu = await rightClick(page, await shapeOnPage(page, bar))
  await menu.getByRole('menuitem', { name: SANKEY, exact: true }).click()
  const under = page.getByRole('menu', { name: SANKEY, exact: true })
  await expect(under).toBeVisible()
  return under
}

const undo = async (page: Page): Promise<void> => {
  await page.keyboard.press('ControlOrMeta+z')
  await settled(page)
}

test('the rows of a Sankey on a right click: tidy the order, copy as a table, select the whole, this band goes back, make it a plain connector', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate((table) => navigator.clipboard.writeText(table), TABLE)
  await page.keyboard.press('ControlOrMeta+v')
  await expect.poll(async () => Object.keys((await held(page)).band).length).toBe(3)
  const { bar, band } = await held(page)
  expect(band['Tank A to Well A'].back, 'the small band of the ring goes back').toBe(true)

  // The tanks are stood in the other order, as a person may have left them: the bands to them cross.
  await page.evaluate(
    ([one, other]) => {
      const { useDoc, bridge } = window.__app
      useDoc.getState().apply((draft: { nodes: Record<string, { position: { z: number } }> }) => {
        const z = draft.nodes[one].position.z
        draft.nodes[one].position.z = draft.nodes[other].position.z
        draft.nodes[other].position.z = z
      })
      bridge.camera?.fit('all', { animate: false })
    },
    [bar['Tank A'], bar['Tank B']],
  )
  await viewAtRest(page)
  await settled(page)
  const untidy = await held(page)
  expect(crossed(untidy.across), 'the bands cross before the tidy').toBe(true)

  // Tidy the order: one step, no bands cross; Undo stands the bars as they stood.
  await (await underSankey(page, bar['Well B'])).getByRole('menuitem', { name: TIDY_ROW, exact: true }).click()
  await settled(page)
  const tidy = await held(page)
  expect(crossed(tidy.across), 'the bands cross after the tidy').toBe(false)
  expect(tidy.steps).toBe(untidy.steps + 1)
  await undo(page)
  expect((await held(page)).across).toEqual(untidy.across)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await settled(page)
  expect((await held(page)).across).toEqual(tidy.across)

  // Copy as a table: the rows between tabs are on the clipboard after the press, and the drawing is as it was.
  await page.evaluate(() => navigator.clipboard.writeText('nothing of a Sankey'))
  const copy = (await underSankey(page, bar['Well B'])).getByRole('menuitem', { name: COPY_TABLE_ROW, exact: true })
  expect(await page.evaluate(() => navigator.clipboard.readText()), 'the clipboard while the menu is open').toBe('nothing of a Sankey')
  await copy.click()
  await expect.poll(async () => (await held(page)).said).toContain(copiedAsTable(3))
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(TABLE)
  expect((await held(page)).steps).toBe(tidy.steps)

  // Select the whole Sankey: its four bars and its three bands.
  await (await underSankey(page, bar['Well B'])).getByRole('menuitem', { name: SELECT_WHOLE, exact: true }).click()
  expect((await held(page)).selected).toEqual([4, 3])
  expect((await held(page)).steps).toBe(tidy.steps)

  // This band goes back: greyed with its reason on a band that closes no ring.
  const noRing = (await rightClick(page, await bandOnPage(page, band['Well B to Tank B'].id))).getByRole('menuitemcheckbox', { name: BACK_ROW })
  await expect(noRing).toHaveAttribute('aria-disabled', 'true')
  await expect(noRing).toContainText(NO_RING)
  await page.keyboard.press('Escape')

  // On the other band of the ring it sends that band back and the small one forward, in one step.
  await (await rightClick(page, await bandOnPage(page, band['Well A to Tank A'].id))).getByRole('menuitemcheckbox', { name: BACK_ROW }).click()
  await settled(page)
  const turned = await held(page)
  expect([turned.band['Well A to Tank A'].back, turned.band['Tank A to Well A'].back]).toEqual([true, false])
  expect(turned.steps).toBe(tidy.steps + 1)
  await undo(page)
  const again = await held(page)
  expect([again.band['Well A to Tank A'].back, again.band['Tank A to Well A'].back]).toEqual([false, true])

  // Make it a plain connector: the band is a connector, and one Undo makes it a band again.
  await (await rightClick(page, await bandOnPage(page, band['Well B to Tank B'].id))).getByRole('menuitem', { name: PLAIN_CONNECTOR_ROW, exact: true }).click()
  await settled(page)
  expect((await held(page)).band['Well B to Tank B'].sankey).toBe(false)
  expect((await held(page)).steps).toBe(tidy.steps + 1)
  await undo(page)
  expect((await held(page)).band['Well B to Tank B'].sankey).toBe(true)
  expect(errors).toEqual([])
})
