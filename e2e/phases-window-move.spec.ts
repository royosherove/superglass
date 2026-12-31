import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { at, lieOn } from '../src/stageRoom/tries/judge.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { selected, stageBox, win, zoomSaid } from './phasesWindow.ts'
import { readRoom, withReader } from './stage-room/read.ts'

/*
 * The phases' window is MOVED BY ITS HEAD: a person can put the window where it does not cover what they
 * look at. By a real pointer and real keys, at 1280 x 720 with the panel under the drawing open (the stage
 * is 932 x 384 there): where it may stand, what still takes its own press beside it, what is kept, every way
 * home, how often the drawing is framed, and what the stage's room does with a window a person moved.
 */

const EXAMPLE = 'sample=ticket-in-three-phases&mode=2d&view=phases'
const KEY = 'superglass.phasesWindow.v1'
const kept = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null') as { away: boolean; at: { x: number; y: number } | null } | null, KEY)

/** The window's top left corner, in whole px from the stage's: what the key holds of a moved window. */
async function standsAt(page: Page): Promise<{ x: number; y: number }> {
  const [stage, box] = [await stageBox(page), (await win(page).boundingBox())!]
  return { x: Math.round(box.x - stage.x), y: Math.round(box.y - stage.y) }
}

/** A point of the head that is no control: the middle of the window's name, "Phases". */
async function onTheHead(page: Page): Promise<{ x: number; y: number }> {
  const name = (await win(page).locator('.k-window__title').boundingBox())!
  return { x: name.x + name.width / 2, y: name.y + name.height / 2 }
}

/** Drags the window by its head as a hand does: a press, four moves, the release; `during` looks after each move. */
async function dragBy(page: Page, dx: number, dy: number, during?: () => Promise<void>): Promise<void> {
  const from = await onTheHead(page)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (const part of [0.25, 0.5, 0.75, 1]) {
    await page.mouse.move(from.x + dx * part, from.y + dy * part)
    await during?.()
  }
  await page.mouse.up()
}

/**
 * Counts, in the page, how often the camera leaves a rest: ONE for each fit, however long it glides. Looked at
 * in every frame; a rest is twelve frames with the same pose, as `viewAtRest` has it.
 */
const watchCamera = (page: Page) =>
  page.evaluate(() => {
    const seen = ((window as unknown as { __cameraLeft: { times: number } }).__cameraLeft = { times: 0 })
    const pose = () => JSON.stringify(window.__app.bridge.camera!.getPose())
    let was = pose()
    let moving = false
    let still = 0
    const look = () => {
      const now = pose()
      if (now !== was) {
        if (!moving) seen.times += 1
        moving = true
        still = 0
      } else if (++still >= 12) moving = false
      was = now
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
const cameraLeftItsRest = (page: Page) => page.evaluate(() => (window as unknown as { __cameraLeft: { times: number } }).__cameraLeft.times)

/** Waits out the time in which a fit would begin (the rig looks at its room four times a second) and end. */
async function settled(page: Page): Promise<void> {
  await page.waitForTimeout(700)
  await viewAtRest(page)
}

/** Runs a row of the list of commands, found by the words a person would type. */
async function fromTheList(page: Page, typed: string, row: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(typed)
  await expect(page.locator('[role="option"]').first(), `“${typed}” typed into the list of commands`).toContainText(row)
  await page.keyboard.press('Enter')
}

/** Where the window stands at 1280 x 720: its first place, and the four corners of the stage's free part, 8 px in. The row at the stage's foot begins 334 px under the stage's top. */
const HOME = { x: 146, y: 12 }
const CORNERS = [
  { corner: 'lower right', by: [2000, 2000], at: { x: 284, y: 228 } },
  { corner: 'upper left', by: [-3000, -3000], at: { x: 8, y: 8 } },
  { corner: 'upper right', by: [3000, -3000], at: { x: 284, y: 8 } },
  { corner: 'lower left', by: [-3000, 3000], at: { x: 8, y: 228 } },
] as const

async function open(page: Page, query = EXAMPLE, size = { width: 1280, height: 720 }): Promise<string[]> {
  await page.setViewportSize(size)
  await withReader(page)
  const errors = await openApp(page, query)
  await viewAtRest(page)
  return errors
}

test('dragged by its head to each corner of the stage’s free part, the window stays inside it, clear of the camera’s row and the zoom’s buttons; at each corner “Present”, the x, and every button at the stage’s foot take their own press', async ({ page }) => {
  const errors = await open(page)
  expect(await standsAt(page)).toEqual(HOME)
  await expect(win(page)).not.toHaveAttribute('data-moved')
  const foot = page.locator('.chrome-viewbar__bar button')
  for (const { corner, by, at: place } of CORNERS) {
    await dragBy(page, by[0], by[1])
    await expect.poll(() => kept(page), `the place kept at the ${corner}`).toEqual({ away: false, at: place })
    expect(await standsAt(page), `the window at the ${corner}`).toEqual(place)
    await expect(win(page)).toHaveAttribute('data-moved', '')
    const [stage, box, row] = [await stageBox(page), (await win(page).boundingBox())!, (await page.locator('.chrome-viewbar__bar').first().boundingBox())!]
    expect(box.y + box.height, `at the ${corner} the window ends over the camera’s row`).toBeLessThanOrEqual(row.y - 8)
    expect(box.x + box.width, `at the ${corner} the window ends inside the stage`).toBeLessThanOrEqual(stage.x + stage.width - 8)
    // A press that another thing would take is refused by the runner here: each control is its own press's target.
    await win(page).getByRole('button', { name: /^Present/ }).click({ trial: true })
    await win(page).getByRole('button', { name: 'Hide the phases’ window' }).click({ trial: true })
    expect(await foot.count(), 'the buttons at the stage’s foot').toBeGreaterThan(4)
    for (const button of await foot.all()) await button.click({ trial: true })
  }
  // And two real presses beside the window at the lower left: the zoom's "+" zooms, the window's x puts it away.
  await settled(page)
  const before = await zoomSaid(page)
  await foot.last().click()
  await expect.poll(() => zoomSaid(page), 'the zoom after a press on its “+”').toBeGreaterThan(before)
  await win(page).getByRole('button', { name: 'Hide the phases’ window' }).click()
  await expect(win(page)).toHaveCount(0)
  expect(await kept(page)).toEqual({ away: true, at: CORNERS[3].at })
  expect(errors).toEqual([])
})

test('in 3D the camera’s row stands on the zoom’s buttons: a window let go at the lower right in the flat view steps up over that row when the view turns to 3D, “Present” takes its own press there, the key is as it was, and back in the flat view the window stands where it was put', async ({ page }) => {
  await open(page)
  await dragBy(page, 2000, 2000)
  await expect.poll(() => kept(page)).toEqual({ away: false, at: CORNERS[0].at })
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('3d'))
  const row = page.locator('.chrome-viewbar__bar').filter({ hasText: 'Iso' })
  await expect(row).toBeVisible()
  await expect.poll(() => standsAt(page), 'in 3D, a second later').toEqual({ x: 284, y: 184 })
  const [box, camera] = [(await win(page).boundingBox())!, (await row.boundingBox())!]
  expect(box.y + box.height, 'the window ends over the camera’s row').toBeLessThanOrEqual(camera.y - 8)
  await win(page).getByRole('button', { name: /^Present/ }).click({ trial: true })
  for (const button of await page.locator('.chrome-viewbar__bar button').all()) await button.click({ trial: true })
  expect(await kept(page), 'the key in 3D').toEqual({ away: false, at: CORNERS[0].at })
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('2d'))
  await expect.poll(() => standsAt(page), 'back in the flat view').toEqual(CORNERS[0].at)
})

test('a moved window stands where it was let go: after a reload, after its x and “Show phases”, after Bottleneck and back; in a browser window 400 px narrower it is brought inside and the key is as it was', async ({ page }) => {
  await open(page)
  const place = CORNERS[0].at
  await dragBy(page, 2000, 2000)
  await expect.poll(() => kept(page)).toEqual({ away: false, at: place })
  await page.reload()
  await page.waitForFunction(() => window.__app?.bridge?.camera != null)
  await expect.poll(() => standsAt(page), 'after a reload').toEqual(place)
  await win(page).getByRole('button', { name: 'Hide the phases’ window' }).click()
  await page.getByTestId('phases-chip').getByRole('button', { name: 'Show the phases’ window' }).click()
  await expect.poll(() => standsAt(page), 'after the x and “Show phases”').toEqual(place)
  // Bottleneck draws every phase and has no window of phases; Build has the window since phases show there.
  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Bottleneck$/ }).click()
  await expect(win(page)).toHaveCount(0)
  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Phases$/ }).click()
  await expect.poll(() => standsAt(page), 'after Bottleneck and back').toEqual(place)

  await page.setViewportSize({ width: 880, height: 720 })
  const fromTheRight = async () => {
    const [narrow, moved] = [await stageBox(page), (await win(page).boundingBox())!]
    return Math.round(narrow.x + narrow.width - (moved.x + moved.width))
  }
  await expect.poll(fromTheRight, 'in the narrower window its right edge is 8 px inside the stage').toBe(8)
  const [stage, box] = [await stageBox(page), (await win(page).boundingBox())!]
  expect(box.x, 'and its left edge is inside the stage too').toBeGreaterThanOrEqual(stage.x + 8)
  const x = (await win(page).getByRole('button', { name: 'Hide the phases’ window' }).boundingBox())!
  expect(x.x + x.width, 'the x is inside the stage').toBeLessThanOrEqual(stage.x + stage.width)
  expect(box.y + box.height, 'the window is inside the stage').toBeLessThanOrEqual(stage.y + stage.height)
  expect(await kept(page), 'the key after the clamp').toEqual({ away: false, at: place })
  await page.setViewportSize({ width: 1280, height: 720 })
  await expect.poll(() => standsAt(page), 'in the window as wide as before').toEqual(place)
})

test('a double press on the head puts a moved window back in its place; a double press on the phase’s name renames the phase and sends nothing home; a press on a phase or on the x starts no drag; Escape in the middle of a drag puts the window back', async ({ page }) => {
  await open(page)
  await win(page).locator('[role="radio"]', { hasText: 'Pilot' }).click()
  await settled(page)
  // A press on a control and a pull: the window stays.
  const radio = (await win(page).locator('[role="radio"]', { hasText: 'Scale' }).boundingBox())!
  await page.mouse.move(radio.x + radio.width / 2, radio.y + radio.height / 2)
  await page.mouse.down()
  await page.mouse.move(radio.x + 200, radio.y + 200, { steps: 4 })
  await page.mouse.up()
  expect(await standsAt(page), 'after a pull that began on a phase').toEqual(HOME)
  expect(await kept(page)).toBeNull()

  // Escape in the middle of a drag: back where it stood, nothing kept, and the selection stays.
  const from = await onTheHead(page)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 100, from.y + 150, { steps: 4 })
  expect((await standsAt(page)).y, 'the window follows the pointer').toBe(HOME.y + 150)
  await page.keyboard.press('Escape')
  await expect.poll(() => standsAt(page), 'after Escape in the middle').toEqual(HOME)
  await page.mouse.up()
  expect(await kept(page)).toBeNull()

  await dragBy(page, 100, 150)
  await expect.poll(() => kept(page)).toEqual({ away: false, at: { x: HOME.x + 100, y: HOME.y + 150 } })
  // The name is the phase's: a double press renames, the window stays where it was put.
  await win(page).locator('.ph-named .ph-plate__name').dblclick()
  await expect(win(page).getByRole('textbox')).toBeFocused()
  await page.keyboard.press('Escape')
  expect((await kept(page))?.at).toEqual({ x: HOME.x + 100, y: HOME.y + 150 })
  // The head is the window's: a double press is its first place again.
  const head = await onTheHead(page)
  await page.mouse.dblclick(head.x, head.y)
  await expect.poll(() => kept(page)).toEqual({ away: false, at: null })
  await expect.poll(() => standsAt(page)).toEqual(HOME)
  await expect(win(page)).not.toHaveAttribute('data-moved')
  // A drop within 12 px of the first place is the first place too.
  await dragBy(page, 7, 6)
  expect(await kept(page)).toEqual({ away: false, at: null })
  expect(await standsAt(page)).toEqual(HOME)
})

test('the drawing is framed ZERO times during a drag and ONCE at the drop that leaves the first place; a move from one place to another and the x on a moved window frame nothing; the way home frames once', async ({ page }) => {
  await open(page)
  await settled(page)
  const first = await zoomSaid(page)
  await watchCamera(page)
  let during = 0
  await dragBy(page, 2000, 2000, async () => {
    await page.waitForTimeout(120)
    during += await cameraLeftItsRest(page)
  })
  expect(during, 'the camera left its rest during the drag').toBe(0)
  await expect.poll(() => cameraLeftItsRest(page), 'the camera left its rest after the drop off the first place').toBe(1)
  await settled(page)
  const moved = await zoomSaid(page)
  expect(moved, `the drawing has the room the window left: ${first}% at the first place`).toBeGreaterThan(first)
  await dragBy(page, -3000, -3000)
  await settled(page)
  await win(page).getByRole('button', { name: 'Hide the phases’ window' }).click()
  await settled(page)
  await page.getByTestId('phases-chip').getByRole('button', { name: 'Show the phases’ window' }).click()
  await settled(page)
  expect([await cameraLeftItsRest(page), await zoomSaid(page)], 'the times the camera left its rest, and the zoom, after a second move, the x and the way back').toEqual([1, moved])
  const head = await onTheHead(page)
  await page.mouse.dblclick(head.x, head.y)
  await expect.poll(() => cameraLeftItsRest(page), 'after the double press that sends it home').toBe(2)
  await settled(page)
  expect([await cameraLeftItsRest(page), await zoomSaid(page)]).toEqual([2, first])
})

test('by keys alone, from the list of commands: “move phases” puts the keyboard on the window’s grip and the keys are said on the screen; the arrows move it 16 px, with Shift 64, and frame nothing; the place is kept and the drawing framed once, as Escape gives the keyboard back; “phases window home” puts it back', async ({ page }) => {
  await open(page)
  await settled(page)
  await watchCamera(page)
  await fromTheList(page, 'move phases', 'Move the phases’ window')
  const grip = win(page).getByRole('button', { name: 'Move the phases’ window' })
  await expect(grip).toBeFocused()
  const said = win(page).locator('.k-window__keys')
  await expect(said).toBeVisible()
  await expect(said).toHaveText('Arrow keys move this window, Shift moves it further. Enter puts it back. Esc when done.')
  expect(Math.round((await said.boundingBox())!.height), 'the keys are said on one line').toBeLessThan(32)
  const [line, box, stage] = [(await said.boundingBox())!, (await win(page).boundingBox())!, await stageBox(page)]
  expect(line.y, 'the keys are said under the window, inside the stage').toBeGreaterThanOrEqual(box.y + box.height)
  expect(line.y + line.height).toBeLessThanOrEqual(stage.y + stage.height)
  for (const key of ['ArrowDown', 'ArrowDown', 'Shift+ArrowRight', 'ArrowLeft']) await page.keyboard.press(key)
  const place = { x: HOME.x + 64 - 16, y: HOME.y + 32 }
  await expect.poll(() => standsAt(page), 'after two arrows down, Shift and an arrow right, an arrow left').toEqual(place)
  await settled(page)
  expect([await kept(page), await cameraLeftItsRest(page)], 'what is kept and how often the camera left its rest while the grip has the keyboard').toEqual([null, 0])
  await page.keyboard.press('Escape')
  await expect.poll(() => kept(page), 'as the grip gives the keyboard back').toEqual({ away: false, at: place })
  await expect(said).toHaveCount(0)
  await expect.poll(() => cameraLeftItsRest(page)).toBe(1)
  await settled(page)
  expect(await cameraLeftItsRest(page)).toBe(1)

  await fromTheList(page, 'phases window home', 'Return the phases’ window to its place')
  await expect.poll(() => kept(page)).toEqual({ away: false, at: null })
  await expect.poll(() => standsAt(page)).toEqual(HOME)
  // In its place, the row is greyed and says why.
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('phases window home')
  await expect(page.locator('[role="option"]', { hasText: 'Return the phases’ window to its place' }).first()).toContainText('The phases’ window is in its place already')
  await page.keyboard.press('Escape')
})

test('the menus name both: “Change phases” in the window has “Move the phases’ window”, and “Return the phases’ window to its place” while it is moved alone; Factory, Phases has the same two rows', async ({ page }) => {
  await open(page)
  const change = win(page).getByRole('button', { name: 'Change phases' })
  await change.click()
  await expect(page.getByRole('menuitem', { name: 'Move the phases’ window' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Return the phases’ window to its place' })).toHaveCount(0)
  await page.getByRole('menuitem', { name: 'Move the phases’ window' }).click()
  await expect(win(page).getByRole('button', { name: 'Move the phases’ window' })).toBeFocused()
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Tab')
  await expect.poll(() => kept(page)).toEqual({ away: false, at: { x: HOME.x, y: HOME.y + 64 } })
  await change.click()
  await page.getByRole('menuitem', { name: 'Return the phases’ window to its place' }).click()
  await expect.poll(() => kept(page)).toEqual({ away: false, at: null })

  await page.locator('[data-menu="factory"]').click()
  await page.getByRole('menuitem', { name: 'Phases', exact: true }).click()
  await expect(page.locator('[data-menu-command="phase.windowMove"]')).toHaveText(/Move the phases’ window/)
  await page.locator('[data-menu-command="phase.windowMove"]').click()
  await expect(win(page).getByRole('button', { name: 'Move the phases’ window' })).toBeFocused()
})

test('the stage’s room knows a moved window as one thing where it stands: a press on a shape beside it selects the shape, the tools of that selection keep off the window, and the app’s floating bars start at the stage’s top, as in Build', async ({ page }) => {
  const errors = await open(page)
  await dragBy(page, -3000, 3000)
  await settled(page)
  const overlayTop = () => page.evaluate(() => document.querySelector('.app__stage > .app__overlay:not(:has(.scene-overlay))')!.getBoundingClientRect().top)
  expect(await overlayTop(), 'the page’s overlay starts at the stage’s top').toBe((await stageBox(page)).y)
  const room = await readRoom(page)
  const moved = room.things.find((thing) => thing.id === 'phases-window-moved')
  expect(moved, 'the room reads the moved window').toBeDefined()
  expect(room.things.find((thing) => thing.id === 'phases-bar'), 'and no bar at the stage’s top').toBeUndefined()
  const bar = (await win(page).boundingBox())!
  // The shape nearest the window that a press meets: nothing of the page lies over its middle.
  const near = (shape: (typeof room.shapes)[number]) => Math.hypot(shape.middle.x - (bar.x + bar.width / 2), shape.middle.y - (bar.y + bar.height / 2))
  const [beside] = room.shapes.filter((shape) => !shape.zone && shape.under === null).sort((a, b) => near(a) - near(b))
  await page.mouse.move(beside.middle.x, beside.middle.y - 30, { steps: 4 })
  await page.mouse.move(beside.middle.x, beside.middle.y, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => selected(page), `the press on “${beside.name}”, ${Math.round(near(beside))} px from the window’s middle`).toEqual([beside.id])
  await settled(page)
  const tools = (await readRoom(page)).things.find((thing) => thing.id === 'selection-bar')
  expect(tools, `the tools of “${beside.name}” are in sight`).toBeDefined()
  expect(lieOn(tools!.box, bar), `the tools (${at(tools!.box)}) on the moved window (${at(bar)})`).toBeNull()
  expect(errors).toEqual([])
})

/** The zoom once the view has come to rest and says the same figure twice. */
async function zoomAtRest(page: Page): Promise<number> {
  let was = -1
  for (let look = 0; look < 12; look++) {
    await settled(page)
    const now = await zoomSaid(page)
    if (now === was) return now
    was = now
  }
  return was
}

/** What the zoom says in each state of the view: all phases at once, then Today, Pilot, Scale. */
async function fitOfEachState(page: Page): Promise<number[]> {
  const fits: number[] = []
  await page.getByTestId('phase-all').click()
  fits.push(await zoomAtRest(page))
  for (const name of ['Today', 'Pilot', 'Scale']) {
    await win(page).locator('[role="radio"]', { hasText: name }).click()
    fits.push(await zoomAtRest(page))
  }
  return fits
}

/**
 * THE FIT WITH THE WINDOW MOVED, at a laptop's size and at the two larger ones, with the panel under the drawing
 * open: the per cent of all phases at once, Today, Pilot and Scale at the window's first place and with the
 * window at the lower right (in 3D that is 44 px higher: over the camera's row). Measured on a graphics card,
 * on the development server and on a built copy (the same figures): moved, the drawing has the room
 * the window left; where it fills the stage already (1920 x 1080, flat) it stays as it is. Each state is pressed
 * before it is read: what the stage frames by itself at the drop, before any press, is the rig's own rule.
 * READ AGAIN ON 5 DECEMBER, with the window at the app's sizes (98 px tall where it was 108): at its first place
 * the drawing stands a little larger under the lower window, the lower right is 10 px further down, and moved
 * the figures are what they were.
 * READ ONCE MORE THAT DAY, with the row of the diagrams' tabs under the top bar (the stage is 30 px lower at every
 * size: 932 x 384 at 1280 x 720): the lower right is 30 px further up; under the window at its first place the
 * drawing stands smaller (flat at 1280 x 720, 42 per cent where it was 50), and moved it has the room the window
 * left of the lower stage (57 where it was 62). At 1920 x 1080, flat, it fills the stage as before.
 */
const FITS = [
  { width: 1280, height: 720, drawn: 'flat', mode: '2d', lowerRight: { x: 284, y: 228 }, first: [42, 62, 62, 42], moved: [57, 62, 62, 57] },
  { width: 1280, height: 720, drawn: 'in 3D', mode: '3d', lowerRight: { x: 284, y: 184 }, first: [24, 27, 27, 24], moved: [35, 39, 39, 35] },
  { width: 1440, height: 820, drawn: 'flat', mode: '2d', lowerRight: { x: 444, y: 288 }, first: [59, 73, 73, 59], moved: [73, 73, 73, 73] },
  { width: 1440, height: 820, drawn: 'in 3D', mode: '3d', lowerRight: { x: 444, y: 244 }, first: [34, 38, 38, 34], moved: [45, 50, 50, 45] },
  { width: 1920, height: 1080, drawn: 'flat', mode: '2d', lowerRight: { x: 924, y: 548 }, first: [105, 105, 105, 105], moved: [105, 105, 105, 105] },
  { width: 1920, height: 1080, drawn: 'in 3D', mode: '3d', lowerRight: { x: 924, y: 504 }, first: [75, 84, 84, 75], moved: [86, 97, 97, 86] },
] as const

for (const { width, height, drawn, mode, lowerRight, first, moved } of FITS) {
  test(`moved, ${drawn} at ${width} x ${height}: each state is framed with the room the window left, no smaller than at the first place, and “All phases at once” is the same fit by its button and by the list of commands`, async ({ page }) => {
    test.slow()
    await open(page, `sample=ticket-in-three-phases&mode=${mode}&view=phases`, { width, height })
    expect(await fitOfEachState(page), 'at the first place: all phases at once, Today, Pilot, Scale').toEqual(first)
    await dragBy(page, 2000, 2000)
    await expect.poll(() => kept(page)).toEqual({ away: false, at: lowerRight })
    const fits = await fitOfEachState(page)
    expect(fits, 'moved to the lower right: all phases at once, Today, Pilot, Scale').toEqual(moved)
    fits.forEach((fit, state) => expect(fit, `state ${state} moved`).toBeGreaterThanOrEqual(first[state]))
    await fromTheList(page, 'all phases at once', 'all phases at once')
    expect(await zoomAtRest(page), '“All phases at once” by the list of commands').toBe(moved[0])
  })
}

/* Measured on the card on 29 November with the window at the lower right and at the lower left: the card of the nearest shape a pointer can rest on (“Manual deploy”, “Reviewer agent”) stood clear of the window both times. The room places nothing here: if a later change lays the card on the window this case says by how much. */
const CARD_AT_REST = [
  { mode: '2d', says: '“Manual deploy”: the card clear of the window' },
  // In 3D the drawing stands higher on the stage. Beside the window as it stood until 5 December (108 px tall) the nearest shape was
  // “Deploy pipeline” and 242 x 68 px of its card opened down onto the window; beside the window at the app's sizes (98 px tall) it is
  // “Manual deploy”, and its card was clear. Under the row of the diagrams' tabs the stage is 30 px lower and the drawing stands
  // smaller on it: the nearest shape is “Deploy pipeline” again, and its card opens down onto the window. A card stands beside its shape and
  // the shape's name together: in 3D that name stands over the shape, clear of the window, so 233 x 61 px of the card lie on it.
  { mode: '3d', says: '“Deploy pipeline”: 233 x 61 px of the card on the window' },
] as const

for (const { mode, says } of CARD_AT_REST) {
  test(`the card at a resting pointer is read by the room, not placed (mode ${mode}): beside a window moved to the lower right, the card of the nearest shape stands as measured`, async ({ page }) => {
    await open(page, `sample=ticket-in-three-phases&mode=${mode}&view=phases`)
    await dragBy(page, 2000, 2000)
    await settled(page)
    const room = await readRoom(page)
    const bar = (await win(page).boundingBox())!
    const near = (shape: (typeof room.shapes)[number]) => Math.hypot(shape.middle.x - (bar.x + bar.width / 2), shape.middle.y - (bar.y + bar.height / 2))
    const [beside] = room.shapes.filter((shape) => !shape.zone && shape.under === null).sort((a, b) => near(a) - near(b))
    await page.mouse.move(beside.middle.x - 40, beside.middle.y - 30, { steps: 4 })
    await page.mouse.move(beside.middle.x, beside.middle.y, { steps: 4 })
    const card = page.locator('.whatis')
    await expect(card).toBeVisible()
    await page.waitForTimeout(400)
    const on = lieOn((await card.boundingBox())!, bar)
    expect(`“${beside.name}”: ${on ? `${Math.round(on.width)} x ${Math.round(on.height)} px of the card on the window` : 'the card clear of the window'}`).toBe(says)
  })
}
