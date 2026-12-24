import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { PART_TITLE } from '../src/ui/inspector/partNames.ts'
import { CORNER_RADIUS, CORNER_RADIUS_OF_SHAPES, REMOVE_CORNER_RADIUS, SQUARE_ZONE_SAYS } from '../src/ui/inspector/cornerRadiusWords.ts'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * The row "Corner radius" of the Design tab over a selected zone: it says the corner of 14 that a zone has by
 * itself; a typed number rounds the floor and the wall of the zone on the stage, "Remove" gives the usual corner
 * back, each in one step of Undo; after a typed 0, which leaves a zone round, one line says how a zone gets
 * square corners; the same row stands in the simple interface.
 */

const SIZE = { width: 600, depth: 400 }
const RADIUS = 60
/** The corner that a zone of `SIZE` has where it says none. */
const USUAL = 14

/** Draws one zone beside the example, selects it and answers its id. */
const drawZone = (page: Page): Promise<string> =>
  page.evaluate((size) => {
    const { useDoc, useUI, bridge } = window.__app
    const layerId = useUI.getState().activeLayerId as string
    const id = useDoc.getState().addNode({ layerId, kind: 'zone', x: 0, z: 700, size, label: 'Reading room' }) as string
    useUI.getState().select({ nodeIds: [id], edgeIds: [] })
    bridge.camera.fit('all', { animate: false })
    return id
  }, SIZE)

/** The radius that the drawing keeps for a shape (null: its style has no such word) and how many steps Undo holds. */
const kept = (page: Page, id: string): Promise<[number | null, number]> =>
  page.evaluate((nodeId) => {
    const { doc, past } = window.__app.useDoc.getState()
    const style = doc.nodes[nodeId].style as { radius?: number }
    return [Object.hasOwn(style, 'radius') ? (style.radius as number) : null, past.length as number]
  }, id)

/**
 * How far the floor, the wall and the line that the stage holds for the zone reach into the square of a corner,
 * from the centre of the arc of `RADIUS` there: the radius at the most for that corner, more for a smaller one.
 */
async function reachIntoCorner(page: Page, id: string): Promise<number[]> {
  await viewAtRest(page)
  return page.evaluate(
    ({ id, size, radius }) => {
      type Body = { isMesh?: boolean; geometry?: { getAttribute(name: string): { count: number; getX(i: number): number; getZ(i: number): number } | undefined } }
      const centre = { x: size.width / 2 - radius, z: size.depth / 2 - radius }
      const reaches: number[] = []
      window.__app.bridge.root!.scene.getObjectByName(`node:${id}`)?.traverse((object: Body) => {
        const at = object.isMesh ? object.geometry?.getAttribute('position') : undefined
        if (!at || at.count < 8) return
        let wide = 0
        let reach = 0
        for (let i = 0; i < at.count; i++) {
          const [x, z] = [Math.abs(at.getX(i)), Math.abs(at.getZ(i))]
          wide = Math.max(wide, x)
          if (x > centre.x && z > centre.z) reach = Math.max(reach, Math.hypot(x - centre.x, z - centre.z))
        }
        // The floor, the wall and the line span the footprint of the zone; its title and the band that takes a press do not.
        if (Math.abs(wide - size.width / 2) < 0.5) reaches.push(Math.round(reach * 10) / 10)
      })
      return reaches
    },
    { id, size: SIZE, radius: RADIUS },
  )
}

/** How far a body with the usual corner reaches into that square. */
const USUAL_REACH = (RADIUS - USUAL) * Math.SQRT2 + USUAL

/** Whether every piece of the zone on the stage ends at the arc of `RADIUS` (true) or has the usual corner (false). */
async function roundOnStage(page: Page, id: string): Promise<boolean> {
  const reaches = await reachIntoCorner(page, id)
  expect(reaches.length).toBeGreaterThanOrEqual(2)
  const round = reaches.every((reach) => reach <= RADIUS + 0.05)
  expect(round || reaches.every((reach) => Math.abs(reach - USUAL_REACH) < 0.5), `the pieces reach ${JSON.stringify(reaches)}: all round or all usual`).toBe(true)
  return round
}

/** The Design tab with the colours of the selected zone in sight: they stand under the fold "Look" of the right bar. */
async function designTab(page: Page): Promise<Locator> {
  await page.getByRole('tab', { name: 'Design' }).click()
  const bar = page.getByTestId('inspector')
  await bar.getByRole('button', { name: 'Look', exact: true }).first().click()
  await expect(bar.getByRole('button', { name: /^Fill: / })).toBeVisible()
  return bar
}

const field = (within: Locator) => within.getByRole('spinbutton', { name: CORNER_RADIUS_OF_SHAPES })
const remove = (within: Locator) => within.getByRole('button', { name: REMOVE_CORNER_RADIUS })
const undo = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().undo())
const lineUnder = (within: Locator) => within.locator('.k-field', { has: within.page().getByRole('spinbutton', { name: CORNER_RADIUS_OF_SHAPES }) }).locator('.k-field__hint')

/** How many lines of its own text a paragraph is high: its height against the height of one letter set in its place. */
const linesHigh = (paragraph: Locator): Promise<number> =>
  paragraph.evaluate((line) => {
    const one = line.cloneNode(false) as HTMLElement
    one.removeAttribute('id')
    one.textContent = 'X'
    line.after(one)
    const lines = line.getBoundingClientRect().height / one.getBoundingClientRect().height
    one.remove()
    return Math.round(lines * 10) / 10
  })

/** Types a number over what the field says; Enter commits it. */
async function typed(within: Locator, text: string): Promise<void> {
  await field(within).fill(text)
  await field(within).press('Enter')
}

test('the row Corner radius over a selected zone says 14; a typed 60 rounds its floor and its wall on the stage, Remove gives the usual corner back, each in one step of Undo', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const zone = await drawZone(page)
  const bar = await designTab(page)
  const [, before] = await kept(page, zone)

  await expect(bar.locator('.k-field__label', { hasText: CORNER_RADIUS })).toHaveCount(1)
  await expect(field(bar)).toHaveValue(String(USUAL))
  await expect(remove(bar)).toHaveCount(0)
  expect(await roundOnStage(page, zone)).toBe(false)

  await typed(bar, String(RADIUS))
  expect(await kept(page, zone)).toEqual([RADIUS, before + 1])
  expect(await roundOnStage(page, zone)).toBe(true)
  await expect(remove(bar)).toBeVisible()

  // One Undo takes the number back, with its word.
  await undo(page)
  expect(await kept(page, zone)).toEqual([null, before])
  await expect(field(bar)).toHaveValue(String(USUAL))
  expect(await roundOnStage(page, zone)).toBe(false)

  // Typed again, then Remove: the usual corner, and one Undo brings the radius back.
  await typed(bar, String(RADIUS))
  await remove(bar).click()
  expect(await kept(page, zone)).toEqual([null, before + 2])
  await expect(remove(bar)).toHaveCount(0)
  expect(await roundOnStage(page, zone)).toBe(false)
  await undo(page)
  expect(await kept(page, zone)).toEqual([RADIUS, before + 1])
  expect(await roundOnStage(page, zone)).toBe(true)
  expect(errors).toEqual([])
})

test('a 0 typed over a zone writes nothing, and one line under the row Corner radius then says how a zone gets square corners; a typed 0.1 lands and the line is gone', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const zone = await drawZone(page)
  const bar = await designTab(page)
  const [, before] = await kept(page, zone)
  await expect(lineUnder(bar)).toHaveCount(0)

  await typed(bar, '0')
  expect(await kept(page, zone)).toEqual([null, before])
  await expect(field(bar)).toHaveValue(String(USUAL))
  await expect(lineUnder(bar)).toHaveText(SQUARE_ZONE_SAYS)
  expect(await linesHigh(lineUnder(bar))).toBe(1)
  await expect(lineUnder(bar)).toBeInViewport()

  await typed(bar, '0.1')
  await expect(lineUnder(bar)).toHaveCount(0)
  expect(await kept(page, zone)).toEqual([0.1, before + 1])
  expect(errors).toEqual([])
})

test('in the simple interface the word Look of a selected zone opens the same row: it says 14, a typed number rounds the zone, and a typed 0 brings the line of a zone, one line high', async ({ page }) => {
  const errors = await openApp(page, 'shell=lean&sample=tiny&mode=2d')
  const zone = await drawZone(page)
  await page.locator('[data-testid="lean-tools"] [data-testid="lean-pressed"]').getByRole('button', { name: PART_TITLE.colours, exact: true }).click()
  const panel = page.locator('.lean-part')
  await expect(field(panel)).toHaveValue(String(USUAL))
  await typed(panel, String(RADIUS))
  expect((await kept(page, zone))[0]).toBe(RADIUS)
  expect(await roundOnStage(page, zone)).toBe(true)
  await expect(remove(panel)).toBeVisible()
  await typed(panel, '0')
  expect((await kept(page, zone))[0]).toBeNull()
  await expect(lineUnder(panel)).toHaveText(SQUARE_ZONE_SAYS)
  expect(await linesHigh(lineUnder(panel))).toBe(1)
  expect(errors).toEqual([])
})
