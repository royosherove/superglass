import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, ui } from './helpers.ts'
import { pressChord } from './keys.ts'

/*
 * A large drawing is arranged beside the page: a line says so with the button that stops it, the view moves under
 * the pointer meanwhile, and the result is one step of Undo. A bakery of 100 ovens on three floors, made up here.
 */

const OVENS = 100

/** Lays the bakery on the page: each oven hands on to the next, and most to one further on too. */
const layBakery = (page: Page) =>
  page.evaluate((count) => {
    const { useDoc } = window.__app
    const doc = structuredClone(useDoc.getState().doc) as {
      name: string
      layers: Array<{ id: string; name: string }>
      nodes: Record<string, { id: string; layerId: string; label: string; kind: string; position: { x: number; z: number } }>
      edges: Record<string, { id: string; label: string; source: object; target: object }>
    }
    const oven = Object.values(doc.nodes).find((node) => node.kind !== 'zone')!
    const joint = Object.values(doc.edges)[0]
    const [ground] = doc.layers
    doc.name = 'Bakery'
    doc.layers = [0, 1, 2].map((floor) => ({ ...ground, id: floor === 0 ? ground.id : `floor${floor}`, name: `Floor ${floor + 1}` }))
    doc.nodes = Object.fromEntries(Array.from({ length: count }, (_, n) => [`oven${n}`, { ...oven, id: `oven${n}`, label: `Oven ${n}`, layerId: doc.layers[n % 3].id, position: { x: ((n * 7) % 10) * 220, z: Math.floor(n / 10) * 200 } }]))
    const joined = (from: number, to: number) => [`e${from}-${to}`, { ...joint, id: `e${from}-${to}`, label: '', source: { nodeId: `oven${from}`, side: 'auto' }, target: { nodeId: `oven${to}`, side: 'auto' } }] as const
    doc.edges = Object.fromEntries(Array.from({ length: count }, (_, n) => [n + 1 < count ? [joined(n, n + 1)] : [], n % 3 && n + 5 < count ? [joined(n, n + 5)] : []].flat()).flat())
    useDoc.getState().setDocument(doc as never)
  }, OVENS)

const arrange = (page: Page) => page.evaluate(() => void window.__app.runCommand('arrange.shapes.right'))
const drawing = (page: Page) => page.evaluate(() => JSON.stringify([window.__app.useDoc.getState().doc.nodes, window.__app.useDoc.getState().doc.edges]))
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length)
const pan = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.bridge.camera.getPose()))
const underWay = (page: Page) => page.getByText(`Arranging ${OVENS} shapes…`, { exact: true }).filter({ visible: true }).first()
const stopButton = (page: Page) => page.locator('[data-command="arrange.stop"]')

for (const shell of ['full', 'simple'] as const) {
  test(`in the ${shell} UI the view moves while 100 shapes are arranged, and the button stops it`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&app=basic${shell === 'simple' ? '&shell=lean' : ''}`)
    await layBakery(page)
    const was = await drawing(page)
    const steps = await undoSteps(page)

    await arrange(page)
    await expect(underWay(page)).toBeVisible()
    const before = await pan(page)
    await page.mouse.move(800, 500)
    await page.mouse.wheel(0, 240)
    await expect.poll(() => pan(page)).not.toBe(before)
    // The view answered before the drawing was arranged.
    await expect(underWay(page)).toBeVisible()
    expect(await drawing(page)).toBe(was)

    await stopButton(page).click()
    await expect(page.getByText('Stopped. Nothing was changed.').filter({ visible: true }).first()).toBeVisible()
    await expect(stopButton(page)).toHaveCount(0)
    expect(await drawing(page)).toBe(was)
    expect(await undoSteps(page)).toBe(steps)
    expect(errors).toEqual([])
  })
}

test('100 shapes are arranged in one step of Undo, and Esc stops the next press', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&app=basic')
  await layBakery(page)
  const was = await drawing(page)
  const steps = await undoSteps(page)

  await arrange(page)
  await expect.poll(() => undoSteps(page), { timeout: 60_000 }).toBe(steps + 1)
  await expect(underWay(page)).toHaveCount(0)
  await pressChord(page, 'Mod+Z', 'windows')
  await expect.poll(() => drawing(page)).toBe(was)

  await arrange(page)
  await expect(underWay(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.poll(() => ui<Array<{ message: string }>>(page, 'toasts').then((toasts) => toasts.map(({ message }) => message))).toContain('Stopped. Nothing was changed.')
  expect(await drawing(page)).toBe(was)
  expect(errors).toEqual([])
})
