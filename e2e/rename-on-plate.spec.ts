import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodeCount, openApp, viewAtRest } from './helpers.ts'

/*
 * Rename in the 3D view where the name of the shape is read on a plate beside it, since the next shape stands before
 * the place where it lies: the field opens over the plate, goes with the shape as the view turns, and the new name
 * stands where the old one stood. A name that is read where it lies has its field there.
 *
 * A bakery: "Oven" stands behind "Counter" as the usual view has them. The plates are read from the page's own
 * record (the group `shape-names`, src/scene/names/ShapeNames.tsx).
 */

test.use({ viewport: { width: 1800, height: 1200 } })

interface Box {
  x: number
  y: number
  width: number
  height: number
}

async function bakery(page: Page): Promise<void> {
  await openApp(page, 'sample=tiny&theme=light&mode=3d')
  await page.evaluate(() => window.__app.runCommand('file.new'))
  await expect.poll(() => nodeCount(page)).toBe(0)
  await page.evaluate(() => {
    const { useDoc, runCommand, useUI } = window.__app
    const layer = useDoc.getState().doc.layers[0].id
    const put = (concept: string, label: string, x: number, z: number) => useDoc.getState().addNode({ concept, layerId: layer, x, z, label })
    put('client', 'Baker', 120, 0)
    put('service', 'Oven', 340, -80)
    put('service', 'Counter', 340, 80)
    useUI.getState().clearSelection()
    runCommand('view.fit')
  })
  await viewAtRest(page)
}

const select = (page: Page, label: string) =>
  page.evaluate((label) => {
    const { useDoc, useUI } = window.__app
    const nodes = Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>
    useUI.setState({ selection: { nodeIds: [nodes.find((node) => node.label === label)!.id], edgeIds: [] } })
  }, label)

/** The plate of the name of a shape, in pixels of the page; null where the name has none. */
const plateOf = (page: Page, label: string): Promise<{ place: string; box: Box } | null> =>
  page.evaluate((label) => {
    const { bridge, useDoc } = window.__app
    const nodes = useDoc.getState().doc.nodes as Record<string, { label: string }>
    const plate = bridge.root!.scene.getObjectByName('shape-names')!.children.find((one: { name: string }) => one.name.startsWith('name:') && nodes[one.name.slice(5)]?.label === label)
    if (!plate?.visible || plate.userData.shown !== 1) return null
    const { left, top } = bridge.root!.gl.domElement.getBoundingClientRect()
    const { box } = plate.userData
    return { place: plate.userData.place, box: { ...box, x: box.x + left, y: box.y + top } }
  }, label)

/** The shape as it is seen, in pixels of the page. */
const seenShape = (page: Page, label: string): Promise<Box> =>
  page.evaluate((label) => {
    const { bridge, useDoc } = window.__app
    const nodes = useDoc.getState().doc.nodes as Record<string, { label: string }>
    const { left, top } = bridge.root!.gl.domElement.getBoundingClientRect()
    const shapes = bridge.root!.scene.getObjectByName('shape-names')!.userData.shapes as Array<{ id: string; box: Box }>
    const { box } = shapes.find(({ id }) => nodes[id].label === label)!
    return { ...box, x: box.x + left, y: box.y + top }
  }, label)

const field = (page: Page): Promise<Box> => page.getByTestId('label-editor').boundingBox() as Promise<Box>
const middle = ({ x, y, width, height }: Box) => ({ x: x + width / 2, y: y + height / 2 })

test('the field opens over the plate, stays by its shape while the view turns, and the new name stands there', async ({ page }) => {
  await bakery(page)
  await select(page, 'Oven')
  await expect.poll(async () => (await plateOf(page, 'Oven'))?.place).toBe('over')
  const { box } = (await plateOf(page, 'Oven'))!
  await page.keyboard.press('Shift+Enter')
  await expect(page.getByTestId('label-editor')).toHaveCSS('opacity', '1')
  const opened = middle(await field(page))
  expect(Math.abs(opened.x - middle(box).x)).toBeLessThan(3)
  expect(Math.abs(opened.y - middle(box).y)).toBeLessThan(3)

  await page.evaluate(() => {
    const { camera } = window.__app.bridge
    const { position, target, ...pose } = camera.getPose()
    const [x, z, turn] = [position[0] - target[0], position[2] - target[2], 0.35]
    return camera.setPose({ ...pose, target, position: [target[0] + x * Math.cos(turn) - z * Math.sin(turn), position[1], target[2] + x * Math.sin(turn) + z * Math.cos(turn)] }, { animate: false })
  })
  await viewAtRest(page)
  const [shape, turned] = [await seenShape(page, 'Oven'), await field(page)]
  expect(Math.abs(middle(turned).x - opened.x)).toBeGreaterThan(20)
  expect(Math.abs(middle(turned).x - middle(shape).x)).toBeLessThan(3)
  expect(shape.y - (turned.y + turned.height)).toBeGreaterThan(-6)
  expect(shape.y - (turned.y + turned.height)).toBeLessThan(10)

  await page.keyboard.type('Bread oven')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await plateOf(page, 'Bread oven'))?.place).toBe('over')
  const now = middle((await plateOf(page, 'Bread oven'))!.box)
  expect(Math.abs(now.x - middle(turned).x)).toBeLessThan(3)
  expect(Math.abs(now.y - middle(turned).y)).toBeLessThan(3)
})

test('a name keeps the place of its plate through a rename where another place has come free', async ({ page }) => {
  await bakery(page)
  await select(page, 'Oven')
  const pan = (by: number) =>
    page.evaluate((by) => {
      const { camera } = window.__app.bridge
      const { position, target, ...pose } = camera.getPose()
      return camera.setPose({ ...pose, position: [position[0] + by, position[1], position[2] + by], target: [target[0] + by, target[1], target[2] + by] }, { animate: false })
    }, by)
  // Up the page until there is no room over the oven, and back.
  let panned = 0
  while (panned < 1200 && (await plateOf(page, 'Oven'))?.place !== 'right') {
    await pan(20)
    panned += 20
    await viewAtRest(page)
    await page.waitForTimeout(250)
  }
  expect((await plateOf(page, 'Oven'))?.place).toBe('right')
  await pan(-panned)
  await viewAtRest(page)
  await page.waitForTimeout(500)
  expect((await plateOf(page, 'Oven'))?.place).toBe('right')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('Stove')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await plateOf(page, 'Stove')) !== null).toBe(true)
  expect((await plateOf(page, 'Stove'))?.place).toBe('right')
})

test('a name that is read where it lies has its field there', async ({ page }) => {
  await bakery(page)
  await select(page, 'Counter')
  await viewAtRest(page)
  expect(await plateOf(page, 'Counter')).toBeNull()
  await page.keyboard.press('Shift+Enter')
  await expect(page.getByTestId('label-editor')).toHaveCSS('opacity', '1')
  const [shape, at] = [await seenShape(page, 'Counter'), await field(page)]
  // Under the shape, in the drawing's own size.
  expect(middle(at).y).toBeGreaterThan(middle(shape).y)
  await expect(page.getByTestId('label-editor')).not.toHaveAttribute('data-cramped')
})
