import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, settled, viewAtRest } from './helpers.ts'

/**
 * A band of a Sankey under a click. The case lays the budget (eight amounts, nine bars in three columns) into
 * the store of the page with the helpers of the unit rows, as ./sankey-drawn.spec.ts does: tilted on a
 * staircase, each column 70 lower than the one before it, and flat as the 2D view shows it.
 * Held in both: a click anywhere on a band selects its connector and the band wears its dashed outline and the
 * plate with its amount; with Shift a second band joins it; a click on a bar selects the bar; a click beside
 * the Sankey lets everything go. On the staircase the clicks land on the slides where no bar stands behind
 * the glass: a bar under the pointer takes the press, before and behind a band alike.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const HELPERS = ['/src/geometry/testing/sankeys.ts', '/src/model/testing/sankeys.ts', '/src/model/sankey.ts']
/** Where the page finds the bands as they are drawn. */
const BANDS = '/src/scene/sankey/bandAt.ts'

/** Lays the budget, each column `fall` lower than the one before it, and fits the view to it. */
async function layBudget(page: Page, fall: number): Promise<void> {
  await page.evaluate(
    async ({ paths, fall }) => {
      const [{ settledInto }, { budget, sankeyRecord }, { withSankey }] = await Promise.all(paths.map((path) => import(path)))
      const { useDoc, bridge } = window.__app
      useDoc.getState().setDocument(settledInto(withSankey(budget(), { ...sankeyRecord(), fall })))
      bridge.camera?.fit('all', { animate: false })
    },
    { paths: HELPERS, fall },
  )
  await viewAtRest(page)
  await settled(page)
}

/** Where a place of the drawing is on the page. */
const onPageOf = (page: Page, place: { x: number; y: number; z: number }) =>
  page.evaluate(({ x, y, z }) => {
    const camera = window.__app.bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    const at = camera.position.clone().set(x, y, z).project(camera)
    return { x: rect.left + ((at.x + 1) / 2) * rect.width, y: rect.top + ((1 - at.y) / 2) * rect.height }
  }, place)

/** A place on the face of a band as it is drawn: between its two edges at a share of its way, a share of its width off its one edge. */
const onBand = (page: Page, id: string, along: number, across: number) =>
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

const selection = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection as { nodeIds: string[]; edgeIds: string[] })

/** How many points the dashed outline of a band has on the stage, and whether the plate with its amount stands: nought and false for a band that wears no mark. */
const marked = (page: Page, id: string) =>
  page.evaluate((id) => {
    const scene = window.__app.bridge.store!.getState().scene
    return { dashes: scene.getObjectByName(`sankey-picked:${id}`)?.geometry.getAttribute('position')?.count ?? 0, plate: scene.getObjectByName(`sankey-amount:${id}`) !== undefined }
  }, id)

async function clickOn(page: Page, place: { x: number; y: number; z: number }, shift = false): Promise<void> {
  const spot = await onPageOf(page, place)
  await page.mouse.move(spot.x, spot.y)
  if (shift) await page.keyboard.down('Shift')
  await page.mouse.click(spot.x, spot.y)
  if (shift) await page.keyboard.up('Shift')
  await settled(page)
}

for (const [view, mode, fall] of [
  ['on a staircase in the tilted view', '3d', 70],
  ['in the flat view', '2d', 0],
] as const) {
  test(`a click anywhere on a band ${view} selects its connector, and the band wears dashes and its amount`, async ({ page }) => {
    const errors = await openApp(page, `app=basic&sample=tiny&mode=${mode}`)
    await layBudget(page, fall)

    // Off its middle line, toward one edge: on a staircase, on its slide.
    await clickOn(page, await onBand(page, 'e-Salary-Budget', 0.5, 0.25))
    expect(await selection(page)).toEqual({ nodeIds: [], edgeIds: ['e-Salary-Budget'] })
    const salary = await marked(page, 'e-Salary-Budget')
    expect(salary.dashes).toBeGreaterThan(0)
    expect(salary.plate).toBe(true)

    // In its middle, on another band: that one alone.
    await clickOn(page, await onBand(page, 'e-Budget-Rent', 0.5, 0.5))
    expect(await selection(page)).toEqual({ nodeIds: [], edgeIds: ['e-Budget-Rent'] })
    expect((await marked(page, 'e-Salary-Budget')).dashes).toBe(0)

    // With Shift a second band joins it, and both wear their marks.
    await clickOn(page, await onBand(page, 'e-Budget-Savings', 0.6, 0.5), true)
    expect(await selection(page)).toEqual({ nodeIds: [], edgeIds: ['e-Budget-Rent', 'e-Budget-Savings'] })
    expect([(await marked(page, 'e-Budget-Rent')).plate, (await marked(page, 'e-Budget-Savings')).plate]).toEqual([true, true])

    // A bar is a shape: a click on its top selects the bar, not a band under it.
    const bar = await page.evaluate(() => {
      const { position, size } = window.__app.useDoc.getState().doc.nodes.Budget
      return { x: position.x, y: size.height, z: position.z }
    })
    await clickOn(page, bar)
    expect(await selection(page)).toEqual({ nodeIds: ['Budget'], edgeIds: [] })

    // Beside the Sankey, past a long side of its frame where no bar of the page lies over the stage (tilted, the
    // toolbar of the selected connector floats over the far side; flat, the play bar lies by the near one): everything is let go.
    await clickOn(page, await onBand(page, 'e-Budget-Rent', 0.5, 0.5))
    const beside = await page.evaluate(
      async ({ path, near }) => {
        const { sankeyOf } = await import(path)
        const { at, along, across } = sankeyOf(window.__app.useDoc.getState().doc, 'sk1')
        return { x: at.x + along / 2, y: 0, z: near ? at.z + across + 30 : at.z - 40 }
      },
      { path: HELPERS[2], near: mode === '3d' },
    )
    await clickOn(page, beside)
    expect(await selection(page)).toEqual({ nodeIds: [], edgeIds: [] })
    expect(errors).toEqual([])
  })
}
