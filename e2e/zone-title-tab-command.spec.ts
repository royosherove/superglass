import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * A person lays the title of a zone on a tab by one row of the list of commands: the row has no tick, then the
 * plate shows on the stage and the row is ticked, one Undo takes it back, and the same row takes it off. The
 * right bar says nothing of it. The simple interface lists the row too. On a made-up drawing of one zone and one
 * box, with real keys; the word is read from the drawing and the plate from the picture of the stage.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const ORCHARD = 'z_orchard'
const PRESS = 'bx_press'
const ROW = 'look.zoneTitle.tab'
const WIDE = 360
const DEEP = 280

/** Lays the made-up drawing with the store's own steps, as a person would draw it. */
const layDrawing = (page: Page) =>
  page.evaluate(
    ({ orchard, press, wide, deep }) => {
      const { useDoc, runCommand } = window.__app
      useDoc.getState().newDocument('Farm')
      const store = useDoc.getState()
      const layerId = store.doc.layers[0].id
      store.addNode({ id: orchard, layerId, kind: 'zone', x: 0, z: 0, label: 'Orchard', size: { width: wide, depth: deep } })
      store.addNode({ id: press, layerId, kind: 'box', x: 480, z: 0, label: 'Press' })
      runCommand('view.fit')
    },
    { orchard: ORCHARD, press: PRESS, wide: WIDE, deep: DEEP },
  )

const select = (page: Page, nodeIds: string[]) => page.evaluate((selection) => window.__app.useUI.getState().select(selection), { nodeIds, edgeIds: [] })

/** The word of the title of the zone, as the drawing keeps it. */
const titleWord = (page: Page): Promise<string> =>
  page.evaluate((id) => {
    const { style } = window.__app.useDoc.getState().doc.nodes[id] as { style: Record<string, unknown> }
    return 'titleAs' in style ? String(style.titleAs) : 'none'
  }, ORCHARD)

/** The picture of the stage at the north-west corner of the zone, where its title lies. */
async function titleCorner(page: Page): Promise<string> {
  const at = await page.evaluate(
    ({ id, wide, deep }) => {
      const { useDoc, bridge } = window.__app
      const node = useDoc.getState().doc.nodes[id] as { position: { x: number; z: number } }
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const v = camera.position.clone().set(node.position.x - wide / 2, 0, node.position.z - deep / 2).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    },
    { id: ORCHARD, wide: WIDE, deep: DEEP },
  )
  await viewAtRest(page)
  const picture = await page.screenshot({ clip: { x: Math.round(at.x) + 4, y: Math.round(at.y) + 4, width: 120, height: 40 } })
  return picture.toString('base64')
}

const row = (page: Page) => page.locator(`.palette__row[data-command="${ROW}"]`)
const tick = (page: Page) => row(page).locator('.palette__lead svg')

/** Opens the list of commands and types the words that find the row; the row then leads. */
async function findRow(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type('zone title')
  await expect(row(page)).toHaveAttribute('aria-selected', 'true')
  await expect(row(page)).toContainText('Zone title on a tab')
}

const rightBar = (page: Page) => page.getByRole('complementary', { name: 'Layers and properties' })

test('one row of the list of commands lays the title of a zone on a tab and takes it off, ticked while it is on; one Undo takes it back; the right bar says nothing of it', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await layDrawing(page)
  await viewAtRest(page)
  await select(page, [ORCHARD])
  // The part Look of the right bar stands folded until a person opens it.
  await rightBar(page).getByRole('button', { name: 'Look', exact: true }).click()
  const barBefore = await rightBar(page).innerText()
  const inTheCorner = await titleCorner(page)

  await findRow(page)
  await expect(tick(page)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect.poll(() => titleWord(page)).toBe('tab')
  await expect.poll(() => titleCorner(page)).not.toBe(inTheCorner)
  const onATab = await titleCorner(page)
  expect(await rightBar(page).innerText()).toBe(barBefore)

  await findRow(page)
  await expect(tick(page)).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(row(page)).toHaveCount(0)

  await pressChord(page, 'Mod+Z', 'windows')
  await expect.poll(() => titleWord(page)).toBe('none')
  await expect.poll(() => titleCorner(page)).toBe(inTheCorner)
  await findRow(page)
  await page.keyboard.press('Enter')
  await expect.poll(() => titleWord(page)).toBe('tab')
  await expect.poll(() => titleCorner(page)).toBe(onATab)

  await findRow(page)
  await expect(tick(page)).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect.poll(() => titleWord(page)).toBe('none')
  await expect.poll(() => titleCorner(page)).toBe(inTheCorner)

  await select(page, [PRESS])
  await findRow(page)
  await expect(row(page)).toHaveAttribute('aria-disabled', 'true')
  expect(errors).toEqual([])
})

test('the simple interface lists the row, and it lays the title of the selected zone on a tab there', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=lean')
  await layDrawing(page)
  await viewAtRest(page)
  await select(page, [ORCHARD])
  await findRow(page)
  await expect(tick(page)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect.poll(() => titleWord(page)).toBe('tab')
  await findRow(page)
  await expect(tick(page)).toHaveCount(1)
  expect(errors).toEqual([])
})
