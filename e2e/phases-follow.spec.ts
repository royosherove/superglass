import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { stageBox, win } from './phasesWindow.ts'

/*
 * A person who zoomed in on a drawing with phases moves to another phase: what the phase adds is brought into
 * view while it is drawn in. The view slides at the zoom it has, steps back only where a slide cannot hold the
 * new things beside what stood in view, and never comes closer.
 */

const TITLE =
  'after a person zoomed in, a move to a phase brings what the phase adds into view by a slide at their zoom, steps back only where a slide cannot hold it, never comes closer, and moves nothing where the new things are in view or a phase only takes things away'

/** "Ticket to pull request in three phases" in Build: a row from Ticket to Production; “Pilot” adds the reviewer agent between Build and Review. */
const IN_BUILD = 'sample=ticket-in-three-phases&view=build'
const INTERFACES = [
  { ui: 'classic', shell: '' },
  { ui: 'simple', shell: '&shell=lean' },
] as const
const SIZES = [
  { width: 1280, height: 720 },
  { width: 1024, height: 640 },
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

/** Every shape of the open drawing by the box of its footprint on the page, through whichever camera draws it, with whether the stage shows it. */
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
      const corners = [-1, 1].flatMap((dx) => [-1, 1].map((dz) => at(position.x + (dx * size.width) / 2, position.z + (dz * size.depth) / 2)))
      const xs = corners.map((corner) => corner.x)
      const ys = corners.map((corner) => corner.y)
      return { id, shown: shown === null || shown.includes(id), x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
    })
  })

const lieOn = (a: Box, b: Box): boolean => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5
const inside = (a: Box, b: Box): boolean => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5

/** Of the shapes named, the ones that the stage shows and that do not stand whole on the stage, clear of the window Phases: none where all are in view. */
async function outOfView(page: Page, ids: readonly string[]): Promise<string[]> {
  const [shapes, stage, bar] = [await shapesOnPage(page), await stageBox(page), (await win(page).boundingBox())!]
  return shapes.filter((shape) => ids.includes(shape.id) && shape.shown && (!inside(shape, stage) || lieOn(shape, bar))).map((shape) => shape.id)
}

const shownIds = async (page: Page): Promise<string[]> => (await shapesOnPage(page)).filter((shape) => shape.shown).map((shape) => shape.id)

/** The shapes that stand in view: the ones the stage shows whole, clear of the window Phases. */
async function inView(page: Page): Promise<string[]> {
  const shown = await shownIds(page)
  const out = await outOfView(page, shown)
  return shown.filter((id) => !out.includes(id))
}

interface Pose {
  position: [number, number, number]
  target: [number, number, number]
  zoom: number
}

/** Where the camera stands, to a thousandth. */
const pose = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.bridge.camera!.getPose(), (_key, value) => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value)))
/** How close a pose is: its zoom without a lens; through a lens, one over how far the eye is from what it looks at. */
function closeness(posed: string, lens: boolean): number {
  const { position, target, zoom } = JSON.parse(posed) as Pose
  return lens ? 1 / Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2]) : zoom
}

const inHand = (page: Page): Promise<string | null> =>
  page.evaluate(() => {
    const at = window.__app.useUI.getState().phaseAt
    return ((window.__app.useDoc.getState().doc.phases ?? []) as Array<{ id: string; name: string }>).find((phase) => phase.id === at)?.name ?? null
  })

/** A press on an arrow of the window Phases, once the view rests: the pose before and after, and the shapes that the press added to the stage. */
async function press(page: Page, button: 'Next phase' | 'Previous phase', phase: string): Promise<{ before: string; after: string; added: string[] }> {
  const [before, was] = [await pose(page), await shownIds(page)]
  await win(page).getByRole('button', { name: button, exact: true }).click()
  await expect.poll(() => inHand(page)).toBe(phase)
  await viewAtRest(page)
  return { before, after: await pose(page), added: (await shownIds(page)).filter((id) => !was.includes(id)) }
}

/** “Today” in hand, by its name in the window. */
async function startOnToday(page: Page): Promise<void> {
  await win(page).locator('[role="radio"]', { hasText: 'Today' }).click()
  await expect.poll(() => inHand(page)).toBe('Today')
  await viewAtRest(page)
}

/** The shapes that “Pilot” adds: the ones the stage shows as of “Pilot” and not as of “Today”. Read by a press there and back, before the person places the view. */
async function addedByPilot(page: Page): Promise<string[]> {
  const { added } = await press(page, 'Next phase', 'Pilot')
  await press(page, 'Previous phase', 'Today')
  return added
}

/** Turns of the wheel over the left-most shape of the stage, until none of the shapes named stands whole on the stage. Answers what then stands in view. */
async function zoomInOnTheLeftEnd(page: Page, until: readonly string[]): Promise<string[]> {
  const left = (await shapesOnPage(page)).filter((shape) => shape.shown).sort((a, b) => a.x - b.x)[0]
  await page.mouse.move(left.x + left.width / 2, left.y + left.height / 2)
  for (let turn = 0; turn < 10; turn++) {
    await page.mouse.wheel(0, -240)
    await viewAtRest(page)
    const stage = await stageBox(page)
    if ((await shapesOnPage(page)).filter((shape) => until.includes(shape.id)).every((shape) => !inside(shape, stage))) return inView(page)
  }
  throw new Error('ten turns of the wheel left a shape that the next phase adds on the stage')
}

for (const { ui, shell } of INTERFACES) {
  for (const size of SIZES) {
    test(`in the ${ui} interface at ${size.width} by ${size.height}: ${TITLE}`, async ({ page }) => {
      await page.setViewportSize(size)
      const errors = await openApp(page, `${IN_BUILD}&mode=2d${shell}`)
      await startOnToday(page)
      const pilot = await addedByPilot(page)
      expect(pilot.length, '“Pilot” adds a shape').toBeGreaterThan(0)

      // Zoomed in on the left end, what “Pilot” adds is off the stage: the view steps back, just far enough to hold it beside what the person looked at.
      const lookedAt = await zoomInOnTheLeftEnd(page, pilot)
      expect(lookedAt.length, 'a shape stands in view at the left end').toBeGreaterThan(0)
      const back = await press(page, 'Next phase', 'Pilot')
      expect(await outOfView(page, [...back.added, ...lookedAt]), 'what “Pilot” adds and what the person looked at are in view').toEqual([])
      expect(closeness(back.after, false), 'the view stepped back').toBeLessThan(closeness(back.before, false))

      // The way back takes things away and gives back what is in view: nothing moves. Forward again, everything new is in view: nothing moves.
      const away = await press(page, 'Previous phase', 'Today')
      expect(away.after, 'the way back moves nothing').toBe(away.before)
      const again = await press(page, 'Next phase', 'Pilot')
      expect(again.after, 'everything that “Pilot” adds is in view: nothing moves').toBe(again.before)
      await press(page, 'Previous phase', 'Today')

      // A drag of the paper puts the shape at the right end of the view half off the stage: a connector that “Pilot” adds
      // ends there, and at the same zoom a slide is enough to bring it back beside what stands in view.
      const stage = await stageBox(page)
      const empty = { x: stage.x + 120, y: stage.y + stage.height - 100 }
      const drag = async (dx: number): Promise<void> => {
        await page.mouse.move(empty.x, empty.y)
        await page.mouse.down()
        for (const part of [0.25, 0.5, 0.75, 1]) await page.mouse.move(empty.x + dx * part, empty.y)
      }
      /** The drag that puts the right-most shape in view half off the stage; the button stays down. Answers that shape's id. */
      const dragRightEndOff = async (): Promise<string> => {
        const seen = await inView(page)
        const rightMost = (await shapesOnPage(page)).filter((shape) => seen.includes(shape.id)).sort((a, b) => b.x - a.x)[0]
        await drag(stage.x + stage.width - rightMost.x - rightMost.width / 2)
        return rightMost.id
      }
      const rightEnd = await dragRightEndOff()
      await page.mouse.up()
      await viewAtRest(page)
      expect(await outOfView(page, [rightEnd]), 'the drag put the right end off the stage').toEqual([rightEnd])
      const stood = await inView(page)
      const slid = await press(page, 'Next phase', 'Pilot')
      expect(slid.after, 'the view moved').not.toBe(slid.before)
      expect(closeness(slid.after, false), 'a slide at the zoom in hand').toBe(closeness(slid.before, false))
      expect(await outOfView(page, [...slid.added, rightEnd, ...stood]), 'what “Pilot” adds and what stood in view are in view after the slide').toEqual([])
      await press(page, 'Previous phase', 'Today')

      // With a button held on the stage nothing is asked: the drag goes on, and the phase is taken in hand by its command.
      await dragRightEndOff()
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().gesture !== null), 'a gesture is in hand').toBe(true)
      await viewAtRest(page)
      const held = await pose(page)
      await page.evaluate(() => window.__app.runCommand('phase.next'))
      await expect.poll(() => inHand(page)).toBe('Pilot')
      await viewAtRest(page)
      expect(await pose(page), 'a button is held on the stage: nothing moves').toBe(held)
      await page.mouse.up()
      await viewAtRest(page)
      expect(await pose(page), 'nothing is asked again for the same phase').toBe(held)
      await press(page, 'Previous phase', 'Today')

      // With less motion asked the view is where it rests as soon as the press is done.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await dragRightEndOff()
      await page.mouse.up()
      await viewAtRest(page)
      const before = await pose(page)
      await win(page).getByRole('button', { name: 'Next phase', exact: true }).click()
      const atOnce = await pose(page)
      await viewAtRest(page)
      expect(atOnce, 'the view moved at once').not.toBe(before)
      expect(await pose(page), 'and rests where it was at once').toBe(atOnce)
      expect(closeness(atOnce, false)).toBeLessThanOrEqual(closeness(before, false))
      expect(await outOfView(page, slid.added), 'what “Pilot” adds is in view').toEqual([])
      expect(errors).toEqual([])
    })
  }
}

test(`in the simple interface, in the 3D view: ${TITLE}`, async ({ page }) => {
  await page.setViewportSize(SIZES[0])
  const errors = await openApp(page, `${IN_BUILD}&mode=3d&shell=lean`)
  await startOnToday(page)
  const pilot = await addedByPilot(page)
  const lookedAt = await zoomInOnTheLeftEnd(page, pilot)
  const moved = await press(page, 'Next phase', 'Pilot')
  expect(moved.after, 'the view moved').not.toBe(moved.before)
  expect(await outOfView(page, [...moved.added, ...lookedAt]), 'what “Pilot” adds and what the person looked at are in view').toEqual([])
  expect(closeness(moved.after, true), 'never closer').toBeLessThanOrEqual(closeness(moved.before, true) + 1e-6)
  const away = await press(page, 'Previous phase', 'Today')
  expect(away.after, 'the way back moves nothing').toBe(away.before)
  const again = await press(page, 'Next phase', 'Pilot')
  expect(again.after, 'everything that “Pilot” adds is in view: nothing moves').toBe(again.before)
  expect(errors).toEqual([])
})
