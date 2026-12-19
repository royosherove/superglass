import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { pressChord, tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'
import { nameAtRest } from './layerNameOnStage.ts'

/**
 * Sizing the sheet of the layer in hand in the 3D view by a drag of one of its sides, with a real pointer on
 * "Layered system": bottom to top Data, Services and Experience. A drag of the name moves the layer
 * (e2e/layer-move.spec.ts).
 */

const EXAMPLE = 'sample=layered-system&mode=3d'
const INTERFACES: ReadonlyArray<{ name: string; query: string; platform: Platform }> = [
  { name: 'the classic UI, with the keys of Windows', query: EXAMPLE, platform: 'windows' },
  { name: 'the simple UI, with the keys of a Mac', query: `${EXAMPLE}&shell=lean`, platform: 'mac' },
]
const WHILE_SIZED = /Drag to size this sheet; Esc puts it back\./
const AUTOMATIC_SIZE = 'Automatic size'
const TWO_WAY_ARROW = /^(ew|ns|nesw|nwse)-resize$/

type Side = 'minX' | 'maxX' | 'minZ' | 'maxZ'
interface Box {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** What the drawing and the stores know: the size that Services keeps, where its shapes reach, Undo, the unsaved mark and the gesture. */
const drawn = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { doc, past, dirty } = useDoc.getState()
    const layer = doc.layers.find((l: { name: string }) => l.name === 'Services')
    const shapes = (Object.values(doc.nodes) as Array<{ id: string; layerId: string; position: { x: number; z: number }; size: { width: number; depth: number } }>).filter((shape) => shape.layerId === layer.id)
    return {
      kept: [layer.sheetX ?? null, layer.sheetZ ?? null, layer.sheetWidth ?? null, layer.sheetDepth ?? null] as Array<number | null>,
      shapes: {
        minX: Math.min(...shapes.map((shape) => shape.position.x - shape.size.width / 2)),
        maxX: Math.max(...shapes.map((shape) => shape.position.x + shape.size.width / 2)),
        minZ: Math.min(...shapes.map((shape) => shape.position.z - shape.size.depth / 2)),
        maxZ: Math.max(...shapes.map((shape) => shape.position.z + shape.size.depth / 2)),
      },
      furthest: shapes.reduce((far, shape) => (shape.position.x + shape.size.width / 2 > far.position.x + far.size.width / 2 ? shape : far)).id,
      inHand: doc.layers.find((l: { id: string }) => l.id === useUI.getState().activeLayerId)?.name as string | undefined,
      undo: past.length as number,
      unsaved: dirty as boolean,
      drawing: JSON.stringify(doc),
      gesture: useUI.getState().gesture as string | null,
      grid: doc.settings.gridSize as number,
    }
  })

/** The sheet of Services as the stage has drawn it: its box, its height, the side that is drawn wide and how far that side stands inside its place. */
const sheet = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const id = useDoc.getState().doc.layers.find((l: { name: string }) => l.name === 'Services').id
    const found: Array<Box & { y: number; wide: Side | null; gives: number }> = []
    // oxlint-disable-next-line typescript/no-explicit-any
    bridge.root.scene.traverse((o: any) => {
      if (o.name !== 'layer-sheet' || o.userData.layerId !== id) return
      const fill = o.getObjectByName('sheet-fill')
      const middle = fill.getWorldPosition(fill.position.clone())
      const wide = o.getObjectByName('sheet-side')
      found.push({
        minX: middle.x - fill.scale.x / 2,
        maxX: middle.x + fill.scale.x / 2,
        minZ: middle.z - fill.scale.y / 2,
        maxZ: middle.z + fill.scale.y / 2,
        y: middle.y,
        wide: wide?.userData.side ?? null,
        gives: wide ? Math.hypot(wide.position.x, wide.position.z) : 0,
      })
    })
    return found[0]
  })

/** The middle of a side of that sheet, or the place so many units out from it, on the plane of the sheet. */
function onSide(of: Box & { y: number }, side: Side, out = 0): { x: number; y: number; z: number } {
  const x = side === 'minX' ? of.minX - out : side === 'maxX' ? of.maxX + out : (of.minX + of.maxX) / 2
  const z = side === 'minZ' ? of.minZ - out : side === 'maxZ' ? of.maxZ + out : (of.minZ + of.maxZ) / 2
  return { x, y: of.y, z }
}

/** Where a place of the stage is on the page. */
const toPage = (page: Page, at: { x: number; y: number; z: number }): Promise<{ x: number; y: number }> =>
  page.evaluate(({ x, y, z }) => {
    const { camera, gl } = window.__app.bridge.root
    camera.updateMatrixWorld()
    const box = gl.domElement.getBoundingClientRect()
    const seen = camera.position.clone().set(x, y, z).project(camera)
    return { x: box.left + ((seen.x + 1) / 2) * box.width, y: box.top + ((1 - seen.y) / 2) * box.height }
  }, at)

/** The cursor that the stage shows. */
const cursor = (page: Page): Promise<string> => page.evaluate(() => getComputedStyle(window.__app.bridge.root.gl.domElement).cursor)

/** Where the camera stands and looks. */
const view = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.bridge.camera.getPose()))

/** Takes Services in hand by a click on its name. */
async function takeInHand(page: Page): Promise<void> {
  const name = await nameAtRest(page, 'Services')
  await page.mouse.move(name.x - 4, name.y, { steps: 2 })
  await page.mouse.click(name.x, name.y)
  await expect.poll(async () => (await drawn(page)).inHand, { message: 'Services is the layer in hand' }).toBe('Services')
  await viewAtRest(page)
}

/** Brings the pointer onto the middle of a side of the sheet as it is drawn now, and returns where on the page that is. */
async function toSide(page: Page, side: Side): Promise<{ x: number; y: number }> {
  const at = await toPage(page, onSide(await sheet(page), side))
  await page.mouse.move(at.x - 3, at.y - 3, { steps: 2 })
  await page.mouse.move(at.x, at.y, { steps: 2 })
  await expect.poll(async () => (await sheet(page)).wide, { message: `the side ${side} is drawn wide under the pointer` }).toBe(side)
  return at
}

/** Presses on a side and carries it to the place so many units out from where it stood (inward where negative); the button stays down. */
async function carrySide(page: Page, side: Side, out: number): Promise<void> {
  const stood = await sheet(page)
  const at = await toSide(page, side)
  const to = await toPage(page, onSide(stood, side, out))
  await page.mouse.down()
  await page.mouse.move((at.x + to.x) / 2, (at.y + to.y) / 2, { steps: 2 })
  await page.mouse.move(to.x, to.y, { steps: 2 })
}

/** Opens the menu of Services by the other button on its name. */
async function openLayerMenu(page: Page) {
  const name = await nameAtRest(page, 'Services')
  await page.mouse.move(name.x - 4, name.y, { steps: 3 })
  await page.mouse.move(name.x, name.y, { steps: 2 })
  await page.waitForTimeout(200)
  await page.mouse.down({ button: 'right' })
  await page.waitForTimeout(90)
  await page.mouse.up({ button: 'right' })
  const menu = page.getByRole('menu', { name: 'Layer menu' })
  await expect(menu.getByRole('menuitem').first()).toBeVisible()
  return menu
}

for (const { name, query, platform } of INTERFACES) {
  test(`a drag of a side of the sheet in hand sizes it in steps of the grid, stops at its shapes, is put back by Escape and is one step of Undo; the menu takes the size away (${name})`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, query)
    await takeInHand(page)
    const before = await drawn(page)
    const stood = await sheet(page)
    expect(before.kept, 'no size is kept yet').toEqual([null, null, null, null])
    const menu = await openLayerMenu(page)
    await expect(menu.getByRole('menuitem', { name: AUTOMATIC_SIZE })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)

    // Near a side: the two-way arrow, and the side is drawn wide. Away from it: neither.
    await toSide(page, 'maxX')
    await expect.poll(() => cursor(page), { message: 'the pointer is a two-way arrow on the side' }).toMatch(TWO_WAY_ARROW)

    // Out: three steps of the grid and a little. The layer keeps the four numbers of its sheet, the side on the grid.
    const { grid } = before
    await carrySide(page, 'maxX', 3 * grid + 4)
    const wider = [(stood.minX + stood.maxX + 3 * grid) / 2, (stood.minZ + stood.maxZ) / 2, stood.maxX - stood.minX + 3 * grid, stood.maxZ - stood.minZ]
    await expect.poll(async () => (await drawn(page)).kept, { message: 'the side has gone three steps out' }).toEqual(wider)
    expect((await drawn(page)).gesture).toBe('layerSize')
    await expect(page.getByText(WHILE_SIZED).first()).toBeVisible()
    await page.mouse.up()
    await expect.poll(async () => (({ undo, gesture }) => [undo, gesture])(await drawn(page)), { message: 'one step of Undo' }).toEqual([before.undo + 1, null])
    await expect(page.getByText(WHILE_SIZED)).toHaveCount(0)
    await expect.poll(async () => Math.round((await sheet(page)).maxX), { message: 'the sheet is drawn as it is kept' }).toBe(stood.maxX + 3 * grid)

    // In, far past the shapes: the side stops a step of the grid from them, gives a little, and no shape is outside.
    await carrySide(page, 'maxX', -(stood.maxX - stood.minX))
    const least = Math.ceil((before.shapes.maxX + grid) / grid) * grid
    await expect.poll(async () => Math.round((await sheet(page)).maxX), { message: 'the side stands at its stop' }).toBe(least)
    await expect.poll(async () => (await sheet(page)).gives, { message: 'the side gives under the pull' }).toBeGreaterThan(0)
    await page.mouse.up()
    const atStop = await drawn(page)
    expect([atStop.kept[2], atStop.undo, least >= atStop.shapes.maxX + grid]).toEqual([least - stood.minX, before.undo + 2, true])
    await expect.poll(async () => (await sheet(page)).gives, { message: 'let go, the side stands at its place' }).toBe(0)

    // The shape that stands nearest that side keeps its press: it moves, and no side is taken.
    const shape = await shapeOnPage(page, atStop.furthest)
    await page.mouse.move(shape.x - 3, shape.y, { steps: 2 })
    await page.mouse.move(shape.x, shape.y, { steps: 2 })
    expect((await sheet(page)).wide, 'no side is drawn wide under a pointer on a shape').toBeNull()
    await page.mouse.down()
    await page.mouse.move(shape.x - 20, shape.y, { steps: 2 })
    await page.mouse.move(shape.x - 40, shape.y, { steps: 2 })
    await expect.poll(async () => (await drawn(page)).gesture, { message: 'the press moves the shape' }).toBe('move')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect.poll(async () => (await drawn(page)).drawing === atStop.drawing, { message: 'the shape is put back' }).toBe(true)

    // Escape while the button is down: the drawing to the letter, with nothing for Undo.
    await carrySide(page, 'minZ', 5 * grid)
    await expect.poll(async () => (await drawn(page)).drawing !== atStop.drawing, { message: 'the side has gone out' }).toBe(true)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    const put = await drawn(page)
    expect([put.drawing === atStop.drawing, put.undo, put.gesture]).toEqual([true, atStop.undo, null])

    // The menu of the layer takes the size away where one is kept: the sheet is worked out from its shapes again.
    const again = await openLayerMenu(page)
    await again.getByRole('menuitem', { name: AUTOMATIC_SIZE }).click()
    await expect.poll(async () => (({ kept, undo }) => [...kept, undo])(await drawn(page)), { message: 'no size is kept' }).toEqual([null, null, null, null, before.undo + 3])
    await expect.poll(async () => Math.round((await sheet(page)).maxX), { message: 'the sheet is worked out again' }).toBe(stood.maxX)

    // Undo by its key, step by step, back to the drawing as it was opened.
    await page.mouse.move(8, 8)
    for (let step = 0; step < 3; step++) await pressChord(page, 'Mod+Z', platform)
    await expect.poll(async () => (await drawn(page)).drawing === before.drawing, { message: 'three steps of Undo put the drawing back' }).toBe(true)
    expect(errors).toEqual([])
  })
}

test('in the flat view no side of a sheet takes the pointer', async ({ page }) => {
  const errors = await openApp(page, 'sample=layered-system&mode=2d')
  await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    useUI.getState().setActiveLayer(useDoc.getState().doc.layers.find((l: { name: string }) => l.name === 'Services').id)
  })
  await viewAtRest(page)
  const before = await drawn(page)
  // Where the side would be: the sheet's box is known to the stage though nothing of it is drawn.
  const at = await toPage(page, onSide(await sheet(page), 'maxX'))
  await page.mouse.move(at.x - 3, at.y - 3, { steps: 2 })
  await page.mouse.move(at.x, at.y, { steps: 2 })
  await page.mouse.down()
  await page.mouse.move(at.x + 40, at.y, { steps: 2 })
  await page.mouse.move(at.x + 80, at.y, { steps: 2 })
  expect([(await sheet(page)).wide, TWO_WAY_ARROW.test(await cursor(page)), (await drawn(page)).gesture === 'layerSize']).toEqual([null, false, false])
  await page.mouse.up()
  expect((await drawn(page)).drawing, 'nothing of the drawing has changed').toBe(before.drawing)
  expect(errors).toEqual([])
})

/** Locks Services, or unlocks it, as the lock of its row does. */
const lockServices = (page: Page, locked: boolean): Promise<void> =>
  page.evaluate((to) => {
    const { useDoc } = window.__app
    useDoc.getState().updateLayer(useDoc.getState().doc.layers.find((l: { name: string }) => l.name === 'Services').id, { locked: to })
  }, locked)

test('the sides of the sheet of a locked layer show no arrow and no wider side; a press there sizes nothing and says why', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  await takeInHand(page)
  // The place is one where the side of an unlocked layer answers.
  const at = await toSide(page, 'maxX')
  await lockServices(page, true)
  await expect.poll(async () => [(await sheet(page)).wide, TWO_WAY_ARROW.test(await cursor(page))], { message: 'locked under the pointer: the side is lit no longer' }).toEqual([null, false])
  const before = await drawn(page)
  await page.mouse.move(at.x - 30, at.y - 30, { steps: 2 })
  await page.mouse.move(at.x - 3, at.y - 3, { steps: 2 })
  await page.mouse.move(at.x, at.y, { steps: 2 })
  expect([(await sheet(page)).wide, TWO_WAY_ARROW.test(await cursor(page))], 'near the side again').toEqual([null, false])
  await page.mouse.down()
  await page.mouse.move(at.x + 40, at.y, { steps: 2 })
  await page.mouse.move(at.x + 80, at.y, { steps: 2 })
  expect([(await sheet(page)).wide, TWO_WAY_ARROW.test(await cursor(page)), (await drawn(page)).gesture === 'layerSize']).toEqual([null, false, false])
  await expect(page.getByText(WHILE_SIZED)).toHaveCount(0)
  await expect(page.getByText('“Services” is locked: unlock it to size its sheet').first()).toBeVisible()
  await page.mouse.up()
  expect((await drawn(page)).drawing, 'nothing of the drawing has changed').toBe(before.drawing)

  // Unlocked again, the side answers as before.
  await lockServices(page, false)
  await viewAtRest(page)
  await page.mouse.move(at.x - 30, at.y - 30, { steps: 2 })
  await toSide(page, 'maxX')
  await expect.poll(() => cursor(page), { message: 'the pointer is a two-way arrow on the side' }).toMatch(TWO_WAY_ARROW)
  expect(errors).toEqual([])
})

test('a press well inside the sheet in hand still pans, and with Ctrl held a drag there still draws the selection box', async ({ page }) => {
  await tellPlatform(page, 'windows')
  const errors = await openApp(page, EXAMPLE)
  await takeInHand(page)
  const { grid } = await drawn(page)
  // Room inside the sheet with no shape in it: the side goes twelve steps out.
  await carrySide(page, 'maxX', 12 * grid)
  await page.mouse.up()
  const sized = await drawn(page)
  const wide = await sheet(page)
  const inside = await toPage(page, onSide(wide, 'maxX', -6 * grid))
  const side = await toPage(page, onSide(wide, 'maxX'))
  expect(Math.hypot(inside.x - side.x, inside.y - side.y), 'the place is well clear of the side').toBeGreaterThan(24)

  const stoodAt = await view(page)
  await page.mouse.move(inside.x - 3, inside.y, { steps: 2 })
  await page.mouse.move(inside.x, inside.y, { steps: 2 })
  await expect.poll(() => cursor(page), { message: 'no two-way arrow inside the sheet' }).not.toMatch(TWO_WAY_ARROW)
  await page.mouse.down()
  await page.mouse.move(inside.x + 45, inside.y + 20, { steps: 2 })
  await page.mouse.move(inside.x + 90, inside.y + 40, { steps: 2 })
  await expect.poll(async () => (await drawn(page)).gesture, { message: 'the drag pans' }).toBe('pan')
  await page.mouse.up()
  await viewAtRest(page)
  expect(await view(page), 'the view has moved').not.toBe(stoodAt)
  expect((await drawn(page)).drawing, 'and nothing of the drawing').toBe(sized.drawing)

  // Ctrl and a drag from a side: the selection box, and no side is taken.
  const again = await toSide(page, 'maxX')
  await page.keyboard.down('Control')
  await page.mouse.down()
  await page.mouse.move(again.x - 40, again.y - 30, { steps: 2 })
  await page.mouse.move(again.x - 80, again.y - 60, { steps: 2 })
  await expect.poll(async () => (await drawn(page)).gesture, { message: 'the drag draws the box' }).toBe('marquee')
  await page.mouse.up()
  await page.keyboard.up('Control')
  expect((await drawn(page)).drawing, 'the sheet is as it was').toBe(sized.drawing)
  expect(errors).toEqual([])
})
