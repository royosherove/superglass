import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { win } from './phasesWindow.ts'

/*
 * Outside the view "Phases" the phases' window stands over a drawing that is framed once. Another phase that is
 * shown there stands clear of the window: the drawing slides only where a shape would lie under it. A view that
 * the person placed moves only for what a phase adds, and never comes closer; from "Zoom to fit" on every shape
 * stands clear again.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const PHASED = 'Ticket to pull request in three phases'
/** The air a shape keeps under the window's foot, in px. */
const AIR = 12

const STARTS = [
  { ui: 'classic', query: 'sample=tiny&mode=2d&app=basic' },
  { ui: 'simple', query: 'sample=tiny&mode=2d&app=basic&shell=lean' },
] as const

interface Box {
  x: number
  y: number
  width: number
  height: number
}

interface Shape extends Box {
  id: string
  shown: boolean
}

/** Every shape of the open drawing by the box of its footprint on the page, with whether the stage shows it as of the phase in hand. */
const shapesOnPage = (page: Page): Promise<Shape[]> =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    const nodes = useDoc.getState().doc.nodes as unknown as Record<string, { position: { x: number; z: number }; size: { width: number; depth: number } }>
    const shown = (useUI.getState() as unknown as { shownNodeIds: string[] | null }).shownNodeIds
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const at = (x: number, z: number) => {
      const v = camera.position.clone().set(x, 0, z).project(camera)
      return { x: stage.left + ((v.x + 1) / 2) * stage.width, y: stage.top + ((1 - v.y) / 2) * stage.height }
    }
    return Object.keys(nodes).map((id) => {
      const { position, size } = nodes[id]
      const a = at(position.x - size.width / 2, position.z - size.depth / 2)
      const b = at(position.x + size.width / 2, position.z + size.depth / 2)
      return { id, shown: shown === null || shown.includes(id), x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }
    })
  })

/** Two boxes that share more than half a pixel each way. */
const lieOn = (a: Box, b: Box): boolean => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5

const inside = (a: Box, b: Box): boolean => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5

const windowBox = async (page: Page): Promise<Box> => (await win(page).boundingBox())!
const stageBox = async (page: Page): Promise<Box> => (await page.getByTestId('stage').boundingBox())!

/** Where the camera stands, to a thousandth. */
const pose = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.bridge.camera!.getPose(), (_key, value) => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value)))
const zoomOf = (posed: string): number => (JSON.parse(posed) as { zoom: number }).zoom

const inHand = (page: Page): Promise<string | null> =>
  page.evaluate(() => {
    const at = window.__app.useUI.getState().phaseAt
    return ((window.__app.useDoc.getState().doc.phases ?? []) as Array<{ id: string; name: string }>).find((phase) => phase.id === at)?.name ?? null
  })

/** The shapes that the stage shows and that lie on the window or reach out of the stage, by their ids: none where the phase stands clear. */
async function notClear(page: Page): Promise<string[]> {
  const [shapes, bar, stage] = [await shapesOnPage(page), await windowBox(page), await stageBox(page)]
  return shapes.filter((shape) => shape.shown && (lieOn(shape, bar) || !inside(shape, stage))).map((shape) => shape.id)
}

/** "Browse examples" by its key, and a press on the example's card. */
async function openExample(page: Page, name: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await (await exampleCard(page, name)).click()
  await expect(page.locator('.ex-dialog')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name)).toBe(name)
  await viewAtRest(page)
}

/**
 * A press in the window that shows `phase` (null: all phases at once). Answers the pose before and after, and
 * whether every shape of the new phase stood whole inside the stage and under the window's foot by its air
 * before the press: there the drawing has nothing to move for.
 */
async function press(page: Page, button: string, phase: string | null): Promise<{ before: string; after: string; stoodClear: boolean }> {
  const before = await pose(page)
  const [was, bar, stage] = [await shapesOnPage(page), await windowBox(page), await stageBox(page)]
  await win(page).getByRole('button', { name: button, exact: true }).click()
  await expect.poll(() => inHand(page)).toBe(phase)
  await viewAtRest(page)
  const shown = new Set((await shapesOnPage(page)).filter((shape) => shape.shown).map((shape) => shape.id))
  const stoodClear = was.filter((shape) => shown.has(shape.id)).every((shape) => inside(shape, stage) && shape.y >= bar.y + bar.height + AIR - 0.5)
  return { before, after: await pose(page), stoodClear }
}

for (const { ui, query } of STARTS) {
  test(`in the ${ui} interface every phase of an example opened from the examples stands clear of the window Phases: the drawing moves only where a shape would lie under it, and once the person has placed the view only for what a phase adds`, async ({ page }) => {
    const errors = await openApp(page, query)
    await openExample(page, PHASED)
    expect(await inHand(page)).toBe('Today')
    expect(await notClear(page), 'on “Today”').toEqual([])

    for (const phase of ['Pilot', 'Scale']) {
      const { before, after, stoodClear } = await press(page, 'Next phase', phase)
      expect(await notClear(page), `on “${phase}”`).toEqual([])
      if (stoodClear) expect(after, `nothing of “${phase}” lay under the window: nothing moves`).toBe(before)
      else expect(zoomOf(after), `the drawing slides for “${phase}” at the size it has`).toBe(zoomOf(before))
    }
    const onScale = await pose(page)
    await press(page, 'Previous phase', 'Pilot')
    const back = await press(page, 'Previous phase', 'Today')
    expect(back.after, 'a step back to a phase whose shapes are in sight moves nothing').toBe(onScale)
    expect(await notClear(page), 'back on “Today”').toEqual([])
    await press(page, 'All phases at once', null)
    expect(await notClear(page), 'all phases at once').toEqual([])
    await win(page).locator('[role="radio"]', { hasText: 'Today' }).click()
    await expect.poll(() => inHand(page)).toBe('Today')
    await viewAtRest(page)

    // The person places the view: one turn of the wheel over an empty place of the paper, and a drag of the paper
    // that brings a shape of the row under the window.
    const stage = await stageBox(page)
    const empty = { x: stage.x + 120, y: stage.y + stage.height - 100 }
    await page.mouse.move(empty.x, empty.y)
    await page.mouse.wheel(0, -120)
    await viewAtRest(page)
    const bar = await windowBox(page)
    const carried = (await shapesOnPage(page)).find((shape) => shape.shown && shape.x > bar.x && shape.x + shape.width < bar.x + bar.width)!
    const up = bar.y + bar.height - 10 - (carried.y + carried.height / 2)
    await page.mouse.down()
    for (const part of [0.25, 0.5, 0.75, 1]) await page.mouse.move(empty.x, empty.y + up * part)
    await page.mouse.up()
    await viewAtRest(page)
    expect(await notClear(page), 'the person has put a shape under the window').toContain(carried.id)
    const placed = await pose(page)
    for (const [button, phase] of [['Next phase', 'Pilot'], ['Next phase', 'Scale'], ['Previous phase', 'Pilot'], ['Previous phase', 'Today']] as const) {
      const was = new Set((await shapesOnPage(page)).filter((shape) => shape.shown).map((shape) => shape.id))
      const { before, after } = await press(page, button, phase)
      expect(zoomOf(after), `“${phase}” never brings a view that the person placed closer`).toBeLessThanOrEqual(zoomOf(before))
      expect((await notClear(page)).filter((id) => !was.has(id)), `what “${phase}” adds stands clear in a view that the person placed`).toEqual([])
    }

    // "Zoom to fit" frames the drawing again: from then the view follows.
    await page.mouse.click(empty.x, empty.y)
    await page.keyboard.press('1')
    await viewAtRest(page)
    expect(await pose(page), '“Zoom to fit” framed the drawing').not.toBe(placed)
    expect(await notClear(page), 'on “Today” after “Zoom to fit”').toEqual([])
    await press(page, 'Next phase', 'Pilot')
    await press(page, 'Next phase', 'Scale')
    expect(await notClear(page), 'on “Scale” after “Zoom to fit”').toEqual([])
    expect(errors).toEqual([])
  })
}

test('the same in Build of AI factory, in the simple interface: on “Scale” the drawing slides and nothing lies under the window', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&app=basic&shell=lean')
  await openExample(page, PHASED)
  await page.keyboard.press('Shift+1')
  await expect.poll(() => page.evaluate(() => [window.__app.useUI.getState().appMode, window.__app.useUI.getState().factoryView])).toEqual(['factory', 'build'])
  await viewAtRest(page)
  expect(await inHand(page)).toBe('Today')
  await press(page, 'Next phase', 'Pilot')
  const { before, after, stoodClear } = await press(page, 'Next phase', 'Scale')
  expect(stoodClear, 'a shape of “Scale” comes in above the row').toBe(false)
  expect(zoomOf(after)).toBe(zoomOf(before))
  expect(after).not.toBe(before)
  expect(await notClear(page), 'on “Scale” in Build').toEqual([])
  expect(errors).toEqual([])
})
