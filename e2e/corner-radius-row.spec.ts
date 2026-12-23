import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { PART_TITLE } from '../src/ui/inspector/partNames.ts'
import { CORNER_RADIUS, CORNER_RADIUS_OF_SHAPES, REMOVE_CORNER_RADIUS } from '../src/ui/inspector/cornerRadiusWords.ts'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * The row "Corner radius" of the Design tab: a number typed over a selected box rounds its corners on the stage,
 * "Remove" squares them again, each in one step of Undo; the same row stands in the simple interface; an ellipse
 * shows none.
 */

const SIZE = { width: 180, depth: 120 }
const RADIUS = 44

/** Draws one shape of this kind beside the example, selects it and answers its id. */
const drawSelected = (page: Page, kind: string): Promise<string> =>
  page.evaluate(
    ({ kind, size }) => {
      const { useDoc, useUI, bridge } = window.__app
      const layerId = useUI.getState().activeLayerId as string
      const id = useDoc.getState().addNode({ layerId, kind, x: 0, z: 420, size, label: '' }) as string
      useUI.getState().select({ nodeIds: [id], edgeIds: [] })
      bridge.camera.fit('all', { animate: false })
      return id
    },
    { kind, size: SIZE },
  )

/** The radius that the drawing keeps for a shape (null: its style has no such word) and how many steps Undo holds. */
const kept = (page: Page, id: string): Promise<[number | null, number]> =>
  page.evaluate((nodeId) => {
    const { doc, past } = window.__app.useDoc.getState()
    const style = doc.nodes[nodeId].style as { radius?: number }
    return [Object.hasOwn(style, 'radius') ? (style.radius as number) : null, past.length as number]
  }, id)

/**
 * How far the bodies that the stage holds for a shape reach into the square of a corner, from the centre of the arc
 * of `RADIUS` there: the radius at the most for a round corner, more for a square one.
 */
const reachIntoCorner = (page: Page, id: string): Promise<number[]> =>
  page.evaluate(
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
        // A body spans the footprint of its shape; a name, a mark and a shadow do not.
        if (Math.abs(wide - size.width / 2) < 0.5) reaches.push(Math.round(reach * 10) / 10)
      })
      return reaches
    },
    { id, size: SIZE, radius: RADIUS },
  )

/** Whether every body of the shape on the stage ends at the arc of the radius (true) or reaches its square corner (false). */
async function roundOnStage(page: Page, id: string): Promise<boolean> {
  await viewAtRest(page)
  const reaches = await reachIntoCorner(page, id)
  expect(reaches.length).toBeGreaterThanOrEqual(2)
  const round = reaches.every((reach) => reach <= RADIUS)
  expect(round || reaches.every((reach) => reach > RADIUS * 1.3), `the bodies reach ${JSON.stringify(reaches)}: all round or all square`).toBe(true)
  return round
}

/** The Design tab with the colours of the selected shape in sight: they stand under the folds "More" and "Look" of the right bar. */
async function designTab(page: Page): Promise<Locator> {
  await page.getByRole('tab', { name: 'Design' }).click()
  const bar = page.getByTestId('inspector')
  await bar.getByRole('button', { name: 'More', exact: true }).click()
  await bar.getByRole('button', { name: 'Look', exact: true }).first().click()
  await expect(bar.getByRole('button', { name: /^Fill: / })).toBeVisible()
  return bar
}

const field = (within: Locator) => within.getByRole('spinbutton', { name: CORNER_RADIUS_OF_SHAPES })
const remove = (within: Locator) => within.getByRole('button', { name: REMOVE_CORNER_RADIUS })
const undo = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().undo())

test('the row Corner radius of the Design tab: a typed number rounds the corners of a selected box on the stage, Remove squares them again, each in one step of Undo', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const box = await drawSelected(page, 'box')
  const bar = await designTab(page)
  const [, before] = await kept(page, box)

  // A box that says no radius: the row says 0 beside its label, with no Remove, and the corners are square.
  await expect(bar.locator('.k-field__label', { hasText: CORNER_RADIUS })).toHaveCount(1)
  await expect(field(bar)).toHaveValue('0')
  await expect(remove(bar)).toHaveCount(0)
  expect(await roundOnStage(page, box)).toBe(false)

  await field(bar).fill(String(RADIUS))
  await field(bar).press('Enter')
  expect(await kept(page, box)).toEqual([RADIUS, before + 1])
  expect(await roundOnStage(page, box)).toBe(true)
  await expect(remove(bar)).toBeVisible()

  // One Undo takes the number back, with its word.
  await undo(page)
  expect(await kept(page, box)).toEqual([null, before])
  await expect(field(bar)).toHaveValue('0')
  expect(await roundOnStage(page, box)).toBe(false)

  // A step key from 0, then Remove: square again, and one Undo brings the radius back.
  await field(bar).press('Shift+ArrowUp')
  expect(await kept(page, box)).toEqual([10, before + 1])
  await remove(bar).click()
  expect(await kept(page, box)).toEqual([null, before + 2])
  await expect(remove(bar)).toHaveCount(0)
  expect(await roundOnStage(page, box)).toBe(false)
  await undo(page)
  expect(await kept(page, box)).toEqual([10, before + 1])
  await expect(field(bar)).toHaveValue('10')
  expect(errors).toEqual([])
})

test('with an ellipse selected the Design tab shows no row Corner radius', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await drawSelected(page, 'ellipse')
  const bar = await designTab(page)
  await expect(bar.locator('.k-field__label', { hasText: 'Border' })).toHaveCount(1)
  await expect(bar.locator('.k-field__label', { hasText: CORNER_RADIUS })).toHaveCount(0)
  await expect(field(bar)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('in the simple interface the word Look of a selected box opens the same row, and a typed number rounds the corners', async ({ page }) => {
  const errors = await openApp(page, 'shell=lean&sample=tiny&mode=2d')
  const box = await drawSelected(page, 'box')
  await page.locator('[data-testid="lean-tools"] [data-testid="lean-pressed"]').getByRole('button', { name: PART_TITLE.colours, exact: true }).click()
  const panel = page.locator('.lean-part')
  await expect(field(panel)).toHaveValue('0')
  await field(panel).fill(String(RADIUS))
  await field(panel).press('Enter')
  expect((await kept(page, box))[0]).toBe(RADIUS)
  expect(await roundOnStage(page, box)).toBe(true)
  await expect(remove(panel)).toBeVisible()
  expect(errors).toEqual([])
})
