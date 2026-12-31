import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * The dialog "Go to" lights the shape of its row and, once the light has rested, swings the view to it. A view
 * that a person placed comes back when the dialog is closed with nothing chosen (Escape, a press outside it);
 * Enter goes to the shape and the view stays there. On a view that the dialog never moved, closing moves nothing.
 */

const SAMPLE = 'sample=agent-platform-2027'
/** Longer than the light rests on a shape before the view goes to it (`MARK_RESTS` of scene/stage/marked.ts, which a browser case cannot import), in ms. */
const LIGHT_HAS_RESTED = 600

interface Shape {
  id: string
  label: string
}

/** A view with its numbers to a thousandth of a unit: what comes after that is the rounding of the way there and back. */
const toAThousandth = (pose: string): string => JSON.stringify(JSON.parse(pose), (_, value: unknown) => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value))
const poseNow = async (page: Page): Promise<string> => toAThousandth(await page.evaluate(() => JSON.stringify(window.__app.bridge.camera!.getPose())))
const zoomSaid = (page: Page): Promise<number> => page.evaluate(() => window.__app.bridge.camera!.getZoomPercent())
const framesDrawn = (page: Page): Promise<number> => page.evaluate(() => window.__app.bridge.root!.gl.info.render.frame)
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Go to' })

/** How many frames the stage draws from an act until the view stands. */
async function framesUntilRest(page: Page, act: () => Promise<void>): Promise<number> {
  const before = await framesDrawn(page)
  await act()
  await viewAtRest(page)
  return (await framesDrawn(page)) - before
}

/** Every pose the camera had, looked at in each frame, from an act until the view stands. */
async function posesSeen(page: Page, act: () => Promise<void>): Promise<string[]> {
  await page.evaluate(() => {
    const seen = new Set<string>()
    const held = window as unknown as { posesSeen?: Set<string> }
    held.posesSeen = seen
    const look = (): void => {
      if (held.posesSeen !== seen) return
      seen.add(JSON.stringify(window.__app.bridge.camera!.getPose()))
      requestAnimationFrame(look)
    }
    look()
  })
  await act()
  await viewAtRest(page)
  const seen = await page.evaluate(() => {
    const held = window as unknown as { posesSeen?: Set<string> }
    const poses = [...(held.posesSeen ?? [])]
    held.posesSeen = undefined
    return poses
  })
  return [...new Set(seen.map(toAThousandth))]
}

/** The shapes whose name no other shape has, with where each stands on the page now. */
async function shapesOnPage(page: Page): Promise<Array<Shape & { x: number; y: number }>> {
  const shapes = await page.evaluate(() => {
    const all = Object.values(window.__app.useDoc.getState().doc.nodes) as Shape[]
    return all.filter((shape) => all.filter((other) => other.label === shape.label).length === 1).map(({ id, label }) => ({ id, label }))
  })
  return Promise.all(shapes.map(async (shape) => ({ ...shape, ...(await shapeOnPage(page, shape.id)) })))
}

/** Opens "Go to", types a shape's whole name and waits until the light has rested on it and the view stands. */
async function lightRestsOn(page: Page, shape: Shape): Promise<void> {
  await page.evaluate(() => void window.__app.runCommand('select.byName'))
  await expect(dialog(page)).toBeVisible()
  await page.keyboard.type(shape.label.replace(/\s+/g, ' '))
  expect(await ui(page, 'hoveredNodeId')).toBe(shape.id)
  await page.evaluate((rests) => new Promise<void>((done) => void window.setTimeout(done, rests)), LIGHT_HAS_RESTED)
  await viewAtRest(page)
}

for (const mode of ['2d', '3d'] as const) {
  test(`a view that a person placed comes back when “Go to” is closed with nothing chosen, in ${mode}`, async ({ page }) => {
    const errors = await openApp(page, `${SAMPLE}&mode=${mode}`)
    await viewAtRest(page)

    // The person places the view: the wheel, with Ctrl held, zooms in on the left half of the stage.
    const stage = (await page.getByTestId('stage').boundingBox())!
    await page.mouse.move(stage.x + stage.width * 0.3, stage.y + stage.height * 0.5)
    for (let notch = 0; notch < 4; notch++) {
      await page.keyboard.down('Control')
      await page.mouse.wheel(0, -240)
      await page.keyboard.up('Control')
    }
    await viewAtRest(page)
    const placed = await poseNow(page)
    const said = await zoomSaid(page)

    const shapes = await shapesOnPage(page)
    const outside = shapes.filter((shape) => shape.x > stage.x + stage.width + 200 || shape.y > stage.y + stage.height + 200)
    expect(outside.length, 'a shape stands outside the window').toBeGreaterThan(0)
    const far = outside[0]
    const away = (shape: { x: number; y: number }): number => Math.hypot(shape.x - (stage.x + stage.width * 0.3), shape.y - (stage.y + stage.height * 0.5))
    const near = shapes.reduce((best, shape) => (away(shape) < away(best) ? shape : best))
    expect(away(near), 'a shape stands in view left of where the dialog hangs').toBeLessThan(stage.width * 0.2)

    await test.step('Escape gives the view back, to a thousandth of a unit, and the zoom says what it said', async () => {
      await lightRestsOn(page, far)
      expect(await poseNow(page), 'the light swung the view').not.toBe(placed)
      await page.keyboard.press('Escape')
      await expect(dialog(page)).toBeHidden()
      await viewAtRest(page)
      expect(await poseNow(page)).toBe(placed)
      expect(await zoomSaid(page)).toBe(said)
    })

    await test.step('a press outside the dialog closes as Escape does', async () => {
      await lightRestsOn(page, far)
      expect(await poseNow(page)).not.toBe(placed)
      await page.mouse.click(8, stage.y + stage.height - 8)
      await expect(dialog(page)).toBeHidden()
      await viewAtRest(page)
      expect(await poseNow(page)).toBe(placed)
    })

    await test.step('opened again while the view is on its way back, and closed again: the same view', async () => {
      await lightRestsOn(page, far)
      await page.keyboard.press('Escape')
      await lightRestsOn(page, far)
      expect(await poseNow(page)).not.toBe(placed)
      await page.keyboard.press('Escape')
      await viewAtRest(page)
      expect(await poseNow(page)).toBe(placed)
      expect(await zoomSaid(page)).toBe(said)
    })

    await test.step('a view that the dialog never moved is not moved by closing it: no flight is drawn', async () => {
      // What a closing draws by itself: closed at once, before the light has rested, the dialog has asked the camera nothing.
      await page.evaluate(() => void window.__app.runCommand('select.byName'))
      await expect(dialog(page)).toBeVisible()
      const lightGoesOut = await framesUntilRest(page, () => page.keyboard.press('Escape'))

      await lightRestsOn(page, near)
      expect(await poseNow(page), 'the lit shape was in view: nothing swung').toBe(placed)
      const before = await framesDrawn(page)
      expect(await posesSeen(page, () => page.keyboard.press('Escape'))).toEqual([placed])
      await expect(dialog(page)).toBeHidden()
      // The light going out draws its frames at every closing, some more where it had come up whole; a way home would draw some twenty-seven more (0.45 s).
      expect((await framesDrawn(page)) - before).toBeLessThan(lightGoesOut + 14)
    })

    await test.step('Enter goes to the shape, and the view stays there', async () => {
      await lightRestsOn(page, far)
      const swung = await poseNow(page)
      expect(swung).not.toBe(placed)
      await page.keyboard.press('Enter')
      await expect(dialog(page)).toBeHidden()
      await viewAtRest(page)
      expect(await poseNow(page)).not.toBe(placed)
      expect(((await ui(page, 'selection')) as { nodeIds: string[] }).nodeIds).toEqual([far.id])
    })

    expect(errors).toEqual([])
  })
}
