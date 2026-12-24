import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { filmMeasured, headOfFilm, keptHeadAsText, notOfSlideKind } from '../src/export/testing/filmMeasured.ts'
import { RECORD, RECORD_CORNER, SAVE, STOP } from '../src/ui/record/recordWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * The MP4 that Save… of Record writes, by a real pointer at 1280 x 720, measured by its bytes in Node: H.264 in
 * the entry avc1, the profile Baseline, Main or High, 4:2:0 at eight bits, both sides even and as the Export
 * window said them, a head (moov), and as many whole pictures a second as the window said; it holds one picture
 * for each step of its table of times and is as long as the take. Where the browser of the run has no encoder
 * for MP4, the case holds that another kind is lit and what the row of MP4 says.
 *
 * RECORD_FOR_SLIDES_KEEP=src/export/testing/writtenFilmHead.kept.txt writes the head of the film there, as text:
 * the rows of src/export/recording.test.ts hold that text to the same measures where no browser runs.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BASIC = 'app=basic&sample=tiny&mode=2d&shell=lean'
const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const exportWindow = (page: Page) => page.getByRole('dialog', { name: 'Export', exact: true })
/** The button of the window that makes the film. */
const exportButton = (page: Page) => exportWindow(page).getByRole('button', { name: /^Export / })
/** The kind of film that is lit in the window. */
const lit = (page: Page) => exportWindow(page).getByRole('option', { selected: true })
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name, exact: true })
/** The buttons of the corner as they read, the time left out. */
const reads = async (page: Page) => (await page.locator('.record-corner button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))
/** What the corner reads while a take is held after Stop: Close too, where the app's server keeps the take. */
let HELD: string[] = []
test.beforeEach(async ({ request }) => void (HELD = await heldAfterStop(request)))
// No case leaves a kept take behind.
test.afterEach(({ page }) => forgetKeptTakes(page))

/** Record is on, a take of a dragged shape is made and stopped: about a second. Answers how long the take is, in milliseconds, to a few. */
async function take(page: Page): Promise<number> {
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  const began = Date.now()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  const from = await shapeOnPage(page, await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes)[0]))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 60, from.y + 30, { steps: 4 })
  await page.mouse.move(from.x + 120, from.y + 60, { steps: 4 })
  await page.mouse.up()
  await page.waitForTimeout(700)
  await corner(page).getByRole('button', { name: STOP }).click()
  const length = Date.now() - began
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
  return length
}

test('The MP4 that Save of Record writes measures as H.264 in the entry avc1, Baseline, Main or High, 4:2:0 at eight bits, with a head, the even sides and the whole pictures a second that the window said, and as long as the take; where this browser has no encoder for MP4, another kind is lit and the row of MP4 says so', async ({ page, browser }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  const writes = await page.evaluate(async () => {
    if (typeof VideoEncoder === 'undefined') return false
    const { supported } = await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width: 1280, height: 720, bitrate: 4_000_000, framerate: 30 })
    return supported === true
  })
  const length = await take(page)

  await corner(page).getByRole('button', { name: SAVE }).click()
  await expect(exportWindow(page).getByRole('radio', { name: 'The recording', exact: true })).toBeChecked()
  if (!writes) {
    // This browser has no encoder for MP4: the window lights the first kind that it does write, and the row of MP4 says so.
    await expect(lit(page)).toHaveAttribute('data-format', 'gif')
    await expect(exportWindow(page).locator('[data-format="mp4"]')).toContainText('Not available in this browser')
    return
  }

  await expect(lit(page)).toHaveAttribute('data-format', 'mp4')
  const said = ((await exportWindow(page).locator('[data-summary]').textContent()) ?? '').match(/(\d+) × (\d+), (\d+) frames a second$/)
  expect(said).not.toBeNull()
  const [width, height, rate] = said!.slice(1).map(Number)
  const coming = page.waitForEvent('download')
  await exportButton(page).click()
  const bytes = readFileSync(await (await coming).path())

  const film = filmMeasured(bytes)
  expect([film.said, notOfSlideKind(film)]).toEqual([[], []])
  expect(film).toMatchObject({ tracks: 1, soundTracks: 0, entrySides: { width, height }, rate: { pictures: rate, seconds: 1 } })
  // One picture for each step of the table of times, and together they are as long as the take.
  expect(film.pictures).toBe(film.stepRuns.reduce((sum, run) => sum + run.pictures, 0))
  expect(Math.abs((film.pictures / rate) * 1000 - length)).toBeLessThan(length / 10)
  expect(errors).toEqual([])

  const keep = process.env.RECORD_FOR_SLIDES_KEEP
  if (keep) writeFileSync(keep, keptHeadAsText({ browser: `${browser.browserType().name()} ${browser.version().split('.')[0]}`, width, height, pictures: film.pictures, head: headOfFilm(bytes) }))
})
