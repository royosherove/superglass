import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bringBackSays } from '../src/ui/layersHidden/words.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * A layer that is brought back from the list "Layers hidden here" glides in from the top of the 3D view, and
 * the view makes the least move that shows it. A layer is hidden as an agent hides it: the page takes the list
 * of actions exactly as the server relays it, and no server stands behind these cases. It is brought back by a
 * real pointer on its row.
 */

test.use({ viewport: { width: 1280, height: 800 } })

const REFERENCE = 'sample=agent-platform-2027&mode=3d'
const INTERFACES = [
  { name: 'the advanced UI', query: REFERENCE },
  { name: 'the simple UI', query: `${REFERENCE}&shell=lean` },
] as const
const [PEOPLE, SIGNALS] = ['People and surfaces', 'Signals in']

/** What one drawing of the stage showed: how far over its place each watched shape was drawn, and where on the page the first of them was. */
interface Reading {
  over: number[]
  /** Pixels down from the top edge of the stage: below 0 it is over that edge. */
  pageY: number
  onItsWay: boolean
  /** How many layers were hidden here when the stage drew this. */
  hidden: number
}
type Watching = Window & { layerGlideSeen?: Reading[] }

async function agentSends(page: Page, actions: unknown[]): Promise<void> {
  await page.evaluate((list) => window.__app.remote.applyUiActions(list), actions)
}
const layerId = (page: Page, name: string) => page.evaluate((text) => (window.__app.useDoc.getState().doc.layers as Array<{ id: string; name: string }>).find((l) => l.name === text)!.id, name)
const hiddenHere = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.remote.currentViewState().hiddenHere)
const shapesOn = (page: Page, layer: string) =>
  page.evaluate((layer) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; layerId: string }>).filter((node) => node.layerId === layer).map((node) => node.id), layer)
const keyOf = (page: Page, id: string) => page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === command)!.keys![0], id)
const row = (page: Page, layerName: string) => page.locator('.layers-hidden').getByRole('button', { name: bringBackSays(layerName) })
const onItsWay = (page: Page) => page.evaluate(() => window.__app.layerMotion.active()) as Promise<boolean>
/** Waits for the stage to have drawn every layer at rest, and for the view: states, never a time. */
async function atRest(page: Page): Promise<void> {
  await expect.poll(() => onItsWay(page), { timeout: 30_000 }).toBe(false)
  await viewAtRest(page)
}
const pose = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.bridge.camera.getPose()))
/** How far the camera stands from what it looks at: further is a step back. */
const distance = (page: Page) =>
  page.evaluate(() => {
    const { position, target } = window.__app.bridge.camera.getPose() as { position: number[]; target: number[] }
    return Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2])
  })
/** What a press must leave as it was: the drawing to the letter and the steps of Undo. */
const kept = (page: Page) => page.evaluate(() => ({ drawing: JSON.stringify(window.__app.useDoc.getState().doc), undo: window.__app.useDoc.getState().past.length }))

/** Hides the named layers as an agent does, and waits for the view to rest. Answers their ids. */
async function hide(page: Page, names: string[]): Promise<string[]> {
  const ids = await Promise.all(names.map((name) => layerId(page, name)))
  await agentSends(page, [{ type: 'focusLayers', hide: ids }])
  await expect.poll(async () => (await hiddenHere(page)).sort()).toEqual([...ids].sort())
  await viewAtRest(page)
  return ids
}

/** Takes a reading of these shapes at every drawing of the stage from now on, as the stage has drawn it. */
const watch = (page: Page, ids: string[]) =>
  page.evaluate(
    async ([ids, geometry]) => {
      const { nodeBaseY } = await import(/* @vite-ignore */ geometry)
      const { bridge, layerMotion, useDoc, useUI } = window.__app
      const doc = useDoc.getState().doc
      const rests = ids.map((id) => nodeBaseY(doc, doc.nodes[id]) as number)
      const seen: Reading[] = []
      const { scene } = bridge.root
      const drawn = scene.onAfterRender
      scene.onAfterRender = (...told: unknown[]) => {
        drawn.apply(scene, told)
        const shapes = ids.map((id) => scene.getObjectByName(`node:${id}`))
        const onPage = shapes[0].position.clone().project(bridge.root.camera)
        seen.push({
          over: shapes.map((shape, at) => shape.position.y - rests[at]),
          pageY: ((1 - onPage.y) / 2) * bridge.root.size.height,
          onItsWay: layerMotion.active(),
          hidden: useUI.getState().asideLayerIds.length,
        })
      }
      ;(window as Watching).layerGlideSeen = seen
    },
    [ids, '/src/model/geometry.ts'] as const,
  )
const watched = (page: Page) => page.evaluate(() => (window as Watching).layerGlideSeen ?? [])

/** Whether the body of a shape is whole on the stage as the camera shows it now: every corner of its box inside the canvas. */
const wholeOnStage = (page: Page, id: string) =>
  page.evaluate((id) => {
    const { bridge, useDoc } = window.__app
    const { camera, scene, size } = bridge.root
    const { size: body } = (useDoc.getState().doc.nodes as Record<string, { size: { width: number; depth: number; height: number } }>)[id]
    const at = scene.getObjectByName(`node:${id}`).position
    for (const dx of [-body.width / 2, body.width / 2])
      for (const dz of [-body.depth / 2, body.depth / 2])
        for (const dy of [0, body.height]) {
          const corner = camera.position.clone().set(at.x + dx, at.y + dy, at.z + dz).project(camera)
          const x = ((corner.x + 1) / 2) * size.width
          const y = ((1 - corner.y) / 2) * size.height
          if (x < 0 || x > size.width || y < 0 || y > size.height) return false
        }
    return true
  }, id) as Promise<boolean>

/** Zooms in by the key of the zoom until this shape is no longer whole on the stage: its layer no longer fits the view. */
async function zoomInPast(page: Page, shape: string): Promise<void> {
  const closer = await keyOf(page, 'view.zoomIn')
  for (let press = 0; press < 12 && (await wholeOnStage(page, shape)); press++) {
    await pressChord(page, closer, 'windows')
    await viewAtRest(page)
  }
  expect(await wholeOnStage(page, shape), 'the layer is out of the window before it is hidden').toBe(false)
}

for (const { name, query } of INTERFACES) {
  test(`a layer brought back from the list comes down from the top of the stage: it is gone from the list at once, at the first reading it is over its place, at no later reading higher than before, and at rest it stands where the drawing has it (${name})`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    const [people] = await hide(page, [PEOPLE])
    const [shape] = await shapesOn(page, people)
    const before = await kept(page)
    await watch(page, [shape])

    await row(page, PEOPLE).click()
    expect(await hiddenHere(page), 'gone from the set in the task of the press').toEqual([])
    await expect(page.locator('.layers-hidden')).toHaveCount(0)
    await atRest(page)

    const readings = await watched(page)
    const way = readings.filter((reading) => reading.onItsWay)
    expect(way.length, 'the glide is drawn').toBeGreaterThan(1)
    expect(way[0].over[0], 'over its place at first').toBeGreaterThan(0)
    expect(way[0].pageY, 'over the top edge of the stage at first').toBeLessThan(0)
    for (let at = 1; at < way.length; at++) {
      expect(way[at].over[0], `reading ${at}: no higher than before`).toBeLessThanOrEqual(way[at - 1].over[0])
      expect(way[at].pageY, `reading ${at}: no higher on the page than before`).toBeGreaterThanOrEqual(way[at - 1].pageY)
    }
    expect(readings[readings.length - 1].over[0], 'at rest where the drawing has it').toBe(0)
    expect(await kept(page), 'the drawing and the steps of Undo are as they were').toEqual(before)
    expect(errors).toEqual([])
  })
}

test('the view stays exactly where it is when the layer that comes back fits in it, and backs off no further than needed when it does not: after the glide every shape of the layer is whole on the stage and the view is no closer than before', async ({ page }) => {
  const errors = await openApp(page, REFERENCE)
  await viewAtRest(page)
  const [people] = await hide(page, [PEOPLE])
  const shapes = await shapesOn(page, people)
  const fitted = await pose(page)
  await row(page, PEOPLE).click()
  await atRest(page)
  expect(await pose(page), 'the layer fits: the view is where it was').toBe(fitted)

  await zoomInPast(page, shapes[0])
  await hide(page, [PEOPLE])
  const [close, closeAt] = [await pose(page), await distance(page)]
  await watch(page, [shapes[0]])
  await row(page, PEOPLE).click()
  await atRest(page)
  expect(await pose(page), 'the layer did not fit: the view moved').not.toBe(close)
  const way = (await watched(page)).filter((reading) => reading.onItsWay)
  expect(way.length, 'the glide is drawn beside the move of the view').toBeGreaterThan(1)
  expect(way[0].over[0], 'over its place at first').toBeGreaterThan(0)
  for (const shape of shapes) expect(await wholeOnStage(page, shape), `the shape ${shape} is whole on the stage`).toBe(true)
  expect(await distance(page), 'no closer than before').toBeGreaterThanOrEqual(closeAt - 1e-6)
  expect(errors).toEqual([])
})

test('with less motion asked the layer stands at its place at the first reading, the stage never says it is on its way, and the view is set at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = await openApp(page, REFERENCE)
  await viewAtRest(page)
  const people = await layerId(page, PEOPLE)
  const shapes = await shapesOn(page, people)
  await zoomInPast(page, shapes[0])
  await hide(page, [PEOPLE])
  const close = await pose(page)
  await watch(page, [shapes[0]])

  await row(page, PEOPLE).click()
  const atOnce = await pose(page)
  expect(atOnce, 'the view is set in the task of the press').not.toBe(close)
  await atRest(page)
  expect(await pose(page), 'and stays there').toBe(atOnce)
  const readings = await watched(page)
  expect(readings.length).toBeGreaterThan(0)
  for (const reading of readings) expect([reading.over[0], reading.onItsWay]).toEqual([0, false])
  for (const shape of shapes) expect(await wholeOnStage(page, shape), `the shape ${shape} is whole on the stage`).toBe(true)
  expect(errors).toEqual([])
})

test('in the flat view the layer comes back where it stands, and in the 3D view a second press on the list while a layer glides puts that layer at its end at once', async ({ page }) => {
  const errors = await openApp(page, 'sample=agent-platform-2027&mode=2d')
  await viewAtRest(page)
  const [people] = await hide(page, [PEOPLE])
  const [flat] = await shapesOn(page, people)
  await watch(page, [flat])
  await row(page, PEOPLE).click()
  await expect(page.locator('.layers-hidden')).toHaveCount(0)
  await atRest(page)
  const still = await watched(page)
  expect(still.length).toBeGreaterThan(0)
  for (const reading of still) expect([reading.over[0], reading.onItsWay]).toEqual([0, false])

  await openApp(page, REFERENCE)
  await viewAtRest(page)
  const [first, second] = await hide(page, [PEOPLE, SIGNALS])
  const ids = [(await shapesOn(page, first))[0], (await shapesOn(page, second))[0]]
  await watch(page, ids)
  await row(page, PEOPLE).click()
  await row(page, SIGNALS).click()
  await atRest(page)
  const readings = await watched(page)
  // From the second press on (nothing is hidden any more) the first layer stands at its place in every drawing.
  const after = readings.filter((reading) => reading.hidden === 0)
  expect(after.length).toBeGreaterThan(1)
  for (const reading of after) expect(reading.over[0], 'the layer of the first press is at its end').toBe(0)
  expect(after[0].over[1], 'the layer of the second press sets out by itself').toBeGreaterThan(0)
  expect(readings[readings.length - 1].over).toEqual([0, 0])
  expect(errors).toEqual([])
})
