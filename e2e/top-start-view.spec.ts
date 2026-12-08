import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A drawing's own start view is honoured when the drawing comes onto the stage, where something of the drawing
 * would be in sight from it. A start view that a file or an operation laid millions of units away is passed
 * over: the stage frames the drawing by itself, in the mode it had. The page's address names no view mode here:
 * a page that names one honours no start view at all.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Flat, nine million units from every shape. */
const FAR = { position: [9e6, 9e6 + 500, 9e6], target: [9e6, 9e6, 9e6], projection: 'orthographic', zoom: 1 }

const viewMode = (page: Page) => page.evaluate(() => window.__arch3d.useUI.getState().viewMode as string)
/** Whether the middle of each shape of the drawing on the stage falls inside the window. */
const shapesInSight = (page: Page) =>
  page.evaluate(() => {
    const camera = window.__arch3d.bridge.root!.camera
    camera.updateMatrixWorld()
    const nodes = Object.values(window.__arch3d.useDoc.getState().doc.nodes) as Array<{ position: { x: number; z: number } }>
    return nodes.map((node) => {
      const at = camera.position.clone().set(node.position.x, 0, node.position.z).project(camera)
      return Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1
    })
  })
/** A few frames more than the stage is left before a start view is shown. */
const frames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let left = 10
        const tick = (): void => (left-- > 0 ? void requestAnimationFrame(tick) : resolve())
        requestAnimationFrame(tick)
      }),
  )

test('a drawing that comes onto the stage with a start view nine million units away is shown whole in sight, in the mode the stage had', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny')
  await viewAtRest(page)
  const before = await viewMode(page)

  // The drawing on the stage comes again as another drawing, with that start view: as a file opened would bring it.
  await page.evaluate((pose) => {
    const store = window.__arch3d.useDoc.getState()
    store.setDocument({ ...structuredClone(store.doc), id: 'd_far_start_view', views: [{ id: 'v_far', name: 'Start view', start: true, pose }] })
  }, FAR)
  await frames(page)
  await viewAtRest(page)

  expect(await viewMode(page)).toBe(before)
  const seen = await shapesInSight(page)
  expect(seen.length).toBeGreaterThan(0)
  expect(seen.every(Boolean), 'every shape of the drawing is in sight').toBe(true)
  // Nothing is written: the saved view stands as it came, and still carries the mark.
  expect(await page.evaluate(() => window.__arch3d.useDoc.getState().doc.views)).toEqual([{ id: 'v_far', name: 'Start view', start: true, pose: FAR }])
  expect(errors).toEqual([])
})
