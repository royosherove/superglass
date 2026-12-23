import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TOOLS_BAND } from '../src/stageRoom/fit.ts'
import { drag, handle, nodeCount, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * The view "Phases", by a real pointer and real keys: the tab after "Movie",
 * the one press that makes phases, the stage as of the phase in hand under the phases' ONE window (its head names
 * the phase), the dock with every phase on one line. The window's x and its chip: e2e/phases-window.spec.ts.
 */

const EXAMPLE = 'sample=ticket-in-three-phases'
const card = (page: Page) => page.getByTestId('phases-card')
const bar = (page: Page) => page.getByTestId('phase-bar')
const named = (page: Page) => bar(page).getByTestId('phase-named')
const dock = (page: Page) => page.getByTestId('phases-dock')
const chip = (page: Page) => page.getByTestId('phases-chip')
const row = (page: Page, phase: string) => dock(page).locator(`[data-roadmap="row"][data-phase="${phase}"]`)
const tabWords = (page: Page) => page.locator('.factory-tabs [role="tab"]').allInnerTexts()
const drawing = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))

interface Now {
  view: string
  at: string | null
  holds: string | null
  shown: number | null
  phases: string[]
  run: boolean
  presenting: boolean
  dialog: string | null
}

const now = (page: Page): Promise<Now> =>
  page.evaluate(() => {
    const ui = window.__app.useUI.getState() as unknown as { factoryView: string; phaseAt: string | null; phaseHolds: { phase: string } | null; shownNodeIds: string[] | null; presenting: boolean; dialog: string | null }
    const phases = (window.__app.useDoc.getState().doc as unknown as { phases?: Array<{ name: string }> }).phases ?? []
    return { view: ui.factoryView, at: ui.phaseAt, holds: ui.phaseHolds?.phase ?? null, shown: ui.shownNodeIds?.length ?? null, phases: phases.map((one) => one.name), run: window.__app.factory.useRun.getState().run !== null, presenting: ui.presenting, dialog: ui.dialog }
  })

/** The window's x, by the pointer: the chip stays. */
async function putAway(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Hide the phases’ window' }).click()
  await expect(chip(page)).toBeVisible()
  await viewAtRest(page)
}

async function toPhases(page: Page): Promise<void> {
  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Phases$/ }).click()
  await viewAtRest(page)
}

test('the tab “Phases” stands after “Movie”; on a drawing with no phases its card says what phases are, with one button, and nothing is made', { tag: '@smoke' }, async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  expect(await tabWords(page)).toEqual(['Build', 'Story', 'Simulate', 'Observe', 'Bottleneck', 'Movie', 'Phases'])
  const before = await drawing(page)
  await toPhases(page)
  await expect(card(page).locator('h2')).toHaveText('Phases')
  await expect(card(page)).toContainText('One drawing, several moments: today’s factory, the pilot, the target.')
  await expect(card(page).getByRole('button')).toHaveCount(1)
  const undo = await page.evaluate(() => /Mac/.test(navigator.platform))
  await expect(card(page)).toContainText(`Makes “Today” and “Next”. Everything drawn so far is in “Today”. ${undo ? '⌘Z' : 'Ctrl+Z'} takes them back.`)
  await expect(bar(page)).toHaveCount(0)
  await expect(dock(page)).toHaveText('A row for each phase will stand here: what it brings, what it takes away, and its numbers.')
  expect(await now(page)).toMatchObject({ view: 'phases', phases: [], run: false })
  expect(await drawing(page)).toBe(before)
  expect(errors).toEqual([])
})

test('the one press on the card makes “Today” and “Next” and stays in the view; one undo takes both back', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  const before = await drawing(page)
  await toPhases(page)
  await card(page).getByRole('button').click()
  await expect(bar(page)).toBeVisible()
  expect(await now(page)).toMatchObject({ view: 'phases', phases: ['Today', 'Next'] })
  await expect(bar(page).locator('[role="radio"][aria-checked="true"]')).toHaveText('Next')
  await expect(page.getByTestId('phase-card')).toContainText('Everything drawn so far is in “Today”. What you draw now comes in with “Next”.')
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(bar(page)).toHaveCount(0)
  await expect(card(page).locator('h2')).toHaveText('Phases')
  expect(await drawing(page)).toBe(before)
})

test('by keys alone: the list of commands opens the view with the keyboard on the card’s one button, and Enter makes the phases', async ({ page }) => {
  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('phases')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await expect(card(page).getByRole('button')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(bar(page)).toBeVisible()
  expect(await now(page)).toMatchObject({ view: 'phases', phases: ['Today', 'Next'] })
})

test('on a drawing with no shape the press takes “Today” in hand, and the bar’s card says where to draw first', async ({ page }) => {
  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  await page.evaluate(() => window.__app.runCommand('file.new'))
  await expect.poll(() => nodeCount(page)).toBe(0)
  await toPhases(page)
  await expect(card(page)).toContainText('Makes “Today” and “Next”. What you draw then is in “Today”.')
  await card(page).getByRole('button').click()
  await expect(bar(page).locator('[role="radio"][aria-checked="true"]')).toHaveText('Today')
  await expect(page.getByTestId('phase-card')).toContainText('What you draw now is in “Today”. When today’s factory is drawn, press “Next”: what you draw then comes in with “Next”.')
})

test('on the example the stage shows the drawing as of the phase in hand under the phases’ window, Build shows the same phase under the same window, the window’s head names it at the app’s size and the dock holds every phase on one line', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, EXAMPLE)
  // At a first visit no phase is in hand: the press of the tab changes nothing on the stage.
  await toPhases(page)
  expect(await now(page)).toMatchObject({ view: 'phases', at: null, holds: null, shown: null })
  await expect(named(page)).toHaveText('All phases at once')
  await expect(row(page, 'p_today')).toHaveAttribute('aria-selected', 'false')

  // Scale pressed on the bar: the stage draws it. Build shows the bar and the same phase; back in the view Scale stands under the bar where it stood.
  await bar(page).locator('[role="radio"]', { hasText: 'Scale' }).click()
  await viewAtRest(page)
  const inView = { shown: (await now(page)).shown, box: await bar(page).boundingBox() }
  await page.keyboard.press('Shift+1')
  await expect(bar(page).locator('[role="radio"][aria-checked="true"]')).toHaveText('Scale')
  expect(await now(page)).toMatchObject({ view: 'build', holds: 'p_scale', shown: inView.shown })
  await toPhases(page)
  expect(await now(page)).toMatchObject({ view: 'phases', holds: 'p_scale', shown: inView.shown })
  expect(await bar(page).boundingBox()).toEqual(inView.box)

  // The window's head: the name at the app's size (the classic UI's, at the usual text), its place. The view's card has no box, and the window stands clear of the dock.
  const name = named(page).locator('.ph-plate__name')
  await expect(name).toHaveText('Scale')
  await expect(named(page).locator('.ph-plate__at')).toHaveText('3 of 3')
  expect(await name.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBe(15)
  await expect(page.getByTestId('stage-card')).toHaveCSS('display', 'contents')
  const dockBox = (await page.locator('.factory-dock').boundingBox())!
  expect(dockBox.y - (inView.box!.y + inView.box!.height)).toBeGreaterThanOrEqual(12)

  // The dock: the three rows and the line under the row in hand are whole in sight as it starts. The line stands
  // where the story in hand does not fit the phase: the first story, told as of Today, does not fit Scale.
  await expect(row(page, 'p_scale')).toHaveAttribute('aria-selected', 'true')
  await page.evaluate(() => (window.__app.useUI.getState() as unknown as { setScenario: (id: string) => void }).setScenario('s_ticket'))
  await expect(dock(page).locator('[data-roadmap="under"]')).toHaveCount(1)
  for (const one of [row(page, 'p_today'), row(page, 'p_pilot'), row(page, 'p_scale'), dock(page).locator('[data-roadmap="under"]')]) {
    const box = (await one.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(dockBox.y)
    expect(box.y + box.height).toBeLessThanOrEqual(dockBox.y + dockBox.height)
  }
  expect(errors).toEqual([])
})

/** The box of each named thing in each of the next drawings, as each drawing begins: a box that stood for one drawing is in its list. */
const boxesInDrawings = <Name extends string>(page: Page, things: Record<Name, string>, drawings: number): Promise<Record<Name, string[]>> =>
  page.evaluate(
    ({ selectors, count }) =>
      new Promise<Record<string, string[]>>((done) => {
        const seen: Record<string, string[]> = Object.fromEntries(Object.keys(selectors).map((name) => [name, []]))
        let drawn = 0
        const drawing = (): void => {
          for (const [name, selector] of Object.entries(selectors)) {
            const box = document.querySelector(selector)?.getBoundingClientRect()
            seen[name].push(box ? `${box.x},${box.y} ${box.width} x ${box.height}` : 'not there')
          }
          if (++drawn < count) requestAnimationFrame(drawing)
          else done(seen)
        }
        requestAnimationFrame(drawing)
      }),
    { selectors: things as Record<string, string>, count: drawings },
  )

/** The story in hand: a press on a phase that takes another one has the numbers worked out again. */
const story = (page: Page) => page.evaluate(() => window.__app.useUI.getState().scenarioId)

test('in the view the phases’ bar stands in ONE box in every drawing for two seconds after a press on a phase that takes another story: its number is worked out in the number’s own room', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, EXAMPLE)
  await toPhases(page)
  const before = await story(page)
  await bar(page).locator('[role="radio"]', { hasText: 'Scale' }).click()
  // The numbers are read again 0.4 s after the story changes: 120 drawings are two seconds and more.
  const { bar: seen } = await boxesInDrawings(page, { bar: '[data-testid="phase-bar"]' }, 120)
  expect(await story(page)).not.toBe(before)
  expect([...new Set(seen)]).toEqual([seen[0]])
  await expect(bar(page).locator('[data-roadmap="from"]')).toHaveText(/^from “Scale/)
  expect(errors).toEqual([])
})

test('a press on a row of the dock shows that phase and stays; “Roadmap” on the bar puts the keyboard on the table and Escape gives it back; Present walks the phases', async ({ page }) => {
  await openApp(page, EXAMPLE)
  await toPhases(page)
  await row(page, 'p_pilot').click()
  await viewAtRest(page)
  expect(await now(page)).toMatchObject({ view: 'phases', holds: 'p_pilot', dialog: null })
  await expect(named(page).locator('.ph-plate__name')).toHaveText('Pilot')

  await bar(page).locator('[data-roadmap="open"]').click()
  await expect(row(page, 'p_pilot')).toBeFocused()
  expect((await now(page)).dialog).toBeNull()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect.poll(() => now(page)).toMatchObject({ view: 'phases', holds: 'p_scale' })
  await page.keyboard.press('Escape')
  await expect(bar(page).locator('[role="radio"][aria-checked="true"]')).toBeFocused()

  await bar(page).locator('button[data-command="factory.present"]').click()
  await expect(page.getByTestId('phase-plate')).toContainText('Scale')
  await expect(bar(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect.poll(() => now(page)).toMatchObject({ view: 'phases', presenting: false, at: 'p_scale' })
})

/* ------------------------------------------------------------------ the phase's own fit */

interface Box {
  x: number
  y: number
  width: number
  height: number
}

interface Shape extends Box {
  id: string
}

/** The shapes on the stage as of the phase in hand, each by the box of its footprint on the page. */
const shapesOnPage = (page: Page): Promise<Shape[]> =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    const nodes = useDoc.getState().doc.nodes as unknown as Record<string, { position: { x: number; z: number }; size: { width: number; depth: number } }>
    const shown = (useUI.getState() as unknown as { shownNodeIds: string[] | null }).shownNodeIds ?? Object.keys(nodes)
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const at = (x: number, z: number) => {
      const v = camera.position.clone().set(x, 0, z).project(camera)
      return { x: stage.left + ((v.x + 1) / 2) * stage.width, y: stage.top + ((1 - v.y) / 2) * stage.height }
    }
    return shown.map((id) => {
      const { position, size } = nodes[id]
      const a = at(position.x - size.width / 2, position.z - size.depth / 2)
      const b = at(position.x + size.width / 2, position.z + size.depth / 2)
      return { id, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }
    })
  })

interface Drawn {
  id: string
  picture: Box
  name: Box | null
}

/**
 * What is DRAWN of each shape on the stage: the box of its picture (every mesh the scene shows under the shape's
 * own object) and the box of its readable name, as the scene says it (src/scene/names/ShapeNames.tsx).
 */
const drawnOnPage = (page: Page): Promise<Drawn[]> =>
  page.evaluate(() => {
    interface Seen {
      name: string
      visible: boolean
      parent: Seen | null
      matrixWorld: unknown
      userData: { box?: Box }
      geometry?: { boundingBox: { min: Corner; max: Corner } | null; computeBoundingBox(): void }
      traverse(visit: (o: Seen) => void): void
    }
    type Corner = { x: number; y: number; z: number }
    const { bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const shown = (o: Seen): boolean => o.visible && (o.parent === null || shown(o.parent))
    const scene = bridge.root!.scene as unknown as Seen
    const names = new Map<string, Box>()
    scene.traverse((o) => {
      const said = o.userData.box
      if (o.name.startsWith('name:') && said && shown(o)) names.set(o.name.slice(5), { x: stage.left + said.x, y: stage.top + said.y, width: said.width, height: said.height })
    })
    const drawn: { id: string; picture: Box; name: Box | null }[] = []
    scene.traverse((o) => {
      if (!o.name.startsWith('node:') || !shown(o)) return
      const xs: number[] = []
      const ys: number[] = []
      o.traverse((mesh) => {
        if (!mesh.geometry || !shown(mesh)) return
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
        const { min, max } = mesh.geometry.boundingBox!
        for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
          const v = camera.position.clone().set(x, y, z).applyMatrix4(mesh.matrixWorld as never).project(camera)
          if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) continue
          xs.push(stage.left + ((v.x + 1) / 2) * stage.width)
          ys.push(stage.top + ((1 - v.y) / 2) * stage.height)
        }
      })
      if (xs.length === 0) return
      const id = o.name.slice(5)
      drawn.push({ id, picture: { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }, name: names.get(id) ?? null })
    })
    return drawn
  })

/**
 * The marker of a selection at its usual size: 32 x 42 with the badge 6 px over its head, its tip 8 px over the
 * shape (`SIZE_PX.medium` of src/hereMarker/outline.ts, `BADGE_OUT` and `TIP_GAP` of place.ts: said here a second
 * time, because the browser tests' project cannot take those files in).
 */
const PIN = { width: 32, height: 42 + 6, gap: 8 }

/** The pin of a selection over its shape. */
const pinOver = (shape: Box): Box => ({ x: shape.x + shape.width / 2 - PIN.width / 2, y: shape.y - PIN.gap - PIN.height, width: PIN.width, height: PIN.height })

/** `slack`: how many pixels two boxes may lie on each other before it counts: half a pixel, two boxes that only touch, where nothing else is said. */
const lieOn = (a: Box, b: Box, slack = 0.5): boolean => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > slack && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > slack

/**
 * How far the tools may lie on the ring of the shape they belong to. The tools stand a set gap from the selected
 * shape's footprint, in every view; its selection ring is drawn round that footprint and at some zooms is a pixel
 * wider than the gap (9.8 px against 8.9 px on "Build" in "Today" at 1280 x 720). Keeping them off the ring as
 * well would move the tools wherever a shape is selected, so the ring may reach one pixel under them, and no more.
 */
const ON_OWN_RING = 1

/** The marker of a selection is drawn in these cases, as a person has it: said before `openApp`, which else switches it off. */
const markerOn = (page: Page) => page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))

const WAYS = {
  bar: (page: Page, name: string) => bar(page).locator('[role="radio"]', { hasText: name }).click(),
  table: (page: Page, name: string) => row(page, `p_${name.toLowerCase()}`).click(),
}

/**
 * What is drawn of every shape and where the tools of the selection stand (null while the window is put away:
 * `underWindow` says why), READ AT REST: when two readings in a row are the same, with the view at rest between
 * them. For about 0.2 s after a press a shape whose name steps aside for the tools reads 13.5 px taller than it
 * is drawn at rest: a reading taken at once holds what nobody sees a moment later.
 */
async function drawnAtRest(page: Page, away: boolean): Promise<{ drawn: Drawn[]; tools: Box | null }> {
  const read = async () => ({ drawn: await drawnOnPage(page), tools: away ? null : await page.getByTestId('selection-toolbar').boundingBox() })
  let was = await read()
  for (let look = 0; look < 40; look++) {
    await viewAtRest(page)
    const now = await read()
    if (JSON.stringify(now) === JSON.stringify(was)) return now
    was = now
  }
  return was
}

/**
 * Each shape of the phase in hand pressed in turn: what lies then under the phases' window (under the chip while
 * the window is put away) or the bar over the selection, in words; none when all is clear. The window and the chip
 * are held clear of every shape's FOOTPRINT; the bar over the selection of what is DRAWN of a shape, its picture
 * and its name (the room keeps the tools off the selected shape, its pin, the pointer and
 * the other bars, and gives them a free strip between two rows of shapes). `pins`: the pin of the
 * selection is held clear of the window as well (where the stage is tall enough to keep a pin's room: the sum of
 * src/stageRoom/fit.ts).
 */
async function underWindow(page: Page, pins: boolean, away = false): Promise<string[]> {
  const found: string[] = []
  for (const pressed of await shapesOnPage(page)) {
    await page.mouse.click(pressed.x + pressed.width / 2, pressed.y + pressed.height / 2)
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([pressed.id])
    await viewAtRest(page)
    const over = away ? { chip: (await chip(page).boundingBox())! } : { 'phases’ window': (await bar(page).boundingBox())! }
    const shapes = await shapesOnPage(page)
    const pin = pinOver(shapes.find((shape) => shape.id === pressed.id)!)
    // With the window away the tools of a selection stand as they stand in Build (over its shape, whatever is drawn there): the chip alone is held.
    const atRest = await drawnAtRest(page, away)
    const tools = atRest.tools ? { 'bar over the selection': atRest.tools } : {}
    for (const [name, box] of Object.entries(over)) {
      for (const shape of shapes) if (lieOn(shape, box)) found.push(`${pressed.id} selected: ${shape.id} under the ${name}`)
    }
    for (const [name, box] of Object.entries(tools)) {
      for (const shape of atRest.drawn) {
        if (lieOn(shape.picture, box, shape.id === pressed.id ? ON_OWN_RING : undefined)) found.push(`${pressed.id} selected: the picture of ${shape.id} under the ${name} by ${Math.round((Math.min(shape.picture.y + shape.picture.height, box.y + box.height) - Math.max(shape.picture.y, box.y)) * 10) / 10} px`)
        if (shape.name && lieOn(shape.name, box)) found.push(`${pressed.id} selected: the name of ${shape.id} under the ${name}`)
      }
    }
    if (pins) for (const [name, box] of Object.entries(over)) if (lieOn(pin, box)) found.push(`${pressed.id} selected: its pin under the ${name}`)
    await page.keyboard.press('Escape')
  }
  return found
}

test('whichever way a phase is reached the stage takes that phase’s own fit: five orders on the bar, the table’s rows and the arrow keys leave every shape of “Scale” in one place', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await markerOn(page)
  await openApp(page, EXAMPLE)
  await toPhases(page)
  const places = async () => (await shapesOnPage(page)).map((shape) => `${shape.id} ${Math.round(shape.x)},${Math.round(shape.y)}`)
  const walk = async (way: keyof typeof WAYS, names: string[]) => {
    await page.getByTestId('phase-all').click()
    await viewAtRest(page)
    for (const name of names) {
      await WAYS[way](page, name)
      await viewAtRest(page)
    }
    expect((await now(page)).holds).toBe('p_scale')
    return places()
  }
  const own = await walk('bar', ['Scale'])
  for (const order of [['Today', 'Scale'], ['Pilot', 'Scale'], ['Today', 'Pilot', 'Scale'], ['Scale', 'Today', 'Scale']]) expect(await walk('bar', order), order.join(', ')).toEqual(own)
  expect(await walk('table', ['Today', 'Pilot', 'Scale']), 'by the table’s rows').toEqual(own)

  // By keys: the keyboard goes onto the bar, and each arrow takes the next phase in hand.
  await page.getByTestId('phase-all').click()
  await page.evaluate(() => window.__app.runCommand('phase.start'))
  for (const phase of ['p_today', 'p_pilot', 'p_scale']) {
    if ((await now(page)).holds === phase) continue
    await page.keyboard.press('ArrowRight')
    await viewAtRest(page)
  }
  expect((await now(page)).holds).toBe('p_scale')
  expect(await places(), 'by the arrow keys').toEqual(own)
})

test('with the marker on, at 1280 x 720 in Scale, the tools of the top shape standing between it and the row: a press on the middle of each of the row’s five shapes selects that shape', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await markerOn(page)
  await openApp(page, EXAMPLE)
  await toPhases(page)
  await WAYS.bar(page, 'Scale')
  await viewAtRest(page)
  const TOP = 'n_deploy_pipeline'
  const selected = () => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)
  const press = async (id: string) => {
    const shape = (await shapesOnPage(page)).find((one) => one.id === id)!
    await page.mouse.click(shape.x + shape.width / 2, shape.y + shape.height / 2)
    await expect.poll(selected, `a press on the middle of ${id}`).toEqual([id])
    await viewAtRest(page)
  }
  const row = (await shapesOnPage(page)).map((shape) => shape.id).filter((id) => id !== TOP)
  expect(row).toHaveLength(5)
  for (const id of row) {
    await press(TOP)
    await expect(page.getByTestId('selection-toolbar')).toBeVisible()
    await press(id)
    await page.keyboard.press('Escape')
  }
})

// At 1280 x 720 the stage is 414 px high under the open dock: too low for a pin's room over the highest shape (the sum of src/stageRoom/fit.ts).
for (const [width, height, pins] of [[1280, 720, false], [1920, 1080, true]] as const) {
  test(`with the marker on, at ${width} x ${height}: after Today, Pilot, Scale in order, whichever shape is selected, no shape’s footprint lies under the phases’ window and no shape’s picture or name under the bar over the selection${pins ? ', and no pin under the window' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await markerOn(page)
    await openApp(page, EXAMPLE)
    await toPhases(page)
    for (const name of ['Today', 'Pilot', 'Scale']) {
      await WAYS.bar(page, name)
      await viewAtRest(page)
      expect(await underWindow(page, pins), `in ${name}`).toEqual([])
    }
  })

  test(`with the marker on and the window put away, at ${width} x ${height}: after Today, Pilot, Scale by the table’s rows, whichever shape is selected, no shape and no pin lies under the chip`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await markerOn(page)
    await openApp(page, EXAMPLE)
    await toPhases(page)
    await putAway(page)
    for (const name of ['Today', 'Pilot', 'Scale']) {
      await WAYS.table(page, name)
      await viewAtRest(page)
      expect(await underWindow(page, true, true), `in ${name}`).toEqual([])
    }
  })
}

test('in a window 1024 px wide the drawing is whole and the phases’ window, with the phase’s name and “Present”, lies on no shape in any phase; put away, its chip lies on none', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 720 })
  await markerOn(page)
  await openApp(page, EXAMPLE)
  await toPhases(page)
  for (const name of ['Today', 'Pilot', 'Scale']) {
    await WAYS.bar(page, name)
    await viewAtRest(page)
    const over = (await bar(page).boundingBox())!
    const stage = (await page.getByTestId('stage').boundingBox())!
    for (const shape of await shapesOnPage(page)) {
      expect(lieOn(shape, over), `${shape.id} under the window in ${name}`).toBe(false)
      expect(shape.x >= stage.x && shape.x + shape.width <= stage.x + stage.width, `${shape.id} whole on the stage in ${name}`).toBe(true)
    }
    // The window is never wider than the stage less its margins, and holds the name and "Present" whole in sight.
    expect(over.x).toBeGreaterThanOrEqual(stage.x + 12 - 0.5)
    expect(over.x + over.width).toBeLessThanOrEqual(stage.x + stage.width - 12 + 0.5)
    await expect(named(page).locator('.ph-plate__name')).toHaveText(name)
    await expect(bar(page).locator('button[data-command="factory.present"]')).toBeVisible()
  }
  await putAway(page)
  const over = (await chip(page).boundingBox())!
  for (const shape of await shapesOnPage(page)) expect(lieOn(shape, over), `${shape.id} under the chip`).toBe(false)
})

/** What the stage's room was told and what it answered at its last pass (`window.__app.stageRoom`, src/app/boot.ts): the fit, and every declared thing a fit keeps out of. */
const roomNow = (page: Page) =>
  page.evaluate(() => {
    type Told = { id: string; keeps: string; fit: string; gives: string[]; sizes: Array<{ height: number }> }
    const last = (window.__app as unknown as { stageRoom: { fit: Box; input: { things: Told[] } } | null }).stageRoom
    const out = (last?.input.things ?? []).filter((thing) => thing.fit === 'out')
    return { fit: last?.fit ?? null, out: out.map(({ id, keeps, gives, sizes }) => ({ id, keeps, gives, tall: sizes.map((size) => size.height) })) }
  })

/** Waits, looking in every frame, until the fit of the room's last pass starts at the stage's top. */
const fitStartsAtTheTop = (page: Page) => page.waitForFunction(() => (window.__app as unknown as { stageRoom: { fit: Box | null } | null }).stageRoom?.fit?.y === 0)

test('the view says the phases’ window to the stage’s room, once: each phase is framed under the window and over the band of a selection’s tools, a press changes neither the window’s box nor the fit; put away it is the same thing with no height and the fit is taller; Build says the same thing', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 820 })
  await markerOn(page)
  await openApp(page, EXAMPLE)
  // The window says its word once it is drawn, and the room hears it at its next pass: read once it has.
  await expect.poll(async () => (await roomNow(page)).out.map(({ id }) => id), { message: 'in Build' }).toEqual(['phases-bar'])

  await toPhases(page)
  await WAYS.bar(page, 'Scale')
  await viewAtRest(page)
  const stage = (await page.getByTestId('stage').boundingBox())!
  const standing = (await bar(page).boundingBox())!
  const said = await roomNow(page)
  expect(said.out.map(({ id, keeps, gives }) => ({ id, keeps, gives }))).toEqual([{ id: 'phases-bar', keeps: 'largest', gives: [] }])
  const [tallest, asItStands] = said.out[0].tall
  expect(Math.abs(asItStands - standing.height)).toBeLessThan(1)
  // The window is as tall with a selection as without: its tallest is the window as it stands.
  expect(tallest).toBe(asItStands)
  const fit = said.fit!
  expect(stage.y + fit.y, 'the fit starts under the bar at its tallest').toBeGreaterThanOrEqual(standing.y + tallest - 0.5)
  expect(fit.y + fit.height, 'the fit ends over the band of a selection’s tools').toBeLessThanOrEqual(stage.height - TOOLS_BAND)
  const before = await shapesOnPage(page)
  for (const shape of before) {
    expect(shape.y >= stage.y + fit.y - 0.5 && shape.y + shape.height <= stage.y + fit.y + fit.height + 0.5, `${shape.id} is framed in the fit`).toBe(true)
  }

  // A press: the row of what is selected stands in the news' place: the window, the fit and every shape stand where they stood.
  const review = before.find((shape) => shape.id === 'n_review')!
  await page.mouse.click(review.x + review.width / 2, review.y + review.height / 2)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual(['n_review'])
  await viewAtRest(page)
  expect(await bar(page).boundingBox()).toEqual(standing)
  expect((await roomNow(page)).fit).toEqual(fit)
  expect(await shapesOnPage(page)).toEqual(before)

  // Put away: the ONE declaration stays, with no height; the chip stands in a corner and keeps no room of a fit,
  // which starts at the stage's top and is taller.
  await page.keyboard.press('Escape')
  await putAway(page)
  await fitStartsAtTheTop(page)
  await viewAtRest(page)
  const away = await roomNow(page)
  expect(away.out).toEqual([{ id: 'phases-bar', keeps: 'largest', gives: [], tall: [0, 0] }])
  expect(away.fit!.y, 'the fit starts at the stage’s top').toBe(0)
  expect(away.fit!.height, 'the fit is taller than under the window').toBeGreaterThan(fit.height)
  expect(away.fit!.y + away.fit!.height, 'the band of a selection’s tools is kept').toBeLessThanOrEqual(stage.height - TOOLS_BAND)
  for (const shape of await shapesOnPage(page)) {
    expect(shape.y >= stage.y + away.fit!.y - 0.5 && shape.y + shape.height <= stage.y + away.fit!.y + away.fit!.height + 0.5, `${shape.id} is framed in the fit with the window away`).toBe(true)
  }

  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Build$/ }).click()
  await viewAtRest(page)
  expect((await roomNow(page)).out, 'back in Build, with the window away').toEqual([{ id: 'phases-bar', keeps: 'largest', gives: [], tall: [0, 0] }])
})

// The fit follows the room a moment after the bar has spoken (`watchFree` of src/scene/stage/Rig.ts): read at rest, twice.
async function atRestForSeconds(page: Page): Promise<void> {
  await viewAtRest(page)
  await page.waitForTimeout(1500)
  await viewAtRest(page)
}

for (const [mode, how, away] of [['2d', 'flat', false], ['3d', 'in 3D', false], ['2d', 'flat with the window put away', true], ['3d', 'in 3D with the window put away', true]] as const) {
  test(`“All phases at once” has one fit by every way, ${how} at 1280 x 720: pressed again after “Today” and “Scale” the camera and every shape stand where they stood at the tab’s press, no smaller than “Scale” less a tenth`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await markerOn(page)
    await openApp(page, `${EXAMPLE}&mode=${mode}`)
    await toPhases(page)
    if (away) await putAway(page)
    // With the window away a phase is chosen by the table's rows, and every phase at once by its command.
    const phase = (name: string) => (away ? WAYS.table(page, name) : WAYS.bar(page, name))
    const all = () => (away ? page.evaluate(() => void window.__app.runCommand('phase.everything')) : page.getByTestId('phase-all').click())
    const stands = async () => {
      await atRestForSeconds(page)
      const shapes = await shapesOnPage(page)
      const pose = await page.evaluate(() => JSON.stringify(window.__app.bridge.camera!.getPose(), (_key, value) => (typeof value === 'number' ? Math.round(value * 100) / 100 : value)))
      const left = Math.min(...shapes.map((shape) => shape.x))
      const right = Math.max(...shapes.map((shape) => shape.x + shape.width))
      return { pose, places: shapes.map((shape) => `${shape.id} ${Math.round(shape.x)},${Math.round(shape.y)}`), wide: right - left }
    }
    const atThePress = await stands()
    expect((await now(page)).holds, 'the tab opens with every phase at once').toBeNull()
    await phase('Today')
    await atRestForSeconds(page)
    await phase('Scale')
    const scale = await stands()
    await all()
    const again = await stands()
    expect(again.places, 'every shape, pressed again').toEqual(atThePress.places)
    expect(again.pose, 'the camera, pressed again').toBe(atThePress.pose)
    expect(atThePress.wide, 'the drawing of all phases beside “Scale”').toBeGreaterThanOrEqual(scale.wide * 0.9)
  })
}

// The stage's own first fit is made before the view has spoken, and what it gave was the size the stage came back to by itself: 74 per cent where a fit gives 91.
test('opened in the view in 3D at 1920 x 1080, the drawing grows as the window is put away to what the command Fit then gives: the view asked its own fit once the room had its word', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await openApp(page, `${EXAMPLE}&mode=3d&view=phases`)
  await atRestForSeconds(page)
  await putAway(page)
  const places = async () => {
    await atRestForSeconds(page)
    return (await shapesOnPage(page)).map((shape) => `${shape.id} ${Math.round(shape.x)},${Math.round(shape.y)} ${Math.round(shape.width)}`)
  }
  const byItself = await places()
  await page.evaluate(() => void window.__app.runCommand('view.fit'))
  expect(await places(), 'after the command Fit').toEqual(byItself)
})

test('in the view the phases’ window and the dock, with its head line, each stand in ONE box in every drawing for two seconds after a press on “Scale” and then on “Pilot”: “Working out…” stands in the room of what it stands in for', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, EXAMPLE)
  await toPhases(page)
  for (const phase of ['Scale', 'Pilot']) {
    const before = await story(page)
    await bar(page).locator('[role="radio"]', { hasText: phase }).click()
    // The numbers are read again 0.4 s after the story changes: 120 drawings are two seconds and more.
    const seen = await boxesInDrawings(page, { 'the window': '[data-testid="phase-bar"]', 'the dock': '[data-testid="factory-dock"]', 'the dock’s head line': '[data-testid="phases-dock"] .roadmap__head' }, 120)
    expect(await story(page), `the story after “${phase}”`).not.toBe(before)
    for (const [thing, boxes] of Object.entries(seen)) expect([...new Set(boxes)], `${thing} after “${phase}”`).toEqual([boxes[0]])
  }
  expect(errors).toEqual([])
})

test('with Pilot in hand a shape of Today renamed by typing: the status line says once, whole, that it was renamed from Pilot on; the reviewer agent, which came in with Pilot, says nothing; a corner of the shape dragged after that resizes it from Pilot on, and the line says so and not that it moved', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, `${EXAMPLE}&mode=2d`)
  await toPhases(page)
  await bar(page).locator('[role="radio"]', { hasText: 'Pilot' }).click()
  await viewAtRest(page)
  const statusLine = page.locator('.chrome-status__hint')
  const renamed = 'renamed'
  const shape = (id: string) => page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId] as { label: string; size: { width: number }; position: { x: number }; later?: Array<{ label?: string; size?: { width?: number }; position?: { x: number } }> }, id)
  /** A press on a shape, the key that opens its name, a name typed in the place of its own, Return. */
  const rename = async (id: string, name: string): Promise<void> => {
    const at = await shapeOnPage(page, id)
    await page.mouse.click(at.x, at.y)
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.type(name)
    await page.keyboard.press('Enter')
    await expect.poll(async () => [(await shape(id)).label, (await shape(id)).later?.[0].label]).toContain(name)
  }

  // The reviewer agent came in with Pilot: its name changes no earlier phase, and the line says nothing of it.
  await rename('n_reviewer_agent', 'Second reader')
  await expect(statusLine).not.toContainText(renamed)

  // Review is there in Today: it keeps its name there and bears the new one from Pilot on, and the line says so, whole.
  await rename('n_review', 'Second look')
  expect([(await shape('n_review')).label, (await shape('n_review')).later?.[0].label]).toEqual(['Review', 'Second look'])
  await expect(statusLine).toHaveText('“Second look” renamed from “Pilot” on. Earlier phases keep it as it was.')
  expect(await statusLine.evaluate((line) => line.scrollWidth - line.clientWidth)).toBeLessThanOrEqual(0)

  // Once in a visit: the sentence leaves with its time. A corner dragged then makes the shape wider and sets its
  // middle at another place from Pilot on: the file keeps the size and the place of the shape, what it says of
  // Pilot has both, and the line says that it was resized from Pilot on, whole, and not that it moved.
  await expect(statusLine).not.toContainText(renamed, { timeout: 15_000 })
  await expect.poll(() => handle(page, 'resize:se')).not.toBeNull()
  const corner = (await handle(page, 'resize:se'))!
  const was = await shape('n_review')
  await drag(page, corner, { x: corner.x + 40, y: corner.y + 30 })
  const now = await shape('n_review')
  expect([now.size.width, now.position.x], 'the file keeps the size and the place').toEqual([was.size.width, was.position.x])
  expect(now.later?.[0].size?.width, 'from Pilot on the shape is wider').toBeGreaterThan(was.size.width)
  expect(now.later?.[0].position?.x, 'and its middle stands at another place').not.toBe(was.position.x)
  await expect(statusLine).toHaveText('“Second look” resized from “Pilot” on. Earlier phases keep it as it was.')
  expect(await statusLine.evaluate((line) => line.scrollWidth - line.clientWidth)).toBeLessThanOrEqual(0)
  expect(errors).toEqual([])
})

test('at the largest size of text, in a browser window that has no room for the menu’s words, the window’s menu “Change phases” stands as its sign beside the three names, and a press on the sign opens the menu’s rows', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, `${EXAMPLE}&mode=2d`)
  await toPhases(page)
  for (const step of ['115', '130', '150']) {
    await page.locator('.chrome-status__text-size button', { hasText: 'A+' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-text-size', step)
  }
  await viewAtRest(page)
  const menu = bar(page).getByRole('button', { name: 'Change phases', exact: true })
  await expect(menu, 'where the stage has room the window grows with the text and the menu keeps its words').toHaveText('Change phases')
  // A browser window in which the stage is 640 px wide: the three names keep their room, the menu gives its words up.
  const stage = (await page.getByTestId('stage').boundingBox())!
  await page.setViewportSize({ width: 1280 - Math.round(stage.width) + 640, height: 720 })
  await viewAtRest(page)
  await expect(menu, 'the sign shows no words').toHaveText('')
  await expect(bar(page).getByRole('radio'), 'the three names beside it').toHaveCount(3)
  await menu.click()
  for (const command of ['phase.add', 'phase.rename', 'phase.remove']) await expect(page.locator(`[data-menu-command="${command}"]`)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-menu-command="phase.add"]')).toHaveCount(0)
  expect(errors).toEqual([])
})
