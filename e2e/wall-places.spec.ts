import { expect, test } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import type { Object3D } from 'three'
import { edgeCount, handle, openApp, viewAtRest } from './helpers.ts'
import { tellPlatform } from './keys.ts'
import { RENDER_ORDER } from '../src/scene/interaction/view/screen.ts'

/**
 * The nine places of a wall while a connector's end is carried over it (ARCHITECTURE.md 4.14): real drags with a
 * real pointer on a drawing of this file's own. "Hangar" is a box 200 wide, 120 deep and 120 high at the middle of
 * the stage, "Tank" a round shape 90 high beside it, "Cart" and "Stool" two low boxes before them.
 */

interface Spot {
  x: number
  y: number
}

interface End {
  nodeId: string
  side: string
  offset?: number
  rise?: number
}

interface Yard {
  hangar: string
  tank: string
  cart: string
  stool: string
}

const HANGAR = { width: 200, depth: 120, height: 120 }
const TANK = { width: 110, depth: 110, height: 90 }

test.use({ viewport: { width: 1280, height: 800 } })

/** The grounds of a drawing that the marks are seen on: "Blueprint" and "Paper" of the app's own list. */
const GROUNDS = { dark: '#0f2440', light: '#f3f5f9' } as const

async function lay(page: Page, ground: string): Promise<Yard> {
  return page.evaluate(
    ([hangarSize, tankSize, background]) => {
      const { useDoc, runCommand } = window.__app
      useDoc.getState().newDocument('Wall places')
      useDoc.getState().updateSettings({ background })
      const { doc, addNode } = useDoc.getState()
      const layerId = doc.layers[0].id
      const hangar = addNode({ kind: 'box', layerId, label: 'Hangar', x: 0, z: 0, size: hangarSize })
      const tank = addNode({ kind: 'cylinder', layerId, label: 'Tank', x: -300, z: 0, size: tankSize })
      const cart = addNode({ kind: 'box', layerId, label: 'Cart', x: -200, z: 280 })
      const stool = addNode({ kind: 'box', layerId, label: 'Stool', x: 260, z: 280 })
      runCommand('view.fit')
      return { hangar, tank, cart, stool }
    },
    [HANGAR, TANK, ground] as const,
  )
}

/** Where a point of a shape's box is on the page: `x` and `z` from its middle on the plan, `y` over its sheet. */
const seen = (page: Page, id: string, x: number, y: number, z: number): Promise<Spot> =>
  page.evaluate(
    ([nodeId, x, y, z]) => {
      const { useDoc, bridge } = window.__app
      const doc = useDoc.getState().doc
      const node = doc.nodes[nodeId]
      const sheet = doc.layers.find((layer: { id: string }) => layer.id === node.layerId)?.elevation ?? 0
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const box = bridge.root!.gl.domElement.getBoundingClientRect()
      const p = camera.position.clone().set(node.position.x + x, sheet + y, node.position.z + z).project(camera)
      return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    },
    [id, x, y, z] as const,
  )

/** Where the meshes that are drawn at this moment with a render order are seen on the page. */
const drawnWith = (page: Page, order: number): Promise<Spot[]> =>
  page.evaluate((order) => {
    const root = window.__app.bridge.root!
    const box = root.gl.domElement.getBoundingClientRect()
    const drawn: { x: number; y: number }[] = []
    root.scene.traverseVisible((thing: Object3D) => {
      if (thing.renderOrder !== order || thing.type !== 'Mesh') return
      const p = thing.getWorldPosition(root.camera.position.clone()).project(root.camera)
      drawn.push({ x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height })
    })
    return drawn
  }, order)

const marks = (page: Page) => drawnWith(page, RENDER_ORDER.wallMarkHalo)
const lit = (page: Page) => drawnWith(page, RENDER_ORDER.wallMarkLit)
const dots = (page: Page) => drawnWith(page, RENDER_ORDER.dot)
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)

/** Resolves once so many marks are drawn, that many of them lit, and the count has stood for a frame. */
async function shows(page: Page, count: number, litCount: number): Promise<void> {
  await expect.poll(async () => [(await marks(page)).length, (await lit(page)).length], { message: 'the marks of the wall, and the lit ones' }).toEqual([count, litCount])
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  expect([(await marks(page)).length, (await lit(page)).length]).toEqual([count, litCount])
}

const targetOf = (page: Page, edgeId: string) => page.evaluate((id) => ({ ...window.__app.useDoc.getState().doc.edges[id].target }), edgeId) as Promise<End>
const select = (page: Page, nodeIds: string[], edgeIds: string[]) => page.evaluate(([nodeIds, edgeIds]) => window.__app.useUI.getState().select({ nodeIds, edgeIds }), [nodeIds, edgeIds] as const)
const picture = (page: Page, testInfo: TestInfo, name: string) => page.screenshot({ path: testInfo.outputPath(`${name}.png`) })

async function atRest(page: Page): Promise<void> {
  await viewAtRest(page)
  await page.waitForFunction(() => window.__app.useUI.getState().gesture === null)
}

/** Pulls a new connector out of the dot of "Cart" that is nearest to `to`, carries it there, and lets go after `inHand`. */
async function pull(page: Page, yard: Yard, to: Spot, inHand: () => Promise<void>): Promise<string> {
  const before = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.edges))
  await select(page, [yard.cart], [])
  // The pointer on the shape itself: its dots are the only ones up.
  const cart = await seen(page, yard.cart, 0, 28, 0)
  await page.mouse.move(cart.x, cart.y, { steps: 4 })
  await expect.poll(async () => (await dots(page)).length).toBe(4)
  const from = (await dots(page)).reduce((best, dot) => (apart(dot, to) < apart(best, to) ? dot : best))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 })
  await page.mouse.move(to.x, to.y, { steps: 6 })
  await inHand()
  await page.mouse.up()
  await atRest(page)
  await expect.poll(() => edgeCount(page)).toBe(before.length + 1)
  const after = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.edges))
  return after.find((id) => !before.includes(id))!
}

/** Takes the end of the selected connector that stands on a shape and carries it to a place of the page, without letting go. */
async function takeEnd(page: Page, to: Spot, mod = false): Promise<void> {
  const from = await handle(page, 'end:target')
  expect(from, 'the handle on the end of the selected connector').not.toBeNull()
  await page.mouse.move(from!.x, from!.y)
  await page.mouse.down()
  await page.mouse.move((from!.x + to.x) / 2, (from!.y + to.y) / 2, { steps: 6 })
  if (mod) await page.keyboard.down('Control')
  await page.mouse.move(to.x, to.y, { steps: 6 })
}

for (const theme of ['dark', 'light'] as const) {
  test(`a wall under a carried end shows its nine places and lights the one that will hold the end (a ${theme} ground)`, async ({ page }, testInfo) => {
    await tellPlatform(page, 'windows')
    const errors = await openApp(page, `app=basic&mode=3d&theme=${theme}`)
    await viewAtRest(page)
    const yard = await lay(page, GROUNDS[theme])
    await atRest(page)

    // At rest nothing is new: the pointer on the wall of the tall box brings its dots and no mark.
    const halfWay = await seen(page, yard.hangar, 3, HANGAR.height / 2 - 2, HANGAR.depth / 2)
    await page.mouse.move(halfWay.x, halfWay.y, { steps: 4 })
    await expect.poll(async () => (await dots(page)).length).toBe(4)
    await shows(page, 0, 0)

    // A new connector pulled from the low box onto the south wall, near its middle, half way up.
    const middle = await seen(page, yard.hangar, 0, HANGAR.height / 2, HANGAR.depth / 2)
    const line = await pull(page, yard, halfWay, async () => {
      await shows(page, 9, 1)
      expect(apart((await lit(page))[0], middle), 'px from the lit mark to the middle of the wall, half way up').toBeLessThan(3)
      // The four dots of the shape are drawn as ever.
      expect((await dots(page)).length).toBe(4)
      await picture(page, testInfo, `1-south-wall-${theme}`)
    })
    expect(await targetOf(page, line)).toEqual({ nodeId: yard.hangar, side: 's', offset: 0, rise: 0.5 })
    await shows(page, 0, 0)

    // The handle of that end carried to the top east corner of the wall.
    await select(page, [], [line])
    const corner = await seen(page, yard.hangar, HANGAR.width / 2 - 6, HANGAR.height - 4, HANGAR.depth / 2)
    await takeEnd(page, corner)
    await shows(page, 9, 1)
    expect(apart((await lit(page))[0], corner), 'px from the lit mark to the corner').toBeLessThan(12)
    await page.mouse.up()
    await atRest(page)
    expect(await targetOf(page, line)).toEqual({ nodeId: yard.hangar, side: 's', offset: 1, rise: 1 })
    await shows(page, 0, 0)

    // With Mod held nothing holds: the nine are drawn and none is lit. Escape puts the end back and takes the marks away.
    await takeEnd(page, middle, true)
    await shows(page, 9, 0)
    await page.keyboard.press('Escape')
    await page.keyboard.up('Control')
    await page.mouse.up()
    await atRest(page)
    await shows(page, 0, 0)
    expect(await targetOf(page, line)).toEqual({ nodeId: yard.hangar, side: 's', offset: 1, rise: 1 })

    // The round shape: its wall shows the places that are turned to the eye, and none through its body.
    const round = await seen(page, yard.tank, 0, TANK.height / 2, TANK.depth / 2)
    await takeEnd(page, round)
    await expect.poll(async () => (await lit(page)).length).toBe(1)
    const up = (await marks(page)).length
    expect(up, 'the marks on the round shape').toBeGreaterThanOrEqual(5)
    expect(up).toBeLessThan(9)
    await picture(page, testInfo, `2-round-shape-${theme}`)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await atRest(page)

    // A wall that does not face the eye, reached over the top face: the three places of its top edge alone.
    const farEdge = await seen(page, yard.hangar, 0, HANGAR.height, -HANGAR.depth / 2 + 8)
    await takeEnd(page, farEdge)
    await shows(page, 3, 1)
    await picture(page, testInfo, `3-far-side-${theme}`)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await atRest(page)
    await shows(page, 0, 0)

    // From straight above an end says no height: no mark.
    await page.evaluate(() => window.__app.useUI.getState().setViewMode('2d'))
    await atRest(page)
    await select(page, [], [line])
    await takeEnd(page, await seen(page, yard.hangar, 30, HANGAR.height, HANGAR.depth / 2 - 4))
    await expect.poll(async () => (await dots(page)).length).toBe(4)
    await shows(page, 0, 0)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await atRest(page)

    expect(errors).toEqual([])
  })
}
