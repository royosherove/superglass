import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { callsAtRest } from './glowKit.ts'
import { openApp } from './helpers.ts'

/** The icon set whose lines are drawn by hand. */
const SET = 'hand-drawn'
/** The kinds whose outline the pen draws on a body with no border of its own, and one that keeps its exact border. */
const BY_HAND = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'person', 'actor']
const EXACT = ['pipe']
/** The name that the line by hand of a shape has on the stage (src/scene/nodes/freehandLine.ts). */
const LINE = 'line-by-hand'

/** One plain shape of each kind. */
const PLAIN_SHAPES = [...BY_HAND, ...EXACT].map((kind, at) => ({ id: `n_${kind}`, kind, x: (at % 3) * 260, z: Math.floor(at / 3) * 200, label: kind }))
/** A zone with a zone in it, and a zone that says a dash. */
const ZONES = [
  { id: 'z_outer', kind: 'zone', x: 0, z: 0, label: 'Outer', size: { width: 600, depth: 400 } },
  { id: 'z_inner', kind: 'zone', x: -100, z: 0, label: 'Inner', size: { width: 240, depth: 200 } },
  { id: 'z_dashed', kind: 'zone', x: 700, z: 0, label: 'Dashed', size: { width: 300, depth: 200 }, style: { dash: 'dashed' } },
]

/** A can, whose bands stay exact under its line by hand, and an image that was given a line. */
const CAN_AND_IMAGE = [
  { id: 'n_can', kind: 'cylinder', x: 0, z: 0, label: 'Store' },
  { id: 'n_image', kind: 'image', x: 300, z: 0, label: 'Picture', style: { strokeWidth: 2 } },
]

/** A new drawing of those shapes, under the set that Shift+T leaves for the set by hand. */
const drawShapes = (page: Page, shapes: ReadonlyArray<Record<string, unknown>>): Promise<string> =>
  page.evaluate(
    ({ shapes, set }) => {
      const store = window.__app.useDoc.getState()
      store.newDocument('Lines')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      for (const shape of shapes) store.addNode({ layerId, ...shape })
      const sets = (window.__app.art.shapeThemes() as Array<{ id: string }>).map((one) => one.id)
      const before = sets[sets.indexOf(set) - 1]
      store.setShapeTheme(before)
      window.__app.bridge.camera.fit('all', { animate: false })
      return before
    },
    { shapes, set: SET },
  )

const setNow = (page: Page): Promise<string> => page.evaluate(() => window.__app.useDoc.getState().doc.settings.shapeTheme as string)

/** How many lines by hand stand on the stage. */
const linesByHand = (page: Page): Promise<number> =>
  page.evaluate((name) => {
    let lines = 0
    window.__app.bridge.root.scene.traverse((object: { name: string }) => {
      if (object.name === name) lines++
    })
    return lines
  }, LINE)

/** Which shapes wear a line by hand, each with the height at which its line begins, to a hundredth. */
const linesWorn = (page: Page): Promise<Record<string, number>> =>
  page.evaluate((name) => {
    const worn: Record<string, number> = {}
    window.__app.bridge.root.scene.traverse((object: { name: string; parent: { name: string }; geometry: { getAttribute(of: string): { getY(at: number): number } } }) => {
      if (object.name === name) worn[object.parent.name] = Math.round(object.geometry.getAttribute('position').getY(0) * 100) / 100
    })
    return worn
  }, LINE)

test.describe('lines drawn by hand', () => {
  test('Shift+T to the set draws the outline of every plain shape by hand with no draw more, and Undo makes each exact again', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    const before = await drawShapes(page, PLAIN_SHAPES)
    expect(before).not.toBe(SET)
    // The new shapes have arrived before a frame is counted.
    await page.waitForTimeout(1500)
    expect(await linesByHand(page)).toBe(0)
    const exact = await callsAtRest(page)

    await page.keyboard.press('Shift+T')
    await expect.poll(() => setNow(page)).toBe(SET)
    await expect.poll(() => linesByHand(page)).toBe(BY_HAND.length)
    // The line stands in the place of the border of its body: a frame draws what it drew.
    expect(await callsAtRest(page)).toBe(exact)

    await page.keyboard.press('ControlOrMeta+Z')
    await expect.poll(() => setNow(page)).toBe(before)
    await expect.poll(() => linesByHand(page)).toBe(0)
    expect(await callsAtRest(page)).toBe(exact)
    expect(errors).toEqual([])
  })

  test('a can gets its line by hand on its top edge with one draw more, for its bands stay; an image that has a line gets it by hand', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    await drawShapes(page, CAN_AND_IMAGE)
    await page.waitForTimeout(1500)
    expect(await linesWorn(page)).toEqual({})
    const exact = await callsAtRest(page)

    await page.keyboard.press('Shift+T')
    await expect.poll(() => setNow(page)).toBe(SET)
    await expect.poll(async () => Object.keys(await linesWorn(page)).sort()).toEqual(['node:n_can', 'node:n_image'])
    expect((await callsAtRest(page)) - exact).toBe(1)
    expect(errors).toEqual([])
  })

  test('a zone gets its line by hand on the top of its wall and a zone that says a dash its dashes by hand on its floor, with no draw more, and Undo makes them exact again', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    const before = await drawShapes(page, ZONES)
    await page.waitForTimeout(1500)
    expect(await linesWorn(page)).toEqual({})
    const exact = await callsAtRest(page)

    await page.keyboard.press('Shift+T')
    await expect.poll(() => setNow(page)).toBe(SET)
    // The usual wall stands 16 over the foot of its zone and its floor 2; the line lies a hair above.
    await expect.poll(() => linesWorn(page)).toEqual({ 'node:z_outer': 16.05, 'node:z_inner': 16.05, 'node:z_dashed': 2.05 })
    expect(await callsAtRest(page)).toBe(exact)

    await page.keyboard.press('ControlOrMeta+Z')
    await expect.poll(() => setNow(page)).toBe(before)
    await expect.poll(() => linesWorn(page)).toEqual({})
    expect(await callsAtRest(page)).toBe(exact)
    expect(errors).toEqual([])
  })
})
