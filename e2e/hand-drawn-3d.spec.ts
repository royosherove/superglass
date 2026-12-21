import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, settled, viewAtRest } from './helpers.ts'

/** The icon set whose lines are drawn by hand. */
const SET = 'hand-drawn'
/** The name that the wire by hand of a shape has on the stage (src/scene/nodes/wireLine.ts). */
const WIRE = 'wire-by-hand'
/** The kinds that wear a wire in the 3D view, each with the pieces of its two passes; a round one has as many as its loop takes. */
const WIRED = { box: 96, diamond: 96, hexagon: 144, roundedBox: null, ellipse: null } as const
/** Two that stand as they do under any set. */
const AS_EVER = ['person', 'pipe']

const SHAPES = [...Object.keys(WIRED), ...AS_EVER].map((kind, at) => ({ id: `n_${kind}`, kind, x: (at % 4) * 280, z: Math.floor(at / 4) * 220, label: kind }))

/** A new drawing of those shapes, under the set that Shift+T leaves for the set by hand. */
const drawShapes = (page: Page): Promise<string> =>
  page.evaluate(
    ({ shapes, set }) => {
      const store = window.__app.useDoc.getState()
      store.newDocument('Wires')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      for (const shape of shapes) store.addNode({ layerId, ...shape })
      const sets = (window.__app.art.shapeThemes() as Array<{ id: string }>).map((one) => one.id)
      const before = sets[sets.indexOf(set) - 1]
      store.setShapeTheme(before)
      window.__app.bridge.camera.fit('all', { animate: false })
      return before
    },
    { shapes: SHAPES, set: SET },
  )

const setNow = (page: Page): Promise<string> => page.evaluate(() => window.__app.useDoc.getState().doc.settings.shapeTheme as string)

/** What stands of one wire: its pieces, how many of them leave the floor, the geometry it is drawn from, and how it is painted. */
interface Worn {
  pieces: number
  upright: number
  geometry: string
  wide: number
  depthTest: boolean
  seeThrough: boolean
}

/** The wires on the stage, by the shape that wears each. */
const wiresWorn = (page: Page): Promise<Record<string, Worn>> =>
  page.evaluate((name) => {
    type Ends = { count: number; getY(at: number): number }
    type Wire = { name: string; parent: { name: string }; geometry: { uuid: string; attributes: { instanceStart: Ends; instanceEnd: Ends } }; material: { linewidth: number; depthTest: boolean; transparent: boolean } }
    const worn: Record<string, Worn> = {}
    window.__app.bridge.root.scene.traverse((object: Wire) => {
      if (object.name !== name) return
      const { instanceStart: from, instanceEnd: to } = object.geometry.attributes
      let upright = 0
      for (let at = 0; at < from.count; at++) if (from.getY(at) !== 0 || to.getY(at) !== 0) upright++
      worn[object.parent.name] = { pieces: from.count, upright, geometry: object.geometry.uuid, wide: object.material.linewidth, depthTest: object.material.depthTest, seeThrough: object.material.transparent }
    })
    return worn
  }, WIRE)

/**
 * The draw calls of a whole frame at rest: taken once three frames in a row agree. The 3D stage is drawn in more
 * than one pass and the renderer counts each pass anew: here the passes of a frame are counted together.
 */
const callsAtRest = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const root = window.__app.bridge.root
    const { info } = root.gl
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    const counts: number[] = []
    info.autoReset = false
    while (counts.length < 60 && !(counts.length >= 3 && counts.slice(-3).every((count) => count === counts.at(-1)))) {
      info.reset()
      root.invalidate()
      await frame()
      await frame()
      counts.push(info.render.calls)
    }
    info.autoReset = true
    return counts.at(-1) ?? -1
  })

/** Whether nothing of the stage is still arriving, by the app's own rule (`stageHasArrived` of src/export/arrived.ts). */
const stageHasArrived = (page: Page): Promise<boolean> => page.evaluate(() => window.__app.exportApi.stageHasArrived())

/**
 * A picture of the stage as it stands still, by the steps of `pictureAtRest` of e2e/helpers.ts, which takes the
 * whole page: the view at rest, then two pictures in a row that are the same to the pixel, taken while the stage
 * has arrived both before the first and after the second. The readable names of a view come after the camera has
 * stopped, so the view rests first; and before the two pictures the stage draws what it has once more, because of
 * two drawings in two frames in a row the browser can go on showing the first.
 */
async function pictureAtRest(page: Page, stage: Locator): Promise<Buffer> {
  await viewAtRest(page)
  let picture!: Buffer
  await expect
    .poll(
      async () => {
        if (!(await stageHasArrived(page))) return false
        await page.evaluate(() => window.__app.bridge.root.invalidate())
        await settled(page)
        const first = await stage.screenshot()
        picture = await stage.screenshot()
        return first.equals(picture) && (await stageHasArrived(page))
      },
      { timeout: 30_000 },
    )
    .toBe(true)
  return picture
}

const wired = async (page: Page): Promise<string[]> => Object.keys(await wiresWorn(page)).sort()
const setView = (page: Page, mode: '2d' | '3d'): Promise<void> => page.evaluate((to) => window.__app.useUI.getState().setViewMode(to), mode)

test.describe('the wire drawn by hand in the 3D view', () => {
  test('Shift+T to the set gives every plain shape its foot and its uprights in one object and one draw more; the flat view has none; Undo takes them away', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=3d')
    const before = await drawShapes(page)
    expect(before).not.toBe(SET)
    // The new shapes have arrived before a frame is counted.
    await page.waitForTimeout(1500)
    expect(await wired(page)).toEqual([])
    const exact = await callsAtRest(page)

    await page.keyboard.press('Shift+T')
    await expect.poll(() => setNow(page)).toBe(SET)
    await expect.poll(() => wired(page)).toEqual(Object.keys(WIRED).map((kind) => `node:n_${kind}`).sort())
    const worn = await wiresWorn(page)
    for (const [kind, pieces] of Object.entries(WIRED)) {
      const wire = worn[`node:n_${kind}`]
      // A ring with corners: its sides at the foot and an upright a corner, half the pieces each. A round ring: its loop at the foot alone.
      if (pieces === null) expect([kind, wire.pieces > 0, wire.upright]).toEqual([kind, true, 0])
      else expect([kind, wire.pieces, wire.upright]).toEqual([kind, pieces, pieces / 2])
    }
    // One object a shape: a frame draws one thing more for each wire, and nothing more.
    expect((await callsAtRest(page)) - exact).toBe(Object.keys(WIRED).length)

    await setView(page, '2d')
    await expect.poll(() => wired(page)).toEqual([])
    await setView(page, '3d')
    await expect.poll(async () => (await wired(page)).length).toBe(Object.keys(WIRED).length)

    await page.keyboard.press('ControlOrMeta+Z')
    await expect.poll(() => setNow(page)).toBe(before)
    await expect.poll(() => wired(page)).toEqual([])
    // What Undo says moves on the stage for a moment: the count is taken once the stage draws one frame at a time again.
    await expect.poll(() => callsAtRest(page)).toBe(exact)
    expect(errors).toEqual([])
  })

  test('a turn of the camera makes no wire anew; far out a wire keeps a width on the screen; a face in front of an edge hides it', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=3d')
    await drawShapes(page)
    await page.keyboard.press('Shift+T')
    await expect.poll(async () => (await wired(page)).length).toBe(Object.keys(WIRED).length)
    await callsAtRest(page)
    const made = await wiresWorn(page)
    // Solid lines that read the depth of the stage, as wide as the line of their shape.
    expect(Object.values(made).map((wire) => [wire.depthTest, wire.seeThrough])).toEqual(Object.keys(WIRED).map(() => [true, false]))
    const near = made['node:n_box'].wide

    await page.evaluate(() => window.__app.bridge.camera.orbitBy(40, -15, { animate: false }))
    await callsAtRest(page)
    await page.evaluate(() => window.__app.bridge.camera.zoomBy(0.12, { animate: false }))
    await callsAtRest(page)
    const turned = await wiresWorn(page)
    expect(Object.fromEntries(Object.entries(turned).map(([id, wire]) => [id, wire.geometry]))).toEqual(Object.fromEntries(Object.entries(made).map(([id, wire]) => [id, wire.geometry])))
    expect(turned['node:n_box'].wide).toBeGreaterThan(near)

    // With the depth of the stage taken from the wires the edges behind the faces come out: the picture changes, and comes back.
    await page.evaluate(() => window.__app.bridge.camera.fit('all', { animate: false }))
    await callsAtRest(page)
    const stage = page.locator('canvas').first()
    const asDrawn = await pictureAtRest(page, stage)
    const readDepth = (read: boolean) =>
      page.evaluate(
        ({ name, read }) => {
          window.__app.bridge.root.scene.traverse((object: { name: string; material: { depthTest: boolean } }) => {
            if (object.name === name) object.material.depthTest = read
          })
          window.__app.bridge.root.invalidate()
        },
        { name: WIRE, read },
      )
    await readDepth(false)
    expect((await pictureAtRest(page, stage)).equals(asDrawn)).toBe(false)
    await readDepth(true)
    expect((await pictureAtRest(page, stage)).equals(asDrawn)).toBe(true)
    expect(errors).toEqual([])
  })
})
