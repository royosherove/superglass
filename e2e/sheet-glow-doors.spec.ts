import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, settled } from './helpers.ts'

/**
 * The glowing edge of a layer's sheet by the keyboard, in the 3D view. A drawing of three layers with a shape on
 * each: Quay, Barn and Kiln, bottom to top, Barn in hand. The list of commands typed "glowing edge" leads with the
 * row that gives the sheet of the layer in hand the edge; the row that takes the edge off every sheet is greyed
 * with its reason while no sheet has one. The parts of a sheet are read from the stage by their names:
 * `sheet-halo` is a band of the light and `sheet-core` its core.
 */

test.use({ viewport: { width: 1280, height: 800 } })

const GIVE = 'layer.sheetGlow'
const TAKE_ALL = 'layer.sheetsNoGlow'

const titleOf = (page: Page, id: string) => page.evaluate((command) => window.__app.allCommands().find((one: { id: string }) => one.id === command).title as string, id)

/** Makes the drawing: three layers bottom to top, a shape on each, the middle one in hand. */
const makeDrawing = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    useDoc.getState().newDocument('Farm')
    const store = useDoc.getState()
    const quay = store.doc.layers[0].id
    const barn = store.addLayer({ relativeTo: quay, where: 'above', name: 'Barn' })
    const kiln = store.addLayer({ relativeTo: barn, where: 'above', name: 'Kiln' })
    store.updateLayer(quay, { name: 'Quay' })
    for (const [at, layerId] of [quay, barn, kiln].entries()) store.addNode({ layerId, x: at * 160, z: at * 80 })
    useUI.getState().setActiveLayer(barn)
  })

/** Takes the layer of that name in hand. */
const inHand = async (page: Page, name: string): Promise<void> => {
  await page.evaluate((wanted) => {
    const { useDoc, useUI } = window.__app
    useUI.getState().setActiveLayer(useDoc.getState().doc.layers.find((layer: { name: string }) => layer.name === wanted).id)
  }, name)
  await settled(page)
}

/** The glowing edge that each layer keeps, bottom to top; null where it keeps none. */
const kept = (page: Page): Promise<(number | null)[]> => page.evaluate(() => window.__app.useDoc.getState().doc.layers.map((layer: { sheetGlow?: number }) => layer.sheetGlow ?? null))

/** How many bands of light and how many cores the sheet of each layer has on the stage, bottom to top. */
const light = (page: Page): Promise<[bands: number, cores: number][]> =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const parts = new Map<string, [number, number]>()
    // oxlint-disable-next-line typescript/no-explicit-any
    bridge.root.scene.traverse((o: any) => {
      if (o.name !== 'layer-sheet') return
      // oxlint-disable-next-line typescript/no-explicit-any
      const count = (name: string) => o.children.filter((child: any) => child.name === name).length
      parts.set(o.userData.layerId, [count('sheet-halo'), count('sheet-core')])
    })
    return useDoc.getState().doc.layers.map((layer: { id: string }) => parts.get(layer.id) ?? [0, 0])
  })

/** Opens the list of commands and types the words; the row that leads is the command's. */
async function typed(page: Page, words: string, id: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(words)
  await expect(page.locator('.palette__row').first()).toContainText(await titleOf(page, id))
}

const DARK = [0, 0] as const

test('"glowing edge" and Enter gives the sheet of the layer in hand a glowing edge that shows once another layer is in hand; the way back for every sheet is greyed until a sheet glows', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await makeDrawing(page)
  await settled(page)

  // No sheet glows: the row that takes the edge off every sheet is greyed and says why.
  await typed(page, 'glowing edge off every', TAKE_ALL)
  const wayBack = page.locator('.palette__row', { hasText: await titleOf(page, TAKE_ALL) })
  await expect(wayBack).toHaveAttribute('aria-disabled', 'true')
  await expect(wayBack).toContainText('No sheet has a glowing edge')
  await page.keyboard.press('Escape')

  // The row leads; Enter lays the number on the layer in hand, whose sheet keeps its own look, and a toast says where the light shows.
  const steps = () => page.evaluate(() => window.__app.useDoc.getState().past.length)
  const before = await steps()
  await typed(page, 'glowing edge', GIVE)
  await page.keyboard.press('Enter')
  expect(await kept(page)).toEqual([null, 0.6, null])
  expect(await steps()).toBe(before + 1)
  await settled(page)
  expect(await light(page)).toEqual([DARK, DARK, DARK])
  await expect(page.locator('.chrome-toast__text', { hasText: 'has a glowing edge. It shows when you work on another layer' })).toBeVisible()

  // Another layer in hand: the two bands and the core stand on the middle sheet.
  await inHand(page, 'Quay')
  await expect.poll(() => light(page)).toEqual([DARK, [2, 1], DARK])

  // One Undo takes the number away, and the light with it.
  await page.evaluate(() => window.__app.useDoc.getState().undo())
  expect(await kept(page)).toEqual([null, null, null])
  await expect.poll(() => light(page)).toEqual([DARK, DARK, DARK])

  // With the edge laid again, the way back takes every part of the light away.
  await inHand(page, 'Barn')
  await typed(page, 'glowing edge', GIVE)
  await page.keyboard.press('Enter')
  await inHand(page, 'Quay')
  await expect.poll(() => light(page)).toEqual([DARK, [2, 1], DARK])
  await typed(page, 'glowing edge off every', TAKE_ALL)
  await page.keyboard.press('Enter')
  expect(await kept(page)).toEqual([null, null, null])
  await expect.poll(() => light(page)).toEqual([DARK, DARK, DARK])
  expect(errors).toEqual([])
})
