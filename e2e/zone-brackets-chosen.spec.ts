import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * A person gives a zone corner brackets as its frame by the fourth picture of the row under Border in the right
 * bar, sees them on the stage and takes them back with one Undo; a connector keeps its three dashes, in the right
 * bar and in the bar over it. On a made-up drawing of one zone and two joined boxes, with a real pointer and real
 * keys; the frame is read from the drawing and from the picture of the stage.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const MOAT = 'z_moat'
const TANNERY = 'bx_tannery'
const SMITHY = 'bx_smithy'
const CART = 'ln_cart'
const WIDE = 360
const DEEP = 280
const FOURTH = 'Corner brackets'

/** Lays the made-up drawing with the store's own steps, as a person would draw it. */
const layDrawing = (page: Page) =>
  page.evaluate(
    ({ moat, tannery, smithy, cart, wide, deep }) => {
      const { useDoc, runCommand } = window.__app
      useDoc.getState().newDocument('Castle')
      const store = useDoc.getState()
      const layerId = store.doc.layers[0].id
      store.addNode({ id: moat, layerId, kind: 'zone', x: 0, z: 0, label: 'Moat', size: { width: wide, depth: deep } })
      store.addNode({ id: tannery, layerId, kind: 'box', x: 480, z: -120, label: 'Tannery' })
      store.addNode({ id: smithy, layerId, kind: 'box', x: 480, z: 160, label: 'Smithy' })
      store.addEdge({ id: cart, source: tannery, target: smithy })
      runCommand('view.fit')
    },
    { moat: MOAT, tannery: TANNERY, smithy: SMITHY, cart: CART, wide: WIDE, deep: DEEP },
  )

const select = (page: Page, nodeIds: string[], edgeIds: string[] = []) =>
  page.evaluate((selection) => window.__app.useUI.getState().select(selection), { nodeIds, edgeIds })

/** The two words of the frame of the zone, as the drawing keeps them. */
const frameWords = (page: Page): Promise<string> =>
  page.evaluate((id) => {
    const { style } = window.__app.useDoc.getState().doc.nodes[id] as { style: Record<string, unknown> }
    return `frame ${'frame' in style ? String(style.frame) : 'none'}, dash ${'dash' in style ? String(style.dash) : 'none'}`
  }, MOAT)

/** The picture of the stage round the middle of the south side of the zone: its wall, or the opening between two brackets. */
async function southSide(page: Page): Promise<string> {
  const at = await page.evaluate(
    ({ id, deep }) => {
      const { useDoc, bridge } = window.__app
      const node = useDoc.getState().doc.nodes[id] as { position: { x: number; z: number } }
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const v = camera.position.clone().set(node.position.x, 0, node.position.z + deep / 2).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    },
    { id: MOAT, deep: DEEP },
  )
  await viewAtRest(page)
  const picture = await page.screenshot({ clip: { x: Math.round(at.x) - 30, y: Math.round(at.y) - 15, width: 60, height: 30 } })
  return picture.toString('base64')
}

const rightBar = (page: Page) => page.getByRole('complementary', { name: 'Layers and properties' })
const rowUnderBorder = (page: Page) => rightBar(page).getByRole('radiogroup', { name: 'Zone dashes', exact: true })
const choice = (page: Page, name: string) => rowUnderBorder(page).getByRole('radio', { name, exact: true })

test('the fourth picture of the row under Border gives a zone corner brackets, one Undo takes them back, and a connector keeps three dashes', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await layDrawing(page)
  await viewAtRest(page)
  await select(page, [MOAT])

  // The part Look of the right bar stands folded until a person opens it.
  await rightBar(page).getByRole('button', { name: 'Look', exact: true }).click()
  await expect(rowUnderBorder(page).getByRole('radio')).toHaveCount(4)
  await expect(choice(page, 'Solid')).toHaveAttribute('aria-checked', 'true')
  const walled = await southSide(page)

  await choice(page, FOURTH).click()
  await expect.poll(() => frameWords(page)).toBe('frame brackets, dash none')
  await expect(choice(page, FOURTH)).toHaveAttribute('aria-checked', 'true')
  await expect(choice(page, 'Solid')).toHaveAttribute('aria-checked', 'false')
  await expect.poll(() => southSide(page)).not.toBe(walled)

  await pressChord(page, 'Mod+Z', 'windows')
  await expect.poll(() => frameWords(page)).toBe('frame none, dash none')
  await expect(choice(page, 'Solid')).toHaveAttribute('aria-checked', 'true')
  await expect.poll(() => southSide(page)).toBe(walled)

  await select(page, [], [CART])
  await expect(rowUnderBorder(page)).toHaveCount(0)
  // The part Look of a connector is a fold of its own.
  await rightBar(page).getByRole('button', { name: 'Look', exact: true }).click()
  await expect(rightBar(page).getByRole('radio', { name: 'Dashed', exact: true })).toHaveCount(1)
  await expect(rightBar(page).getByRole('radio', { name: FOURTH, exact: true })).toHaveCount(0)
  await page.getByTestId('selection-toolbar').getByRole('button', { name: 'Connector dashes' }).click()
  for (const name of ['Solid', 'Dashed', 'Dotted']) await expect(page.getByRole('radio', { name, exact: true })).toHaveCount(2)
  await expect(page.getByRole('radio', { name: FOURTH, exact: true })).toHaveCount(0)
  expect(errors).toEqual([])
})
