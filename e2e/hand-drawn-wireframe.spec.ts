import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { chooseSet, WIREFRAME_COMMAND, WIREFRAME_SWITCHED, WIREFRAME_TITLE } from '../src/commands/defs/wireframeWords.ts'
import { WIREFRAME_WASH } from '../src/freehand/wireframe.ts'
import { appIsUp, openApp, viewAtRest } from './helpers.ts'

/**
 * “Wireframe in 3D” in the list of commands: a switch of the page. Under the icon set whose lines are drawn by
 * hand it thins the fill of the plain shapes in the 3D view to a wash, so that the pen edges behind them show;
 * under another set its row is greyed with its reason; a reload switches it off.
 */

/** The icon set whose lines are drawn by hand. */
const SET = 'hand-drawn'
/** The name that the wire by hand of a shape has on the stage (src/scene/nodes/wireLine.ts). */
const WIRE = 'wire-by-hand'
/** The kinds that wear a wire in the 3D view. */
const WIRED = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder']
/** Two that wear none. */
const AS_EVER = ['person', 'zone']
const SHAPES = [...WIRED, ...AS_EVER].map((kind, at) => ({ id: `n_${kind}`, kind, x: (at % 4) * 280, z: Math.floor(at / 4) * 240, label: `Bay ${at}` }))

/** A new drawing of those shapes under a set, with the whole of it in view. */
const drawShapes = (page: Page, set: string): Promise<void> =>
  page.evaluate(
    ({ shapes, set }) => {
      const store = window.__app.useDoc.getState()
      store.newDocument('Bays')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      for (const shape of shapes) store.addNode({ layerId, ...shape })
      store.setShapeTheme(set)
      window.__app.bridge.camera.fit('all', { animate: false })
    },
    { shapes: SHAPES, set },
  )

/** The name of a set as the page says it. */
const nameOfSet = (page: Page, set: string): Promise<string> =>
  page.evaluate((id) => (window.__app.art.shapeThemes() as Array<{ id: string; name: string }>).find((one) => one.id === id)!.name, set)

/** How one material is painted: blended or not, how strong, and whether it writes the depth of the stage. */
type Painted = [blended: boolean, opacity: number, writesDepth: boolean]

/** Every material of every shape on the stage as it is painted, by the shape and in the order of its pieces. */
const materials = (page: Page): Promise<Record<string, Array<[piece: string, ...Painted]>>> =>
  page.evaluate(() => {
    type Material = { transparent: boolean; opacity: number; depthWrite: boolean }
    type Piece = { name: string; type: string; material?: Material | Material[]; traverse(visit: (piece: Piece) => void): void }
    const table: Record<string, Array<[string, boolean, number, boolean]>> = {}
    window.__app.bridge.root.scene.traverse((shape: Piece) => {
      if (!shape.name.startsWith('node:')) return
      const rows: Array<[string, boolean, number, boolean]> = []
      shape.traverse((piece) => {
        const { material } = piece
        if (material && !Array.isArray(material)) rows.push([piece.name || piece.type, material.transparent, material.opacity, material.depthWrite])
      })
      table[shape.name.slice('node:'.length)] = rows
    })
    return table
  })

/** The fill of each shape, which is the first material of its body, and its wire where it wears one. */
async function fillsAndWires(page: Page): Promise<{ fills: Record<string, Painted>; wires: Record<string, Painted> }> {
  const fills: Record<string, Painted> = {}
  const wires: Record<string, Painted> = {}
  for (const [id, rows] of Object.entries(await materials(page))) {
    const [, ...fill] = rows[0]
    fills[id] = fill
    const wire = rows.find(([piece]) => piece === WIRE)
    if (wire) wires[id] = [wire[1], wire[2], wire[3]]
  }
  return { fills, wires }
}

const ids = (kinds: readonly string[]): string[] => kinds.map((kind) => `n_${kind}`)
const each = (kinds: readonly string[], painted: Painted): Record<string, Painted> => Object.fromEntries(ids(kinds).map((id) => [id, painted]))
const SOLID: Painted = [false, 1, true]
const WASH: Painted = [true, WIREFRAME_WASH, false]

/**
 * The draw calls of a whole frame at rest, as e2e/hand-drawn-3d.spec.ts takes them: once three frames in a row
 * agree, with the passes of a frame counted together.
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

/** Opens the list of commands, types the name of the command and gives its row, which leads. */
async function leadingRow(page: Page): Promise<Locator> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(WIREFRAME_TITLE.toLowerCase())
  const row = page.locator(`.palette__row[data-command="${WIREFRAME_COMMAND}"]`)
  await expect(row).toHaveAttribute('aria-selected', 'true')
  return row
}
/** The tick of a row of the list. */
const tick = (row: Locator): Locator => row.locator('.palette__lead svg')

/** The drawing of this file under the set by hand, in the 3D view, with its shapes arrived and the view at rest. */
async function byHandIn3d(page: Page): Promise<void> {
  await drawShapes(page, SET)
  await page.waitForTimeout(1500)
  await viewAtRest(page)
  await expect.poll(async () => Object.keys((await fillsAndWires(page)).wires).sort()).toEqual(ids(WIRED).sort())
}

test('under the set by hand the row turns the fills of the wired shapes to a wash with their wires whole, and turned again leaves every material as it was', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await byHandIn3d(page)
  const before = await materials(page)
  expect((await fillsAndWires(page)).fills).toMatchObject(each(WIRED, SOLID))
  const solidCalls = await callsAtRest(page)

  const row = await leadingRow(page)
  await expect(row).not.toHaveAttribute('aria-disabled', 'true')
  await expect(tick(row)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(page.getByText(WIREFRAME_SWITCHED.on)).toBeVisible()
  await expect.poll(async () => (await fillsAndWires(page)).fills).toMatchObject(each(WIRED, WASH))
  const on = await materials(page)
  expect((await fillsAndWires(page)).wires).toEqual(each(WIRED, SOLID))
  // A shape with no wire is painted as before, to every material of it.
  for (const id of ids(AS_EVER)) expect(on[id], id).toEqual(before[id])
  // A see-through body throws no shadow: a frame at rest draws no more than the solid one, and may draw less.
  expect(await callsAtRest(page)).toBeLessThanOrEqual(solidCalls)

  const ticked = await leadingRow(page)
  await expect(tick(ticked)).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(page.getByText(WIREFRAME_SWITCHED.off)).toBeVisible()
  await expect(page.getByText(WIREFRAME_SWITCHED.on)).toHaveCount(0)
  await expect.poll(() => materials(page)).toEqual(before)
  await expect.poll(() => callsAtRest(page)).toBe(solidCalls)
  expect(errors).toEqual([])
})

test('under another icon set the row is greyed, names the set to choose, and turns nothing', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  const other = await page.evaluate(() => window.__app.useDoc.getState().doc.settings.shapeTheme as string)
  expect(other).not.toBe(SET)
  await drawShapes(page, other)
  await page.waitForTimeout(1500)
  await viewAtRest(page)
  const before = await materials(page)

  const row = await leadingRow(page)
  await expect(row).toHaveAttribute('aria-disabled', 'true')
  await expect(row).toContainText(chooseSet(await nameOfSet(page, SET)))
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.getByText(WIREFRAME_SWITCHED.on)).toHaveCount(0)
  expect(await materials(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('a reload switches the wireframe off: the same drawing under the set by hand is solid again and the row has no tick', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await byHandIn3d(page)
  await leadingRow(page)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await fillsAndWires(page)).fills).toMatchObject(each(WIRED, WASH))

  await page.reload()
  await appIsUp(page)
  await byHandIn3d(page)
  expect((await fillsAndWires(page)).fills).toMatchObject(each(WIRED, SOLID))
  const row = await leadingRow(page)
  await expect(row).not.toHaveAttribute('aria-disabled', 'true')
  await expect(tick(row)).toHaveCount(0)
  expect(errors).toEqual([])
})

/** The ink of the name that lies on the face of a shape, as its text on the stage has it. */
const inkOfName = (page: Page, id: string): Promise<string | undefined> =>
  page.evaluate((shapeId) => {
    type Piece = { name: string; text?: string; color?: unknown; traverse(visit: (piece: Piece) => void): void }
    const label = window.__app.useDoc.getState().doc.nodes[shapeId].label
    let ink: string | undefined
    window.__app.bridge.root.scene.traverse((shape: Piece) => {
      if (shape.name !== `node:${shapeId}`) return
      shape.traverse((piece) => {
        if (piece.text === label && typeof piece.color === 'string') ink = piece.color
      })
    })
    return ink
  }, id)

test('in the wireframe the name on a dark shape takes the dark ink that reads on the white canvas, and turned again it is light as before', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    store.newDocument('Ledger')
    const layerId = window.__app.useDoc.getState().doc.layers[0].id
    store.addNode({ id: 'n_dark', layerId, kind: 'box', x: 0, z: 0, label: 'Ledger', style: { fill: '#1f2a44' } })
    store.addNode({ id: 'n_light', layerId, kind: 'box', x: 280, z: 0, label: 'Intake', style: { fill: '#f4e3a1' } })
    store.apply((d: { settings: { background: string } }) => void (d.settings.background = '#ffffff'))
    store.setShapeTheme('hand-drawn')
    window.__app.bridge.camera.fit('all', { animate: false })
  })
  await viewAtRest(page)
  await expect.poll(async () => Object.keys((await fillsAndWires(page)).wires).sort()).toEqual(['n_dark', 'n_light'])
  // On a light fill the name is already the dark ink, which is the ink of a white canvas.
  const inks = async (): Promise<{ dark?: string; light?: string }> => ({ dark: await inkOfName(page, 'n_dark'), light: await inkOfName(page, 'n_light') })
  await expect.poll(async () => typeof (await inks()).light).toBe('string')
  const solid = await inks()
  expect(solid.dark).not.toBe(solid.light)

  await leadingRow(page)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await fillsAndWires(page)).fills).toEqual({ n_dark: WASH, n_light: WASH })
  await expect.poll(inks).toEqual({ dark: solid.light, light: solid.light })

  await leadingRow(page)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await fillsAndWires(page)).fills).toEqual({ n_dark: SOLID, n_light: SOLID })
  await expect.poll(inks).toEqual(solid)
  expect(errors).toEqual([])
})
