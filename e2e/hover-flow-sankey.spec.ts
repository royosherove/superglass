import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { paste, tableOf } from './sankeyKit.ts'

/**
 * While the card of a bar of a Sankey is up, its bands wear no mark of the pointer: no dot moves along a band
 * and, where less motion is asked, no arrowhead stands on one. The fade of the bands that are neither up nor
 * down the flow says the flow alone. A plain connector of the bar keeps its dots. On a Sankey made by a pasted
 * table, by a real pointer, in the flat view and in 3D. Everything is read from the scene: what the one mesh
 * of the marks says of itself, how many marks stand on it, and how strongly the bands are drawn.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Two flows of one Sankey: what "Kiln" takes and feeds, and "Sand" to "Glass", which is neither up nor down the flow from "Kiln". */
const WORKS: ReadonlyArray<readonly [string, string, number]> = [
  ['Quarry', 'Kiln', 40],
  ['Pit', 'Kiln', 25],
  ['Kiln', 'Bricks', 45],
  ['Kiln', 'Tiles', 20],
  ['Sand', 'Glass', 30],
]

/** The small map in the card that came to the pointer. */
const MAP = '.whatis .neighbours'

/** The whole drawing in view, at rest. */
async function fitted(page: Page): Promise<void> {
  await page.evaluate(() => window.__app.runCommand('view.fit'))
  await viewAtRest(page)
}

/** The app with that Sankey made by a pasted table, nothing selected and the whole drawing in view. */
async function made(page: Page, mode: '2d' | '3d'): Promise<string[]> {
  const errors = await openApp(page, `sample=tiny&mode=${mode}`)
  await paste(page, tableOf(WORKS))
  await expect(page.getByText(`Made a Sankey from ${WORKS.length} rows.`)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.length)).toBe(0)
  await fitted(page)
  return errors
}

/** Where the middle of the top of the shape with this name is on the page. */
const topOf = (page: Page, name: string) =>
  page.evaluate((label) => {
    const { useDoc, bridge } = window.__app
    const node = Object.values(useDoc.getState().doc.nodes as Record<string, { id: string; label: string; position: { x: number; z: number }; size: { height: number } }>).find((shape) => shape.label === label)
    if (!node) throw new Error(`No shape named ${label}`)
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const top = bridge.root!.scene.getObjectByName(`node:${node.id}`)!.getWorldPosition(camera.position.clone()).y + node.size.height
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(node.position.x, top, node.position.z).project(camera)
    return { x: stage.left + ((v.x + 1) / 2) * stage.width, y: stage.top + ((1 - v.y) / 2) * stage.height }
  }, name)

/** The hand brings the pointer to rest on the top of a shape, and its card comes with its small map. */
async function restOn(page: Page, name: string): Promise<void> {
  await viewAtRest(page)
  const at = await topOf(page, name)
  await page.mouse.move(at.x - 50, at.y - 30)
  await page.mouse.move(at.x, at.y, { steps: 8 })
  await expect(page.locator(MAP)).toBeVisible()
}

/** The hand takes the pointer off the stage, and the card goes. */
async function leave(page: Page): Promise<void> {
  await page.mouse.move(2, 2, { steps: 4 })
  await expect(page.locator('.whatis')).toBeHidden()
}

/** The mesh of the marks at one moment: whether it shows, how many marks stand on it, and what it says of itself. */
const marksOf = (page: Page) =>
  page.evaluate(() => {
    type Mesh = { visible: boolean; count: number; instanceMatrix: { array: Float32Array }; userData: { flow: { connectors: number; dots: number; still: boolean; lists: number } } }
    const mesh = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): Mesh | undefined }).getObjectByName('hover-flow')!
    // A mark is the sixteen numbers of a matrix: one that does not stand now has no size.
    let standing = 0
    for (let slot = 0; slot < mesh.count; slot++) if (mesh.instanceMatrix.array[slot * 16] > 0) standing++
    const { connectors, dots, still, lists } = mesh.userData.flow
    return { visible: mesh.visible, standing, connectors, dots, still, lists }
  })

/** The marks once a list was made after `lists` of them and two readings a third of a second apart say the same. */
async function marksAtRest(page: Page, lists: number) {
  await expect.poll(async () => (await marksOf(page)).lists).toBeGreaterThan(lists)
  let was = await marksOf(page)
  await expect
    .poll(
      async () => {
        const now = await marksOf(page)
        const same = JSON.stringify(now) === JSON.stringify(was)
        was = now
        return same
      },
      { intervals: [330] },
    )
    .toBe(true)
  return was
}

/**
 * How the bands of the Sankeys are drawn: the share by which their material reads the strength of each point
 * (1: every band as strongly as its points say), and the least and the most strength that a point says.
 */
const fadeOf = (page: Page) =>
  page.evaluate(() => {
    type Bands = { name: string; material: { userData: { fade?: { value: number } } }; geometry: { getAttribute(name: string): { array: Float32Array; itemSize: number } } }
    const all = (window.__app.bridge.root!.scene.getObjectByName('sankeys')?.children ?? []) as unknown as Bands[]
    const meshes = all.filter((mesh) => mesh.name.startsWith('sankey-bands:'))
    const strengths = meshes.flatMap((mesh) => {
      const { array, itemSize } = mesh.geometry.getAttribute('color')
      return Array.from(array).filter((_, at) => at % itemSize === itemSize - 1)
    })
    return { share: Math.min(...meshes.map((mesh) => mesh.material.userData.fade?.value ?? 0)), least: Math.min(...strengths), most: Math.max(...strengths) }
  })

/** A plain shape "Yard" stands under the lowest shape of the drawing, and a plain connector joins the bar "Kiln" to it: laid through the store of the page. Answers the id of the connector. */
const yardJoined = (page: Page) =>
  page.evaluate(() => {
    const { doc, addNode, addEdge } = window.__app.useDoc.getState()
    const shapes = Object.values(doc.nodes as Record<string, { id: string; label: string; layerId: string; position: { x: number; z: number } }>)
    const kiln = shapes.find((shape) => shape.label === 'Kiln')!
    const yard = addNode({ layerId: kiln.layerId, x: kiln.position.x, z: Math.max(...shapes.map((shape) => shape.position.z)) + 300, label: 'Yard' })
    return addEdge({ source: kiln.id, target: yard }) as string | null
  })

for (const mode of ['2d', '3d'] as const) {
  test(`${mode === '2d' ? 'in the flat view' : 'in 3D'}: no dot moves on a band while the card of a bar is up and the other flow is faint; a plain connector of the bar has dots, alone`, async ({ page }) => {
    const errors = await made(page, mode)
    const { lists } = await marksOf(page)

    // The card of "Kiln" is up: a list was made for it, no band has a mark, and the bands of the other flow are faint.
    await restOn(page, 'Kiln')
    expect(await marksAtRest(page, lists)).toMatchObject({ visible: false, standing: 0, connectors: 0, dots: 0 })
    await expect.poll(() => fadeOf(page)).toMatchObject({ share: 1, most: 1 })
    expect((await fadeOf(page)).least).toBeLessThan(1)
    await leave(page)

    // One plain connector from the bar to a plain shape: its dots move, and no other connector has any.
    expect(await yardJoined(page)).not.toBeNull()
    await fitted(page)
    await restOn(page, 'Kiln')
    await expect.poll(() => marksOf(page)).toMatchObject({ visible: true, still: false, connectors: 1 })
    expect((await marksOf(page)).dots).toBeGreaterThan(0)
    await leave(page)

    // The plain shape at its other end shows the same one.
    await restOn(page, 'Yard')
    await expect.poll(() => marksOf(page)).toMatchObject({ visible: true, still: false, connectors: 1 })
    await leave(page)
    await expect.poll(async () => (await marksOf(page)).visible).toBe(false)

    expect(errors).toEqual([])
  })
}

test('where less motion is asked: no arrowhead stands on a band, and one on the plain connector of the bar', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = await made(page, '2d')
  const { lists } = await marksOf(page)

  await restOn(page, 'Kiln')
  expect(await marksAtRest(page, lists)).toMatchObject({ visible: false, standing: 0, connectors: 0, dots: 0 })
  await expect.poll(() => fadeOf(page)).toMatchObject({ share: 1, most: 1 })
  await leave(page)

  expect(await yardJoined(page)).not.toBeNull()
  await fitted(page)
  await restOn(page, 'Kiln')
  await expect.poll(() => marksOf(page)).toMatchObject({ visible: true, still: true, standing: 1, connectors: 1, dots: 1 })

  expect(errors).toEqual([])
})
