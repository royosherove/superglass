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

/** The plain kinds whose fill gets the slanted lines of the pen. */
const FILLED = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder']
/** One of each, beside it a twin whose line is not told from its fill, and two zones of one size, of which the second has such a line too. */
const FILL_SHAPES = [
  ...FILLED.map((kind, at) => ({ id: `f_${kind}`, kind, x: (at % 4) * 260, z: Math.floor(at / 4) * 420, label: kind })),
  ...FILLED.map((kind, at) => ({ id: `t_${kind}`, kind, x: (at % 4) * 260, z: Math.floor(at / 4) * 420 + 200, label: kind, style: { fill: '#74c0fc', stroke: '#74c0fc' } })),
  { id: 'f_zone', kind: 'zone', x: 0, z: 900, label: 'Zone', size: { width: 400, depth: 200 } },
  { id: 't_zone', kind: 'zone', x: 500, z: 900, label: 'Zone', size: { width: 400, depth: 200 }, style: { fill: '#74c0fc', stroke: '#74c0fc' } },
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

/** For every shape that wears a line by hand: the pieces of its one ribbon, and how many objects the shape is. */
const ribbonsWorn = (page: Page): Promise<Record<string, { pieces: number; objects: number }>> =>
  page.evaluate((name) => {
    const worn: Record<string, { pieces: number; objects: number }> = {}
    window.__app.bridge.root.scene.traverse((object: { name: string; parent: { name: string; traverse(each: () => void): void }; geometry: { index: { count: number } } }) => {
      if (object.name !== name) return
      let objects = 0
      object.parent.traverse(() => void objects++)
      worn[object.parent.name] = { pieces: object.geometry.index.count / 6, objects }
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

  test('Shift+T to the set fills the plain shapes with slanted lines in the one ribbon of their line, with no object and no draw more; a zone and a shape whose line is not told from its fill keep their solid fill, and Undo takes the lines away', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    const before = await drawShapes(page, FILL_SHAPES)
    await page.waitForTimeout(1500)
    expect(await linesByHand(page)).toBe(0)
    const exact = await callsAtRest(page)

    await page.keyboard.press('Shift+T')
    await expect.poll(() => setNow(page)).toBe(SET)
    await expect.poll(() => linesByHand(page)).toBe(FILL_SHAPES.length)
    const worn = await ribbonsWorn(page)
    for (const kind of FILLED) {
      const [filled, twin] = [worn[`node:f_${kind}`], worn[`node:t_${kind}`]]
      // The fill lines are pieces of the ribbon that the shape wears anyway: six for each stroke, and not one object more.
      expect(filled.pieces, kind).toBeGreaterThanOrEqual(twin.pieces + 6 * 8)
      expect(filled.objects, kind).toBe(twin.objects)
    }
    // A zone is not filled, whatever its line: both zones wear the pieces of their line alone.
    expect(worn['node:f_zone']).toEqual(worn['node:t_zone'])
    // A frame draws what it drew, but for the top line of each of the two cans, whose bands stay.
    expect((await callsAtRest(page)) - exact).toBe(2)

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

/** Names of a drawing by the painter that they get: the first four the pen's, the last three the usual letters. The second holds an e with an acute accent and a dash, the last a letter of another writing. */
const NAMED = [
  { id: 'n_face', kind: 'box', x: 0, z: 0, label: 'Proof box' },
  { id: 'n_accent', kind: 'box', x: 260, z: 0, label: `Caf${String.fromCharCode(233)} ${String.fromCharCode(8211)} 2` },
  { id: 'n_under', kind: 'person', x: 520, z: 0, label: 'Night baker' },
  { id: 'n_title', kind: 'zone', x: 100, z: 320, label: 'Bakery', size: { width: 300, depth: 200, height: 4 } },
  { id: 'n_note', kind: 'note', x: 420, z: 260, label: 'Call the miller' },
  { id: 'n_small', kind: 'box', x: 680, z: 260, label: 'Timer' },
  { id: 'n_other', kind: 'box', x: 780, z: 0, label: `Oven ${String.fromCharCode(1488)}` },
]
const BY_PEN = ['n_accent', 'n_face', 'n_title', 'n_under']

/** The shapes whose name is written by the pen, and those whose name stands in the usual letters. */
const namesWritten = (page: Page): Promise<{ pen: string[]; usual: string[] }> =>
  page.evaluate((ids) => {
    type Drawn = { name: string; traverse(each: (object: Drawn) => void): void }
    const pen: string[] = []
    for (const id of ids) {
      const shape = window.__app.bridge.root.scene.getObjectByName(`node:${id}`) as Drawn | undefined
      shape?.traverse((object) => {
        if (object.name === 'pen-text') pen.push(id)
      })
    }
    return { pen: pen.sort(), usual: ids.filter((id) => !pen.includes(id)).sort() }
  }, NAMED.map(({ id }) => id))

test.describe('names drawn by hand', () => {
  test('Shift+T to the set writes each name with the pen but that of a note, a small one and one of another writing, says so, and Undo prints them again', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    const before = await drawShapes(page, NAMED)
    await page.evaluate(() => window.__app.useDoc.getState().updateNodes(['n_small'], { style: { fontSize: 11 } }))
    const all = NAMED.map(({ id }) => id).sort()
    await expect.poll(() => namesWritten(page)).toEqual({ pen: [], usual: all })

    await page.keyboard.press('Shift+T')
    await expect.poll(() => setNow(page)).toBe(SET)
    await expect.poll(() => namesWritten(page)).toEqual({ pen: BY_PEN, usual: all.filter((id) => !BY_PEN.includes(id)) })
    await expect(page.getByText('Lines and names are drawn by hand too.')).toBeVisible()

    // The names are the same words in the file: nothing of a shape changed.
    expect(await page.evaluate((ids) => ids.map((id) => window.__app.useDoc.getState().doc.nodes[id].label), NAMED.map(({ id }) => id))).toEqual(NAMED.map(({ label }) => label))

    await page.keyboard.press('ControlOrMeta+Z')
    await expect.poll(() => setNow(page)).toBe(before)
    await expect.poll(() => namesWritten(page)).toEqual({ pen: [], usual: all })
    expect(errors).toEqual([])
  })
})

/** The larger copy of each name that the stage shows, by the painter that it got; empty while the names are as large as they are read. */
const copiesWritten = (page: Page): Promise<{ pen: string[]; usual: string[] }> =>
  page.evaluate(() => {
    const pen: string[] = []
    const usual: string[] = []
    for (const plate of window.__app.bridge.root.scene.getObjectByName('shape-names')?.children ?? []) {
      if (!plate.visible || !(plate.userData.shown >= 1)) continue
      ;(plate.userData.pen ? pen : usual).push(plate.name.slice('name:'.length))
    }
    return { pen: pen.sort(), usual: usual.sort() }
  })

test('zoomed out, the larger copy of a name is written by the pen where the name itself is, and Undo prints it again', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await drawShapes(page, NAMED)
  await page.evaluate(() => window.__app.useDoc.getState().updateNodes(['n_small'], { style: { fontSize: 11 } }))
  const copied = NAMED.map(({ id }) => id).filter((id) => id !== 'n_note').sort()
  await page.keyboard.press('Shift+T')
  await expect.poll(() => setNow(page)).toBe(SET)
  await expect.poll(() => copiesWritten(page)).toEqual({ pen: [], usual: [] })

  await page.evaluate(() => window.__app.bridge.camera.zoomTo(50, { animate: false }))
  await expect.poll(() => copiesWritten(page)).toEqual({ pen: BY_PEN, usual: copied.filter((id) => !BY_PEN.includes(id)) })

  await page.keyboard.press('ControlOrMeta+Z')
  await expect.poll(() => copiesWritten(page)).toEqual({ pen: [], usual: copied })
  expect(errors).toEqual([])
})
