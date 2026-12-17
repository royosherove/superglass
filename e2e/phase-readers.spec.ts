import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { pressOrRun } from './keys.ts'
import { selected, stageBox, win } from './phasesWindow.ts'

/**
 * A shape that stands in another place from a later phase on is found where the stage draws it: by the box
 * that selects, by Fit and by the sheet of its layer in the 3D view. On the example "Ticket to pull request in
 * three phases", in the view "Phases", in both interfaces, with a real pointer and real keys: "Review" is
 * dragged south of its row with "Pilot" shown, so it stands there from "Pilot" on. Every place is read from the
 * scene once the view rests.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=ticket-in-three-phases&view=phases&mode=2d'
const INTERFACES = [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const
const REVIEW = 'n_review'
/** A shape of the row that stands where it stood in every phase. */
const TICKET = 'n_ticket'
/** How far south of its row the pointer carries "Review", on the page. */
const SOUTH_PX = 130
/** Half of the box that is dragged around a place, in the units of the diagram: wider than "Review", narrower than the way it went. */
const AROUND = 60

type Place = { x: number; z: number }
type Scene = { getObjectByName(name: string): { position: Place & { y: number }; scale: { x: number; y: number } } | undefined }

const phase = (page: Page, name: string) => win(page).getByRole('radio', { name, exact: true })
/** Where the file has a shape. */
const inFile = (page: Page, id: string): Promise<Place> =>
  page.evaluate((nodeId) => {
    const { x, z } = (window.__app.useDoc.getState().doc.nodes[nodeId] as { position: Place }).position
    return { x, z }
  }, id)
/** Where the stage draws the body of a shape. */
const drawnAt = (page: Page, id: string): Promise<Place> =>
  page.evaluate((nodeId) => {
    const { x, z } = (window.__app.bridge.root!.scene as unknown as Scene).getObjectByName(`node:${nodeId}`)!.position
    return { x, z }
  }, id)
/** Where a place of the open diagram is on the page. */
const onPage = (page: Page, at: Place) =>
  page.evaluate(([east, south]) => {
    const root = window.__app.bridge.root!
    root.camera.updateMatrixWorld()
    const rect = root.gl.domElement.getBoundingClientRect()
    const v = root.camera.position.clone().set(east, 0, south).project(root.camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, [at.x, at.z] as const)
/** How far south the sheet of the one layer reaches in the 3D view. */
const sheetReachesSouthTo = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const fill = (window.__app.bridge.root!.scene as unknown as Scene).getObjectByName('sheet-fill')!
    return fill.position.z + fill.scale.y / 2
  })

/** Drags the box that selects around a place of the diagram, from its north-west to its south-east, and says which shapes it caught. */
async function boxAround(page: Page, at: Place): Promise<string[]> {
  const from = await onPage(page, { x: at.x - AROUND, z: at.z - AROUND })
  const to = await onPage(page, { x: at.x + AROUND, z: at.z + AROUND })
  await page.keyboard.down('ControlOrMeta')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('ControlOrMeta')
  return selected(page)
}

/** Fit by its command's key, and then how high on the page a shape of the row stands and whether a place is whole on the free stage. */
async function fitted(page: Page, holds: Place): Promise<{ rowAt: number; whole: boolean }> {
  await pressOrRun(page, 'view.fit')
  await viewAtRest(page)
  const stage = await stageBox(page)
  const phases = (await win(page).boundingBox())!
  const spot = await onPage(page, holds)
  const onStage = spot.x > stage.x && spot.x < stage.x + stage.width && spot.y > stage.y && spot.y < stage.y + stage.height
  const underPhases = spot.x > phases.x && spot.x < phases.x + phases.width && spot.y > phases.y && spot.y < phases.y + phases.height
  return { rowAt: (await shapeOnPage(page, TICKET)).y, whole: onStage && !underPhases }
}

async function show(page: Page, name: string): Promise<void> {
  await phase(page, name).click()
  await viewAtRest(page)
}

for (const [said, shell] of INTERFACES) {
  test(`${said}: with a later phase shown a box dragged over a shape where that phase draws it selects it and a box over its place of the first phase does not, Fit holds it whole in the free part of the stage, and in 3D the sheet of its layer reaches under it; with the first phase shown each is as before`, async ({ page }) => {
    await openApp(page, EXAMPLE + shell)
    await viewAtRest(page)
    await show(page, 'Pilot')

    // "Review" is carried south of its row: it stands there from "Pilot" on, and the file keeps its first place.
    const grip = await shapeOnPage(page, REVIEW)
    await page.mouse.move(grip.x, grip.y)
    await page.mouse.down()
    await page.mouse.move(grip.x, grip.y + SOUTH_PX / 2, { steps: 4 })
    await page.mouse.move(grip.x, grip.y + SOUTH_PX, { steps: 4 })
    await page.mouse.up()
    await viewAtRest(page)
    const first = await inFile(page, REVIEW)
    const drawn = await drawnAt(page, REVIEW)
    expect(drawn.z - first.z, 'it stands well south of its first place').toBeGreaterThan(2 * AROUND)

    expect(await boxAround(page, drawn), 'a box over it where it stands').toEqual([REVIEW])
    expect(await boxAround(page, first), 'a box over its first place').toEqual([])
    const underPilot = await fitted(page, drawn)
    expect(underPilot.whole, 'Fit holds it on the free stage').toBe(true)

    await show(page, 'Today')
    // The empty place first: a selected shape has its bar beside it, and a press on the bar begins no box.
    expect(await boxAround(page, drawn), 'with "Today" shown: a box where "Pilot" has it').toEqual([])
    expect(await boxAround(page, first), 'with "Today" shown: a box over its place').toEqual([REVIEW])
    const underToday = await fitted(page, first)
    expect(underToday.whole).toBe(true)
    expect(underToday.rowAt - underPilot.rowAt, 'under "Pilot" Fit made room south of the row').toBeGreaterThan(20)

    await pressOrRun(page, 'view.3d')
    await viewAtRest(page)
    const sheetOfToday = await sheetReachesSouthTo(page)
    await show(page, 'Pilot')
    const sheetOfPilot = await sheetReachesSouthTo(page)
    expect(sheetOfPilot, 'with "Pilot" shown the sheet reaches under it').toBeGreaterThan(drawn.z)
    expect(sheetOfPilot - sheetOfToday, 'and further south than with "Today" shown').toBeGreaterThan(AROUND)
    await show(page, 'Today')
    expect(await sheetReachesSouthTo(page)).toBe(sheetOfToday)
  })
}
