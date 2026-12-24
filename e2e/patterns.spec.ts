import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * A drawing made from a pattern opens at a view a person can read. Whole, its
 * row of eleven shapes stands at a quarter of its size in a window of 1280 x 720 and no word on a connector can
 * be read; so it opens flat on its first columns, and the whole is one key away. In a real browser, by the keys
 * a person presses from the open app.
 *
 * The drawing comes onto the stage framed whole and is shown on its first columns a few frames later
 * (src/ui/canvas/whenFramed.ts), and key 1 glides to the whole: the stage is read once the view is at rest.
 */

/** The least height of a word on the screen that a person reads. */
const READABLE_PX = 11

/** The shapes of the drawing on the stage, from the west, each with its place among the row's columns. */
const shapesFromWest = (page: Page) =>
  page.evaluate(() =>
    (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; position: { x: number } }>)
      .map((node) => ({ id: node.id, x: node.position.x }))
      .sort((a, b) => a.x - b.x),
  )

/** The stage's box on the page. */
const stageBox = (page: Page) =>
  page.evaluate(() => {
    const { left, top, right, bottom } = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    return { left, top, right, bottom }
  })

/** How tall the words on the drawing's connectors stand in the drawing's units, as the stage draws them: the smallest. */
const connectorWordsUnits = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, bridge } = window.__app
    const words = new Set((Object.values(useDoc.getState().doc.edges) as Array<{ label?: string }>).map((edge) => (edge.label ?? '').trim()))
    words.delete('')
    const sizes: number[] = []
    bridge.root!.scene.traverse((object: { scale: { clone: () => unknown }; getWorldScale: (to: unknown) => { x: number } }) => {
      const drawn = object as unknown as { text?: unknown; fontSize?: unknown }
      if (typeof drawn.text === 'string' && typeof drawn.fontSize === 'number' && words.has(drawn.text.trim())) sizes.push(drawn.fontSize * object.getWorldScale(object.scale.clone()).x)
    })
    return sizes.length > 0 ? Math.min(...sizes) : 0
  })

/** How many of these shapes have their middle on the stage. */
async function onStage(page: Page, ids: readonly string[]): Promise<number> {
  const box = await stageBox(page)
  const places = await Promise.all(ids.map((id) => shapeOnPage(page, id)))
  return places.filter((at) => at.x > box.left && at.x < box.right && at.y > box.top && at.y < box.bottom).length
}

test('“Make the drawing” opens the drawing flat on its first columns, where a connector’s words are read, and key 1 shows it whole', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  // No view mode in the address: such a page shows every drawing its own way (src/ui/canvas/startView.ts).
  await openApp(page, 'sample=tiny')

  // Examples, the tab Patterns, the first card, its questions as they stand, "Make the drawing".
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await expect(page.getByRole('tab', { name: 'Patterns' })).toBeVisible()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: /Make the drawing/ })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  const shapes = await shapesFromWest(page)
  expect(shapes.length).toBeGreaterThan(4)
  await expect.poll(() => ui<string>(page, 'viewMode')).toBe('2d')
  await viewAtRest(page)
  // Not the whole row at a quarter of its size: the first four columns, and the fifth is past the stage's edge.
  await expect.poll(() => onStage(page, shapes.slice(0, 4).map((shape) => shape.id))).toBe(4)
  expect(await onStage(page, shapes.map((shape) => shape.id))).toBeLessThan(shapes.length)

  // A connector's words are as tall on the page as the stage draws them in the drawing's units, times the pixels a unit takes.
  const [first, second] = await Promise.all([shapeOnPage(page, shapes[0].id), shapeOnPage(page, shapes[1].id)])
  const pixelsAUnit = (second.x - first.x) / (shapes[1].x - shapes[0].x)
  expect((await connectorWordsUnits(page)) * pixelsAUnit).toBeGreaterThanOrEqual(READABLE_PX)
  const opened = await ui<number>(page, 'zoomPercent')
  expect(opened).toBe(Math.round(pixelsAUnit * 100))

  // The whole drawing is one key away.
  await page.keyboard.press('1')
  await viewAtRest(page)
  await expect.poll(() => onStage(page, shapes.map((shape) => shape.id))).toBe(shapes.length)
  expect(await ui<number>(page, 'zoomPercent')).toBeLessThan(opened)
})

test('the second card is reached by the keys: the mailbox, made from its questions as they stand, opens flat on its first four columns, and key 1 shows it whole', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, 'sample=tiny')

  // Examples, the tab Patterns, the first card, one arrow east to the second, its questions as they stand, "Make the drawing".
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await expect(page.getByRole('tab', { name: 'Patterns' })).toBeVisible()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Tab')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.getByText('How much mail arrives in a working day?')).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  expect(await page.evaluate(() => window.__app.useDoc.getState().doc.name as string)).toBe('Mailbox to reply')
  const shapes = await shapesFromWest(page)
  expect(shapes).toHaveLength(5)
  await expect.poll(() => ui<string>(page, 'viewMode')).toBe('2d')
  await viewAtRest(page)
  await expect.poll(() => onStage(page, shapes.slice(0, 4).map((shape) => shape.id))).toBe(4)
  const opened = await ui<number>(page, 'zoomPercent')

  // The whole drawing is one key away.
  await page.keyboard.press('1')
  await viewAtRest(page)
  await expect.poll(() => onStage(page, shapes.map((shape) => shape.id))).toBe(shapes.length)
  expect(await ui<number>(page, 'zoomPercent')).toBeLessThanOrEqual(opened)
})
