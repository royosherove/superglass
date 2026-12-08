import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { handle, openApp } from './helpers.ts'
import type { OnPage } from './helpers.ts'

/**
 * The layers above a tall shape make room for it: the layer above moves up by itself to hold the shape's new
 * height, so that the shape never comes out through that layer. It moves as the height is changed, once the
 * shape is taller than a layer usually is, and it moves back to its usual place as the shape is made
 * lower again.
 *
 * Real pointer and keys on the example "Layered system" in 3D: Data, Services (the ground layer) and Experience,
 * 240 apart, every shape 24 to 40 tall. Everything is READ FROM THE SCENE, in one task after every frame the
 * page draws (the document is not asked: a pointer move that arrives between a frame and its reading has already
 * written a taller document): a layer's height is where its sheet's group stands, and a shape's top is the upper
 * face of its body. The rule itself, by number and over generated stacks, is held by src/model/layerRoom.test.ts.
 */

const EXAMPLE = 'sample=layered-system&mode=3d'
/** The page's dev server serves the app's own figures: how far under its layer's height a sheet is drawn, and the rule's clear space. */
const SHEETS = '/src/scene/stage/sheets/solid.ts'
const RULE = '/src/model/layerRoom.ts'

/** What these tests read of the drawing on the page: names, never heights. */
interface Drawing {
  nodes: Record<string, { id: string; label: string }>
  layers: Array<{ id: string; name: string }>
}

/** What a watch notes after a frame. */
interface Reading {
  /** Every layer's height, by its id. */
  layers: Record<string, number>
  /** The foot and the top of the shape in hand. */
  foot: number
  top: number
  /** How far over its own layer a shape of the layer above stands: the same in every frame while it rides with its sheet. */
  rider: number
  onItsWay: boolean
}

/** What these tests read of an object of the scene. */
interface Drawn {
  name: string
  isMesh?: boolean
  children: Drawn[]
  position: { x: number; y: number; z: number }
  scale: { y: number }
  userData: { layerId: string }
  geometry: { attributes: { position: { count: number; getY(index: number): number } } }
  traverse(visit: (object: Drawn) => void): void
  getObjectByName(name: string): Drawn | undefined
}

type Watching = Window & { layerRoomSeen?: Reading[] }

const idOf = (page: Page, label: string) =>
  page.evaluate((label) => Object.values((window.__arch3d.useDoc.getState().doc as Drawing).nodes).find((one) => one.label === label)!.id, label)
const layerId = (page: Page, name: string) =>
  page.evaluate((name) => (window.__arch3d.useDoc.getState().doc as Drawing).layers.find((one) => one.name === name)!.id, name)
const undoSteps = (page: Page) => page.evaluate(() => window.__arch3d.useDoc.getState().past.length) as Promise<number>
/** The clear space the rule keeps over a tall shape, as the model has it. */
const roomAir = (page: Page) => page.evaluate(async (file) => (await import(/* @vite-ignore */ file)).ROOM_AIR as number, RULE)

/**
 * Takes a reading after every frame the page draws, from now on, each in a task of its own after the frame.
 * `tall` is the shape in hand, `rider` a shape of the layer `above` it.
 */
const watch = (page: Page, tall: string, rider: string, above: string) =>
  page.evaluate(
    async ([tall, rider, above, solid]) => {
      const { SHEET_DROP } = await import(/* @vite-ignore */ solid)
      const { bridge, layerMotion } = window.__arch3d
      const scene: Drawn = bridge.root.scene
      const seen: Reading[] = []
      const upperFace = (body: Drawn): number => {
        const points = body.geometry.attributes.position
        let top = -Infinity
        for (let index = 0; index < points.count; index++) top = Math.max(top, points.getY(index))
        return top
      }
      const note = () => {
        const layers: Record<string, number> = {}
        scene.traverse((object) => {
          if (object.name === 'layer-sheet') layers[object.userData.layerId] = object.position.y + SHEET_DROP
        })
        const group = scene.getObjectByName(`node:${tall}`)!
        const body = group.children.find((child) => child.isMesh)!
        seen.push({
          layers,
          foot: group.position.y,
          top: group.position.y + upperFace(body) * group.scale.y,
          rider: scene.getObjectByName(`node:${rider}`)!.position.y - layers[above],
          onItsWay: layerMotion.active(),
        })
      }
      const tick = () => {
        requestAnimationFrame(tick)
        setTimeout(note, 0)
      }
      requestAnimationFrame(tick)
      ;(window as Watching).layerRoomSeen = seen
    },
    [tall, rider, above, SHEETS] as const,
  )

const seenSoFar = (page: Page) => page.evaluate(() => (window as Watching).layerRoomSeen!.length)
const seenFrom = (page: Page, from: number) => page.evaluate((from) => (window as Watching).layerRoomSeen!.slice(from), from)
/** A reading taken after a frame that came after this call. */
async function reading(page: Page): Promise<Reading> {
  const sofar = await seenSoFar(page)
  await page.waitForFunction((sofar) => (window as Watching).layerRoomSeen!.length > sofar + 1, sofar)
  return (await seenFrom(page, -1))[0]
}

/** Where a shape's top is on the page, read from the scene. */
const topOnPage = (page: Page, id: string) =>
  page.evaluate((id) => {
    const { camera, gl, scene } = window.__arch3d.bridge.root
    const group: Drawn = scene.getObjectByName(`node:${id}`)
    const points = group.children.find((child) => child.isMesh)!.geometry.attributes.position
    let top = 0
    for (let index = 0; index < points.count; index++) top = Math.max(top, points.getY(index))
    camera.updateMatrixWorld()
    const p = camera.position.clone().set(group.position.x, group.position.y + top, group.position.z).project(camera)
    const box = gl.domElement.getBoundingClientRect()
    return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
  }, id) as Promise<OnPage>

/** Selects a shape with a click on its top face and waits for the handle of its height. */
async function selectIn3d(page: Page, id: string): Promise<OnPage> {
  const at = await topOnPage(page, id)
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => handle(page, 'height')).not.toBeNull()
  expect(await page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds)).toEqual([id])
  return (await handle(page, 'height'))!
}

/**
 * Presses the handle of the height and takes it up (or down) the page a few pixels a frame, until the shape
 * stands as tall as asked. The button STAYS DOWN. Answers the readings of every frame of the drag.
 */
async function pull(page: Page, from: OnPage, by: number, until: (height: number) => boolean): Promise<Reading[]> {
  const first = await seenSoFar(page)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let y = from.y + by; y > 70 && y < 930; y += by) {
    await page.mouse.move(from.x, y)
    const now = await reading(page)
    if (until(now.top - now.foot)) break
  }
  return seenFrom(page, first)
}

/** Opens the example and watches "API gateway" (on Services), with "Shopper" riding on Experience above it. */
async function watched(page: Page, query: string) {
  const errors = await openApp(page, query)
  const api = await idOf(page, 'API gateway')
  const [data, services, experience] = await Promise.all(['Data', 'Services', 'Experience'].map((name) => layerId(page, name)))
  await watch(page, api, await idOf(page, 'Shopper'), experience)
  const rest = await reading(page)
  return { errors, api, data, services, experience, rest, air: await roomAir(page) }
}

/** In every frame the top of the shape in hand is clear of the layer above, the shapes of that layer ride with it, and nothing glides. */
function expectRoomInEveryFrame(frames: Reading[], above: string, rest: Reading, air: number): void {
  expect(frames.length).toBeGreaterThan(10)
  for (const [index, one] of frames.entries()) {
    expect(one.layers[above] - one.top, `frame ${index}: the space over the top`).toBeGreaterThanOrEqual(air - 0.001)
    expect(one.rider, `frame ${index}: "Shopper" on its sheet`).toBeCloseTo(rest.rider, 3)
    expect(one.onItsWay, `frame ${index}: nothing is on its way`).toBe(false)
  }
}

for (const [app, query] of [
  ['AI factory', EXAMPLE],
  ['Basic', `app=basic&${EXAMPLE}`],
] as const) {
  test(`in ${app}, the layer above rises with a shape dragged taller than the distance, comes back as it is dragged lower, and each drag is one undo step`, async ({ page }) => {
    const { errors, api, data, services, experience, rest, air } = await watched(page, query)
    const steps = await undoSteps(page)

    const up = await pull(page, await selectIn3d(page, api), -3, (height) => height >= 320)
    await page.mouse.up()
    expectRoomInEveryFrame(up, experience, rest, air)
    const risen = up[up.length - 1]
    // It rose, exactly clear of the top, and nothing at or under the shape's own layer moved.
    expect(risen.layers[experience]).toBeGreaterThan(rest.layers[experience] + 50)
    expect(risen.layers[experience]).toBeCloseTo(risen.top + air, 3)
    for (const one of up) {
      expect(one.layers[services]).toBe(rest.layers[services])
      expect(one.layers[data]).toBe(rest.layers[data])
    }
    expect(await undoSteps(page)).toBe(steps + 1)

    await reading(page)
    const down = await pull(page, (await handle(page, 'height'))!, 3, (height) => height <= 150)
    await page.mouse.up()
    expectRoomInEveryFrame(down, experience, rest, air)
    expect(down[down.length - 1].layers[experience]).toBe(rest.layers[experience])
    expect(await undoSteps(page)).toBe(steps + 2)

    // One step back: the shape is tall again and the layer above stands clear of it again.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await reading(page)).layers[experience]).toBeCloseTo(risen.layers[experience], 3)
    expect(await undoSteps(page)).toBe(steps + 1)
    expect(errors).toEqual([])
  })
}

test('Escape during a drag puts the shape and the layer above back, with nothing to undo', async ({ page }) => {
  const { api, experience, rest } = await watched(page, EXAMPLE)
  const steps = await undoSteps(page)
  const held = await pull(page, await selectIn3d(page, api), -3, (height) => height >= 320)
  expect(held[held.length - 1].layers[experience]).toBeGreaterThan(rest.layers[experience])
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await reading(page)).layers[experience]).toBe(rest.layers[experience])
  await page.mouse.up()
  const after = await reading(page)
  expect(after.top - after.foot).toBeCloseTo(rest.top - rest.foot, 3)
  expect(await undoSteps(page)).toBe(steps)
})

test('the field "Height" moves the layer above at once, and back', async ({ page }) => {
  const { api, experience, rest, air } = await watched(page, EXAMPLE)
  await selectIn3d(page, api)
  const field = page.locator('input[aria-label="Height"]')
  await field.fill('500')
  await field.press('Enter')
  await expect.poll(async () => (await reading(page)).top - rest.foot).toBeCloseTo(500, 3)
  const tall = await reading(page)
  expect(tall.layers[experience]).toBeCloseTo(tall.top + air, 3)
  expect(tall.onItsWay).toBe(false)

  await field.fill('28')
  await field.press('Enter')
  await expect.poll(async () => (await reading(page)).layers[experience]).toBe(rest.layers[experience])
})

test('a shape under the ground layer made tall leaves its own layer where it stands and moves every layer above it, the ground layer too', async ({ page }) => {
  const { data, services, experience, rest } = await watched(page, EXAMPLE)
  await selectIn3d(page, await idOf(page, 'Product cache'))
  const field = page.locator('input[aria-label="Height"]')
  await field.fill('300')
  await field.press('Enter')
  await expect.poll(async () => (await reading(page)).layers[services]).toBeGreaterThan(rest.layers[services])
  const after = await reading(page)
  expect(after.layers[data]).toBe(rest.layers[data])
  // Both layers above rose by the same: the distance between them is the drawing's own.
  expect(after.layers[experience] - after.layers[services]).toBeCloseTo(rest.layers[experience] - rest.layers[services], 3)
  expect(after.rider).toBeCloseTo(rest.rider, 3)

  await field.fill('24')
  await field.press('Enter')
  await expect.poll(async () => (await reading(page)).layers[services]).toBe(rest.layers[services])
})
