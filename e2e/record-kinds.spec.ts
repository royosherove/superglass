import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { CANCEL, DISCARD, PAUSE, PLAY, RECORD, RECORD_CORNER, SAVE, SAVING_STOPPED, STOP } from '../src/ui/record/recordWords.ts'
import { homeLoopCount, homeLoopSeenClear, markerOn, onPage, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * The kinds and the sizes of the film of a take, in the Export window on The recording, by a real pointer at
 * 1280 x 720. The entry stands on the switch only while a take is held. A GIF in Full HD is a GIF of 1920 x 1080
 * with fifteen pictures a second, as long as the take; a WebM as recorded has the shape of the canvas. The kind
 * and the size of a saving are lit in the next window. A take of more than a minute is refused as a GIF in a
 * sentence that names MP4, and MP4 stays lit. Cancel of the window, and the window closed in the middle, end a
 * film of each kind with no file and the drawing as before. With the tick Pointer a film holds a drawn arrow
 * where the pointer was over the canvas, read here from the pictures of two GIFs of one take. With the tick Grid
 * a film holds the lines of the grid of the drawing, read from two GIFs of one take as well. For a take in which a
 * shape was selected the same tick reads Handles: a film then holds the outline and the handles of that shape in
 * the pictures of the moments at which the take held it selected, and never what the person has selected. With
 * the tick Phase name, offered for a take in which a phase held the stage, a film holds the panel of a label in
 * the pictures in which the phase held. For a take in which commands were chosen and every phase was shown the
 * same tick reads Commands: a film then holds the panel in the pictures after a command was chosen, from a row
 * of the menu or from the list of commands. With the tick Hover, which stands first and is on until a person
 * turns it off, a film holds what resting the pointer did: the highlight of the shape or connector, dots that move
 * along the connectors of a shape, flat and in 3D, a loop that lit up, and the card. The cases of
 * the other ticks turn it off first. For a take in which the pointer rested on a shape, or a loop was picked, the
 * tick Handles is offered too: a film then holds the picked loop in the ink of a selection. For a take in the 3D
 * view in which several shapes were selected a film with the tick Handles holds the move arrows at the middle of
 * those shapes, turned as the view turned, and the one handle of their heights; one selected shape wears its move
 * arrows and the handle of its height beside it, at the corner that the view of each picture gives. And a film
 * with that tick holds the four connection dots round the shape that the pointer rested on and round the one
 * shape that was selected, in the pictures of those moments. For a take in which a loop lit up where the pointer
 * rested on its line, a film with the tick Hover holds that loop in the ink of the highlight and the dashed ring
 * round the shape that it starts from, in the pictures of that rest. Where the pointer rested on a shape or on a
 * connector until its card came on the canvas, a film with that tick holds that card as the app shows it, where
 * it stood and in the look in which the take was made, from when it came until it went, with the dots of its small map
 * where the live ones are that long after the card came; where the browser makes no
 * photograph of a card, the head of it beside the place of the pointer. Where the hand pointed at a neighbour in the
 * small map of that card, the film and Play show its tile lit and the marker over it. For a take in the 3D view a film with that tick draws the
 * wide frame round the sheet of the layer that was in hand, and round another from the picture on in which the
 * person took that one in hand; the flat view has no such frame.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BASIC = 'app=basic&sample=tiny&mode=2d&shell=lean'
const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
/** The corner as it stands in the page, under the Export window too. */
const cornerInPage = (page: Page) => page.locator('.record-corner')
const reads = async (page: Page) => (await cornerInPage(page).locator('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))
/** What the corner reads while a take is held after Stop: Close too, where the app's server keeps the take. */
let HELD: string[] = []
test.beforeEach(async ({ request }) => void (HELD = await heldAfterStop(request)))
// No case leaves a kept take behind.
test.afterEach(({ page }) => forgetKeptTakes(page))
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name, exact: true })
const exportWindow = (page: Page) => page.getByRole('dialog', { name: 'Export', exact: true })
const exportButton = (page: Page) => exportWindow(page).getByRole('button', { name: /^Export / })
const entry = (page: Page, name: string) => exportWindow(page).getByRole('radio', { name, exact: true })
const kind = (page: Page, format: string) => exportWindow(page).locator(`[role="option"][data-format="${format}"]`)
const lit = (page: Page) => exportWindow(page).getByRole('option', { selected: true })

/** The drawing, its steps of Undo, its mark and the view, as one text; the drawing itself is held by its identity. */
const person = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    const { doc, past, future, dirty, inGesture } = useDoc.getState()
    const { viewMode, projection, selection, exporting } = useUI.getState()
    const kept = window as unknown as { mine?: unknown }
    kept.mine ??= doc
    const pose = bridge.camera.getPose()
    const round = (numbers: number[]) => numbers.map((value) => Math.round(value * 1000) / 1000)
    const canvas = document.querySelector('canvas')!
    return JSON.stringify({ itself: kept.mine === doc, steps: past.length, redo: future.length, dirty, held: inGesture(), look: [viewMode, projection, exporting], selection, pose: [round(pose.position), round(pose.target)], canvas: [canvas.width, canvas.height] })
  })

/**
 * Record is on, and a take of a dragged shape is made and stopped after `rest` milliseconds more. Answers its
 * length in milliseconds, to a few. With `pressed` false the pointer goes the same way with no button down:
 * nothing is dragged and no shape is selected in the take.
 */
async function take(page: Page, rest = 700, pressed = true): Promise<number> {
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  const began = Date.now()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  const from = await shapeOnPage(page, await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes)[0]))
  await page.mouse.move(from.x, from.y)
  if (pressed) await page.mouse.down()
  await page.mouse.move(from.x + 60, from.y + 30, { steps: 4 })
  await page.mouse.move(from.x + 120, from.y + 60, { steps: 4 })
  if (pressed) await page.mouse.up()
  await page.waitForTimeout(rest)
  await corner(page).getByRole('button', { name: STOP }).click()
  const length = Date.now() - began
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
  return length
}

/** Save… of the corner: the Export window stands on The recording. */
async function openOnTake(page: Page): Promise<void> {
  await corner(page).getByRole('button', { name: SAVE }).click()
  await expect(entry(page, 'The recording')).toBeChecked()
}

/** The tick Hover of the window, and what stands under it. */
const HOVER_TICK = 'Hover'
const HOVER_SHOWS = 'Draws the highlight, card, notes and dots of what you pointed at.'
const hoverTick = (page: Page) => exportWindow(page).getByRole('switch', { name: HOVER_TICK, exact: true })

/** Turns off the tick Hover, which stands on until a person turns it off; the browser keeps that for the next film. */
async function hoverOff(page: Page): Promise<void> {
  await expect(hoverTick(page)).toBeChecked()
  await hoverTick(page).focus()
  await page.keyboard.press('Space')
  await expect(hoverTick(page)).not.toBeChecked()
}

/** A GIF as its blocks say it: the size of its screen, the count of its pictures and the sum of their delays in milliseconds. */
function gifSaid(bytes: Buffer): { width: number; height: number; pictures: number; ms: number } {
  expect(bytes.subarray(0, 6).toString('latin1')).toBe('GIF89a')
  const table = (flags: number): number => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0)
  let at = 13 + table(bytes[10])
  let pictures = 0
  let ms = 0
  const blocks = (): void => {
    while (bytes[at] !== 0) at += bytes[at] + 1
    at += 1
  }
  while (at < bytes.length && bytes[at] !== 0x3b) {
    if (bytes[at] === 0x21) {
      if (bytes[at + 1] === 0xf9) ms += bytes.readUInt16LE(at + 4) * 10
      at += 2
      blocks()
    } else if (bytes[at] === 0x2c) {
      pictures += 1
      at += 10 + table(bytes[at + 9]) + 1
      blocks()
    } else throw new Error(`no block of a GIF at ${at}`)
  }
  return { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8), pictures, ms }
}

/** The film, and what the case read of it, for a look where the run names a folder. */
function keepForALook(path: string, name: string, said: object): void {
  const look = process.env.RECORD_KINDS_LOOK
  if (!look) return
  copyFileSync(path, join(look, name))
  writeFileSync(join(look, `${name}.json`), JSON.stringify(said, null, 1))
}

test('The recording stands on the switch only while a take is held: MP4 first and lit, then GIF and WebM, with no tick boxes; As recorded and Full HD', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  // No take: the window is the one of Basic, with no switch.
  await page.evaluate(() => window.__app.useUI.getState().openDialog('export'))
  await expect(exportWindow(page)).toBeVisible()
  await expect(exportWindow(page).getByRole('radiogroup', { name: 'What to export' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(exportWindow(page)).toBeHidden()

  await take(page)
  await openOnTake(page)
  await expect(exportWindow(page).getByRole('radiogroup', { name: 'What to export' }).getByRole('radio')).toHaveText(['The diagram', 'The recording'])
  await expect(exportWindow(page).getByRole('option')).toHaveText([/^MP4A video for slides, it plays everywhere$/, /^GIFA looping animation, a minute at most$/, /^WebMA smaller video for the web$/])
  await expect(lit(page)).toHaveAttribute('data-format', 'mp4')
  await expect(exportWindow(page).locator('.xd__format-tick')).toHaveCount(0)
  await expect(exportWindow(page).getByRole('radiogroup', { name: 'Size' }).getByRole('radio')).toHaveText(['As recorded', 'Full HD'])
  await expect(exportWindow(page).getByRole('radio', { name: 'As recorded', exact: true })).toBeChecked()
  await expect(exportWindow(page).locator('[data-summary]')).toHaveText(/^\d+ s, \d+ × \d+, 30 frames a second$/)
  await expect(exportButton(page)).toHaveText(/^Export MP4/)

  // The arrow keys walk the kinds, and what the window says follows.
  await lit(page).focus()
  await page.keyboard.press('ArrowDown')
  await expect(lit(page)).toHaveAttribute('data-format', 'gif')
  await expect(exportWindow(page).locator('[data-summary]')).toHaveText(/15 frames a second$/)
  await expect(exportButton(page)).toHaveText(/^Export GIF/)
  await exportWindow(page).getByRole('radio', { name: 'Full HD', exact: true }).click()
  await expect(exportWindow(page).locator('[data-summary]')).toHaveText(/, 1920 × 1080, 15 frames a second$/)
  await expect(exportWindow(page).getByText('The whole canvas fits inside.')).toBeVisible()

  // The diagram is one press away, with its own list; back, the take is as it was picked.
  await entry(page, 'The diagram').click()
  await expect(exportWindow(page).getByRole('option').first()).toHaveAttribute('data-format', 'png')
  await entry(page, 'The recording').click()
  await expect(lit(page)).toHaveAttribute('data-format', 'gif')

  // The take discarded under the window: the entry goes, and the window is on the diagram.
  await page.keyboard.press('Escape')
  await corner(page).getByRole('button', { name: DISCARD }).click()
  await page.evaluate(() => window.__app.useUI.getState().openDialog('export'))
  await expect(exportWindow(page).getByRole('radiogroup', { name: 'What to export' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('A GIF in Full HD is 1920 by 1080 with fifteen pictures a second, as long as the take, under the name of the drawing; the next window is lit on GIF and Full HD, and the drawing is as before', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  const length = await take(page)
  const before = await person(page)
  const name = await page.evaluate(() => window.__app.useDoc.getState().doc.name)
  await openOnTake(page)
  await kind(page, 'gif').click()
  await exportWindow(page).getByRole('radio', { name: 'Full HD', exact: true }).click()
  const coming = page.waitForEvent('download')
  const began = Date.now()
  await exportButton(page).click()
  const download = await coming
  const made = Date.now() - began
  expect(download.suggestedFilename()).toBe(`${name}.gif`)
  const bytes = readFileSync(await download.path())
  const said = gifSaid(bytes)
  expect([said.width, said.height]).toEqual([1920, 1080])
  expect(Math.abs(said.pictures - (length / 1000) * 15)).toBeLessThan(2 + length / 10_000)
  expect(Math.abs(said.ms - length)).toBeLessThan(length / 10)
  await expect(exportWindow(page)).toBeHidden()
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
  expect(await person(page)).toBe(before)
  keepForALook(await download.path(), 'take.gif', { ...said, bytes: bytes.length, takeMs: length, madeInMs: made })

  // The browser keeps the kind and the size of the saving: the next window opens on them, after a reload too.
  await openOnTake(page)
  await expect(lit(page)).toHaveAttribute('data-format', 'gif')
  await expect(exportWindow(page).getByRole('radio', { name: 'Full HD', exact: true })).toBeChecked()
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('superglass.export') ?? '{}') as { recording?: unknown }).recording)).toEqual({ kind: 'gif', size: 'fullHd' })
  expect(errors).toEqual([])
})

test('A WebM as recorded has the shape of the canvas and is handed over under the name of the drawing; the drawing is as before', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  test.skip(await page.evaluate(() => typeof VideoEncoder === 'undefined'), 'this browser has no encoder for a video')
  const length = await take(page)
  const before = await person(page)
  const name = await page.evaluate(() => window.__app.useDoc.getState().doc.name)
  await openOnTake(page)
  await kind(page, 'webm').click()
  const size = ((await exportWindow(page).locator('[data-summary]').textContent()) ?? '').match(/(\d+) × (\d+)/)!
  const canvas = JSON.parse(before).canvas as [number, number]
  expect([Number(size[1]), Number(size[2])]).toEqual([canvas[0] - (canvas[0] % 2), canvas[1] - (canvas[1] % 2)])
  const coming = page.waitForEvent('download')
  const began = Date.now()
  await exportButton(page).click()
  const download = await coming
  const made = Date.now() - began
  expect(download.suggestedFilename()).toBe(`${name}.webm`)
  const bytes = readFileSync(await download.path())
  expect([bytes.subarray(0, 4).toString('hex'), bytes.subarray(0, 64).includes('webm')]).toEqual(['1a45dfa3', true])
  await expect(exportWindow(page)).toBeHidden()
  await viewAtRest(page)
  expect(await person(page)).toBe(before)
  keepForALook(await download.path(), 'take.webm', { width: Number(size[1]), height: Number(size[2]), bytes: bytes.length, takeMs: length, madeInMs: made })
  expect(errors).toEqual([])
})

test('A take of more than a minute is refused as a GIF in a sentence that names MP4, and never cut: the button rests on GIF, and MP4 is lit and can be made', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  await take(page)
  // The take is made a minute and a second long in the page: nobody waits a minute here.
  await page.evaluate(async () => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    useTake.setState({ take: { ...useTake.getState().take, length: 61_000 } })
  })
  await openOnTake(page)
  await expect(lit(page)).toHaveAttribute('data-format', 'mp4')
  await expect(exportButton(page)).toBeEnabled()
  await kind(page, 'gif').click()
  await expect(exportWindow(page).getByRole('alert')).toHaveText('A take of more than one minute cannot be saved as GIF. Save it as MP4.')
  await expect(exportButton(page)).toBeDisabled()
  await kind(page, 'mp4').click()
  await expect(exportWindow(page).getByRole('alert')).toHaveCount(0)
  await expect(exportButton(page)).toBeEnabled()
  expect(errors).toEqual([])
})

for (const format of ['gif', 'webm'] as const) {
  test(`Cancel of the window, and the window closed in the middle, end a film as ${format} with no file: the drawing, Undo and the view are as before, and the app says that nothing was saved`, async ({ page }) => {
    const errors = await openApp(page, BASIC)
    await viewAtRest(page)
    test.skip(format === 'webm' && (await page.evaluate(() => typeof VideoEncoder === 'undefined')), 'this browser has no encoder for a video')
    await take(page, 6000)
    const before = await person(page)
    let files = 0
    page.on('download', () => void (files += 1))
    /** Whether the app is saying that nothing was saved. (The sentence said again while it is up is not said twice: it is taken down before each way.) */
    const saysStopped = () => page.evaluate((sentence) => window.__app.useUI.getState().toasts.some((toast: { message: string }) => toast.message === sentence), SAVING_STOPPED)
    const takeDown = () =>
      page.evaluate(() => {
        const ui = window.__app.useUI.getState()
        for (const toast of ui.toasts) ui.dismissToast(toast.id)
      })

    for (const ends of ['Cancel', 'the window closed'] as const) {
      await takeDown()
      await expect.poll(saysStopped).toBe(false)
      await openOnTake(page)
      await kind(page, format).click()
      await exportButton(page).click()
      await expect(exportWindow(page).getByRole('progressbar')).toHaveAttribute('aria-valuenow', /^[1-9]/)
      await expect(cornerInPage(page)).toHaveText(CANCEL)
      expect(JSON.parse(await person(page))).toMatchObject({ held: true })
      if (ends === 'Cancel') await exportWindow(page).getByRole('button', { name: /^Cancel/ }).click()
      else await page.evaluate(() => window.__app.useUI.getState().openDialog(null))
      await expect.poll(() => reads(page)).toEqual(HELD)
      await expect.poll(saysStopped).toBe(true)
      await expect(page.getByText(SAVING_STOPPED).first()).toBeVisible()
      await viewAtRest(page)
      expect(await person(page)).toBe(before)
      // The window that still stands is closed for the next way.
      if (ends === 'Cancel') await exportWindow(page).getByRole('button', { name: /^Cancel/ }).click()
      await expect(exportWindow(page)).toBeHidden()
    }
    await page.waitForTimeout(1000)
    expect(files).toBe(0)
    expect(errors).toEqual([])
  })
}

interface Picture {
  /** Red, green, blue and alpha of each pixel, in rows from the top. */
  readonly data: Buffer
  readonly width: number
  readonly height: number
}

/** The picture `index` of a GIF as its pixels. The browser decodes it: the one reader of the pictures of a GIF. */
async function pictureOf(page: Page, gif: Buffer, index: number): Promise<Picture> {
  const { pixels, width, height } = await page.evaluate(
    async ([text, at]) => {
      /** The decoder of pictures that this browser has, as far as the cases ask it. */
      type Decoder = new (from: { data: Uint8Array; type: string }) => { decode: (which: { frameIndex: number }) => Promise<{ image: VideoFrame }> }
      const decoder = new (window as unknown as { ImageDecoder: Decoder }).ImageDecoder({ data: Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)), type: 'image/gif' })
      const { image } = await decoder.decode({ frameIndex: at })
      const pen = new OffscreenCanvas(image.displayWidth, image.displayHeight).getContext('2d')!
      pen.drawImage(image, 0, 0)
      image.close()
      const drawn = pen.getImageData(0, 0, pen.canvas.width, pen.canvas.height)
      let letters = ''
      for (let from = 0; from < drawn.data.length; from += 0x8000) letters += String.fromCharCode(...drawn.data.subarray(from, from + 0x8000))
      return { pixels: btoa(letters), width: drawn.width, height: drawn.height }
    },
    [gif.toString('base64'), index] as const,
  )
  return { data: Buffer.from(pixels, 'base64'), width, height }
}

/**
 * Where the picture `index` of two GIFs of one take differ strongly, as the box of those pixels in the picture;
 * null where they do not.
 */
async function differAt(page: Page, one: Buffer, other: Buffer, index: number): Promise<{ left: number; top: number; right: number; bottom: number } | null> {
  const [a, b] = [await pictureOf(page, one, index), await pictureOf(page, other, index)]
  let box: { left: number; top: number; right: number; bottom: number } | null = null
  for (let y = 0; y < a.height; y += 1) {
    for (let x = 0; x < a.width; x += 1) {
      const from = (y * a.width + x) * 4
      if ([0, 1, 2].every((channel) => Math.abs(a.data[from + channel] - b.data[from + channel]) < 96)) continue
      box = box ? { left: Math.min(box.left, x), top: Math.min(box.top, y), right: Math.max(box.right, x), bottom: Math.max(box.bottom, y) } : { left: x, top: y, right: x, bottom: y }
    }
  }
  return box
}

/** The film of the take as the window stands, and the path of its file. */
async function savedFilm(page: Page): Promise<{ bytes: Buffer; path: string }> {
  const coming = page.waitForEvent('download')
  await exportButton(page).click()
  const path = await (await coming).path()
  await expect(exportWindow(page)).toBeHidden()
  await expect.poll(() => reads(page)).toEqual(HELD)
  return { bytes: readFileSync(path), path }
}

test('Pointer is a tick under the sizes, off at first: a GIF saved with it holds the drawn arrow where the pointer rested on the canvas, a GIF saved without it holds none, and the next window is on the tick as it was saved', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  // A take in which the pointer comes onto the canvas, presses once and rests.
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  const canvas = (await page.locator('[data-testid="stage"] canvas').boundingBox())!
  const rests = { x: 0.3, y: 0.85 }
  const [x, y] = [canvas.x + canvas.width * rests.x, canvas.y + canvas.height * rests.y]
  expect(await page.evaluate(([left, top]) => document.elementFromPoint(left, top)?.tagName, [x, y])).toBe('CANVAS')
  await page.waitForTimeout(300)
  await page.mouse.move(x - 200, y - 100)
  await page.mouse.move(x, y, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForTimeout(900)
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)

  const tick = exportWindow(page).getByRole('switch', { name: 'Pointer', exact: true })
  const saved = () => savedFilm(page)
  await openOnTake(page)
  await kind(page, 'gif').click()
  await expect(tick).not.toBeChecked()
  await expect(exportWindow(page).getByText('Draws an arrow where the pointer was, with a ring at each press.')).toBeVisible()
  const without = await saved()
  await openOnTake(page)
  await expect(tick).not.toBeChecked()
  // By the keyboard: the tick is reached with Tab and turned with Space.
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  const marked = await saved()

  // One take, two films of the same pictures: they differ where the arrow is drawn and nowhere else.
  const said = gifSaid(marked.bytes)
  expect(gifSaid(without.bytes)).toEqual(said)
  expect(await differAt(page, without.bytes, marked.bytes, 0)).toBeNull()
  const arrow = await differAt(page, without.bytes, marked.bytes, said.pictures - 5)
  const tip = { x: rests.x * said.width, y: rests.y * said.height }
  expect(arrow).not.toBeNull()
  // What differs strongly is the dark edge of the arrow (its points are too fine to): it lies inside the box of an
  // arrow 24 pixels high and three fifths as wide whose tip is where the pointer rested, begins at the tip and
  // fills most of that box.
  const { left, top, right, bottom } = arrow!
  expect([left >= tip.x - 2, top >= tip.y - 2, right <= tip.x + 0.6 * 24 + 2, bottom <= tip.y + 24 + 2]).toEqual([true, true, true, true])
  expect([left - tip.x <= 4, top - tip.y <= 4, right - left >= 8, bottom - top >= 16]).toEqual([true, true, true, true])
  keepForALook(without.path, 'pointer-off.gif', said)
  keepForALook(marked.path, 'pointer-on.gif', { ...said, tip, arrow })

  // The browser keeps the tick with the kind and the size: the next window is on it.
  await openOnTake(page)
  await expect(tick).toBeChecked()
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('superglass.export') ?? '{}') as { recording?: unknown }).recording)).toEqual({ kind: 'gif', size: 'recorded', pointer: true })
  expect(errors).toEqual([])
})

/** A drawing with three phases: until one is pressed, every phase is shown. */
const PHASED = 'app=basic&sample=ticket-in-three-phases&mode=2d&shell=lean'

test('Phase name is a tick under the others, off at first, for a take in which a phase held the stage: a GIF saved with it holds a dark panel with two lines of words at the bottom centre of the pictures in which the phase held, a GIF saved without it holds none, and the next window is on the tick as it was saved; a take in which every phase was shown offers no such tick', async ({ page }) => {
  const errors = await openApp(page, PHASED)
  await viewAtRest(page)
  const tick = exportWindow(page).getByRole('switch', { name: 'Phase name', exact: true })
  /** A take of somewhat more than a second; with `held`, that phase is pressed in its middle and holds the stage to Stop. */
  const taken = async (held?: string): Promise<void> => {
    await tab(page, RECORD).click()
    await corner(page).getByRole('button', { name: RECORD }).click()
    await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
    await page.waitForTimeout(400)
    if (held) await page.getByTestId('phase-bar').getByRole('radio', { name: held, exact: true }).click()
    await page.waitForTimeout(900)
    await corner(page).getByRole('button', { name: STOP }).click()
    await expect.poll(() => reads(page)).toEqual(HELD)
    await viewAtRest(page)
  }

  // Every phase is shown from the press to Stop: no film of this take can name one, and the tick is not offered.
  await taken()
  await openOnTake(page)
  await kind(page, 'gif').click()
  await expect(exportWindow(page).getByRole('switch').first()).toBeVisible()
  await expect(tick).toHaveCount(0)
  await page.keyboard.press('Escape')
  await corner(page).getByRole('button', { name: DISCARD }).click()

  await taken('Pilot')
  await openOnTake(page)
  await kind(page, 'gif').click()
  // The last of the ticks, off at first, with its line.
  await expect(exportWindow(page).getByRole('switch').last()).toHaveAccessibleName('Phase name')
  await expect(tick).not.toBeChecked()
  await expect(exportWindow(page).getByText('Draws the name of the phase you were on.')).toBeVisible()
  const without = await savedFilm(page)
  await openOnTake(page)
  await expect(tick).not.toBeChecked()
  // By the keyboard: the tick is reached with Tab and turned with Space.
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  const named = await savedFilm(page)

  // One take, two films of the same pictures: before the press on the phase they do not differ; while the phase
  // held they differ where the panel is drawn.
  const said = gifSaid(named.bytes)
  expect(gifSaid(without.bytes)).toEqual(said)
  expect(await differAt(page, without.bytes, named.bytes, 0)).toBeNull()
  const letters = await differAt(page, without.bytes, named.bytes, said.pictures - 3)
  expect(letters).not.toBeNull()
  // What differs strongly is the light letters of the two lines (the panel is dark on a dark drawing): they are
  // centred and lie inside the panel of a caption, whose lower edge is 6% of the height above the bottom.
  const { left, top, right, bottom } = letters!
  const lower = said.height * 0.94
  expect([Math.abs((left + right + 1) / 2 - said.width / 2) <= 3, bottom < lower - 4, top > lower - 60]).toEqual([true, true, true])
  expect([right - left >= 30, bottom - top >= 20]).toEqual([true, true])
  // Beside the letters the film with the tick is the dark of the panel, and the film without it the drawing.
  const [dark, drawing] = await Promise.all([named, without].map(async (film) => (await pictureOf(page, film.bytes, said.pictures - 3)).data[(Math.round(lower - 6) * said.width + left - 8) * 4 + 2]))
  expect([dark <= 40, drawing - dark >= 24]).toEqual([true, true])
  keepForALook(without.path, 'phase-off.gif', said)
  keepForALook(named.path, 'phase-on.gif', { ...said, letters, blue: { dark, drawing } })

  // The browser keeps the tick with the kind and the size: the next window is on it.
  await openOnTake(page)
  await expect(tick).toBeChecked()
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('superglass.export') ?? '{}') as { recording?: unknown }).recording)).toEqual({ kind: 'gif', size: 'recorded', labels: true })
  expect(errors).toEqual([])
})

/** A command that the case chooses from a row of the menu, and one that it chooses from the list of commands: neither opens a window nor changes the drawing. */
const FROM_MENU = 'view.zoomIn'
const FROM_LIST = 'view.fit'
/** The command that opens the list of commands. */
const OPENS_THE_LIST = 'help.palette'

test('Commands is the word of the tick for a take in which commands were chosen and every phase was shown: a GIF saved with it holds a dark panel with words at the bottom centre of the pictures after a row of the menu was chosen, and the wider words of the next command after a row of the list of commands; a GIF saved without it holds none, and the next window is on the tick as it was saved', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  const tick = exportWindow(page).getByRole('switch', { name: 'Commands', exact: true })
  const [, listed] = await page.evaluate((ids) => ids.map((id) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === id)!.title), [FROM_MENU, FROM_LIST])
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  await page.waitForTimeout(400)
  // A row of the menu, under the row that leads to it.
  await page.getByTestId('lean-top').getByRole('button', { name: 'Menu', exact: true }).click()
  await page.locator(`.k-menu__item[data-menu-command~="${FROM_MENU}"]:not([data-menu-command="${FROM_MENU}"])`).click()
  await page.locator(`.k-menu__item[data-menu-command="${FROM_MENU}"]`).click()
  await page.waitForTimeout(500)
  // A row of the list of commands, found by its title.
  await page.keyboard.press('ControlOrMeta+K')
  await page.locator('.palette input').fill(listed)
  await expect(page.locator('.palette [role="option"][aria-selected="true"]')).toContainText(listed)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(700)
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
  // The take holds the three in the order of the hand: the row of the menu, the opening of the list, the row of the list.
  const chosen = await page.evaluate(async () => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    return (useTake.getState().take.commands as Array<{ ms: number; is: { id: string } }>).map(({ ms, is }) => ({ ms, id: is.id }))
  })
  expect(chosen.map(({ id }) => id)).toEqual([FROM_MENU, OPENS_THE_LIST, FROM_LIST])

  await openOnTake(page)
  await kind(page, 'gif').click()
  // The last of the ticks, off at first, named for what a film of this take can write, with its line.
  await expect(exportWindow(page).getByRole('switch').last()).toHaveAccessibleName('Commands')
  await expect(tick).not.toBeChecked()
  await expect(exportWindow(page).getByText('Draws the name of each command you chose.')).toBeVisible()
  const without = await savedFilm(page)
  await openOnTake(page)
  await expect(tick).not.toBeChecked()
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  const named = await savedFilm(page)

  // One take, two films of the same pictures. Before the first command they do not differ; from the row of the
  // menu on they differ where the panel is drawn, and after the row of the list the words are those of that
  // command, which are wider: the opening of the list wrote nothing between the two.
  const said = gifSaid(named.bytes)
  expect(gifSaid(without.bytes)).toEqual(said)
  /** The picture of the film that is drawn two pictures after a millisecond of the take. */
  const pictureAfter = (ms: number): number => Math.ceil((ms * said.pictures) / said.ms) + 2
  expect(await differAt(page, without.bytes, named.bytes, 0)).toBeNull()
  const ofMenu = await differAt(page, without.bytes, named.bytes, pictureAfter(chosen[0].ms))
  const ofList = await differAt(page, without.bytes, named.bytes, said.pictures - 3)
  expect([ofMenu, ofList].map((box) => box !== null)).toEqual([true, true])
  // What differs lies inside the panel of a caption, centred, its lower edge 6% of the height above the bottom.
  const lower = said.height * 0.94
  for (const { left, top, right, bottom } of [ofMenu!, ofList!]) {
    expect([Math.abs((left + right + 1) / 2 - said.width / 2) <= 3, bottom <= lower + 1, top > lower - 90]).toEqual([true, true, true])
    expect([right - left >= 30, bottom - top >= 20]).toEqual([true, true])
  }
  expect(ofList!.right - ofList!.left).toBeGreaterThan(ofMenu!.right - ofMenu!.left)
  keepForALook(without.path, 'commands-off.gif', said)
  keepForALook(named.path, 'commands-on.gif', { ...said, chosen, ofMenu, ofList })

  // The browser keeps the tick with the kind and the size: the next window is on it.
  await openOnTake(page)
  await expect(tick).toBeChecked()
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('superglass.export') ?? '{}') as { recording?: unknown }).recording)).toEqual({ kind: 'gif', size: 'recorded', labels: true })
  expect(errors).toEqual([])
})

/** An ink for the grid that nothing else of the drawing is drawn in: red and blue well over green. */
const GRID_INK = '#ff00ff'

/**
 * Where the picture `index` of a GIF is drawn in the ink of the grid: how many of its pixels are, and the columns
 * and the rows of which a third or more is, each run of neighbours as its first.
 */
async function inkOfGrid(page: Page, gif: Buffer, index: number): Promise<{ pixels: number; columns: number[]; rows: number[] }> {
  const { data, width, height } = await pictureOf(page, gif, index)
  const [inColumn, inRow] = [new Array<number>(width).fill(0), new Array<number>(height).fill(0)]
  let pixels = 0
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = (y * width + x) * 4
      if (data[from] - data[from + 1] < 48 || data[from + 2] - data[from + 1] < 48) continue
      pixels += 1
      inColumn[x] += 1
      inRow[y] += 1
    }
  }
  /** The first of each run of neighbours of which a third or more of `along` pixels is ink. */
  const lines = (counts: number[], along: number): number[] => counts.flatMap((count, place) => (count * 3 >= along && !(counts[place - 1] * 3 >= along) ? [place] : []))
  return { pixels, columns: lines(inColumn, height), rows: lines(inRow, width) }
}

test('Grid is a tick under Pointer, off at first: a GIF saved with it holds the lines of the grid of the drawing, a GIF saved without it holds none, and the next window is on the tick as it was saved', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  await page.evaluate((ink) => window.__app.useDoc.getState().updateSettings({ gridColor: ink }), GRID_INK)
  // The pointer moves over empty ground and presses nothing: nothing is selected and nothing is pointed at in this
  // take, and the tick is of the grid alone.
  const ground = (await page.locator('canvas').first().boundingBox())!
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  await page.mouse.move(ground.x + ground.width / 2, ground.y + ground.height - 40)
  await page.mouse.move(ground.x + ground.width / 2 + 60, ground.y + ground.height - 50, { steps: 4 })
  await page.mouse.move(ground.x + ground.width / 2 + 120, ground.y + ground.height - 60, { steps: 4 })
  await page.waitForTimeout(700)
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
  expect(
    await page.evaluate(async () => {
      const { useTake } = await import('/src/record/takeSession.ts' as string)
      const taken = useTake.getState().take as { pointer?: unknown[]; hover?: unknown[]; selection?: unknown[] } | null
      return [(taken?.pointer?.length ?? 0) > 0, taken?.hover === undefined, taken?.selection === undefined]
    }),
  ).toEqual([true, true, true])

  const tick = exportWindow(page).getByRole('switch', { name: 'Grid', exact: true })
  const pointer = exportWindow(page).getByRole('switch', { name: 'Pointer', exact: true })
  await openOnTake(page)
  await kind(page, 'gif').click()
  await expect(tick).not.toBeChecked()
  await expect(exportWindow(page).getByText('Draws the grid where the recording showed it.')).toBeVisible()
  expect((await tick.boundingBox())!.y).toBeGreaterThan((await pointer.boundingBox())!.y)
  const without = await savedFilm(page)
  await openOnTake(page)
  await expect(tick).not.toBeChecked()
  // By the keyboard: the tick is reached with Tab and turned with Space.
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  const gridded = await savedFilm(page)

  // One take, two films of as many pictures: the one holds the ink of the grid in lines that stand and lie at one
  // step across the picture, the other holds none of it.
  const said = gifSaid(gridded.bytes)
  expect(gifSaid(without.bytes)).toEqual(said)
  keepForALook(without.path, 'grid-off.gif', said)
  keepForALook(gridded.path, 'grid-on.gif', said)
  for (const index of [0, said.pictures - 1]) {
    expect((await inkOfGrid(page, without.bytes, index)).pixels).toBe(0)
    const ink = await inkOfGrid(page, gridded.bytes, index)
    for (const [lines, across] of [
      [ink.columns, said.width],
      [ink.rows, said.height],
    ] as const) {
      const steps = lines.slice(1).map((line, before) => line - lines[before])
      const least = Math.min(...steps)
      expect(lines.length).toBeGreaterThanOrEqual(3)
      // At one step: where a line of the drawing lies on a line of the grid, the next one is whole steps away.
      expect(steps.filter((step) => Math.abs(step - Math.round(step / least) * least) > 2)).toEqual([])
      // From edge to edge: no line is farther from an edge of the picture than a step.
      expect([lines[0] <= least + 2, across - lines[lines.length - 1] <= least + 2]).toEqual([true, true])
    }
  }

  // The browser keeps the tick with the kind and the size: the next window is on it, and Pointer is as it was.
  await openOnTake(page)
  await expect(tick).toBeChecked()
  await expect(pointer).not.toBeChecked()
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('superglass.export') ?? '{}') as { recording?: unknown }).recording)).toEqual({ kind: 'gif', size: 'recorded', canvasTools: true })
  expect(errors).toEqual([])
})

/** How many pixels of a picture are drawn in `ink` (a colour as #rrggbb, each channel to 40) within `reach` pixels of a place, to the left and the right, above and below. */
function inkNear(picture: Picture, ink: string, at: { x: number; y: number }, reach: number): number {
  const wanted = [1, 3, 5].map((from) => Number.parseInt(ink.slice(from, from + 2), 16))
  let pixels = 0
  for (let y = Math.max(0, Math.round(at.y - reach)); y < Math.min(picture.height, at.y + reach); y += 1) {
    for (let x = Math.max(0, Math.round(at.x - reach)); x < Math.min(picture.width, at.x + reach); x += 1) {
      const from = (y * picture.width + x) * 4
      if (wanted.every((channel, which) => Math.abs(picture.data[from + which] - channel) <= 40)) pixels += 1
    }
  }
  return pixels
}

/**
 * How many pixels of a picture, within `reach` pixels of a place, are drawn clearly nearer to `ink` (a colour as
 * #rrggbb) than the same pixels of `bare`, the same picture of a film without the mark. A thin line is blended
 * with what lies under it: it is read by where its colour went, not by the ink itself.
 */
function inkedBeside(picture: Picture, bare: Picture, ink: string, at: { x: number; y: number }, reach: number): number {
  const wanted = [1, 3, 5].map((from) => Number.parseInt(ink.slice(from, from + 2), 16))
  let pixels = 0
  for (let y = Math.max(0, Math.round(at.y - reach)); y < Math.min(picture.height, at.y + reach); y += 1) {
    for (let x = Math.max(0, Math.round(at.x - reach)); x < Math.min(picture.width, at.x + reach); x += 1) {
      const from = (y * picture.width + x) * 4
      const way = wanted.map((channel, which) => channel - bare.data[from + which])
      const whole = way.reduce((sum, step) => sum + step * step, 0)
      // Where the ink is what stood there, nothing can be said.
      if (whole < 60 * 60) continue
      const gone = way.reduce((sum, step, which) => sum + step * (picture.data[from + which] - bare.data[from + which]), 0)
      if (gone / whole > 0.4) pixels += 1
    }
  }
  return pixels
}

/** The colour of a selection on the drawing of the page, as #rrggbb. */
const inkOfSelection = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const { selectionColor } = await import('/src/model/colors.ts' as string)
    return selectionColor(window.__app.useDoc.getState().doc.settings.background)
  })

test('Handles is the word of the tick for a take in which a shape was selected: a GIF saved with it holds the outline and the handles of that shape from the first picture of the moment it was selected to the letting go, a GIF saved without it holds none, and neither holds what the person has selected at the saving (the case reads the take from src/record/takeSession.ts and the colour of a selection from src/model/colors.ts inside the page)', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  // No grid on the drawing: the tick is of the handles alone.
  await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ showGrid: false }))
  const [first, other] = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))
  const ink = await inkOfSelection(page)
  const stage = (await page.locator('canvas').first().boundingBox())!
  /** Where a shape stands in a picture of a film as recorded: the canvas is the picture. */
  const inPicture = async (id: string) => {
    const on = await shapeOnPage(page, id)
    return { x: on.x - stage.x, y: on.y - stage.y }
  }
  const [selected, held] = [await inPicture(first), await inPicture(other)]
  const REACH = 70
  expect(Math.max(Math.abs(selected.x - held.x), Math.abs(selected.y - held.y))).toBeGreaterThan(2 * REACH)

  // The take: nothing is selected, then a press selects the first shape, then it is let go.
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  await page.waitForTimeout(500)
  await page.mouse.click(selected.x + stage.x, selected.y + stage.y)
  await page.waitForTimeout(600)
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  await page.waitForTimeout(500)
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
  const track = await page.evaluate(async () => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    const take = useTake.getState().take as { selection?: Array<{ ms: number; is: { nodeIds: string[] } }> } | null
    return (take?.selection ?? []).map((entry) => ({ ms: entry.ms, shapes: entry.is.nodeIds }))
  })
  expect(track.map((entry) => entry.shapes)).toEqual([[first], []])
  // At the saving the person holds another shape selected.
  await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), other)
  const mine = () => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)

  const tick = exportWindow(page).getByRole('switch', { name: 'Handles', exact: true })
  await openOnTake(page)
  await kind(page, 'gif').click()
  await expect(tick).not.toBeChecked()
  // The pointer rested on what it then selected: the hint names the dots to connect from too.
  await expect(exportWindow(page).getByText('Draws the handles of what you selected and dots to connect from.')).toBeVisible()
  await expect(exportWindow(page).getByRole('switch', { name: 'Grid', exact: true })).toHaveCount(0)
  // Hover is on until a person turns it off: these two films are read for the tick of this case alone.
  await hoverOff(page)
  const without = await savedFilm(page)
  expect(await mine()).toEqual([other])
  await openOnTake(page)
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  const handled = await savedFilm(page)
  expect(await mine()).toEqual([other])

  const said = gifSaid(handled.bytes)
  expect(gifSaid(without.bytes)).toEqual(said)
  keepForALook(without.path, 'handles-off.gif', { ...said, track })
  keepForALook(handled.path, 'handles-on.gif', { ...said, track })
  /** The first picture of a film that shows what stood from `ms` of the take on: fifteen pictures a second. */
  const pictureFrom = (ms: number): number => Math.ceil((ms * 15) / 1000)
  const [came, gone] = [pictureFrom(track[0].ms), pictureFrom(track[1].ms)]
  expect(came).toBeGreaterThan(0)
  expect(gone).toBeLessThan(said.pictures)
  const inked = async (gif: Buffer, index: number, at: { x: number; y: number }) => inkNear(await pictureOf(page, gif, index), ink, at, REACH)
  // The outline and the handles stand in the first picture of the moment, in none before it and in none from the letting go.
  expect(await inked(handled.bytes, came - 1, selected)).toBe(0)
  expect(await inked(handled.bytes, came, selected)).toBeGreaterThan(200)
  expect(await inked(handled.bytes, gone - 1, selected)).toBeGreaterThan(200)
  expect(await inked(handled.bytes, gone, selected)).toBe(0)
  expect(await inked(handled.bytes, said.pictures - 1, selected)).toBe(0)
  for (const index of [came, gone - 1]) expect(await inked(without.bytes, index, selected)).toBe(0)
  // What the person has selected at the saving is in neither film.
  for (const gif of [without.bytes, handled.bytes]) for (const index of [0, came, said.pictures - 1]) expect(await inked(gif, index, held)).toBe(0)

  // The browser keeps the tick under the word of the tools of the canvas: the next window is on it.
  await openOnTake(page)
  await expect(tick).toBeChecked()
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('superglass.export') ?? '{}') as { recording?: unknown }).recording)).toEqual({ kind: 'gif', size: 'recorded', hover: false, canvasTools: true })
  expect(errors).toEqual([])
})

test('Handles is offered for a take in which a connector alone was selected: a GIF saved with it holds the ink of a selection on the middle of that connector and at its two ends from the first picture of the moment it was selected to the letting go, a GIF saved without it holds none, neither holds the connector that the person has selected at the saving, and the next window is on the tick as it was saved (the case reads modules of the sources inside the page)', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  // No grid on the drawing: the tick is of the handles alone.
  await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ showGrid: false }))
  const ink = await inkOfSelection(page)
  const stage = (await page.locator('canvas').first().boundingBox())!
  /** Each connector of the drawing with its first end, the middle of its longest leg and its last end, on the ground. */
  const onGround: Array<{ id: string; places: Array<{ x: number; z: number }> }> = await page.evaluate(async () => {
    const { getRoutes } = await import('/src/geometry/routing.ts' as string)
    const doc = window.__app.useDoc.getState().doc
    const routes = getRoutes(doc) as Map<string, { points: Array<{ x: number; z: number }> }>
    return Object.keys(doc.edges).flatMap((id) => {
      const points = routes.get(id)?.points ?? []
      if (points.length < 2) return []
      const length = (leg: number) => Math.hypot(points[leg + 1].x - points[leg].x, points[leg + 1].z - points[leg].z)
      let longest = 0
      for (let leg = 1; leg < points.length - 1; leg += 1) if (length(leg) > length(longest)) longest = leg
      const [from, to] = [points[longest], points[longest + 1]]
      return [{ id, places: [points[0], { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 }, points[points.length - 1]].map(({ x, z }) => ({ x, z })) }]
    })
  })
  /** The same places in a picture of a film as recorded: the canvas is the picture. */
  const lines: Array<{ id: string; places: Array<{ x: number; y: number }> }> = []
  for (const { id, places } of onGround) {
    const seen: Array<{ x: number; y: number }> = []
    for (const place of places) {
      const on = await onPage(page, place)
      seen.push({ x: on.x - stage.x, y: on.y - stage.y })
    }
    lines.push({ id, places: seen })
  }
  const REACH = 12
  const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
  const picked = lines[0]
  const [, middle] = picked.places
  // The connector that the person holds at the saving is read where nothing of the picked one lies.
  const held = lines.find((line) => line.id !== picked.id && picked.places.every((place) => apart(place, line.places[1]) > 4 * REACH))!
  expect(held).toBeDefined()
  expect(Math.min(apart(picked.places[0], middle), apart(picked.places[2], middle))).toBeGreaterThan(2 * REACH)

  // The take: nothing is selected, then a press selects the connector, then it is let go.
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  await page.waitForTimeout(500)
  await page.mouse.click(middle.x + stage.x, middle.y + stage.y)
  await page.waitForTimeout(600)
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  await page.waitForTimeout(500)
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
  const track = await page.evaluate(async () => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    const take = useTake.getState().take as { selection?: Array<{ ms: number; is: { nodeIds: string[]; edgeIds: string[] } }> } | null
    return (take?.selection ?? []).map((entry) => ({ ms: entry.ms, shapes: entry.is.nodeIds, connectors: entry.is.edgeIds }))
  })
  expect(track.map(({ shapes, connectors }) => ({ shapes, connectors }))).toEqual([
    { shapes: [], connectors: [picked.id] },
    { shapes: [], connectors: [] },
  ])
  // At the saving the person holds another connector selected.
  await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [id] }), held.id)
  const mine = () => page.evaluate(() => window.__app.useUI.getState().selection.edgeIds)

  const tick = exportWindow(page).getByRole('switch', { name: 'Handles', exact: true })
  await openOnTake(page)
  await kind(page, 'gif').click()
  await expect(tick).not.toBeChecked()
  // A connector bears no dots to connect from: the hint names what was selected alone.
  await expect(exportWindow(page).getByText('Draws the highlight and handles of what you selected.')).toBeVisible()
  await expect(exportWindow(page).getByRole('switch', { name: 'Grid', exact: true })).toHaveCount(0)
  // Hover is on until a person turns it off: these two films are read for the tick of this case alone.
  await hoverOff(page)
  const without = await savedFilm(page)
  expect(await mine()).toEqual([held.id])
  await openOnTake(page)
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  const marked = await savedFilm(page)
  expect(await mine()).toEqual([held.id])

  const said = gifSaid(marked.bytes)
  expect(gifSaid(without.bytes)).toEqual(said)
  keepForALook(without.path, 'connector-off.gif', { ...said, track, picked, held })
  keepForALook(marked.path, 'connector-on.gif', { ...said, track, picked, held })
  /** The first picture of a film that shows what stood from `ms` of the take on: fifteen pictures a second. */
  const pictureFrom = (ms: number): number => Math.ceil((ms * 15) / 1000)
  const [came, gone] = [pictureFrom(track[0].ms), pictureFrom(track[1].ms)]
  expect(came).toBeGreaterThan(0)
  expect(gone).toBeLessThan(said.pictures)
  /** How many pixels of the ink of a selection lie at each of these places in a picture of a film. */
  const inked = async (gif: Buffer, index: number, places: Array<{ x: number; y: number }>) => {
    const picture = await pictureOf(page, gif, index)
    return places.map((place) => inkNear(picture, ink, place, REACH))
  }
  const NONE = [0, 0, 0]
  const some = (pixels: number[]) => pixels.every((count) => count > 10)
  // The mark stands on the middle and at both ends in the first picture of the moment, in none before it and in none from the letting go.
  expect(await inked(marked.bytes, came - 1, picked.places)).toEqual(NONE)
  expect(some(await inked(marked.bytes, came, picked.places))).toBe(true)
  expect(some(await inked(marked.bytes, gone - 1, picked.places))).toBe(true)
  expect(await inked(marked.bytes, gone, picked.places)).toEqual(NONE)
  expect(await inked(marked.bytes, said.pictures - 1, picked.places)).toEqual(NONE)
  for (const index of [came, gone - 1]) expect(await inked(without.bytes, index, picked.places)).toEqual(NONE)
  // The connector that the person has selected at the saving is in neither film.
  for (const gif of [without.bytes, marked.bytes]) for (const index of [0, came, said.pictures - 1]) expect(await inked(gif, index, [held.places[1]])).toEqual([0])

  // The browser keeps the tick under the word of the tools of the canvas: the next window is on it.
  await openOnTake(page)
  await expect(tick).toBeChecked()
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('superglass.export') ?? '{}') as { recording?: unknown }).recording)).toEqual({ kind: 'gif', size: 'recorded', hover: false, canvasTools: true })
  expect(errors).toEqual([])
})

const LOOPS = 'app=basic&sample=loops-through&mode=2d&shell=lean'

/** Record is on, and a take is made of what `during` does and stopped. */
async function recorded(page: Page, during: () => Promise<void>): Promise<void> {
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  await during()
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
}

test('Hover and Handles are offered for a take in which the pointer rested on a shape and on a connector and a loop was picked, though nothing was selected: a GIF saved with both holds the ink of the highlight at that shape and on that connector in the pictures of the moments at which the pointer rested there, and the ink of a selection on the picked loop from the pick on; a GIF saved with Handles alone holds the picked loop and no highlight, and one saved with neither holds none; a take in which nothing was pointed at offers neither tick (the case reads modules of the sources inside the page)', async ({ page }) => {
  const errors = await openApp(page, LOOPS)
  await viewAtRest(page)
  // No grid on the drawing: the tick is of what was pointed at alone.
  await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ showGrid: false }))
  const toolsTick = exportWindow(page).getByRole('switch', { name: 'Handles', exact: true })
  const record = (during: () => Promise<void>): Promise<void> => recorded(page, during)

  // A take in which the pointer never comes onto the canvas: no film of it can show a tool or a highlight, and neither tick is offered.
  await record(() => page.waitForTimeout(500))
  await openOnTake(page)
  await kind(page, 'gif').click()
  await expect(exportButton(page)).toBeVisible()
  await expect(toolsTick).toHaveCount(0)
  await expect(hoverTick(page)).toHaveCount(0)
  await expect(exportWindow(page).getByRole('switch', { name: 'Grid', exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await corner(page).getByRole('button', { name: DISCARD }).click()

  const inks: { highlight: string; selection: string } = await page.evaluate(async () => {
    const { hoverColor, selectionColor } = await import('/src/model/colors.ts' as string)
    const background = window.__app.useDoc.getState().doc.settings.background
    return { highlight: hoverColor(background), selection: selectionColor(background) }
  })
  const stage = (await page.locator('canvas').first().boundingBox())!
  const inPicture = (on: { x: number; y: number }) => ({ x: on.x - stage.x, y: on.y - stage.y })
  const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
  // The loop, by the table of the stage, at a place where it is seen clear of every shape.
  await expect.poll(() => homeLoopCount(page)).toBeGreaterThan(0)
  const loopIds: string[] = await page.evaluate(() => {
    const all = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): { userData: { homeLoopsDrawn?: Map<string, unknown> } } | undefined }).getObjectByName('home-loops')
    return [...(all?.userData.homeLoopsDrawn?.keys() ?? [])]
  })
  const loop = loopIds[0]
  const [onLoop] = await homeLoopSeenClear(page, loop, 'line')
  expect(onLoop).toBeDefined()
  // The connector, at the middle of its longest leg, and the shape, each away from the other and from the loop.
  const middles: Array<{ id: string; at: { x: number; z: number } }> = await page.evaluate(async () => {
    const { getRoutes } = await import('/src/geometry/routing.ts' as string)
    const doc = window.__app.useDoc.getState().doc
    const routes = getRoutes(doc) as Map<string, { points: Array<{ x: number; z: number }> }>
    return Object.keys(doc.edges).flatMap((id) => {
      const points = routes.get(id)?.points ?? []
      if (points.length < 2) return []
      const length = (leg: number) => Math.hypot(points[leg + 1].x - points[leg].x, points[leg + 1].z - points[leg].z)
      let longest = 0
      for (let leg = 1; leg < points.length - 1; leg += 1) if (length(leg) > length(longest)) longest = leg
      const [from, to] = [points[longest], points[longest + 1]]
      return [{ id, at: { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 } }]
    })
  })
  const REACH = { shape: 70, line: 12 }
  const lines: Array<{ id: string; on: { x: number; y: number } }> = []
  for (const { id, at } of middles) lines.push({ id, on: await onPage(page, at) })
  const shapes: Array<{ id: string; on: { x: number; y: number } }> = []
  for (const id of await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))) shapes.push({ id, on: await shapeOnPage(page, id) })
  const line = lines.find(({ on }) => apart(on, onLoop) > 4 * REACH.line && shapes.every((shape) => apart(on, shape.on) > 30))!
  expect(line).toBeDefined()
  const shape = shapes.find(({ on }) => apart(on, line.on) > 2 * REACH.shape && apart(on, onLoop) > 2 * REACH.shape)!
  expect(shape).toBeDefined()

  // The take: the pointer rests on the shape, then on the connector, and then a press picks the loop.
  await record(async () => {
    await page.waitForTimeout(500)
    await page.mouse.move(shape.on.x, shape.on.y, { steps: 4 })
    await page.waitForTimeout(600)
    await page.mouse.move(line.on.x, line.on.y, { steps: 4 })
    await page.waitForTimeout(600)
    await page.mouse.move(onLoop.x, onLoop.y, { steps: 4 })
    await page.mouse.click(onLoop.x, onLoop.y)
    await page.waitForTimeout(600)
  })
  const track: Array<{ ms: number; shape: string | null; connector: string | null; loop: string | null }> = await page.evaluate(async () => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    const take = useTake.getState().take as { hover?: Array<{ ms: number; is: { nodeId: string | null; edgeId: string | null; loopId: string | null } }>; selection?: unknown[] } | null
    if (take?.selection) throw new Error('something was selected in the take')
    return (take?.hover ?? []).map((entry) => ({ ms: entry.ms, shape: entry.is.nodeId, connector: entry.is.edgeId, loop: entry.is.loopId }))
  })
  /** When the take first held what `holds` says, and when it held it no longer. */
  const moment = (holds: (entry: (typeof track)[number]) => boolean): { came: number; gone: number } => {
    const first = track.findIndex(holds)
    expect(first).toBeGreaterThanOrEqual(0)
    const after = track.findIndex((entry, at) => at > first && !holds(entry))
    return { came: track[first].ms, gone: after < 0 ? Number.POSITIVE_INFINITY : track[after].ms }
  }
  const [onShape, onLine, picked] = [moment((entry) => entry.shape === shape.id), moment((entry) => entry.connector === line.id), moment((entry) => entry.loop === loop)]
  expect(onShape.gone).toBeLessThanOrEqual(onLine.came)
  expect(onLine.gone).toBeLessThanOrEqual(picked.came)
  expect(picked.gone).toBe(Number.POSITIVE_INFINITY)

  await openOnTake(page)
  await kind(page, 'gif').click()
  await expect(toolsTick).not.toBeChecked()
  await expect(exportWindow(page).getByText('Draws the handles of what you selected and dots to connect from.')).toBeVisible()
  await expect(exportWindow(page).getByRole('switch', { name: 'Grid', exact: true })).toHaveCount(0)
  await expect(exportWindow(page).getByText(HOVER_SHOWS)).toBeVisible()
  // Hover is on until a person turns it off: the first film is of the canvas alone.
  await hoverOff(page)
  const without = await savedFilm(page)
  await openOnTake(page)
  await toolsTick.focus()
  await page.keyboard.press('Space')
  await expect(toolsTick).toBeChecked()
  const handled = await savedFilm(page)
  await openOnTake(page)
  await expect(toolsTick).toBeChecked()
  await hoverTick(page).focus()
  await page.keyboard.press('Space')
  await expect(hoverTick(page)).toBeChecked()
  const shown = await savedFilm(page)

  const said = gifSaid(shown.bytes)
  expect([gifSaid(without.bytes), gifSaid(handled.bytes)]).toEqual([said, said])
  keepForALook(without.path, 'hover-off.gif', { ...said, track, shape, line, loop, onLoop })
  keepForALook(shown.path, 'hover-on.gif', { ...said, track, shape, line, loop, onLoop })
  /** The first picture of a film that shows what stood from `ms` of the take on: fifteen pictures a second. */
  const pictureFrom = (ms: number): number => Math.ceil((ms * 15) / 1000)
  const inked = async (gif: Buffer, index: number, ink: string, on: { x: number; y: number }, reach: number) => inkNear(await pictureOf(page, gif, index), ink, inPicture(on), reach)
  // The highlight stands at the shape in the pictures of the moment at which the pointer rested on it, and in none before it or after it.
  const [shapeCame, shapeGone] = [pictureFrom(onShape.came), pictureFrom(onShape.gone)]
  expect(shapeCame).toBeGreaterThan(0)
  expect(shapeGone).toBeGreaterThan(shapeCame + 1)
  expect(await inked(shown.bytes, shapeCame - 1, inks.highlight, shape.on, REACH.shape)).toBe(0)
  expect(await inked(shown.bytes, shapeCame, inks.highlight, shape.on, REACH.shape)).toBeGreaterThan(100)
  expect(await inked(shown.bytes, shapeGone - 1, inks.highlight, shape.on, REACH.shape)).toBeGreaterThan(100)
  expect(await inked(shown.bytes, shapeGone, inks.highlight, shape.on, REACH.shape)).toBe(0)
  // The films without Hover hold no highlight at the shape.
  for (const film of [without, handled]) expect(await inked(film.bytes, shapeCame, inks.highlight, shape.on, REACH.shape)).toBe(0)
  /** A line is thin: its mark is read against the same picture of the film of the canvas alone. */
  const marked = async (index: number, ink: string, on: { x: number; y: number }, film = shown) => inkedBeside(await pictureOf(page, film.bytes, index), await pictureOf(page, without.bytes, index), ink, inPicture(on), REACH.line)
  // The connector is drawn toward the ink of the highlight in the pictures of the moment at which the pointer rested on it, and in none before it or after it.
  const [lineCame, lineGone] = [pictureFrom(onLine.came), pictureFrom(onLine.gone)]
  expect(lineGone).toBeGreaterThan(lineCame + 1)
  expect(await marked(lineCame - 1, inks.highlight, line.on)).toBe(0)
  expect(await marked(lineCame, inks.highlight, line.on)).toBeGreaterThan(10)
  expect(await marked(lineGone - 1, inks.highlight, line.on)).toBeGreaterThan(10)
  expect(await marked(lineGone, inks.highlight, line.on)).toBe(0)
  expect(await marked(lineCame, inks.highlight, line.on, handled)).toBe(0)
  // The picked loop is drawn toward the ink of a selection from the pick to the last picture, and in none before it: the pick that the person still holds at the saving is in no picture.
  const loopCame = pictureFrom(picked.came)
  expect(loopCame).toBeLessThan(said.pictures)
  expect(await marked(loopCame - 1, inks.selection, onLoop)).toBe(0)
  expect(await marked(loopCame, inks.selection, onLoop)).toBeGreaterThan(8)
  // The picked loop is of the tick Handles.
  expect(await marked(loopCame, inks.selection, onLoop, handled)).toBeGreaterThan(8)
  expect(await marked(said.pictures - 1, inks.selection, onLoop)).toBeGreaterThan(8)
  expect(errors).toEqual([])
})

/** How many pixels of a box of a picture differ from a colour (as #rrggbb) by more than 24 in a channel. */
function offColour(picture: Picture, colour: string, box: { left: number; top: number; right: number; bottom: number }): number {
  const ground = [1, 3, 5].map((from) => Number.parseInt(colour.slice(from, from + 2), 16))
  let pixels = 0
  for (let y = box.top; y < box.bottom; y += 1) {
    for (let x = box.left; x < box.right; x += 1) {
      const from = (y * picture.width + x) * 4
      if (ground.some((channel, which) => Math.abs(picture.data[from + which] - channel) > 24)) pixels += 1
    }
  }
  return pixels
}

/** How many pixels of a box differ between two pictures by more than 24 in a channel. */
function differIn(one: Picture, other: Picture, box: { left: number; top: number; right: number; bottom: number }): number {
  let pixels = 0
  for (let y = box.top; y < box.bottom; y += 1) {
    for (let x = box.left; x < box.right; x += 1) {
      const from = (y * one.width + x) * 4
      if ([0, 1, 2].some((channel) => Math.abs(one.data[from + channel] - other.data[from + channel]) > 24)) pixels += 1
    }
  }
  return pixels
}

/** A part of the page as it stands, as its pixels, and where the run names a folder for a look, as a file of this name there. */
async function pictureOfPage(page: Page, clip: { x: number; y: number; width: number; height: number }, name: string): Promise<Picture> {
  const look = process.env.RECORD_KINDS_LOOK
  const shot = await page.screenshot({ clip, ...(look && { path: join(look, name) }) })
  const { pixels, width, height } = await page.evaluate(async (text) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))], { type: 'image/png' }))
    const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')!
    pen.drawImage(image, 0, 0)
    const drawn = pen.getImageData(0, 0, image.width, image.height)
    let letters = ''
    for (let from = 0; from < drawn.data.length; from += 0x8000) letters += String.fromCharCode(...drawn.data.subarray(from, from + 0x8000))
    return { pixels: btoa(letters), width: drawn.width, height: drawn.height }
  }, shot.toString('base64'))
  return { data: Buffer.from(pixels, 'base64'), width, height }
}

const LOOPS_IN_3D = 'app=basic&sample=loops-through&mode=3d&shell=lean'

test('View cube and layer is the word of the tick for a take in the 3D view that holds nothing else, View cube where the sheets of the layers were hidden, and a take in the flat view that holds nothing is offered no tick; for a take in the 3D view in which a loop was picked and the view was turned, a GIF saved with the tick Handles holds a handle at each of the two feet of the loop after the pick and the view cube in the corner of the stage in every picture, turned as the view turned, and a GIF saved without it holds neither (the case reads modules of the sources inside the page)', async ({ page }) => {
  const errors = await openApp(page, LOOPS_IN_3D)
  await viewAtRest(page)
  // No grid on the drawing: the tick is of the view cube and of what was picked alone.
  await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ showGrid: false }))
  const tick = (word: string) => exportWindow(page).getByRole('switch', { name: word, exact: true })
  const TICKS = ['View cube', 'View cube and layer', 'Grid', 'Handles', 'Handles and grid']
  const turnTo = async (mode: '2d' | '3d'): Promise<void> => {
    await page.evaluate((to) => window.__app.useUI.getState().setViewMode(to), mode)
    await viewAtRest(page)
  }
  /** The words of the ticks of the tools that the window offers for the take in hand; the take is then let go. */
  const offered = async (): Promise<string[]> => {
    await openOnTake(page)
    await kind(page, 'gif').click()
    await expect(exportButton(page)).toBeVisible()
    const words: string[] = []
    for (const word of TICKS) if ((await tick(word).count()) > 0) words.push(word)
    return words
  }
  const letGo = async (): Promise<void> => {
    await page.keyboard.press('Escape')
    await corner(page).getByRole('button', { name: DISCARD }).click()
  }

  // A take in the 3D view in which the pointer never comes onto the canvas: the film can show the cube and the layer in hand.
  await recorded(page, () => page.waitForTimeout(400))
  expect(await offered()).toEqual(['View cube and layer'])
  await expect(tick('View cube and layer')).not.toBeChecked()
  await expect(exportWindow(page).getByText('Draws the view cube and the frame of the layer you were on.')).toBeVisible()
  await letGo()
  // The same take with the sheets of the layers hidden: there is no frame to draw.
  const sheets = (showLayerPlanes: boolean) => page.evaluate((show) => window.__app.useDoc.getState().updateSettings({ showLayerPlanes: show }), showLayerPlanes)
  await sheets(false)
  await recorded(page, () => page.waitForTimeout(400))
  expect(await offered()).toEqual(['View cube'])
  await expect(exportWindow(page).getByText('Draws the view cube where the recording showed it.')).toBeVisible()
  await letGo()
  await sheets(true)
  // The same take in the flat view: no film of it can show a tool, and no tick of the tools is offered.
  await turnTo('2d')
  await recorded(page, () => page.waitForTimeout(400))
  expect(await offered()).toEqual([])
  await letGo()
  await turnTo('3d')

  await expect.poll(() => homeLoopCount(page)).toBeGreaterThan(0)
  const loop: string = await page.evaluate(() => {
    const all = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): { userData: { homeLoopsDrawn?: Map<string, unknown> } } | undefined }).getObjectByName('home-loops')
    return [...(all?.userData.homeLoopsDrawn?.keys() ?? [])][0]
  })
  const [onLoop] = await homeLoopSeenClear(page, loop, 'line')
  expect(onLoop).toBeDefined()
  const stage = (await page.locator('canvas').first().boundingBox())!
  // The take: a press picks the loop on its arch, and then a drag with the right button turns the view.
  await recorded(page, async () => {
    await page.waitForTimeout(400)
    await page.mouse.move(onLoop.x, onLoop.y, { steps: 4 })
    await page.mouse.click(onLoop.x, onLoop.y)
    await page.waitForTimeout(500)
    const from = { x: stage.x + 80, y: stage.y + stage.height - 40 }
    await page.mouse.move(from.x, from.y, { steps: 3 })
    await page.mouse.down({ button: 'right' })
    await page.mouse.move(from.x + 90, from.y - 10, { steps: 6 })
    await page.mouse.move(from.x + 180, from.y - 20, { steps: 6 })
    await page.mouse.up({ button: 'right' })
    await page.waitForTimeout(500)
  })
  const held: { pickedAt: number; turned: number; selected: boolean } = await page.evaluate(async (id) => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    const take = useTake.getState().take as { hover?: Array<{ ms: number; is: { loopId: string | null } }>; poses: unknown[]; selection?: unknown[] }
    return { pickedAt: take.hover?.find((entry) => entry.is.loopId === id)?.ms ?? -1, turned: take.poses.length, selected: take.selection !== undefined }
  }, loop)
  expect(held.pickedAt).toBeGreaterThan(0)
  expect(held.turned).toBeGreaterThan(3)
  expect(held.selected).toBe(false)
  // The person still holds the loop picked, and the view rests where the take ended: its two feet on the page are those of the last picture.
  const feet: Array<{ x: number; y: number }> = await page.evaluate(async () => {
    const { handleScreenPoints } = await import('/src/scene/handles/registry.ts' as string)
    return (handleScreenPoints() as Array<{ id: string; x: number; y: number }>).filter(({ id }) => id.startsWith('loopEnd:')).map(({ x, y }) => ({ x, y }))
  })
  expect(feet).toHaveLength(2)
  const atWork = await pictureOfPage(page, stage, 'cube-work.png')
  const ground: string = await page.evaluate(() => window.__app.useDoc.getState().doc.settings.background)

  // The take as a recording of before holds it, without the layer in hand: its film draws the cube and what was picked alone.
  await page.evaluate(async () => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    const { layer, ...before } = useTake.getState().take as { layer?: unknown[] }
    if (!layer) throw new Error('the take does not say which layer was in hand')
    useTake.setState({ take: before })
  })
  expect(await offered()).toEqual(['Handles'])
  await expect(tick('Handles')).not.toBeChecked()
  await expect(exportWindow(page).getByText('Draws the view cube, the handles and the dots to connect from.')).toBeVisible()
  // Hover is on until a person turns it off: these two films are read for the tick of this case alone.
  await hoverOff(page)
  const without = await savedFilm(page)
  await openOnTake(page)
  await tick('Handles').focus()
  await page.keyboard.press('Space')
  await expect(tick('Handles')).toBeChecked()
  const shown = await savedFilm(page)

  const said = gifSaid(shown.bytes)
  expect(gifSaid(without.bytes)).toEqual(said)
  const last = said.pictures - 1
  const pickFrom = Math.ceil((held.pickedAt * 15) / 1000)
  expect(pickFrom).toBeGreaterThan(0)
  expect(pickFrom).toBeLessThan(last)
  /** The corner of the stage that the view cube keeps, in the picture. */
  const cubeCorner = { left: said.width - 120, top: 0, right: said.width, bottom: 120 }
  /** The middle of the round handle that stands on a foot of the loop: six pixels by six of the eight that it is across. */
  const middleOf = ({ x, y }: { x: number; y: number }) => ({ left: Math.round(x - stage.x) - 3, top: Math.round(y - stage.y) - 3, right: Math.round(x - stage.x) + 3, bottom: Math.round(y - stage.y) + 3 })
  const cubeInk: number[] = []
  const bareInk: number[] = []
  for (let index = 0; index <= last; index += 1) {
    cubeInk.push(offColour(await pictureOf(page, shown.bytes, index), ground, cubeCorner))
    bareInk.push(offColour(await pictureOf(page, without.bytes, index), ground, cubeCorner))
  }
  const [first, beforePick, atEnd, bareAtEnd] = [await pictureOf(page, shown.bytes, 0), await pictureOf(page, shown.bytes, pickFrom - 1), await pictureOf(page, shown.bytes, last), await pictureOf(page, without.bytes, last)]
  expect([atWork.width, atWork.height]).toEqual([said.width, said.height])
  /** On each foot: how many of the 36 pixels of the last picture of each film differ from the canvas at work, which wears the handles of the loop that the person still holds picked. */
  const handles = feet.map((foot) => ({ shown: differIn(atEnd, atWork, middleOf(foot)), bare: differIn(bareAtEnd, atWork, middleOf(foot)) }))
  const cube = { turned: differIn(first, atEnd, cubeCorner), firstFromWork: differIn(first, atWork, cubeCorner), lastFromWork: differIn(atEnd, atWork, cubeCorner) }
  const read = { ...said, held, stage, feet, pickFrom, cubeInk, bareInk, handles, cube }
  keepForALook(without.path, 'cube-off.gif', read)
  keepForALook(shown.path, 'cube-on.gif', read)
  // The view cube stands in the corner of the stage in every picture of the film with the tick, and in none of the film without it.
  expect(Math.min(...cubeInk)).toBeGreaterThan(300)
  expect(Math.max(...bareInk)).toBe(0)
  // It is turned as the view turned: its corner differs between the first picture and the last, and in the last it is the cube of the canvas at work, whose view rests where the take ended.
  expect(cube.turned).toBeGreaterThan(150)
  expect(cube.lastFromWork).toBeLessThan(cube.firstFromWork / 4)
  // A handle stands at each foot of the picked loop in the last picture of the film with the tick, as on the canvas at work; the film without the tick holds none there.
  for (const foot of handles) {
    expect(foot.shown).toBeLessThanOrEqual(4)
    expect(foot.bare).toBeGreaterThanOrEqual(24)
  }
  // Before the pick the two films differ in the corner of the cube alone.
  const apartBefore = await differAt(page, shown.bytes, without.bytes, pickFrom - 1)
  expect(apartBefore).not.toBeNull()
  expect([apartBefore!.left >= cubeCorner.left, apartBefore!.bottom <= cubeCorner.bottom]).toEqual([true, true])
  expect(beforePick.width).toBe(said.width)
  expect(errors).toEqual([])
})

/** A press shop: four machines on one floor that shows no grid; the press and the oven are in no group, the saw and the drill are one group. */
const MACHINES: Record<string, { label: string; x: number; z: number; groupId?: string }> = {
  press: { label: 'Press', x: -300, z: -60 },
  oven: { label: 'Oven', x: -20, z: 110 },
  saw: { label: 'Saw', x: 280, z: -150, groupId: 'cutting' },
  drill: { label: 'Drill', x: 280, z: 40, groupId: 'cutting' },
}
const pressShop = () => ({
  format: 'superglass',
  version: 1,
  id: 'd_press_shop',
  name: 'The press shop',
  settings: { background: '#eef1f5', layerSpacing: 240, showLayerPlanes: true, showGrid: false, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } },
  layers: [{ id: 'l_floor', name: 'Floor', visible: true, locked: false, color: '#8a8f98' }],
  groundLayerId: 'l_floor',
  views: [],
  nodes: Object.fromEntries(
    Object.entries(MACHINES).map(([id, { label, x, z, groupId }]) => [
      id,
      { id, layerId: 'l_floor', kind: 'box', label, position: { x, z }, lift: 0, size: { width: 140, depth: 90, height: 60 }, rotation: 0, ...(groupId ? { groupId } : {}), style: { fill: '#8a8f98', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 } },
    ]),
  ),
  edges: {},
})

/** The middle of the pixels of a picture that are drawn in `ink` within `reach` pixels of a place, and how many they are. */
function inkMiddle(picture: Picture, ink: string, at: { x: number; y: number }, reach: number): { x: number; y: number; pixels: number } {
  const wanted = [1, 3, 5].map((from) => Number.parseInt(ink.slice(from, from + 2), 16))
  let [pixels, sumX, sumY] = [0, 0, 0]
  for (let y = Math.max(0, Math.round(at.y - reach)); y < Math.min(picture.height, at.y + reach); y += 1) {
    for (let x = Math.max(0, Math.round(at.x - reach)); x < Math.min(picture.width, at.x + reach); x += 1) {
      const from = (y * picture.width + x) * 4
      if (!wanted.every((channel, which) => Math.abs(picture.data[from + which] - channel) <= 40)) continue
      pixels += 1
      sumX += x
      sumY += y
    }
  }
  return { x: pixels ? sumX / pixels : 0, y: pixels ? sumY / pixels : 0, pixels }
}

test('Handles shows the move arrows of several selected shapes for a take in the 3D view: a GIF saved with the tick holds the red and the green of the arrows at the middle of the two shapes in every picture from the second selection on, turned as the view turned, and none before the first selection; a GIF saved without the tick holds none (the case reads the take, the palette of the handles and the middle of several shapes from the sources in the page)', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=3d&shell=lean')
  await page.evaluate((drawing) => window.__app.useDoc.getState().setDocument(drawing as never), pressShop())
  await expect.poll(() => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))).toEqual(Object.keys(MACHINES))
  await page.evaluate(() => window.__app.bridge.camera.fit('all'))
  await viewAtRest(page)
  const PAIR = ['press', 'oven']
  const stage = (await page.locator('canvas').first().boundingBox())!
  const ink: { red: string; green: string } = await page.evaluate(async () => {
    const { handlePalette } = await import('/src/scene/handles/palette.ts' as string)
    const { x, y } = handlePalette(window.__app.useDoc.getState().doc.settings.background)
    return { red: x, green: y }
  })
  /** The middle of the two shapes as the camera of the page shows it now, in a picture of a film as recorded: the canvas is the picture. */
  const middle = (): Promise<{ x: number; y: number }> =>
    page.evaluate(async (ids) => {
      const { centreOfSeveral } = await import('/src/scene/handles/moveSet.ts' as string)
      const { doc } = window.__app.useDoc.getState()
      const at = centreOfSeveral(
        doc,
        ids.map((id) => doc.nodes[id]),
      )
      const { camera, gl } = window.__app.bridge.root!
      camera.updateMatrixWorld()
      const rect = gl.domElement.getBoundingClientRect()
      const on = camera.position.clone().set(at.x, at.y, at.z).project(camera)
      return { x: ((on.x + 1) / 2) * rect.width, y: ((1 - on.y) / 2) * rect.height }
    }, PAIR)
  const [press, oven] = [await shapeOnPage(page, 'press'), await shapeOnPage(page, 'oven')]
  const atFirst = await middle()

  // The take: a click selects the press, a click with Shift adds the oven, and then a drag with the right button turns the view.
  await recorded(page, async () => {
    await page.waitForTimeout(400)
    await page.mouse.click(press.x, press.y)
    await page.waitForTimeout(500)
    await page.keyboard.down('Shift')
    await page.mouse.click(oven.x, oven.y)
    await page.keyboard.up('Shift')
    await page.waitForTimeout(500)
    const from = { x: stage.x + 80, y: stage.y + stage.height - 40 }
    await page.mouse.move(from.x, from.y, { steps: 3 })
    await page.mouse.down({ button: 'right' })
    await page.mouse.move(from.x + 90, from.y - 10, { steps: 6 })
    await page.mouse.move(from.x + 180, from.y - 20, { steps: 6 })
    await page.mouse.up({ button: 'right' })
    await page.waitForTimeout(500)
  })
  const track: Array<{ ms: number; shapes: string[] }> = await page.evaluate(async () => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    const take = useTake.getState().take as { selection?: Array<{ ms: number; is: { nodeIds: string[] } }> } | null
    return (take?.selection ?? []).map((entry) => ({ ms: entry.ms, shapes: entry.is.nodeIds }))
  })
  expect(track.map((entry) => entry.shapes)).toEqual([['press'], PAIR])
  // The view rests where the take ended: the middle of the two shapes on the page is that of the last picture.
  const atLast = await middle()

  const tick = exportWindow(page).getByRole('switch', { name: 'Handles', exact: true })
  await openOnTake(page)
  await kind(page, 'gif').click()
  await expect(tick).not.toBeChecked()
  await expect(exportWindow(page).getByText('Draws the view cube, the handles and the dots to connect from.')).toBeVisible()
  // Hover is on until a person turns it off: these two films are read for the tick of this case alone.
  await hoverOff(page)
  const without = await savedFilm(page)
  await openOnTake(page)
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  const shown = await savedFilm(page)

  const said = gifSaid(shown.bytes)
  expect(gifSaid(without.bytes)).toEqual(said)
  const last = said.pictures - 1
  const [one, several] = track.map((entry) => Math.ceil((entry.ms * 15) / 1000))
  expect(one).toBeGreaterThan(1)
  expect(several).toBeGreaterThan(one)
  expect(several).toBeLessThan(last)
  // An arrow reaches 56 pixels from the middle of the shapes, and the middle travels as the view turns: one box holds every place of it.
  const centre = { x: (atFirst.x + atLast.x) / 2, y: (atFirst.y + atLast.y) / 2 }
  const REACH = 80 + Math.max(Math.abs(atFirst.x - atLast.x), Math.abs(atFirst.y - atLast.y)) / 2
  const arrows = { red: [] as number[], green: [] as number[] }
  const bare = { red: [] as number[], green: [] as number[] }
  for (let index = 0; index <= last; index += 1) {
    const [on, off] = [await pictureOf(page, shown.bytes, index), await pictureOf(page, without.bytes, index)]
    arrows.red.push(inkNear(on, ink.red, centre, REACH))
    arrows.green.push(inkNear(on, ink.green, centre, REACH))
    bare.red.push(inkNear(off, ink.red, centre, REACH))
    bare.green.push(inkNear(off, ink.green, centre, REACH))
  }
  const [came, ended] = [await pictureOf(page, shown.bytes, several), await pictureOf(page, shown.bytes, last)]
  const redAt = { first: inkMiddle(came, ink.red, atFirst, 80), last: inkMiddle(ended, ink.red, atLast, 80) }
  const greenAt = { first: inkMiddle(came, ink.green, atFirst, 80), last: inkMiddle(ended, ink.green, atLast, 80) }
  const read = { ...said, track, stage, ink, atFirst, atLast, several, arrows, bare, redAt, greenAt }
  keepForALook(without.path, 'several-off.gif', read)
  keepForALook(shown.path, 'several-on.gif', read)
  // The red arrow and the green arrow stand in every picture from the second selection on, and in none before the first: between the two the one shape wears its own arrows beside it.
  expect(Math.min(...arrows.red.slice(several))).toBeGreaterThan(30)
  expect(Math.min(...arrows.green.slice(several))).toBeGreaterThan(30)
  expect(Math.max(...arrows.red.slice(0, one), ...arrows.green.slice(0, one))).toBe(0)
  // The film without the tick holds none.
  expect(Math.max(...bare.red, ...bare.green)).toBe(0)
  // The arrows stand at the middle of the two shapes in the first such picture and in the last, and the red arrow has turned with the view between them.
  expect(redAt.first.pixels).toBeGreaterThan(30)
  expect(redAt.last.pixels).toBeGreaterThan(30)
  // The green arrow stands up from the middle of the shapes in both.
  for (const [green, at] of [[greenAt.first, atFirst], [greenAt.last, atLast]] as const) expect([Math.abs(green.x - at.x) < 12, at.y - green.y > 15, at.y - green.y < 56]).toEqual([true, true, true])
  const turned = Math.hypot(redAt.last.x - atLast.x - (redAt.first.x - atFirst.x), redAt.last.y - atLast.y - (redAt.first.y - atFirst.y))
  expect(turned).toBeGreaterThan(10)
  expect(errors).toEqual([])
})

/** A print room: a plotter and a cutter on one pale floor that shows no grid, in no group. */
const printRoom = () => ({
  format: 'superglass',
  version: 1,
  id: 'd_print_room',
  name: 'The print room',
  settings: { background: '#eef1f5', layerSpacing: 240, showLayerPlanes: true, showGrid: false, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } },
  layers: [{ id: 'l_room', name: 'Room', visible: true, locked: false, color: '#8a8f98' }],
  groundLayerId: 'l_room',
  views: [],
  nodes: Object.fromEntries(
    (
      [
        ['plotter', 'Plotter', -170, 40],
        ['cutter', 'Cutter', 190, -70],
      ] as const
    ).map(([id, label, x, z]) => [
      id,
      { id, layerId: 'l_room', kind: 'box', label, position: { x, z }, lift: 0, size: { width: 150, depth: 100, height: 70 }, rotation: 0, style: { fill: '#8a8f98', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 } },
    ]),
  ),
  edges: {},
})

test('Handles shows the move arrows and the handle of the height beside one selected shape for a take in the 3D view, at the corner that the view of each picture gives, and the handle of the heights of two: a GIF saved with the tick holds their ink beside the shape before the view turns past a corner and at the other corner after it, and beside the shape selected last from the second selection on; a GIF saved without the tick holds none (the case reads the take, the palette of the handles and where the handles stand from the sources in the page)', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=3d&shell=lean')
  await page.evaluate((drawing) => window.__app.useDoc.getState().setDocument(drawing as never), printRoom())
  await expect.poll(() => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))).toEqual(['plotter', 'cutter'])
  await page.evaluate(() => window.__app.bridge.camera.fit('all'))
  await viewAtRest(page)
  const stage = (await page.locator('canvas').first().boundingBox())!
  const ink: { red: string; green: string; line: string } = await page.evaluate(async () => {
    const { handlePalette } = await import('/src/scene/handles/palette.ts' as string)
    const { x, y, line } = handlePalette(window.__app.useDoc.getState().doc.settings.background)
    return { red: x, green: y, line }
  })
  type OnPicture = { x: number; y: number }
  /**
   * Where the camera of the page gives what stands beside a shape now, in a picture of a film as recorded (the
   * canvas is the picture): the corner as two letters, the place of the move arrows outside it, and the foot of
   * the upright handle outside the corner opposite.
   */
  const beside = (id: string): Promise<{ corner: string; arrows: OnPicture; foot: OnPicture }> =>
    page.evaluate(async (shape) => {
      const { gizmoStand, standCorner } = await import('/src/scene/handles/crowding.ts' as string)
      const { heightHandleAt } = await import('/src/scene/handles/heightStand.ts' as string)
      const { offsetPoint } = await import('/src/scene/handles/pointer.ts' as string)
      const { footprintBounds, nodeTopY } = await import('/src/model/geometry.ts' as string)
      const { doc } = window.__app.useDoc.getState()
      const node = doc.nodes[shape]
      const { camera, gl, size } = window.__app.bridge.root!
      camera.updateMatrixWorld()
      const rect = gl.domElement.getBoundingClientRect()
      const onPicture = (at: { x: number; y: number; z: number }) => {
        const on = camera.position.clone().set(at.x, at.y, at.z).project(camera)
        return { x: ((on.x + 1) / 2) * rect.width, y: ((1 - on.y) / 2) * rect.height }
      }
      const top = nodeTopY(doc, node)
      const stand = gizmoStand(footprintBounds(node))
      const arrows = offsetPoint({ x: stand.corner.x, y: top, z: stand.corner.z }, { x: stand.outset.x, y: 0, z: stand.outset.z })
      const upright = heightHandleAt(node, top, { camera, viewportHeight: size.height })
      return { corner: standCorner(), arrows: onPicture(arrows), foot: onPicture(upright.foot) }
    }, id)
  /** The middle of the two shapes as the camera of the page shows it now. */
  const middle = (): Promise<OnPicture> =>
    page.evaluate(async () => {
      const { centreOfSeveral } = await import('/src/scene/handles/moveSet.ts' as string)
      const { doc } = window.__app.useDoc.getState()
      const at = centreOfSeveral(doc, Object.values(doc.nodes))
      const { camera, gl } = window.__app.bridge.root!
      camera.updateMatrixWorld()
      const rect = gl.domElement.getBoundingClientRect()
      const on = camera.position.clone().set(at.x, at.y, at.z).project(camera)
      return { x: ((on.x + 1) / 2) * rect.width, y: ((1 - on.y) / 2) * rect.height }
    })
  /** Where the camera of the page gives the foot of the one upright handle of the two shapes now, borne by this one of them, and whether that is at its left. */
  const footOfTwo = (id: string): Promise<{ foot: OnPicture; left: boolean }> =>
    page.evaluate(async (shape) => {
      const { heightOfSeveralAt } = await import('/src/scene/handles/heightStand.ts' as string)
      const { centreOfSeveral } = await import('/src/scene/handles/moveSet.ts' as string)
      const { nodeBaseY, nodeTopY } = await import('/src/model/geometry.ts' as string)
      const { doc } = window.__app.useDoc.getState()
      const node = doc.nodes[shape]
      const { camera, gl, size } = window.__app.bridge.root!
      camera.updateMatrixWorld()
      const rect = gl.domElement.getBoundingClientRect()
      const upright = heightOfSeveralAt(node, nodeBaseY(doc, node), nodeTopY(doc, node), centreOfSeveral(doc, Object.values(doc.nodes)), { camera, viewportHeight: size.height })
      const on = camera.position.clone().set(upright.foot.x, upright.foot.y, upright.foot.z).project(camera)
      return { foot: { x: ((on.x + 1) / 2) * rect.width, y: ((1 - on.y) / 2) * rect.height }, left: upright.left }
    }, id)
  const plotter = await shapeOnPage(page, 'plotter')
  const before = await beside('plotter')
  let after = before

  // The take: a click selects the plotter, a drag with the right button turns the view past a corner, and a click with Shift adds the cutter.
  await recorded(page, async () => {
    await page.waitForTimeout(400)
    await page.mouse.click(plotter.x, plotter.y)
    await page.waitForTimeout(600)
    const from = { x: stage.x + 80, y: stage.y + stage.height - 40 }
    await page.mouse.move(from.x, from.y, { steps: 3 })
    await page.mouse.down({ button: 'right' })
    for (let step = 1; step <= 4; step += 1) await page.mouse.move(from.x + step * 90, from.y - step * 5, { steps: 6 })
    await page.mouse.up({ button: 'right' })
    await page.waitForTimeout(400)
    await viewAtRest(page)
    after = await beside('plotter')
    const cutter = await shapeOnPage(page, 'cutter')
    await page.keyboard.down('Shift')
    await page.mouse.click(cutter.x, cutter.y)
    await page.keyboard.up('Shift')
    await page.waitForTimeout(600)
  })
  // The view came to another corner beside the plotter: else the case holds nothing of the corner.
  expect(after.corner).not.toBe(before.corner)
  const held: { selected: Array<{ ms: number; shapes: string[] }>; posed: number[] } = await page.evaluate(async () => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    const take = useTake.getState().take as { selection?: Array<{ ms: number; is: { nodeIds: string[] } }>; poses: Array<{ ms: number }> } | null
    return { selected: (take?.selection ?? []).map((entry) => ({ ms: entry.ms, shapes: entry.is.nodeIds })), posed: (take?.poses ?? []).map((entry) => entry.ms) }
  })
  expect(held.selected.map((entry) => entry.shapes)).toEqual([['plotter'], ['plotter', 'cutter']])
  // The view rests where the take ended: what stands beside the cutter and the middle of the two on the page are those of the last picture.
  const [pair, last] = [await middle(), await footOfTwo('cutter')]

  const tick = exportWindow(page).getByRole('switch', { name: 'Handles', exact: true })
  await openOnTake(page)
  await kind(page, 'gif').click()
  await expect(tick).not.toBeChecked()
  // Hover is on until a person turns it off: these two films are read for the tick of this case alone.
  await hoverOff(page)
  const without = await savedFilm(page)
  await openOnTake(page)
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  const shown = await savedFilm(page)

  const said = gifSaid(shown.bytes)
  expect(gifSaid(without.bytes)).toEqual(said)
  /** The first picture of a film that shows what stood from `ms` of the take on: fifteen pictures a second. */
  const pictureFrom = (ms: number): number => Math.ceil((ms * 15) / 1000)
  const [one, two] = held.selected.map((entry) => pictureFrom(entry.ms))
  const turned = held.posed.filter((ms) => ms > held.selected[0].ms && ms < held.selected[1].ms)
  expect(turned.length).toBeGreaterThan(0)
  // The pictures in which the one shape is selected: before the view turns, while it turns, and after it has come to rest.
  const [turnsFrom, restsFrom] = [Math.floor((turned[0] * 15) / 1000), pictureFrom(turned[turned.length - 1]) + 1]
  expect([one > 1, turnsFrom > one, restsFrom < two, two < said.pictures - 1]).toEqual([true, true, true, true])
  /** The upright handle stands on its foot, 14 pixels tall above it. */
  const upright = (foot: OnPicture): OnPicture => ({ x: foot.x, y: foot.y - 14 })
  /** What a picture holds of the tools: the green arrow near where the arrows stand, the red one, and the ink of the upright handle in its box. */
  const tools = (picture: Picture, at: { arrows: OnPicture; foot: OnPicture }) => {
    const green = inkMiddle(picture, ink.green, at.arrows, 64)
    const arrowsOnUpright = inkNear(picture, ink.green, upright(at.foot), 16) + inkNear(picture, ink.red, upright(at.foot), 16)
    return { green: green.pixels, red: inkNear(picture, ink.red, at.arrows, 64), upright: inkNear(picture, ink.line, upright(at.foot), 16), arrowsOnUpright, greenStandsUp: green.pixels > 0 && Math.abs(green.x - at.arrows.x) < 12 && at.arrows.y - green.y > 15 && at.arrows.y - green.y < 56 }
  }
  const twoAt = { arrows: pair, foot: last.foot }
  const read: Array<{ index: number; stretch: string; on: ReturnType<typeof tools>; off: ReturnType<typeof tools> }> = []
  /** While the view turns the plotter travels across the picture, and nothing but its arrows is green: the whole picture is read. */
  const anywhere = { x: said.width / 2, y: said.height / 2 }
  const whileItTurns: number[] = []
  for (let index = 0; index < said.pictures; index += 1) {
    const [on, off] = [await pictureOf(page, shown.bytes, index), await pictureOf(page, without.bytes, index)]
    const stretch = index < one ? 'nothing selected' : index < turnsFrom ? 'before the turn' : index < restsFrom ? 'the turn' : index < two ? 'after the turn' : 'two selected'
    const at = stretch === 'two selected' ? twoAt : stretch === 'after the turn' ? after : before
    read.push({ index, stretch, on: tools(on, at), off: tools(off, at) })
    // The arrow that points up is seen from every side; an arrow along the floor steps aside where the view looks along it, as at work.
    if (stretch === 'the turn') whileItTurns.push(inkNear(on, ink.green, anywhere, said.width))
  }
  keepForALook(without.path, 'beside-off.gif', { ...said, held, stage, ink, before, after, pair, last, one, two, turnsFrom, restsFrom, whileItTurns, read })
  keepForALook(shown.path, 'beside-on.gif', { ...said, held, stage, ink, before, after, pair, last, one, two, turnsFrom, restsFrom, whileItTurns, read })
  const of = (stretch: string) => read.filter((picture) => picture.stretch === stretch)
  // Before anything is selected the film holds no arrow, and the film without the tick holds none of the tools in any picture.
  expect(Math.max(...of('nothing selected').map(({ on }) => on.green + on.red))).toBe(0)
  expect(Math.max(...read.map(({ off }) => off.green + off.red + off.upright))).toBe(0)
  // The one shape wears its arrows and its upright handle in every picture: at the corner before the turn, and at the other corner after it.
  for (const stretch of ['before the turn', 'after the turn', 'two selected']) {
    expect(of(stretch).length).toBeGreaterThan(1)
    expect(Math.min(...of(stretch).map(({ on }) => on.green))).toBeGreaterThan(30)
    expect(Math.min(...of(stretch).map(({ on }) => on.red))).toBeGreaterThan(20)
    expect(Math.min(...of(stretch).map(({ on }) => on.upright))).toBeGreaterThan(20)
    expect(of(stretch).filter(({ on }) => !on.greenStandsUp)).toEqual([])
  }
  // The upright handle of the two stands clear of their arrows: its box holds no green and no red.
  expect(Math.max(...of('two selected').map(({ on }) => on.arrowsOnUpright))).toBe(0)
  // While the view turns the green arrow stands in every picture.
  expect(Math.min(...whileItTurns)).toBeGreaterThan(30)
  expect(errors).toEqual([])
})

/** A dairy: a churn and a vat on one pale floor that shows no grid, in no group and with no connector. */
const dairy = () => ({
  format: 'superglass',
  version: 1,
  id: 'd_dairy',
  name: 'The dairy',
  settings: { background: '#eef1f5', layerSpacing: 240, showLayerPlanes: true, showGrid: false, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } },
  layers: [{ id: 'l_floor', name: 'Floor', visible: true, locked: false, color: '#8a8f98' }],
  groundLayerId: 'l_floor',
  views: [],
  nodes: Object.fromEntries(
    (
      [
        ['churn', 'Churn', -210, 50],
        ['vat', 'Vat', 230, -40],
      ] as const
    ).map(([id, label, x, z]) => [
      id,
      { id, layerId: 'l_floor', kind: 'box', label, position: { x, z }, lift: 0, size: { width: 140, depth: 90, height: 60 }, rotation: 0, style: { fill: '#8a8f98', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 } },
    ]),
  ),
  edges: {},
})

test('Handles shows the four connection dots round the shape that the pointer rested on and round the one shape that was selected: a GIF saved with the tick holds the ink of a selection at each of the four places of the dots of the first shape in the pictures of that rest and of the second from its selection on, and none before; a GIF saved without the tick holds none (the case reads the take, the colour of a selection and the placing of a dot from the sources in the page)', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d&shell=lean')
  await page.evaluate((drawing) => window.__app.useDoc.getState().setDocument(drawing as never), dairy())
  await expect.poll(() => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))).toEqual(['churn', 'vat'])
  await page.evaluate(() => window.__app.bridge.camera.fit('all'))
  await viewAtRest(page)
  const ink: string = await page.evaluate(async () => {
    const { selectionColor } = await import('/src/model/colors.ts' as string)
    return selectionColor(window.__app.useDoc.getState().doc.settings.background)
  })
  /** Where the placing of a dot gives the four dots of a shape for the camera of the page, in a picture of a film as recorded. */
  const dotsOf = (id: string): Promise<Array<{ x: number; y: number }>> =>
    page.evaluate(async (shape) => {
      const { placeDot } = await import('/src/scene/interaction/view/dotPlacement.ts' as string)
      const { DOT_SIDES } = await import('/src/scene/interaction/dots.ts' as string)
      const { doc } = window.__app.useDoc.getState()
      const { camera, gl, size } = window.__app.bridge.root!
      camera.updateMatrixWorld()
      const rect = gl.domElement.getBoundingClientRect()
      return (DOT_SIDES as string[]).map((side) => {
        const at = camera.position.clone()
        placeDot(doc, doc.nodes[shape], side, camera, size, at)
        const on = at.project(camera)
        return { x: ((on.x + 1) / 2) * rect.width, y: ((1 - on.y) / 2) * rect.height }
      })
    }, id)
  const [churn, vat] = [await shapeOnPage(page, 'churn'), await shapeOnPage(page, 'vat')]
  const places = { churn: await dotsOf('churn'), vat: await dotsOf('vat') }

  // The take: the pointer rests on the churn, then goes to the vat and a click selects it alone.
  await recorded(page, async () => {
    await page.waitForTimeout(500)
    await page.mouse.move(churn.x, churn.y, { steps: 4 })
    await page.waitForTimeout(700)
    await page.mouse.move(vat.x, vat.y, { steps: 4 })
    await page.mouse.click(vat.x, vat.y)
    await page.waitForTimeout(700)
  })
  const held: { rested: Array<{ ms: number; shape: string | null }>; selected: Array<{ ms: number; shapes: string[] }> } = await page.evaluate(async () => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    const take = useTake.getState().take as { hover?: Array<{ ms: number; is: { nodeId: string | null } }>; selection?: Array<{ ms: number; is: { nodeIds: string[] } }> } | null
    return { rested: (take?.hover ?? []).map((entry) => ({ ms: entry.ms, shape: entry.is.nodeId })), selected: (take?.selection ?? []).map((entry) => ({ ms: entry.ms, shapes: entry.is.nodeIds })) }
  })
  expect(held.selected.map((entry) => entry.shapes)).toEqual([['vat']])
  const came = held.rested.findIndex((entry) => entry.shape === 'churn')
  expect(came).toBeGreaterThanOrEqual(0)
  const left = held.rested.findIndex((entry, at) => at > came && entry.shape !== 'churn')
  expect(left).toBeGreaterThan(came)

  const tick = exportWindow(page).getByRole('switch', { name: 'Handles', exact: true })
  await openOnTake(page)
  await kind(page, 'gif').click()
  await expect(tick).not.toBeChecked()
  // Hover is on until a person turns it off: these two films are read for the tick of this case alone.
  await hoverOff(page)
  const without = await savedFilm(page)
  await openOnTake(page)
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  const shown = await savedFilm(page)
  const said = gifSaid(shown.bytes)
  expect(gifSaid(without.bytes)).toEqual(said)

  // Fifteen pictures a second: the pictures before the pointer came onto any shape (on its way to the churn it may cross the vat), those well inside the rest, and those after the selection.
  const [beforeTo, restFrom, restTo, selectedFrom] = [Math.floor((held.rested[0].ms * 15) / 1000), Math.ceil((held.rested[came].ms * 15) / 1000) + 1, Math.floor((held.rested[left].ms * 15) / 1000) - 1, Math.ceil((held.selected[0].ms * 15) / 1000) + 1]
  expect([beforeTo > 2, restFrom > beforeTo, restTo > restFrom, selectedFrom > restTo, selectedFrom < said.pictures - 1]).toEqual([true, true, true, true, true])
  /** The pixels in the ink of a selection in a small box at each of the four dots of a shape, fewest first. */
  const dots = (picture: Picture, shape: 'churn' | 'vat'): number[] => places[shape].map((at) => inkNear(picture, ink, at, 6)).sort((a, b) => a - b)
  const read: Array<{ index: number; stretch: string; on: { churn: number[]; vat: number[] }; off: { churn: number[]; vat: number[] } }> = []
  for (let index = 0; index < said.pictures; index += 1) {
    const stretch = index < beforeTo ? 'before' : index >= restFrom && index <= restTo ? 'the rest' : index >= selectedFrom ? 'selected' : 'between'
    if (stretch === 'between') continue
    const [on, off] = [await pictureOf(page, shown.bytes, index), await pictureOf(page, without.bytes, index)]
    read.push({ index, stretch, on: { churn: dots(on, 'churn'), vat: dots(on, 'vat') }, off: { churn: dots(off, 'churn'), vat: dots(off, 'vat') } })
  }
  keepForALook(without.path, 'dots-off.gif', { ...said, held, ink, places, beforeTo, restFrom, restTo, selectedFrom, read })
  keepForALook(shown.path, 'dots-on.gif', { ...said, held, ink, places, beforeTo, restFrom, restTo, selectedFrom, read })
  const of = (stretch: string) => read.filter((picture) => picture.stretch === stretch)
  for (const stretch of ['before', 'the rest', 'selected']) expect(of(stretch).length).toBeGreaterThan(1)
  // The film without the tick holds no dot in any picture, and the film with it none before the pointer came onto a shape.
  expect(Math.max(...read.flatMap(({ off }) => [...off.churn, ...off.vat]))).toBe(0)
  expect(Math.max(...of('before').flatMap(({ on }) => [...on.churn, ...on.vat]))).toBe(0)
  // While the pointer rests on the churn its four dots stand, and the vat has none; from the selection on the vat has its four, and the churn none.
  expect(Math.min(...of('the rest').map(({ on }) => on.churn[0]))).toBeGreaterThan(20)
  expect(Math.max(...of('the rest').flatMap(({ on }) => on.vat))).toBe(0)
  expect(Math.min(...of('selected').map(({ on }) => on.vat[0]))).toBeGreaterThan(20)
  expect(Math.max(...of('selected').flatMap(({ on }) => on.churn))).toBe(0)
  expect(errors).toEqual([])
})

/** A tannery on the floor of the dairy: the soak and the drum side by side, with room between them for a loop. */
const tannery = () => {
  const { churn, vat } = dairy().nodes
  return {
    ...dairy(),
    id: 'd_tannery',
    name: 'The tannery',
    nodes: { soak: { ...churn, id: 'soak', label: 'Soak', position: { x: -210, z: 0 } }, drum: { ...vat, id: 'drum', label: 'Drum', position: { x: 230, z: 0 } } },
  }
}
/** The colour of the loop of the tannery: far from the ink of the highlight on a pale and on a dark drawing. */
const RETAN = '#b3261e'

test('Hover is offered, and Handles is not, for a take in which a loop lit up where the pointer rested on its line with no press, and nothing else was pointed at, picked or selected: a GIF saved with it holds that line in the ink of the highlight and the dashed ring round the shape that the loop starts from in every picture of that rest, and none before the light came or after it went; a GIF saved without it holds none in any picture', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d&shell=lean')
  await page.evaluate((drawing) => window.__app.useDoc.getState().setDocument(drawing as never), tannery())
  await expect.poll(() => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))).toEqual(['soak', 'drum'])
  const loop = await page.evaluate((color) => window.__app.useDoc.getState().addHomeLoop({ home: 'soak', end: 'drum', color }), RETAN)
  expect(loop).not.toBeNull()
  await page.evaluate(() => window.__app.bridge.camera.fit('all'))
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(1)
  const inks: { highlight: string; ring: string } = await page.evaluate(async (color) => {
    const { hoverColor } = await import('/src/model/colors.ts' as string)
    const { tintOn } = await import('/src/scene/edges/tint.ts' as string)
    const background = window.__app.useDoc.getState().doc.settings.background
    return { highlight: hoverColor(background), ring: tintOn(color, background) }
  }, RETAN)
  const stage = (await page.locator('canvas').first().boundingBox())!
  const inPicture = (on: { x: number; y: number }) => ({ x: on.x - stage.x, y: on.y - stage.y })

  // The way of the pointer: from the button Record straight to the nearest place of the line that is seen clear of every shape, and from there back along that way onto the empty canvas. It crosses no shape.
  await tab(page, RECORD).click()
  const button = (await corner(page).getByRole('button', { name: RECORD }).boundingBox())!
  const from = { x: button.x + button.width / 2, y: button.y + button.height / 2 }
  const far = (on: { x: number; y: number }): number => Math.hypot(on.x - from.x, on.y - from.y)
  const [onLoop] = (await homeLoopSeenClear(page, loop!, 'line')).sort((a, b) => far(a) - far(b))
  expect(onLoop).toBeDefined()
  const BACK = 90
  const away = { x: onLoop.x + ((from.x - onLoop.x) * BACK) / far(onLoop), y: onLoop.y + ((from.y - onLoop.y) * BACK) / far(onLoop) }
  expect(far(onLoop)).toBeGreaterThan(2 * BACK)
  expect([away.x > stage.x + 10, away.x < stage.x + stage.width - 10, away.y > stage.y + 10, away.y < stage.y + stage.height - 10]).toEqual([true, true, true, true])
  // The ring stands a little outside the soak: a box round the soak that holds it whole.
  const home = await shapeOnPage(page, 'soak')
  const edge = await onPage(page, { x: -210 - 70, z: -45 })
  const REACH = { line: 12, ring: Math.max(home.x - edge.x, home.y - edge.y) + 24 }

  // The take: the pointer comes to rest on the line of the loop with no press, the loop lights, and the pointer moves on to the empty canvas.
  let atWork = 0
  await recorded(page, async () => {
    await page.waitForTimeout(500)
    await page.mouse.move(onLoop.x, onLoop.y, { steps: 4 })
    await page.waitForTimeout(500)
    // The page at work while the loop is lit: the line under the pointer is in the ink of the highlight.
    atWork = inkNear(await pictureOfPage(page, { x: stage.x, y: stage.y, width: stage.width, height: stage.height }, 'lit-at-work.png'), inks.highlight, inPicture(onLoop), REACH.line)
    await page.waitForTimeout(300)
    await page.mouse.move(away.x, away.y, { steps: 4 })
    await page.waitForTimeout(700)
  })
  expect(atWork).toBeGreaterThan(8)
  const track: Array<{ ms: number; lit: string | null; other: boolean }> = await page.evaluate(async () => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    const take = useTake.getState().take as { hover?: Array<{ ms: number; is: { nodeId: string | null; edgeId: string | null; loopId: string | null; litLoopId?: string } }>; selection?: unknown[] } | null
    if (take?.selection) throw new Error('something was selected in the take')
    return (take?.hover ?? []).map((entry) => ({ ms: entry.ms, lit: entry.is.litLoopId ?? null, other: entry.is.nodeId !== null || entry.is.edgeId !== null || entry.is.loopId !== null }))
  })
  // The track names a lit loop and nothing else: the light that came and the light that went, and 0 entries of a shape, a connector or a picked loop.
  expect(track.map((entry) => [entry.lit, entry.other])).toEqual([
    [loop, false],
    [null, false],
  ])

  // The tick is offered though nothing was selected, no shape and no connector was under the pointer and no loop was picked.
  const tick = exportWindow(page).getByRole('switch', { name: HOVER_TICK, exact: true })
  await openOnTake(page)
  await kind(page, 'gif').click()
  await expect(tick).toBeChecked()
  await expect(exportWindow(page).getByRole('switch', { name: 'Handles', exact: true })).toHaveCount(0)
  await expect(exportWindow(page).getByText(HOVER_SHOWS)).toBeVisible()
  // On until a person turns it off: the first film is without it.
  await hoverOff(page)
  const without = await savedFilm(page)
  await openOnTake(page)
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  const shown = await savedFilm(page)
  const said = gifSaid(shown.bytes)
  expect(gifSaid(without.bytes)).toEqual(said)

  // Fifteen pictures a second: the first picture that shows the light, and the first that shows it gone.
  const [came, gone] = track.map((entry) => Math.ceil((entry.ms * 15) / 1000))
  expect([came > 2, gone > came + 2, gone < said.pictures - 2]).toEqual([true, true, true])
  /**
   * A line is thin, and the ring is in the colour that the line of its loop bears where it is not lit: both are read
   * against a picture of the film without the tick. On the line the pixels that went toward the ink of the highlight;
   * in the box round the soak the pixels that went toward the colour of the loop, which the line there left.
   */
  const marks = (picture: Picture, bare: Picture) => ({ line: inkedBeside(picture, bare, inks.highlight, inPicture(onLoop), REACH.line), ring: inkedBeside(picture, bare, inks.ring, inPicture(home), REACH.ring) })
  const first = await pictureOf(page, without.bytes, 0)
  const read: Array<{ index: number; lit: boolean; on: { line: number; ring: number }; off: { line: number; ring: number } }> = []
  for (let index = 0; index < said.pictures; index += 1) {
    const bare = await pictureOf(page, without.bytes, index)
    read.push({ index, lit: index >= came && index < gone, on: marks(await pictureOf(page, shown.bytes, index), bare), off: marks(bare, first) })
  }
  const counted = { ...said, track, loop, inks, onLoop: inPicture(onLoop), home: inPicture(home), reach: REACH, came, gone, atWork, read }
  keepForALook(without.path, 'lit-off.gif', counted)
  keepForALook(shown.path, 'lit-on.gif', counted)
  const dark = read.filter((picture) => !picture.lit)
  const lit = read.filter((picture) => picture.lit)
  // The film without the tick holds no light and no ring in any picture; the film with it none before the light came and none after it went.
  expect(Math.max(...read.flatMap(({ off }) => [off.line, off.ring]))).toBe(0)
  expect(Math.max(...dark.flatMap(({ on }) => [on.line, on.ring]))).toBe(0)
  // In every picture of the rest the line is lit and the ring stands round the soak.
  expect(Math.min(...lit.map(({ on }) => on.line))).toBeGreaterThan(8)
  expect(Math.min(...lit.map(({ on }) => on.ring))).toBeGreaterThan(40)
  expect(errors).toEqual([])
})

/** What the case below changes of a drawing. */
interface Drawing {
  settings: { background: string; showGrid: boolean }
  explanations?: object
  nodes: Record<string, object>
  edges: Record<string, { label: string; explainedBy?: string }>
}

/** A pale ground, on which the dark panel of a card is told from everything else by its colour. */
const PALE = '#f4f6fa'

test('Hover shows a small card with the name of what the pointer rested on where the browser makes no photograph of the card of the app: a GIF saved with the tick holds a dark panel beside the pointer from the moment at which the card came on the canvas until it went or gave its place, for a shape with its kind and for a connector with an explanation, in the words that the card had; it holds none before and after, and a GIF saved without the tick holds none (the case keeps the photographer from the page, and reads the take and the card of a film from the sources in the page)', async ({ page }) => {
  await page.route('**/src/export/cardPhoto.ts*', (route) => route.abort())
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  // The first shape is of a kind of the Library and has a name of its own. The first connector shows an explanation: in Basic it has a card for that.
  const { line, shapes, middle } = await page.evaluate(async (background) => {
    const { useDoc } = window.__app
    const line = Object.keys(useDoc.getState().doc.edges)[0]
    useDoc.getState().apply((draft: Drawing) => {
      draft.settings.background = background
      draft.settings.showGrid = false
      draft.explanations = { why: { id: 'why', blocks: [{ block: 'text', runs: [{ text: 'Sent every morning.' }] }] } }
      draft.edges[line].explainedBy = 'why'
      draft.edges[line].label = ''
      Object.assign(Object.values(draft.nodes)[0], { label: 'Front desk', concept: 'database' })
    })
    const { getRoutes } = await import('/src/geometry/routing.ts' as string)
    const { points } = (getRoutes(useDoc.getState().doc) as Map<string, { points: Array<{ x: number; z: number }> }>).get(line)!
    const legs = points.slice(1).map((to, at) => ({ from: points[at], to, long: Math.hypot(to.x - points[at].x, to.z - points[at].z) }))
    const { from, to } = legs.sort((a, b) => b.long - a.long)[0]
    return { line, shapes: Object.keys(useDoc.getState().doc.nodes), middle: { x: from.x + (to.x - from.x) * 0.3, z: from.z + (to.z - from.z) * 0.3 } }
  }, PALE)
  await viewAtRest(page)
  const stage = (await page.locator('canvas').first().boundingBox())!
  const shape = { id: shapes[0], on: await shapeOnPage(page, shapes[0]) }
  const connector = { id: line, on: await onPage(page, middle) }
  const empty = { x: stage.x + 40, y: stage.y + stage.height - 60 }

  /** The card of the canvas, once it stands: its name and its kind. The card of a shape stays a while where the pointer has left it, so the one that `begins` with other words is waited for. */
  const onCanvas = async (begins: RegExp, name: string): Promise<string[]> => {
    const card = page.locator('.whatis')
    await expect(card.locator('.whatis__name')).toHaveText(begins)
    if (process.env.RECORD_KINDS_LOOK) await page.screenshot({ path: join(process.env.RECORD_KINDS_LOOK, name) })
    return card.locator('.whatis__name, .whatis__kind').allTextContents()
  }
  const said: string[][] = []
  await recorded(page, async () => {
    await page.mouse.move(empty.x, empty.y, { steps: 3 })
    await page.waitForTimeout(400)
    for (const [{ on }, begins, name] of [[shape, /^Front desk$/, 'card-app-shape.png'], [connector, / to /, 'card-app-connector.png']] as const) {
      await page.mouse.move(on.x, on.y, { steps: 6 })
      said.push(await onCanvas(begins, name))
      await page.waitForTimeout(700)
    }
    await page.mouse.move(empty.x, empty.y, { steps: 6 })
    await expect(page.locator('.whatis')).toHaveCount(0)
    await page.waitForTimeout(300)
  })

  interface Noted {
    ms: number
    is: { id: string } | null
  }
  const { track, cards } = await page.evaluate(async () => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    const { cardAt } = await import('/src/export/filmCard.ts' as string)
    const take = useTake.getState().take as { card: Noted[]; length: number }
    /** The words of each card of the take, in the order in which they stood. */
    const cards: string[][] = []
    for (let ms = 0; ms < take.length; ms += 10) {
      const card = cardAt(take, ms) as { name: string; kind: string } | null
      const words = card ? [card.name, card.kind].filter((word) => word !== '') : []
      if (card && cards.at(-1)?.join() !== words.join()) cards.push(words)
    }
    return { track: take.card, cards }
  })
  expect(cards).toEqual(said)
  expect(cards[0]).toHaveLength(2)

  await openOnTake(page)
  await kind(page, 'gif').click()
  const tick = exportWindow(page).getByRole('switch', { name: HOVER_TICK, exact: true })
  // On until a person turns it off: the first film is without it.
  await hoverOff(page)
  const without = await savedFilm(page)
  await openOnTake(page)
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  const shown = await savedFilm(page)
  const film = gifSaid(shown.bytes)
  expect(gifSaid(without.bytes)).toEqual(film)
  keepForALook(without.path, 'card-off.gif', { ...film, track, cards, shape, connector })
  keepForALook(shown.path, 'card-on.gif', { ...film, track, cards, shape, connector })

  /** The pictures in which the card of a thing stands: from the note of the take that it came to the next one. */
  const pictures = (id: string): { came: number; gone: number } => {
    const from = track.findIndex(({ is }) => is?.id === id)
    const at = (entry: number): number => Math.ceil((track[entry].ms * film.pictures) / film.ms)
    return { came: at(from), gone: at(from + 1) }
  }
  /** How many pixels of the paper of a card lie right of a place of the page and below it. */
  const paper = async (gif: Buffer, index: number, { on }: { on: { x: number; y: number } }) => inkNear(await pictureOf(page, gif, index), '#162946', { x: on.x - stage.x + 60, y: on.y - stage.y + 45 }, 22)
  for (const [thing, { came, gone }] of [
    [shape, pictures(shape.id)],
    [connector, pictures(connector.id)],
  ] as const) {
    expect(gone).toBeGreaterThan(came + 4)
    const bare = await paper(without.bytes, came, thing)
    // A GIF counts its time in hundredths of a second: the picture at which a card comes or goes is known to one picture.
    for (const index of [0, came - 2, gone + 1, film.pictures - 1]) expect(await paper(shown.bytes, index, thing)).toBeLessThan(bare + 40)
    for (const index of [came + 1, gone - 2]) expect(await paper(shown.bytes, index, thing)).toBeGreaterThan(bare + 400)
  }
  expect(errors).toEqual([])
})

test('Handles shows which layer was in hand for a take in the 3D view: a GIF saved with the tick holds the wide frame of the first layer until another was pressed in the list of layers, and of that one from the picture on in which it was pressed, and no frame once the view is flat; a GIF saved without the tick holds none in any picture (the case reads the take from the sources in the page)', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=3d&shell=lean')
  // Two floors, each in a colour of its own that no shape and no line of the drawing has.
  const [COPPER, PLUM] = ['#e0701a', '#b05cd8']
  const layers = await page.evaluate(
    ([copper, plum]) => {
      const { useDoc, useUI, bridge } = window.__app
      const [cellar] = useDoc.getState().doc.layers.map((layer: { id: string }) => layer.id)
      const loft = useDoc.getState().addLayer({ relativeTo: cellar, where: 'above' }) as string
      useDoc.getState().updateSettings({ showGrid: false })
      useDoc.getState().updateLayer(cellar, { name: 'Cellar', color: copper })
      useDoc.getState().updateLayer(loft, { name: 'Loft', color: plum })
      useUI.getState().setActiveLayer(cellar)
      bridge.camera.fit('all')
      return { cellar, loft }
    },
    [COPPER, PLUM],
  )
  await viewAtRest(page)
  const box = (await page.locator('canvas').first().boundingBox())!
  const stage = { x: box.x, y: box.y, width: box.width, height: box.height }
  const middle = { x: stage.width / 2, y: stage.height / 2 }
  const [shape] = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))

  /** The pixels of a picture in the colour of each layer at its full strength: a frame, and the name plate that goes with it. */
  const frames = (picture: Picture) => ({ cellar: inkNear(picture, COPPER, middle, stage.width), loft: inkNear(picture, PLUM, middle, stage.width) })
  const atWork: Array<{ cellar: number; loft: number }> = []
  await recorded(page, async () => {
    await page.waitForTimeout(700)
    const cellar = await pictureOfPage(page, stage, 'layer-app-cellar.png')
    await page.getByTestId('lean-layer').click()
    await page.locator('.lean-layers__name').filter({ hasText: 'Loft' }).click()
    await page.waitForTimeout(900)
    const loft = await pictureOfPage(page, stage, 'layer-app-loft.png')
    // The page at work draws the frame that the film is held to.
    atWork.push(frames(cellar), frames(loft))
    await page.evaluate(() => window.__app.runCommand('view.2d'))
    await page.waitForTimeout(1600)
    await pictureOfPage(page, stage, 'layer-app-flat.png')
    // The pointer rests on a shape at the end: the take holds that too.
    const on = await shapeOnPage(page, shape)
    await page.mouse.move(on.x, on.y)
    await page.waitForTimeout(300)
  })
  const { track, flat, rests } = await page.evaluate(async () => {
    const { useTake } = await import('/src/record/takeSession.ts' as string)
    const take = useTake.getState().take as { layer: Array<{ ms: number; is: string }>; looks: Array<{ ms: number; is: { flat: boolean } }>; hover: Array<{ ms: number }> }
    return { track: take.layer, flat: take.looks.find((entry) => entry.is.flat)!.ms, rests: take.hover[0].ms }
  })
  expect(track).toEqual([
    { ms: 0, is: layers.cellar },
    { ms: expect.any(Number), is: layers.loft },
  ])

  await openOnTake(page)
  await kind(page, 'gif').click()
  const tick = exportWindow(page).getByRole('switch', { name: 'Handles', exact: true })
  await expect(tick).not.toBeChecked()
  const without = await savedFilm(page)
  await openOnTake(page)
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  const shown = await savedFilm(page)
  const film = gifSaid(shown.bytes)
  expect(gifSaid(without.bytes)).toEqual(film)

  // Fifteen pictures a second: the first picture with the other layer in hand, the first on its way to the flat view, one at rest there, and the last before the pointer came.
  const [moved, turned, laid, last] = [track[1].ms, flat, flat + 1000, rests].map((ms) => Math.ceil((ms * 15) / 1000))
  expect([moved > 3, turned > moved + 3, last - 1 > laid]).toEqual([true, true, true])
  const read: Array<{ index: number; on: { cellar: number; loft: number }; off: { cellar: number; loft: number } }> = []
  for (const index of [0, 1, moved - 1, moved, moved + 1, turned - 1, laid, last - 1]) {
    read.push({ index, on: frames(await pictureOf(page, shown.bytes, index)), off: frames(await pictureOf(page, without.bytes, index)) })
  }
  const said = { ...film, track, flat, rests, moved, turned, laid, last, atWork, read }
  keepForALook(without.path, 'layer-off.gif', said)
  keepForALook(shown.path, 'layer-on.gif', said)
  expect(atWork.map(({ cellar, loft }) => [cellar > 1000, loft > 1000])).toEqual([[true, false], [false, true]])
  for (const { index, on, off } of read) {
    const inHand = index >= turned ? 'none' : index < moved ? 'cellar' : 'loft'
    expect([index, on.cellar > 1000, on.loft > 1000]).toEqual([index, inHand === 'cellar', inHand === 'loft'])
    expect(Math.min(on.cellar, on.loft)).toBeLessThan(50)
    expect(Math.max(off.cellar, off.loft)).toBeLessThan(50)
  }
  expect(errors).toEqual([])
})

for (const { mode, view } of [
  { mode: '2d', view: 'the flat view' },
  { mode: '3d', view: '3D' },
]) {
  test(`A GIF saved with nothing turned on shows what resting the pointer on a shape did in ${view}: the shape bears the ink of the highlight, and dots move along its connectors, so two pictures half a second apart differ; saved with Hover off it holds no highlight, and those two pictures are the same (the case reads the take and the colour of the highlight from the sources in the page)`, async ({ page }) => {
    const errors = await openApp(page, BASIC.replace('mode=2d', `mode=${mode}`))
    await viewAtRest(page)
    await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ showGrid: false }))
    await viewAtRest(page)
    // The shape with the most connectors, and the ink of the highlight on this drawing.
    const { shape, ink } = await page.evaluate(async () => {
      const { hoverColor } = await import('/src/model/colors.ts' as string)
      const { doc } = window.__app.useDoc.getState()
      const ends = Object.values(doc.edges as Record<string, { source: { nodeId: string }; target: { nodeId: string } }>).flatMap(({ source, target }) => [source.nodeId, target.nodeId])
      const count = (id: string) => ends.filter((end) => end === id).length
      return { shape: Object.keys(doc.nodes).sort((a, b) => count(b) - count(a))[0], ink: hoverColor(doc.settings.background) as string }
    })
    const stage = (await page.locator('canvas').first().boundingBox())!
    const on = await shapeOnPage(page, shape)
    await recorded(page, async () => {
      await page.waitForTimeout(400)
      await page.mouse.move(on.x, on.y, { steps: 3 })
      await page.waitForTimeout(2200)
    })
    const rest: number = await page.evaluate(async (id) => {
      const { useTake } = await import('/src/record/takeSession.ts' as string)
      const take = useTake.getState().take as { hover?: Array<{ ms: number; is: { nodeId: string | null } }> }
      return take.hover?.find((entry) => entry.is.nodeId === id)?.ms ?? -1
    }, shape)
    expect(rest).toBeGreaterThan(0)

    // Nothing is turned: a press on Export saves what the window opens on.
    await openOnTake(page)
    await kind(page, 'gif').click()
    await expect(exportWindow(page).getByRole('switch').first()).toHaveAccessibleName(HOVER_TICK)
    await expect(hoverTick(page)).toBeChecked()
    await expect(exportWindow(page).getByText(HOVER_SHOWS)).toBeVisible()
    if (process.env.RECORD_KINDS_LOOK) await page.screenshot({ path: join(process.env.RECORD_KINDS_LOOK, `hover-window-${mode}.png`) })
    const plain = await savedFilm(page)
    await openOnTake(page)
    await hoverOff(page)
    if (process.env.RECORD_KINDS_LOOK) await page.screenshot({ path: join(process.env.RECORD_KINDS_LOOK, `hover-window-off-${mode}.png`) })
    const bare = await savedFilm(page)

    const said = gifSaid(plain.bytes)
    expect(gifSaid(bare.bytes)).toEqual(said)
    // Two moments of the rest, half a second apart, both after the card came and stood.
    const late = Math.ceil(((rest + 1200) * said.pictures) / said.ms)
    const later = late + Math.round((500 * said.pictures) / said.ms)
    expect(later).toBeLessThan(said.pictures)
    const inPicture = { x: on.x - stage.x, y: on.y - stage.y }
    const whole = { left: 0, top: 0, right: said.width, bottom: said.height }
    const read = async (gif: Buffer) => {
      const [before, one, other] = [await pictureOf(page, gif, 0), await pictureOf(page, gif, late), await pictureOf(page, gif, later)]
      return { ink: [before, one, other].map((picture) => inkNear(picture, ink, inPicture, 160)), moved: differIn(one, other, whole) }
    }
    const [withHover, without] = [await read(plain.bytes), await read(bare.bytes)]
    const counted = { ...said, shape, rest, late, later, bytes: { plain: plain.bytes.length, bare: bare.bytes.length }, withHover, without }
    keepForALook(plain.path, `hover-plain-${mode}.gif`, counted)
    keepForALook(bare.path, `hover-none-${mode}.gif`, counted)
    test.info().annotations.push({ type: 'read', description: JSON.stringify(counted) })
    // The highlight stands in both moments of the rest and not in the first picture; the dots move between the two.
    expect(withHover.ink[0]).toBe(0)
    expect(Math.min(withHover.ink[1], withHover.ink[2])).toBeGreaterThan(100)
    expect(withHover.moved).toBeGreaterThan(20)
    // With Hover off there is neither: the two pictures are the same to the pixel.
    expect(without).toEqual({ ink: [0, 0, 0], moved: 0 })
    expect(errors).toEqual([])
  })
}

/** The picture of a video at `seconds`, as the browser plays it. */
async function pictureOfVideo(page: Page, video: Buffer, seconds: number): Promise<Picture> {
  const { pixels, width, height } = await page.evaluate(
    async ([text, at]) => {
      const film = document.createElement('video')
      film.muted = true
      film.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))], { type: 'video/mp4' }))
      await new Promise((resolve, reject) => {
        film.onloadeddata = resolve
        film.onerror = () => reject(new Error('the browser does not play the video'))
      })
      const there = new Promise((resolve) => (film.onseeked = resolve))
      film.currentTime = at
      await there
      const pen = new OffscreenCanvas(film.videoWidth, film.videoHeight).getContext('2d')!
      pen.drawImage(film, 0, 0)
      URL.revokeObjectURL(film.src)
      const drawn = pen.getImageData(0, 0, pen.canvas.width, pen.canvas.height)
      let letters = ''
      for (let from = 0; from < drawn.data.length; from += 0x8000) letters += String.fromCharCode(...drawn.data.subarray(from, from + 0x8000))
      return { pixels: btoa(letters), width: drawn.width, height: drawn.height }
    },
    [video.toString('base64'), seconds] as const,
  )
  return { data: Buffer.from(pixels, 'base64'), width, height }
}

/** The part of the pixels of a box of the page that a picture of a film holds in another colour, by more than 64 in a channel. */
function otherThan(page: Picture, film: Picture, box: { left: number; top: number; width: number; height: number }): number {
  let other = 0
  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const [a, b] = [(y * page.width + x) * 4, ((box.top + y) * film.width + box.left + x) * 4]
      if ([0, 1, 2].some((channel) => Math.abs(page.data[a + channel] - film.data[b + channel]) > 64)) other += 1
    }
  }
  return other / (box.width * box.height)
}

/** The shape with the most connectors gets a name and a note with a link and a list, and the grid is off. Answers its id. */
async function explainedShape(page: Page): Promise<string> {
  return page.evaluate(() => {
    const { doc, apply, updateSettings } = window.__app.useDoc.getState()
    const ends = Object.values(doc.edges as Record<string, { source: { nodeId: string }; target: { nodeId: string } }>).flatMap(({ source, target }) => [source.nodeId, target.nodeId])
    const shape = Object.keys(doc.nodes).sort((a, b) => ends.filter((end) => end === b).length - ends.filter((end) => end === a).length)[0]
    updateSettings({ showGrid: false })
    apply((draft: Drawing) => {
      draft.explanations = {
        why: {
          id: 'why',
          blocks: [
            { block: 'text', runs: [{ text: 'Every crate is weighed here. ' }, { text: 'Tide table', link: 'https://tides.example/today' }] },
            { block: 'list', ordered: false, items: [[{ text: 'Less than <b>two</b> tons & dry' }], [{ text: 'A label on two sides', strong: true }]] },
          ],
        },
      }
      Object.assign(draft.nodes[shape], { label: 'Front desk', explainedBy: 'why' })
    })
    return shape
  })
}

for (const { mode, view, theme, saver } of [
  { mode: '2d', view: 'the flat view', theme: 'dark', saver: 'light' },
  { mode: '3d', view: '3D', theme: 'light', saver: 'dark' },
] as const) {
  test(`A video saved with nothing turned on holds the card of the app in ${view}: the words, the link and the list of the note, the name, the kind and the small map stand where the card stood on the page and in its colours, in a GIF and in an MP4 of a take made in the ${theme} look and saved in the ${saver} one; the link is asked for nowhere, and after the film no card is on the page (the case reads the take from the sources in the page)`, async ({ page }) => {
    const elsewhere: string[] = []
    page.on('request', (request) => void (/^(data|blob):|^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(request.url()) || elsewhere.push(request.url())))
    const errors = await openApp(page, BASIC.replace('mode=2d', `mode=${mode}`))
    await page.evaluate((look) => window.__app.useUI.getState().setTheme(look), theme)
    const shape = await explainedShape(page)
    await viewAtRest(page)
    const stage = (await page.locator('canvas').first().boundingBox())!
    const on = await shapeOnPage(page, shape)
    let box = { x: 0, y: 0, width: 0, height: 0 }
    let live: Picture | null = null
    await recorded(page, async () => {
      await page.mouse.move(stage.x + 40, stage.y + stage.height - 60, { steps: 3 })
      await page.waitForTimeout(300)
      await page.mouse.move(on.x, on.y, { steps: 3 })
      const card = page.locator('.whatis')
      await expect(card.locator('.whatis__words')).toContainText('Less than <b>two</b> tons & dry')
      await page.waitForTimeout(300)
      const around = (await card.boundingBox())!
      // The foot of the live card holds a line for the hand, which a film leaves out: the two are held to each other over it.
      const foot = await card.locator('.neighbours').boundingBox()
      box = { x: Math.ceil(around.x) + 2, y: Math.ceil(around.y) + 2, width: Math.floor(around.width) - 4, height: Math.floor(foot!.y + foot!.height - around.y) - 4 }
      live = await pictureOfPage(page, box, `card-live-${mode}.png`)
      if (process.env.RECORD_KINDS_LOOK) await page.screenshot({ path: join(process.env.RECORD_KINDS_LOOK, `card-page-${mode}.png`) })
      await page.waitForTimeout(900)
    })
    const came: number = await page.evaluate(async () => {
      const { useTake } = await import('/src/record/takeSession.ts' as string)
      const { someCard } = await import('/src/export/filmCard.ts' as string)
      return (someCard(useTake.getState().take) as { came: number }).came
    })
    await page.evaluate((look) => window.__app.useUI.getState().setTheme(look), saver)

    const inFilm = { left: Math.round(box.x - stage.x), top: Math.round(box.y - stage.y), width: box.width, height: box.height }
    const read: Record<string, number> = {}
    for (const format of ['gif', 'mp4'] as const) {
      await openOnTake(page)
      await kind(page, format).click()
      const { bytes, path } = await savedFilm(page)
      const at = (ms: number): Promise<Picture> => {
        if (format === 'mp4') return pictureOfVideo(page, bytes, (ms + 5) / 1000)
        return pictureOf(page, bytes, Math.ceil((ms * 15) / 1000))
      }
      read[`${format} stands`] = otherThan(live!, await at(came + 400), inFilm)
      read[`${format} before`] = otherThan(live!, await at(came - 300), inFilm)
      keepForALook(path, `card-real-${mode}.${format}`, { came, box, stage, read })
      await expect(page.locator('.whatis[data-filmed]')).toHaveCount(0)
    }
    test.info().annotations.push({ type: 'read', description: JSON.stringify(read) })
    for (const format of ['gif', 'mp4']) {
      expect(read[`${format} stands`]).toBeLessThan(0.03)
      expect(read[`${format} before`]).toBeGreaterThan(0.1)
    }
    expect(await page.evaluate(() => window.__app.useUI.getState().filmCard)).toBeNull()
    expect(elsewhere).toEqual([])
    expect(errors).toEqual([])
  })
}

for (const { mode, view } of [
  { mode: '2d', view: 'the flat view' },
  { mode: '3d', view: '3D' },
]) {
  test(`The card in a saved video goes when it went on the page, about a second after the pointer left, and the dots of its small map move: in three pictures of a GIF each stands where the live one is that long after the card came, in ${view}, and a second GIF of the take has the same card in each (the case reads the take from the sources in the page)`, async ({ page }) => {
    const errors = await openApp(page, BASIC.replace('mode=2d', `mode=${mode}`))
    const shape = await explainedShape(page)
    await viewAtRest(page)
    const stage = (await page.locator('canvas').first().boundingBox())!
    const on = await shapeOnPage(page, shape)
    const away = { x: stage.x + 40, y: stage.y + stage.height - 60 }
    const card = page.locator('.whatis')
    await recorded(page, async () => {
      await page.mouse.move(away.x, away.y, { steps: 3 })
      await page.waitForTimeout(300)
      await page.mouse.move(on.x, on.y, { steps: 3 })
      await expect(card.locator('.neighbours')).toBeVisible()
      await page.waitForTimeout(1300)
      await page.mouse.move(away.x, away.y, { steps: 3 })
      await expect(card).toHaveCount(0)
      await page.waitForTimeout(500)
    })
    const { came, gone, left } = await page.evaluate(async (id) => {
      const { useTake } = await import('/src/record/takeSession.ts' as string)
      const take = useTake.getState().take as { card: Array<{ ms: number; is: object | null }>; hover: Array<{ ms: number; is: { nodeId: string | null } }> }
      const came = take.card.findIndex((entry) => entry.is !== null)
      const on = take.hover.findIndex((entry) => entry.is.nodeId === id)
      return { came: take.card[came].ms, gone: take.card[came + 1].ms, left: take.hover[on + 1].ms }
    }, shape)
    expect(gone - left).toBeGreaterThan(700)

    const films: Array<{ bytes: Buffer; path: string }> = []
    for (let again = 0; again < 2; again += 1) {
      await openOnTake(page)
      await kind(page, 'gif').click()
      films.push(await savedFilm(page))
    }
    const step = 1000 / 15
    // Three moments at which the dots are between the ends of their lines, the last of them a beat later, and one at which each lies under the head of its arrow.
    const first = Math.ceil((came + 270) / step)
    const shown = [first, first + 2, first + 14, Math.ceil((came + 600) / step)]
    // The card comes to a hand again, at the same place, and its dots are held where they are at the time of each picture.
    await page.mouse.move(on.x, on.y, { steps: 3 })
    await expect(card.locator('.neighbours')).toBeVisible()
    await page.waitForTimeout(300)
    const around = (await card.boundingBox())!
    const box = { x: Math.round(around.x), y: Math.round(around.y), width: Math.floor(around.width), height: Math.floor(around.height) }
    const strokes = await card.locator('.neighbours__stroke[data-way]').evaluateAll(
      (all, from) => all.map((stroke) => stroke.getBoundingClientRect()).map(({ left, top, right, bottom }) => ({ left: Math.floor(left - from.x), top: Math.floor(top - from.y), right: Math.ceil(right - from.x), bottom: Math.ceil(bottom - from.y) })),
      box,
    )
    expect(strokes.length).toBeGreaterThan(1)
    const live: Picture[] = []
    for (const [at, index] of shown.entries()) {
      await page.evaluate((after) => {
        for (const run of document.getAnimations()) {
          if (!(run instanceof CSSAnimation) || run.animationName !== 'neighbours-flow') continue
          run.pause()
          run.currentTime = after
        }
      }, index * step - came)
      live.push(await pictureOfPage(page, box, `dots-live-${mode}-${at}.png`))
    }

    /** The pixels of the part of a picture of the film in which the card stood. */
    const cardIn = async (film: Buffer, index: number): Promise<Picture> => {
      const whole = await pictureOf(page, film, index)
      const rows = Array.from({ length: box.height }, (_, y) => {
        const from = ((box.y - Math.round(stage.y) + y) * whole.width + box.x - Math.round(stage.x)) * 4
        return whole.data.subarray(from, from + box.width * 4)
      })
      return { data: Buffer.concat(rows), width: box.width, height: box.height }
    }
    const filmed: Picture[] = []
    for (const index of shown) filmed.push(await cardIn(films[0].bytes, index))
    /** How far from the left of the card the middle of the dot of each line is, by all that the picture holds there beside the one that shows no dot. */
    const dotsAt = (all: Picture[]): number[][] =>
      all.slice(0, 3).map((picture) =>
        strokes.map(({ left, top, right, bottom }) => {
          let [ink, along] = [0, 0]
          for (let y = top; y < bottom; y += 1) {
            for (let x = left; x < right; x += 1) {
              const from = (y * box.width + x) * 4
              const more = Math.abs(picture.data[from] - all[3].data[from])
              if (more < 16) continue
              ink += more
              along += more * (x + 0.5)
            }
          }
          return along / ink
        }),
      )
    // The head of the card, over its map: what a picture without the card does not hold.
    const head = { left: 8, top: 8, right: box.width - 8, bottom: Math.min(...strokes.map(({ top }) => top)) - 8 }
    const held = {
      live: dotsAt(live),
      film: dotsAt(filmed),
      again: await Promise.all(shown.map(async (index, at) => differIn(filmed[at], await cardIn(films[1].bytes, index), { left: 0, top: 0, right: box.width, bottom: box.height }))),
      after: differIn(filmed[0], await cardIn(films[0].bytes, Math.ceil((left + 500) / step)), head),
      over: differIn(filmed[0], await cardIn(films[0].bytes, Math.ceil((gone + 40) / step)), head),
    }
    const counted = { came, left, gone, step, shown, box, stage, strokes, held }
    keepForALook(films[0].path, `dots-${mode}.gif`, counted)
    test.info().annotations.push({ type: 'read', description: JSON.stringify(counted) })
    for (const [line, was] of held.film[0].entries()) {
      // On the page a dot lies on whole pixels, in the film between two; in a beat it goes sixteen.
      for (const at of [0, 1, 2]) expect(Math.abs(held.film[at][line] - held.live[at][line])).toBeLessThan(1.5)
      expect(held.film[1][line] - was).toBeGreaterThan(1.3)
    }
    expect(held.again).toEqual([0, 0, 0, 0])
    expect(held.after).toBe(0)
    expect(held.over).toBeGreaterThan(500)
    expect(errors).toEqual([])
  })
}

/** The marker as the stage draws it, as its box in pixels of the stage; null while it draws none. */
const markerDrawn = (page: Page): Promise<{ x: number; y: number; width: number; height: number } | null> =>
  page.evaluate(() => {
    const marker = window.__app.bridge.root!.scene.getObjectByName('here-marker')
    return marker?.visible ? marker.userData.box : null
  })

for (const { mode, view } of [
  { mode: '2d', view: 'the flat view' },
  { mode: '3d', view: '3D' },
]) {
  test(`The neighbour that was pointed at in the small map of a card is lit in the card and bears the marker on the drawing in a saved GIF and in Play, where both stood on the page, in ${view}; with Hover off the GIF holds neither, and the shape that the person has selected bears no marker in either (the case reads the take from the sources in the page)`, async ({ page }) => {
    await markerOn(page)
    const errors = await openApp(page, BASIC.replace('mode=2d', `mode=${mode}`))
    const idOf = (label: string) => page.evaluate((name) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((shape) => shape.label === name)!.id, label)
    const [shape, neighbour, selected] = [await idOf('Route'), await idOf('Database'), await idOf('Client')]
    await viewAtRest(page)
    const stage = (await page.locator('canvas').first().boundingBox())!
    const on = await shapeOnPage(page, shape)
    const away = { x: stage.x + 40, y: stage.y + stage.height - 60 }
    const card = page.locator('.whatis')
    const tile = card.locator(`.neighbours__tile[data-shape="${neighbour}"]`)
    const onStage = (box: { x: number; y: number; width: number; height: number }, less = 0) => ({ left: Math.round(box.x - stage.x) + less, top: Math.round(box.y - stage.y) + less, right: Math.round(box.x - stage.x + box.width) - less, bottom: Math.round(box.y - stage.y + box.height) - less })
    /** Where the marker is drawn, on whole pixels of the stage. */
    const markerAt = async () => {
      const box = await markerDrawn(page)
      return box && onStage({ ...box, x: box.x + stage.x, y: box.y + stage.y })
    }
    let [marker, lit, live] = [{ left: 0, top: 0, right: 0, bottom: 0 }, { left: 0, top: 0, right: 0, bottom: 0 }, null as Picture | null]
    await recorded(page, async () => {
      await page.mouse.move(away.x, away.y, { steps: 3 })
      await page.waitForTimeout(300)
      await page.mouse.move(on.x, on.y, { steps: 3 })
      await expect(card.locator('.neighbours')).toBeVisible()
      await page.waitForTimeout(400)
      const at = (await tile.boundingBox())!
      await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2, { steps: 6 })
      // The view goes to the neighbour and comes to rest there, and the marker has hopped once.
      await page.waitForTimeout(1600)
      marker = (await markerAt())!
      lit = onStage((await tile.boundingBox())!, 2)
      live = await pictureOfPage(page, stage, `hand-live-${mode}.png`)
      await page.waitForTimeout(300)
      await page.mouse.move(away.x, away.y, { steps: 6 })
      await expect(card).toHaveCount(0)
      expect(await markerDrawn(page)).toBeNull()
      await page.waitForTimeout(500)
    })
    const { came, gone } = await page.evaluate(async (id) => {
      const { useTake } = await import('/src/record/takeSession.ts' as string)
      const { card } = useTake.getState().take as { card: Array<{ ms: number; is: { neighbour: string | null } | null }> }
      const at = card.findIndex((entry) => entry.is?.neighbour === id)
      return { came: card[at].ms, gone: card[at + 1].ms }
    }, neighbour)
    expect(gone - came).toBeGreaterThan(1600)
    await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [id] }), selected)
    await expect.poll(() => markerDrawn(page)).not.toBeNull()
    const theirs = await markerAt()

    const step = 1000 / 15
    const [before, stands, after] = [Math.floor((came - 100) / step), Math.floor((gone - 100) / step), Math.ceil((gone + 100) / step)]
    const films: Buffer[] = []
    for (const hover of [true, false]) {
      await openOnTake(page)
      await kind(page, 'gif').click()
      if (!hover) await hoverOff(page)
      const { bytes, path } = await savedFilm(page)
      films.push(bytes)
      keepForALook(path, `hand-${mode}-${hover ? 'on' : 'off'}.gif`, { came, gone, stands, marker, lit, stage })
    }
    const [shown, none] = films
    // The head of the marker, which fills this part of its box: round it the frame of the layer in hand is seen on the page alone.
    const head = { left: marker.left + 7, top: marker.top + 7, right: marker.right - 7, bottom: marker.top + 25 }
    const room = (box: { left: number; top: number; right: number; bottom: number }) => (box.right - box.left) * (box.bottom - box.top)
    const read: Record<string, number> = {}
    const at = await pictureOf(page, shown, stands)
    read['marker, film beside live'] = differIn(at, live!, head) / room(head)
    read['tile, film beside live'] = differIn(at, live!, lit) / room(lit)
    read['marker, without Hover'] = differIn(at, await pictureOf(page, none, stands), head) / room(head)
    read['tile, before it was pointed at'] = differIn(at, await pictureOf(page, shown, before), lit) / room(lit)
    read['tile, after'] = differIn(at, await pictureOf(page, shown, after), lit) / room(lit)

    // The tick was turned off for the second video, and Play goes by it: the neighbour is in neither.
    const review = corner(page).getByRole('slider')
    const pulled = async (): Promise<void> => {
      await corner(page).getByRole('button', { name: PLAY }).click()
      await corner(page).getByRole('button', { name: PAUSE }).click()
      await review.focus()
      await page.keyboard.press('Home')
      expect(await markerDrawn(page)).toBeNull()
      while (Number(await review.getAttribute('aria-valuenow')) < gone - 250) await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(400)
    }
    await pulled()
    expect([await markerDrawn(page), await card.count()]).toEqual([null, 0])
    await page.keyboard.press('Escape')
    await openOnTake(page)
    await hoverTick(page).focus()
    await page.keyboard.press('Space')
    await expect(hoverTick(page)).toBeChecked()
    await page.keyboard.press('Escape')
    await pulled()
    const played = await pictureOfPage(page, stage, `hand-play-${mode}.png`)
    expect(await markerAt()).toEqual(marker)
    expect(onStage((await tile.boundingBox())!, 2)).toEqual(lit)
    read['marker, Play beside live'] = differIn(played, live!, head) / room(head)
    read['tile, Play beside live'] = differIn(played, live!, lit) / room(lit)
    test.info().annotations.push({ type: 'read', description: JSON.stringify({ came, gone, marker, lit, read }) })
    if (process.env.RECORD_KINDS_LOOK) writeFileSync(join(process.env.RECORD_KINDS_LOOK, `hand-${mode}.json`), JSON.stringify({ came, gone, marker, lit, read }, null, 1))
    for (const same of ['marker, film beside live', 'tile, film beside live', 'marker, Play beside live', 'tile, Play beside live']) expect(read[same], same).toBeLessThan(0.05)
    for (const other of ['marker, without Hover', 'tile, before it was pointed at', 'tile, after']) expect(read[other], other).toBeGreaterThan(0.3)

    // After Play the marker is theirs again, on what they have selected.
    await page.keyboard.press('Escape')
    await expect.poll(markerAt).toEqual(theirs)
    expect(errors).toEqual([])
  })
}
