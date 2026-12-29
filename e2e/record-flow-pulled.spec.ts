import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { DISCARD, PAUSE, PLAY, RECORD, RECORD_CORNER, STOP } from '../src/ui/record/recordWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * A recording with a data flow is played back and its track is pulled by a real pointer, at 1280 x 720: the
 * stage then holds the packets of the moment pulled to, back and forward, and run on those packets travel on.
 * The packets and the time since the press are noted at every frame while the take is recorded, and what the
 * stage holds after a pull is held against the noted frames near that moment: a recording is stepped by the
 * frames of the browser, so the bounds are wide; the exact ids and places are held by the rows of
 * src/record/takeFlowPulled.test.ts. A second case types a blank into a text field of the side panel in mid
 * playback: the playback runs on.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const track = (page: Page) => corner(page).getByRole('slider')
/** The buttons of the corner as they read, the time left out. */
const reads = async (page: Page) => (await corner(page).getByRole('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))
/** The moment of the take that the playback is at, in milliseconds, as the track says it. */
const moment = async (page: Page) => Number(await track(page).getAttribute('aria-valuenow'))
/** Play and Pause of the data flow, on its bar. */
const playOfFlow = (page: Page) => page.locator('[data-testid="flow-bar"] button[aria-keyshortcuts="Space"]')

/** What the corner reads while a take is held after Stop: Close too, where the app's server keeps the take. */
let HELD: string[] = []
test.beforeEach(async ({ request }) => void (HELD = await heldAfterStop(request)))
// No case leaves a kept take behind.
test.afterEach(({ page }) => forgetKeptTakes(page))

/** A packet on the stage: its id, its connector and how far along it lies, from 0 to 1. */
interface Packet {
  id: number
  edge: string
  t: number
}
/** The packets of one frame of the recording, with the milliseconds since the press. */
type Noted = [ms: number, packets: Packet[]]
type Kept = { flowNoted: Noted[]; flowWatch: number }

const onStage = (page: Page): Promise<Packet[]> =>
  page.evaluate(() => window.__app.sim.flowEngine.packets.map((packet: { id: number; edgeId: string; t: number }) => ({ id: packet.id, edge: packet.edgeId, t: packet.t })))

/** Notes the packets of the stage at every frame from now on, with the time since now, until `notedFlow` reads them. */
const noteFlow = (page: Page) =>
  page.evaluate(() => {
    const kept = window as unknown as Kept
    const began = performance.now()
    kept.flowNoted = []
    const look = (): void => {
      const packets = window.__app.sim.flowEngine.packets.map((packet: { id: number; edgeId: string; t: number }) => ({ id: packet.id, edge: packet.edgeId, t: packet.t }))
      kept.flowNoted.push([performance.now() - began, packets])
      kept.flowWatch = requestAnimationFrame(look)
    }
    look()
  })

const notedFlow = (page: Page) =>
  page.evaluate(() => {
    const kept = window as unknown as Kept
    cancelAnimationFrame(kept.flowWatch)
    return kept.flowNoted
  })

/** The longest that a frame of the recording may take: past it the clock of the stage bounds the frame and the flow falls behind the take. */
const FRAME_MOST_MS = 100
/** The length of the take, and how far into it the frames must have come in time: past the moment pulled forward to. */
const TAKE_MS = 5000
const IN_TIME_UNTIL_MS = 3000

/** Records a take of about five seconds with the flow played after the press, held after Stop, and says what was noted. */
async function takeWithFlow(page: Page): Promise<Noted[]> {
  await corner(page).getByRole('button', { name: RECORD }).click()
  await noteFlow(page)
  await playOfFlow(page).click()
  await page.waitForFunction((ms) => ((window as unknown as Kept).flowNoted.slice(-1)[0]?.[0] ?? 0) >= ms, TAKE_MS)
  await corner(page).getByRole('button', { name: new RegExp(`^${STOP}`) }).click()
  const noted = await notedFlow(page)
  await expect.poll(() => reads(page)).toEqual(HELD)
  return noted
}

/** Whether every frame of the recording came in time up to the moments that the case pulls to. */
function inTime(noted: Noted[]): boolean {
  return noted.every(([ms], at) => at === 0 || ms > IN_TIME_UNTIL_MS || ms - noted[at - 1][0] <= FRAME_MOST_MS)
}

const nearest = (noted: Noted[], ms: number): Noted => noted.reduce((best, one) => (Math.abs(one[0] - ms) < Math.abs(best[0] - ms) ? one : best))
const within = (noted: Noted[], ms: number, span: number): Noted[] => noted.filter((one) => Math.abs(one[0] - ms) <= span)

/** A press of the real pointer on the track at `share` of its width; says the moment that the track then reads. */
async function pullTo(page: Page, share: number): Promise<number> {
  const box = await track(page).boundingBox()
  if (!box) throw new Error('the track is not on the page')
  await page.mouse.move(box.x + box.width * share, box.y + box.height / 2, { steps: 3 })
  await page.mouse.down()
  await page.mouse.up()
  return moment(page)
}

/**
 * The stage holds the packets of the moment `ms` of the take as noted: as many as the noted frame nearest it
 * holds, or one more or fewer; each one a packet that a frame within two tenths of a second noted, within a
 * fifth of its connector of where the nearest such frame noted it; and every packet that all the frames within
 * a tenth of a second hold.
 */
async function expectThePacketsOf(page: Page, noted: Noted[], ms: number): Promise<Packet[]> {
  const near = within(noted, ms, 200)
  const notedNear = (packet: Packet): boolean => near.some(([, packets]) => packets.some((one) => one.id === packet.id && one.edge === packet.edge))
  // The track says the moment before the stage is drawn at it: until then the stage holds the packets of where the playback stood.
  await expect.poll(async () => (await onStage(page)).some(notedNear), { message: `packets of the moment on the stage after a pull to ${ms} ms` }).toBe(true)
  const laid = await onStage(page)
  expect(Math.abs(laid.length - nearest(noted, ms)[1].length), `the count at ${ms} ms`).toBeLessThanOrEqual(1)
  for (const packet of laid) {
    const frames = near.filter(([, packets]) => packets.some((one) => one.id === packet.id && one.edge === packet.edge))
    expect(frames.length, `packet ${packet.id} on ${packet.edge} was noted near ${ms} ms`).toBeGreaterThan(0)
    const was = nearest(frames, ms)[1].find((one) => one.id === packet.id)
    expect(Math.abs(packet.t - (was?.t ?? Number.NaN)), `the place of packet ${packet.id} at ${ms} ms`).toBeLessThanOrEqual(0.2)
  }
  const close = within(noted, ms, 100)
  const throughout = close[0][1].filter((packet) => close.every(([, packets]) => packets.some((one) => one.id === packet.id && one.edge === packet.edge)))
  for (const packet of throughout) expect(laid.map((one) => one.id), `packet ${packet.id} is on the stage at ${ms} ms`).toContain(packet.id)
  return laid
}

test('a playback that is pulled back and forward holds the packets of that moment on the stage, and run on by Space they travel on', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d&shell=lean')
  await viewAtRest(page)
  // Every shape that sends sends six packets a second, so that some are on their way at every moment.
  await page.evaluate(() =>
    window.__app.useDoc.getState().apply((draft: { nodes: Record<string, { sim?: object }> }) => {
      for (const node of Object.values(draft.nodes)) node.sim = { role: 'auto', delay: 0.3, routing: 'random', ...node.sim, rate: 6 }
    }),
  )
  await page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name: RECORD, exact: true }).click()

  // A recording whose frames fell behind is made anew: the flow of such a take is not the flow that was noted.
  let noted = await takeWithFlow(page)
  let anew = 0
  for (; !inTime(noted) && anew < 2; anew += 1) {
    await corner(page).getByRole('button', { name: DISCARD }).click()
    await page.evaluate(() => window.__app.sim.useSim.getState().stop())
    noted = await takeWithFlow(page)
  }
  test.info().annotations.push({ type: 'recorded anew', description: String(anew) })
  expect(inTime(noted), 'a frame of the recording took longer than a tenth of a second, three times: the machine is loaded').toBe(true)
  // Near one second the take as noted holds five packets.
  const five = noted.filter(([ms, packets]) => ms > 700 && ms < 1500 && packets.length === 5)
  expect(five.length, 'frames near one second that hold five packets').toBeGreaterThan(0)
  const back = nearest(five, 1000)[0]

  await corner(page).getByRole('button', { name: PLAY }).click()
  await expect.poll(() => moment(page)).toBeGreaterThan(IN_TIME_UNTIL_MS)
  await corner(page).getByRole('button', { name: PAUSE }).click()
  await expect.poll(() => reads(page)).toEqual([STOP, PLAY, DISCARD])

  // Back, by the pointer on the track. The moment is what the track says after the pull.
  const pulledBack = await pullTo(page, back / TAKE_MS)
  expect(Math.abs(pulledBack - back)).toBeLessThan(300)
  await expectThePacketsOf(page, noted, pulledBack)

  // Forward.
  const pulledOn = await pullTo(page, 0.5)
  expect(pulledOn).toBeGreaterThan(pulledBack + 1000)
  const laid = await expectThePacketsOf(page, noted, pulledOn)

  // Run on by Space: at the first frame at which a packet has moved, a packet of that lay travels on.
  await page.keyboard.press('Space')
  const moved = await page.evaluate(async (before: Packet[]) => {
    const now = (): Packet[] => window.__app.sim.flowEngine.packets.map((packet: { id: number; edgeId: string; t: number }) => ({ id: packet.id, edge: packet.edgeId, t: packet.t }))
    const said = (packets: Packet[]): string => packets.map((packet) => `${packet.id}@${packet.edge}:${packet.t}`).join(' ')
    while (said(now()) === said(before)) await new Promise((next) => requestAnimationFrame(next))
    return now()
  }, laid)
  expect(await reads(page)).toEqual([STOP, PAUSE, DISCARD])
  const on = moved.filter((packet) => laid.some((one) => one.id === packet.id && one.edge === packet.edge && packet.t > one.t))
  expect(on.length, 'packets of the lay that are further along their connector').toBeGreaterThan(0)

  await page.keyboard.press('Escape')
  await expect.poll(() => reads(page)).toEqual(HELD)
  expect(errors).toEqual([])
})

test('Space in a text field of the side panel in mid playback types a blank and the playback runs on; after Escape the drawing is the person’s', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
  await viewAtRest(page)
  const shape = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes)[0])
  const at = await shapeOnPage(page, shape)
  await page.mouse.click(at.x, at.y)
  // The field of the side panel that holds the text of the selected shape, by the words that it shows while it is empty.
  const field = page.getByPlaceholder('Text shown on the shape', { exact: true })
  await expect(field).toBeVisible()
  await page.getByRole('radiogroup', { name: 'Interface', exact: true }).getByRole('radio', { name: RECORD, exact: true }).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(/0:0[3-9]$/, { timeout: 15_000 })
  await corner(page).getByRole('button', { name: new RegExp(`^${STOP}`) }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)
  const person = () =>
    page.evaluate(() => {
      const { doc, past, dirty } = window.__app.useDoc.getState()
      const kept = window as unknown as { mine?: unknown; top?: unknown }
      kept.mine ??= doc
      kept.top ??= past[past.length - 1]
      return { itself: kept.mine === doc, steps: past.length, topItself: kept.top === past[past.length - 1], dirty }
    })
  const before = await person()

  await corner(page).getByRole('button', { name: PLAY }).click()
  await expect.poll(() => reads(page)).toEqual([STOP, PAUSE, DISCARD])
  // The keyboard goes into the field by focus: a press of the pointer would end the playback.
  await field.focus()
  const held = await field.inputValue()
  const stood = await moment(page)
  await page.keyboard.press('Space')
  await expect.poll(() => field.inputValue()).toHaveLength(held.length + 1)
  expect((await field.inputValue()).split(' ').join('')).toBe(held.split(' ').join(''))
  await expect.poll(() => moment(page)).toBeGreaterThan(stood)
  expect(await reads(page)).toEqual([STOP, PAUSE, DISCARD])

  await page.keyboard.press('Escape')
  await expect.poll(() => reads(page)).toEqual(HELD)
  expect(await person()).toEqual(before)
  expect(errors).toEqual([])
})
