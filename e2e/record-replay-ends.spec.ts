import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { DISCARD, PAUSE, PLAY, RECORD, RECORD_CORNER, STOP } from '../src/ui/record/recordWords.ts'
import { chordOf, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * A replay and a way out of a diagram, by the hand alone at 1280 x 720. A person stands in the diagram inside a
 * shape, has a take of it and has drawn two shapes more since. Leaving the diagram while Play is pressed, or
 * by its chord after the replay, leaves from their drawing: the shape keeps all that they drew inside, and Undo
 * has the steps that it had. A chord, a paste or a key held down in the middle of a replay is spent on the
 * replay: the chord ends it and does nothing else. And a take holds the phase in hand and the layers in focus:
 * the replay shows them, and after it the person looks at what they looked at before Play.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BASIC = 'app=basic&sample=tiny&mode=2d&shell=lean'
const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
/** The buttons of the corner as they read, the time left out. */
const reads = async (page: Page) => (await corner(page).getByRole('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))
/** What the corner reads while a take is held after Stop: Close too, where the app's server keeps the take. */
let HELD: string[] = []
test.beforeEach(async ({ request }) => void (HELD = await heldAfterStop(request)))
// No case leaves a kept take behind.
test.afterEach(({ page }) => forgetKeptTakes(page))

/** The names of what stands inside the shape, the steps of Undo, the diagram that is open and who holds the drawing. */
const stands = (page: Page, shape: string) =>
  page.evaluate((id) => {
    const { useDoc, useUI } = window.__app
    const { doc, past, dirty, inGesture } = useDoc.getState()
    const open = (doc.openDiagramId ?? null) as string | null
    const inside = open ? doc.nodes : doc.diagrams[doc.nodes[id].explodesTo].nodes
    const names = Object.values(inside as Record<string, { label: string }>).map((one) => one.label)
    return { names: names.sort(), steps: past.length, dirty, open, held: inGesture(), capture: useUI.getState().exporting, move: useUI.getState().diagramTransition }
  }, shape)

/** A shape more in the open diagram, by the store: what a person draws is not what these cases are about. */
const draws = (page: Page, label: string, x: number) =>
  page.evaluate(
    ([name, at]) => {
      const { useDoc, useUI } = window.__app
      const { doc, addNode } = useDoc.getState()
      addNode({ kind: 'box', layerId: doc.layers[0].id, position: { x: at, z: 0 }, label: name })
      useUI.getState().clearSelection()
    },
    [label, x] as const,
  )

/**
 * The person goes into the diagram inside the first shape, draws a shape there, takes two seconds of it being
 * moved, and draws two shapes more after Stop. Answers the shape and how things stand then.
 */
async function insideWithATake(page: Page): Promise<{ shape: string; before: Awaited<ReturnType<typeof stands>> }> {
  await viewAtRest(page)
  await page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name: RECORD, exact: true }).click()
  await expect(corner(page).getByRole('button', { name: RECORD })).toBeVisible()
  const shape = (await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes)[0])) as string
  const at = await shapeOnPage(page, shape)
  await page.mouse.click(at.x, at.y)
  await page.keyboard.press((await chordOf(page, 'diagram.open')).replace('Mod', 'ControlOrMeta'))
  await expect.poll(async () => (await stands(page, shape)).open).not.toBeNull()
  await viewAtRest(page)
  await draws(page, 'In the take', 0)

  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  for (let moves = 0; moves < 4; moves++) {
    await page.waitForTimeout(500)
    await page.evaluate(() => {
      const { useDoc } = window.__app
      const [first] = Object.keys(useDoc.getState().doc.nodes)
      useDoc.getState().apply((draft: { nodes: Record<string, { position: { x: number } }> }) => void (draft.nodes[first].position.x += 2))
    })
  }
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)
  await draws(page, 'After Stop, one', 6)
  await draws(page, 'After Stop, two', 12)
  await viewAtRest(page)
  const before = await stands(page, shape)
  expect(before).toMatchObject({ names: ['After Stop, one', 'After Stop, two', 'In the take'], dirty: true, held: false, capture: false, move: null })
  return { shape, before }
}

test('Escape and a press on Play at once: the diagram is left from the drawing of the person, with all that they drew inside and the steps of Undo', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  const { shape, before } = await insideWithATake(page)
  const play = (await corner(page).getByRole('button', { name: PLAY }).boundingBox())!
  await page.locator('canvas').first().focus()

  await page.keyboard.press('Escape')
  await page.waitForTimeout(60)
  await page.mouse.click(play.x + play.width / 2, play.y + play.height / 2)

  await expect.poll(() => stands(page, shape)).toEqual({ ...before, open: null })
  await expect.poll(() => reads(page)).toEqual(HELD)
  expect(errors).toEqual([])
})

/** Play by Enter with the keyboard on the button, and the replay is in its middle. */
async function inMidReplay(page: Page, shape: string, steps: number): Promise<void> {
  await corner(page).getByRole('button', { name: PLAY }).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => reads(page)).toEqual([STOP, PAUSE, DISCARD])
  await page.waitForTimeout(600)
  expect(await stands(page, shape)).toMatchObject({ held: true, capture: true, steps })
}

for (const [what, command, after] of [
  ['that leaves a diagram', 'diagram.close', { open: null }],
  ['of Undo', 'edit.undo', { names: ['After Stop, one', 'In the take'] }],
] as const) {
  test(`the chord ${what}, pressed in mid replay with the keyboard on the button of the replay: the replay ends and the chord does nothing else; pressed again it does its work on the drawing of the person`, async ({ page }) => {
    const errors = await openApp(page, BASIC)
    const { shape, before } = await insideWithATake(page)
    const chord = (await chordOf(page, command)).replace('Mod', 'ControlOrMeta')

    await inMidReplay(page, shape, before.steps)
    await page.keyboard.press(chord)
    await expect.poll(() => reads(page)).toEqual(HELD)
    expect(await stands(page, shape)).toEqual(before)

    await page.keyboard.press(chord)
    await expect.poll(async () => ({ ...(await stands(page, shape)), steps: 0 })).toEqual({ ...before, ...after, steps: 0 })
    if (command === 'edit.undo') expect((await stands(page, shape)).steps).toBe(before.steps - 1)
    expect(errors).toEqual([])
  })
}

test('Enter held down on Play starts the replay once: its repeats neither stop it nor, after its end, start it again; a paste with no key in mid replay ends it and pastes nothing', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  const { shape, before } = await insideWithATake(page)

  await corner(page).getByRole('button', { name: PLAY }).focus()
  await page.keyboard.down('Enter')
  await expect.poll(() => reads(page)).toEqual([STOP, PAUSE, DISCARD])
  // A key that is down again without having come up is a repeat of it.
  for (let repeats = 0; repeats < 4; repeats++) await page.keyboard.down('Enter')
  expect([await reads(page), (await stands(page, shape)).capture]).toEqual([[STOP, PAUSE, DISCARD], true])
  // The take runs out with the key still down.
  await expect.poll(() => reads(page)).toEqual(HELD)
  for (let repeats = 0; repeats < 4; repeats++) await page.keyboard.down('Enter')
  expect(await stands(page, shape)).toEqual(before)
  await page.keyboard.up('Enter')

  await inMidReplay(page, shape, before.steps)
  const spent = await page.evaluate(() => !document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() })))
  await expect.poll(() => reads(page)).toEqual(HELD)
  expect([spent, await stands(page, shape)]).toEqual([true, before])
  expect(errors).toEqual([])
})

test('a press of the pointer on a shape and on a button of the page in mid replay ends the replay and presses neither: nothing is selected and the view stays flat; the next press is the page’s', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  const { shape, before } = await insideWithATake(page)
  const looks = () => page.evaluate(() => [window.__app.useUI.getState().selection.nodeIds.length, window.__app.useUI.getState().viewMode])
  const inside = (await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes)[0])) as string
  const turn3D = page.locator('button[data-command="view.toggleMode"]').first()
  expect(await looks()).toEqual([0, '2d'])

  for (const press of [async () => page.mouse.click(...Object.values(await shapeOnPage(page, inside)) as [number, number]), () => turn3D.click()]) {
    await inMidReplay(page, shape, before.steps)
    await press()
    await expect.poll(() => reads(page)).toEqual(HELD)
    expect([await looks(), await stands(page, shape)]).toEqual([[0, '2d'], before])
  }
  await turn3D.click()
  await expect.poll(looks).toEqual([0, '3d'])
  expect(errors).toEqual([])
})

const PHASED = 'app=basic&sample=ticket-in-three-phases&mode=2d&shell=lean'
const phase = (page: Page, name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
/** What is looked at: the phase in hand and the one on the stage, how many shapes show, the layers in focus, and what the tab keeps of phases. */
const looksAt = (page: Page) =>
  page.evaluate(() => {
    const { phaseAt, phaseHolds, shownNodeIds, focusLayerIds, activeLayerId } = window.__app.useUI.getState()
    const kept = Object.keys(sessionStorage)
      .filter((key) => /phase/i.test(key))
      .map((key) => sessionStorage.getItem(key))
    return { phase: phaseAt as string | null, onStage: (phaseHolds?.phase ?? null) as string | null, shown: (shownNodeIds?.length ?? null) as number | null, focus: focusLayerIds as string[], active: activeLayerId as string, kept }
  })
/** Waits, looking in every frame, until a replay shows this phase in hand and this many layers in focus. */
const replayShows = (page: Page, at: string | null, focus: number) =>
  page.waitForFunction(
    ([phaseAt, layers]) => {
      const ui = window.__app.useUI.getState()
      return ui.exporting && ui.phaseAt === phaseAt && (ui.phaseHolds?.phase ?? null) === phaseAt && ui.focusLayerIds.length === layers
    },
    [at, focus] as const,
  )

test('a press on a phase and a layer put in focus while recording are in the take: the replay shows each from its time on, and after it the phase in hand and the focus are as before Play', async ({ page }) => {
  const errors = await openApp(page, PHASED)
  await viewAtRest(page)
  await page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name: RECORD, exact: true }).click()
  await phase(page, 'Today').click()
  await expect(phase(page, 'Today')).toBeChecked()
  await viewAtRest(page)
  const atPress = await looksAt(page)
  expect(atPress).toMatchObject({ onStage: atPress.phase, focus: [] })

  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  await page.waitForTimeout(500)
  await phase(page, 'Pilot').click()
  await expect(phase(page, 'Pilot')).toBeChecked()
  await page.waitForTimeout(500)
  await page.locator('canvas').first().focus()
  await page.keyboard.press(await chordOf(page, 'layer.focus'))
  await expect.poll(async () => (await looksAt(page)).focus.length).toBe(1)
  await page.waitForTimeout(500)
  const inTake = await looksAt(page)
  expect(inTake.phase).not.toBe(atPress.phase)
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)

  // Before Play the person looks at the first phase again, with the layer still in focus.
  await phase(page, 'Today').click()
  await expect(phase(page, 'Today')).toBeChecked()
  await viewAtRest(page)
  const beforePlay = await looksAt(page)
  expect(beforePlay).toMatchObject({ phase: atPress.phase, focus: inTake.focus })

  await corner(page).getByRole('button', { name: PLAY }).click()
  await replayShows(page, atPress.phase, 0)
  await replayShows(page, inTake.phase, 0)
  await replayShows(page, inTake.phase, 1)
  expect(await looksAt(page)).toMatchObject({ onStage: inTake.phase, shown: inTake.shown, focus: inTake.focus })

  await expect.poll(() => reads(page)).toEqual(HELD)
  expect(await looksAt(page)).toEqual(beforePlay)
  await expect(phase(page, 'Today')).toBeChecked()
  expect(errors).toEqual([])
})
