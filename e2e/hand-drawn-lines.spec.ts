import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { callsAtRest } from './glowKit.ts'
import { openApp } from './helpers.ts'

/** The icon set whose lines are drawn by hand. */
const SET = 'hand-drawn'
/** A solid connector between two boxes 600 apart, and a dashed one from the second box to a box 400 below it. */
const SOLID = 'e_solid'
const DASHED = 'e_dashed'

/** A new drawing of three boxes and the two connectors, under the set that Shift+T leaves for the set by hand. */
const drawConnectors = (page: Page): Promise<string> =>
  page.evaluate(
    ({ set, solid, dashed }) => {
      const store = window.__app.useDoc.getState()
      store.newDocument('Connectors')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      for (const [id, x, z] of [['n_a', 0, 0], ['n_b', 600, 0], ['n_c', 600, 400]] as const) store.addNode({ id, kind: 'box', layerId, x, z, label: id })
      store.addEdge({ id: solid, source: 'n_a', target: 'n_b' })
      store.addEdge({ id: dashed, source: 'n_b', target: 'n_c', style: { dash: 'dashed' } })
      const sets = (window.__app.art.shapeThemes() as Array<{ id: string }>).map((one) => one.id)
      const before = sets[sets.indexOf(set) - 1]
      store.setShapeTheme(before)
      window.__app.bridge.camera.fit('all', { animate: false })
      return before
    },
    { set: SET, solid: SOLID, dashed: DASHED },
  )

const setNow = (page: Page): Promise<string> => page.evaluate(() => window.__app.useDoc.getState().doc.settings.shapeTheme as string)

/** How many straight pieces the line of a connector is drawn in on the stage: the most among the lines of its group. */
const piecesOf = (page: Page, id: string): Promise<number> =>
  page.evaluate((name) => {
    type Line = { geometry?: { attributes?: { instanceStart?: { count: number } } } }
    let pieces = 0
    window.__app.bridge.root.scene.getObjectByName(name)?.traverse((object: Line) => {
      pieces = Math.max(pieces, object.geometry?.attributes?.instanceStart?.count ?? 0)
    })
    return pieces
  }, `edge:${id}`)

/** How many solid arrowheads of a connector are drawn on the stage. */
const solidHeads = (page: Page, id: string): Promise<number> =>
  page.evaluate((name) => {
    type Head = { isMesh?: boolean; visible: boolean; geometry?: { type?: string } }
    let heads = 0
    window.__app.bridge.root.scene.getObjectByName(name)?.traverse((object: Head) => {
      if (object.isMesh && object.visible && object.geometry?.type === 'ConeGeometry') heads++
    })
    return heads
  }, `edge:${id}`)

/** The colour that the line of a connector is drawn in right now: that of the line object with the most pieces. */
const lineColour = (page: Page, id: string): Promise<string> =>
  page.evaluate((name) => {
    type Line = { geometry?: { attributes?: { instanceStart?: { count: number } } }; material?: { color?: { getHexString: () => string } } }
    let most = 0
    let colour = ''
    window.__app.bridge.root.scene.getObjectByName(name)?.traverse((object: Line) => {
      const pieces = object.geometry?.attributes?.instanceStart?.count ?? 0
      if (pieces > most) [most, colour] = [pieces, object.material?.color?.getHexString() ?? '']
    })
    return colour
  }, `edge:${id}`)

/**
 * How far the readable names of the shapes have come (the plates `name:<shape id>` of the group `shape-names`,
 * src/scene/names/ShapeNames.tsx): 'whole' with each standing whole, 'none' with none drawn, 'between' otherwise.
 * At a small zoom a name is drawn once more at a size that reads, and while that one comes or goes the name on its
 * shape is drawn beside it: one draw more a shape, for that moment.
 */
const readableNames = (page: Page): Promise<'whole' | 'none' | 'between'> =>
  page.evaluate(() => {
    type Plate = { visible: boolean; userData: { shown?: number } }
    const names = window.__app.bridge.root.scene.getObjectByName('shape-names')
    const plates = Object.keys(window.__app.useDoc.getState().doc.nodes).map((id) => names?.getObjectByName(`name:${id}`) as Plate | undefined)
    if (plates.every((plate) => !plate?.visible)) return 'none'
    return plates.every((plate) => !!plate?.visible && (plate.userData.shown ?? 0) >= 1) ? 'whole' : 'between'
  })

/** The pieces of an arrowhead by hand: two strokes, each gone over twice, 6 pieces a pass. */
const HEAD_PIECES = 24

test.describe('connectors drawn by hand', () => {
  test('Shift+T to the set draws a solid connector twice and a dashed one once by hand with no draw more, a selected one keeps its line, and Undo makes each exact again', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    const before = await drawConnectors(page)
    expect(before).not.toBe(SET)
    // The new connectors have drawn themselves before a frame is counted.
    await page.waitForTimeout(2000)
    const ruled = { solid: await piecesOf(page, SOLID), dashed: await piecesOf(page, DASHED) }
    expect(ruled.solid).toBeGreaterThan(0)
    expect(ruled.solid).toBeLessThan(8)
    const exact = await callsAtRest(page)

    await page.keyboard.press('Shift+T')
    await expect.poll(() => setNow(page)).toBe(SET)
    // About 420 units of line in pieces of under 17: 25 or more a pass, and two passes for the solid line alone.
    await expect.poll(() => piecesOf(page, SOLID)).toBeGreaterThanOrEqual(50)
    const solid = await piecesOf(page, SOLID)
    const dashed = await piecesOf(page, DASHED)
    expect(solid % 2).toBe(0)
    expect(dashed).toBeGreaterThanOrEqual(15)
    expect(dashed).toBeLessThan(solid / 2 + 8)
    // The line by hand is the one line object of its connector, and the head of the solid one is pieces of it:
    // a frame draws its solid head no more.
    expect(await callsAtRest(page)).toBe(exact - 1)

    // Selected, the connector is still the pen's line: the mark makes nothing anew.
    await page.evaluate((id) => window.__app.useUI.setState({ selection: { nodeIds: [], edgeIds: [id] } }), SOLID)
    await page.waitForTimeout(500)
    expect(await piecesOf(page, SOLID)).toBe(solid)
    await page.evaluate(() => window.__app.useUI.setState({ selection: { nodeIds: [], edgeIds: [] } }))

    await page.keyboard.press('ControlOrMeta+Z')
    await expect.poll(() => setNow(page)).toBe(before)
    await expect.poll(() => piecesOf(page, SOLID)).toBe(ruled.solid)
    expect(await piecesOf(page, DASHED)).toBe(ruled.dashed)
    expect(await callsAtRest(page)).toBe(exact)
    expect(errors).toEqual([])
  })

  test('the arrowhead of a solid connector is two strokes of its line where they can be read, the solid head at a small zoom, and a dashed connector keeps its solid head', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    const before = await drawConnectors(page)
    await page.waitForTimeout(2000)
    expect({ solid: await solidHeads(page, SOLID), dashed: await solidHeads(page, DASHED) }).toEqual({ solid: 1, dashed: 1 })
    const exact = await callsAtRest(page)

    await page.keyboard.press('Shift+T')
    await expect.poll(() => setNow(page)).toBe(SET)
    await expect.poll(() => solidHeads(page, SOLID)).toBe(0)
    expect(await solidHeads(page, DASHED)).toBe(1)
    // The strokes of the head are pieces of the line of its connector: an even count a pass and the head's own.
    await expect.poll(() => piecesOf(page, SOLID)).toBeGreaterThanOrEqual(50 + HEAD_PIECES)
    const pieces = await piecesOf(page, SOLID)
    expect(pieces % 2).toBe(0)
    expect(await callsAtRest(page)).toBe(exact - 1)

    // Far out the two strokes are one speck: the solid head is drawn over them, and nothing of the line is made anew.
    await page.evaluate(() => window.__app.bridge.camera.zoomTo(15, { animate: false }))
    await expect.poll(() => solidHeads(page, SOLID)).toBe(1)
    expect(await piecesOf(page, SOLID)).toBe(pieces)
    // The names of the boxes are too small to read here: a frame is counted once their readable names stand in their place.
    await expect.poll(() => readableNames(page)).toBe('whole')
    expect(await callsAtRest(page)).toBe(exact)
    await page.evaluate(() => window.__app.bridge.camera.fit('all', { animate: false }))
    await expect.poll(() => solidHeads(page, SOLID)).toBe(0)

    await page.keyboard.press('ControlOrMeta+Z')
    await expect.poll(() => setNow(page)).toBe(before)
    await expect.poll(() => solidHeads(page, SOLID)).toBe(1)
    // And once the names stand on the boxes alone again.
    await expect.poll(() => readableNames(page)).toBe('none')
    expect(await callsAtRest(page)).toBe(exact)
    expect(errors).toEqual([])
  })

  for (const [mark, state] of [
    ['selected', { selection: { nodeIds: [], edgeIds: [SOLID] } }],
    ['under the pointer', { hoveredEdgeId: SOLID }],
  ] as const) {
    test(`the arrowhead by hand of a connector that is ${mark} takes the colour of the mark with its line, and no solid head is laid beside it`, async ({ page }) => {
      const errors = await openApp(page, 'sample=tiny&mode=2d')
      await drawConnectors(page)
      await page.keyboard.press('Shift+T')
      await expect.poll(() => setNow(page)).toBe(SET)
      await expect.poll(() => piecesOf(page, SOLID)).toBeGreaterThanOrEqual(50 + HEAD_PIECES)
      await page.waitForTimeout(2000)
      const pieces = await piecesOf(page, SOLID)
      const atRest = await lineColour(page, SOLID)

      await page.evaluate((to) => window.__app.useUI.setState(to), state)
      await expect.poll(() => lineColour(page, SOLID)).not.toBe(atRest)
      // The strokes of the head are pieces of that line: they are in its colour, and the count stands.
      expect(await piecesOf(page, SOLID)).toBe(pieces)
      expect(await solidHeads(page, SOLID)).toBe(0)
      expect(errors).toEqual([])
    })
  }
})
