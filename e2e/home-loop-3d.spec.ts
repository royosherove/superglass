import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, homeLoopHeights, nodeCount, openApp, ui, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'
import { shapeMenu } from './shape-menu.ts'

/**
 * Loops in the 3D view: "Add a loop" between two selected shapes, from the right-click menu and by its key, also
 * between shapes on two layers; and a click on a loop, on its arch or on its line on the floor, picks it. What is
 * read is what the stage draws and which loop is picked.
 */

const LOOPS = ['h_checks', 'h_ci', 'h_review', 'h_ticket', 'h_approver']

/** How many loops the stage draws, once the count stands still. */
async function drawn(page: Page, loops: number): Promise<void> {
  await expect.poll(() => homeLoopCount(page)).toBe(loops)
  await viewAtRest(page)
  expect(await homeLoopCount(page)).toBe(loops)
}
const picked = (page: Page, id: string | null) => expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(id)
const pickedNow = (page: Page) => ui<string | null>(page, 'pickedHomeLoopId')
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)
/** The ids of the loops that the stage draws, by the table of the group of all loops, once it draws one. */
async function loopIds(page: Page): Promise<string[]> {
  await expect.poll(() => homeLoopCount(page)).toBeGreaterThan(0)
  return page.evaluate(() => {
    const all = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): { userData: { homeLoopsDrawn?: Map<string, unknown> } } | undefined }).getObjectByName('home-loops')
    return [...(all?.userData.homeLoopsDrawn?.keys() ?? [])]
  })
}
const statusLine = (page: Page) => page.locator('.chrome-status__hint')
const deleteKey = process.platform === 'darwin' ? '⌫' : 'Backspace'

interface Spot {
  x: number
  y: number
  z: number
  clone(): Spot
  set(x: number, y: number, z: number): Spot
  project(camera: unknown): Spot
}

/** A place inside the body of a shape, on the page, as the 3D view shows it. */
const shapeOnStage = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const shape = (bridge.root!.scene as unknown as { getObjectByName(name: string): { getWorldPosition(into: Spot): Spot } | undefined }).getObjectByName(`node:${nodeId}`)
    if (!shape) return null
    const at = shape.getWorldPosition((camera.position as unknown as Spot).clone())
    at.y += 10
    const v = at.project(camera)
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, id)

async function onShape(page: Page, id: string): Promise<{ x: number; y: number }> {
  const at = await shapeOnStage(page, id)
  expect(at, id).not.toBeNull()
  return at!
}

/** Selects two shapes by real clicks, the second with Shift held. */
async function selectTwo(page: Page, first: string, second: string): Promise<void> {
  const [one, other] = [await onShape(page, first), await onShape(page, second)]
  await page.mouse.click(one.x, one.y)
  await page.keyboard.down('Shift')
  await page.mouse.click(other.x, other.y)
  await page.keyboard.up('Shift')
  await expect.poll(() => selected(page)).toEqual([first, second])
}

/** The top of the arch of a drawn loop, on the page. */
async function onArch(page: Page, id: string): Promise<{ x: number; y: number }> {
  const heights = await homeLoopHeights(page, id)
  expect(heights, id).not.toBeNull()
  expect(heights!.highest).toBeGreaterThan(heights!.lowest + 20)
  return heights!.highestOnPage
}

interface DashedLines {
  userData: { homeLoopsDrawn?: Map<string, { sheaf: string; firstShadow: number; shadows: number }> }
  getObjectByName(name: string): { geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } } } | undefined
}

/**
 * A place on the floor on the dashed curve of a drawn loop, on the page: the middle of its middle piece there;
 * with `aside`, moved by this many units of the drawing out of the ring that the curve is a half of, away from
 * the arch.
 */
async function onFloor(page: Page, id: string, aside = 0): Promise<{ x: number; y: number }> {
  const at = await page.evaluate(
    ({ loopId, aside }) => {
      const { bridge } = window.__app
      const loops = (bridge.root!.scene as unknown as { getObjectByName(name: string): DashedLines | undefined }).getObjectByName('home-loops')
      const stands = loops?.userData.homeLoopsDrawn?.get(loopId)
      const line = stands && loops?.getObjectByName(`home-loop-shadows:${stands.sheaf}`)
      if (!stands || !line || stands.shadows === 0) return null
      // A piece is six numbers: where it begins and where it ends. The curve runs on the floor from the side of the home to the side of the end; a name cuts it into stretches.
      const all = line.geometry.attributes.instanceStart.data.array
      const floor = all[stands.firstShadow * 6 + 1]
      const lying: number[][] = []
      for (let piece = stands.firstShadow; piece < stands.firstShadow + stands.shadows; piece++) {
        const [x, y, z, endX, endY, endZ] = all.slice(piece * 6, piece * 6 + 6)
        if (y === floor && endY === floor) lying.push([x, z, endX, endZ])
      }
      const [fromX, fromZ, toX, toZ] = lying[Math.floor(lying.length / 2)]
      const [onX, onZ] = [(fromX + toX) / 2, (fromZ + toZ) / 2]
      // The middle of all its points lies inside the ring: the way from there to the curve leads out of it.
      const insideX = lying.reduce((sum, [x]) => sum + x, 0) / lying.length
      const insideZ = lying.reduce((sum, [, z]) => sum + z, 0) / lying.length
      const out = aside / Math.hypot(onX - insideX, onZ - insideZ)
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const v = (camera.position as unknown as Spot).clone().set(onX + (onX - insideX) * out, floor, onZ + (onZ - insideZ) * out).project(camera)
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    },
    { loopId: id, aside },
  )
  expect(at, id).not.toBeNull()
  return at!
}

const addALoopRow = (page: Page) => shapeMenu(page).getByRole('menuitem').filter({ hasText: 'Add a loop' })
/** The chord of "Add a loop", as the app's own list of commands holds it. */
const chordOfAddALoop = (page: Page) =>
  page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === 'insert.homeLoop')!.keys![0])

async function open(page: Page, sample: string, loops: number): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, `sample=${sample}&mode=3d`)
  await viewAtRest(page)
  await drawn(page, loops)
}

test('in the 3D view two shapes selected with Shift and a click, a right click on one of them, Add a loop: the loop is drawn and picked, and Backspace takes it back; the key does the same', async ({ page }) => {
  await open(page, 'tiny', 0)

  await test.step('the menu of the two has the row, and a press on it lays the loop: picked, named by the status line, nothing selected', async () => {
    await selectTwo(page, 'n_a', 'n_b')
    const at = await onShape(page, 'n_b')
    await page.mouse.click(at.x, at.y, { button: 'right' })
    await expect(shapeMenu(page)).toBeVisible()
    await expect(addALoopRow(page)).toBeEnabled()
    await addALoopRow(page).click()
    await drawn(page, 1)
    await picked(page, (await loopIds(page))[0])
    expect(await selected(page)).toEqual([])
    await expect(statusLine(page)).toHaveText(`Loop from "Client" to "Route". Press ${deleteKey} to remove it.`)
  })

  await test.step('Backspace takes the loop back and keeps the shapes', async () => {
    await page.keyboard.press('Backspace')
    await drawn(page, 0)
    expect(await nodeCount(page)).toBe(3)
  })

  await test.step('the key lays the loop again, picked, and one Undo takes it away', async () => {
    await selectTwo(page, 'n_a', 'n_b')
    await pressChord(page, await chordOfAddALoop(page), 'windows')
    await drawn(page, 1)
    await picked(page, (await loopIds(page))[0])
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 0)
  })
})

test('in the 3D view a click on the arch of a loop picks it, a click on its line on the floor picks it, a click beside both picks nothing, and Delete removes the picked loop and keeps its shapes', async ({ page }) => {
  await open(page, 'loops-nested', LOOPS.length)
  const shapes = await nodeCount(page)

  await test.step('a click on the top of its arch picks the loop, and Escape lets it go', async () => {
    const arch = await onArch(page, 'h_review')
    await page.mouse.click(arch.x, arch.y)
    await picked(page, 'h_review')
    await page.keyboard.press('Escape')
    await picked(page, null)
  })

  await test.step('a click on its line on the floor picks it, a click beside that line picks nothing, and a click on empty space lets it go', async () => {
    // The loop to the south-east lies alone and in the open: its dashed line runs under no shape and beside no other loop.
    const floor = await onFloor(page, 'h_approver')
    await page.mouse.click(floor.x, floor.y)
    await picked(page, 'h_approver')
    // On the floor beside the curve, out of its ring and further off than the reach of a click, there is nothing of the loop: no arch stands between that place and the eye.
    const beside = await onFloor(page, 'h_approver', 60)
    expect(Math.hypot(beside.x - floor.x, beside.y - floor.y)).toBeGreaterThan(20)
    await page.mouse.click(beside.x, beside.y)
    await picked(page, null)
    await page.mouse.click(floor.x, floor.y)
    await picked(page, 'h_approver')
    // Over the highest arch of the five there is nothing but the background.
    const tops = await Promise.all(LOOPS.map((id) => onArch(page, id)))
    const highest = tops.reduce((top, one) => (one.y < top.y ? one : top))
    await page.mouse.click(highest.x, highest.y - 40)
    await picked(page, null)
    await viewAtRest(page)
    expect(await pickedNow(page)).toBeNull()
  })

  await test.step('Delete removes the picked loop and keeps its shapes, and Undo brings it back', async () => {
    const arch = await onArch(page, 'h_review')
    await page.mouse.click(arch.x, arch.y)
    await picked(page, 'h_review')
    await page.keyboard.press('Delete')
    await drawn(page, LOOPS.length - 1)
    expect(await nodeCount(page)).toBe(shapes)
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, LOOPS.length)
  })
})

test('in the 3D view a loop is made between two shapes on two layers', async ({ page }) => {
  await open(page, 'kitchen', 0)
  await selectTwo(page, 'n_diamond', 'n_up1')
  await pressChord(page, await chordOfAddALoop(page), 'windows')
  await drawn(page, 1)
  await picked(page, (await loopIds(page))[0])
})
