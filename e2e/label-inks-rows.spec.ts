import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * A person sets the colours of a note in the monospace font by two rows of the list of commands: "Colours: By
 * kind" draws its commands and answers in two colours and is ticked while it holds, one Undo takes it back, and
 * "Colours: One" draws every line in one colour again. A box greys both rows. On a made-up drawing of one note
 * and one box, with real keys; the word is read from the drawing and the colours from the picture of the stage.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SHELF = 'nt_shelf'
const OVEN = 'bx_oven'
const BY_KIND = 'look.inks.shell'
const ONE = 'look.inks.none'
const WIDE = 420
const DEEP = 160

/** Lays the made-up drawing with the store's own steps, as a person would draw it. */
const layDrawing = (page: Page) =>
  page.evaluate(
    ({ shelf, oven, wide, deep }) => {
      const { useDoc, runCommand } = window.__app
      useDoc.getState().newDocument('Bakery')
      const store = useDoc.getState()
      const layerId = store.doc.layers[0].id
      store.addNode({ id: shelf, layerId, kind: 'note', x: 0, z: 0, label: '$ bakery status\ntwo ovens warm\n$ bakery bake rye\n12 loaves by noon', size: { width: wide, depth: deep }, style: { fill: '#1d1f24', font: 'mono', prompt: '$' } })
      store.addNode({ id: oven, layerId, kind: 'box', x: 560, z: 0, label: 'Oven' })
      runCommand('view.fit')
    },
    { shelf: SHELF, oven: OVEN, wide: WIDE, deep: DEEP },
  )

const select = (page: Page, nodeIds: string[]) => page.evaluate((selection) => window.__app.useUI.getState().select(selection), { nodeIds, edgeIds: [] })

/** The word for the inks of the note, as the drawing keeps it. */
const inksWord = (page: Page): Promise<string> =>
  page.evaluate((id) => {
    const { style } = window.__app.useDoc.getState().doc.nodes[id] as { style: Record<string, unknown> }
    return 'inks' in style ? String(style.inks) : 'none'
  }, SHELF)

/** The picture of the stage over the note, where its lines lie. */
async function notePicture(page: Page): Promise<string> {
  const at = await page.evaluate(
    ({ id, wide, deep }) => {
      const { useDoc, bridge } = window.__app
      const node = useDoc.getState().doc.nodes[id] as { position: { x: number; z: number } }
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const corner = (dx: number, dz: number) => {
        const v = camera.position.clone().set(node.position.x + dx, 0, node.position.z + dz).project(camera)
        return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
      }
      return { from: corner(-wide / 2, -deep / 2), to: corner(wide / 2, deep / 2) }
    },
    { id: SHELF, wide: WIDE, deep: DEEP },
  )
  await viewAtRest(page)
  const clip = { x: Math.round(at.from.x) + 4, y: Math.round(at.from.y) + 4, width: Math.round(at.to.x - at.from.x) - 8, height: Math.round(at.to.y - at.from.y) - 8 }
  return (await page.screenshot({ clip })).toString('base64')
}

const row = (page: Page, id: string) => page.locator(`.palette__row[data-command="${id}"]`)
const tick = (page: Page, id: string) => row(page, id).locator('.palette__lead svg')

/** Opens the list of commands and types the title of a row; the row then leads. */
async function findRow(page: Page, id: string, title: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(title)
  await expect(row(page, id)).toHaveAttribute('aria-selected', 'true')
  await expect(row(page, id)).toContainText(title)
}

const findByKind = (page: Page) => findRow(page, BY_KIND, 'Colours: By kind')
const findOne = (page: Page) => findRow(page, ONE, 'Colours: One')

test('two rows of the list of commands draw a note in the monospace font in two colours and in one again, the one that holds ticked; one Undo each', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await layDrawing(page)
  await viewAtRest(page)
  // The picture is of the note with nothing selected, so that the marks of a selection are in none of them.
  const inOneColour = await notePicture(page)

  await select(page, [SHELF])
  await findByKind(page)
  await expect(tick(page, BY_KIND)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect.poll(() => inksWord(page)).toBe('shell')
  await select(page, [])
  await expect.poll(() => notePicture(page)).not.toBe(inOneColour)
  const byKind = await notePicture(page)

  await select(page, [SHELF])
  await findByKind(page)
  await expect(tick(page, BY_KIND)).toHaveCount(1)
  await page.keyboard.press('Escape')
  await findOne(page)
  await expect(tick(page, ONE)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(row(page, ONE)).toHaveCount(0)

  await pressChord(page, 'Mod+Z', 'windows')
  await expect.poll(() => inksWord(page)).toBe('none')
  await select(page, [])
  await expect.poll(() => notePicture(page)).toBe(inOneColour)

  await select(page, [SHELF])
  await findByKind(page)
  await page.keyboard.press('Enter')
  await expect.poll(() => inksWord(page)).toBe('shell')
  await findOne(page)
  await page.keyboard.press('Enter')
  await expect.poll(() => inksWord(page)).toBe('none')
  await findOne(page)
  await expect(tick(page, ONE)).toHaveCount(1)
  await page.keyboard.press('Escape')
  await pressChord(page, 'Mod+Z', 'windows')
  await expect.poll(() => inksWord(page)).toBe('shell')
  await select(page, [])
  await expect.poll(() => notePicture(page)).toBe(byKind)

  await select(page, [OVEN])
  await findByKind(page)
  await expect(row(page, BY_KIND)).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Escape')
  await findOne(page)
  await expect(row(page, ONE)).toHaveAttribute('aria-disabled', 'true')
  expect(errors).toEqual([])
})
