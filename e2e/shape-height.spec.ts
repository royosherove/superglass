import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MORE } from '../src/scene/overlay/shapeMenuWords.ts'
import { openApp, shapeOnPage, ui } from './helpers.ts'
import { openUnder } from './shape-menu.ts'

/**
 * A shape's height is changed where its width and length are: in the 3D view by the handle beside the selected
 * shape (an upright capsule on a post, listed as `height`; several selected shapes follow one, at the shape
 * selected last), in both views by the right click's "Make taller" and "Make shorter", and by the field
 * "Height" of the Design tab, which a double click on the handle brings into sight. Real pointer and keys on
 * the sample "tiny": "Client" and "Route" are 28 high and "Database" 90, joined by connectors, on one layer
 * with nothing lifted or turned.
 */

/** What these tests read of the drawing on the page. */
interface Drawing {
  nodes: Record<string, { id: string; label: string; kind: string; position: { x: number; z: number }; size: { width: number; depth: number; height: number } }>
  edges: Record<string, { id: string; source: { nodeId: string }; target: { nodeId: string } }>
  settings: { snapToGrid: boolean; gridSize: number }
}

interface OnPage {
  x: number
  y: number
}

/** The handles are drawn by the scene, so the app lists where each one is on the page (src/scene/handles/registry.ts). */
interface Handles {
  list(): Array<OnPage & { id: string }>
}

const handle = (page: Page, id: string) =>
  page.evaluate((id) => (window as unknown as { __arch3dHandles: Handles }).__arch3dHandles.list().find((one) => one.id === id) ?? null, id)
const handleIds = (page: Page) =>
  page.evaluate(() => (window as unknown as { __arch3dHandles: Handles }).__arch3dHandles.list().map((one) => one.id))

const shape = (page: Page, label: string) =>
  page.evaluate((label) => Object.values((window.__arch3d.useDoc.getState().doc as Drawing).nodes).find((one) => one.label === label)!, label)
const heightOf = async (page: Page, label: string) => (await shape(page, label)).size.height
const undoSteps = (page: Page) => page.evaluate(() => window.__arch3d.useDoc.getState().past.length) as Promise<number>
/** What a dragged handle lands on: half a cell of the grid, as every handle that moves up and down. */
const step = (page: Page) =>
  page.evaluate(() => {
    const { snapToGrid, gridSize } = (window.__arch3d.useDoc.getState().doc as Drawing).settings
    return snapToGrid ? gridSize / 2 : 1
  })

/** The middle of a shape's top face on the page, in the 3D view. */
const topOf = (page: Page, label: string) =>
  page.evaluate((label) => {
    const { bridge, useDoc } = window.__arch3d
    const node = Object.values((useDoc.getState().doc as Drawing).nodes).find((one) => one.label === label)!
    const { camera, gl } = bridge.root
    camera.updateMatrixWorld()
    const p = camera.position.clone().set(node.position.x, node.size.height, node.position.z).project(camera)
    const box = gl.domElement.getBoundingClientRect()
    return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
  }, label) as Promise<OnPage>

/** The four corners of a shape's top face on the page, in the 3D view, and how many pixels up the page `rise` more height is drawn there. */
const topFaceOf = (page: Page, label: string, rise: number) =>
  page.evaluate(
    ([label, rise]) => {
      const { bridge, useDoc } = window.__arch3d
      const node = Object.values((useDoc.getState().doc as Drawing).nodes).find((one) => one.label === label)!
      const { camera, gl } = bridge.root
      camera.updateMatrixWorld()
      const box = gl.domElement.getBoundingClientRect()
      const onPage = (x: number, y: number, z: number) => {
        const p = camera.position.clone().set(x, y, z).project(camera)
        return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
      }
      const { width, depth, height } = node.size
      const corners = [-1, 1].flatMap((x) => [-1, 1].map((z) => onPage(node.position.x + (x * width) / 2, height, node.position.z + (z * depth) / 2)))
      const east = node.position.x + width / 2
      const south = node.position.z + depth / 2
      return { corners, risePixels: onPage(east, height, south).y - onPage(east, height + rise, south).y }
    },
    [label, rise] as const,
  )

/** A plate on the stage that says exactly this (the handles' words are drawn over the canvas, as text of the page). */
const plate = (page: Page, says: string | RegExp) => page.getByTestId('stage').getByText(says, { exact: true })

/** Each connector of a shape as the stage draws it: where it meets the shape and where its other end is. */
const connectorsOf = (page: Page, label: string) =>
  page.evaluate(
    async ([label, router]) => {
      const { getRoutes } = await import(/* @vite-ignore */ router)
      const doc: Drawing = window.__arch3d.useDoc.getState().doc
      const id = Object.values(doc.nodes).find((one) => one.label === label)!.id
      const routes = getRoutes(doc)
      return Object.values(doc.edges)
        .filter((edge) => edge.source.nodeId === id || edge.target.nodeId === id)
        .map((edge) => {
          const points = routes.get(edge.id).points
          return edge.source.nodeId === id ? { atShape: points[0], other: points[points.length - 1] } : { atShape: points[points.length - 1], other: points[0] }
        })
    },
    [label, '/src/geometry/routing.ts'],
  )

/** Selects a shape with a click on its top face and waits for the handle of its height. */
async function selectIn3d(page: Page, label: string): Promise<OnPage> {
  const at = await topOf(page, label)
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => handle(page, 'height')).not.toBeNull()
  return (await handle(page, 'height'))!
}

/** Presses the handle of the height and takes it `dy` pixels down the page. The button stays down. */
async function pull(page: Page, from: OnPage, dy: number): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x, from.y + dy, { steps: 10 })
}

test('in the 3D view a drag of the handle beside a shape makes it taller, in one undo step, and its connectors stay where they were', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  const at = await selectIn3d(page, 'Client')
  const before = await connectorsOf(page, 'Client')
  const steps = await undoSteps(page)
  // Beside the shape: right of every corner of its top face, level with it, and the arrow that lifts on the other side.
  const half = await step(page)
  const face = await topFaceOf(page, 'Client', half)
  const across = face.corners.map((corner) => corner.x)
  expect(at.x).toBeGreaterThan(Math.max(...across) + 20)
  expect((await handle(page, 'lift'))!.x).toBeLessThan(Math.min(...across))
  expect(at.y).toBeLessThan(Math.max(...face.corners.map((corner) => corner.y)))

  await pull(page, at, -60)
  // The shape grows while the button is down, onto the grid's half step…
  await expect.poll(() => heightOf(page, 'Client')).toBeGreaterThan(28)
  const taller = await heightOf(page, 'Client')
  expect(taller % half).toBe(0)
  // …and under the pointer: its top, with the handle on it, has risen as far as the pointer went, to the half step it lands on.
  const risen = at.y - (await handle(page, 'height'))!.y
  expect(Math.abs(risen - 60)).toBeLessThanOrEqual(face.risePixels / 2 + 2)
  await page.mouse.up()

  expect(await heightOf(page, 'Client')).toBe(taller)
  expect(await undoSteps(page)).toBe(steps + 1)
  expect(await connectorsOf(page, 'Client')).toEqual(before)

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => heightOf(page, 'Client')).toBe(28)
  expect(errors).toEqual([])
})

test('a drag of the handle down stops at 2, and Escape during a drag lands nothing', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  const at = await selectIn3d(page, 'Client')

  await pull(page, at, 320)
  await page.mouse.up()
  await expect.poll(() => heightOf(page, 'Client')).toBe(2)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => heightOf(page, 'Client')).toBe(28)

  const steps = await undoSteps(page)
  await pull(page, (await handle(page, 'height'))!, -60)
  await expect.poll(() => heightOf(page, 'Client')).toBeGreaterThan(28)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(() => heightOf(page, 'Client')).toBe(28)
  expect(await undoSteps(page)).toBe(steps)
})

test('the field "Height" of the Design tab takes a typed number, no less than 2 and no more than 100,000', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  await selectIn3d(page, 'Client')
  const field = page.locator('input[aria-label="Height"]')
  await field.scrollIntoViewIfNeeded()
  await field.click()
  /** Types a number over the one that stands there (a click and Enter leave it selected) and presses Enter. */
  const type = async (number: string) => {
    await page.keyboard.type(number)
    await page.keyboard.press('Enter')
  }

  await type('64')
  await expect.poll(() => heightOf(page, 'Client')).toBe(64)
  await type('0')
  await expect.poll(() => heightOf(page, 'Client')).toBe(2)
  // The 2 that stands there typed over itself changes nothing; the number typed next is taken whole all the same.
  await type('2')
  await type('64')
  await expect.poll(() => heightOf(page, 'Client')).toBe(64)
  await type('250000')
  await expect.poll(() => heightOf(page, 'Client')).toBe(100_000)
})

test('in the flat view a right click on a shape has "Make taller", a message says what it did, and no handle for a height stands on the stage', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const route = await shape(page, 'Route')
  const at = await shapeOnPage(page, route.id)
  await page.mouse.click(at.x, at.y, { button: 'right' })
  await openUnder(page, MORE)
  await expect(page.getByRole('menuitem', { name: /^Make shorter/ })).toBeVisible()
  await page.getByRole('menuitem', { name: /^Make taller/ }).click()

  await expect.poll(() => heightOf(page, 'Route')).toBe(36)
  // A message that is on its way out is still on the page for a moment: the one that stands is asked.
  const said = page.locator('.chrome-toast:not([data-leaving])', { hasText: 'It shows in the 3D view.' })
  await expect(said).toHaveText('Height 36. It shows in the 3D view.')
  // The shape is selected and has its handles, the one for a height not among them.
  expect(await handleIds(page)).toContain('resize:se')
  expect(await handleIds(page)).not.toContain('height')
  // The next press says what it did in the place of that message: there is one, never two.
  await page.keyboard.press('Shift+PageDown')
  await expect.poll(() => heightOf(page, 'Route')).toBe(28)
  await expect(said).toHaveText('Height 28. It shows in the 3D view.')
})

test('in the 3D view the handle says what it is: "Height 28" with the pointer elsewhere, how the height is changed under a resting pointer, and the arrow that lifts says where', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  const at = await selectIn3d(page, 'Client')
  await expect(plate(page, 'Height 28')).toBeVisible()

  await page.mouse.move(at.x, at.y)
  await expect(plate(page, /^Height 28\. Drag it, or press \S+ and \S+\. Double-click to type it\.$/)).toBeVisible()

  const lift = (await handle(page, 'lift'))!
  await page.mouse.move(lift.x, lift.y)
  await expect(plate(page, 'Lift 0. To make it taller, drag the handle on the right.')).toBeVisible()
  // The handle keeps its name meanwhile: it is what that sentence points to.
  await expect(plate(page, 'Height 28')).toBeVisible()
})

test('in the 3D view the right click\'s "Make taller" makes the shape taller and says nothing: it is seen to change', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  await selectIn3d(page, 'Client')
  const at = await topOf(page, 'Client')
  await page.mouse.click(at.x, at.y, { button: 'right' })
  await openUnder(page, MORE)
  await page.getByRole('menuitem', { name: /^Make taller/ }).click()
  await expect.poll(() => heightOf(page, 'Client')).toBe(36)
  await expect(plate(page, 'Height 36')).toBeVisible()
  await expect(page.locator('.chrome-toast')).toHaveCount(0)
})

test('several selected shapes follow one handle, at the shape selected last: a drag makes each of them as much taller, in one undo step', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  await selectIn3d(page, 'Client')
  const database = await topOf(page, 'Database')
  await page.keyboard.down('Shift')
  await page.mouse.click(database.x, database.y)
  await page.keyboard.up('Shift')
  // One handle for both, right of "Database", which was selected last; its plate says that shape's height.
  await expect.poll(async () => (await handle(page, 'height'))?.x ?? 0).toBeGreaterThan(database.x)
  expect((await handleIds(page)).filter((id) => id === 'height')).toHaveLength(1)
  await expect(plate(page, 'Height 90')).toBeVisible()
  const steps = await undoSteps(page)

  await pull(page, (await handle(page, 'height'))!, -40)
  await expect.poll(() => heightOf(page, 'Database')).toBeGreaterThan(90)
  const by = (await heightOf(page, 'Database')) - 90
  expect(await heightOf(page, 'Client')).toBe(28 + by)
  // A shape that is not selected is left alone.
  expect(await heightOf(page, 'Route')).toBe(28)
  await expect(plate(page, `Height ${90 + by} · +${by} for 2 shapes`)).toBeVisible()
  await page.mouse.up()

  expect(await undoSteps(page)).toBe(steps + 1)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => heightOf(page, 'Database')).toBe(90)
  expect(await heightOf(page, 'Client')).toBe(28)
})

/** Puts a shape where its top face is drawn under a point of the page: a neighbour that lies under a handle. */
const putUnder = (page: Page, label: string, at: OnPage) =>
  page.evaluate(
    ([label, at]) => {
      const { bridge, useDoc } = window.__arch3d
      const node = Object.values((useDoc.getState().doc as Drawing).nodes).find((one) => one.label === label)!
      const { camera, gl } = bridge.root
      camera.updateMatrixWorld()
      const box = gl.domElement.getBoundingClientRect()
      const along = (depth: number) =>
        camera.position.clone().set(((at.x - box.left) / box.width) * 2 - 1, 1 - ((at.y - box.top) / box.height) * 2, depth).unproject(camera)
      // Where the line of sight through that point meets the level of the shape's top face.
      const [near, far] = [along(-1), along(1)]
      const t = (node.size.height - near.y) / (far.y - near.y)
      useDoc.getState().updateNode(node.id, { position: { x: near.x + t * (far.x - near.x), z: near.z + t * (far.z - near.z) } })
    },
    [label, at] as const,
  )

test('a double click on the handle is the handle\'s own: the field "Height" takes the keyboard, and the neighbour under the handle is not renamed', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  const at = await selectIn3d(page, 'Client')
  await putUnder(page, 'Route', at)
  const client = await shape(page, 'Client')
  // The handle belongs to "Client" and has not moved; "Route" now lies under it.
  await expect.poll(() => handle(page, 'height')).toEqual(at)

  await page.mouse.dblclick(at.x, at.y)
  const field = page.locator('input[aria-label="Height"]')
  await expect(field).toBeFocused()
  await expect(field).toBeInViewport()
  expect(await ui<{ nodeIds: string[] }>(page, 'selection')).toMatchObject({ nodeIds: [client.id] })
  expect(await ui(page, 'editing')).toBeNull()

  // What is typed next is the height of the selected shape, not a name for the shape under the handle.
  await page.keyboard.type('64')
  await page.keyboard.press('Enter')
  await expect.poll(() => heightOf(page, 'Client')).toBe(64)
  expect((await shape(page, 'Route')).label).toBe('Route')
})

test('a text has no handle for a height: it lies flat', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  const client = await shape(page, 'Client')
  await page.evaluate((id) => window.__arch3d.useDoc.getState().updateNode(id, { kind: 'text' }), client.id)
  // A text is drawn on its layer, whatever height its shape had.
  const at = await shapeOnPage(page, client.id)
  await page.mouse.click(at.x, at.y)
  // Its other handles are up: the arrow that lifts stands beside it.
  await expect.poll(() => handleIds(page)).toContain('lift')
  expect(await handleIds(page)).not.toContain('height')
  // Its right click says why: both rows are greyed, with the reason under them.
  await page.mouse.click(at.x, at.y, { button: 'right' })
  await openUnder(page, MORE)
  for (const row of [/^Make taller/, /^Make shorter/]) {
    await expect(page.getByRole('menuitem', { name: row })).toBeDisabled()
    await expect(page.getByRole('menuitem', { name: row })).toContainText('Text lies flat: it has no height to change')
  }
})
