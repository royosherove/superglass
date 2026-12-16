import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/*
 * A drawing of many shapes, zoomed far out: every shape whose name has room wears its readable name as soon as
 * the view rests, with no key and no wheel, and after a step of zoom in and the step back out. A person met such a drawing with names on its first sixty shapes
 * alone: the others came when they zoomed in on them, and then stayed after the zoom back out.
 *
 * The names are read from the page's own record of each (`userData` of every plate of the group `shape-names`,
 * src/scene/names/ShapeNames.tsx): a name counts once it is whole, since a name fades in.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const COLUMNS = 15
const ROWS = 10
const SHAPES = COLUMNS * ROWS
/** A name or two have no room where a bar of the page stands over their place: so many shapes at the most may go without. */
const NO_ROOM = 3

/** How many shapes wear a readable name that is whole, and whether any name is still coming or going. */
const names = (page: Page): Promise<{ whole: number; onTheirWay: number }> =>
  page.evaluate(() => {
    const group = window.__app.bridge.root!.scene.getObjectByName('shape-names')
    let whole = 0
    let onTheirWay = 0
    for (const plate of group?.children ?? []) {
      if (!plate.name.startsWith('name:') || !plate.visible || !plate.userData.box) continue
      if (plate.userData.shown >= 1) whole += 1
      else onTheirWay += 1
    }
    return { whole, onTheirWay }
  })

/** Every name has come, and all the shapes but the few with no room wear one. */
const named = ({ whole, onTheirWay }: { whole: number; onTheirWay: number }): boolean => onTheirWay === 0 && whole >= SHAPES - NO_ROOM

test('a drawing of 150 shapes names its shapes as it opens zoomed out, and after a zoom in and back out', async ({ page }) => {
  const errors = await openApp(page, 'mode=2d&sample=tiny')
  await page.evaluate(
    ({ columns, shapes }) => {
      const { useDoc, runCommand } = window.__app
      const { doc } = useDoc.getState()
      const first = doc.nodes[Object.keys(doc.nodes)[0]]
      const nodes = Object.fromEntries(
        Array.from({ length: shapes }, (_, at) => {
          const id = `n_${at}`
          return [id, { ...first, id, label: `Unit ${String(at).padStart(3, '0')}`, position: { x: (at % columns) * 420, z: Math.floor(at / columns) * 300 } }]
        }),
      )
      useDoc.getState().setDocument({ ...doc, nodes, edges: {} })
      runCommand('view.fit')
    },
    { columns: COLUMNS, shapes: SHAPES },
  )
  await viewAtRest(page)
  await expect.poll(async () => named(await names(page))).toBe(true)

  await page.keyboard.press('=')
  await viewAtRest(page)
  await page.keyboard.press('-')
  await viewAtRest(page)
  await expect.poll(async () => named(await names(page))).toBe(true)
  expect(errors).toEqual([])
})
