import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { at, holds as boxHolds, lieOn } from '../src/stageRoom/tries/judge.ts'
import { openApp, pressIsOver, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'
import { selected, stageBox, win, zoomSaid } from './phasesWindow.ts'
import { readRoom, withReader } from './stage-room/read.ts'

/*
 * The phases' ONE window, which a person can hide with the x at its top.
 * By a real pointer and real keys: its room at the stage's top, its x, the chip that stays
 * and still steps the phases, every way back, what is kept, and the x of the panel under the drawing.
 */

const IN_BUILD = 'sample=ticket-in-three-phases&mode=2d'
const EXAMPLE = `${IN_BUILD}&view=phases`
const chip = (page: Page) => page.getByTestId('phases-chip')
const x = (page: Page) => page.getByRole('button', { name: 'Hide the phases’ window' })
const showPhases = (page: Page) => chip(page).getByRole('button', { name: 'Show the phases’ window' })
const holds = (page: Page) => page.evaluate(() => (window.__app.useUI.getState() as unknown as { phaseHolds: { phase: string } | null }).phaseHolds?.phase ?? null)
const view = (page: Page) => page.evaluate(() => window.__app.useUI.getState().factoryView)

/** A shape's footprint on the page. */
const shapeBox = (page: Page, id: string) =>
  page.evaluate((shape) => {
    const { useDoc, bridge } = window.__app
    const { position, size } = (useDoc.getState().doc.nodes as unknown as Record<string, { position: { x: number; z: number }; size: { width: number; depth: number } }>)[shape]
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const at = (px: number, pz: number) => {
      const v = camera.position.clone().set(px, 0, pz).project(camera)
      return { x: stage.left + ((v.x + 1) / 2) * stage.width, y: stage.top + ((1 - v.y) / 2) * stage.height }
    }
    const a = at(position.x - size.width / 2, position.z - size.depth / 2)
    const b = at(position.x + size.width / 2, position.z + size.depth / 2)
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }
  }, id)

const PHASES = ['Today', 'Pilot', 'Scale']
/**
 * How large main draws the example at 1280 x 720 with the dock open, in per cent: all phases at once, then each of
 * `PHASES` in hand. Measured on a built app, drawn on a graphics card:
 * the phases' window never makes the drawing smaller than the bar it came from.
 */
const MAINS_FIT = { flat: { mode: '2d', atOnce: 37, ofPhase: [39, 37, 37] }, 'in 3D': { mode: '3d', atOnce: 24, ofPhase: [27, 27, 24] } } as const

async function putAway(page: Page): Promise<void> {
  await x(page).click()
  await expect(chip(page)).toBeVisible()
  await viewAtRest(page)
}

for (const [drawn, main] of Object.entries(MAINS_FIT)) {
  test(`at 1280 x 720 with the dock open, ${drawn}, the window keeps to its room: 640 px wide at the stage’s top centre, with its gap and a pin’s room under 45 % of the stage’s height, in ONE box whatever phase is in hand, and the drawing in every state no smaller than main’s`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, `sample=ticket-in-three-phases&mode=${main.mode}&view=phases`)
    await viewAtRest(page)
    const stage = await stageBox(page)
    const atFirst = (await win(page).boundingBox())!
    expect(atFirst.width).toBe(640)
    expect(Math.abs(atFirst.x + atFirst.width / 2 - (stage.x + stage.width / 2))).toBeLessThanOrEqual(1)
    // The brief's ceiling of the window's own size: its gap, the window, and a pin with its tip's gap and its badge (8 + 42 + 6).
    expect(atFirst.y - stage.y + atFirst.height + 56).toBeLessThan(stage.height * 0.45)
    expect(await zoomSaid(page), 'all phases at once').toBeGreaterThanOrEqual(main.atOnce)
    for (const [at, name] of PHASES.entries()) {
      await win(page).locator('[role="radio"]', { hasText: name }).click()
      await viewAtRest(page)
      expect(await win(page).boundingBox(), `the window with ${name} in hand`).toEqual(atFirst)
      await expect(win(page).getByTestId('phase-named').locator('.ph-plate__name')).toHaveText(name)
      expect(await zoomSaid(page), `${name} in hand`).toBeGreaterThanOrEqual(main.ofPhase[at])
    }
    // No second card: the view's card has no box while the window is in sight, and the stage's room reads none.
    await expect(page.getByTestId('stage-card')).toHaveCSS('display', 'contents')
    expect(errors).toEqual([])
  })
}

/** The zoom the page says once the stage has taken its fit: the view judges its room a moment after it opens (every 400 ms after), and the stage follows. */
async function zoomAtRest(page: Page): Promise<number> {
  let was = -1
  for (let look = 0; look < 12; look++) {
    await viewAtRest(page)
    const now = await zoomSaid(page)
    if (now === was) return now
    was = now
    await page.waitForTimeout(700)
  }
  return was
}

/** The camera as it stands, to a hundredth. */
const poseNow = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.bridge.camera!.getPose(), (_key, value) => (typeof value === 'number' ? Math.round(value * 100) / 100 : value)))

/** A large drawing (“AI software factory”, 42 shapes) with its phases added from Build: the view opens with its window and its dock. The marker of a selection on, the table’s reader laid. */
async function largeDrawing(page: Page, width: number, height: number, mode: '2d' | '3d'): Promise<string[]> {
  await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
  await withReader(page)
  await page.setViewportSize({ width, height })
  const errors = await openApp(page, `sample=ai-software-factory&mode=${mode}`)
  await viewAtRest(page)
  await page.evaluate(() => window.__app.runCommand('phase.start'))
  await expect(win(page)).toBeVisible()
  await expect(page.getByTestId('phases-dock')).toBeVisible()
  // The view's own word of which way it is (src/ui/factory/phases/BarInRoom.tsx): under the floor it keeps no room.
  await expect(page.getByTestId('phases-bar-said')).toHaveAttribute('data-view-room', 'none')
  return errors
}

/** How wide the drawing stands on the page: from the leftmost shape’s box to the rightmost’s. */
async function drawingWide(page: Page): Promise<number> {
  const { shapes } = await readRoom(page)
  return Math.round(Math.max(...shapes.map((shape) => shape.box.x + shape.box.width)) - Math.min(...shapes.map((shape) => shape.box.x)))
}

/**
 * How large the large drawing stands in the view with the dock open, in per cent, at least: with NO room kept
 * (the floor of src/ui/factory/phases/roomFloor.ts: with the room it stood at 5 to 11). Measured on the graphics
 * card, and again under the row of the diagrams' tabs, where
 * the stage is 30 px lower: 14, 12, 17 and 15 per cent where it stood at 16, 13, 19 and 16.
 */
const LARGE_FIT = [
  { width: 1280, height: 720, mode: '2d', least: 14 },
  { width: 1280, height: 720, mode: '3d', least: 12 },
  { width: 1440, height: 820, mode: '2d', least: 17 },
  { width: 1440, height: 820, mode: '3d', least: 15 },
] as const

for (const { width, height, mode, least } of LARGE_FIT) {
  test(`a large drawing at ${width} x ${height}, mode ${mode}, the dock open: the view keeps no room, so the drawing is as large with the window in sight as with it put away, as wide in every state, and the x moves nothing`, async ({ page }) => {
    test.slow()
    const errors = await largeDrawing(page, width, height, mode)
    const inSight = await zoomAtRest(page)
    expect(inSight, 'the drawing with the window in sight').toBeGreaterThanOrEqual(least)
    const atOnce = { wide: await drawingWide(page), pose: await poseNow(page) }
    for (const radio of await win(page).locator('[role="radio"]').all()) {
      const phase = (await radio.innerText()).trim()
      await radio.click()
      expect(await zoomAtRest(page), `“${phase}” in hand`).toBe(inSight)
      expect(Math.abs((await drawingWide(page)) - atOnce.wide), `“${phase}” in hand: the drawing’s width beside all phases at once (${atOnce.wide} px)`).toBeLessThanOrEqual(1)
    }
    await page.getByTestId('phase-all').click()
    expect(await zoomAtRest(page), 'all phases at once, pressed again').toBe(inSight)
    expect(await poseNow(page), 'the camera, pressed again').toBe(atOnce.pose)
    await putAway(page)
    expect(await zoomAtRest(page), 'the window put away').toBe(inSight)
    expect(await poseNow(page), 'the x frames nothing anew').toBe(atOnce.pose)
    expect(errors).toEqual([])
  })
}

for (const mode of ['2d', '3d'] as const) {
  test(`a large drawing at 1280 x 720, mode ${mode}: the window lies over the drawing’s top; a shape that is not under it, pressed, has its tools off the window and off the pointer; a shape under it is reached after the x`, async ({ page }) => {
    test.slow()
    const errors = await largeDrawing(page, 1280, 720, mode)
    await zoomAtRest(page)
    const room = await readRoom(page)
    const stage = await stageBox(page)
    const bar = (await win(page).boundingBox())!
    const shapes = room.shapes.filter((shape) => !shape.zone)
    const under = shapes.filter((shape) => boxHolds(bar, shape.middle))
    expect(under.map((shape) => shape.name), 'the shapes whose middle the window lies over').not.toEqual([])

    // The shape nearest the stage's middle whose middle a press meets (nothing of the page over it), well under the window.
    const middle = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 }
    const far = (shape: (typeof shapes)[number]) => Math.hypot(shape.middle.x - middle.x, shape.middle.y - middle.y)
    const [clear] = shapes.filter((shape) => shape.under === null && shape.middle.y > bar.y + bar.height + 24).sort((a, b) => far(a) - far(b))
    await page.mouse.move(clear.middle.x, clear.middle.y - 40, { steps: 4 })
    await page.mouse.move(clear.middle.x, clear.middle.y, { steps: 4 })
    await page.mouse.down()
    await page.mouse.up()
    await expect.poll(() => selected(page), `the press on “${clear.name}”`).toEqual([clear.id])
    await viewAtRest(page)
    await page.waitForTimeout(600)
    const tools = (await readRoom(page)).things.find((thing) => thing.id === 'selection-bar')
    expect(tools, `the tools of “${clear.name}” are in sight`).toBeDefined()
    expect(lieOn(tools!.box, bar), `the tools (${at(tools!.box)}) on the window (${at(bar)})`).toBeNull()
    expect(boxHolds(tools!.box, clear.middle), `the tools (${at(tools!.box)}) on the pointer`).toBe(false)

    // A press where the window lies is the window's: the shape under it keeps out of the selection until the x.
    const [hidden] = under
    await page.keyboard.press('Escape')
    await page.mouse.click(hidden.middle.x, hidden.middle.y)
    expect(await selected(page), `a press on the window over “${hidden.name}”`).not.toContain(hidden.id)
    await page.keyboard.press('Escape')
    await putAway(page)
    const reached = (await readRoom(page)).shapes.find((shape) => shape.id === hidden.id)!
    await page.mouse.move(reached.middle.x, reached.middle.y - 40, { steps: 4 })
    await page.mouse.move(reached.middle.x, reached.middle.y, { steps: 4 })
    await page.mouse.down()
    await page.mouse.up()
    await expect.poll(() => selected(page), `“${hidden.name}” after the x`).toEqual([hidden.id])
    expect(errors).toEqual([])
  })
}

test('a press on a shape beside the window, at the stage’s top, selects the shape: the band the window stands in takes no press', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, EXAMPLE)
  await win(page).locator('[role="radio"]', { hasText: 'Today' }).click()
  await viewAtRest(page)
  const stage = await stageBox(page)
  const bar = (await win(page).boundingBox())!
  // The drawing is dragged up by an empty place of the stage until “Ticket” stands beside the window, at its height.
  const before = await shapeBox(page, 'n_ticket')
  const up = before.y + before.height / 2 - (bar.y + bar.height / 2)
  const from = { x: stage.x + stage.width / 2, y: stage.y + stage.height - 60 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x, from.y - up / 2, { steps: 4 })
  await page.mouse.move(from.x, from.y - up, { steps: 4 })
  await page.mouse.up()
  await viewAtRest(page)
  const ticket = await shapeBox(page, 'n_ticket')
  expect(ticket.x + ticket.width, 'Ticket stands left of the window').toBeLessThan(bar.x)
  expect(ticket.y + ticket.height / 2, 'at the window’s height').toBeGreaterThan(bar.y)
  expect(ticket.y + ticket.height / 2).toBeLessThan(bar.y + bar.height)
  await page.mouse.click(ticket.x + ticket.width / 2, ticket.y + ticket.height / 2)
  await expect.poll(() => selected(page)).toEqual(['n_ticket'])
})

test('the x puts the window away and leaves the chip “Show phases” in the bottom right corner of the stage; Escape does not; the chip’s arrows step the phases and the stage follows; “Show phases” brings the window back where it stood', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, EXAMPLE)
  await viewAtRest(page)
  const stood = await win(page).boundingBox()
  await win(page).locator('[role="radio"]', { hasText: 'Today' }).click()
  await page.keyboard.press('Escape')
  await expect(win(page)).toBeVisible()

  await x(page).hover()
  await expect(page.getByRole('tooltip')).toHaveText('Hide the phases’ window')
  await putAway(page)
  await expect(win(page)).toHaveCount(0)
  // The chip stands in the stage's bottom right corner, over the camera's row and the zoom's buttons; the view's card draws nothing.
  const stage = await stageBox(page)
  const seat = (await chip(page).boundingBox())!
  const fromRight = stage.x + stage.width - (seat.x + seat.width)
  expect(fromRight).toBeGreaterThanOrEqual(0)
  expect(fromRight).toBeLessThanOrEqual(24)
  expect(seat.y).toBeGreaterThan(stage.y + stage.height / 2)
  expect(seat.y + seat.height).toBeLessThanOrEqual(stage.y + stage.height)
  await expect(page.locator('.phv-card:not(.phv-chip)')).toHaveCount(0)
  await expect(showPhases(page)).toHaveText('Show phases')
  await expect(chip(page).getByTestId('phase-compact')).toContainText('Today, 1 of 3')

  // The arrows: by pointer, then by the keyboard on the picker.
  await chip(page).getByRole('button', { name: 'Next phase' }).click()
  await expect.poll(() => holds(page)).toBe('p_pilot')
  await expect(chip(page).getByTestId('phase-compact')).toContainText('Pilot, 2 of 3')
  await viewAtRest(page)
  const shown = await page.evaluate(() => (window.__app.useUI.getState() as unknown as { shownNodeIds: string[] | null }).shownNodeIds?.length ?? null)
  expect(shown, 'the stage shows Pilot').not.toBeNull()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => holds(page)).toBe('p_scale')
  await chip(page).getByRole('button', { name: 'Previous phase' }).click()
  await expect.poll(() => holds(page)).toBe('p_pilot')
  await viewAtRest(page)
  // The chip lies on no shape after the fit: the fit ends over the band of a selection's tools, and the chip stands in that band.
  const chipBox = (await chip(page).boundingBox())!
  for (const id of ['n_ticket', 'n_build', 'n_reviewer_agent']) {
    const shape = await shapeBox(page, id)
    const apart = shape.x + shape.width <= chipBox.x || chipBox.x + chipBox.width <= shape.x || shape.y + shape.height <= chipBox.y || chipBox.y + chipBox.height <= shape.y
    expect(apart, `${id} under the chip`).toBe(true)
  }

  await showPhases(page).click()
  await expect(chip(page)).toHaveCount(0)
  expect(await win(page).boundingBox()).toEqual(stood)
  await expect(win(page).locator('[role="radio"][aria-checked="true"]')).toHaveText('Pilot')
  expect(errors).toEqual([])
})

test('the window comes back by the menu Factory, Phases, by the list of commands and by a press on the open tab “Phases”; in Build “Show the phases’ window” shows it there', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, EXAMPLE)
  await putAway(page)
  await page.locator('[data-menu="factory"]').click()
  await page.getByRole('menuitem', { name: 'Phases', exact: true }).click()
  await expect(page.locator('[data-menu-command="phase.window"]')).toHaveText(/Show the phases’ window/)
  await page.locator('[data-menu-command="phase.window"]').click()
  await expect(win(page)).toBeVisible()

  await putAway(page)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('Show the phases window')
  await expect(page.locator('[role="option"]').first()).toContainText('Show the phases’ window')
  await page.keyboard.press('Enter')
  await expect(win(page)).toBeVisible()

  await putAway(page)
  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Phases$/ }).click()
  await expect(win(page)).toBeVisible()

  // In Build, with the window away, the chip stands: the menu's row says "Show" and shows the window where the person is.
  await putAway(page)
  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Build$/ }).click()
  await expect(chip(page)).toBeVisible()
  await page.locator('[data-menu="factory"]').click()
  await page.getByRole('menuitem', { name: 'Phases', exact: true }).click()
  await page.locator('[data-menu-command="phase.window"]').click()
  await expect(win(page)).toBeVisible()
  expect(await view(page)).toBe('build')
})

test('put away stays put away: in Build and back, after a reload, and on the drawing opened anew the chip is there and the window is not', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, EXAMPLE)
  await putAway(page)
  expect(JSON.parse((await page.evaluate(() => window.localStorage.getItem('superglass.phasesWindow.v1')))!)).toEqual({ away: true, at: null })
  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Build$/ }).click()
  await expect(chip(page)).toBeVisible()
  await expect(win(page)).toHaveCount(0)
  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Phases$/ }).click()
  await expect(chip(page)).toBeVisible()
  await expect(win(page)).toHaveCount(0)
  await page.reload()
  await expect(chip(page)).toBeVisible()
  await expect(win(page)).toHaveCount(0)
  await page.goto(`${new URL(page.url()).origin}/?${IN_BUILD}&mode=3d&view=phases`)
  await expect(chip(page)).toBeVisible()
  await expect(win(page)).toHaveCount(0)
})

test('both x pressed: the stage is as tall as Build’s with its dock closed and nothing of phases stands over its top, the chip stands in its corner; the chip still chooses a phase; Y brings the panel back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, IN_BUILD)
  // Build's panel under the drawing is closed (by its key where it is open).
  if ((await page.locator('.factory-dock').count()) > 0) await page.keyboard.press('y')
  await expect(page.locator('.factory-dock')).toHaveCount(0)
  const inBuild = await stageBox(page)
  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Phases$/ }).click()
  await putAway(page)
  const hide = page.getByTestId('phases-dock-hide')
  await hide.hover()
  await expect(page.getByRole('tooltip')).toContainText('Hide the panel under the drawing')
  await hide.click()
  await expect(page.locator('.factory-dock')).toHaveCount(0)
  await viewAtRest(page)
  expect(await stageBox(page)).toEqual(inBuild)
  await expect(page.locator('.ph-band, .ph-bar')).toHaveCount(0)
  await chip(page).getByRole('button', { name: 'Next phase' }).click()
  await expect.poll(() => holds(page)).toBe('p_today')
  await page.keyboard.press('Escape')
  await page.keyboard.press('y')
  await expect(page.getByTestId('phases-dock')).toBeVisible()
})

test('in the view Phases with the window away the app’s floating bars start at the stage’s top; with the window at its first place they start under it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, EXAMPLE)
  await viewAtRest(page)
  const overlayTop = () => page.evaluate(() => document.querySelector('.app__stage > .app__overlay:not(:has(.scene-overlay))')!.getBoundingClientRect().top)
  const stage = await stageBox(page)
  const bar = (await win(page).boundingBox())!
  expect(await overlayTop()).toBeCloseTo(bar.y + bar.height, 0)
  await putAway(page)
  expect(await overlayTop()).toBe(stage.y)
})

test('“Rename this phase” from the list of commands while the window is away brings the window with the field in it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, EXAMPLE)
  await win(page).locator('[role="radio"]', { hasText: 'Pilot' }).click()
  await putAway(page)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('Rename this phase')
  await page.keyboard.press('Enter')
  await expect(win(page).locator('input')).toBeFocused()
  await expect(win(page).locator('input')).toHaveValue('Pilot')
})

for (const mode of ['2d', '3d']) {
  test(`a shape selected and let go (mode ${mode}): the window stands in ONE box and the drawing does not move; the row “Comes in with / Gone from” takes the place of the news’ row and gives it back`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, `sample=ticket-in-three-phases&mode=${mode}&view=phases`)
    await viewAtRest(page)
    await win(page).locator('[role="radio"]', { hasText: 'Today' }).click()
    await viewAtRest(page)
    const before = (await win(page).boundingBox())!
    const zoom = await zoomSaid(page)
    await expect(page.getByTestId('phase-news')).toBeVisible()
    const ticket = await shapeBox(page, 'n_ticket')
    await page.mouse.click(ticket.x + ticket.width / 2, ticket.y + ticket.height / 2)
    await expect.poll(() => selected(page)).toEqual(['n_ticket'])
    await expect(page.getByTestId('phase-marks')).toBeVisible()
    await expect(page.getByTestId('phase-news')).toHaveCount(0)
    await viewAtRest(page)
    expect(await win(page).boundingBox(), 'the window with a shape selected').toEqual(before)
    expect(await zoomSaid(page)).toBe(zoom)
    // The selected shape stands clear of the window: nothing of it is under the window's foot.
    expect((await shapeBox(page, 'n_ticket')).y).toBeGreaterThan(before.y + before.height)
    await page.keyboard.press('Escape')
    await expect.poll(() => selected(page)).toEqual([])
    await expect(page.getByTestId('phase-news')).toBeVisible()
    await expect(page.getByTestId('phase-marks')).toHaveCount(0)
    expect(await win(page).boundingBox(), 'the window with nothing selected again').toEqual(before)
    expect(errors).toEqual([])
  })
}

test('“Gone from” greys each phase the selected shape cannot be gone from and says why under its name; “it stays” is offered', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, EXAMPLE)
  await win(page).locator('[role="radio"]', { hasText: 'Scale' }).click()
  await viewAtRest(page)
  const pipeline = await shapeBox(page, 'n_deploy_pipeline')
  await page.mouse.click(pipeline.x + pipeline.width / 2, pipeline.y + pipeline.height / 2)
  await expect.poll(() => selected(page)).toEqual(['n_deploy_pipeline'])
  await page.getByTestId('phase-marks').getByLabel('Gone from').click()
  await expect(page.getByRole('option', { name: 'it stays' })).not.toHaveAttribute('aria-disabled', 'true')
  // The shape comes in with Scale: it can be gone from no phase of this drawing.
  for (const name of ['Pilot', 'Scale']) {
    const greyed = page.getByRole('option', { name, disabled: true })
    await expect(greyed).toContainText('What is selected comes in with this phase or a later one')
  }
  await page.keyboard.press('Escape')
})

test('by keys alone: Enter on the x leaves the keyboard on “Show phases”, and Enter there brings the window back with the keyboard on its phases; a pointer’s press on the x leaves the keyboard where it was', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, EXAMPLE)
  await win(page).locator('[role="radio"]', { hasText: 'Pilot' }).click()
  await pressIsOver(page)
  await x(page).focus()
  await page.keyboard.press('Enter')
  await expect(showPhases(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(win(page).getByRole('radio', { name: 'Pilot' })).toBeFocused()
  await x(page).click()
  await expect(chip(page)).toBeVisible()
  await expect(showPhases(page)).not.toBeFocused()
})

/* ------------------------------------------------------------------ the key to the next part of the window */

const NEXT_PART = process.platform === 'darwin' ? 'Alt+Meta+.' : 'Control+Alt+.'

/** Presses the key until the keyboard is among the bars on the stage (the third part of the round from the stage). */
async function keyboardToTheBars(page: Page): Promise<void> {
  for (let press = 0; press < 9; press++) {
    await page.keyboard.press(NEXT_PART)
    if (await page.waitForFunction(() => document.activeElement?.closest('.app__overlay') != null, null, { timeout: 400 }).then(() => true, () => false)) return
  }
  throw new Error('nine presses of the key did not bring the keyboard to the bars on the stage')
}

/** Whether what holds the keyboard shows that it does: the browser counts the focus as seen, and a ring or an outline is drawn. */
const ringDrawn = (page: Page) =>
  page.evaluate(() => {
    const held = document.activeElement!
    const style = getComputedStyle(held)
    // A ring is a shadow that spreads OUTSIDE the thing (the kit's: two of 2 and 4 px), or an outline: a line inside it
    // (the phase in hand wears one under its name) is no ring.
    const outside = style.boxShadow.split(/,(?![^(]*\))/).some((shadow) => !/inset/.test(shadow) && /\s[1-9]\d*(\.\d+)?px\s*$/.test(shadow.trim()))
    return held.matches(':focus-visible') && (outside || (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0))
  })

test('“Move the keyboard to the next part of the window”, after a pointer’s press: it lands on the phase in hand, not on the x, and a ring is drawn there and on the x; with the window put away it lands on “Show phases”, and Space there brings the window back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, EXAMPLE)
  // The pointer first: after its press the browser draws no ring by itself on a focus that a chord with Ctrl or Cmd gives.
  await win(page).locator('[role="radio"]', { hasText: 'Pilot' }).click()
  await keyboardToTheBars(page)
  await expect(win(page).getByRole('radio', { name: 'Pilot' })).toBeFocused()
  expect(await ringDrawn(page), 'a ring on the phase in hand').toBe(true)
  await page.keyboard.press('Shift+Tab')
  await expect(x(page)).toBeFocused()
  expect(await ringDrawn(page), 'a ring on the x').toBe(true)
  await page.keyboard.press('Enter')
  await expect(showPhases(page)).toBeFocused()
  // Escape gives the keyboard back to the stage, as on every bar; the key brings it to the chip again.
  await page.keyboard.press('Escape')
  await expect(showPhases(page)).not.toBeFocused()
  await keyboardToTheBars(page)
  await expect(showPhases(page)).toBeFocused()
  expect(await ringDrawn(page), 'a ring on “Show phases”').toBe(true)
  await page.keyboard.press('Space')
  await expect(win(page).getByRole('radio', { name: 'Pilot' })).toBeFocused()
})

/* ------------------------------------------------------------------ with a run on the stage */

const statusLine = (page: Page) => page.locator('.chrome-status__hint')
const tab = (page: Page, name: string) => page.locator('.factory-tabs [role="tab"]', { hasText: new RegExp(`^${name}$`) })
const RUN_OF_ALL = 'This run is of all phases at once.'
const runOnStage = (page: Page) => page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null)

/** The two roads on which a person comes to have a run on the stage in this view. */
async function throughStory(page: Page): Promise<void> {
  await tab(page, 'Story').click()
  await tab(page, 'Phases').click()
}
const ROADS: Record<string, (page: Page) => Promise<void>> = {
  'after a visit to the tab “Story”': throughStory,
  'after Space in the view and Space again': async (page) => {
    await page.keyboard.press(PLAY_KEY)
    await runOnStage(page)
    await page.keyboard.press(PLAY_KEY)
  },
}

const ALL_AT_ONCE = 'all phases at once'

/** Brings each state onto the stage in turn (all phases at once, then each phase) and answers what `read` says of each at rest. */
async function inEachState<T>(page: Page, read: (state: string) => Promise<T>): Promise<T[]> {
  const said: T[] = []
  for (const name of [null, ...PHASES]) {
    await (name === null ? win(page).getByTestId('phase-all') : win(page).locator('[role="radio"]', { hasText: name })).click()
    await zoomAtRest(page)
    said.push(await read(name ?? ALL_AT_ONCE))
  }
  return said
}

for (const { width, height } of [
  { width: 1280, height: 720 },
  { width: 1440, height: 820 },
  { width: 1920, height: 1080 },
]) {
  for (const [road, go] of Object.entries(ROADS)) {
    test(`with a run on the stage at ${width} x ${height}, ${road}: the window stands in the box it has with no run, in every state, and the status line says whole what the run is of`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      const errors = await openApp(page, EXAMPLE)
      await viewAtRest(page)
      const withNoRun = (await win(page).boundingBox())!
      await expect(statusLine(page)).not.toContainText(RUN_OF_ALL)
      await go(page)
      await runOnStage(page)
      await inEachState(page, async (state) => {
        expect(await win(page).boundingBox(), `the window with ${state}`).toEqual(withNoRun)
        // With a phase in hand the run is of that phase, and the window names it: the sentence is for a run of the whole drawing.
        if (state === ALL_AT_ONCE) await expect(statusLine(page), state).toContainText(RUN_OF_ALL)
        else await expect(statusLine(page), state).not.toContainText(RUN_OF_ALL)
        // The words are in the page whether they are cut or not: a line that is cut is wider than its box.
        expect(await statusLine(page).evaluate((line) => line.scrollWidth - line.clientWidth), `the status line with ${state}`).toBeLessThanOrEqual(0)
      })
      expect(errors).toEqual([])
    })
  }
}

/** The stepping card of a paused run. */
const steppingCard = (page: Page) => page.getByTestId('run-debug-card')

for (const [drawn, main] of Object.entries(MAINS_FIT)) {
  for (const [road, go] of Object.entries(ROADS)) {
    test(`at 1280 x 720, ${drawn}, ${road}: the window stands in its box and, where no stepping card takes the stage’s foot, the drawing is in every state as large as with no run and every shape in sight takes a press on its middle: none is under the window, none under the legend`, async ({ page }) => {
      await withReader(page)
      await page.setViewportSize({ width: 1280, height: 720 })
      const errors = await openApp(page, `sample=ticket-in-three-phases&mode=${main.mode}&view=phases`)
      const box = (await win(page).boundingBox())!
      const withNoRun = await inEachState(page, () => zoomSaid(page))
      await go(page)
      await runOnStage(page)
      // Where the stepping card stands the stage is fitted for it and
      // for the long play bar too: how large the drawing is and what lies under the window are for that card's own cases to hold.
      let fittedForTheCard = false
      const withRun = await inEachState(page, async (state) => {
        expect(await win(page).boundingBox(), `the window with ${state}`).toEqual(box)
        fittedForTheCard ||= (await steppingCard(page).count()) > 0
        if (fittedForTheCard) return null
        const { shapes } = await readRoom(page)
        expect(shapes.filter((shape) => shape.under !== null).map((shape) => `${shape.name} under ${shape.under}`), `with ${state}`).toEqual([])
        return zoomSaid(page)
      })
      if (!fittedForTheCard) expect(withRun).toEqual(withNoRun)
      expect(errors).toEqual([])
    })
  }
}

/**
 * How far what a person sees of the words of the window’s head reaches, in px: past the window’s inner right edge
 * and past the left edge of its x (0 or less: inside, and off the x); whether the name and the number are cut, the
 * number’s sentence whole, and whether the name would fit by itself with its place. Read from the words’ own boxes (a Range’s: an element may lie inside the window while its
 * words run out of it), each cut by every part between it and the window that hides what runs out of it.
 */
const headWords = (page: Page) =>
  win(page).evaluate((bar) => {
    const head = bar.querySelector('.k-window__head')!
    const x = head.querySelector(':scope > .k-iconbtn')!
    const frame = getComputedStyle(bar)
    const inner = bar.getBoundingClientRect().right - Number.parseFloat(frame.borderRightWidth) - Number.parseFloat(frame.paddingRight)
    let seenTo = Number.NEGATIVE_INFINITY
    const texts = document.createTreeWalker(head, NodeFilter.SHOW_TEXT)
    for (let text = texts.nextNode(); text; text = texts.nextNode()) {
      if (x.contains(text)) continue
      const words = document.createRange()
      words.selectNodeContents(text)
      for (const box of words.getClientRects()) {
        let right = box.right
        for (let part = text.parentElement; part && part !== bar; part = part.parentElement) {
          if (getComputedStyle(part).overflowX !== 'visible') right = Math.min(right, part.getBoundingClientRect().right)
        }
        if (right > box.left) seenTo = Math.max(seenTo, right)
      }
    }
    const named = head.querySelector('[data-testid="phase-named"]')!
    const name = named.querySelector('.ph-plate__name')!
    const place = named.querySelector('.ph-plate__at')
    const withPlace = name.scrollWidth + (place ? Number.parseFloat(getComputedStyle(name.parentElement!).columnGap) + place.getBoundingClientRect().width : 0)
    const cut = (words: Element | null) => words !== null && words.scrollWidth > words.clientWidth
    const number = named.querySelector('.ph-plate__fact')
    return { pastWindow: seenTo - inner, ontoX: seenTo - x.getBoundingClientRect().left, nameCut: cut(name), numberCut: cut(number), number: number?.getAttribute('title') ?? null, nameFitsAlone: withPlace <= named.clientWidth }
  })

/** Chooses with the pointer, in the window’s own picker, which of the roadmap’s numbers stands beside the phase. It leaves the first phase in hand. */
async function chooseNumber(page: Page, number: string): Promise<void> {
  await win(page).locator('[role="radio"]', { hasText: PHASES[0] }).click()
  await zoomAtRest(page)
  // The list closes when the numbers are worked out again under it: it is opened until one of its lines takes the press.
  await expect(async () => {
    await win(page).getByRole('combobox', { name: 'The number shown beside the phase' }).click()
    await page.getByRole('option', { name: new RegExp(`^${number} `) }).click({ timeout: 2_000 })
  }).toPass()
  await expect(win(page).getByTestId('phase-named').locator('.ph-plate__fact')).toHaveText(new RegExp(`^${number} `))
}

const LONG_NAME = 'Pilot with the platform team'

/** The roadmap’s three numbers by the names the picker says them with (the runner cannot read the app’s own list: its module reaches the pictures’ loader, which only the app’s build can run). */
const NUMBERS = ['Done', 'Lead time', 'Cost each']

/** What the head is tried with: the example’s names with each number the picker offers, and a name too long for any size with the number the window opens with. */
const HEADS: ReadonlyArray<{ named: string; kept: string; number: string | null }> = [
  ...NUMBERS.map((number) => ({ named: `the example’s names and the number “${number}”`, kept: 'neither the name nor the number is cut: the line is read whole', number })),
  { named: `a phase named “${LONG_NAME}”`, kept: 'the name is whole wherever it fits by itself', number: null },
]

for (const { width, height } of [
  { width: 1280, height: 720 },
  { width: 1440, height: 820 },
  { width: 1920, height: 1080 },
]) {
  for (const { named, kept, number } of HEADS) {
    test(`at ${width} x ${height}, with ${named}: in every state the words of the window’s head are inside the window and off its x, and ${kept}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      const errors = await openApp(page, EXAMPLE)
      await viewAtRest(page)
      if (number !== null) await chooseNumber(page, number)
      else {
        await win(page).locator('[role="radio"]', { hasText: 'Pilot' }).click()
        await page.keyboard.press('ControlOrMeta+k')
        await page.keyboard.type('Rename this phase')
        await page.keyboard.press('Enter')
        await win(page).locator('input').fill(LONG_NAME)
        await page.keyboard.press('Enter')
        await expect(win(page).getByTestId('phase-named').locator('.ph-plate__name')).toHaveText(LONG_NAME)
      }
      await inEachState(page, async (state) => {
        const words = await headWords(page)
        expect(words.pastWindow, `${state}: the head’s words past the window’s inner edge, px`).toBeLessThanOrEqual(0)
        expect(words.ontoX, `${state}: the head’s words past the left edge of the x, px`).toBeLessThanOrEqual(0)
        expect(words.nameCut && words.nameFitsAlone, `${state}: the name is cut though it fits by itself`).toBe(false)
        if (number === null) return
        expect([words.nameCut, words.numberCut], `${state}, “${words.number ?? 'no number'}”: the name is cut, the number is cut`).toEqual([false, false])
        // The number chosen is kept from phase to phase: what is judged is that number’s sentence of each phase.
        if (words.number !== null) expect(words.number, `${state}: the number the head says`).toMatch(new RegExp(`^${number} `))
      })
      expect(errors).toEqual([])
    })
  }
}

test('with a run on the stage, flat at 1440 x 820, the legend is its title’s line as on main, and no shape has its middle under it or under the window in any state', async ({ page }) => {
  await withReader(page)
  await page.setViewportSize({ width: 1440, height: 820 })
  const errors = await openApp(page, EXAMPLE)
  await throughStory(page)
  await runOnStage(page)
  await inEachState(page, async (state) => {
    // One line of the kit's small letters with its padding; the open card stood 117 to 144 px tall.
    expect((await page.locator('.factory-legend').boundingBox())!.height, `the legend with ${state}`).toBeLessThan(48)
    const { shapes } = await readRoom(page)
    expect(shapes.filter((shape) => shape.under !== null).map((shape) => `${shape.name} under ${shape.under}`), `with ${state}`).toEqual([])
  })
  expect(errors).toEqual([])
})

/** The switch between the two interfaces, in the status bar (the simple UI's own files name it by the same class: e2e/lean-lines.spec.ts). */
const SWITCH = 'button.chrome-status__shell'
/** The two interfaces the one window stands in: the drawing's name in the top bar of each, and how large the phase in hand is beside it, in px. */
const INTERFACES = [
  { ui: 'classic', topBarName: '.chrome-title__name', px: 15 },
  { ui: 'simple', topBarName: '.lean-name__button', px: 13 },
] as const

/** The interface under test, at rest: the classic UI is what a fresh browser opens; the simple UI is switched on by a real press on the switch. */
async function inInterface(page: Page, ui: (typeof INTERFACES)[number]['ui']): Promise<void> {
  if (ui === 'simple') {
    await page.locator(SWITCH).click()
    await expect(page.locator('.app')).toHaveClass(/app--lean/)
  }
  await viewAtRest(page)
}

const fontPx = (text: Locator) => text.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))

for (const { ui, topBarName, px } of INTERFACES) {
  test(`in the ${ui} UI at 1280 x 720 the phases’ window reads at the app’s sizes: the phase in hand ${px} px bold with no line under it and never larger than the drawing’s name in the top bar; its place, its number and the names to press 13 px; no words of the window are larger, and the signs of the two arrows alone are half again the names’ size`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, EXAMPLE)
    await inInterface(page, ui)
    await win(page).getByRole('radio', { name: 'Pilot' }).click()
    await viewAtRest(page)
    const head = win(page).getByTestId('phase-named')
    const name = head.locator('.ph-plate__name')
    await expect(name).toHaveText('Pilot')
    expect(await fontPx(name), 'the phase in hand').toBe(px)
    expect(await fontPx(name), 'beside the drawing’s name in the top bar').toBeLessThanOrEqual(await fontPx(page.locator(topBarName).first()))
    await expect(name).toHaveCSS('font-weight', '700')
    await expect(name).toHaveCSS('box-shadow', 'none')
    expect(await fontPx(head.locator('.ph-plate__at')), 'its place').toBe(13)
    expect(await fontPx(head.locator('.ph-plate__fact')), 'its number').toBe(13)
    expect(await fontPx(win(page).getByRole('radio', { name: 'Today' })), 'a name to press').toBe(13)
    const largest = await win(page).evaluate((el) =>
      Math.max(...[...el.querySelectorAll('*')].filter((one) => !one.closest('.ph-step') && one.getClientRects().length > 0 && [...one.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())).map((one) => parseFloat(getComputedStyle(one).fontSize))),
    )
    expect(largest, 'the largest words of the window').toBe(px)
    for (const sign of await win(page).locator('.ph-step .k-btn__label').all()) expect(await fontPx(sign), 'the sign of an arrow').toBe(19.5)
    expect(errors).toEqual([])
  })
}

/** A command's title, read from the app's own list: a control that runs the command is named by it. */
const titleOf = (page: Page, id: string) => page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === command)!.title, id)
const names = (page: Page) => win(page).getByRole('radio')
const inHead = (page: Page) => win(page).getByTestId('phase-named').locator('.ph-plate__name')

/** How far anything of the window's first row stands past the row's end or is cut, in px: 0 where the row holds everything whole. */
const rowSpills = (page: Page) =>
  win(page)
    .locator('.ph-row')
    .first()
    .evaluate((row) => {
      const end = row.getBoundingClientRect().right
      const past = [...row.children].map((part) => part.getBoundingClientRect().right - end)
      const cut = [...row.querySelectorAll('.k-btn__label, [role="radio"], .ph-compact__at')].map((words) => words.scrollWidth - words.clientWidth)
      return Math.round(Math.max(0, ...past, ...cut))
    })

/** How far a thing of the row stands after the one before it, in px. */
async function afterIt(before: Locator, after: Locator): Promise<number> {
  const [left, right] = [(await before.boundingBox())!, (await after.boundingBox())!]
  return Math.round(right.x - (left.x + left.width))
}

/** One press on the “+”, a name typed, Return: the phase stands last and is in hand. */
async function addPhase(page: Page, plus: Locator, name: string): Promise<void> {
  await plus.click()
  await expect(win(page).getByRole('textbox')).toBeFocused()
  await page.keyboard.type(name)
  await page.keyboard.press('Enter')
  await expect(inHead(page)).toHaveText(name)
}

for (const { ui } of INTERFACES) {
  test(`in the ${ui} UI at 1280 x 720 one press on the “+” after the last name adds a phase with its name ready to type; Return takes the name, it stands last and in hand, and all four names are still names to press on a row that holds everything whole, as are nine; in a narrower browser window, where the names give way to one name between two arrows, the “+” stands after the second arrow`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, EXAMPLE)
    await inInterface(page, ui)
    const plus = win(page).getByRole('button', { name: await titleOf(page, 'phase.add'), exact: true })
    await expect(plus).toHaveText('+')
    expect(await afterIt(names(page).last(), plus), 'from the last name to the “+”, px').toBeGreaterThanOrEqual(0)
    // The arrow to the phase after stands between them: 36 px, and the air on its two sides.
    expect(await afterIt(names(page).last(), plus), 'from the last name to the “+”, px').toBeLessThanOrEqual(52)

    await plus.click()
    await expect(win(page).getByRole('textbox')).toBeFocused()
    await expect(win(page).getByRole('textbox')).toHaveValue('Phase 4')
    await page.keyboard.type('Later')
    await page.keyboard.press('Enter')
    await expect(names(page)).toHaveText(['Today', 'Pilot', 'Scale', 'Later'])
    await expect(names(page).last()).toHaveAttribute('aria-checked', 'true')
    await expect(inHead(page)).toHaveText('Later')
    expect(await rowSpills(page), 'the row with four names: past its end or cut, px').toBe(0)
    for (const name of ['Today', 'Pilot', 'Scale', 'Later']) {
      await names(page).filter({ hasText: name }).click()
      await expect(inHead(page)).toHaveText(name)
    }

    // More phases: the window grows for their names, and the row holds them whole side by side.
    for (const name of ['Wider', 'Whole', 'Final', 'Ninth', 'Tenth']) {
      await addPhase(page, plus, name)
      expect(await rowSpills(page), `the row with ${await names(page).count()} names: past its end or cut, px`).toBe(0)
    }
    await expect(names(page)).toHaveCount(9)
    // A browser window in which the stage is 700 px wide has no room for nine names:
    // one name with its place stands between two arrows, and the “+” after the second.
    const one = win(page).getByTestId('phase-compact')
    await page.setViewportSize({ width: 1280 - Math.round((await stageBox(page)).width) + 700, height: 720 })
    await viewAtRest(page)
    await expect(one).toBeVisible()
    await expect(names(page)).toHaveCount(0)
    expect(await afterIt(one.getByRole('button', { name: await titleOf(page, 'phase.next'), exact: true }), plus), 'from the second arrow to the “+”, px').toBeGreaterThanOrEqual(0)
    expect(await afterIt(one.getByRole('button', { name: await titleOf(page, 'phase.next'), exact: true }), plus), 'from the second arrow to the “+”, px').toBeLessThanOrEqual(12)
    expect(await rowSpills(page), 'the row with one name between two arrows: past its end or cut, px').toBe(0)
    const phases = () => page.evaluate(() => (window.__app.useDoc.getState().doc as unknown as { phases: unknown[] }).phases.length)
    const before = await phases()
    await addPhase(page, plus, 'Target')
    expect(await phases()).toBe(before + 1)
    await expect(one).toContainText(`Target, ${before + 1} of ${before + 1}`)
    expect(errors).toEqual([])
  })
}

/** The drawing as it is written, with how many steps its history holds for Undo and for Redo. */
const withHistory = (page: Page) =>
  page.evaluate(() => {
    const { doc, past, future } = window.__app.useDoc.getState() as unknown as { doc: unknown; past: unknown[]; future: unknown[] }
    return { drawing: JSON.stringify(doc), undo: past.length, redo: future.length }
  })

for (const { ui } of INTERFACES) {
  test(`in the ${ui} UI at 1280 x 720 Escape after the “+” takes the new phase back, whatever was typed: the three names stand again with the phase that was in hand before in hand and the keyboard on it, the drawing is the one from before the press, and nothing of the phase is left to undo or to redo; Escape on the name of a phase that stood keeps the phase and its name`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, EXAMPLE)
    await inInterface(page, ui)
    const pilot = names(page).filter({ hasText: 'Pilot' })
    await pilot.click()
    await expect(inHead(page)).toHaveText('Pilot')
    const before = await withHistory(page)

    await win(page).getByRole('button', { name: await titleOf(page, 'phase.add'), exact: true }).click()
    await expect(win(page).getByRole('textbox')).toBeFocused()
    await expect(inHead(page)).toHaveText('Phase 4')
    await page.keyboard.type('Lat')
    await page.keyboard.press('Escape')
    await expect(win(page).getByRole('textbox')).toHaveCount(0)
    await expect(names(page)).toHaveText(['Today', 'Pilot', 'Scale'])
    await expect(pilot).toHaveAttribute('aria-checked', 'true')
    await expect(pilot).toBeFocused()
    await expect(inHead(page)).toHaveText('Pilot')
    expect(await withHistory(page)).toEqual(before)

    await page.keyboard.press('Shift+Enter')
    await expect(win(page).getByRole('textbox')).toHaveValue('Pilot')
    await page.keyboard.type('Trial')
    await page.keyboard.press('Escape')
    await expect(names(page)).toHaveText(['Today', 'Pilot', 'Scale'])
    expect(await withHistory(page)).toEqual(before)
    expect(errors).toEqual([])
  })
}

for (const { ui } of INTERFACES) {
  test(`in the ${ui} UI at 1280 x 720 the hint under a drawing’s first phases names the phase in hand: “Next” after “Add phases to this drawing”, the new phase after one press on the “+” and Return, “Next” again after the arrow before the names; with “Today” pressed it says that what is drawn now is in “Today”`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d&view=phases')
    await inInterface(page, ui)
    await page.getByRole('button', { name: await titleOf(page, 'phase.start'), exact: true }).click()
    const hint = page.getByTestId('phase-card')
    await expect(inHead(page)).toHaveText('Next')
    await expect(hint).toContainText('What you draw now comes in with “Next”.')

    await addPhase(page, win(page).getByRole('button', { name: await titleOf(page, 'phase.add'), exact: true }), 'Later')
    await expect(hint).toContainText('What you draw now comes in with “Later”.')
    await win(page).getByRole('button', { name: await titleOf(page, 'phase.back'), exact: true }).click()
    await expect(inHead(page)).toHaveText('Next')
    await expect(hint).toContainText('What you draw now comes in with “Next”.')
    await names(page).filter({ hasText: 'Today' }).click()
    await expect(hint).toContainText('What you draw now is in “Today”.')
    expect(errors).toEqual([])
  })
}

for (const { ui } of INTERFACES) {
  test(`in the ${ui} UI at 1280 x 720 an arrow stands before the first name and one after the last: “‹” goes from Pilot back to Today and “›” on again; two quick presses on an arrow are two steps and open no name, in the window and on the chip; and with a fourth name all four are still names to press on a row that holds everything whole`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, EXAMPLE)
    await inInterface(page, ui)
    const [toBack, toNext] = [await titleOf(page, 'phase.back'), await titleOf(page, 'phase.next')]
    const back = win(page).getByRole('button', { name: toBack, exact: true })
    const next = win(page).getByRole('button', { name: toNext, exact: true })
    const plus = win(page).getByRole('button', { name: await titleOf(page, 'phase.add'), exact: true })
    await expect(back).toHaveText('‹')
    await expect(next).toHaveText('›')
    expect(await afterIt(back, names(page).first()), 'from “‹” to the first name, px').toBeGreaterThanOrEqual(0)
    expect(await afterIt(names(page).last(), next), 'from the last name to “›”, px').toBeGreaterThanOrEqual(0)
    expect(await afterIt(next, plus), 'from “›” to the “+”, px').toBeGreaterThanOrEqual(0)

    await names(page).filter({ hasText: 'Pilot' }).click()
    await expect(inHead(page)).toHaveText('Pilot')
    await back.click()
    await expect(inHead(page)).toHaveText('Today')
    await expect(names(page).first()).toHaveAttribute('aria-checked', 'true')
    await next.click()
    await expect(inHead(page)).toHaveText('Pilot')
    await back.click()
    await expect(inHead(page)).toHaveText('Today')
    await next.dblclick()
    await expect(inHead(page)).toHaveText('Scale')
    await expect(win(page).getByRole('textbox'), 'no name opens to be typed').toHaveCount(0)

    await addPhase(page, plus, 'Later')
    await expect(names(page)).toHaveText(['Today', 'Pilot', 'Scale', 'Later'])
    expect(await rowSpills(page), 'the row with the two arrows, four names and the “+”: past its end or cut, px').toBe(0)
    for (const name of ['Today', 'Pilot', 'Scale', 'Later']) {
      await names(page).filter({ hasText: name }).click()
      await expect(inHead(page)).toHaveText(name)
    }

    // The chip that stays while the window is put away: its two arrows step as they did, and two quick presses bring no window back.
    await x(page).click()
    await expect(chip(page).getByTestId('phase-compact')).toContainText('Later, 4 of 4')
    await chip(page).getByRole('button', { name: toBack, exact: true }).dblclick()
    await expect(chip(page).getByTestId('phase-compact')).toContainText('Pilot, 2 of 4')
    await expect(win(page), 'the window stays put away').toHaveCount(0)
    expect(errors).toEqual([])
  })
}

/** The sizes of text a person can choose beyond the usual one, in the order the status bar's "A+" goes through them. */
const LARGER_TEXT = ['115', '130', '150'] as const

/** The window's menu, found by its name: in words, or as its sign where the names took the room of its words. */
const menu = (page: Page) => win(page).getByRole('button', { name: 'Change phases', exact: true })

/** Presses the status bar's "A+" once and waits for the size of text it chose. */
async function largerText(page: Page, step: (typeof LARGER_TEXT)[number]): Promise<void> {
  await page.locator('.chrome-status__text-size button', { hasText: 'A+' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-text-size', step)
  await viewAtRest(page)
}

for (const { ui } of INTERFACES) {
  test(`in the ${ui} UI at 1280 x 720, at each larger size of text chosen by the status bar’s “A+”, the window’s first row holds everything whole; the window grows with the text, so at the largest the three names still stand side by side beside the menu “Change phases” in words, and the “+” after them still adds a phase`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, EXAMPLE)
    await inInterface(page, ui)
    await names(page).filter({ hasText: 'Pilot' }).click()
    for (const step of LARGER_TEXT) {
      await largerText(page, step)
      await expect(names(page), `at ${step} %: the three names side by side`).toHaveText(PHASES)
      await expect(menu(page), `at ${step} %: the menu in words`).toHaveText('Change phases')
      expect(await rowSpills(page), `at ${step} %: the row past its end or cut, px`).toBe(0)
    }
    await addPhase(page, win(page).getByRole('button', { name: await titleOf(page, 'phase.add'), exact: true }), 'Later')
    await expect(names(page), 'at 150 % with a fourth phase: four names side by side').toHaveText([...PHASES, 'Later'])
    expect(await rowSpills(page), 'at 150 % with a fourth phase: the row past its end or cut, px').toBe(0)
    expect(errors).toEqual([])
  })
}

/**
 * Three names of thirty letters each, and what the window shows of each at every size of text where it is as wide
 * as the stage of each UI lets it be at 1280 x 720: whole where the row has room, else cut alike, never on a space.
 */
const LONG_NAMES = ['Today as the teams work it now', 'Pilot with two teams in Europe', 'Scale to every team everywhere']
const LONG_NAMES_SHOWN = {
  classic: {
    '100': ['Today as the teams wo…', 'Pilot with two teams…', 'Scale to every team e…'],
    '115': ['Today as the te…', 'Pilot with two…', 'Scale to every…'],
    '130': ['Today as the…', 'Pilot with t…', 'Scale to eve…'],
    '150': ['Today as…', 'Pilot wit…', 'Scale to…'],
  },
  simple: {
    '100': LONG_NAMES,
    '115': LONG_NAMES,
    '130': ['Today as the teams work…', 'Pilot with two teams in…', 'Scale to every team ever…'],
    '150': ['Today as the teams w…', 'Pilot with two teams…', 'Scale to every team…'],
  },
} as const

for (const { ui } of INTERFACES) {
  test(`in the ${ui} UI at 1280 x 720 three phases named with thirty letters each stand side by side at every size of text, in a window that has grown for them as far as the stage has room: each name whole or cut alike, told whole to a screen reader, with nothing of the row spilt, the menu “Change phases” in words and both arrows 24 px wide at the least; at the largest the third name shows its whole name in its tip and a press on it picks it`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, EXAMPLE)
    await inInterface(page, ui)
    const third = await page.evaluate((long) => {
      const store = window.__app.useDoc.getState() as unknown as { doc: { phases: Array<{ id: string }> }; setPhases: (inputs: Array<{ id: string; name: string }>) => unknown }
      store.setPhases(store.doc.phases.map((phase, at) => ({ id: phase.id, name: long[at] })))
      return store.doc.phases[2].id
    }, LONG_NAMES)
    for (const step of ['100', ...LARGER_TEXT] as const) {
      if (step !== '100') await largerText(page, step)
      await expect(names(page), `at ${step} %: the three names side by side`).toHaveText(LONG_NAMES_SHOWN[ui][step])
      for (const [at, name] of LONG_NAMES.entries()) await expect(names(page).nth(at), `at ${step} %: what a screen reader is told`).toHaveAccessibleName(name)
      await expect(menu(page), `at ${step} %: the menu in words`).toHaveText('Change phases')
      expect(await rowSpills(page), `at ${step} %: the row past its end or cut, px`).toBe(0)
      for (const arrow of await win(page).locator('.ph-step').all()) expect((await arrow.boundingBox())!.width, `at ${step} %: an arrow’s width, px`).toBeGreaterThanOrEqual(24)
    }
    await names(page).nth(2).hover()
    await expect(page.getByRole('tooltip')).toHaveText(LONG_NAMES[2])
    await names(page).nth(2).click()
    await expect(inHead(page)).toHaveText(LONG_NAMES[2])
    expect(await holds(page)).toBe(third)
    expect(errors).toEqual([])
  })
}

/** Whether the app holds a message of these words now: said, and not yet let go. */
const holdsSaid = (page: Page, words: string) => page.evaluate((said) => (window.__app.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.some((one) => one.message === said), words)

/**
 * ONE ROAD TO A SENTENCE OF THE APP: nothing holds the sentence before the press (an earlier road's has been let
 * go), the press says it anew, and the page shows its words: the classic UI in a message, the simple UI in its line.
 */
async function says(page: Page, words: string, press: () => Promise<void>): Promise<void> {
  await expect.poll(() => holdsSaid(page, words), { timeout: 40_000, message: `an earlier “${words}” is let go` }).toBe(false)
  await press()
  await expect.poll(() => holdsSaid(page, words), { message: `“${words}” is said` }).toBe(true)
  await expect(page.getByText(words, { exact: true }).filter({ visible: true }).first()).toBeVisible()
}

for (const { ui } of INTERFACES) {
  test(`in the ${ui} UI “Next phase” stops at the last phase and says so, naming what makes the next one, and “Previous phase” at the first: by the window’s arrows, by the command from the list, by the chip’s arrow and by its arrow key; no phase is made, and the arrow keys on the names still go round`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, EXAMPLE)
    await inInterface(page, ui)
    const [toBack, toNext, toAdd] = [await titleOf(page, 'phase.back'), await titleOf(page, 'phase.next'), await titleOf(page, 'phase.add')]
    const atTheLast = `“Scale” is the last phase. “${toAdd}” makes the next one.`
    const atTheFirst = '“Today” is the first phase.'

    // The window's two arrows; after a press the keyboard is on the names, and there the arrow keys go round.
    await names(page).filter({ hasText: 'Scale' }).click()
    await expect(inHead(page)).toHaveText('Scale')
    await says(page, atTheLast, () => win(page).getByRole('button', { name: toNext, exact: true }).click())
    await expect(inHead(page)).toHaveText('Scale')
    await expect(names(page)).toHaveText(PHASES)
    await page.keyboard.press('ArrowRight')
    await expect(inHead(page)).toHaveText('Today')
    await says(page, atTheFirst, () => win(page).getByRole('button', { name: toBack, exact: true }).click())
    await expect(inHead(page)).toHaveText('Today')
    await page.keyboard.press('ArrowLeft')
    await expect(inHead(page)).toHaveText('Scale')

    // The command, from the list of commands.
    await says(page, atTheLast, async () => {
      await page.keyboard.press('ControlOrMeta+k')
      await page.keyboard.type(toNext)
      await expect(page.locator('[role="option"]').first()).toContainText(toNext)
      await page.keyboard.press('Enter')
    })
    await expect(inHead(page)).toHaveText('Scale')

    // The chip that stays while the window is put away: its arrow, then its arrow key (the keyboard is on it after the press).
    await x(page).click()
    const one = chip(page).getByTestId('phase-compact')
    await expect(one).toContainText('Scale, 3 of 3')
    await says(page, atTheLast, () => chip(page).getByRole('button', { name: toNext, exact: true }).click())
    await expect(one).toBeFocused()
    await says(page, atTheLast, () => page.keyboard.press('ArrowRight'))
    await expect(one).toContainText('Scale, 3 of 3')
    expect(await page.evaluate(() => (window.__app.useDoc.getState().doc as unknown as { phases: unknown[] }).phases.length), 'no phase was made').toBe(3)
    expect(errors).toEqual([])
  })
}

/**
 * The window's lower line of news: its words, and whether its last letters are cut. The row takes less than a pixel
 * from the news for a neighbour that has no room, which draws the three dots while the line's whole pixels still
 * say that it fits: so the text's own box is held against the line's as well.
 */
const newsRead = (page: Page) =>
  win(page)
    .getByTestId('phase-news')
    .evaluate((line) => {
      const words = document.createRange()
      words.selectNodeContents(line)
      return { says: line.textContent, scrolls: line.scrollWidth - line.clientWidth, cut: words.getBoundingClientRect().right > line.getBoundingClientRect().right }
    })

for (const { ui } of INTERFACES) {
  test(`in the ${ui} UI at 1280 x 720, on a drawing marked as a picture, the window says what the phase brings, whole, and nothing about a number; the top bar still says the mark`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, EXAMPLE)
    await inInterface(page, ui)
    await page.evaluate(() => window.__app.useDoc.getState().updateFactory({ picture: true }))
    await win(page).locator('[role="radio"]', { hasText: PHASES[0] }).click()
    await viewAtRest(page)
    await expect(page.getByText('A picture, not a factory', { exact: true })).toBeVisible()
    await expect(win(page).locator('.ph-plate__fact, [data-roadmap="number"]')).toHaveCount(0)
    await expect(win(page)).not.toContainText('No number')
    expect(await newsRead(page)).toEqual({ says: expect.stringMatching(/^Today: \d+ shapes and \d+ connectors$/), scrolls: 0, cut: false })
    expect(errors).toEqual([])
  })
}

/** How far the row of the news stands past the window's right edge, in px: 0 or less where the row ends inside the window. */
const newsRowPastWindow = (page: Page) =>
  win(page).evaluate((bar) => {
    const row = bar.querySelector('[data-testid="phase-news"]')!.parentElement!
    return Math.round(Math.max(...[...row.children].map((part) => part.getBoundingClientRect().right)) - bar.getBoundingClientRect().right)
  })

for (const { ui } of INTERFACES) {
  test(`in the ${ui} UI at 1280 x 720 the news of a phase is whole wherever its words have room beside the number, which gives way first: “Scale” at the usual size of text and “Pilot” at each larger one, not cut by a fraction of a pixel; at the largest, “Scale” has no room: it is cut and its row still ends inside the window`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, EXAMPLE)
    await inInterface(page, ui)
    /** By the state it is read in: how far the news is cut in whole px, and whether its words end past its box. */
    const seen: Record<string, { scrolls: number; cut: boolean }> = {}
    const read = async (state: string) => {
      await viewAtRest(page)
      const { scrolls, cut } = await newsRead(page)
      seen[state] = { scrolls, cut }
    }
    await names(page).filter({ hasText: 'Scale' }).click()
    await read('Scale at 100 %')
    await names(page).filter({ hasText: 'Pilot' }).click()
    for (const step of LARGER_TEXT) {
      await largerText(page, step)
      await read(`Pilot at ${step} %`)
    }
    const whole = { scrolls: 0, cut: false }
    expect(seen).toEqual({ 'Scale at 100 %': whole, 'Pilot at 115 %': whole, 'Pilot at 130 %': whole, 'Pilot at 150 %': whole })

    await names(page).filter({ hasText: 'Scale' }).click()
    await viewAtRest(page)
    expect((await newsRead(page)).scrolls, '“Scale” at the largest text: how far the news is cut, px').toBeGreaterThan(0)
    expect(await newsRowPastWindow(page), '“Scale” at the largest text: the row past the window’s edge, px').toBeLessThanOrEqual(0)
    expect(errors).toEqual([])
  })
}

/** The example “Abstract factories with phases” in the view Phases, flat, and its four phases by name. */
const ABSTRACT = 'sample=abstract-factory&mode=2d&view=phases'
const ABSTRACT_PHASES = ['Design', 'As services', 'One cloud', 'On your machines']
/**
 * How large the page draws that example with each of its phases in hand, in per cent, as it did while the window
 * was 640 px wide whatever its names (measured on the development server, drawn on a graphics card): a window
 * that is wider for its names makes no phase smaller.
 */
const ABSTRACT_SIZES = [
  { size: '1280 x 720', viewport: { width: 1280, height: 720 }, fit: { classic: [30, 30, 27, 22], simple: [42, 41, 31, 25] } },
  { size: '1440 x 900', viewport: { width: 1440, height: 900 }, fit: { classic: [36, 36, 29, 24], simple: [47, 47, 47, 40] } },
] as const

/** The window's box on the page, once the view rests. */
async function boxAtRest(page: Page) {
  await viewAtRest(page)
  return (await win(page).boundingBox())!
}

/** How far the window's middle stands from the middle of the stage, in px. */
async function offCentre(page: Page): Promise<number> {
  const [stage, box] = [await stageBox(page), await boxAtRest(page)]
  return Math.abs(box.x + box.width / 2 - (stage.x + stage.width / 2))
}

/** Where the camera stands, as one text, to a thousandth of a unit. */
const pose = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.bridge.camera!.getPose(), (_, value) => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value)))

for (const { ui } of INTERFACES) {
  for (const { size, viewport, fit } of ABSTRACT_SIZES) {
    test(`in the ${ui} UI at ${size} the four names of Abstract factories with phases stand whole side by side beside the words of the menu, on one line, with nothing of the row spilt; the window is inside the stage, centred, in one box whatever phase is in hand, and as tall as with three short names`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await openApp(page, EXAMPLE)
      await inInterface(page, ui)
      const withThreeShortNames = await boxAtRest(page)
      const errors = await openApp(page, ABSTRACT)
      // The browser keeps the simple UI: the second drawing opens in it.
      await expect(page.locator('.app')).toHaveClass(ui === 'simple' ? /app--lean/ : /app/)
      await expect(names(page)).toHaveText(ABSTRACT_PHASES)
      await expect(menu(page)).toHaveText('Change phases')
      expect(await rowSpills(page), 'the row past its end or cut, px').toBe(0)
      const [stage, box] = [await stageBox(page), await boxAtRest(page)]
      expect(box.x, 'the window’s left edge, inside the stage').toBeGreaterThanOrEqual(stage.x)
      expect(box.x + box.width, 'the window’s right edge, inside the stage').toBeLessThanOrEqual(stage.x + stage.width)
      expect(await offCentre(page), 'from the middle of the stage, px').toBeLessThanOrEqual(1)
      expect(box.height, 'as tall as with three short names').toBe(withThreeShortNames.height)
      expect(box.width, 'wider than with three short names').toBeGreaterThan(withThreeShortNames.width)
      for (const [at, name] of ABSTRACT_PHASES.entries()) {
        await names(page).nth(at).click()
        await expect(inHead(page)).toHaveText(name)
        expect(await boxAtRest(page), `with “${name}” in hand: the window’s box`).toEqual(box)
        expect(await zoomSaid(page), `with “${name}” in hand: how large the drawing is, per cent`).toBe(fit[ui][at])
      }
      expect(errors).toEqual([])
    })
  }
}

/** Ten names of thirty letters each with no blank in them: cut to a count of letters, each shows that many. */
const TEN_LONG_NAMES = Array.from({ length: 10 }, (_, at) => `Phase-${String(at + 1).padStart(2, '0')}-of-our-ten-phase-plan`)

for (const { ui } of INTERFACES) {
  test(`in the ${ui} UI at 1280 x 720 ten phases named with thirty letters each: the window is as wide as its room and inside the stage, the names are cut alike or one name stands with its place, nothing of the row is spilt, each cut name is told whole to a screen reader and in its tip, a press picks it, and the arrows step on`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, EXAMPLE)
    await inInterface(page, ui)
    await page.evaluate((long) => {
      const store = window.__app.useDoc.getState() as unknown as { doc: { phases: Array<{ id: string }> }; setPhases: (inputs: Array<{ id?: string; name: string }>) => unknown }
      store.setPhases(long.map((name, at) => (store.doc.phases[at] ? { id: store.doc.phases[at].id, name } : { name })))
    }, TEN_LONG_NAMES)
    const [stage, box] = [await stageBox(page), await boxAtRest(page)]
    expect(Math.round(box.x - stage.x), 'from the stage’s left edge to the window, px').toBe(12)
    expect(Math.round(stage.x + stage.width - box.x - box.width), 'from the window to the stage’s right edge, px').toBe(12)
    expect(await rowSpills(page), 'the row past its end or cut, px').toBe(0)
    // The classic UI's stage has no room for ten names of six letters and the mark; the simple UI's has.
    const one = win(page).getByTestId('phase-compact')
    expect(await one.count(), 'one name with its place').toBe(ui === 'classic' ? 1 : 0)
    if (ui === 'simple') {
      const shown = await names(page).allInnerTexts()
      expect(new Set(shown.map((name) => name.length)).size, 'the names are cut alike').toBe(1)
      expect(shown[0].length, 'six letters and the mark at the least').toBeGreaterThanOrEqual(7)
      for (const [at, name] of TEN_LONG_NAMES.entries()) {
        expect(shown[at], 'a name’s first letters and the mark').toBe(`${name.slice(0, shown[at].length - 1)}…`)
        await expect(names(page).nth(at), 'what a screen reader is told').toHaveAccessibleName(name)
      }
      await names(page).nth(9).hover()
      await expect(page.getByRole('tooltip')).toHaveText(TEN_LONG_NAMES[9])
      await names(page).nth(9).click()
      await expect(inHead(page)).toHaveText(TEN_LONG_NAMES[9])
      await names(page).nth(0).click()
    }
    const next = win(page).getByRole('button', { name: await titleOf(page, 'phase.next'), exact: true })
    await next.click()
    const stepped = TEN_LONG_NAMES.indexOf(await inHead(page).innerText())
    expect(stepped, 'the arrow went to a phase').toBeGreaterThanOrEqual(0)
    await next.click()
    await expect(inHead(page)).toHaveText(TEN_LONG_NAMES[stepped + 1])
    if (ui === 'classic') await expect(one).toContainText(`${stepped + 2} of 10`)
    expect(await boxAtRest(page), 'the window’s box after the steps').toEqual(box)
    expect(errors).toEqual([])
  })

  test(`in the ${ui} UI at 1280 x 720 the last phase of Abstract factories with phases renamed to a name of twenty letters: the window keeps its box while the letters are typed and is wider once Return took the name, as tall as before and centred, with nothing of the row spilt; a view that a drag had moved stays where it was`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, ABSTRACT)
    await inInterface(page, ui)
    const stage = await stageBox(page)
    const framed = await pose(page)
    const from = { x: stage.x + stage.width - 40, y: stage.y + stage.height - 60 }
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    for (const step of [1, 2, 3, 4]) await page.mouse.move(from.x - 20 * step, from.y - 10 * step)
    await page.mouse.up()
    const box = await boxAtRest(page)
    const placed = await pose(page)
    expect(placed, 'the drag moved the view').not.toBe(framed)

    await names(page).last().dblclick()
    await expect(win(page).getByRole('textbox')).toBeFocused()
    await page.keyboard.type('On your own machines')
    expect(await boxAtRest(page), 'the window’s box while the letters are typed').toEqual(box)
    await page.keyboard.press('Enter')
    await expect(names(page)).toHaveText([...ABSTRACT_PHASES.slice(0, 3), 'On your own machines'])
    const wider = await boxAtRest(page)
    expect(wider.width, 'the window with the longer name, px').toBeGreaterThan(box.width)
    expect(wider.height, 'as tall as before').toBe(box.height)
    expect(await offCentre(page), 'from the middle of the stage, px').toBeLessThanOrEqual(1)
    expect(await rowSpills(page), 'the row past its end or cut, px').toBe(0)
    expect(await pose(page), 'the view where the drag put it').toBe(placed)
    expect(errors).toEqual([])
  })
}

/** Twelve such names: the most phases a drawing has. */
const TWELVE_LONG_NAMES = [...TEN_LONG_NAMES, 'Phase-11-of-our-ten-phase-plan', 'Phase-12-of-our-ten-phase-plan']
/**
 * The sizes of text at which ten and twelve such names stand side by side at 1280 x 720, in the order of
 * `INTERFACES`: as the bar's measure says for the row each interface has there. At every other size one name stands
 * with its place.
 */
const SIDE_BY_SIDE = [
  { 10: [], 12: [] },
  { 10: ['100', '115'], 12: ['100'] },
] as const satisfies ReadonlyArray<Record<10 | 12, readonly string[]>>

for (const [at, { ui }] of INTERFACES.entries()) {
  test(`in the ${ui} UI at 1280 x 720 ten and twelve phases named with thirty letters each, at every size of text: nothing of the first row is spilt or cut, the names are cut alike or one name stands with its place, each cut name is told whole to a screen reader and in its tip, and the arrows step on`, async ({ page }) => {
    // Eight rows of names, each read once the view rests.
    test.slow()
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, EXAMPLE)
    await inInterface(page, ui)
    const one = win(page).getByTestId('phase-compact')
    const all = win(page).getByTestId('phase-all')
    const next = win(page).getByRole('button', { name: await titleOf(page, 'phase.next'), exact: true })

    // Ten names while the text grows a step at a time, then twelve while it comes back down: the names a drawing is given add phases and take none away.
    const sizes = ['100', ...LARGER_TEXT] as const
    const rows = [...sizes.map((step) => ({ long: TEN_LONG_NAMES, step, press: 'A+' })), ...sizes.toReversed().map((step) => ({ long: TWELVE_LONG_NAMES, step, press: 'A−' }))]
    const root = page.locator('html')
    for (const [row, { long, step, press }] of rows.entries()) {
      // The first row of each walk stands at the size the walk before it ended on.
      if (row % sizes.length !== 0) await page.locator('.chrome-status__text-size button', { hasText: press }).click()
      await (step === '100' ? expect(root).not.toHaveAttribute('data-text-size') : expect(root).toHaveAttribute('data-text-size', step))
      const said = `${long.length} names at ${step} %`
      await page.evaluate((named) => {
        const store = window.__app.useDoc.getState() as unknown as { doc: { phases: Array<{ id: string }> }; setPhases: (inputs: Array<{ id?: string; name: string }>) => unknown }
        store.setPhases(named.map((name, place) => (store.doc.phases[place] ? { id: store.doc.phases[place].id, name } : { name })))
      }, long)
      const [stage, box] = [await stageBox(page), await boxAtRest(page)]
      expect(box.x, `${said}: the window inside the stage, its left edge`).toBeGreaterThanOrEqual(stage.x)
      expect(box.x + box.width, `${said}: the window inside the stage, its right edge`).toBeLessThanOrEqual(stage.x + stage.width)
      expect(await rowSpills(page), `${said}: the row past its end or cut, px`).toBe(0)
      await expect(all, `${said}: the button at the row’s end says its words whole`).toHaveText('All phases at once')

      const sideBySide = (SIDE_BY_SIDE[at][long.length as 10 | 12] as readonly string[]).includes(step)
      await expect(one, `${said}: one name with its place`).toHaveCount(sideBySide ? 0 : 1)
      await expect(names(page), `${said}: names side by side`).toHaveCount(sideBySide ? long.length : 0)
      if (sideBySide) {
        const shown = await names(page).allInnerTexts()
        expect(new Set(shown.map((name) => name.length)).size, `${said}: the names are cut alike`).toBe(1)
        expect(shown[0].length, `${said}: six letters and the mark at the least`).toBeGreaterThanOrEqual(7)
        for (const [place, name] of long.entries()) {
          expect(shown[place], `${said}: a name’s first letters and the mark`).toBe(`${name.slice(0, shown[place].length - 1)}…`)
          await expect(names(page).nth(place), `${said}: what a screen reader is told`).toHaveAccessibleName(name)
        }
        await names(page).last().hover()
        await expect(page.getByRole('tooltip'), `${said}: the tip of a cut name`).toHaveText(long[long.length - 1])
      }
      // From all phases at once the arrow goes to a phase, and from that one to the next.
      await all.click()
      await next.click()
      const stepped = long.indexOf(await inHead(page).innerText())
      expect(stepped, `${said}: the arrow went to a phase`).toBeGreaterThanOrEqual(0)
      await next.click()
      await expect(inHead(page), `${said}: the arrow stepped on`).toHaveText(long[stepped + 1])
      if (!sideBySide) await expect(one, `${said}: the name’s place`).toContainText(`${stepped + 2} of ${long.length}`)
      expect(await rowSpills(page), `${said}, after the steps: the row past its end or cut, px`).toBe(0)
    }
    expect(errors).toEqual([])
  })
}
