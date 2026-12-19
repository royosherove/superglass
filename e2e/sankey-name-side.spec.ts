import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { gridStep, nodePosition, onPage, openApp, settled, viewAtRest } from './helpers.ts'

/**
 * The readable names of the bars of a Sankey when a hand moves one bar out of its column. The case pastes a
 * table of a bakery by the key of the page (nine bars in three columns), fits the view, and reads from the
 * stage on which side of its bar each name stands, with nothing picked and the pointer away. Held flat and in
 * 3D: once the second bar of the last column stands by hand west of its column, every name that showed beside
 * another bar is on the side it had before, also after the names are laid afresh, and the moved bar still has
 * its name.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = String.fromCodePoint(0x09)
const BAKERY = [
  ['Grain', 'Mill', '72'],
  ['Sugar', 'Mill', '28'],
  ['Mill', 'Bread', '32'],
  ['Mill', 'Rolls', '8'],
  ['Mill', 'Cakes', '16'],
  ['Mill', 'Pies', '24'],
  ['Mill', 'Buns', '14'],
  ['Mill', 'Crumbs', '6'],
]
const MOVED = 'Rolls'
/** A place of the page with no shape under it. */
const AWAY = { x: 150, y: 180 }

/** Pastes the table by the key of the page with nothing selected, fits the view, and answers the ids of its bars by their names. */
async function layBakery(page: Page): Promise<Record<string, string>> {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate((table) => navigator.clipboard.writeText(table), BAKERY.map((row) => row.join(TAB)).join('\n'))
  await page.keyboard.press('ControlOrMeta+v')
  const read = () =>
    page.evaluate(() => {
      const { nodes, edges } = window.__app.useDoc.getState().doc
      const bands = (Object.values(edges) as Array<{ sankey?: string; source: { nodeId: string }; target: { nodeId: string } }>).filter((edge) => typeof edge.sankey === 'string')
      if (bands.length === 0) return null
      const ends = new Set(bands.flatMap((edge) => [edge.source.nodeId, edge.target.nodeId]))
      return Object.fromEntries([...ends].map((id) => [nodes[id].label as string, id]))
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

/** On which side of its bar the readable name of each bar stands, by the bars' names; null for a name that does not show whole. */
const sidesNow = (page: Page, bars: Record<string, string>): Promise<Record<string, string | null>> =>
  page.evaluate((bars) => {
    const group = window.__app.bridge.root!.scene.getObjectByName('shape-names')
    return Object.fromEntries(
      Object.entries(bars).map(([name, id]) => {
        const plate = group?.getObjectByName(`name:${id}`)
        return [name, plate?.visible && plate.userData.shown >= 1 ? (plate.userData.place as string) : null]
      }),
    )
  }, bars)

/** Whether a name of these bars is still coming or going: its plate is drawn and not whole. */
const fades = (page: Page, bars: Record<string, string>): Promise<boolean> =>
  page.evaluate((ids) => {
    const group = window.__app.bridge.root!.scene.getObjectByName('shape-names')
    return ids.some((id) => {
      const plate = group?.getObjectByName(`name:${id}`)
      return plate?.visible === true && !(plate.userData.shown >= 1)
    })
  }, Object.values(bars))

/** The sides once nothing is picked, the pointer is away, the view rests and the names stand still: two readings a drawing apart say the same and no name fades. */
async function sidesAtRest(page: Page, bars: Record<string, string>): Promise<Record<string, string | null>> {
  await page.keyboard.press('Escape')
  await page.mouse.move(AWAY.x, AWAY.y)
  await viewAtRest(page)
  let sides = await sidesNow(page, bars)
  await expect
    .poll(async () => {
      const was = JSON.stringify(sides)
      await settled(page)
      sides = await sidesNow(page, bars)
      return JSON.stringify(sides) === was && !(await fades(page, bars))
    })
    .toBe(true)
  return sides
}

/** Lays the names afresh, as a drawing that opens does: the other view and back. */
async function laidAfresh(page: Page, mode: '2d' | '3d'): Promise<void> {
  for (const view of [mode === '2d' ? '3d' : '2d', mode]) {
    await page.evaluate((view) => window.__app.useUI.getState().setViewMode(view), view)
    await viewAtRest(page)
  }
}

/** Where the body of a bar is on the page: its middle at half its height. */
const barOnPage = (page: Page, id: string): Promise<{ x: number; y: number }> =>
  page.evaluate((id) => {
    const { useDoc, bridge } = window.__app
    const { size } = useDoc.getState().doc.nodes[id] as { size: { height: number } }
    const { camera, scene, gl } = bridge.root!
    const at = (scene as unknown as { getObjectByName(name: string): { position: { x: number; y: number; z: number } } }).getObjectByName(`node:${id}`).position
    camera.updateMatrixWorld()
    const rect = gl.domElement.getBoundingClientRect()
    const seen = camera.position.clone().set(at.x, at.y + size.height / 2, at.z).project(camera)
    return { x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height }
  }, id)

for (const mode of ['2d', '3d'] as const) {
  test(`the names of the other bars keep their sides when a bar is dragged out of its column (${mode})`, async ({ page }) => {
    await openApp(page, `sample=tiny&mode=${mode}`)
    const bars = await layBakery(page)
    const before = await sidesAtRest(page, bars)
    /** The bars that are not moved and whose names show: most of the nine. */
    const others = Object.keys(bars).filter((name) => name !== MOVED && before[name] !== null)
    expect(others.length).toBeGreaterThan(4)

    const laid = await nodePosition(page, bars[MOVED])
    const grid = await gridStep(page)
    const from = await barOnPage(page, bars[MOVED])
    const to = await onPage(page, { x: laid.x - 6 * grid, z: laid.z + 2 * grid })
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
    await page.mouse.move(to.x, to.y, { steps: 4 })
    await page.mouse.up()
    await settled(page)
    const stands = await nodePosition(page, bars[MOVED])
    expect(laid.x - stands.x).toBeGreaterThan(grid)

    // As the hand left it, and once more with the names laid afresh.
    for (const afresh of [false, true]) {
      if (afresh) await laidAfresh(page, mode)
      const after = await sidesAtRest(page, bars)
      expect(after[MOVED]).not.toBeNull()
      for (const name of others) expect(after[name], `${name}${afresh ? ', laid afresh' : ''}`).toBe(before[name])
    }
  })
}
