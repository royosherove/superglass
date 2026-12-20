import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { handle, openApp, settled, ui } from './helpers.ts'
import type { OnPage } from './helpers.ts'
import { layBudget } from './sankeyLayKit.ts'

/**
 * The dot at the middle of a picked band of a Sankey, by a real pointer and real keys. The case lays the budget
 * (eight amounts, nine bars in three columns) into the store of the page with the helpers of the unit rows, as
 * ./sankey-pick.spec.ts does: flat in both interfaces, and once tilted on a staircase, each column 70 lower than
 * the one before it. What is read is the connector of the page, the route that the stage draws of it, where its
 * handles are on the page, and what the plate beside the dot and the status line say.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Where the page finds the bands as they are drawn, their routes, and what a hand may do with a bend. */
const BANDS = '/src/scene/sankey/bandAt.ts'
const ROUTES = '/src/geometry/routing.ts'
const BENDS = '/src/scene/handles/bandBow.ts'

const INTERFACES = { advanced: 'sample=tiny&mode=2d', simple: 'sample=tiny&mode=2d&shell=lean' }
/** The widest band of the budget, and a slim one that bends a long way. */
const WIDE = 'e-Salary-Budget'
const BAND = 'e-Budget-Food'
/** The id of the dot among the handles of the page. */
const DOT = 'bandBow'
/** What the plate of the dot in hand says after the bend, and of a straight band; and the row of the right click on a bent band. */
const KEYS_OF_A_BEND = 'Arrow keys move it, Delete straightens it.'
const KEYS_OF_STRAIGHT = 'Straight. Arrow keys bend it.'
const STRAIGHTEN_ROW = 'Straighten this band'

interface Place {
  x: number
  y: number
  z: number
}

/** Where a place of the drawing is on the page. */
const onPageOf = (page: Page, place: Place): Promise<OnPage> =>
  page.evaluate(({ x, y, z }) => {
    const camera = window.__app.bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    const at = camera.position.clone().set(x, y, z).project(camera)
    return { x: rect.left + ((at.x + 1) / 2) * rect.width, y: rect.top + ((1 - at.y) / 2) * rect.height }
  }, place)

/** A place on the face of a band as it is drawn: between its two edges at a share of its way, a share of its width off its one edge. */
const onBand = (page: Page, id: string, along: number, across: number): Promise<Place> =>
  page.evaluate(
    async ({ path, id, along, across }) => {
      const { bandEdges, bandsStanding } = await import(path)
      const { minus, plus } = bandEdges(bandsStanding(window.__app.useDoc.getState().doc), id)
      const at = Math.round((minus.length - 1) * along)
      const between = (a: number, b: number) => a + (b - a) * across
      return { x: between(minus[at].x, plus[at].x), y: between(minus[at].y, plus[at].y), z: between(minus[at].z, plus[at].z) }
    },
    { path: BANDS, id, along, across },
  )

/** The bend that the connector of the page says: `none` where it has no such key at all. */
const bowOf = (page: Page, id = BAND): Promise<number | 'none'> =>
  page.evaluate((id) => {
    const edge = window.__app.useDoc.getState().doc.edges[id] as { bow?: number }
    return Object.hasOwn(edge, 'bow') ? (edge.bow as number) : 'none'
  }, id)

/** The band as the stage draws it: the bend of its route (nought on a straight one), its two ends, and where its bars stand. */
const drawn = (page: Page, id = BAND) =>
  page.evaluate(
    async ({ path, id }) => {
      const { routeEdge } = await import(path)
      const doc = window.__app.useDoc.getState().doc
      const route = routeEdge(doc, doc.edges[id])
      const bars = Object.values(doc.nodes as Record<string, { id: string; position: { x: number; z: number } }>).map((bar) => [bar.id, bar.position.x, bar.position.z])
      return { bow: (route.bow ?? 0) as number, ends: JSON.stringify([route.points[0], route.points[route.points.length - 1]]), bars: JSON.stringify(bars), line: JSON.stringify(route.samples) }
    },
    { path: ROUTES, id },
  )

/** The middle of the line of a band as the stage draws it: halfway along its way, which on a straight band is halfway along its run. */
const middleOf = (page: Page, id = BAND): Promise<Place> =>
  page.evaluate(
    async ({ path, id }) => {
      const { routeEdge } = await import(path)
      const doc = window.__app.useDoc.getState().doc
      return routeEdge(doc, doc.edges[id]).pointAt(0.5)
    },
    { path: ROUTES, id },
  )

/** Where the dot of a band stands in the drawing. */
const dotPlace = (page: Page, id = BAND): Promise<Place> =>
  page.evaluate(
    async ({ path, id }) => {
      const { bandBowByHand, bandCourse } = await import(path)
      const doc = window.__app.useDoc.getState().doc
      return bandBowByHand(doc, id, bandCourse(doc, id)).at
    },
    { path: BENDS, id },
  )

const selection = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection as { nodeIds: string[]; edgeIds: string[] })
const steps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length)
const apart = (one: OnPage, other: OnPage): number => Math.hypot(one.x - other.x, one.y - other.y)

/** The dot on the page, once it is drawn. */
async function dot(page: Page): Promise<OnPage> {
  await expect.poll(() => handle(page, DOT)).not.toBeNull()
  await settled(page)
  return (await handle(page, DOT)) as OnPage
}

/** The plate beside the dot: the one thing on the stage that begins with the word of a bend, or with the word of a straight band. */
const plate = (page: Page) => page.getByTestId('stage').getByText(/^(Bend -?[\d,]+|Straight($|\.))/)
const bendOnPlate = async (page: Page): Promise<number> => Number(((await plate(page).textContent()) as string).match(/-?[\d,]+/)?.[0].replaceAll(',', ''))

async function clickOn(page: Page, place: Place): Promise<void> {
  const spot = await onPageOf(page, place)
  await page.mouse.move(spot.x, spot.y)
  await page.mouse.click(spot.x, spot.y)
  await settled(page)
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`${name} UI: a picked band of a Sankey wears a dot at its middle: pulled across the flow it bends the band and a plate says how far; it stops where the band keeps its width; Escape puts it back, a pull is one step of Undo, and pulled back to straight or double-clicked the band is straight again`, async ({ page }) => {
    const errors = await openApp(page, query)
    await layBudget(page, 0)
    const status = name === 'simple' ? page.locator('[data-testid="lean-foot"]') : page.locator('.chrome-status')

    // With nothing picked, two clicks at the middle of a band open its amount as before: the second lands where the dot comes.
    const middle = await onPageOf(page, await onBand(page, WIDE, 0.5, 0.5))
    await page.mouse.dblclick(middle.x, middle.y)
    await expect.poll(() => ui(page, 'editing')).toEqual({ type: 'amount', id: WIDE })
    await page.keyboard.press('Escape')
    await expect.poll(() => ui(page, 'editing')).toBeNull()
    expect(await bowOf(page, WIDE)).toBe('none')

    // A click on the face of a band picks it: its dot stands at the middle of its line.
    await clickOn(page, await onBand(page, BAND, 0.25, 0.5))
    expect(await selection(page)).toEqual({ nodeIds: [], edgeIds: [BAND] })
    const rest = await dot(page)
    expect(apart(rest, await onPageOf(page, await middleOf(page)))).toBeLessThan(2)
    await expect(status).toContainText(/takes in\. \S+ changes the amount\. Drag its dot to bend it\./)
    const straight = await drawn(page)
    const unit = apart(await onPageOf(page, { x: 0, y: 0, z: 100 }), await onPageOf(page, { x: 0, y: 0, z: 0 })) / 100

    // Down the page by about forty units, held: the plate says a whole number, the connector says that number, the band is drawn bent, no bar has moved.
    const pull = async (units: number, stepsOf = 8): Promise<void> => {
      const from = await dot(page)
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(from.x, Math.min(714, from.y + units * unit), { steps: stepsOf })
    }
    await pull(40)
    await expect(plate(page)).toHaveText(/^Bend \d+$/)
    const held = await bendOnPlate(page)
    expect(Math.abs(held - 40)).toBeLessThanOrEqual(1)
    expect(await bowOf(page)).toBe(held)
    await expect(status).toContainText('Drag to bend the band. Esc puts it back.')
    const bent = await drawn(page)
    expect([bent.bow, bent.ends, bent.bars]).toEqual([held, straight.ends, straight.bars])
    expect(bent.line).not.toBe(straight.line)

    // Escape: the connector says no bend and no step was laid.
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect([await bowOf(page), await steps(page)]).toEqual(['none', 0])
    await expect(plate(page)).toHaveCount(0)

    // The same pull let go: one step, the band still picked, and the dot stands on the bent line.
    await pull(40)
    await page.mouse.up()
    await expect.poll(() => steps(page)).toBe(1)
    expect([await bowOf(page), await selection(page)]).toEqual([held, { nodeIds: [], edgeIds: [BAND] }])
    // The pointer leaves the dot: the status line says the bend after the amounts, and teaches the dot no more.
    await page.mouse.move(rest.x + 60, rest.y - 60)
    await expect(status).toContainText(`takes in. Bend ${held}.`)
    await expect(status).not.toContainText('Drag its dot')
    const bentDot = await dot(page)
    expect(apart(bentDot, { x: rest.x, y: rest.y + held * unit })).toBeLessThan(2)
    // Let go after a pull the dot is in hand: wherever the pointer is, the plate says the bend and what the keys do.
    await expect(plate(page)).toHaveText(`Bend ${held}. ${KEYS_OF_A_BEND}`)
    await page.mouse.move(bentDot.x, bentDot.y)
    await expect(plate(page)).toHaveText(`Bend ${held}. ${KEYS_OF_A_BEND}`)

    // Far past the bars: the band stops where it keeps its width, and the number stands still while the pointer goes on.
    await pull(600, 6)
    await expect(plate(page)).toHaveText(/^Bend \d+, as far as it goes: more room between the bars gives more$/)
    const most = await bendOnPlate(page)
    await page.mouse.move((await dot(page)).x + 40, 716)
    expect([await bendOnPlate(page), await bowOf(page), (await drawn(page)).bow]).toEqual([most, most, most])
    expect(most).toBeGreaterThan(held)
    await expect(status).toContainText('as far as it goes: more room between the bars gives more. Esc puts it back.')
    await page.mouse.up()
    await expect.poll(() => steps(page)).toBe(2)

    // Undo by its key, twice: the connector has no bend at all.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => bowOf(page)).toBe(held)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => bowOf(page)).toBe('none')

    // Out and back to within two pixels of straight: the plate says so, and let go there nothing was written.
    const before = await steps(page)
    const from = await dot(page)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x, from.y + 30, { steps: 4 })
    await expect(plate(page)).toHaveText(/^Bend \d+$/)
    await page.mouse.move(from.x, from.y + 1, { steps: 4 })
    await expect(plate(page)).toHaveText('Straight')
    await page.mouse.up()
    await settled(page)
    expect([await bowOf(page), await steps(page)]).toEqual(['none', before])

    // A pull let go, then two clicks on the dot: straight in one step, and no amount opens.
    await pull(40)
    await page.mouse.up()
    await expect.poll(() => bowOf(page)).toBe(held)
    const solid = await dot(page)
    await page.mouse.dblclick(solid.x, solid.y)
    await expect.poll(() => bowOf(page)).toBe('none')
    expect([await steps(page), await ui(page, 'editing')]).toEqual([before + 2, null])

    expect(errors).toEqual([])
  })
}

test('on a staircase in 3D the dot stands on the slide of the band, a pull across the flow bends the band there, and one Undo gives it back', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await layBudget(page, 70)

  await clickOn(page, await onBand(page, BAND, 0.25, 0.5))
  expect(await selection(page)).toEqual({ nodeIds: [], edgeIds: [BAND] })
  // The dot is seen where the middle of the line of the band is seen, between the heights of its two ends.
  const rest = await dot(page)
  const place = await dotPlace(page)
  const straight = await drawn(page)
  const [from, to] = JSON.parse(straight.ends) as Place[]
  expect(from.y).not.toBe(to.y)
  expect(place.y).toBeCloseTo((from.y + to.y) / 2, 6)
  expect(apart(rest, await onPageOf(page, await middleOf(page)))).toBeLessThan(2)

  // Forty units across the flow on the level plane at the height of the dot: the band bends and the dot stays under the pointer.
  const there = await onPageOf(page, { ...place, z: place.z + 40 })
  await page.mouse.move(rest.x, rest.y)
  await page.mouse.down()
  await page.mouse.move(there.x, there.y, { steps: 8 })
  await expect(plate(page)).toHaveText(/^Bend \d+$/)
  const held = await bendOnPlate(page)
  expect(Math.abs(held - 40)).toBeLessThanOrEqual(1)
  expect(apart(await dot(page), there)).toBeLessThan(3)
  const bent = await drawn(page)
  expect([bent.bow, bent.ends, bent.bars]).toEqual([held, straight.ends, straight.bars])
  await page.mouse.up()
  await expect.poll(() => steps(page)).toBe(1)
  expect(await bowOf(page)).toBe(held)

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => bowOf(page)).toBe('none')
  expect((await drawn(page)).line).toBe(straight.line)

  expect(errors).toEqual([])
})

test('on a locked layer a picked band wears no dot and the status line teaches none; unlocked, both are there again', async ({ page }) => {
  const errors = await openApp(page, INTERFACES.advanced)
  await layBudget(page, 0)
  const status = page.locator('.chrome-status')
  const lockLayers = (locked: boolean) =>
    page.evaluate((locked) => {
      const { doc, updateLayer } = window.__app.useDoc.getState()
      for (const layer of doc.layers) updateLayer(layer.id, { locked })
    }, locked)

  await lockLayers(true)
  await page.evaluate((id) => window.__app.useUI.getState().select({ edgeIds: [id] }), BAND)
  await settled(page)
  expect(await selection(page)).toEqual({ nodeIds: [], edgeIds: [BAND] })
  await expect(status).toContainText(/takes in\. \S+ changes the amount\./)
  await expect(status).not.toContainText('Drag its dot')
  expect(await handle(page, DOT)).toBeNull()

  await lockLayers(false)
  await dot(page)
  await expect(status).toContainText(/takes in\. \S+ changes the amount\. Drag its dot to bend it\./)

  expect(errors).toEqual([])
})

/** What the row "Bend" says in the Look of the picked band. */
const bendRow = (page: Page) => page.locator('.k-field', { has: page.locator('.k-field__label', { hasText: /^Bend$/ }) }).locator('.k-field__control')

/** A right click on the picked band, whether its menu has the row that straightens, and the menu closed again unless the row is pressed. */
async function straightenRow(page: Page, press: boolean): Promise<boolean> {
  const spot = await onPageOf(page, await onBand(page, BAND, 0.25, 0.5))
  await page.mouse.click(spot.x, spot.y, { button: 'right' })
  const menu = page.getByRole('menu').first()
  await menu.waitFor()
  const row = menu.getByRole('menuitem', { name: STRAIGHTEN_ROW, exact: true })
  const there = (await row.count()) === 1
  if (there && press) await row.click()
  else await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await settled(page)
  return there
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`${name} UI: after a pull the dot of a band is in hand: the arrow keys move the bend and the plate says it, Delete straightens the band and does not delete it, and Delete again deletes it; Straighten this band on the right click of a bent band straightens it in one step of Undo, and Look says the bend`, async ({ page }) => {
    const errors = await openApp(page, query)
    await layBudget(page, 0)
    const undo = async (): Promise<void> => {
      await page.keyboard.press('ControlOrMeta+z')
      await settled(page)
    }
    const there = (): Promise<boolean> => page.evaluate((id) => id in window.__app.useDoc.getState().doc.edges, BAND)
    const origin = (): Promise<OnPage> => onPageOf(page, { x: 0, y: 0, z: 0 })

    await clickOn(page, await onBand(page, BAND, 0.25, 0.5))
    const rest = await dot(page)
    const unit = apart(await onPageOf(page, { x: 0, y: 0, z: 100 }), await origin()) / 100
    await page.mouse.move(rest.x, rest.y)
    await page.mouse.down()
    await page.mouse.move(rest.x, rest.y + 40 * unit, { steps: 8 })
    await page.mouse.up()
    await expect.poll(() => steps(page)).toBe(1)
    const held = (await bowOf(page)) as number
    await page.mouse.move(rest.x + 60, rest.y - 60)
    await expect(plate(page)).toHaveText(`Bend ${held}. ${KEYS_OF_A_BEND}`)

    // ArrowDown: one step of the grid more, or as far as the band keeps its width; the plate says it.
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => bowOf(page)).not.toBe(held)
    const more = (await bowOf(page)) as number
    expect(more).toBeGreaterThan(held)
    expect(more).toBeLessThanOrEqual(held + 20)
    await expect(plate(page)).toHaveText(`Bend ${more}. ${KEYS_OF_A_BEND}`)
    // ArrowUp: one step back; with Shift five steps: past nought the band is straight first, and then it bends the other way.
    await page.keyboard.press('ArrowUp')
    await expect.poll(() => bowOf(page)).toBe(more - 20)
    await page.keyboard.press('Shift+ArrowUp')
    await expect.poll(() => bowOf(page)).toBe('none')
    await expect(plate(page)).toHaveText(KEYS_OF_STRAIGHT)
    await page.keyboard.press('ArrowUp')
    await expect.poll(() => bowOf(page)).toBe(-20)
    await expect(plate(page)).toHaveText(`Bend -20. ${KEYS_OF_A_BEND}`)

    // An arrow along the flow: the bend, the selection and the view stand.
    const view = await origin()
    const before = await steps(page)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowLeft')
    await settled(page)
    expect([await bowOf(page), await selection(page), await origin(), await steps(page)]).toEqual([-20, { nodeIds: [], edgeIds: [BAND] }, view, before])

    // Three presses with no reading between them are one step of Undo.
    await page.waitForTimeout(700)
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown']) await page.keyboard.press(key)
    await expect.poll(() => bowOf(page)).toBe(40)
    expect(await steps(page)).toBe(before + 1)

    // Delete: the connector says no bend, the band is there and picked, one step more. Delete again: the band is gone.
    await page.keyboard.press('Delete')
    await expect.poll(() => bowOf(page)).toBe('none')
    expect([await there(), await selection(page), await steps(page)]).toEqual([true, { nodeIds: [], edgeIds: [BAND] }, before + 2])
    await expect(plate(page)).toHaveText(KEYS_OF_STRAIGHT)
    await page.keyboard.press('Delete')
    await expect.poll(there).toBe(false)

    // One Undo: it is back and straight, and its right click has no row that straightens.
    await undo()
    expect([await there(), await bowOf(page)]).toEqual([true, 'none'])
    await clickOn(page, await onBand(page, BAND, 0.25, 0.5))
    expect(await straightenRow(page, false)).toBe(false)
    // One Undo more: it is bent again, and no dot is in hand: the plate is gone.
    await undo()
    expect(await bowOf(page)).toBe(40)
    await clickOn(page, await onBand(page, BAND, 0.25, 0.5))
    await page.mouse.move(rest.x + 60, rest.y - 60)
    await expect(plate(page)).toHaveCount(0)
    // Picked by a click, its Look says the bend.
    await expect(bendRow(page)).toHaveText('40')

    // The right click on the bent band and its row: straight in one step, and Look says so.
    const bent = await steps(page)
    expect(await straightenRow(page, true)).toBe(true)
    await expect.poll(() => bowOf(page)).toBe('none')
    expect(await steps(page)).toBe(bent + 1)
    await expect(bendRow(page)).toHaveText('Straight')

    // Picked by a click with no pull, Delete deletes the band, and Undo brings it back.
    await undo()
    await clickOn(page, await onBand(page, BAND, 0.25, 0.5))
    await page.keyboard.press('Delete')
    await expect.poll(there).toBe(false)
    await undo()
    expect([await there(), await bowOf(page)]).toEqual([true, 40])

    expect(errors).toEqual([])
  })
}
