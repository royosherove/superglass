import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/*
 * The view "Phases" as it opens: the drawing takes its place once. Looked at in the page
 * in every frame from the Enter on, at 1280 x 720: what the test asks a few times a second misses what a person
 * sees between two asks (the drawing stood at two fifths of its size for a third of a second, and no case saw it).
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** A shape as one frame draws it: the middle of its footprint and how wide the footprint is, in pixels of the page. */
interface Drawn {
  x: number
  y: number
  width: number
}

/** From now on the page keeps how a shape is drawn in every frame (`framesOf`). */
const watchShape = (page: Page, id: string): Promise<void> =>
  page.evaluate((shape) => {
    const frames: Drawn[] = []
    ;(window as unknown as { framesOfShape: Drawn[] }).framesOfShape = frames
    const look = () => {
      const { useDoc, bridge } = window.__arch3d
      const node = useDoc.getState().doc.nodes[shape] as unknown as { position: { x: number; z: number }; size: { width: number } }
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const stage = bridge.root!.gl.domElement.getBoundingClientRect()
      const onPage = (x: number) => {
        const v = camera.position.clone().set(x, 0, node.position.z).project(camera)
        return { x: stage.left + ((v.x + 1) / 2) * stage.width, y: stage.top + ((1 - v.y) / 2) * stage.height }
      }
      const west = onPage(node.position.x - node.size.width / 2)
      const east = onPage(node.position.x + node.size.width / 2)
      frames.push({ x: (west.x + east.x) / 2, y: (west.y + east.y) / 2, width: Math.hypot(east.x - west.x, east.y - west.y) })
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }, id)

const framesOf = (page: Page) => page.evaluate(() => (window as unknown as { framesOfShape: Drawn[] }).framesOfShape)

const titleOf = (page: Page, id: string) =>
  page.evaluate((command) => (window.__arch3d.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === command)!.title, id)

test('phases made by the list of commands open their view in one glide: the drawing is never drawn smaller than it comes to rest, and once at its place it stays', async ({ page }) => {
  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(await titleOf(page, 'phase.start'))
  await expect(page.locator('.palette__rows [role="option"]').first()).toHaveAttribute('data-command', 'phase.start')
  await watchShape(page, 'n_agent')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('phase-card')).toBeVisible()
  // Twice over: a second framing, where the view makes one, comes within two thirds of a second of the window (the
  // room's floor judged again, then the stage's next look at its free part), and two rests after the glide outlast it.
  await viewAtRest(page)
  await viewAtRest(page)

  const frames = await framesOf(page)
  const rest = frames.at(-1)!
  const narrowest = Math.min(...frames.map((frame) => frame.width))
  expect(narrowest, `the coding agent is ${rest.width.toFixed(1)} px wide at rest and was drawn ${narrowest.toFixed(1)} px wide on its way`).toBeGreaterThanOrEqual(rest.width - 0.5)
  const fromRest = (frame: Drawn) => Math.hypot(frame.x - rest.x, frame.y - rest.y)
  const arrived = frames.findIndex((frame) => fromRest(frame) < 0.5)
  expect(Math.max(...frames.slice(arrived).map(fromRest)), 'once at its place the shape stays there').toBeLessThan(0.5)
})
