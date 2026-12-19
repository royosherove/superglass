import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, settled, viewAtRest } from './helpers.ts'

/**
 * A bar of a Sankey is made taller where a shape is: in the 3D view by the handle beside the picked bar (an
 * upright capsule on a post, listed as `height`). Real pointer and keys on the budget of the unit rows (eight
 * amounts, nine bars in three columns), laid into the store of the page as ./sankey-3d.spec.ts lays it.
 * Held: the bar wears that handle and none that would resize or turn it; a pull makes it taller and nothing
 * else of it changes; the plate says the height; Escape puts it back; a pull is one step of Undo; a double
 * click on the handle gives the keyboard to the field "Height" of the card; a changed amount lays the bar
 * again as tall as it was left; and the file that is written and read again keeps the height.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const HELPERS = ['/src/geometry/testing/sankeys.ts', '/src/model/testing/sankeys.ts', '/src/model/sankey.ts']
const FILE = '/src/model/validate.ts'
const BAR = 'Rent'
/** A height typed into the card: on no step of the grid, so that only the field can have set it. */
const TYPED = 67

interface OnPage {
  x: number
  y: number
}

interface Bar {
  position: { x: number; z: number }
  size: { width: number; depth: number; height: number }
  rotation: number
}

/** Lays the budget flat and fits the view to it. */
async function layBudget(page: Page): Promise<void> {
  await page.evaluate(async (paths) => {
    const [{ settledInto }, { budget, sankeyRecord }, { withSankey }] = await Promise.all(paths.map((path) => import(path)))
    const { useDoc, bridge } = window.__app
    useDoc.getState().setDocument(settledInto(withSankey(budget(), sankeyRecord())))
    bridge.camera?.fit('all', { animate: false })
  }, HELPERS)
  await viewAtRest(page)
  await settled(page)
}

/** The handles are drawn by the scene, so the app lists where each one is on the page (src/scene/handles/registry.ts). */
const handles = (page: Page) =>
  page.evaluate(() => (window as unknown as { __appHandles: { list(): Array<OnPage & { id: string }> } }).__appHandles.list())
const heightHandle = async (page: Page) => (await handles(page)).find((one) => one.id === 'height') ?? null

const bar = (page: Page) => page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id] as Bar, BAR)
const heightOf = async (page: Page) => (await bar(page)).size.height
/** How tall the record of the Sankey says the bar by hand: null where it says no height. */
const saidByHand = (page: Page) =>
  page.evaluate(
    async ([path, id]) => {
      const { sankeyOf } = await import(path)
      return (sankeyOf(window.__app.useDoc.getState().doc, 'sk1')?.hand?.[id]?.height ?? null) as number | null
    },
    [HELPERS[2], BAR],
  )
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length) as Promise<number>
const plate = (page: Page, says: string | RegExp) => page.getByTestId('stage').getByText(says, { exact: true })

/** The middle of the top face of the bar on the page. */
const topOfBar = (page: Page) =>
  page.evaluate((id) => {
    const { bridge, useDoc } = window.__app
    const node = useDoc.getState().doc.nodes[id]
    const { camera, gl } = bridge.root
    camera.updateMatrixWorld()
    const p = camera.position.clone().set(node.position.x, node.size.height, node.position.z).project(camera)
    const box = gl.domElement.getBoundingClientRect()
    return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
  }, BAR) as Promise<OnPage>

/** Presses the handle of the height and takes it so many pixels up the page. The button stays down. */
async function pullUp(page: Page, by: number): Promise<void> {
  const from = (await heightHandle(page))!
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x, from.y - by, { steps: 4 })
}

test('in the 3D view a picked bar of a Sankey wears the handle of its height: a pull makes the bar taller and nothing else of it, Escape puts it back, a pull is one step of Undo, the card takes a typed height, and the file keeps it', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await layBudget(page)
  const top = await topOfBar(page)
  await page.mouse.click(top.x, top.y)
  await expect.poll(() => heightHandle(page)).not.toBeNull()

  // The bar wears the handle of its height and what moves it; nothing that would resize or turn it.
  const worn = (await handles(page)).map((one) => one.id)
  expect(worn.filter((id) => id.startsWith('resize:') || id === 'rotate' || id === 'lift')).toEqual([])
  const stood = await bar(page)
  const steps = await undoSteps(page)

  // A pull up: the bar grows while the button is down, the plate says how tall, and the record says the height.
  await pullUp(page, 60)
  await expect.poll(() => heightOf(page)).toBeGreaterThan(stood.size.height)
  const held = await heightOf(page)
  await expect(plate(page, new RegExp(`^Height ${held}\\b`))).toBeVisible()
  expect(await saidByHand(page)).toBe(held)

  // Escape while it is held: the bar of before, no word by hand and no step.
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(() => heightOf(page)).toBe(stood.size.height)
  expect(await saidByHand(page)).toBeNull()
  expect(await undoSteps(page)).toBe(steps)

  // A pull that is let go: taller, as long, as thick and where it stood, in one step.
  await pullUp(page, 60)
  await expect.poll(() => heightOf(page)).toBeGreaterThan(stood.size.height)
  await page.mouse.up()
  const taller = await bar(page)
  expect(taller).toMatchObject({ position: stood.position, rotation: 0, size: { width: stood.size.width, depth: stood.size.depth } })
  expect(await saidByHand(page)).toBe(taller.size.height)
  expect(await undoSteps(page)).toBe(steps + 1)

  // One Undo gives the bar of before, and Redo the taller one.
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => heightOf(page)).toBe(stood.size.height)
  expect(await saidByHand(page)).toBeNull()
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(() => heightOf(page)).toBe(taller.size.height)

  // A double click on the handle: the field "Height" of the card takes the keyboard, and a number typed there is the height of the bar by hand.
  const at = (await heightHandle(page))!
  await page.mouse.dblclick(at.x, at.y)
  await expect(page.locator('input[aria-label="Height"]')).toBeFocused()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(String(TYPED))
  await page.keyboard.press('Enter')
  await expect.poll(() => heightOf(page)).toBe(TYPED)
  expect(await saidByHand(page)).toBe(TYPED)

  // An amount of a band of the bar changed lays the Sankey again: the bar is longer and as tall as the hand left it.
  await page.evaluate(() => window.__app.useDoc.getState().updateEdge('e-Budget-Rent', { value: 45 }))
  await expect.poll(async () => (await bar(page)).size.depth).toBeGreaterThan(taller.size.depth)
  expect(await heightOf(page)).toBe(TYPED)

  // Saved and opened: the text of the file read again is the drawing, to the letter, and the bar is as tall.
  const same = await page.evaluate(async (path) => {
    const { parseDocument, serializeDocument } = await import(path)
    const { useDoc } = window.__app
    const text = serializeDocument(useDoc.getState().doc)
    const read = parseDocument(JSON.parse(text))
    useDoc.getState().setDocument(read.doc)
    return { warnings: read.warnings.length, kept: read.kept.length, toTheLetter: serializeDocument(useDoc.getState().doc) === text }
  }, FILE)
  expect(same).toEqual({ warnings: 0, kept: 0, toTheLetter: true })
  expect(await heightOf(page)).toBe(TYPED)
  expect(await saidByHand(page)).toBe(TYPED)
  expect(errors).toEqual([])
})
