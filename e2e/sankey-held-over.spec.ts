import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodePosition, onPage, openApp, settled, viewAtRest } from './helpers.ts'
import { paste, tableOf } from './sankeyKit.ts'

/**
 * Bars of a Sankey that a hand holds where they cannot stay. The case pastes a table of its own by the key of
 * the page (two sources, one bar that they feed, five bars that it feeds), selects two of the five and drags
 * them, flat, past the next bar of their column to where the band that feeds them has too little room. While
 * they are held there the next bar, the band that arrives at it and its name stand where they stood before
 * the press; let go, every bar stands where it stood and there is no step to undo.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Water from two sources through the mains to five uses, each of another amount. */
const WORKS: ReadonlyArray<readonly [string, string, number]> = [
  ['Spring', 'Mains', 46],
  ['Well', 'Mains', 18],
  ['Mains', 'Homes', 23],
  ['Mains', 'Farms', 14],
  ['Mains', 'Mills', 9],
  ['Mains', 'Baths', 12],
  ['Mains', 'Leaks', 6],
]

/** Pastes the table with nothing selected and fits the view to it: the id of the Sankey and the ids of its bars by their names. */
async function layWorks(page: Page): Promise<{ sankey: string; bars: Record<string, string> }> {
  await paste(page, tableOf(WORKS))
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
    window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] })
    window.__app.bridge.camera?.fit('all', { animate: false })
  })
  await viewAtRest(page)
  await settled(page)
  return (await read())!
}

/**
 * The band that arrives at a bar and the words beside that bar, as the stage draws them now: the room of the
 * band in its mesh and what its numbers add up to, to a tenth, and where each line of the words lies. Null
 * for what is not drawn.
 */
const drawnAtBar = (page: Page, sankey: string, bar: string): Promise<{ band: string | null; words: string | null }> =>
  page.evaluate(
    async ({ sankey, bar }) => {
      const { BAND_ROOM, gapsDrawn } = await import('/src/scene/sankey/bandArrays.ts' as string)
      const { useDoc, bridge } = window.__app
      const doc = useDoc.getState().doc
      const scene = bridge.root!.scene as unknown as {
        getObjectByName(name: string): { children: Array<{ name: string; position: { x: number; y: number; z: number }; geometry: { attributes: { position: { array: Float32Array } } } }> } | undefined
      }
      const numbers = BAND_ROOM.points * 3
      const meshes = (scene.getObjectByName('sankeys')?.children ?? []).filter((child) => child.name.startsWith('sankey-bands:'))
      let band: string | null = null
      ;(gapsDrawn(doc, sankey) as Array<{ bands: Array<{ id: string }> }>).forEach((gap, nth) => {
        const room = gap.bands.findIndex(({ id }) => doc.edges[id].target.nodeId === bar)
        if (room < 0 || !meshes[nth]) return
        const { position, geometry } = meshes[nth]
        const from = [position.x, position.y, position.z]
        let sum = 0
        geometry.attributes.position.array.subarray(room * numbers, (room + 1) * numbers).forEach((value, at) => (sum += (value + from[at % 3]) * (1 + (at % 3))))
        band = `${nth}:${room}:${sum.toFixed(1)}`
      })
      const lines = scene.getObjectByName(`sankey-words-of:${bar}`)?.children.map(({ position }) => `${position.x.toFixed(1)} ${position.z.toFixed(1)}`)
      return { band, words: lines && lines.length > 0 ? lines.join('; ') : null }
    },
    { sankey, bar },
  )

/** What the stage draws at a bar once two looks, a frame apart, say the same: the words are mounted when their font has come. */
async function drawnAtRest(page: Page, sankey: string, bar: string): Promise<{ band: string | null; words: string | null }> {
  let was = await drawnAtBar(page, sankey, bar)
  await expect(async () => {
    await settled(page)
    const now = await drawnAtBar(page, sankey, bar)
    const same = JSON.stringify(now) === JSON.stringify(was)
    was = now
    expect(same && now.band !== null && now.words !== null).toBe(true)
  }).toPass()
  return was
}

const steps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const drawing = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))

test('two bars held past a third where they cannot stay leave its band and its name where they were; let go, every bar stands where it stood', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const { sankey, bars } = await layWorks(page)
  const [farms, mills, baths] = [bars.Farms, bars.Mills, bars.Baths]
  const [mainsAt, farmsAt, millsAt, bathsAt] = [await nodePosition(page, bars.Mains), await nodePosition(page, farms), await nodePosition(page, mills), await nodePosition(page, baths)]
  expect(farmsAt.z).toBeLessThan(millsAt.z)
  expect(millsAt.z).toBeLessThan(bathsAt.z)
  const thick = await page.evaluate((id) => (window.__app.useDoc.getState().doc.nodes[id] as { size: { width: number } }).size.width, farms)
  const [before, undoable, drawn] = [await drawnAtRest(page, sankey, baths), await steps(page), await drawing(page)]

  // Both bars in one hand: one bar alone is held to its room, several go where they are asked.
  await page.evaluate((nodeIds) => window.__app.useUI.getState().select({ nodeIds, edgeIds: [] }), [farms, mills])
  const from = await onPage(page, millsAt)
  const to = await onPage(page, { x: mainsAt.x + thick + 10, z: bathsAt.z + 14 })
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 4 })
  await settled(page)

  // Held: the two bars are under the hand, past the third and too near the bar that feeds them.
  const held = await nodePosition(page, mills)
  expect(held.z).toBeGreaterThan(bathsAt.z)
  expect(held.x - mainsAt.x - thick).toBeLessThan(24)
  expect((await nodePosition(page, farms)).x).toBe(held.x)
  expect(await nodePosition(page, baths)).toEqual(bathsAt)
  expect(await drawnAtRest(page, sankey, baths)).toEqual(before)

  await page.mouse.up()
  await settled(page)
  expect(await drawing(page)).toBe(drawn)
  expect(await steps(page)).toBe(undoable)
  expect(await drawnAtRest(page, sankey, baths)).toEqual(before)
})
