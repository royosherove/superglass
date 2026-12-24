import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { gridStep, nodePosition, onPage, openApp, settled, viewAtRest } from './helpers.ts'
import { paste, tableOf } from './sankeyKit.ts'

/**
 * A bar of a Sankey that stands by hand and is let go beside where its Sankey lays it. The case pastes a made
 * table by the key of the page (two small bars feed a long one, so each small bar lies far from the middle of
 * its column), drags a small bar away, so that it stands by hand, and drags it back to a few units beside
 * where it lay. It reads the drawing of the page, and the record of the Sankey by the model's own module: held there the bar still stands by hand; let go, it lies
 * where it lay and its Sankey says no place of it; one Undo gives it back by hand where it was placed.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const KILN = [
  ['Clay', 'Kiln', 9],
  ['Sand', 'Kiln', 7],
  ['Kiln', 'Tiles', 13],
  ['Kiln', 'Bricks', 12],
  ['Kiln', 'Pots', 10],
  ['Kiln', 'Pipes', 9],
  ['Kiln', 'Vases', 7],
  ['Kiln', 'Bowls', 5],
]

interface Place {
  x: number
  z: number
}

/** Pastes the kiln by the key of the page and fits the view to it: the id of its Sankey and the ids of its bars by their names. */
async function layKiln(page: Page): Promise<{ sankey: string; bars: Record<string, string> }> {
  await paste(page, tableOf(KILN))
  const read = () =>
    page.evaluate(() => {
      const { nodes, edges } = window.__app.useDoc.getState().doc
      const bands = (Object.values(edges) as Array<{ sankey?: string; source: { nodeId: string }; target: { nodeId: string } }>).filter((edge) => typeof edge.sankey === 'string')
      if (bands.length === 0) return null
      const ends = new Set(bands.flatMap((edge) => [edge.source.nodeId, edge.target.nodeId]))
      return { sankey: bands[0].sankey!, bars: Object.fromEntries([...ends].map((id) => [nodes[id].label as string, id])) }
    })
  await expect.poll(read).not.toBeNull()
  await page.evaluate(() => {
    const { useUI, bridge } = window.__app
    useUI.getState().select({ nodeIds: [], edgeIds: [] })
    bridge.camera?.fit('all', { animate: false })
  })
  await viewAtRest(page)
  await settled(page)
  return (await read())!
}

/** The module of the page that reads the record of a Sankey. */
const MODEL = '/src/model/sankey.ts'

/** What the Sankey says by hand of a bar; null where it says nothing of it. */
const byHand = (page: Page, sankey: string, bar: string): Promise<{ x?: number; z?: number } | null> =>
  page.evaluate(
    async ([path, sankey, bar]) => {
      const { sankeyOf } = await import(path)
      return (sankeyOf(window.__app.useDoc.getState().doc, sankey)?.hand?.[bar] ?? null) as { x?: number; z?: number } | null
    },
    [MODEL, sankey, bar] as const,
  )

/** How many steps Undo can take back. */
const steps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length as number)

/** Presses on the middle of a bar and moves the pointer to where a place of the drawing is on the page; the button stays down. */
async function holdAt(page: Page, bar: string, place: Place): Promise<void> {
  const [from, to] = [await onPage(page, await nodePosition(page, bar)), await onPage(page, place)]
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 4 })
  await settled(page)
}

async function letGo(page: Page): Promise<void> {
  await page.mouse.up()
  await settled(page)
}

test('a placed bar that is dragged back and let go beside where its Sankey lays it lies there, and one Undo gives it back by hand', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const { sankey, bars } = await layKiln(page)
  const sand = bars.Sand
  const lay = await nodePosition(page, sand)
  // A move lands on the grid, and a bar is laid again within half a step of where its Sankey lays it.
  const reach = (await gridStep(page)) / 2

  await holdAt(page, sand, { x: lay.x + 40, z: lay.z + 100 })
  await letGo(page)
  const placed = await nodePosition(page, sand)
  const saidPlaced = await byHand(page, sankey, sand)
  expect(Math.abs(placed.x - lay.x)).toBeGreaterThan(reach)
  expect(saidPlaced).not.toBeNull()
  const before = await steps(page)

  await holdAt(page, sand, { x: lay.x, z: lay.z - 7 })
  const held = await nodePosition(page, sand)
  expect(held).not.toEqual(lay)
  expect(Math.abs(held.x - lay.x)).toBeLessThanOrEqual(reach)
  expect(Math.abs(held.z - lay.z)).toBeLessThanOrEqual(reach)
  expect(await byHand(page, sankey, sand)).not.toBeNull()

  await letGo(page)
  expect(await nodePosition(page, sand)).toEqual(lay)
  expect(await byHand(page, sankey, sand)).toBeNull()
  expect(await steps(page)).toBe(before + 1)

  await page.keyboard.press('ControlOrMeta+z')
  await settled(page)
  expect(await nodePosition(page, sand)).toEqual(placed)
  expect(await byHand(page, sankey, sand)).toEqual(saidPlaced)
})
