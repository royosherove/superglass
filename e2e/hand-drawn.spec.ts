import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { callsAtRest } from './glowKit.ts'
import { openApp } from './helpers.ts'

/** The icon set whose lines are drawn by hand. */
const SET = 'hand-drawn'
/** The plain kinds whose outline the pen draws, and two that keep their exact border. */
const BY_HAND = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud']
const EXACT = ['cylinder', 'person']
/** The name that the line by hand of a shape has on the stage (src/scene/nodes/freehandLine.ts). */
const LINE = 'line-by-hand'

/** A new drawing of one plain shape of each kind, under the set that Shift+T leaves for the set by hand. */
const drawPlainShapes = (page: Page): Promise<string> =>
  page.evaluate(
    ({ kinds, set }) => {
      const store = window.__app.useDoc.getState()
      store.newDocument('Lines')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      kinds.forEach((kind, at) => store.addNode({ id: `n_${kind}`, kind, layerId, x: (at % 3) * 260, z: Math.floor(at / 3) * 200, label: kind }))
      const sets = (window.__app.art.shapeThemes() as Array<{ id: string }>).map((one) => one.id)
      const before = sets[sets.indexOf(set) - 1]
      store.setShapeTheme(before)
      window.__app.bridge.camera.fit('all', { animate: false })
      return before
    },
    { kinds: [...BY_HAND, ...EXACT], set: SET },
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

test.describe('lines drawn by hand', () => {
  test('Shift+T to the set draws the outline of every plain shape by hand with no draw more, and Undo makes each exact again', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    const before = await drawPlainShapes(page)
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
})
