import { copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PLAY, RECORD, RECORD_CORNER, SAVE, STOP } from '../src/ui/record/recordWords.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * Record keeps the data flow, by a real pointer at 1280 x 720. A person records while the flow plays, pauses the
 * flow on its bar, plays it on and stops the take. Play of the take then shows the flow of the take on the
 * stage: packets that move while the take says playing, the same packets standing while it says paused, and
 * moving again after it, for about as long as each lasted. After the replay, and after the take is saved as a
 * film, the flow of the person is as it was before: paused, at its own time, its packets where they were.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BASIC = 'app=basic&sample=tiny&mode=2d&shell=lean'
const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name, exact: true })
/** Save… of the corner opens the Export window on the take, MP4 lit; its button makes the film, and the window closes when the file is handed over. */
async function savedFilm(page: Page) {
  const coming = page.waitForEvent('download')
  await corner(page).getByRole('button', { name: SAVE }).click()
  const exportWindow = page.getByRole('dialog', { name: 'Export', exact: true })
  await exportWindow.getByRole('button', { name: 'Export MP4' }).click()
  const download = await coming
  await expect(exportWindow).toBeHidden()
  return download
}

const reads = async (page: Page) => (await corner(page).getByRole('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))
/** What the corner reads while a take is held after Stop: Close too, where the app's server keeps the take. */
let HELD: string[] = []
test.beforeEach(async ({ request }) => void (HELD = await heldAfterStop(request)))
// No case leaves a kept take behind.
test.afterEach(({ page }) => forgetKeptTakes(page))
/** Play and Pause of the data flow, on its bar. */
const playOfFlow = (page: Page) => page.locator('[data-testid="flow-bar"] button[aria-keyshortcuts="Space"]')

/** The flow of the person: whether it plays, and its run as the simulation hands it out, as one text. */
const flowOfPerson = (page: Page) =>
  page.evaluate(() => {
    const { useSim, snapshotFlow } = window.__app.sim
    const { flights, waits, emitters, numbers } = snapshotFlow()
    return JSON.stringify({ playing: useSim.getState().playing, flights, waits, emitters, numbers })
  })

/** What the stage showed of the flow at one frame: when, whether a take was on it, whether the flow played, and each packet with its place. */
type Seen = [ms: number, taken: boolean, playing: boolean, packets: string]

/** Looks at the flow of the stage at every frame from now on, until `seenOfFlow` reads it. */
const watchFlow = (page: Page) =>
  page.evaluate(() => {
    const { sim, useUI } = window.__app
    const kept = window as unknown as { flowSeen: Seen[]; flowWatch: number }
    kept.flowSeen = []
    const look = (): void => {
      const packets = sim.flowEngine.packets.map((packet: { id: number; edgeId: string; t: number }) => `${packet.id}@${packet.edgeId}:${packet.t.toFixed(4)}`)
      kept.flowSeen.push([performance.now(), useUI.getState().exporting, sim.useSim.getState().playing, packets.join(' ')])
      kept.flowWatch = requestAnimationFrame(look)
    }
    look()
  })

const seenOfFlow = (page: Page) =>
  page.evaluate(() => {
    const kept = window as unknown as { flowSeen: Seen[]; flowWatch: number }
    cancelAnimationFrame(kept.flowWatch)
    return kept.flowSeen
  })

/** The frames in stretches of playing and not playing, in their order. */
function stretches(frames: Seen[]): Array<{ playing: boolean; ms: number; frames: Seen[] }> {
  const all: Array<{ playing: boolean; ms: number; frames: Seen[] }> = []
  for (const frame of frames) {
    const last = all[all.length - 1]
    if (last && last.playing === frame[2]) last.frames.push(frame)
    else all.push({ playing: frame[2], ms: 0, frames: [frame] })
  }
  for (const stretch of all) stretch.ms = stretch.frames[stretch.frames.length - 1][0] - stretch.frames[0][0]
  return all
}

/** How many different pictures of the packets a stretch of frames holds. */
const pictures = (frames: Seen[]): number => new Set(frames.map((frame) => frame[3])).size

test('a take keeps the data flow: Play of the take shows the packets moving, standing while the flow was paused and moving again; after the replay and after Save the flow of the person is as before', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  // Every shape that sends sends six packets a second, so that some are on their way at every moment.
  await page.evaluate(() =>
    window.__app.useDoc.getState().apply((draft: { nodes: Record<string, { sim?: object }> }) => {
      for (const node of Object.values(draft.nodes)) node.sim = { role: 'auto', delay: 0.3, routing: 'random', ...node.sim, rate: 6 }
    }),
  )
  await tab(page, RECORD).click()
  await playOfFlow(page).click()
  await page.waitForFunction(() => window.__app.sim.flowEngine.packets.length > 2)

  // The take: the flow plays at the press, is paused after a while, played on, and the take is stopped.
  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  const began = Date.now()
  await page.waitForTimeout(900)
  await playOfFlow(page).click()
  const paused = Date.now() - began
  await page.waitForTimeout(1200)
  await playOfFlow(page).click()
  const played = Date.now() - began
  await page.waitForTimeout(900)
  await corner(page).getByRole('button', { name: STOP }).click()
  const length = Date.now() - began
  await expect.poll(() => reads(page)).toEqual(HELD)

  // The person goes on with their own flow and pauses it: that is what they must find again.
  await page.waitForTimeout(400)
  await playOfFlow(page).click()
  await viewAtRest(page)
  const before = await flowOfPerson(page)
  expect(JSON.parse(before)).toMatchObject({ playing: false })
  expect(JSON.parse(before).flights.length).toBeGreaterThan(0)

  await watchFlow(page)
  await corner(page).getByRole('button', { name: PLAY }).click()
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().exporting)).toBe(true)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().exporting), { timeout: length + 5000 }).toBe(false)
  const replay = stretches((await seenOfFlow(page)).filter((frame) => frame[1]))
  expect(
    replay.map((stretch) => stretch.playing),
    'the take says playing, paused, playing',
  ).toEqual([true, false, true])
  const [first, stood, last] = replay
  // Each lasted about as long as it did in the take.
  expect(Math.abs(first.ms - paused), `playing for ${first.ms} of ${paused} ms`).toBeLessThan(350)
  expect(Math.abs(stood.ms - (played - paused)), `paused for ${stood.ms} of ${played - paused} ms`).toBeLessThan(350)
  expect(Math.abs(last.ms - (length - played)), `playing on for ${last.ms} of ${length - played} ms`).toBeLessThan(350)
  // While the take says playing the packets move from frame to frame; while it says paused they stand, and there are some.
  expect(pictures(first.frames)).toBeGreaterThan(first.frames.length / 2)
  expect(pictures(last.frames)).toBeGreaterThan(last.frames.length / 2)
  expect([pictures(stood.frames.slice(1)), stood.frames[1][3] !== '']).toEqual([1, true])
  // They are no packets of the person's flow of now: that one stood, with other packets, all the while.
  expect(await flowOfPerson(page)).toBe(before)

  // Save: the film is made from the take, and the flow of the person is theirs after it too.
  const writes = await page.evaluate(async () => {
    if (typeof VideoEncoder === 'undefined') return false
    const { supported } = await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width: 1280, height: 720, bitrate: 4_000_000, framerate: 30 })
    return supported === true
  })
  if (writes) {
    const download = await savedFilm(page)
    await expect.poll(() => reads(page)).toEqual(HELD)
    await viewAtRest(page)
    expect(await flowOfPerson(page)).toBe(before)
    // The film itself, for a look at it, where the run names a folder for it: with the times of the pause and of the play after it.
    const look = process.env.RECORD_FLOW_LOOK
    if (look) {
      copyFileSync(await download.path(), join(look, 'take.mp4'))
      console.log(`said: paused at ${paused} ms, played on at ${played} ms, a take of ${length} ms`)
      // A second film of the same take, to hold beside the first.
      copyFileSync(await (await savedFilm(page)).path(), join(look, 'take-again.mp4'))
      await expect.poll(() => reads(page)).toEqual(HELD)
    }
  }
  expect(errors).toEqual([])
})
