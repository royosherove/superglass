import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { CANCEL, PLAY, RECORD, RECORD_CORNER, SAVE, SAVING_STOPPED, STOP } from '../src/ui/record/recordWords.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * Record as a program drives it, on a tab that a person has open in Basic at 1280 x 720. The action reaches the
 * page as the server relays it (`window.__app.remote.applyAndTell`): no server and no agent stand behind this
 * case. A start turns the tab Record on and the corner reads Stop with the time, as after the person's own
 * press; a batch that adds a shape meanwhile is in the take and is seen in the replay; a key of the person ends
 * a replay, and so does the program's stop; the page says how the take stands after each word; a discard leaves
 * the corner as it first came. A list of view actions that arrives in the middle of a replay is dropped and told
 * that a recording plays; one that arrives while the person drags is told that they drag. While the person
 * saves the take as a film, the program's stop cancels the saving as Cancel does.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BASIC = 'app=basic&sample=tiny&mode=2d&shell=lean'
/** What a program is told of an action that would take the tab out of Basic under a take that the person began. */
const LEAVING_REFUSED = 'refused: The person began a take on that tab, and leaving the Basic interface would forget it, so nothing was changed. Send the command again without the interface, or after the person has saved or discarded the take.'
const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
/** The corner as it stands in the page, under the Export window too. */
const cornerInPage = (page: Page) => page.locator('.record-corner')
const exportWindow = (page: Page) => page.getByRole('dialog', { name: 'Export', exact: true })
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name, exact: true })
/** The buttons of the corner as they read, the time left out. */
const reads = async (page: Page) => (await corner(page).getByRole('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))
/** What the corner reads while a take is held after Stop: Close too, where the app's server keeps the take. */
let HELD: string[] = []
test.beforeEach(async ({ request }) => void (HELD = await heldAfterStop(request)))
// No case leaves a kept take behind.
test.afterEach(({ page }) => forgetKeptTakes(page))

/** One word of record, as a program sends it: what the page answers. */
const agentSends = (page: Page, word: string) => page.evaluate(async (does) => ((await window.__app.remote.applyAndTell([{ type: 'record', do: does }])) as Array<{ did: string }>)[0].did, word)
/** How the page says its take stands; null while the tab Record is off. */
const take = (page: Page) => page.evaluate(() => (window.__app.remote.currentViewState() as { record?: { state: string; seconds: number } }).record ?? null)
/** A list of view actions as a program sends it: what the page answers for each. */
const agentSendsList = (page: Page, actions: unknown[]) => page.evaluate(async (list) => ((await window.__app.remote.applyAndTell(list)) as Array<{ did: string }>).map((one) => one.did), actions)
/** The drawing as it would be written, and how many steps of Undo it has. */
const drawing = (page: Page) => page.evaluate(() => [JSON.stringify(window.__app.useDoc.getState().doc), window.__app.useDoc.getState().past.length] as const)
/** What the page says of the person's hand, or of what holds the stage in its place. */
const hand = (page: Page) => page.evaluate(() => (window.__app.remote.currentViewState() as { hand?: string }).hand)
const shapes = (page: Page) => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)

/** A batch of a program adds a shape: the page lays the version from outside, with one step of Undo. */
const batchAddsShape = (page: Page) =>
  page.evaluate(() => {
    const { useDoc } = window.__app
    useDoc.setState((s: { doc: { nodes: Record<string, { id: string; position: { x: number; z: number } }> }; past: unknown[]; revision: number }) => {
      const first = Object.values(s.doc.nodes)[0]
      const added = { ...first, id: 'by-batch', position: { x: first.position.x + 6, z: first.position.z + 6 } }
      return { doc: { ...s.doc, nodes: { ...s.doc.nodes, [added.id]: added } }, past: [...s.past, s.doc], future: [], revision: s.revision + 1 }
    })
  })

test('a program starts a take, adds a shape, stops, plays and discards; the corner shows each as after the person’s own press', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  await expect(corner(page)).toHaveCount(0)
  expect(await take(page)).toBeNull()
  const before = await shapes(page)

  // What cannot be done yet is refused, and the tab stays off.
  expect(await agentSends(page, 'stop')).toBe('refused: Nothing is being recorded. Send "start" to record.')
  expect(await agentSends(page, 'play')).toBe('refused: No take is held. Send "start", then "stop", and then "play".')
  await expect(tab(page, RECORD)).toHaveAttribute('aria-selected', 'false')

  expect(await agentSends(page, 'start')).toBe('Recording. Send "stop" to end the take.')
  await expect(tab(page, RECORD)).toHaveAttribute('aria-selected', 'true')
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  expect((await take(page))?.state).toBe('recording')
  expect(await agentSends(page, 'start')).toBe('refused: A take is being recorded. Send "stop" first.')
  await page.screenshot({ path: test.info().outputPath('agent-started.png') })

  await page.waitForTimeout(600)
  await batchAddsShape(page)
  expect(await shapes(page)).toBe(before + 1)
  await page.waitForTimeout(1500)

  expect(await agentSends(page, 'stop')).toMatch(/^Stopped: a take of \d+(\.\d)? s is held\. Send "play" to show it or "discard" to forget it\. The person saves it as a film with Save beside Play\.$/)
  await expect.poll(() => reads(page)).toEqual(HELD)
  const held = await take(page)
  expect(held?.state).toBe('held')
  expect(held?.seconds).toBeGreaterThanOrEqual(2)
  expect(await agentSends(page, 'start')).toMatch(/^refused: A take of \d+(\.\d)? s is held, and a start would throw it away\./)

  // The person takes the shape away again: the replay shows it come all the same, and gives the drawing back.
  await page.evaluate(() => window.__app.useDoc.getState().undo())
  expect(await shapes(page)).toBe(before)
  expect(await agentSends(page, 'play')).toMatch(/^Playing the take of \d+(\.\d)? s on the stage\. It ends by itself, at a key or a press of the person, or at "stop"\.$/)
  expect((await take(page))?.state).toBe('playing')
  await expect(corner(page).getByRole('button').first()).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  await expect.poll(() => shapes(page), { timeout: 10_000, intervals: [50] }).toBe(before + 1)
  await expect.poll(async () => (await take(page))?.state, { timeout: 15_000 }).toBe('held')
  expect(await shapes(page)).toBe(before)

  // A key of the person ends a replay that a program started; the take stays held.
  expect(await agentSends(page, 'play')).toMatch(/^Playing the take of/)
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await take(page))?.state).toBe('held')
  expect(await shapes(page)).toBe(before)
  await expect.poll(() => reads(page)).toEqual(HELD)

  expect(await agentSends(page, 'discard')).toBe('Discarded: no take is held. Send "start" to record again.')
  expect(await reads(page)).toEqual([RECORD])
  expect(await take(page)).toEqual({ state: 'ready', seconds: 0 })
  expect(await agentSends(page, 'discard')).toBe('refused: No take is held, so there is nothing to discard.')
  expect(errors).toEqual([])
})

test('a program ends the replay that it started; a list in the middle of a replay is told that a recording plays, and one under a drag that the person drags', async ({ page }) => {
  test.setTimeout(90_000)
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  const turn = { type: 'view', mode: '3d' }

  // A take of six seconds, in which a batch adds a shape; the person takes the shape away again after Stop.
  expect(await agentSends(page, 'start')).toBe('Recording. Send "stop" to end the take.')
  await page.waitForTimeout(3000)
  await batchAddsShape(page)
  await page.waitForTimeout(3000)
  expect(await agentSends(page, 'stop')).toMatch(/^Stopped: a take of \d+(\.\d)? s is held\./)
  expect((await take(page))?.seconds).toBeGreaterThanOrEqual(6)
  await page.evaluate(() => window.__app.useDoc.getState().undo())
  const mine = await drawing(page)

  // Stop, 300 ms into the replay: it has ended within a second, and the drawing and its steps of Undo are the person's.
  expect(await agentSends(page, 'play')).toMatch(/^Playing the take of/)
  await page.waitForTimeout(300)
  expect(await hand(page)).toBe('playing a recording')
  await page.screenshot({ path: test.info().outputPath('agent-replays.png') })
  const stopped = await page.evaluate(async () => {
    const asked = performance.now()
    const [{ did }] = (await window.__app.remote.applyAndTell([{ type: 'record', do: 'stop' }])) as Array<{ did: string }>
    return { did, took: performance.now() - asked, state: (window.__app.remote.currentViewState() as { record?: { state: string } }).record?.state }
  })
  expect(stopped.did).toMatch(/^Stopped the replay: the take of \d+(\.\d)? s is held\. Send "play" to show it again or "discard" to forget it\.$/)
  expect(stopped.took).toBeLessThan(1000)
  expect(stopped.state).toBe('held')
  expect(await drawing(page)).toEqual(mine)
  await expect.poll(() => reads(page)).toEqual(HELD)
  expect(await hand(page)).toBe('free')
  await page.screenshot({ path: test.info().outputPath('agent-stopped-replay.png') })

  // A list of view actions in the middle of a replay: dropped whole after its wait, and the replay plays on.
  expect(await agentSends(page, 'play')).toMatch(/^Playing the take of/)
  expect(await agentSends(page, 'play')).toBe('refused: The take is playing on the stage. Send "stop" first to end the replay.')
  expect(await agentSendsList(page, [turn])).toEqual(['dropped: the hand was busy. A recording plays on the stage: nothing was changed. Try again after it.'])
  expect((await take(page))?.state).toBe('playing')
  expect(await agentSends(page, 'stop')).toMatch(/^Stopped the replay/)
  expect(await drawing(page)).toEqual(mine)
  // Sent again after the replay, the same list is done.
  expect(await agentSendsList(page, [turn])).toEqual(['done'])
  await expect.poll(() => page.evaluate(() => (window.__app.remote.currentViewState() as { viewMode?: string }).viewMode)).toBe('3d')

  // The bracket that a drag of the person holds the drawing in: a word of record waits for it as every list does.
  await page.evaluate(() => window.__app.useDoc.getState().begin())
  expect(await hand(page)).toBe('dragging')
  expect(await agentSends(page, 'play')).toBe("dropped: the hand was busy. The person's hand was busy (dragging): nothing was changed. Try again.")
  await page.evaluate(() => window.__app.useDoc.getState().cancel())
  expect((await take(page))?.state).toBe('held')
  expect(errors).toEqual([])
})

test('a program’s stop cancels the film that is being made of the take: no file, the drawing is the person’s, and the app says that nothing was saved', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  test.skip(await page.evaluate(() => typeof VideoEncoder === 'undefined'), 'this browser has no encoder: no film is made here')
  // A take of some seconds: its film is still being made when the word comes.
  expect(await agentSends(page, 'start')).toBe('Recording. Send "stop" to end the take.')
  await page.waitForTimeout(6000)
  expect(await agentSends(page, 'stop')).toMatch(/^Stopped: a take of \d+(\.\d)? s is held\./)
  const mine = await drawing(page)
  let files = 0
  page.on('download', () => void (files += 1))

  // Save of the corner opens the Export window on the recording; its Export makes the film. The window says how far it is and the corner holds Cancel alone.
  await corner(page).getByRole('button', { name: SAVE }).click()
  await exportWindow(page).getByRole('button', { name: /^Export / }).click()
  await expect(exportWindow(page).getByRole('progressbar')).toHaveAttribute('aria-valuenow', /^[1-9]/)
  await expect(cornerInPage(page)).toHaveText(CANCEL)
  expect([await hand(page), (await take(page))?.state]).toEqual(['saving a recording', 'saving'])
  expect(await agentSends(page, 'discard')).toBe('refused: The take is being saved as a film. Send "stop" to cancel the saving, or send the command again when the film is made.')
  expect(await agentSends(page, 'stop')).toMatch(/^Stopped the saving: nothing was saved\. The take of \d+(\.\d)? s is held\. Send "play" to show it or "discard" to forget it\.$/)
  // The window stands with its choices again, as after the person's own key: the hand is in a dialog until it is closed.
  expect([await hand(page), (await take(page))?.state]).toEqual(['in a dialog', 'held'])
  await expect.poll(async () => (await cornerInPage(page).locator('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))).toEqual(HELD)
  expect(await drawing(page)).toEqual(mine)
  await expect(page.getByText(SAVING_STOPPED).first()).toBeVisible()
  await exportWindow(page).getByRole('button', { name: /^Cancel/ }).click()
  expect([await hand(page), (await take(page))?.state]).toEqual(['free', 'held'])
  await page.waitForTimeout(1500)
  expect(files).toBe(0)
  expect(errors).toEqual([])
})

test('a take that the person began is theirs to forget: a program’s discard and a list that would leave Basic are refused, and their own press on Basic forgets it', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  const theirs = 'The person discards it with Discard beside Play, after Save if they want its film.'
  const leaveAndComeBack = [
    { type: 'factory', mode: 'factory' },
    { type: 'factory', mode: 'basic' },
  ]

  // The person records by their own presses.
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  expect(await agentSendsList(page, leaveAndComeBack)).toEqual([LEAVING_REFUSED, LEAVING_REFUSED])
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  await page.waitForTimeout(2500)
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)
  const before = await drawing(page)

  expect(await agentSends(page, 'discard')).toBe(`refused: The person began this take, so a program does not discard it. ${theirs}`)
  expect(await agentSends(page, 'start')).toMatch(new RegExp(`^refused: A take of \\d+(\\.\\d)? s that the person began is held, and a start would throw it away\\. ${theirs.replaceAll('.', '\\.')}$`))
  expect(await agentSendsList(page, leaveAndComeBack)).toEqual([LEAVING_REFUSED, LEAVING_REFUSED])
  await expect(tab(page, RECORD)).toHaveAttribute('aria-selected', 'true')
  expect((await take(page))?.state).toBe('held')
  await expect.poll(() => reads(page)).toEqual(HELD)
  await page.screenshot({ path: test.info().outputPath('persons-take-kept.png') })

  // Play still plays it, by the person's press and by a program's word; no answer offers the word discard.
  await corner(page).getByRole('button', { name: PLAY }).click()
  expect((await take(page))?.state).toBe('playing')
  expect(await agentSends(page, 'stop')).toMatch(/^Stopped the replay: the take of \d+(\.\d)? s is held\. Send "play" to show it again\.$/)
  expect(await agentSends(page, 'play')).toMatch(/^Playing the take of /)
  await expect.poll(async () => (await take(page))?.state, { timeout: 8000 }).toBe('held')
  expect(await drawing(page)).toEqual(before)

  // Their own press on Basic forgets the take, as before.
  await tab(page, 'Basic').click()
  await expect(corner(page)).toHaveCount(0)
  expect(await take(page)).toBeNull()
  expect(errors).toEqual([])
})

test('a program shows one phase and lays the camera at a whole pose while it records: the tab stays in Basic, and the replay shows both at their moments', async ({ page }) => {
  test.setTimeout(90_000)
  const errors = await openApp(page, 'app=basic&sample=ticket-in-three-phases&mode=2d&shell=lean')
  await viewAtRest(page)
  const looks = () =>
    page.evaluate(() => {
      const ui = window.__app.useUI.getState()
      return { phase: ui.phaseAt as string | null, mode: ui.viewMode as string, interface: ui.appMode as string, presenting: ui.presenting as boolean }
    })
  const camera = () => page.evaluate(() => window.__app.bridge.camera.getPose() as { position: number[]; target: number[]; projection: string; zoom: number })
  const [, second] = await page.evaluate(() => (window.__app.useDoc.getState().doc.phases as Array<{ id: string }>).map((phase) => phase.id))
  // A pose that the app itself stands at in 3D, read as an agent reads it, and the flat view again before the take.
  expect(await agentSendsList(page, [{ type: 'view', mode: '3d', preset: 'iso' }])).toEqual(['done'])
  await viewAtRest(page)
  const pose = await camera()
  expect(await agentSendsList(page, [{ type: 'view', mode: '2d' }])).toEqual(['done'])
  await viewAtRest(page)
  const flat = await camera()
  const before = await drawing(page)
  expect(await looks()).toEqual({ phase: null, mode: '2d', interface: 'basic', presenting: false })

  expect(await agentSends(page, 'start')).toBe('Recording. Send "stop" to end the take.')
  await page.waitForTimeout(600)
  expect(await agentSendsList(page, [{ type: 'view', phase: second }])).toEqual(['done'])
  expect(await looks()).toEqual({ phase: second, mode: '2d', interface: 'basic', presenting: false })
  await page.waitForTimeout(600)
  expect(await agentSendsList(page, [{ type: 'view', pose }])).toEqual(['done'])
  await viewAtRest(page)
  const laid = await camera()
  for (const at of [0, 1, 2]) expect(Math.abs(laid.position[at] - pose.position[at])).toBeLessThan(1)
  expect(await looks()).toEqual({ phase: second, mode: '3d', interface: 'basic', presenting: false })
  await page.screenshot({ path: test.info().outputPath('agent-phase-and-pose.png') })

  // A pose with a number past what a camera keeps, and a phase that is not there: each is dropped whole and nothing moves.
  expect((await agentSendsList(page, [{ type: 'view', pose: { ...pose, zoom: 1e9 } }]))[0]).toMatch(/^dropped: "pose\.zoom" must be a number from /)
  expect(await agentSendsList(page, [{ type: 'view', phase: 'p_none_such' }])).toEqual(['dropped: the phase "p_none_such" is not there'])
  expect((await camera()).position).toEqual(laid.position)
  await page.waitForTimeout(600)
  expect(await agentSends(page, 'stop')).toMatch(/^Stopped: a take of /)
  await expect(tab(page, RECORD)).toHaveAttribute('aria-selected', 'true')

  // Every phase and the flat view again, under the held take; then the replay shows the phase and the pose as they came.
  expect(await agentSendsList(page, [{ type: 'view', phase: null }, { type: 'view', pose: flat }])).toEqual(['done', 'done'])
  await viewAtRest(page)
  expect(await looks()).toEqual({ phase: null, mode: '2d', interface: 'basic', presenting: false })
  expect(await agentSends(page, 'play')).toMatch(/^Playing the take of/)
  await page.waitForFunction((id) => window.__app.useUI.getState().phaseAt === id && window.__app.useUI.getState().viewMode === '2d', second, { timeout: 10_000 })
  await page.waitForFunction((id) => window.__app.useUI.getState().phaseAt === id && window.__app.useUI.getState().viewMode === '3d', second, { timeout: 10_000 })
  await expect.poll(async () => (await take(page))?.state, { timeout: 15_000 }).toBe('held')
  expect(await looks()).toEqual({ phase: null, mode: '2d', interface: 'basic', presenting: false })
  expect(await drawing(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('a take that the person begins by their own presses while a list of poses is on its way is held: the poses are done, and the list’s last action, leaving Basic, is refused', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  const poses = [0, 1, 2, 3].map((step) => ({ type: 'view', pose: { position: [20 * step, 500, 10 * step], target: [20 * step, 0, 10 * step], projection: 'orthographic', zoom: 1 + step * 0.2 } }))
  const listSaid = () => page.evaluate(() => (window as unknown as { listSaid?: string[] }).listSaid ?? null)
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).waitFor()

  // The list is taken up while no take is in hand, and is on its way while the person presses Record and Stop.
  await page.evaluate(
    (list) => {
      const kept = window as unknown as { listSaid?: string[] }
      void window.__app.remote.applyAndTell(list).then((said: Array<{ did: string }>) => (kept.listSaid = said.map((one) => one.did)))
    },
    [...poses, { type: 'factory', mode: 'factory' }],
  )
  await corner(page).getByRole('button', { name: RECORD }).click()
  await page.waitForTimeout(500)
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)
  expect(await listSaid()).toBeNull()

  await expect.poll(listSaid, { timeout: 20_000 }).toEqual(['done', 'done', 'done', 'done', LEAVING_REFUSED])
  await expect(tab(page, RECORD)).toHaveAttribute('aria-selected', 'true')
  expect((await take(page))?.state).toBe('held')
  await expect.poll(() => reads(page)).toEqual(HELD)
  await page.screenshot({ path: test.info().outputPath('take-in-mid-list-kept.png') })
  expect(errors).toEqual([])
})
