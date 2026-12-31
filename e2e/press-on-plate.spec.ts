import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodeCount, openApp, viewAtRest } from './helpers.ts'
import { bakery, middle, plateOf } from './namePlateOnStage.ts'

/*
 * A name that is read on its plate is part of its shape for the pointer: the hover, the press, the double click, the
 * menu of the right button and a drag there are the shape's, whatever the plate lies over. The bakery and its plates:
 * namePlateOnStage.ts.
 */

test.use({ viewport: { width: 1800, height: 1200 } })

/** The labels of the shapes that are pointed at and selected, and the name of the menu that is open. */
const inHand = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const nodes = useDoc.getState().doc.nodes as Record<string, { label: string }>
    const { hoveredNodeId, selection, dialog } = useUI.getState()
    return { pointed: hoveredNodeId ? nodes[hoveredNodeId].label : null, selected: selection.nodeIds.map((id: string) => nodes[id].label), dialog }
  })

const placeOf = (page: Page, label: string) =>
  page.evaluate((label) => {
    const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ label: string; position: { x: number; z: number } }>
    return nodes.find((node) => node.label === label)!.position
  }, label)

/** Puts the pointer on the middle of the plate of a name, and answers where that is. */
async function onto(page: Page, label: string): Promise<{ x: number; y: number }> {
  await expect.poll(async () => (await plateOf(page, label)) !== null).toBe(true)
  const at = middle((await plateOf(page, label))!.box)
  await page.mouse.move(at.x - 3, at.y)
  await page.mouse.move(at.x, at.y)
  return at
}

test('the pointer on the plate of a name points at its shape, a click selects it and the right button opens its menu', async ({ page }) => {
  await bakery(page)
  const at = await onto(page, 'Oven')
  await expect.poll(async () => (await inHand(page)).pointed).toBe('Oven')
  // The name stays where the pointer found it.
  await page.waitForTimeout(500)
  expect(middle((await plateOf(page, 'Oven'))!.box)).toEqual(at)
  await page.mouse.click(at.x, at.y)
  expect((await inHand(page)).selected).toEqual(['Oven'])

  await page.mouse.move(20, 600)
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await inHand(page)).selected).toEqual([])
  const again = await onto(page, 'Oven')
  await page.mouse.click(again.x, again.y, { button: 'right' })
  await expect(page.getByRole('menu', { name: 'Shape menu' })).toBeVisible()
  expect((await inHand(page)).selected).toEqual(['Oven'])
})

test('two clicks on the plate of a name open the options of its shape and make no box', async ({ page }) => {
  await bakery(page)
  const at = await onto(page, 'Oven')
  await page.mouse.dblclick(at.x, at.y)
  await expect(page.getByRole('dialog', { name: 'Oven: options' })).toBeVisible()
  expect(await nodeCount(page)).toBe(3)
})

test('a drag that begins on the plate of a name moves the shape, and one with the right button turns the view', async ({ page }) => {
  await bakery(page)
  const camera = () => page.evaluate(() => window.__app.bridge.camera.getPose().position as number[])
  const [stood, from] = [await camera(), await placeOf(page, 'Oven')]
  let at = await onto(page, 'Oven')
  await page.mouse.down()
  await page.mouse.move(at.x - 60, at.y - 20, { steps: 4 })
  await page.mouse.up()
  const now = await placeOf(page, 'Oven')
  expect(Math.hypot(now.x - from.x, now.z - from.z)).toBeGreaterThan(20)
  expect(await camera()).toEqual(stood)

  await page.keyboard.press('Escape')
  await viewAtRest(page)
  at = await onto(page, 'Oven')
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(at.x + 80, at.y, { steps: 4 })
  await page.mouse.up({ button: 'right' })
  expect(await camera()).not.toEqual(stood)
  expect(await placeOf(page, 'Oven')).toEqual(now)
})

test('in the flat view, drawn so small that names are read on plates, a click there selects the shape too', async ({ page }) => {
  await bakery(page)
  await page.evaluate(() => {
    window.__app.useUI.getState().setViewMode('2d')
    window.__app.runCommand('view.fit')
  })
  await viewAtRest(page)
  await page.evaluate(() => window.__app.bridge.camera.zoomTo(35, { animate: false }))
  await viewAtRest(page)
  const at = await onto(page, 'Baker')
  await page.mouse.click(at.x, at.y)
  expect((await inHand(page)).selected).toEqual(['Baker'])
})

test('a name that is read where it lies is its shape’s to press, as one on a plate is', async ({ page }) => {
  await bakery(page)
  expect(await plateOf(page, 'Baker')).toBeNull()
  const at = await page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const baker = (Object.values(useDoc.getState().doc.nodes) as Array<{ label: string; position: { x: number; z: number }; size: { depth: number } }>).find((node) => node.label === 'Baker')!
    const { camera, gl, scene } = bridge.root!
    const { left, top, width, height } = gl.domElement.getBoundingClientRect()
    const point = scene.position.clone().set(baker.position.x, 0, baker.position.z + baker.size.depth / 2 + 16).project(camera)
    return { x: left + ((point.x + 1) / 2) * width, y: top + ((1 - point.y) / 2) * height }
  })
  await page.mouse.move(at.x - 3, at.y)
  await page.mouse.click(at.x, at.y)
  expect((await inHand(page)).selected).toEqual(['Baker'])
})

/** The connectors of the drawing, each as "from > to". */
const joined = (page: Page) =>
  page.evaluate(() => {
    const { nodes, edges } = window.__app.useDoc.getState().doc
    return (Object.values(edges) as Array<{ source: { nodeId: string }; target: { nodeId: string } }>).map((edge) => `${nodes[edge.source.nodeId].label} > ${nodes[edge.target.nodeId].label}`)
  })

/** Stands the bakery's Oven and Counter in a zone, and lets the view come to rest again. */
async function inAKitchen(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    useDoc.getState().addNode({ kind: 'zone', layerId: useDoc.getState().doc.layers[0].id, x: 360, z: 0, size: { width: 420, depth: 460 }, label: 'Kitchen' })
    useUI.getState().clearSelection()
    window.__app.runCommand('view.fit')
  })
  await viewAtRest(page)
}

const plateIsUp = (page: Page, label: string) => expect.poll(async () => (await plateOf(page, label)) !== null).toBe(true)

for (const view of ['3d', 'flat'] as const) {
  test(`a connector of the Connector tool ends at the shape on whose name it is let go, not at the zone behind it: ${view}`, async ({ page }) => {
    await bakery(page)
    await inAKitchen(page)
    if (view === 'flat') {
      await page.evaluate(() => window.__app.useUI.getState().setViewMode('2d'))
      await page.evaluate(() => window.__app.runCommand('view.fit'))
      await viewAtRest(page)
      await page.evaluate(() => window.__app.bridge.camera.zoomTo(35, { animate: false }))
      await viewAtRest(page)
    }
    await plateIsUp(page, 'Oven')
    await page.evaluate(() => window.__app.runCommand('tool.connect'))
    const from = await page.evaluate(() => {
      const { bridge, useDoc } = window.__app
      const baker = (Object.values(useDoc.getState().doc.nodes) as Array<{ label: string; position: { x: number; z: number } }>).find((node) => node.label === 'Baker')!
      const { camera, gl, scene } = bridge.root!
      const { left, top, width, height } = gl.domElement.getBoundingClientRect()
      const point = scene.position.clone().set(baker.position.x, 0, baker.position.z).project(camera)
      return { x: left + ((point.x + 1) / 2) * width, y: top + ((1 - point.y) / 2) * height }
    })
    const to = middle((await plateOf(page, 'Oven'))!.box)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 3 })
    await page.mouse.move(to.x, to.y, { steps: 3 })
    // Its shape is lit while the pointer is on the name.
    const lit = await page.evaluate(async () => {
      const { useVisuals } = await import(/* @vite-ignore */ '/src/scene/interaction/visuals.ts' as string)
      return window.__app.useDoc.getState().doc.nodes[useVisuals.getState().connection?.targetId]?.label
    })
    expect(lit).toBe('Oven')
    await page.mouse.up()
    await expect.poll(() => joined(page)).toEqual(['Baker > Oven'])
  })
}

/** How high a shape stands. */
const heightOf = (page: Page, label: string) =>
  page.evaluate((label) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ label: string; size: { height: number } }>).find((node) => node.label === label)!.size.height, label)

/** Where the middle of a handle of the selected shape is, in pixels of the page. */
const handleAt = (page: Page, id: string) =>
  page.evaluate((id) => (window as unknown as { __appHandles: { list(): Array<{ id: string; x: number; y: number }> } }).__appHandles.list().find((handle) => handle.id === id)!, id)

test.describe('a name that stands where the handle for the height of its shape comes up', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  // In this example "Conversation" is read to the right of its shape, at the corner where that handle stands.
  const NAME = 'Conversation'
  const open = async (page: Page) => {
    await openApp(page, 'sample=agent-platform-2027&mode=3d&shell=full&app=basic')
    await viewAtRest(page)
    await plateIsUp(page, NAME)
  }

  test('two clicks on it open the options of the shape', async ({ page }) => {
    await open(page)
    const at = await onto(page, NAME)
    await page.mouse.click(at.x, at.y)
    // The handles are up before the second click comes.
    await expect.poll(() => page.evaluate(() => (window as unknown as { __appHandles: { list(): unknown[] } }).__appHandles.list().length)).toBeGreaterThan(0)
    await page.mouse.dblclick(at.x, at.y)
    await expect(page.getByRole('dialog', { name: `${NAME}: options` })).toBeVisible()
  })

  test('two clicks open the options of a shape whose name steps aside at the first and leaves the place to a connection dot', async ({ page }) => {
    const LEAVES = 'Is it still going on?'
    await openApp(page, 'sample=ransomware-in-a-cloud-account&mode=3d&shell=full&app=basic')
    await viewAtRest(page)
    await plateIsUp(page, LEAVES)
    const [at, shapes] = [await onto(page, LEAVES), await nodeCount(page)]
    await page.mouse.dblclick(at.x, at.y)
    await expect(page.getByRole('dialog', { name: `${LEAVES}: options` })).toBeVisible()
    expect(await nodeCount(page)).toBe(shapes)
  })

  test('with the shape selected a drag of it moves the shape, and the handle beside it still changes the height', async ({ page }) => {
    await open(page)
    let at = await onto(page, NAME)
    await page.mouse.click(at.x, at.y)
    await page.mouse.move(20, 600)
    const [stood, tall] = [await placeOf(page, NAME), await heightOf(page, NAME)]
    at = await onto(page, NAME)
    await page.mouse.down()
    await page.mouse.move(at.x - 20, at.y + 30, { steps: 4 })
    await page.mouse.up()
    const now = await placeOf(page, NAME)
    expect(Math.hypot(now.x - stood.x, now.z - stood.z)).toBeGreaterThan(10)
    expect(await heightOf(page, NAME)).toBe(tall)

    await viewAtRest(page)
    const grip = await handleAt(page, 'height')
    await page.mouse.move(grip.x - 1, grip.y)
    await page.mouse.move(grip.x, grip.y)
    await page.mouse.down()
    await page.mouse.move(grip.x, grip.y - 40, { steps: 4 })
    await page.mouse.up()
    expect(await heightOf(page, NAME)).toBeGreaterThan(tall)
  })
})
