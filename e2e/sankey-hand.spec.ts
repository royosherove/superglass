import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { gridStep, nodePosition, onPage, openApp, settled, viewAtRest } from './helpers.ts'

/**
 * A bar of a Sankey that a hand moves. The case pastes the budget as a table by the key of the page (nine bars
 * in three columns) and reads the drawing of the page and what the stage draws alone. Held flat: while a bar
 * is dragged its bands are drawn anew at the place under the hand, and no other bar moves; let go, the bar stays
 * where it was put and its bands are the ones drawn while it was held; one Undo gives the place and the bands
 * back, and so does Escape while the drag is held; the arrow keys move the bar and its bands the same way, and
 * back again; a bar that is dragged down its own column past its neighbours changes places with them and
 * stands in the line of its column; a bar by hand, and the whole Sankey, that one hold takes out and back end
 * where they stood, with no step to undo; a bar that is brought back to where it was pressed with the grid on
 * stands where its Sankey laid it. Held on a staircase in 3D: a bar that is dragged by its body takes its
 * bands along, stays where it is put, and one Undo gives it back. The stops: a bar goes no nearer than 24 to
 * the bar that feeds it and no further than its band keeps its width, each said once; let go over another bar
 * it is put beside it; let go, the status line says how far it stands by hand.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = String.fromCodePoint(0x09)
const BUDGET = [
  ['Salary', 'Budget', '$80'],
  ['Other', 'Budget', '$20'],
  ['Budget', 'Rent', '$30'],
  ['Budget', 'Food', '$10'],
  ['Budget', 'Travel', '$15'],
  ['Budget', 'Savings', '$25'],
  ['Budget', 'Fun', '$15'],
  ['Budget', 'Spending', '$5'],
]

interface Place {
  x: number
  z: number
}

/** The Sankey that was pasted: its id, and the ids of its bars by their names. */
interface Pasted {
  sankey: string
  bars: Record<string, string>
}

/** Pastes the budget by the key of the page with nothing selected, lets each column stand `fall` lower than the one before it, and fits the view to the drawing. */
async function layBudget(page: Page, fall: number): Promise<Pasted> {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate((table) => navigator.clipboard.writeText(table), BUDGET.map((row) => row.join(TAB)).join('\n'))
  await page.keyboard.press('ControlOrMeta+v')
  const read = () =>
    page.evaluate(() => {
      const { nodes, edges } = window.__app.useDoc.getState().doc
      const band = (Object.values(edges) as Array<{ sankey?: string; source: { nodeId: string }; target: { nodeId: string } }>).filter((edge) => typeof edge.sankey === 'string')
      if (band.length === 0) return null
      const ends = new Set(band.flatMap((edge) => [edge.source.nodeId, edge.target.nodeId]))
      return { sankey: band[0].sankey!, bars: Object.fromEntries([...ends].map((id) => [nodes[id].label as string, id])) }
    })
  await expect.poll(read).not.toBeNull()
  const pasted = (await read())!
  await page.evaluate(
    ({ sankey, fall }) => {
      const { useDoc, useUI, bridge } = window.__app
      useDoc.getState().setSankeyLook([sankey], { fall })
      useUI.getState().select({ nodeIds: [], edgeIds: [] })
      bridge.camera?.fit('all', { animate: false })
    },
    { sankey: pasted.sankey, fall },
  )
  await viewAtRest(page)
  await settled(page)
  return pasted
}

/**
 * The bands as the stage draws them now: how many numbers their meshes hold and what they add up to, to a
 * tenth. Two drawings whose bands lie alike say the same.
 */
const bandsDrawn = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const scene = window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): { children: Array<{ name: string; geometry: { attributes: { position: { array: ArrayLike<number> } } } }> } | undefined }
    const meshes = (scene.getObjectByName('sankeys')?.children ?? []).filter((child) => child.name.startsWith('sankey-bands:'))
    let held = 0
    let sum = 0
    for (const mesh of meshes) {
      const places = mesh.geometry.attributes.position.array
      held += places.length
      for (let at = 0; at < places.length; at++) sum += places[at] * (1 + (at % 3))
    }
    return `${held}:${sum.toFixed(1)}`
  })

/** How many steps Undo can take back. */
const steps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length as number)

/** Where the body of a bar is on the page: the middle of the bar at half its height. */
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

/** Presses on a bar and moves the pointer to a place of the page; the button stays down. */
async function hold(page: Page, bar: string, to: { x: number; y: number }): Promise<void> {
  const from = await barOnPage(page, bar)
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

/** Holds that a bar stands elsewhere than where it is laid, and answers where. */
async function standsAwayFrom(page: Page, bar: string, laid: Place): Promise<Place> {
  const at = await nodePosition(page, bar)
  expect(Math.abs(at.x - laid.x) + Math.abs(at.z - laid.z)).toBeGreaterThan(1)
  return at
}

test('a bar that is dragged stays where it is put, flat: at every step, with one Undo, Escape, the arrow keys and the lane of its column', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const pasted = await layBudget(page, 0)
  const { Rent: rent, Food: food, Spending: spending } = pasted.bars
  const grid = await gridStep(page)
  const laid = await nodePosition(page, rent)
  const foodLaid = await nodePosition(page, food)
  const before = await steps(page)
  const bandsLaid = await bandsDrawn(page)
  const aside = await onPage(page, { x: laid.x - 6 * grid, z: laid.z + 2 * grid })

  // Held: the bands are drawn anew at the place under the hand, and no other bar moved.
  await hold(page, rent, aside)
  const held = await standsAwayFrom(page, rent, laid)
  expect(Math.abs(held.x - (laid.x - 6 * grid))).toBeLessThanOrEqual(grid)
  await expect.poll(() => bandsDrawn(page)).not.toBe(bandsLaid)
  const bandsHeld = await bandsDrawn(page)
  expect(await nodePosition(page, food)).toEqual(foodLaid)
  await letGo(page)
  expect(await nodePosition(page, rent)).toEqual(held)
  expect(await nodePosition(page, food)).toEqual(foodLaid)
  await expect.poll(() => bandsDrawn(page)).toBe(bandsHeld)
  expect(await steps(page)).toBe(before + 1)

  // One Undo gives the place and the bands back.
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => nodePosition(page, rent)).toEqual(laid)
  await expect.poll(() => bandsDrawn(page)).toBe(bandsLaid)

  // Escape while the drag is held gives them back too, with no step to undo.
  const stepsNow = await steps(page)
  await hold(page, rent, aside)
  await standsAwayFrom(page, rent, laid)
  await page.keyboard.press('Escape')
  await letGo(page)
  await expect.poll(() => nodePosition(page, rent)).toEqual(laid)
  await expect.poll(() => bandsDrawn(page)).toBe(bandsLaid)
  expect(await steps(page)).toBe(stepsNow)

  // The arrow keys: one step away the bar stays with its bands, and one step back it is laid as before, with no step to undo.
  const on = await barOnPage(page, rent)
  await page.mouse.click(on.x, on.y)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => nodePosition(page, rent)).toEqual({ x: laid.x - grid, z: laid.z })
  await expect.poll(() => bandsDrawn(page)).not.toBe(bandsLaid)
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => nodePosition(page, rent)).toEqual(laid)
  await expect.poll(() => bandsDrawn(page)).toBe(bandsLaid)
  expect(await steps(page)).toBe(stepsNow)

  // Down its own column past every neighbour: it changes places with them and stands in the line of its column.
  const last = await nodePosition(page, spending)
  await hold(page, rent, await onPage(page, { x: laid.x, z: last.z + 2 * grid }))
  await letGo(page)
  await expect.poll(async () => (await nodePosition(page, rent)).z > (await nodePosition(page, spending)).z).toBe(true)
  expect((await nodePosition(page, rent)).x).toBe(laid.x)
  expect((await nodePosition(page, food)).z).toBeLessThan(foodLaid.z)
})

test('a bar by hand, and a Sankey carried whole, that one hold takes out and back end where they stood, with no step to undo', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const pasted = await layBudget(page, 0)
  const { Rent: rent, Budget: budget } = pasted.bars
  const grid = await gridStep(page)
  const laid = await nodePosition(page, rent)
  const drawing = (): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
  /** Moves the pointer of a held drag with the key down that lets the drag snap to whole units alone, so a place that was put so is met again to the unit. */
  const unsnappedTo = async (to: { x: number; y: number }): Promise<void> => {
    await page.keyboard.down('ControlOrMeta')
    await page.mouse.move(to.x, to.y, { steps: 4 })
    await settled(page)
  }
  const letGoUnsnapped = async (): Promise<void> => {
    await letGo(page)
    await page.keyboard.up('ControlOrMeta')
  }

  // The bar is put aside first: it stands by hand, at a place that a drag meets again.
  const pressed = await barOnPage(page, rent)
  await page.mouse.move(pressed.x, pressed.y)
  await page.mouse.down()
  await unsnappedTo(await onPage(page, { x: laid.x - 6 * grid, z: laid.z + 2 * grid }))
  await letGoUnsnapped()
  const put = await standsAwayFrom(page, rent, laid)
  const before = await steps(page)
  const bandsPut = await bandsDrawn(page)
  const drawn = await drawing()
  const budgetLaid = await nodePosition(page, budget)

  /** Holds the bar further aside, brings the pointer back to where it pressed, and lets go. */
  const outAndBack = async (whileOut: () => Promise<void>): Promise<void> => {
    const from = await barOnPage(page, rent)
    await hold(page, rent, await onPage(page, { x: put.x + 4 * grid, z: put.z + 3 * grid }))
    await standsAwayFrom(page, rent, put)
    await expect.poll(() => bandsDrawn(page)).not.toBe(bandsPut)
    await whileOut()
    await unsnappedTo(from)
    expect(await nodePosition(page, rent)).toEqual(put)
    await letGoUnsnapped()
    expect(await nodePosition(page, rent)).toEqual(put)
    await expect.poll(() => bandsDrawn(page)).toBe(bandsPut)
    expect(await drawing()).toBe(drawn)
    expect(await steps(page)).toBe(before)
  }

  // One bar: while it is out no other bar moves, and back it stands by hand as before.
  await outAndBack(async () => expect(await nodePosition(page, budget)).toEqual(budgetLaid))

  // Every bar selected: the Sankey is carried, every bar goes with the hand and comes back with it.
  await page.evaluate((nodeIds) => window.__app.useUI.getState().select({ nodeIds, edgeIds: [] }), Object.values(pasted.bars))
  await outAndBack(async () => void (await standsAwayFrom(page, budget, budgetLaid)))
})

test('a bar that is dragged out and brought back to where it was pressed, the grid on, stands where its Sankey laid it, with no step to undo', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const pasted = await layBudget(page, 0)
  const rent = pasted.bars.Rent
  const grid = await gridStep(page)
  const laid = await nodePosition(page, rent)
  const before = await steps(page)
  const bandsLaid = await bandsDrawn(page)
  const drawn = await page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))

  const pressed = await barOnPage(page, rent)
  await hold(page, rent, await onPage(page, { x: laid.x - 6 * grid, z: laid.z + 2 * grid }))
  await standsAwayFrom(page, rent, laid)
  await expect.poll(() => bandsDrawn(page)).not.toBe(bandsLaid)

  // Back on the pixel of the press nothing snaps: the bar stands where it was laid while it is still held.
  await page.mouse.move(pressed.x, pressed.y, { steps: 4 })
  await settled(page)
  expect(await nodePosition(page, rent)).toEqual(laid)
  await letGo(page)
  expect(await nodePosition(page, rent)).toEqual(laid)
  await expect.poll(() => bandsDrawn(page)).toBe(bandsLaid)
  expect(await page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))).toBe(drawn)
  expect(await steps(page)).toBe(before)
})

test('a bar that is dragged by its body stays where it is put on a staircase in 3D, and one Undo gives it back', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  const pasted = await layBudget(page, 70)
  const { Budget: budget, Rent: rent } = pasted.bars
  const laid = await nodePosition(page, budget)
  const rentLaid = await nodePosition(page, rent)
  const from = await barOnPage(page, budget)
  const bandsLaid = await bandsDrawn(page)

  await hold(page, budget, { x: from.x + 70, y: from.y + 50 })
  const held = await standsAwayFrom(page, budget, laid)
  await expect.poll(() => bandsDrawn(page)).not.toBe(bandsLaid)
  const bandsHeld = await bandsDrawn(page)
  await letGo(page)
  expect(await nodePosition(page, budget)).toEqual(held)
  expect(await nodePosition(page, rent)).toEqual(rentLaid)
  await expect.poll(() => bandsDrawn(page)).toBe(bandsHeld)

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => nodePosition(page, budget)).toEqual(laid)
  await expect.poll(() => bandsDrawn(page)).toBe(bandsLaid)
})

/** What the app has said in its messages. */
const messages = (page: Page): Promise<string[]> => page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))

/** A bar as the drawing holds it: its middle, how thick it is along the flow and how long across it. */
const barOf = (page: Page, id: string): Promise<Place & { thick: number; long: number }> =>
  page.evaluate((id) => {
    const { position, size } = window.__app.useDoc.getState().doc.nodes[id] as { position: { x: number; z: number }; size: { width: number; depth: number } }
    return { x: position.x, z: position.z, thick: size.width, long: size.depth }
  }, id)

/** Where across the flow the middle of the bar `to` stands when the band that reaches it from `from` runs level. */
const levelOf = (page: Page, from: string, to: string): Promise<number> =>
  page.evaluate(
    ({ from, to }) => {
      interface End {
        nodeId: string
        offset?: number
      }
      const { nodes, edges } = window.__app.useDoc.getState().doc
      const band = (Object.values(edges) as Array<{ source: End; target: End }>).find((edge) => edge.source.nodeId === from && edge.target.nodeId === to)!
      const slot = (end: End): number => nodes[end.nodeId].position.z + ((end.offset ?? 0) * nodes[end.nodeId].size.depth) / 2
      return nodes[to].position.z + slot(band.source) - slot(band.target)
    },
    { from, to },
  )

test('a bar under the hand stops clear of the bar that feeds it and where its band keeps its width, is put beside a bar that it is let go over, and each is said', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const pasted = await layBudget(page, 0)
  const { Budget: budget, Spending: spending, Travel: travel } = pasted.bars
  // With the grid off the pointer says a place to the unit.
  await page.evaluate(() => window.__app.useDoc.getState().apply((doc: { settings: { snapToGrid: boolean } }) => void (doc.settings.snapToGrid = false)))
  const laid = await nodePosition(page, spending)
  const fed = await barOf(page, budget)
  const level = await levelOf(page, budget, spending)
  const status = page.locator('.chrome-status')
  const back = async (): Promise<void> => {
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => nodePosition(page, spending)).toEqual(laid)
  }

  // Pulled onto Budget along the level of its band: it stops 24 clear, says why, and stays there.
  await hold(page, spending, await onPage(page, { x: fed.x, z: level }))
  const clear = await nodePosition(page, spending)
  expect(clear.x - fed.x - fed.thick).toBeCloseTo(24, 1)
  await expect.poll(() => messages(page)).toContain('“Budget” feeds “Spending”: it stays left of it.')
  await letGo(page)
  expect(await nodePosition(page, spending)).toEqual(clear)
  await expect(status).toContainText('“Spending”: takes in $5. By hand: ')
  await back()

  // Near Budget and pulled far across the flow: it stops where its band would be drawn thinner than its amount.
  const far = { x: clear.x + 4, z: level + 300 }
  await hold(page, spending, await onPage(page, far))
  const kept = await nodePosition(page, spending)
  expect(kept.z).toBeLessThan(far.z - 20)
  await expect.poll(() => messages(page)).toContain('Further and the band from “Budget” would be drawn thinner than $5.')
  await letGo(page)
  expect(await nodePosition(page, spending)).toEqual(kept)
  await back()

  // Let go over Travel, out of the lane of the column, with the key that keeps a drag from lining up: it is put beside it, 8 apart, and the line says so.
  const other = await barOf(page, travel)
  await page.keyboard.down('ControlOrMeta')
  await hold(page, spending, await onPage(page, { x: other.x - 12, z: other.z }))
  await letGo(page)
  await page.keyboard.up('ControlOrMeta')
  const put = await barOf(page, spending)
  expect(put.x).toBe(other.x - other.thick - 8)
  await expect.poll(() => messages(page)).toContain('“Spending” was put beside “Travel”.')
  await expect(status).toContainText('By hand: ')
  await back()
})

test('a bar on a staircase in 3D stops under the hand before the bar that feeds it, and says why', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  const pasted = await layBudget(page, 70)
  const { Budget: budget, Spending: spending } = pasted.bars
  const fed = await barOf(page, budget)
  await hold(page, spending, await barOnPage(page, budget))
  const held = await nodePosition(page, spending)
  expect(held.x - fed.x - fed.thick).toBeGreaterThanOrEqual(24 - 0.01)
  const stops = ['“Budget” feeds “Spending”: it stays left of it.', 'Further and the band from “Budget” would be drawn thinner than $5.']
  await expect.poll(async () => (await messages(page)).some((message) => stops.includes(message))).toBe(true)
  await letGo(page)
  expect(await nodePosition(page, spending)).toEqual(held)
})
