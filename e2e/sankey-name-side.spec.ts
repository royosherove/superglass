import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { gridStep, nodePosition, onPage, openApp, settled, viewAtRest } from './helpers.ts'
import { paste, tableOf } from './sankeyKit.ts'

/**
 * The readable names of the bars of a Sankey when a hand moves one bar out of its column. The case pastes a
 * table of a bakery by the key of the page (nine bars in three columns), fits the view, and reads from the
 * stage on which side of its bar each name stands, with nothing picked and the pointer away. Held flat and in
 * 3D: once the second bar of the last column stands by hand west of its column, every name that showed beside
 * another bar is on the side it had before, also after the names are laid afresh, and the moved bar still has
 * its name.
 *
 * Then the same on three examples as they open in 3D: one bar is dragged, and every other name that showed keeps
 * its side, but for a name whose old place is taken, by the moved bar or by the name of another that gave way to it.
 *
 * And while a bar is picked the names keep off the toolbar over it: once nothing is picked they are back on their
 * sides, and after an undo every name is.
 */

test.use({ viewport: { width: 1280, height: 720 } })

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
  await paste(page, tableOf(BAKERY))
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

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** The ids of the bars of the drawing that is open, by their names. */
const barsOf = (page: Page): Promise<Record<string, string>> =>
  page.evaluate(() => {
    const { nodes, edges } = window.__app.useDoc.getState().doc
    const bands = (Object.values(edges) as Array<{ sankey?: string; source: { nodeId: string }; target: { nodeId: string } }>).filter((edge) => typeof edge.sankey === 'string')
    return Object.fromEntries([...new Set(bands.flatMap((edge) => [edge.source.nodeId, edge.target.nodeId]))].map((id) => [nodes[id].label as string, id]))
  })

/** Where the readable name of a bar stands on the stage, and where the block of the bar itself is seen. */
const seenOf = (page: Page, id: string): Promise<{ name: Rect | null; block: Rect }> =>
  page.evaluate((id) => {
    const group = window.__app.bridge.root!.scene.getObjectByName('shape-names')!
    const plate = group.getObjectByName(`name:${id}`)
    return { name: plate?.visible ? (plate.userData.box as Rect) : null, block: (group.userData.shapes as Array<{ id: string; box: Rect }>).find((shape) => shape.id === id)!.box }
  }, id)

const meet = (one: Rect, other: Rect): boolean => one.x < other.x + other.width && other.x < one.x + one.width && one.y < other.y + other.height && other.y < one.y + one.height

/** The drags, in pixels of the page. `gives`: the bars whose names lose their place by it. */
const DRAGS: ReadonlyArray<{ sample: string; bar: string; by: readonly [number, number]; gives: readonly string[] }> = [
  { sample: 'household-budget', bar: 'Salary', by: [-70, 30], gives: [] },
  { sample: 'energy-balance', bar: 'Homes', by: [60, -40], gives: [] },
  { sample: 'household-budget', bar: 'Rent', by: [-70, 30], gives: ['Food', 'Transport', 'Restaurants'] },
  { sample: 'shop-funnel', bar: 'Baskets', by: [-70, 30], gives: ['Products'] },
]

for (const { sample, bar, by, gives } of DRAGS) {
  test(`in ${sample} the names keep their sides when ${bar} is dragged${gives.length > 0 ? `, but for ${gives.join(', ')}, whose places are taken` : ''}`, async ({ page }) => {
    await openApp(page, `sample=${sample}&mode=3d`)
    await viewAtRest(page)
    await settled(page)
    const bars = await barsOf(page)
    const before = await sidesAtRest(page, bars)
    const others = Object.keys(bars).filter((name) => name !== bar && before[name] !== null)
    expect(others.length).toBeGreaterThan(2)
    const stood = new Map<string, Rect>()
    for (const name of gives) stood.set(name, (await seenOf(page, bars[name])).name!)

    const from = await barOnPage(page, bars[bar])
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + by[0] / 2, from.y + by[1] / 2, { steps: 4 })
    await page.mouse.move(from.x + by[0], from.y + by[1], { steps: 4 })
    await page.mouse.up()
    await settled(page)

    // As the hand left it, and once more with the names laid afresh.
    for (const afresh of [false, true]) {
      if (afresh) await laidAfresh(page, '3d')
      const after = await sidesAtRest(page, bars)
      for (const name of others.filter((name) => !gives.includes(name))) expect(after[name], `${name}${afresh ? ', laid afresh' : ''}`).toBe(before[name])
      const moved = (await seenOf(page, bars[bar])).block
      const gone = new Map<string, Rect | null>()
      for (const name of gives) gone.set(name, (await seenOf(page, bars[name])).name)
      for (const name of gives) {
        const taken = [moved, ...[...gone].filter(([other]) => other !== name).map(([, box]) => box)].some((box) => box !== null && meet(stood.get(name)!, box))
        expect(taken, `the place of ${name} is taken`).toBe(true)
        expect(after[name]).not.toBe(before[name])
      }
    }
  })
}

/** Picks up a bar by its body and lets it go `to`, or clicks it where no place is given. */
async function dropBar(page: Page, id: string, to?: { x: number; y: number }): Promise<void> {
  const from = await barOnPage(page, id)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  if (to) {
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
    await page.mouse.move(to.x, to.y, { steps: 4 })
  }
  await page.mouse.up()
}

/** Opens an example in 3D in the simple UI, as a person does who has looked at it for a while: nothing of its coming is left to be drawn. */
async function openLooked(page: Page, sample: string): Promise<Record<string, string>> {
  await openApp(page, `sample=${sample}&mode=3d&app=basic&shell=lean`)
  await viewAtRest(page)
  await page.waitForTimeout(4000)
  return barsOf(page)
}

test.describe('with the toolbar of a picked bar over the place of a name', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  // With the marker on what is selected, as a person has it: the stage is drawn at once as the selection is let go.
  test.beforeEach(({ page }) => page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}')))

  /** What is done with Homes, the name that its toolbar moves, and, where it is dragged, how far under the middle of another bar it is let go. */
  const PICKS: ReadonlyArray<{ title: string; moves: string; under?: readonly [string, number] }> = [
    { title: 'Homes is clicked and let go', moves: 'Leakage' },
    { title: 'Homes is dragged under Exhaust and let go, and after an undo', moves: 'Electricity', under: ['Exhaust', 62] },
  ]
  for (const { title, moves, under } of PICKS) {
    test(`in energy-balance every name is back on its side once ${title}`, async ({ page }) => {
      const bars = await openLooked(page, 'energy-balance')
      const before = await sidesAtRest(page, bars)
      const place = (await seenOf(page, bars[moves])).name!

      const over = under && (await barOnPage(page, bars[under[0]]))
      await dropBar(page, bars.Homes, over && { x: over.x, y: over.y + under[1] })
      const toolbar = page.locator('.app__overlay [role="toolbar"][data-side]')
      /** Whether the toolbar covers the place that the name had, and whether it covers the name. */
      const covers = async (): Promise<boolean[]> => {
        const stage = (await page.locator('canvas').first().boundingBox())!
        const bar = (await toolbar.boundingBox())!
        const { name } = await seenOf(page, bars[moves])
        return [place, name].map((box) => box !== null && meet(box, { ...bar, x: bar.x - stage.x, y: bar.y - stage.y }))
      }
      await expect.poll(covers).toEqual([true, false])
      expect((await sidesNow(page, bars))[moves]).not.toBe(before[moves])
      // A person looks at the bar for a moment: the bars of the page were last read a while ago.
      await page.waitForTimeout(900)

      expect(await sidesAtRest(page, bars)).toEqual(before)
      if (!under) return
      await page.keyboard.press('ControlOrMeta+z')
      expect(await sidesAtRest(page, bars)).toEqual(before)
    })
  }

  test('in household-budget a name whose place a dragged bar takes is back there after an undo', async ({ page }) => {
    const bars = await openLooked(page, 'household-budget')
    const before = await sidesAtRest(page, bars)
    const from = await barOnPage(page, bars.Transport)
    await dropBar(page, bars.Transport, { x: from.x - 40, y: from.y + 20 })
    expect((await sidesAtRest(page, bars)).Restaurants).not.toBe(before.Restaurants)
    await page.keyboard.press('ControlOrMeta+z')
    expect(await sidesAtRest(page, bars)).toEqual(before)
  })
})
