import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { CANCEL, RECORD, RECORD_CORNER, SAVE, SAVING_STOPPED, STOP } from '../src/ui/record/recordWords.ts'
import { openApp, shapeOnPage, stageCentre, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * Save…, in the corner of Record, by a real pointer at 1280 x 720: the Export window opens on The recording
 * with MP4 lit, and its button makes a take of a dragged shape and a zoom into a film that the browser
 * downloads. The file begins as an MP4 begins, holds one video track of H.264 and no sound, and is as long as
 * the take; after it the window is gone and the drawing is the very object of before, with its steps of Undo,
 * its mark, the view and what the browser keeps. Escape in the middle ends the saving with no file and leaves
 * the window, and so does a key in the moment after the press, before the film's first picture: it stops the
 * saving and does nothing else. Where the browser of the run has no encoder for MP4, the case holds that another
 * kind is lit and what the row of MP4 says. (The other kinds and the sizes: record-kinds.spec.ts.)
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BASIC = 'app=basic&sample=tiny&mode=2d&shell=lean'
const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
/** The corner as it stands in the page, under the Export window too. */
const cornerInPage = (page: Page) => page.locator('.record-corner')
const exportWindow = (page: Page) => page.getByRole('dialog', { name: 'Export', exact: true })
/** The button of the window that makes the film. */
const exportButton = (page: Page) => exportWindow(page).getByRole('button', { name: /^Export / })
/** The kind of film that is lit in the window. */
const lit = (page: Page) => exportWindow(page).getByRole('option', { selected: true })

/** Save… of the corner: the Export window stands on The recording. */
async function openOnTake(page: Page): Promise<void> {
  await corner(page).getByRole('button', { name: SAVE }).click()
  await expect(exportWindow(page).getByRole('radio', { name: 'The recording', exact: true })).toBeChecked()
}
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name, exact: true })
/** The buttons of the corner as they read, the time left out. */
const reads = async (page: Page) => (await cornerInPage(page).locator('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))
/** What the corner reads while a take is held after Stop: Close too, where the app's server keeps the take. */
let HELD: string[] = []
test.beforeEach(async ({ request }) => void (HELD = await heldAfterStop(request)))
// No case leaves a kept take behind.
test.afterEach(({ page }) => forgetKeptTakes(page))

/** Where the stage has the first shape of the drawing, and how far the camera is zoomed in. */
const seen = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, bridge } = window.__app
    const { nodes } = useDoc.getState().doc
    const { x, z } = nodes[Object.keys(nodes)[0]].position
    return { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, zoom: Math.round(bridge.camera.getZoomPercent()) }
  })

/** Everything of the person that a saving leaves as it was, as one text; the drawing itself is kept in the page to be held by its identity. */
const person = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    const { doc, past, future, dirty, inGesture } = useDoc.getState()
    const { viewMode, projection, selection, exporting } = useUI.getState()
    // (Not under the name `top`: that is the window's own, and takes no other value.)
    const kept = window as unknown as { mine?: unknown; lastStep?: unknown }
    kept.mine ??= doc
    kept.lastStep ??= past[past.length - 1]
    const pose = bridge.camera.getPose()
    const round = (numbers: number[]) => numbers.map((value) => Math.round(value * 1000) / 1000)
    const canvas = document.querySelector('canvas')!
    return JSON.stringify({
      itself: kept.mine === doc,
      steps: past.length,
      stepItself: kept.lastStep === past[past.length - 1],
      redo: future.length,
      dirty,
      held: inGesture(),
      look: [viewMode, projection, exporting],
      selection,
      pose: [round(pose.position), round(pose.target), pose.projection, Math.round(pose.zoom * 1000) / 1000],
      canvas: [canvas.width, canvas.height],
      kept: Object.keys(localStorage)
        .sort()
        .map((key) => [key, localStorage.getItem(key)]),
    })
  })

/**
 * Record is on, a take of a dragged shape and a zoom is made and stopped after `rest` milliseconds more. Answers
 * how long the take is, in milliseconds, to a few.
 */
async function take(page: Page, rest = 900): Promise<number> {
  await tab(page, RECORD).click()
  const atPress = await seen(page)
  await corner(page).getByRole('button', { name: RECORD }).click()
  const began = Date.now()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  const from = await shapeOnPage(page, await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes)[0]))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 60, from.y + 30, { steps: 4 })
  await page.mouse.move(from.x + 120, from.y + 60, { steps: 4 })
  await page.mouse.up()
  expect([(await seen(page)).x, (await seen(page)).z]).not.toEqual([atPress.x, atPress.z])
  await page.waitForTimeout(600)
  const centre = await stageCentre(page)
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.wheel(0, -600)
  await viewAtRest(page)
  await page.waitForTimeout(rest)
  await corner(page).getByRole('button', { name: STOP }).click()
  const length = Date.now() - began
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
  return length
}

/** The number of `bytes` at `at`, four bytes long, the high byte first. */
const four = (bytes: Buffer, at: number): number => bytes.readUInt32BE(at)

/** How long the film says it is, in milliseconds: the box of the film's head holds a count and how many of it are a second. */
function filmLength(bytes: Buffer): number {
  const head = bytes.indexOf('mvhd', 0, 'latin1')
  expect(head).toBeGreaterThan(0)
  const wide = bytes[head + 4] === 1
  const scale = four(bytes, head + (wide ? 24 : 16))
  const count = wide ? Number(bytes.readBigUInt64BE(head + 28)) : four(bytes, head + 20)
  return (count / scale) * 1000
}

/** How often the name of a box stands in the file. */
const boxes = (bytes: Buffer, name: string): number => bytes.toString('latin1').split(name).length - 1

test('Save opens the Export window on The recording with MP4 lit, and its button makes the take into an MP4 that the browser downloads: one track of H.264, no sound, as long as the take; the window closes, and the drawing, Undo and the view are as before', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  const writes = await page.evaluate(async () => {
    if (typeof VideoEncoder === 'undefined') return false
    const { supported } = await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width: 1280, height: 720, bitrate: 4_000_000, framerate: 30 })
    return supported === true
  })
  const length = await take(page)
  const before = await person(page)
  expect(JSON.parse(before)).toMatchObject({ itself: true, steps: 1, stepItself: true, dirty: true, held: false, look: ['2d', expect.any(String), false] })
  const name = await page.evaluate(() => window.__app.useDoc.getState().doc.name)

  await openOnTake(page)
  if (!writes) {
    // This browser has no encoder for MP4: the window lights the first kind that it does write, and the row of MP4 says so.
    await expect(lit(page)).toHaveAttribute('data-format', 'gif')
    await expect(exportWindow(page).locator('[data-format="mp4"]')).toContainText('Not available in this browser')
    return
  }

  await expect(lit(page)).toHaveAttribute('data-format', 'mp4')
  await expect(exportButton(page)).toHaveText(/^Export MP4/)
  const coming = page.waitForEvent('download')
  await exportButton(page).click()
  const download = await coming
  expect(download.suggestedFilename()).toBe(`${name}.mp4`)
  const bytes = readFileSync(await download.path())
  expect(bytes.subarray(0, 12).toString('latin1')).toMatch(/^.{4}ftyp/s)
  expect([boxes(bytes, 'trak'), boxes(bytes, 'avc1') > 0, boxes(bytes, 'soun'), boxes(bytes, 'mp4a')]).toEqual([1, true, 0, 0])
  const film = filmLength(bytes)
  expect(Math.abs(film - length)).toBeLessThan(length / 10)

  // The film is handed over: the window is gone, the corner is as after Stop, and everything of the person is as before.
  await expect(exportWindow(page)).toBeHidden()
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
  const after = await person(page)
  expect(after).toBe(before)
  // Undo is theirs: it takes the drag back.
  const dragged = await seen(page)
  await page.locator('canvas').first().focus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await seen(page)).x).not.toBe(dragged.x)
  expect(errors).toEqual([])

  // The film itself, for a look at it, where the run names a folder for it.
  const look = process.env.RECORD_SAVE_LOOK
  if (look) {
    copyFileSync(await download.path(), join(look, 'take.mp4'))
    writeFileSync(join(look, 'said.json'), JSON.stringify({ writes, name: download.suggestedFilename(), bytes: bytes.length, takeMs: length, filmMs: Math.round(film), after: JSON.parse(after) }, null, 1))
  }
})

test('Escape in the middle of a saving ends it: no file, the drawing is the person’s again at once, the app says that nothing was saved, and the window still stands', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  test.skip(await page.evaluate(() => typeof VideoEncoder === 'undefined'), 'this browser has no encoder: the first case holds the sentence')
  // A take of some seconds: its film is still being made when the key comes.
  await take(page, 6000)
  const before = await person(page)
  let files = 0
  page.on('download', () => void (files += 1))

  await openOnTake(page)
  await exportButton(page).click()
  // While the film is made the window says how far it is, on the bar of every export, and the corner holds one
  // button, Cancel, and no number. The first pictures are kept: the drawing is on its loan and the stage draws
  // as for a picture. (Which state of the take stands there is not asked: from the end of the drag on it is
  // the very object of the person.)
  await expect(exportWindow(page).getByRole('progressbar')).toHaveAttribute('aria-valuenow', /^[1-9]/)
  await expect(cornerInPage(page)).toHaveText(CANCEL)
  expect(JSON.parse(await person(page))).toMatchObject({ held: true, look: ['2d', expect.any(String), true] })
  await page.keyboard.press('Escape')
  await expect.poll(() => reads(page)).toEqual(HELD)
  // The key was spent on the saving: the window stands, with its choices again.
  await expect(exportButton(page)).toBeEnabled()
  expect(await person(page)).toBe(before)
  await expect(page.getByText(SAVING_STOPPED).first()).toBeVisible()
  await page.waitForTimeout(1500)
  expect(files).toBe(0)
  await viewAtRest(page)
  expect(await person(page)).toBe(before)

  // The take is still in hand: a second saving runs to its end.
  const coming = page.waitForEvent('download')
  await exportButton(page).click()
  expect((await coming).suggestedFilename()).toMatch(/\.mp4$/)
  await expect(exportWindow(page)).toBeHidden()
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
  expect(await person(page)).toBe(before)
  expect(errors).toEqual([])
})

/** From now on the page notes whether a capture took the stage. */
const watchTheStage = (page: Page) =>
  page.evaluate(() => {
    const kept = window as unknown as { tookStage?: boolean }
    kept.tookStage = false
    window.__app.useUI.subscribe((ui: { exporting: boolean }) => void (ui.exporting && (kept.tookStage = true)))
  })

for (const [what, key] of [
  ['Escape', 'Escape'],
  ['The chord of Undo', 'ControlOrMeta+z'],
] as const) {
  test(`${what} in the moment after the press on the button of the window stops the saving before its first picture: no file, the drawing and Undo are as before, and the next chord is the person’s`, async ({ page }) => {
    const errors = await openApp(page, BASIC)
    await viewAtRest(page)
    test.skip(await page.evaluate(() => typeof VideoEncoder === 'undefined'), 'this browser has no encoder: the first case holds the sentence')
    await take(page)
    const before = await person(page)
    let files = 0
    page.on('download', () => void (files += 1))
    await watchTheStage(page)

    // The press and the key by the mouse and the keyboard of the browser, with nothing between them.
    await openOnTake(page)
    const save = (await exportButton(page).boundingBox())!
    await page.mouse.click(save.x + save.width / 2, save.y + save.height / 2)
    await page.keyboard.press(key)
    await expect(page.getByText(SAVING_STOPPED).first()).toBeVisible()
    await expect.poll(() => reads(page)).toEqual(HELD)
    expect(await person(page)).toBe(before)
    // The key came before the film took the stage: no state of the take ever stood there.
    expect(await page.evaluate(() => (window as unknown as { tookStage?: boolean }).tookStage)).toBe(false)
    await page.waitForTimeout(1500)
    expect([files, await person(page)]).toEqual([0, before])

    // The window stood through it. Closed, Undo is the person's: the next chord takes the drag back.
    await exportWindow(page).getByRole('button', { name: /^Cancel/ }).click()
    await expect(exportWindow(page)).toBeHidden()
    const dragged = await seen(page)
    await page.locator('canvas').first().focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await seen(page)).x).not.toBe(dragged.x)
    expect(errors).toEqual([])
  })
}
