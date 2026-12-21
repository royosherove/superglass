import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A zone that opens a diagram wears a mark in its north-east corner, and its title begins in its north-west
 * corner. Zoomed out, where the title is shown as a readable name, the title ends before the mark.
 */

const DIALOG = '.ex-dialog'
const DEPLOYMENT = 'Where a bike share runs'
/** The three devices of the example, which are zones that open a diagram: by their ids on the sheet. */
const DEVICES = ['n_phone', 'n_laptop', 'n_street'] as const
/** The payments server of the example, a zone that opens a diagram: its id on the sheet, the container that stands in it, and the two lines of its title. */
const PAYMENTS_SERVER = { id: 'n_payments_server', holds: 'n_payments', title: ['Payments server', '[Deployment node: Linux]'] }
/** The least room between a title and the mark of its zone, in pixels. */
const APART = 2
/** How many frames in a row a box is read the same before it is taken. */
const FRAMES_STILL = 3

interface Box {
  x: number
  y: number
  width: number
  height: number
}

interface Seen {
  /** The mark of the zone as the camera sees its four corners, on the page. */
  mark: Box
  /** The readable title of the zone on the page, where one is shown whole; null where the title is drawn at its own size. */
  title: Box | null
  place: string | null
}

/** The example opened from its card on the tab C4, and at rest. */
async function openCard(page: Page): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator(DIALOG).getByRole('tab', { name: 'C4', exact: true }).click()
  await (await exampleCard(page, DEPLOYMENT)).click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await viewAtRest(page)
  return errors
}

/** The names stand: the opening is over once their group says that the next drawing keeps what this one laid out. */
const namesStand = (page: Page) => page.waitForFunction(() => window.__app.bridge.root!.scene.getObjectByName('shape-names')?.userData.fresh === false, null, { timeout: 15_000 })

/** The mark and the readable title of a zone as the page shows them, once both have stood still over three frames. */
const seenOf = (page: Page, id: string): Promise<Seen> =>
  page.evaluate(
    ([zone, frames]) =>
      new Promise<Seen>((resolve) => {
        const read = (): Seen => {
          const { camera, scene, gl } = window.__app.bridge.root!
          const rect = gl.domElement.getBoundingClientRect()
          camera.updateMatrixWorld()
          const chip = scene.getObjectByName(`node:${zone}`).getObjectByName('node-badge')
          // The chip's plate is the square of half-side 1 in the chip's own frame.
          const corners = [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ].map(([x, z]) => {
            const at = chip.localToWorld(camera.position.clone().set(x, 0, z)).project(camera)
            return { x: rect.left + ((at.x + 1) / 2) * rect.width, y: rect.top + ((1 - at.y) / 2) * rect.height }
          })
          const west = Math.min(...corners.map((corner) => corner.x))
          const north = Math.min(...corners.map((corner) => corner.y))
          const mark = { x: west, y: north, width: Math.max(...corners.map((corner) => corner.x)) - west, height: Math.max(...corners.map((corner) => corner.y)) - north }
          const name = scene.getObjectByName('shape-names')?.getObjectByName(`name:${zone}`)
          const said = name?.visible && name.userData.shown === 1 ? name.userData : null
          // A name's box is in pixels of the stage.
          const title = said ? { x: rect.left + said.box.x, y: rect.top + said.box.y, width: said.box.width, height: said.box.height } : null
          return { mark, title, place: said?.place ?? null }
        }
        let was = ''
        let still = 0
        const look = () => {
          const now = read()
          const text = JSON.stringify(now)
          still = text === was ? still + 1 : 1
          was = text
          if (still >= frames) resolve(now)
          else requestAnimationFrame(look)
        }
        look()
      }),
    [id, FRAMES_STILL] as const,
  )

/** The lines of the readable title of a zone as the page shows them; none where no readable title is shown. */
const titleLinesOf = (page: Page, id: string): Promise<string[]> =>
  page.evaluate((zone) => {
    const name = window.__app.bridge.root!.scene.getObjectByName('shape-names')?.getObjectByName(`name:${zone}`)
    return name?.visible && name.userData.shown === 1 ? [...name.userData.lines] : []
  }, id)

/** Where the north edge of a shape is on the page, in the flat view. */
const northEdgeOf = (page: Page, id: string): Promise<number> =>
  page.evaluate((shape) => {
    const { useDoc, bridge } = window.__app
    const { camera, gl } = bridge.root!
    const { position, size } = useDoc.getState().doc.nodes[shape] as { position: { x: number; z: number }; size: { depth: number } }
    camera.updateMatrixWorld()
    const rect = gl.domElement.getBoundingClientRect()
    const seen = camera.position.clone().set(position.x, 0, position.z - size.depth / 2).project(camera)
    return rect.top + ((1 - seen.y) / 2) * rect.height
  }, id)

/** How far two boxes are apart along the axis on which they are furthest apart; less than nothing where they lie on each other. */
const apart = (a: Box, b: Box): number => Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), b.y - (a.y + a.height), a.y - (b.y + b.height))

test('in “Where a bike share runs” the title of each device that opens ends before the mark of its zone, in the flat view as the example opens and in 3D', async ({ page }) => {
  const errors = await openCard(page)
  await namesStand(page)

  for (const id of DEVICES) {
    const { mark, title, place } = await seenOf(page, id)
    expect(title, `the title of ${id} is shown as a readable name as the example opens`).not.toBeNull()
    expect(place, `the title of ${id} stands in the corner of its zone`).toBe('corner')
    expect(apart(title!, mark), `the title of ${id} ends before the mark of its zone`).toBeGreaterThanOrEqual(APART)
  }

  await page.keyboard.press('3')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode)).toBe('3d')
  await viewAtRest(page)
  await namesStand(page)

  for (const id of DEVICES) {
    const { mark, title } = await seenOf(page, id)
    // In 3D a zone may be so small on the screen that no word of its title fits before the mark: the title then
    // stands at another of its places, or no readable name stands for it.
    if (title) expect(apart(title, mark), `in 3D the title of ${id} keeps clear of the mark of its zone`).toBeGreaterThanOrEqual(APART)
  }
  expect(errors).toEqual([])
})

test('in “Where a bike share runs” the title of the payments server stands in two lines as the example opens: its name and under it the line in square brackets, before the mark of the zone and north of the container in it', async ({ page }) => {
  const errors = await openCard(page)
  await namesStand(page)

  const { mark, title, place } = await seenOf(page, PAYMENTS_SERVER.id)
  expect(place, 'the title stands in the corner of its zone').toBe('corner')
  expect(await titleLinesOf(page, PAYMENTS_SERVER.id)).toEqual(PAYMENTS_SERVER.title)
  expect(apart(title!, mark), 'the title ends before the mark of its zone').toBeGreaterThanOrEqual(APART)
  expect(title!.y + title!.height, 'the title ends north of the container in the zone').toBeLessThanOrEqual(await northEdgeOf(page, PAYMENTS_SERVER.holds))
  expect(errors).toEqual([])
})
