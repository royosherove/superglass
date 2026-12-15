import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { GAP } from '../src/scene/miniature/measures.ts'
import { P1 } from '../src/scene/stage/wheelDevices.ts'
import { markerOn, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * The small 3D model of the diagram inside a shape: in the 3D view a pointer at rest on such a shape raises it
 * over the shape, a click on it goes inside the shape, and it goes when the pointer leaves the shape and the model.
 * On "AI software factory", where "Orchestrator" holds "Inside an agent", by a real pointer.
 */

const SAMPLE = 'sample=ai-software-factory&mode=3d'
const AGENT = 'Orchestrator'
/** How long the page may take to raise the model or to take it away, in milliseconds. */
const SOON = 10_000

/** The id of the shape with this name, and the shape under the pointer as the scene has it. */
const shapeNamed = (page: Page, name: string): Promise<string> =>
  page.evaluate((label) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((shape) => shape.label === label)!.id, name)
const underTheHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().hoveredNodeId)

/** How many models stand on the stage. */
const models = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const holder = window.__app.bridge.root!.scene.getObjectByName('miniature')
    // Beside the model stands the unseen box that takes the pointer for it.
    return holder && holder.visible ? holder.children.filter((part: { name: string }) => part.name !== 'miniature-press').length : 0
  })
const selected = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)
const openDiagram = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useDoc.getState().doc.openDiagramId ?? null)
const cursor = (page: Page): Promise<string> => page.evaluate(() => window.__app.bridge.root!.gl.domElement.style.cursor)

/** The box on the page of everything the model draws, once it has come whole; of nothing where no model hangs on the stage. */
async function modelOnPage(page: Page) {
  await page.waitForFunction(
    () => {
      const holder = window.__app.bridge.root!.scene.getObjectByName('miniature')!
      return holder.children.length === 0 || holder.userData.whole === true
    },
    undefined,
    { timeout: SOON },
  )
  return page.evaluate(() => {
    const root = window.__app.bridge.root!
    const holder = root.scene.getObjectByName('miniature')!
    const canvas = root.gl.domElement.getBoundingClientRect()
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
    holder.updateMatrixWorld(true)
    holder.traverse((part: any) => {
      // The unseen thing that takes the pointer is no part of what is drawn.
      if (!part.geometry || part.name === 'miniature-press') return
      part.geometry.computeBoundingBox()
      const { min, max } = part.geometry.boundingBox
      for (const x of [min.x, max.x])
        for (const y of [min.y, max.y])
          for (const z of [min.z, max.z]) {
            const seen = holder.position.clone().set(x, y, z).applyMatrix4(part.matrixWorld).project(root.camera)
            const at = { x: canvas.left + ((seen.x + 1) / 2) * canvas.width, y: canvas.top + ((1 - seen.y) / 2) * canvas.height }
            box.left = Math.min(box.left, at.x)
            box.right = Math.max(box.right, at.x)
            box.top = Math.min(box.top, at.y)
            box.bottom = Math.max(box.bottom, at.y)
          }
    })
    return { ...box, canvas: { left: canvas.left, top: canvas.top, right: canvas.right, bottom: canvas.bottom } }
  })
}

/** Where the scene draws the shape's own place on its layer. */
const placeInScene = (page: Page, id: string): Promise<{ x: number; y: number }> =>
  page.evaluate((nodeId) => {
    const root = window.__app.bridge.root!
    const shape = root.scene.getObjectByName(`node:${nodeId}`)!
    const canvas = root.gl.domElement.getBoundingClientRect()
    const seen = shape.getWorldPosition(shape.position.clone()).project(root.camera)
    return { x: canvas.left + ((seen.x + 1) / 2) * canvas.width, y: canvas.top + ((1 - seen.y) / 2) * canvas.height }
  }, id)

/**
 * The hand finds the shape in 3D: a shape stands on its layer there, above the ground its place is reckoned on,
 * so the pointer goes straight up from that place until the scene says it is on the shape, and a little further.
 * Looking straight down through the lens a shape on a higher layer is drawn away from the middle of the stage
 * instead: there the pointer starts from where the scene draws the shape's own place.
 */
async function restOn(page: Page, name: string): Promise<{ x: number; y: number }> {
  const id = await shapeNamed(page, name)
  for (const from of [await shapeOnPage(page, id), await placeInScene(page, id)])
    for (let up = 0; up <= 200; up += 8) {
      await page.mouse.move(from.x, from.y - up)
      await page.waitForTimeout(60)
      if ((await underTheHand(page)) !== id) continue
      const at = { x: from.x, y: from.y - up - 4 }
      await page.mouse.move(at.x, at.y)
      return at
    }
  throw new Error(`The pointer did not find the shape "${name}" above its place on the ground, nor where the scene draws it.`)
}

test('a pointer at rest on an agent raises the small model of the diagram inside it over the shape, and leaving the shape takes it away', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  expect(await models(page)).toBe(0)

  const hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)

  // It stands whole inside the stage, as wide as a small thing beside its shape, and near it.
  const model = await modelOnPage(page)
  expect(model.left).toBeGreaterThanOrEqual(model.canvas.left)
  expect(model.right).toBeLessThanOrEqual(model.canvas.right)
  expect(model.top).toBeGreaterThanOrEqual(model.canvas.top)
  expect(model.bottom).toBeLessThanOrEqual(model.canvas.bottom)
  expect(model.right - model.left).toBeGreaterThan(180)
  expect(model.right - model.left).toBeLessThan(340)
  expect(Math.min(Math.abs(model.bottom - hand.y), Math.abs(model.top - hand.y))).toBeLessThan(160)
  // It does not cover its shape: the pointer, which is on the shape, is outside it, and the shape is still under the pointer.
  const inside = hand.x >= model.left && hand.x <= model.right && hand.y >= model.top && hand.y <= model.bottom
  expect(inside).toBe(false)
  expect(await underTheHand(page)).toBe(await shapeNamed(page, AGENT))

  // The hand leaves for a corner of the stage where nothing is drawn.
  await page.mouse.move(model.canvas.left + 20, model.canvas.bottom - 30, { steps: 4 })
  await expect.poll(() => models(page), { timeout: SOON }).toBe(0)
  expect(errors).toEqual([])
})

/** The hand leaves for a corner of the stage where nothing is drawn, and the model goes. */
async function leaveTheStage(page: Page): Promise<void> {
  const { canvas } = await modelOnPage(page)
  await page.mouse.move(canvas.left + 20, canvas.bottom - 30, { steps: 4 })
  await expect.poll(() => models(page), { timeout: SOON }).toBe(0)
}

test('from the shape to the small model and a click: the path above the stage says the diagram inside; a click on the shape under the model selects it', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const agent = await shapeNamed(page, AGENT)
  const inside = await page.evaluate((id) => {
    const { doc } = window.__app.useDoc.getState()
    const diagramId = doc.nodes[id].explodesTo as string
    return { id: diagramId, name: doc.diagrams[diagramId].name as string, diagrams: Object.keys(doc.diagrams).length }
  }, agent)

  // A click on the shape under its model is the shape's: it is selected, and the model steps away.
  let hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  await page.mouse.click(hand.x, hand.y)
  await expect.poll(() => selected(page), { timeout: SOON }).toEqual([agent])
  await expect.poll(() => models(page), { timeout: SOON }).toBe(0)
  expect(await openDiagram(page)).toBeNull()

  // The hand leaves the selected shape and rests on it anew: its model comes again.
  await page.mouse.move(hand.x - 300, hand.y + 200, { steps: 4 })
  hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)

  // From the shape to the middle of the model: the model stays, and the cursor becomes a hand on it.
  const model = await modelOnPage(page)
  const middle = { x: (model.left + model.right) / 2, y: (model.top + model.bottom) / 2 }
  await page.mouse.move(middle.x, middle.y, { steps: 12 })
  expect(await models(page)).toBe(1)
  await expect
    .poll(
      async () => {
        await page.mouse.move(middle.x + 1, middle.y)
        await page.mouse.move(middle.x, middle.y)
        return cursor(page)
      },
      { timeout: SOON },
    )
    .toBe('pointer')
  expect(await underTheHand(page)).toBe(agent)

  // A press on the model that travels opens nothing.
  await page.mouse.down()
  await page.mouse.move(middle.x + 30, middle.y + 6, { steps: 4 })
  await page.mouse.up()
  expect(await openDiagram(page)).toBeNull()
  expect(await models(page)).toBe(1)

  // A click on it goes inside, and makes no diagram.
  await page.mouse.move(middle.x, middle.y, { steps: 2 })
  await page.mouse.click(middle.x, middle.y)
  await expect.poll(() => openDiagram(page), { timeout: SOON }).toBe(inside.id)
  await expect(page.getByTestId('diagram-breadcrumb')).toContainText(inside.name, { timeout: SOON })
  expect(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.diagrams).length)).toBe(inside.diagrams)
  expect(await models(page)).toBe(0)
  expect(errors).toEqual([])
})

test('the hand goes from a front shape to the shape behind it and a click selects that shape', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const agent = await shapeNamed(page, AGENT)

  // Where the model of the front shape stands, and a shape that is behind it there.
  const hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  const model = await modelOnPage(page)
  await leaveTheStage(page)
  let behind: { x: number; y: number; id: string } | null = null
  for (let y = model.bottom - 12; y > model.top && !behind; y -= 12)
    for (let x = model.left + 12; x < model.right && !behind; x += 12) {
      await page.mouse.move(x, y)
      const id = await underTheHand(page)
      if (id !== null && id !== agent) behind = { x, y, id }
    }
  expect(behind, 'a shape stands behind the place of the model').not.toBeNull()
  await leaveTheStage(page)

  // The hand crosses the front shape on its way and does not rest there: no model comes, and the click is the shape's behind.
  await page.mouse.move(hand.x, hand.y + 40)
  await page.mouse.move(hand.x, hand.y, { steps: 2 })
  await page.mouse.move(behind!.x, behind!.y, { steps: 3 })
  await page.mouse.click(behind!.x, behind!.y)
  await expect.poll(() => selected(page), { timeout: SOON }).toEqual([behind!.id])
  expect(await openDiagram(page)).toBeNull()
  expect(await models(page)).toBe(0)
  expect(errors).toEqual([])
})

test('a zoom under a pointer at rest keeps the small model next to its shape, the same model, turning on; a zoom brings no model for a pointer that the hand did not move', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  await modelOnPage(page)
  await noteSizes(page)
  const before = await modelSays(page)

  await page.mouse.wheel(0, 240)
  await viewAtRest(page)
  expect(await models(page)).toBe(1)
  wholeNearHand(await modelOnPage(page), hand)
  // The same model: it has turned on from the angle it had, and it was never drawn under its size again.
  expect((await modelSays(page)).turned).toBeGreaterThan(before.turned)
  expect(await sizesNoted(page)).toEqual([1])

  // A key that is no zoom takes it away. The hand has not moved since: whatever a zoom brings under the pointer, no model comes for it.
  await page.keyboard.press('Escape')
  await expect.poll(() => models(page), { timeout: SOON }).toBe(0)
  await page.mouse.wheel(0, -240)
  await viewAtRest(page)
  await page.waitForTimeout(1500)
  expect(await models(page)).toBe(0)

  await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  expect(errors).toEqual([])
})

/** Whether the 3D view is drawn without perspective now. */
const withoutPerspective = (page: Page): Promise<boolean> => page.evaluate(() => (window.__app.bridge.root!.camera as { isOrthographicCamera?: boolean }).isOrthographicCamera === true)

type ModelOnPage = Awaited<ReturnType<typeof modelOnPage>>

/** The model is whole inside the stage, near the hand that is on its shape, and does not cover that hand: at whatever angle of its turn. */
function wholeNearHand(model: ModelOnPage, hand: { x: number; y: number }): void {
  expect(model.left).toBeGreaterThanOrEqual(model.canvas.left)
  expect(model.right).toBeLessThanOrEqual(model.canvas.right)
  expect(model.top).toBeGreaterThanOrEqual(model.canvas.top)
  expect(model.bottom).toBeLessThanOrEqual(model.canvas.bottom)
  expect(Math.min(Math.abs(model.bottom - hand.y), Math.abs(model.top - hand.y))).toBeLessThan(160)
  const covered = hand.x >= model.left && hand.x <= model.right && hand.y >= model.top && hand.y <= model.bottom
  expect(covered).toBe(false)
}

/** The model as it has just come, before it has turned: whole inside the stage, next to the hand that is on its shape, as wide as a model is, and not over that hand. */
function standsNextTo(model: ModelOnPage, hand: { x: number; y: number }): void {
  wholeNearHand(model, hand)
  expect(model.right - model.left).toBeGreaterThan(180)
}

test('in the 3D view without perspective a pointer at rest on an agent raises the small model next to the shape, clear of it, and a click on the model opens the diagram inside', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  await page.keyboard.press('Shift+O')
  await viewAtRest(page)
  expect(await withoutPerspective(page)).toBe(true)
  const agent = await shapeNamed(page, AGENT)
  const inside = await page.evaluate((id) => {
    const { doc } = window.__app.useDoc.getState()
    return { id: doc.nodes[id].explodesTo as string, diagrams: Object.keys(doc.diagrams).length }
  }, agent)

  // The shape under its model is still the shape: a click selects it.
  let hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  standsNextTo(await modelOnPage(page), hand)
  expect(await underTheHand(page)).toBe(agent)
  await page.mouse.click(hand.x, hand.y)
  await expect.poll(() => selected(page), { timeout: SOON }).toEqual([agent])
  expect(await openDiagram(page)).toBeNull()

  // The hand leaves, rests on the shape anew and goes to the model: a click on it goes inside and makes no diagram.
  await page.mouse.move(hand.x - 300, hand.y + 200, { steps: 4 })
  hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  const model = await modelOnPage(page)
  const middle = { x: (model.left + model.right) / 2, y: (model.top + model.bottom) / 2 }
  await page.mouse.move(middle.x, middle.y, { steps: 12 })
  await expect
    .poll(
      async () => {
        await page.mouse.move(middle.x + 1, middle.y)
        await page.mouse.move(middle.x, middle.y)
        return cursor(page)
      },
      { timeout: SOON },
    )
    .toBe('pointer')
  await page.mouse.click(middle.x, middle.y)
  await expect.poll(() => openDiagram(page), { timeout: SOON }).toBe(inside.id)
  expect(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.diagrams).length)).toBe(inside.diagrams)
  expect(errors).toEqual([])
})

test('looking straight down, with and without perspective, the small model lies next to its shape and clear of it, and a click on the shape selects it', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const agent = await shapeNamed(page, AGENT)
  await page.keyboard.press('4')
  await viewAtRest(page)

  for (const parallel of [false, true]) {
    if (parallel) {
      await page.keyboard.press('Shift+O')
      await viewAtRest(page)
    }
    expect(await withoutPerspective(page)).toBe(parallel)
    const hand = await restOn(page, AGENT)
    await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
    const model = await modelOnPage(page)
    standsNextTo(model, hand)
    expect(await underTheHand(page)).toBe(agent)

    await page.mouse.click(hand.x, hand.y)
    await expect.poll(() => selected(page), { timeout: SOON }).toEqual([agent])
    await expect.poll(() => models(page), { timeout: SOON }).toBe(0)
    expect(await openDiagram(page)).toBeNull()

    // The selection is let go and the hand leaves, for the next view.
    await page.keyboard.press('Escape')
    await expect.poll(() => selected(page), { timeout: SOON }).toEqual([])
    await page.mouse.move(model.canvas.left + 20, model.canvas.bottom - 30, { steps: 4 })
  }
  expect(errors).toEqual([])
})

/** How long the page is watched to see that no model comes, in milliseconds: a model that may come is there well within it. */
const NONE_COMES = 2_500
/** Two pictures of one view differ by a pixel or two on a graphics card; a model in one of them is thousands. */
const MOST_PIXELS_APART = 50

const presenting = (page: Page): Promise<boolean> => page.evaluate(() => window.__app.useUI.getState().presenting)
const runPlays = (page: Page): Promise<boolean> => page.evaluate(() => window.__app.factory.useRun.getState().playing as boolean)

/** Waits until the shape has stood still on the page for half a second: presenting frames the drawing anew, and so does its end. */
async function standsStill(page: Page, id: string): Promise<void> {
  let at = await shapeOnPage(page, id)
  for (let still = 0; still < 4; ) {
    await page.waitForTimeout(150)
    const now = await shapeOnPage(page, id)
    still = Math.hypot(now.x - at.x, now.y - at.y) < 0.5 ? still + 1 : 0
    at = now
  }
}

/** The pointer rests on the shape and the page is watched: no model comes. */
async function restsInVain(page: Page, name: string): Promise<void> {
  await restOn(page, name)
  expect(await underTheHand(page)).toBe(await shapeNamed(page, name))
  await page.waitForTimeout(NONE_COMES)
  expect(await models(page)).toBe(0)
}

test('while someone presents, and while a run plays, a pointer at rest on a shape that holds a diagram raises no small model; after presenting it comes at the next rest', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const id = await shapeNamed(page, AGENT)

  await page.keyboard.press('Shift+5')
  await expect.poll(() => presenting(page)).toBe(true)
  await page.waitForFunction(() => window.__app.bridge.root!.size.width === window.innerWidth)
  await standsStill(page, id)
  await restsInVain(page, AGENT)

  await page.keyboard.press('Escape')
  await expect.poll(() => presenting(page)).toBe(false)
  await standsStill(page, id)
  await page.mouse.move(40, 300, { steps: 4 })
  await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)

  // A run that begins to play takes the model that stands away, by whatever started it.
  await page.evaluate(() => window.__app.runCommand('run.toggle'))
  await expect.poll(() => models(page), { timeout: SOON }).toBe(0)
  await page.mouse.move(40, 300, { steps: 4 })
  await restsInVain(page, AGENT)
  expect(await runPlays(page)).toBe(true)

  // Paused, the run is still on the stage and holds no model back.
  await page.evaluate(() => window.__app.runCommand('run.toggle'))
  expect(await runPlays(page)).toBe(false)
  await page.mouse.move(40, 300, { steps: 4 })
  await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  expect(errors).toEqual([])
})

/** How many pixels differ between a picture of the stage made now and the one made at once after it. */
const picturesApart = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const take = async () => createImageBitmap((await window.__app.exportApi.exportDiagram('png', { width: 1280, height: 800, scale: 1 })).blob)
    const pictures = [await take(), await take()]
    const canvas = document.createElement('canvas')
    canvas.width = pictures[0].width
    canvas.height = pictures[0].height
    const pen = canvas.getContext('2d', { willReadFrequently: true })!
    const [one, other] = pictures.map((picture) => {
      pen.clearRect(0, 0, canvas.width, canvas.height)
      pen.drawImage(picture, 0, 0)
      return pen.getImageData(0, 0, canvas.width, canvas.height).data
    })
    let apart = 0
    for (let at = 0; at < one.length; at += 4) if ([0, 1, 2].some((channel) => Math.abs(one[at + channel] - other[at + channel]) > 24)) apart++
    return apart
  })

test('a picture made while the small model stands does not show it, and the model comes back only when the hand moves and rests anew', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)

  // The model is hidden in the very tick in which a picture begins: nothing was rendered in between.
  const shown = await page.evaluate(() => {
    const holder = window.__app.bridge.root!.scene.getObjectByName('miniature')!
    const before = holder.visible
    window.__app.useUI.setState({ exporting: true })
    const inTheTick = holder.visible
    window.__app.useUI.setState({ exporting: false })
    return { before, inTheTick }
  })
  expect(shown).toEqual({ before: true, inTheTick: false })
  // The pointer has not moved: nothing comes back by itself.
  await page.waitForTimeout(NONE_COMES)
  expect(await models(page)).toBe(0)
  await page.mouse.move(hand.x + 3, hand.y, { steps: 2 })
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)

  // The picture made while the model stands is the picture made at once after it, when none stands.
  expect(await picturesApart(page)).toBeLessThan(MOST_PIXELS_APART)
  expect(await models(page)).toBe(0)
  expect(errors).toEqual([])
})

type PageBox = { left: number; top: number; right: number; bottom: number }

const meet = (a: PageBox, b: PageBox): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/** The stage's canvas on the page. */
const canvasOnPage = (page: Page): Promise<PageBox> =>
  page.evaluate(() => {
    const { left, top, right, bottom } = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    return { left, top, right, bottom }
  })

/** Pans the view until the scene draws the shape's own place that far right of and under the canvas's top left corner. */
async function bringTo(page: Page, id: string, at: { fromLeft?: number; fromRight?: number; fromTop: number }): Promise<void> {
  const canvas = await canvasOnPage(page)
  const want = { x: at.fromLeft === undefined ? canvas.right - (at.fromRight ?? 0) : canvas.left + at.fromLeft, y: canvas.top + at.fromTop }
  // Under the lens one pan lands a few pixels off: the second takes them.
  for (let pan = 0; pan < 3; pan++) {
    const now = await placeInScene(page, id)
    await page.evaluate(([dx, dy]) => window.__app.bridge.camera!.panBy(dx, dy, { animate: false }), [now.x - want.x, now.y - want.y])
    await viewAtRest(page)
  }
  const now = await placeInScene(page, id)
  expect(Math.hypot(now.x - want.x, now.y - want.y)).toBeLessThan(3)
}

/** The model stands beside the hand that is on its shape: level with it, and at least the gap off it on one side; which side. */
function standsBeside(model: ModelOnPage, hand: { x: number; y: number }): 'right' | 'left' {
  standsNextTo(model, hand)
  expect(model.top).toBeLessThan(hand.y)
  expect(model.bottom).toBeGreaterThan(hand.y)
  const side = model.left > hand.x ? 'right' : 'left'
  expect(side === 'right' ? model.left - hand.x : hand.x - model.right).toBeGreaterThanOrEqual(GAP)
  return side
}

test('a shape at the top edge of the stage raises its small model beside it, whole on the stage and clear of the shape, and a click on the model opens the diagram inside', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const agent = await shapeNamed(page, AGENT)
  const inside = await page.evaluate((id) => {
    const { doc } = window.__app.useDoc.getState()
    return { id: doc.nodes[id].explodesTo as string, diagrams: Object.keys(doc.diagrams).length }
  }, agent)

  // Above the shape the model would leave the stage; right and left of it is room, and the shape's name takes one of the two where it stands beside the shape.
  await bringTo(page, agent, { fromLeft: 350, fromTop: 35 })
  const hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  standsBeside(await modelOnPage(page), hand)

  // The shape beside its model is still the shape's to take a click: it is selected, and nothing opens.
  await page.mouse.click(hand.x, hand.y)
  await expect.poll(() => selected(page), { timeout: SOON }).toEqual([agent])
  expect(await openDiagram(page)).toBeNull()
  await page.keyboard.press('Escape')
  await expect.poll(() => selected(page), { timeout: SOON }).toEqual([])

  // The hand leaves, rests anew and goes to the model: a click on it goes inside, and makes no diagram.
  await page.mouse.move(hand.x - 200, hand.y + 300, { steps: 4 })
  const again = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  const beside = await modelOnPage(page)
  standsBeside(beside, again)
  const middle = { x: (beside.left + beside.right) / 2, y: (beside.top + beside.bottom) / 2 }
  await page.mouse.move(middle.x, middle.y, { steps: 12 })
  await expect
    .poll(
      async () => {
        await page.mouse.move(middle.x + 1, middle.y)
        await page.mouse.move(middle.x, middle.y)
        return cursor(page)
      },
      { timeout: SOON },
    )
    .toBe('pointer')
  await page.mouse.click(middle.x, middle.y)
  await expect.poll(() => openDiagram(page), { timeout: SOON }).toBe(inside.id)
  expect(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.diagrams).length)).toBe(inside.diagrams)
  expect(errors).toEqual([])
})

/** The corner of the stage that the view cube takes, at its top right (`CUBE_CORNER` of src/scene/stage/constants.ts). */
const CUBE_CORNER = { width: 120, height: 120 }

/** The bar over a selection and the marker on what is selected, on the page; null for the one that is not there. */
const overTheSelection = (page: Page): Promise<{ bar: PageBox | null; marker: PageBox | null }> =>
  page.evaluate(() => {
    const root = window.__app.bridge.root!
    const canvas = root.gl.domElement.getBoundingClientRect()
    const bar = document.querySelector('[data-testid="selection-toolbar"]')?.getBoundingClientRect()
    const mesh = root.scene.getObjectByName('here-marker')
    // The marker says its box in pixels of the stage.
    const box = mesh?.visible ? (mesh.userData.box as { x: number; y: number; width: number; height: number } | undefined) : undefined
    return {
      bar: bar ? { left: bar.left, top: bar.top, right: bar.right, bottom: bar.bottom } : null,
      marker: box ? { left: canvas.left + box.x, top: canvas.top + box.y, right: canvas.left + box.x + box.width, bottom: canvas.top + box.y + box.height } : null,
    }
  })

test('in the top right corner the small model stands clear of the view cube, and beside a selected shape it lies on neither the bar of the selection nor its marker', async ({ page }) => {
  await markerOn(page)
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const agent = await shapeNamed(page, AGENT)

  // Under the view cube: over the shape the model would reach into the cube's corner.
  await bringTo(page, agent, { fromRight: 110, fromTop: 205 })
  const canvas = await canvasOnPage(page)
  const cube = { left: canvas.right - CUBE_CORNER.width, top: canvas.top, right: canvas.right, bottom: canvas.top + CUBE_CORNER.height }
  let hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  let model = await modelOnPage(page)
  expect(standsBeside(model, hand)).toBe('left')
  expect(meet(model, cube)).toBe(false)

  // The shape is selected: its bar and its marker come. The hand leaves and rests on it anew.
  await page.mouse.click(hand.x, hand.y)
  await expect.poll(() => selected(page), { timeout: SOON }).toEqual([agent])
  await page.mouse.move(hand.x - 300, hand.y + 250, { steps: 4 })
  await expect(page.getByTestId('selection-toolbar')).toBeVisible({ timeout: SOON })
  await expect.poll(async () => (await overTheSelection(page)).marker, { timeout: SOON }).not.toBeNull()
  await viewAtRest(page)
  hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  model = await modelOnPage(page)
  standsNextTo(model, hand)
  const { bar, marker } = await overTheSelection(page)
  expect(meet(model, bar!)).toBe(false)
  expect(meet(model, marker!)).toBe(false)
  expect(meet(model, cube)).toBe(false)
  expect(errors).toEqual([])
})

/** What the holder of the small model says of the model it draws: its size against its small size, how far it has turned clockwise and the angle it is drawn at, in radians. */
const modelSays = (page: Page): Promise<{ size: number; turned: number; angle: number; inHand: boolean }> =>
  page.evaluate(() => {
    const holder = window.__app.bridge.root!.scene.getObjectByName('miniature')!
    const said = holder.userData
    return { size: said.size ?? 0, turned: said.turned ?? 0, angle: holder.children[0]?.rotation.y ?? 0, inHand: said.inHand === true }
  })

/** Notes, from now on, every size at which the small model is drawn. */
const noteSizes = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const sizes: number[] = []
    ;(window as unknown as { modelSizes: number[] }).modelSizes = sizes
    const holder = window.__app.bridge.root!.scene.getObjectByName('miniature')!
    const look = () => {
      if (holder.visible && holder.children.length > 0 && sizes[sizes.length - 1] !== holder.userData.size) sizes.push(holder.userData.size)
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
/**
 * The sizes noted so far. The look was asked before the stage asked its frame, so in a frame it runs first and
 * notes what the stage drew the frame before: the answer waits one frame, and holds what the stage drew last.
 */
const sizesNoted = (page: Page): Promise<number[]> =>
  page.evaluate(() => new Promise<number[]>((done) => requestAnimationFrame(() => done((window as unknown as { modelSizes: number[] }).modelSizes))))

/** How long the stage is watched for the frames it draws, in milliseconds. */
const WATCHED = 5_000
/** A step of the turn is 30 ms or more: the stage draws this many frames a second at the most while a model turns. */
const MOST_STEPS_A_SECOND = 34

/** How many frames the stage draws in a span, and how long the span was. The view cube is drawn in a pass of its own: the renderer counts two for a frame. */
async function stageDraws(page: Page, ms: number): Promise<{ frames: number; seconds: number }> {
  const count = (): Promise<number> => page.evaluate(() => window.__app.bridge.root!.gl.info.render.frame)
  const [before, began] = [await count(), Date.now()]
  await page.waitForTimeout(ms)
  return { frames: ((await count()) - before) / 2, seconds: (Date.now() - began) / 1000 }
}

test('the small model swells into place and then turns clockwise, the stage draws no more than the steps of the turn, and when the model has gone the stage rests', async ({ page }) => {
  // On a drawing without connectors: the dots on the connectors of the shape under the pointer ask for every frame while its card is up (src/scene/hoverFlow).
  const errors = await openApp(page, `${SAMPLE}&app=basic`)
  await page.evaluate(() => window.__app.useDoc.getState().setDocument({ ...window.__app.useDoc.getState().doc, edges: {} }))
  await viewAtRest(page)
  await noteSizes(page)
  await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  await modelOnPage(page)
  // It swelled: it was drawn under its size before it stood whole.
  const sizes = await sizesNoted(page)
  expect(Math.min(...sizes)).toBeLessThan(1)
  expect(sizes[sizes.length - 1]).toBe(1)

  // Clockwise as seen from above, a turn in twenty seconds: a quarter turn in five, less on a busy machine, never more.
  const before = await modelSays(page)
  const watched = await stageDraws(page, WATCHED)
  const after = await modelSays(page)
  expect(after.turned - before.turned).toBeGreaterThan(Math.PI / 20)
  expect(after.turned - before.turned).toBeLessThan((1.25 * Math.PI) / 2)
  expect(after.angle).toBeCloseTo(-after.turned)
  expect(after.angle).toBeLessThan(before.angle)
  expect(watched.frames).toBeLessThanOrEqual(MOST_STEPS_A_SECOND * watched.seconds)
  expect(await models(page)).toBe(1)

  // What the leaving draws (the shape lets go of the pointer) is soon over: then the stage draws nothing for as long as it is watched.
  await leaveTheStage(page)
  await expect.poll(async () => (await stageDraws(page, WATCHED)).frames, { timeout: 6 * WATCHED }).toBe(0)
  expect(errors).toEqual([])
})

/** The hand goes onto the middle of the model, where the cursor becomes a hand; where that is. */
async function handOnModel(page: Page): Promise<{ x: number; y: number }> {
  const model = await modelOnPage(page)
  const middle = { x: (model.left + model.right) / 2, y: (model.top + model.bottom) / 2 }
  await page.mouse.move(middle.x, middle.y, { steps: 12 })
  await expect
    .poll(
      async () => {
        await page.mouse.move(middle.x + 1, middle.y)
        await page.mouse.move(middle.x, middle.y)
        return cursor(page)
      },
      { timeout: SOON },
    )
    .toBe('pointer')
  return middle
}
/** How large the model is drawn against its small size, as its holder says. */
const sizeSaid = async (page: Page): Promise<number> => (await modelSays(page)).size

test('the pointer on the small model makes it double, clear of its shape and whole on the stage; off the model it is small again; a click on the grown model opens the diagram inside', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const agent = await shapeNamed(page, AGENT)
  const inside = await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].explodesTo as string, agent)

  // At the top edge the model stands beside its shape, and the stage has room for double on either side of it.
  await bringTo(page, agent, { fromLeft: 640, fromTop: 35 })
  const hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  const side = standsBeside(await modelOnPage(page), hand)

  let middle = await handOnModel(page)
  await expect.poll(() => sizeSaid(page), { timeout: SOON }).toBeCloseTo(2, 5)
  expect((await modelSays(page)).inHand).toBe(true)
  // Grown, it is still whole on the stage, on the same side of its shape and clear of it.
  expect(standsBeside(await modelOnPage(page), hand)).toBe(side)

  // Off the model and back onto its shape, without a click: it is small again, and it stays.
  await page.mouse.move(hand.x, hand.y, { steps: 6 })
  await expect.poll(() => sizeSaid(page), { timeout: SOON }).toBe(1)
  expect((await modelSays(page)).inHand).toBe(false)
  expect(await models(page)).toBe(1)
  expect(await openDiagram(page)).toBeNull()

  // On it again: a click on the grown model opens the diagram inside.
  middle = await handOnModel(page)
  await expect.poll(() => sizeSaid(page), { timeout: SOON }).toBeCloseTo(2, 5)
  await page.mouse.click(middle.x, middle.y)
  await expect.poll(() => openDiagram(page), { timeout: SOON }).toBe(inside)
  expect(errors).toEqual([])
})

test('with less motion asked the small model stands whole at once, does not turn, draws no frame while it stands and is double at once under the pointer', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  await bringTo(page, await shapeNamed(page, AGENT), { fromLeft: 640, fromTop: 35 })
  await noteSizes(page)
  const hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  await modelOnPage(page)

  // It stands still at the drawing's own angle, and the stage rests under it.
  await expect.poll(async () => (await stageDraws(page, WATCHED)).frames, { timeout: 6 * WATCHED }).toBe(0)
  expect((await modelSays(page)).turned).toBe(0)
  expect(await models(page)).toBe(1)

  // Under the pointer it is double, and off it small again: it was never drawn at a size in between.
  await handOnModel(page)
  await expect.poll(() => sizeSaid(page), { timeout: SOON }).toBeCloseTo(2, 5)
  await page.mouse.move(hand.x, hand.y, { steps: 6 })
  await expect.poll(() => sizeSaid(page), { timeout: SOON }).toBe(1)
  expect((await sizesNoted(page)).map((size) => Math.round(size * 1000) / 1000)).toEqual([1, 2, 1])
  expect(errors).toEqual([])
})

/** The card beside the pointer on the page, once it has stood still for two frames; null where none is there to see. */
const cardAtRest = (page: Page): Promise<PageBox | null> =>
  page.evaluate(
    () =>
      new Promise<{ left: number; top: number; right: number; bottom: number } | null>((done) => {
        const read = (): string => {
          const card = document.querySelector<HTMLElement>('.whatis')
          const looks = card ? getComputedStyle(card) : null
          if (!card || !looks || looks.visibility === 'hidden' || looks.opacity === '0') return 'null'
          const { left, top, right, bottom } = card.getBoundingClientRect()
          return JSON.stringify({ left, top, right, bottom })
        }
        let last = read()
        let still = 0
        const look = (): void => {
          const now = read()
          still = now === last ? still + 1 : 0
          last = now
          if (still >= 2) done(JSON.parse(now))
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )

/** The model in hand, once it has stopped growing: its box on the page. */
async function grownOnPage(page: Page): Promise<ModelOnPage> {
  let size = 0
  await expect
    .poll(
      async () => {
        const before = size
        size = await sizeSaid(page)
        return size > 1 && size === before
      },
      { timeout: SOON },
    )
    .toBe(true)
  expect((await modelSays(page)).inHand).toBe(true)
  return modelOnPage(page)
}

/**
 * Where the shape's place stands on the stage, from its left and its top edge: in the top row, where the model
 * stands beside the shape and the stage has room right of the pointer; at mid height; and low on it.
 */
const HEIGHTS = [
  ['at the top', 420, 35],
  ['at mid height', 640, 400],
  ['low', 640, 540],
] as const

test('the card beside the pointer stands clear of the small model, small and grown, and of the way from the shape to it, with the shape at the top of the stage, at mid height and low on it, or no card comes; the hand goes onto the model, the model grows, and a click on it opens the diagram inside', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const agent = await shapeNamed(page, AGENT)
  const inside = await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].explodesTo as string, agent)
  const came: string[] = []

  for (const [where, fromLeft, fromTop] of HEIGHTS) {
    await bringTo(page, agent, { fromLeft, fromTop })
    const hand = await restOn(page, AGENT)
    await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
    const small = await modelOnPage(page)
    // The card has had its time to come.
    await page.waitForTimeout(NONE_COMES)
    const card = await cardAtRest(page)

    // With a card or without one, the hand goes onto the model: it grows, and in hand no card is there.
    const middle = await handOnModel(page)
    const grown = await grownOnPage(page)
    expect(await cardAtRest(page)).toBeNull()
    if (card) {
      came.push(where)
      expect(meet(card, small)).toBe(false)
      expect(meet(card, grown)).toBe(false)
      // The straight way of the hand from the shape to the middle of the model crosses no card.
      for (let part = 0; part <= 20; part++) {
        const at = { x: hand.x + ((middle.x - hand.x) * part) / 20, y: hand.y + ((middle.y - hand.y) * part) / 20 }
        expect(at.x >= card.left && at.x <= card.right && at.y >= card.top && at.y <= card.bottom).toBe(false)
      }
    }
    if (where !== 'low') await leaveTheStage(page)
    else {
      await page.mouse.click(middle.x, middle.y)
      await expect.poll(() => openDiagram(page), { timeout: SOON }).toBe(inside)
    }
  }
  test.info().annotations.push({ type: 'a card came', description: came.join(', ') || 'at no height' })
  expect(errors).toEqual([])
})

test('a card that stood before the small model came stands clear of it once the model stands, or has gone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const agent = await shapeNamed(page, AGENT)
  await bringTo(page, agent, { fromLeft: 640, fromTop: 400 })
  const hand = await restOn(page, AGENT)

  // A second place on the shape, 12 pixels from the first.
  let other: { x: number; y: number } | null = null
  for (const [right, down] of [[12, 0], [-12, 0], [0, -12], [9, -8], [-9, -8], [0, 12]]) {
    await page.mouse.move(hand.x + right, hand.y + down)
    await page.waitForTimeout(60)
    if ((await underTheHand(page)) !== agent) continue
    other = { x: hand.x + right, y: hand.y + down }
    break
  }
  expect(other).not.toBeNull()
  // The hand keeps moving on the shape, 12 pixels every 100 ms: no model comes for a hand that is not still, and the card does.
  let stood: PageBox | null = null
  for (let move = 0; stood === null; move++) {
    expect(move).toBeLessThan(SOON / 100)
    const to = move % 2 === 0 ? hand : other!
    await page.mouse.move(to.x, to.y)
    await page.waitForTimeout(100)
    stood = await cardAtRest(page)
  }
  expect(await underTheHand(page)).toBe(agent)
  expect(await models(page)).toBe(0)

  // The hand rests: the model comes, and the card takes a place clear of it, or goes.
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  const model = await modelOnPage(page)
  const card = await cardAtRest(page)
  test.info().annotations.push({ type: 'the card that stood first', description: card ? 'took a clear place' : 'went' })
  if (card) expect(meet(card, model)).toBe(false)
  // From then on it stands still: the model turns beside it.
  await page.waitForTimeout(1_000)
  expect(await cardAtRest(page)).toEqual(card)
  expect(errors).toEqual([])
})

/** How wide the round that holds the model at every angle of its turn is drawn, in pixels: the model's size on the page, whatever its angle. */
const roundWidth = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const root = window.__app.bridge.root!
    const round = root.scene.getObjectByName('miniature-press') as any
    const canvas = root.gl.domElement.getBoundingClientRect()
    round.updateWorldMatrix(true, false)
    round.geometry.computeBoundingBox()
    const { min, max } = round.geometry.boundingBox
    const across: number[] = []
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of [min.z, max.z]) across.push(((round.position.clone().set(x, y, z).applyMatrix4(round.matrixWorld).project(root.camera).x + 1) / 2) * canvas.width)
    return Math.max(...across) - Math.min(...across)
  })

/** What the zoom read-out says, in per cent. */
const zoomNow = (page: Page): Promise<number> => page.evaluate(() => window.__app.bridge.camera!.getZoomPercent())

/** A pinch on a trackpad as Chrome sends it (`P1`, src/scene/stage/wheelDevices.ts), a dozen events at that place: fingers apart, or together. */
const pinch = (page: Page, at: { x: number; y: number }, apart: boolean): Promise<void> =>
  page.evaluate(
    ({ at, sent }) => {
      const canvas = window.__app.bridge.root!.gl.domElement
      for (let event = 0; event < 12; event++) canvas.dispatchEvent(new WheelEvent('wheel', { ...sent, clientX: at.x, clientY: at.y, bubbles: true, cancelable: true }))
    },
    { at, sent: apart ? P1.events[0] : { ...P1.events[0], deltaY: -P1.events[0].deltaY!, wheelDeltaY: -P1.events[0].wheelDeltaY! } },
  )

/** Brings the shape to the middle of the stage, where a key of the zoom leaves it under the pointer, and rests the hand on it until its model stands whole; where the hand is. */
async function modelAtTheMiddle(page: Page): Promise<{ x: number; y: number }> {
  const canvas = await canvasOnPage(page)
  await bringTo(page, await shapeNamed(page, AGENT), { fromLeft: (canvas.right - canvas.left) / 2, fromTop: (canvas.bottom - canvas.top) / 2 })
  const hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  await modelOnPage(page)
  return hand
}

test('a zoom by the wheel, by a pinch and by the keys keeps the small model: after each it stands next to its shape, clear of it and whole on the stage, no smaller after a zoom in and no larger after a zoom out, and it has turned on and never popped again; a pan, a turn of the view and Fit take it away', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const hand = await modelAtTheMiddle(page)
  await noteSizes(page)

  const zooms: Array<[nearer: boolean, zoom: () => Promise<void>]> = [
    [true, () => page.mouse.wheel(0, -240)],
    [false, () => page.mouse.wheel(0, 240)],
    [true, () => pinch(page, hand, true)],
    [false, () => pinch(page, hand, false)],
    [true, () => pressChord(page, '=', 'windows')],
    [false, () => pressChord(page, 'Mod+-', 'windows')],
    // "Zoom to 100%".
    [true, () => pressChord(page, '0', 'windows')],
  ]
  for (const [nearer, zoom] of zooms) {
    const before = { zoom: await zoomNow(page), wide: await roundWidth(page), turned: (await modelSays(page)).turned }
    await zoom()
    await viewAtRest(page)
    expect(await models(page)).toBe(1)
    wholeNearHand(await modelOnPage(page), hand)
    const after = { zoom: await zoomNow(page), wide: await roundWidth(page), turned: (await modelSays(page)).turned }
    expect(nearer ? after.zoom - before.zoom : before.zoom - after.zoom).toBeGreaterThan(0)
    expect(nearer ? after.wide - before.wide : before.wide - after.wide).toBeGreaterThan(-1)
    expect(after.turned).toBeGreaterThan(before.turned)
  }
  // The same model all the way: it was never drawn under its size again.
  expect(await sizesNoted(page)).toEqual([1])

  for (const move of ['pan', 'turn', 'fit'] as const) {
    await restOn(page, AGENT)
    await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
    await page.evaluate((what) => {
      const camera = window.__app.bridge.camera!
      if (what === 'pan') camera.panBy(40, 0)
      else if (what === 'turn') camera.orbitBy(15, 0)
      else camera.fit('all')
    }, move)
    await expect.poll(() => models(page), { timeout: SOON }).toBe(0)
    await viewAtRest(page)
  }
  expect(errors).toEqual([])
})

/** Notes, from now on, of every frame whether the view had moved since the frame before and whether a model stood. */
const noteFrames = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const frames: Array<{ moved: boolean; stood: boolean }> = []
    ;(window as unknown as { modelFrames: typeof frames }).modelFrames = frames
    const { bridge } = window.__app
    const holder = bridge.root!.scene.getObjectByName('miniature')!
    let was = JSON.stringify(bridge.camera!.getPose())
    const look = () => {
      const now = JSON.stringify(bridge.camera!.getPose())
      frames.push({ moved: now !== was, stood: holder.visible && holder.children.length > 0 })
      was = now
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
const framesNoted = (page: Page): Promise<Array<{ moved: boolean; stood: boolean }>> => page.evaluate(() => (window as unknown as { modelFrames: Array<{ moved: boolean; stood: boolean }> }).modelFrames)

test('a model in hand stays grown through a zoom by a key and by the wheel, and under the wheel it is drawn larger; where a zoom carries the shape and the model out from under the pointer the model goes in its own time', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  await modelAtTheMiddle(page)
  await handOnModel(page)
  await expect.poll(() => sizeSaid(page), { timeout: SOON }).toBeGreaterThan(1.05)

  // A key zooms about the middle of the stage, where the shape is: the model stays under the pointer.
  await pressChord(page, '=', 'windows')
  await viewAtRest(page)
  expect(await models(page)).toBe(1)
  await expect.poll(() => sizeSaid(page), { timeout: SOON }).toBeGreaterThan(1.05)
  expect((await modelSays(page)).inHand).toBe(true)
  await expect.poll(() => cursor(page), { timeout: SOON }).toBe('pointer')

  // The wheel on the model zooms about the pointer: the shape slides off, the model stays in hand between them and is drawn larger.
  const wideWas = await roundWidth(page)
  await page.mouse.wheel(0, -240)
  await viewAtRest(page)
  expect(await models(page)).toBe(1)
  expect((await modelSays(page)).inHand).toBe(true)
  expect(await roundWidth(page)).toBeGreaterThan(wideWas)
  await expect.poll(() => cursor(page), { timeout: SOON }).toBe('pointer')
  await leaveTheStage(page)

  // Far from the middle a key's zoom slides the shape out from under a pointer that does not move.
  await bringTo(page, await shapeNamed(page, AGENT), { fromLeft: 300, fromTop: 320 })
  await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  await modelOnPage(page)
  await noteFrames(page)
  await pressChord(page, '=', 'windows')
  await expect.poll(() => models(page), { timeout: SOON }).toBe(0)
  // It stood in every frame in which the view still moved: it went only once the zoom had ended.
  const frames = await framesNoted(page)
  expect(frames.filter((frame) => frame.moved).length).toBeGreaterThan(0)
  expect(frames.filter((frame) => frame.moved && !frame.stood)).toEqual([])
  // The hand has not moved: no model comes for what the zoom left under the pointer.
  await viewAtRest(page)
  expect(await models(page)).toBe(0)
  expect(errors).toEqual([])
})

test('after a zoom the stage draws no more than the steps of the turn, when the model has gone the stage rests, and with less motion asked the stage draws no frame while the model stands', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  await modelAtTheMiddle(page)
  await page.mouse.wheel(0, -240)
  await viewAtRest(page)
  const before = await modelSays(page)
  const watched = await stageDraws(page, WATCHED)
  expect((await modelSays(page)).turned).toBeGreaterThan(before.turned)
  expect(watched.frames).toBeLessThanOrEqual(MOST_STEPS_A_SECOND * watched.seconds)
  expect(await models(page)).toBe(1)
  await leaveTheStage(page)
  await expect.poll(async () => (await stageDraws(page, WATCHED)).frames, { timeout: 6 * WATCHED }).toBe(0)
  expect(errors).toEqual([])

  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errorsWithLess = await openApp(page, SAMPLE)
  await viewAtRest(page)
  await modelAtTheMiddle(page)
  await pressChord(page, '=', 'windows')
  await viewAtRest(page)
  await expect.poll(async () => (await stageDraws(page, WATCHED)).frames, { timeout: 6 * WATCHED }).toBe(0)
  expect(await models(page)).toBe(1)
  expect((await modelSays(page)).turned).toBe(0)
  expect(errorsWithLess).toEqual([])
})

/** The box on the page of everything that a shape draws. */
const shapeBoxOnPage = (page: Page, id: string): Promise<PageBox> =>
  page.evaluate((nodeId) => {
    const root = window.__app.bridge.root!
    const shape = root.scene.getObjectByName(`node:${nodeId}`)!
    const canvas = root.gl.domElement.getBoundingClientRect()
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
    shape.updateWorldMatrix(true, true)
    shape.traverse((part: any) => {
      if (!part.geometry || !part.visible) return
      part.geometry.computeBoundingBox()
      const { min, max } = part.geometry.boundingBox
      for (const x of [min.x, max.x])
        for (const y of [min.y, max.y])
          for (const z of [min.z, max.z]) {
            const seen = shape.position.clone().set(x, y, z).applyMatrix4(part.matrixWorld).project(root.camera)
            box.left = Math.min(box.left, canvas.left + ((seen.x + 1) / 2) * canvas.width)
            box.right = Math.max(box.right, canvas.left + ((seen.x + 1) / 2) * canvas.width)
            box.top = Math.min(box.top, canvas.top + ((1 - seen.y) / 2) * canvas.height)
            box.bottom = Math.max(box.bottom, canvas.top + ((1 - seen.y) / 2) * canvas.height)
          }
    })
    return box
  }, id)

/** Over this shape the model is no narrower after each of five notches of the wheel; one fewer is held. */
const NOTCHES_HELD = 4

test('zooming in with the pointer on the shape, the small model does not get smaller from one notch to the next, stands clear of its shape and whole on the stage, and zooming out again it does not get larger and ends as wide as it came', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const agent = await shapeNamed(page, AGENT)
  const hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  await modelOnPage(page)
  await noteSizes(page)
  const came = await roundWidth(page)

  /** One notch of the wheel under the hand, which stays where it is; how wide the model is once the view rests and the model is whole. */
  const afterNotch = async (nearer: boolean): Promise<number> => {
    const before = { zoom: await zoomNow(page), turned: (await modelSays(page)).turned }
    await page.mouse.wheel(0, nearer ? -100 : 100)
    await viewAtRest(page)
    const zoom = await zoomNow(page)
    expect(nearer ? zoom / before.zoom : before.zoom / zoom).toBeCloseTo(1.2, 1)
    expect(await models(page)).toBe(1)
    const model = await modelOnPage(page)
    wholeNearHand(model, hand)
    expect(meet(model, await shapeBoxOnPage(page, agent))).toBe(false)
    expect(await underTheHand(page)).toBe(agent)
    expect((await modelSays(page)).turned).toBeGreaterThanOrEqual(before.turned)
    return roundWidth(page)
  }

  let wide = came
  for (let notch = 1; notch <= NOTCHES_HELD; notch++) {
    const now = await afterNotch(true)
    expect(now).toBeGreaterThan(notch === 1 ? came : wide - 1)
    wide = now
  }
  for (let notch = 1; notch <= NOTCHES_HELD; notch++) {
    const now = await afterNotch(false)
    expect(now).toBeLessThan(wide + 1)
    wide = now
  }
  expect(Math.abs(wide - came)).toBeLessThanOrEqual(3)
  // The same model all the way: it was never drawn under its size again.
  expect(await sizesNoted(page)).toEqual([1])
  expect(errors).toEqual([])
})

/** What the stage drew of the small model in a frame: how far down the page the middle of the round that holds it is, and what the model says of itself. */
interface ModelFrame {
  y: number
  /** It stands: it is not on its way to another side of its shape. */
  whole: boolean
  turned: number
  inHand: boolean
  /** The card beside the pointer is on the page. */
  card: boolean
}

/** Notes, from now on, every frame in which the small model is drawn. */
const noteModelFrames = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const frames: ModelFrame[] = []
    ;(window as unknown as { modelFrames: ModelFrame[] }).modelFrames = frames
    const root = window.__app.bridge.root!
    const holder = root.scene.getObjectByName('miniature')!
    const look = () => {
      const round = holder.getObjectByName('miniature-press')
      if (holder.visible && round) {
        const canvas = root.gl.domElement.getBoundingClientRect()
        round.updateWorldMatrix(true, false)
        const middle = round.getWorldPosition(holder.position.clone()).project(root.camera)
        const card = document.querySelector<HTMLElement>('.whatis')
        const looks = card ? getComputedStyle(card) : null
        frames.push({
          y: canvas.top + ((1 - middle.y) / 2) * canvas.height,
          whole: holder.userData.whole === true,
          turned: holder.userData.turned ?? 0,
          inHand: holder.userData.inHand === true,
          card: looks !== null && looks.visibility !== 'hidden' && looks.opacity !== '0',
        })
      }
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
/** The frames noted so far: like `sizesNoted`, the answer waits one frame and holds what the stage drew last. */
const modelFramesNoted = (page: Page): Promise<ModelFrame[]> =>
  page.evaluate(() => new Promise<ModelFrame[]>((done) => requestAnimationFrame(() => done((window as unknown as { modelFrames: ModelFrame[] }).modelFrames))))

/** At how many places the model was drawn on its way: the frames in which it did not stand, between where it stood before them and where it stands in the last frame. */
function placesOnItsWay(frames: readonly ModelFrame[]): number {
  const first = frames.findIndex((frame) => !frame.whole)
  if (first < 1) return 0
  const [from, to] = [frames[first - 1].y, frames[frames.length - 1].y]
  const between = (y: number): boolean => y > Math.min(from, to) + 1 && y < Math.max(from, to) - 1
  return new Set(frames.filter((frame) => !frame.whole && between(frame.y)).map((frame) => Math.round(frame.y))).size
}

test('zooming in with the pointer on the shape, the small model glides to the side with more room, turning on, and is seen on its way there; zoomed back out it glides back to the side it came on', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  const agent = await shapeNamed(page, AGENT)
  const hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)
  await modelOnPage(page)
  await noteSizes(page)
  await noteModelFrames(page)
  const came = await roundWidth(page)

  /** Which side of its shape the model stands on, once it stands. */
  const side = async (): Promise<'over' | 'under' | 'beside'> => {
    const model = await modelOnPage(page)
    const shape = await shapeBoxOnPage(page, agent)
    return model.bottom <= shape.top ? 'over' : model.top >= shape.bottom ? 'under' : 'beside'
  }
  /** One notch of the wheel under the hand, which stays where it is: the side the model stands on once the view rests, and the frames since the notch. */
  const afterNotch = async (nearer: boolean, ends?: 'over'): Promise<{ stands: string; frames: ModelFrame[] }> => {
    const from = (await modelFramesNoted(page)).length
    await page.mouse.wheel(0, nearer ? -100 : 100)
    await viewAtRest(page)
    if (ends) await expect.poll(side, { timeout: SOON }).toBe(ends)
    const stands = await side()
    expect(await models(page)).toBe(1)
    // It never came in hand: the shape stays the thing under a pointer that the model passed.
    expect(await underTheHand(page)).toBe(agent)
    expect(await cursor(page)).not.toBe('pointer')
    return { stands, frames: (await modelFramesNoted(page)).slice(from - 1) }
  }
  /** A glide was seen in those frames: at two places or more on its way, turning on, with no card of the pointer on the page. */
  const glided = (frames: readonly ModelFrame[]): void => {
    expect(placesOnItsWay(frames)).toBeGreaterThanOrEqual(2)
    const first = frames.findIndex((frame) => !frame.whole)
    expect(frames[frames.length - 1].turned).toBeGreaterThan(frames[first - 1].turned)
    expect(frames.filter((frame) => !frame.whole && frame.card)).toEqual([])
  }

  expect(await side()).toBe('over')
  let stood = 'over'
  let glidesDown = 0
  for (let notch = 1; notch <= NOTCHES_HELD; notch++) {
    const { stands, frames } = await afterNotch(true)
    if (stood === 'over' && stands === 'under') {
      glided(frames)
      glidesDown++
    } else expect(stands).toBe(stood)
    stood = stands
  }
  // It took the side with more room once, and glided there.
  expect([stood, glidesDown]).toEqual(['under', 1])

  // Wider than it came it keeps that side through the notches out; as wide as it came, with the view at rest, it glides back.
  for (let notch = 1; notch < NOTCHES_HELD; notch++) expect((await afterNotch(false)).stands).toBe('under')
  glided((await afterNotch(false, 'over')).frames)
  expect(Math.abs((await roundWidth(page)) - came)).toBeLessThanOrEqual(3)
  const model = await modelOnPage(page)
  wholeNearHand(model, hand)
  expect(meet(model, await shapeBoxOnPage(page, agent))).toBe(false)

  const all = await modelFramesNoted(page)
  // It turned on all the way and never came in hand; the same model, never drawn under its size again.
  expect(all.every((frame, at) => at === 0 || frame.turned >= all[at - 1].turned)).toBe(true)
  expect(all.filter((frame) => frame.inHand)).toEqual([])
  expect(await sizesNoted(page)).toEqual([1])
  expect(errors).toEqual([])
})
