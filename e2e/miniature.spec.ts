import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { GAP } from '../src/scene/miniature/measures.ts'
import { markerOn, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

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

/** The box on the page of everything the model draws. */
const modelOnPage = (page: Page) =>
  page.evaluate(() => {
    const root = window.__app.bridge.root!
    const holder = root.scene.getObjectByName('miniature')!
    const canvas = root.gl.domElement.getBoundingClientRect()
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
    holder.updateMatrixWorld(true)
    holder.traverse((part: any) => {
      if (!part.geometry) return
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

test('a zoom under a pointer at rest takes the small model away, and it comes back when the hand moves and rests again', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)

  await page.mouse.wheel(0, 240)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(0)
  // The hand has not moved: whatever the zoom brought under the pointer, no model comes for it.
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

/** The model stands whole inside the stage, next to the hand that is on its shape, and does not cover that hand. */
function standsNextTo(model: ModelOnPage, hand: { x: number; y: number }): void {
  expect(model.left).toBeGreaterThanOrEqual(model.canvas.left)
  expect(model.right).toBeLessThanOrEqual(model.canvas.right)
  expect(model.top).toBeGreaterThanOrEqual(model.canvas.top)
  expect(model.bottom).toBeLessThanOrEqual(model.canvas.bottom)
  expect(model.right - model.left).toBeGreaterThan(180)
  expect(Math.min(Math.abs(model.bottom - hand.y), Math.abs(model.top - hand.y))).toBeLessThan(160)
  const covered = hand.x >= model.left && hand.x <= model.right && hand.y >= model.top && hand.y <= model.bottom
  expect(covered).toBe(false)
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
    // From straight above "over the shape" is beyond its far side: above it on the screen.
    expect(model.bottom).toBeLessThan(hand.y)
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
