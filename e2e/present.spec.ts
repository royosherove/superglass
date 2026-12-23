import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, openApp, ui, viewAtRest } from './helpers.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { PLAY_KEY } from './keys.ts'

/*
 * "Present" in both interfaces, on slides: a button "Present" stands in AI factory and in Basic alike, and
 * while presenting a click of the right mouse button goes on to the next slide.
 * A slide is a saved view of the drawing in Basic and a step of the run in AI factory
 * (src/commands/slides.ts); the line at the top right has "Back", "Next" and "End presenting", for a person
 * with only a mouse in hand (src/ui/modes/ModeNote.tsx). The right mouse button is the next slide, and no
 * press of the left one changes the drawing (src/commands/presentPointer.ts). Real keys and a real pointer,
 * Basic first.
 */

const PRESENT = '.chrome-top button[data-command="factory.present"]'
const LINE = '.modes-note'
const SAYS = `${LINE} .modes-note__line`

/** The word on the top bar's button: what a person who knows no key looks for. */
const WORD = `${PRESENT} .chrome-top__word`

const presenting = (page: Page) => page.evaluate(() => window.__app.useUI.getState().presenting)
/** The drawing as it would be saved, and how many things are selected in it. */
const drawing = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const selected = (page: Page) =>
  page.evaluate(() => {
    const { nodeIds, edgeIds } = window.__app.useUI.getState().selection
    return nodeIds.length + edgeIds.length
  })
const interfaceShown = (page: Page) => page.evaluate(() => window.__app.useUI.getState().showUI)

/** Whether the camera stands on the saved view of that name, as "Go to saved view" leaves it. */
const standsOn = (page: Page, name: string) =>
  page.evaluate((view) => {
    const { useDoc, bridge } = window.__app
    const saved = useDoc.getState().doc.views.find((one: { name: string }) => one.name === view)
    const pose = bridge.camera?.getPose()
    if (!saved || !pose) return false
    const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    return apart(pose.position, saved.pose.position) < 0.5 && apart(pose.target, saved.pose.target) < 0.5 && Math.abs(pose.zoom - saved.pose.zoom) < 0.01
  }, name)

const arrivesAt = (page: Page, name: string) => expect.poll(() => standsOn(page, name), { message: `the camera goes to the saved view “${name}”`, timeout: 10_000 }).toBe(true)

/** A point of the stage where the pointer is on a shape, found as a hand finds one: by moving until the scene says so. */
async function pointOnAShape(page: Page): Promise<{ x: number; y: number }> {
  for (let y = 150; y <= 570; y += 20) {
    for (let x = 80; x <= 1200; x += 20) {
      await page.mouse.move(x, y)
      if (await page.evaluate(() => window.__app.useUI.getState().hoveredNodeId !== null)) return { x, y }
    }
  }
  throw new Error('the pointer found no shape anywhere on the stage')
}

/** Starts presenting by the top bar's button, as a person who knows no key does. */
async function pressPresent(page: Page): Promise<void> {
  await page.locator(PRESENT).click()
  await expect.poll(() => presenting(page)).toBe(true)
}

/**
 * Moves the pointer over the stage until the line stands: it comes with a move, and never beside the keys'
 * sentence, which is on the page for the first three seconds.
 */
async function lineComes(page: Page): Promise<void> {
  let x = 400
  const movedAndShown = async () => {
    await page.mouse.move((x += 3), 400)
    return page.locator(`${LINE}[data-shown]`).count()
  }
  await expect.poll(movedAndShown, { message: 'the line comes with a move of the pointer, once the keys’ sentence has gone', timeout: 12_000 }).toBe(1)
}

/** Presses a control of the line with the pointer, by its words. */
async function pressOnLine(page: Page, words: string): Promise<void> {
  await lineComes(page)
  await page.locator(`${LINE} button`, { hasText: words }).first().click()
}

test('Basic: the button "Present" starts on the first saved view, the keys and the line turn the views, the last one holds, and Esc ends', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'app=basic&sample=layered-system&theme=dark')
  await expect(page.locator(PRESENT), '"Present" is in Basic’s top bar at 1280 px').toBeVisible()
  await pressPresent(page)
  expect(await interfaceShown(page)).toBe(false)
  await expect(page.locator('.chrome-toast', { hasText: 'Presenting. Right click or → for the next view, ← to go back, Space plays and pauses, Esc ends.' })).toBeVisible()
  await arrivesAt(page, 'Overview')

  await page.keyboard.press('ArrowRight')
  await arrivesAt(page, 'Services close-up')
  await lineComes(page)
  await expect(page.locator(SAYS)).toHaveText('Presenting “Layered system”, view 2 of 3: “Services close-up”.')
  await page.keyboard.press('ArrowRight')
  await arrivesAt(page, 'From above')
  // The last view holds: → goes nowhere and the line says so.
  await page.keyboard.press('ArrowRight')
  await expect(page.locator(SAYS)).toHaveText('Presenting “Layered system”, view 3 of 3, the last: “From above”. Home goes back to the start.')
  await expect(page.locator(`${LINE} button`, { hasText: 'Next' })).toBeDisabled()
  expect(await standsOn(page, 'From above')).toBe(true)

  await page.keyboard.press('ArrowLeft')
  await arrivesAt(page, 'Services close-up')
  await page.keyboard.press('PageUp')
  await arrivesAt(page, 'Overview')
  await pressOnLine(page, 'Next')
  await arrivesAt(page, 'Services close-up')
  await pressOnLine(page, 'Back')
  await arrivesAt(page, 'Overview')
  await page.keyboard.press('PageDown')
  await page.keyboard.press('PageDown')
  await arrivesAt(page, 'From above')
  await page.keyboard.press('Home')
  await arrivesAt(page, 'Overview')

  await page.keyboard.press('Escape')
  await expect.poll(() => presenting(page)).toBe(false)
  expect(await interfaceShown(page)).toBe(true)
  await expect(page.locator(PRESENT)).toBeVisible()
  expect(errors).toEqual([])
})

test('Basic, by the pointer alone: a drawing with no saved view says so, "Save this view" makes slides before a room, "Back" is the first, "End presenting" ends', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'app=basic&sample=tiny&theme=dark')
  await pressPresent(page)
  await lineComes(page)
  await expect(page.locator(SAYS)).toHaveText('Presenting “Tiny example”. No saved view yet: place the view and press “Save this view”. Each one is a slide.')

  // A right drag moves the view, and opens no menu.
  await page.mouse.move(600, 400)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(700, 440, { steps: 6 })
  await page.mouse.up({ button: 'right' })
  await expect(page.locator('[role="menu"]')).toHaveCount(0)
  await pressOnLine(page, 'Save this view')
  await expect(page.locator(SAYS)).toHaveText('Presenting “Tiny example”, view 1 of 1, the last: “View 1”.')

  await page.mouse.move(600, 420)
  await page.mouse.wheel(0, -400)
  await page.waitForTimeout(700)
  await pressOnLine(page, 'Save this view')
  await expect(page.locator(SAYS)).toHaveText('Presenting “Tiny example”, view 2 of 2, the last: “View 2”. Home goes back to the start.')

  await pressOnLine(page, 'Back')
  await expect(page.locator(SAYS)).toHaveText('Presenting “Tiny example”, view 1 of 2: “View 1”.')
  await arrivesAt(page, 'View 1')

  await pressOnLine(page, 'End presenting')
  await expect.poll(() => presenting(page)).toBe(false)
  expect(await interfaceShown(page)).toBe(true)
  expect(errors).toEqual([])
})

test('AI factory, then the switch to Basic: each presents its own slides, steps there and saved views here', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openApp(page, 'sample=ticket-to-pull-request&view=story&theme=dark')
  const beat = () => page.evaluate(() => window.__app.factory.useRun.getState().beat)

  await pressPresent(page)
  await expect(page.locator('.chrome-toast', { hasText: 'Presenting. Right click or → for the next step, ← to go back, Space plays by itself, Esc ends.' })).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect.poll(beat).toBe(0)
  await lineComes(page)
  await expect(page.locator(SAYS)).toHaveText(/, step 1 of 10\.$/)
  await expect(page.locator(`${LINE} [role="checkbox"]`, { hasText: 'Spotlight' })).toHaveAttribute('aria-checked', 'true')
  // The last step holds, where the run's own key would turn to the first.
  for (let press = 0; press < 12; press++) await page.keyboard.press('ArrowRight')
  await expect.poll(beat).toBe(9)
  await expect(page.locator(SAYS)).toHaveText(/, step 10 of 10, the last\. Home goes back to the start\.$/)
  await page.keyboard.press('Escape')
  await expect.poll(() => presenting(page)).toBe(false)

  // One way through it: the switch to Basic, "Present", →, Esc.
  await page.locator('.chrome-top .factory-interface [role="radio"]').nth(1).click()
  await page.waitForFunction(() => window.__app.useUI.getState().appMode === 'basic')
  const stood = await beat()
  await pressPresent(page)
  await arrivesAt(page, 'Overview')
  await page.keyboard.press('ArrowRight')
  await arrivesAt(page, 'Along the line')
  expect(await beat(), 'no step of the run moved').toBe(stood)
  await page.keyboard.press('Escape')
  await expect.poll(() => presenting(page)).toBe(false)
  expect(await interfaceShown(page)).toBe(true)
  expect(errors).toEqual([])
})

test('Basic: the button says "Present" at 1280 px; a right click is the next view and opens no menu, the left button changes nothing, and after Esc the menu is back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'app=basic&sample=layered-system&theme=dark')
  await expect(page.locator(WORD), 'the word "Present" is on the button at 1280 px').toBeVisible()
  await pressPresent(page)
  await arrivesAt(page, 'Overview')
  const before = await drawing(page)

  // On a shape, where the menu would offer "Delete": the next view, no menu, nothing selected.
  let shape = await pointOnAShape(page)
  await page.mouse.click(shape.x, shape.y, { button: 'right' })
  await arrivesAt(page, 'Services close-up')
  await expect(page.locator('[role="menu"]')).toHaveCount(0)
  expect(await selected(page)).toBe(0)

  // The left button points: a drag on a shape moves nothing, a double click opens no text.
  shape = await pointOnAShape(page)
  await drag(page, shape, { x: shape.x + 60, y: shape.y + 20 })
  await page.mouse.dblclick(shape.x, shape.y)
  expect(await drawing(page), 'the drawing after a left drag and a double click on a shape').toBe(before)
  expect(await selected(page)).toBe(0)
  expect(await ui(page, 'editing')).toBeNull()
  expect(await ui(page, 'dialog'), 'no options before a room').toBeNull()

  await page.keyboard.press('Escape')
  await expect.poll(() => presenting(page)).toBe(false)
  shape = await pointOnAShape(page)
  await page.mouse.click(shape.x, shape.y, { button: 'right' })
  await expect(page.locator('[role="menu"]'), 'after Esc a right click opens the menu again').toHaveCount(1)
  expect(errors).toEqual([])
})

test('AI factory: the button says "Present" at 1280 px beside a long name; a right click tells the next step, whose shapes are lit, and the left button changes nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=ticket-to-pull-request&view=story&theme=dark')
  const beat = () => page.evaluate(() => window.__app.factory.useRun.getState().beat)
  /** How many shapes the stage has lit as the step in hand ("Spotlight while presenting"). */
  const lit = () =>
    page.evaluate(() => {
      const { useDoc, factory } = window.__app
      return Object.keys(useDoc.getState().doc.nodes).filter((id) => (factory.stage.stationLook(id)?.lit ?? 0) > 0).length
    })
  await expect(page.locator(WORD), 'the word "Present" is on the button at 1280 px, on “Ticket to merged pull request”').toBeVisible()
  await pressPresent(page)
  const before = await drawing(page)

  const shape = await pointOnAShape(page)
  await page.mouse.click(shape.x, shape.y, { button: 'right' })
  await expect.poll(beat, { message: 'a right click on a shape is step 1' }).toBe(0)
  await expect(page.locator('[role="menu"]')).toHaveCount(0)
  expect(await selected(page)).toBe(0)
  await expect.poll(lit, { message: 'the shapes of step 1 are lit' }).toBeGreaterThan(0)

  await drag(page, shape, { x: shape.x + 60, y: shape.y + 20 })
  expect(await drawing(page), 'the drawing after a left drag on a shape').toBe(before)
  expect(await selected(page)).toBe(0)
  expect(await beat(), 'a left press is never "next"').toBe(0)

  await page.keyboard.press('Escape')
  await expect.poll(() => presenting(page)).toBe(false)
  expect(errors).toEqual([])
})

// A clicker's keys alone, with the pointer at rest.
test('Basic, by a clicker’s keys with the pointer at rest: the count is seen with every view, a stray key changes nothing, a view saved on view 2 stands third, Tab reaches the line, and Esc gives the view and the flow back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'app=basic&sample=layered-system&mode=2d&theme=dark')
  const flowPlays = () => page.evaluate(() => window.__app.sim.useSim.getState().playing as boolean)
  const stageShows = () => page.evaluate(() => ({ pose: window.__app.bridge.camera!.getPose(), mode: window.__app.useUI.getState().viewMode as string }))
  const shown = page.locator(`${LINE}[data-shown]`)
  const hasKeyboard = page.locator(`${LINE} button:focus`)

  // A view of the person's own, flat and saved nowhere; the data flow plays.
  await page.mouse.move(640, 400)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(flowPlays).toBe(true)
  const before = await stageShows()
  const start = await drawing(page)

  await page.keyboard.press('Shift+5')
  await expect.poll(() => presenting(page)).toBe(true)
  await expect.poll(flowPlays, { message: 'the data flow pauses as presenting begins' }).toBe(false)
  // The pointer rests from here on.
  await expect(shown, 'the line comes by itself when the keys’ sentence has gone').toHaveCount(1, { timeout: 15_000 })
  await expect(page.locator(SAYS)).toHaveText('Presenting “Layered system”, view 1 of 3: “Overview”.')
  await expect(shown, 'and goes again after its three seconds').toHaveCount(0, { timeout: 8_000 })
  await page.keyboard.press('PageDown')
  await expect(shown, 'the line comes by itself with the view').toHaveCount(1)
  await expect(page.locator(SAYS)).toHaveText('Presenting “Layered system”, view 2 of 3: “Services close-up”.')

  // A clicker's blank-screen keys and a stray hand: the drawing is what it was, and presenting goes on.
  for (const key of ['.', 'b', 'a', 'l', 'Delete', 'g', 'F2', 'Shift+Enter', 'j', 'Control+Backslash', 'Shift+0']) await page.keyboard.press(key)
  expect([await ui(page, 'dialog'), await ui(page, 'editing'), await ui(page, 'renamingLayerId')], 'no dialog and no name before a room').toEqual([null, null, null])
  await page.mouse.click(640, 420)
  expect(await drawing(page), 'the drawing after the stray keys and a click').toBe(start)
  expect(await presenting(page)).toBe(true)
  expect(await ui<string>(page, 'tool')).toBe('select')
  expect(await ui<string>(page, 'appMode')).toBe('basic')
  expect(await flowPlays()).toBe(false)

  // Alt+3 goes to the third view, and the line names the view that is on the stage.
  await page.keyboard.press('Alt+3')
  await expect(page.locator(SAYS)).toHaveText('Presenting “Layered system”, view 3 of 3, the last: “From above”. Home goes back to the start.')
  await page.keyboard.press('ArrowLeft')
  await arrivesAt(page, 'Services close-up')
  // "Save this view" on view 2 makes the third, not the last, and says the key of its place.
  await page.keyboard.press('Alt+Shift+s')
  await expect(page.locator(SAYS)).toHaveText('Presenting “Layered system”, view 3 of 4: “View 4”.')
  await expect(page.locator('.chrome-toast', { hasText: 'Saved this view as “View 4”. Press Alt+3 to come back to it.' })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => drawing(page), { message: 'Undo takes the view back: the drawing is what it was' }).toBe(start)

  // Tab brings the keyboard to the line; Enter presses the control in hand; an arrow is the slides' again.
  await page.keyboard.press('Tab')
  await expect(hasKeyboard).toHaveCount(1)
  await expect(shown).toHaveCount(1)
  await page.keyboard.press('Enter')
  await arrivesAt(page, 'Overview')
  await page.keyboard.press('ArrowRight')
  await arrivesAt(page, 'Services close-up')
  await expect(hasKeyboard, 'the keyboard is the page’s again').toHaveCount(0)

  await page.keyboard.press('Escape')
  await expect.poll(() => presenting(page)).toBe(false)
  const givenBack = async () => {
    const now = await stageShows()
    const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    return now.mode === before.mode && apart(now.pose.position, before.pose.position) < 0.5 && apart(now.pose.target, before.pose.target) < 0.5 && Math.abs(now.pose.zoom - before.pose.zoom) < 0.01
  }
  await expect.poll(givenBack, { message: 'the view that was on the stage before presenting is given back, flat as it was', timeout: 10_000 }).toBe(true)
  await expect.poll(flowPlays, { message: 'the data flow plays again' }).toBe(true)
  await page.keyboard.press(PLAY_KEY)
  expect(errors).toEqual([])
})

// Three things more: what the browser lays on the drawing by itself, the presenter's own Space,
// and Esc while a control of the line has the keyboard.
test('Basic, before a room: Shift+Insert pastes nothing of what is on the clipboard, the presenter’s own Space plays and pauses the data flow and it is left so, and the first Esc ends presenting from a control of the line', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors = await openApp(page, 'app=basic&sample=layered-system&mode=2d&theme=dark')
  const flowPlays = () => page.evaluate(() => window.__app.sim.useSim.getState().playing as boolean)
  const shapes = () => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)
  await page.evaluate(() => navigator.clipboard.writeText('Salaries 2026, draft: do not show'))
  await page.mouse.move(640, 400)
  const start = await drawing(page)
  const count = await shapes()

  await page.keyboard.press('Shift+5')
  await expect.poll(() => presenting(page)).toBe(true)
  // The browser's other paste chord is no key of the app's: its own event would lay the words on the drawing.
  await page.keyboard.press('Shift+Insert')
  await page.keyboard.press('ArrowRight')
  await arrivesAt(page, 'Services close-up')
  expect(await drawing(page), 'the drawing after Shift+Insert').toBe(start)

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(flowPlays, { message: 'Space plays the data flow before the room' }).toBe(true)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(flowPlays, { message: 'and Space again pauses it' }).toBe(false)

  // Esc ends presenting before it does anything else, also where the kit would have it only leave a control.
  await page.keyboard.press('Tab')
  await expect(page.locator(`${LINE} button:focus`)).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect.poll(() => presenting(page), { message: 'the first Esc ends presenting' }).toBe(false)
  expect(await flowPlays(), 'the data flow is left as the presenter left it').toBe(false)

  // At rest the same chord pastes as it did: the words were on the clipboard all along.
  await page.keyboard.press('Shift+Insert')
  await expect.poll(shapes, { message: 'at rest Shift+Insert lays the words as a shape' }).toBe(count + 1)
  expect(errors).toEqual([])
})

// A computer must not go to sleep in the middle of a presentation. So the page holds the browser's
// screen wake lock while presenting (src/commands/presentAwake.ts) and gives it back when presenting ends. The
// browser's lock is stood in for, so that what was asked for and given back can be counted.
test('Basic: presenting keeps the screen awake with the browser’s wake lock, and Esc lets it sleep again', async ({ page }) => {
  await page.addInitScript(() => {
    const said: string[] = []
    ;(window as unknown as { __wake: string[] }).__wake = said
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: (type: string) => {
          said.push(`request:${type}`)
          const lock = { released: false, release: () => ((lock.released = true), said.push('release'), Promise.resolve()) }
          return Promise.resolve(lock)
        },
      },
    })
  })
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'app=basic&sample=tiny&theme=dark')
  const wake = () => page.evaluate(() => (window as unknown as { __wake: string[] }).__wake.join(','))
  expect(await wake(), 'no lock before presenting').toBe('')
  await pressPresent(page)
  await expect.poll(wake, { message: 'presenting asks for the screen lock' }).toBe('request:screen')
  await page.keyboard.press('Escape')
  await expect.poll(() => presenting(page)).toBe(false)
  await expect.poll(wake, { message: 'ending presenting gives the lock back' }).toBe('request:screen,release')
  expect(errors).toEqual([])
})

test('AI factory, from Simulate with a run on the stage: "Spotlight" is not greyed; a shape at work stands whole and a shape at rest steps back a little; unticked, every shape stands whole', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=ticket-to-pull-request&view=simulate&theme=dark')
  const box = page.locator(`${LINE} [role="checkbox"]`, { hasText: 'Spotlight' })
  await expect.poll(() => page.evaluate(() => window.__app.factory.useRun.getState().run !== null), { message: 'Simulate has its run on the stage', timeout: 20_000 }).toBe(true)
  await pressPresent(page)
  // The run stands still at a moment at which some shapes work and some do not: found on the record itself.
  const moment = await page.evaluate(() => {
    const { factory } = window.__app
    const run = factory.useRun.getState()
    if (run.playing) run.pause()
    for (let time = 0; time <= 7200; time += 20) {
      run.seek(time)
      const stations = [...(factory.stage.stagePicture()?.stations.values() ?? [])]
      const working = stations.filter((now) => now.working > 0).length
      if (working > 0 && working < stations.length) return time
    }
    return null
  })
  expect(moment, 'a moment at which some shapes work and some do not').not.toBeNull()
  /** How strongly the stage draws the shapes at work and the shapes at rest, each number once. */
  const drawn = () =>
    page.evaluate(() => {
      const { factory } = window.__app
      const atWork = new Set<number>()
      const atRest = new Set<number>()
      for (const [id, now] of factory.stage.stagePicture()?.stations ?? []) (now.working > 0 ? atWork : atRest).add(factory.stage.stationLook(id).emphasis)
      return { atWork: [...atWork], atRest: [...atRest] }
    })
  await expect.poll(drawn, { message: 'the shapes at work stand whole and the rest steps back a little' }).toEqual({ atWork: [1], atRest: [0.7] })
  await lineComes(page)
  await expect(box).toHaveAttribute('aria-checked', 'true')
  await expect(box, 'the checkbox can be turned while a run goes in time').toHaveAttribute('aria-disabled', 'false')
  await box.click()
  await expect(box).toHaveAttribute('aria-checked', 'false')
  await expect.poll(drawn, { message: 'unticked, the whole drawing stands' }).toEqual({ atWork: [1], atRest: [1] })
  await box.click()
  await expect.poll(drawn, { message: 'ticked again, the rest steps back again' }).toEqual({ atWork: [1], atRest: [0.7] })
  await page.keyboard.press('Escape')
  await expect.poll(() => presenting(page)).toBe(false)
  await expect.poll(drawn, { message: 'after presenting the whole drawing stands' }).toEqual({ atWork: [1], atRest: [1] })
  expect(errors).toEqual([])
})

/*
 * Esc inside the diagram of a shape, while presenting. A person goes into it by the mark on the shape; there Esc
 * goes back out to the diagram around it, one level a press, and presenting goes on. On the top diagram Esc ends
 * presenting. With a real pointer and real keys, two diagrams deep: three presses.
 */

const openDiagram = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc.openDiagramId ?? null) as string | null)

/** A new drawing with one box that holds a diagram, whose one box holds a diagram too: made before the room, seen from outside. */
async function boxesTwoDiagramsDeep(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { useDoc, useUI, runCommand } = window.__app
    const doc = () => useDoc.getState()
    /** A box on the diagram on the stage, with a diagram of its own, and the stage inside it. */
    const boxWithADiagram = (label: string) => {
      const box = doc().addNode({ kind: 'box', layerId: doc().doc.layers[0].id, label, x: 0, z: 0 }) as string
      doc().createSubDiagram(box, `Inside ${label}`)
      doc().enterDiagram(box)
    }
    doc().newDocument('Nested')
    boxWithADiagram('Billing')
    boxWithADiagram('Ledger')
    // A diagram inside that is left empty is not kept: the innermost gets a shape.
    doc().addNode({ kind: 'box', layerId: doc().doc.layers[0].id, label: 'Entry', x: 0, z: 0 })
    doc().exitDiagram()
    doc().exitDiagram()
    useUI.getState().select({ nodeIds: [] })
    runCommand('view.fit')
  })
  expect(await openDiagram(page), 'seen from outside').toBeNull()
  await viewAtRest(page)
}

/** Where the one mark of a diagram inside takes a press, on the page: the middle of its square. */
const markOnPage = (page: Page) =>
  page.evaluate(() => {
    const { root } = window.__app.bridge
    const rect = root.gl.domElement.getBoundingClientRect()
    // oxlint-disable-next-line typescript/no-explicit-any
    const marks: any[] = []
    root.scene.traverse((thing: { name: string }) => {
      if (thing.name === 'node-badge') marks.push(thing)
    })
    if (marks.length !== 1) throw new Error(`${marks.length} marks on the stage`)
    const taking = marks[0].children.find((child: { visible: boolean }) => !child.visible)
    const seen = taking.getWorldPosition(root.camera.position.clone()).project(root.camera)
    return { x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height }
  })

/** A press of the pointer on the mark of the one shape that holds a diagram: the stage goes into it. */
async function goesInsideByTheMark(page: Page): Promise<string> {
  const outside = await openDiagram(page)
  const mark = await markOnPage(page)
  await page.mouse.move(mark.x, mark.y)
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => openDiagram(page), 'a press on the mark goes into the diagram, in front of a room too').not.toBe(outside)
  await viewAtRest(page)
  return (await openDiagram(page))!
}

/** One press of Esc, and where presenting stands when the stage is at rest again. */
async function afterEsc(page: Page): Promise<{ presenting: boolean; open: string | null }> {
  await page.keyboard.press('Escape')
  // The way out of a diagram runs for a moment, and it begins a moment after the key.
  await page.waitForTimeout(400)
  await viewAtRest(page)
  return { presenting: await presenting(page), open: await openDiagram(page) }
}

for (const [where, query] of [
  ['the classic interface, Basic, flat', 'sample=tiny&mode=2d&app=basic&shell=full'],
  ['the simple interface, AI factory, in 3D', 'sample=tiny&mode=3d&shell=lean'],
]) {
  test(`${where}: while presenting, Esc inside the diagram of a shape goes back out, one level a press, and ends presenting on the top diagram`, async ({ page }) => {
    // Four swaps of diagrams, each waited for until the stage is at rest: given room on a busy machine.
    test.slow()
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, query)
    await boxesTwoDiagramsDeep(page)
    await page.locator('button[data-command="factory.present"]').first().click()
    await expect.poll(() => presenting(page)).toBe(true)
    await viewAtRest(page)

    const billing = await goesInsideByTheMark(page)
    const ledger = await goesInsideByTheMark(page)
    expect(ledger, 'two diagrams deep').not.toBe(billing)
    // What the line says of Esc there: it is on the way out, and "End presenting" names no key.
    await lineComes(page)
    await expect(page.locator(`${LINE} button[data-command="diagram.close"]`)).toHaveText(/^Back to the diagram above\s*Esc$/)
    await expect(page.locator(`${LINE} button[data-command="factory.present.end"]`)).toHaveText('End presenting')

    expect(await afterEsc(page), 'the first Esc: out of “Ledger”, and presenting goes on').toEqual({ presenting: true, open: billing })
    expect(await afterEsc(page), 'the second Esc: out of “Billing”, and presenting goes on').toEqual({ presenting: true, open: null })
    expect(await interfaceShown(page), 'the stage is still alone').toBe(false)
    await expect(page.locator(`${LINE} button[data-command="factory.present.end"]`), 'on the top diagram Esc is on "End presenting"').toHaveText(/^End presenting\s*Esc$/)
    expect(await afterEsc(page), 'the third Esc, on the top diagram: presenting ends').toEqual({ presenting: false, open: null })
    expect(await interfaceShown(page)).toBe(true)
    expect(errors).toEqual([])
  })
}

/**
 * The card that says the keys of presenting, once it has come in and its letters are there: what it says, how
 * many lines its words take (their height by their line height) and whether the whole card lies in the window.
 */
async function keysCard(page: Page): Promise<{ said: string; lines: number; inWindow: boolean }> {
  const card = page.locator('.chrome-toast:not([data-leaving])', { hasText: /^Presenting\./ })
  await expect(card).toBeVisible()
  return card.evaluate(async (card) => {
    await document.fonts.ready
    await Promise.all(card.getAnimations().map((coming) => coming.finished))
    const words = card.querySelector('.chrome-toast__text')!
    const box = card.getBoundingClientRect()
    return {
      said: words.textContent ?? '',
      lines: Math.round(words.getBoundingClientRect().height / parseFloat(getComputedStyle(words).lineHeight)),
      inWindow: box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight,
    }
  })
}

for (const [where, shell] of [
  ['the classic interface', 'shell=full'],
  ['the simple interface', 'shell=lean'],
]) {
  test(`Basic at the largest text, ${where}: the card of the keys says whole that ${PLAY_KEY} plays and pauses, lies in the window and takes no more lines than the card of AI factory`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const largest = TEXT_STEPS.at(-1)!.step
    // The text size is the browser's to keep: it stands there before the page loads.
    await page.addInitScript((step) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step })), largest)
    const cardOf = async (app: string) => {
      const errors = await openApp(page, `app=${app}&sample=layered-system&theme=dark&${shell}`)
      expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe(largest)
      await viewAtRest(page)
      await page.keyboard.press('Shift+5')
      await expect.poll(() => presenting(page)).toBe(true)
      return { ...(await keysCard(page)), errors }
    }
    const factory = await cardOf('factory')
    const basic = await cardOf('basic')
    expect(basic.said).toBe(`Presenting. Right click or → for the next view, ← to go back, ${PLAY_KEY} plays and pauses, Esc ends.`)
    expect(basic.inWindow, 'the whole card lies in the window').toBe(true)
    expect(basic.lines, 'no more lines than the card of AI factory at the same size').toBeLessThanOrEqual(factory.lines)
    expect([...factory.errors, ...basic.errors]).toEqual([])
  })
}
