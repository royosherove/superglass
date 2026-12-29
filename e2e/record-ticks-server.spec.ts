import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'
import { headerNames } from '../src/api/wire.mjs'
import { CLOSE, DISCARD, PLAY, RECORD, RECORD_CORNER, SAVE, STOP } from '../src/ui/record/recordWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, keptTakes, serverIsBehind } from './record-kept.ts'

/*
 * The ticks of the Export window in the film that the server makes of a kept recording, by a real pointer at
 * 1280 x 720. A drawing with two phases and its grid shown is saved in the workspace of the server and opened by
 * its address; a take on it, in which the pointer moved, a shape was selected and a phase was taken in hand, is
 * kept at Stop. The export of the server is then asked for its film as a GIF: with nothing asked, with the hover
 * false, with each other tick alone and with all three. Every film has the same count of pictures. While the
 * pointer was on the shape the film with nothing asked shows what it brought up, and the one with the hover false
 * does not. A picture near the end differs from the film with nothing asked where a tick draws: the arrow where the
 * pointer rested, the ink of the grid and of the selection, the panel of a label at the bottom. A second take, in
 * which the pointer never came onto the canvas, is filmed with the tick of the pointer as it is filmed without, and
 * the answer says why; it says so of the hover too, and only where the hover is asked.
 *
 * THE CASE NEEDS THE APP'S OWN SERVER BEHIND THE PAGE, with a workspace it may write in and a browser that it can
 * start. Against a page with no server it is skipped.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name, exact: true })
const reads = async (page: Page) => (await corner(page).getByRole('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))

const STYLE = { fill: '#b4623d', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 }
const shape = (id: string, label: string, x: number, z: number, more: object = {}) => [id, { id, layerId: 'l_mill', kind: 'box', label, position: { x, z }, lift: 0, size: { width: 140, depth: 90, height: 60 }, rotation: 0, style: STYLE, ...more }]

/** An ink for the grid that nothing else of the drawing is drawn in: red and blue well over green. */
const GRID_INK = '#ff00ff'
const isGridInk = (red: number, green: number, blue: number): boolean => red - green >= 48 && blue - green >= 48

/** A tide mill in two phases, with its grid shown in that ink: a wheel and a sluice with a connector at Neap, and a hopper that comes with Spring. */
const MILL = {
  format: 'superglass',
  version: 1,
  id: 'd_mill',
  name: 'The tide mill',
  settings: { background: '#14261c', layerSpacing: 240, showLayerPlanes: true, showGrid: true, gridColor: GRID_INK, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } },
  layers: [{ id: 'l_mill', name: 'Mill', visible: true, locked: false, color: '#5b8cff' }],
  groundLayerId: 'l_mill',
  views: [],
  phases: [
    { id: 'p_neap', name: 'Neap' },
    { id: 'p_spring', name: 'Spring' },
  ],
  nodes: Object.fromEntries([shape('wheel', 'Wheel', -200, 0), shape('sluice', 'Sluice', 60, 0), shape('hopper', 'Hopper', 320, 120, { phase: 'p_spring' })]),
  edges: { race: { id: 'race', source: { nodeId: 'wheel', side: 'auto' }, target: { nodeId: 'sluice', side: 'auto' }, routing: 'orthogonal', label: '', style: { color: 'auto', width: 2.5, dash: 'solid', arrowStart: 'none', arrowEnd: 'arrow', opacity: 1 } } },
}

const TICKS = ['pointer', 'canvasTools', 'labels'] as const
const ALL = { pointer: true, canvasTools: true, labels: true }

/** What the export of the server answers a program that asks for the film of a kept recording as a GIF: the film with its sentence, or the status and the sentence of a refusal; with the seconds that it took. */
async function filmAsked(request: APIRequestContext, drawing: string, options: object): Promise<{ status: number; said: string; bytes: Buffer; seconds: number }> {
  const began = Date.now()
  const answer = await request.post(`/api/diagrams/${drawing}/export`, { data: { format: 'gif', options: { what: 'recording', ...options } }, timeout: 0 })
  const bytes = await answer.body()
  const seconds = (Date.now() - began) / 1000
  const said = answer.ok() ? decodeURIComponent(answer.headers()[headerNames('said')[0].toLowerCase()] ?? '') : String((JSON.parse(bytes.toString('utf8')) as { error?: unknown }).error)
  return { status: answer.status(), said, bytes, seconds }
}

/** How many pictures a GIF holds, as its blocks say it. */
function picturesOfGif(bytes: Buffer): number {
  expect(bytes.subarray(0, 6).toString('latin1')).toBe('GIF89a')
  const table = (flags: number): number => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0)
  let at = 13 + table(bytes[10])
  let pictures = 0
  const blocks = (): void => {
    while (bytes[at] !== 0) at += bytes[at] + 1
    at += 1
  }
  while (at < bytes.length && bytes[at] !== 0x3b) {
    if (bytes[at] === 0x21) {
      at += 2
      blocks()
    } else if (bytes[at] === 0x2c) {
      pictures += 1
      at += 10 + table(bytes[at + 9]) + 1
      blocks()
    } else throw new Error(`no block of a GIF at ${at}`)
  }
  return pictures
}

interface Picture {
  /** Red, green, blue and alpha of each pixel, in rows from the top. */
  readonly data: Buffer
  readonly width: number
  readonly height: number
  /** The same picture as a PNG, for a look. */
  readonly png: Buffer
}

/** The picture `index` of a GIF. The browser decodes it: the one reader of the pictures of a GIF. */
async function pictureOf(page: Page, gif: Buffer, index: number): Promise<Picture> {
  const { pixels, width, height, png } = await page.evaluate(
    async ([text, at]) => {
      /** The decoder of pictures that this browser has, as far as the case asks it. */
      type Decoder = new (from: { data: Uint8Array; type: string }) => { decode: (which: { frameIndex: number }) => Promise<{ image: VideoFrame }> }
      const decoder = new (window as unknown as { ImageDecoder: Decoder }).ImageDecoder({ data: Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)), type: 'image/gif' })
      const { image } = await decoder.decode({ frameIndex: at })
      const sheet = new OffscreenCanvas(image.displayWidth, image.displayHeight)
      const pen = sheet.getContext('2d')!
      pen.drawImage(image, 0, 0)
      image.close()
      const letters = (bytes: Uint8Array | Uint8ClampedArray): string => {
        let text = ''
        for (let from = 0; from < bytes.length; from += 0x8000) text += String.fromCharCode(...bytes.subarray(from, from + 0x8000))
        return btoa(text)
      }
      const drawn = pen.getImageData(0, 0, sheet.width, sheet.height)
      const file = new Uint8Array(await (await sheet.convertToBlob({ type: 'image/png' })).arrayBuffer())
      return { pixels: letters(drawn.data), width: drawn.width, height: drawn.height, png: letters(file) }
    },
    [gif.toString('base64'), index] as const,
  )
  return { data: Buffer.from(pixels, 'base64'), width, height, png: Buffer.from(png, 'base64') }
}

interface Differs {
  /** How many pixels of the two pictures differ strongly. */
  readonly pixels: number
  /** The box of those pixels, each side as a share of the picture; null where none differs. */
  readonly box: { left: number; top: number; right: number; bottom: number } | null
}

/**
 * Where two pictures of one moment differ strongly: a colour that a GIF chose a little apart is no difference.
 * With `only`, of those pixels the ones whose colour in the first picture it says yes to.
 */
function differ(a: Picture, b: Picture, only: (red: number, green: number, blue: number) => boolean = () => true): Differs {
  expect([a.width, a.height]).toEqual([b.width, b.height])
  let pixels = 0
  let box: { left: number; top: number; right: number; bottom: number } | null = null
  for (let y = 0; y < a.height; y += 1) {
    for (let x = 0; x < a.width; x += 1) {
      const from = (y * a.width + x) * 4
      if ([0, 1, 2].every((channel) => Math.abs(a.data[from + channel] - b.data[from + channel]) < 96)) continue
      if (!only(a.data[from], a.data[from + 1], a.data[from + 2])) continue
      pixels += 1
      box = box ? { left: Math.min(box.left, x), top: Math.min(box.top, y), right: Math.max(box.right, x), bottom: Math.max(box.bottom, y) } : { left: x, top: y, right: x, bottom: y }
    }
  }
  return { pixels, box: box && { left: box.left / a.width, top: box.top / a.height, right: box.right / a.width, bottom: box.bottom / a.height } }
}

/** The least count of pixels by which a tick shows in a picture: an arrow, the lines of the grid, a panel with two lines of words; and the outline of a selected shape with its handles. */
const DRAWN_AT_LEAST = { pointer: 40, canvasTools: 400, labels: 600 }
const SELECTION_AT_LEAST = 100
/** The same for what the pointer brought up at a shape: its highlight, its card and the dots along its connector. */
const HOVER_AT_LEAST = 300

/** The name that the drawing of the case that runs bears, and no other case, run or try of it. */
const ownName = (): string => `${MILL.name} ${test.info().testId} ${test.info().workerIndex}-${test.info().repeatEachIndex}-${test.info().retry}`

test('The film that the server makes of a kept recording shows what the pointer brought up unless the hover is false, and the pointer, the grid with the handles of a selected shape and the name of the phase where their options are true, each where it draws, in as many pictures as the film with nothing asked; of a recording with no pointer movement the film is made as without, and the answer says why', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'the app’s server keeps the recording and makes the film in a page of its own, and none answers behind this address')
  // The server makes one film at a time, and this case asks for nine.
  test.setTimeout(480_000)
  const name = ownName()
  const saved = await request.post('/api/diagrams', { data: { ...MILL, name } })
  expect(saved.status()).toBe(201)
  const { id } = (await saved.json()) as { id: string }
  try {
    const errors = await openApp(page, `app=basic&mode=2d&shell=lean&doc=${id}`)
    await viewAtRest(page)
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)).toBe(name)
    await forgetKeptTakes(page, name)
    const canvas = (await page.locator('[data-testid="stage"] canvas').boundingBox())!
    /** Where the pointer rests: on the canvas, well clear of every shape, which stays under the pointer a little way out while it is selected, and of the bottom of the picture. */
    const rests = { x: 0.22, y: 0.14 }
    const rest = { x: canvas.x + canvas.width * rests.x, y: canvas.y + canvas.height * rests.y }
    expect(await page.evaluate(([left, top]) => document.elementFromPoint(left, top)?.tagName, [rest.x, rest.y])).toBe('CANVAS')
    const selected = () => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])
    const ownTakes = async (): Promise<string[]> => (await keptTakes(page)).filter((take) => take.name === name).map(({ take }) => take)

    // The take: the pointer comes onto the canvas, rests on the wheel until its card and its dots have come and selects it, the second phase is taken in hand, and the pointer rests on the canvas to Stop.
    await tab(page, RECORD).click()
    await corner(page).getByRole('button', { name: RECORD }).click()
    await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
    const wheel = await shapeOnPage(page, 'wheel')
    /** Where the wheel stands on the canvas, each way as a share of it: the film as recorded has the shape of the canvas. */
    const wheelAt = { x: (wheel.x - canvas.x) / canvas.width, y: (wheel.y - canvas.y) / canvas.height }
    /** Halfway from the wheel to the sluice, where the connector runs. */
    const midway = (wheelAt.x + ((await shapeOnPage(page, 'sluice')).x - canvas.x) / canvas.width) / 2
    await page.mouse.move(wheel.x - 120, wheel.y - 80)
    await page.mouse.move(wheel.x, wheel.y, { steps: 5 })
    await page.waitForTimeout(1_800)
    await page.mouse.click(wheel.x, wheel.y)
    await expect.poll(selected).toEqual(['wheel'])
    await page.waitForTimeout(500)
    await page.getByTestId('phase-bar').getByRole('radio', { name: 'Spring', exact: true }).click()
    await page.mouse.move(rest.x - 60, rest.y - 40)
    await page.mouse.move(rest.x, rest.y, { steps: 5 })
    await page.waitForTimeout(1_200)
    expect(await selected()).toEqual(['wheel'])
    await corner(page).getByRole('button', { name: STOP }).click()
    await expect.poll(() => reads(page)).toEqual([PLAY, SAVE, DISCARD, CLOSE])
    const [held] = await ownTakes()
    expect(held).toMatch(/^[0-9a-f]{32}$/)
    await corner(page).getByRole('button', { name: CLOSE }).click()

    // The films of that take, asked of the server: with nothing asked, with the hover false, with each other tick alone, with all three.
    const bare = await filmAsked(request, id, { take: held })
    expect([bare.status, bare.said]).toEqual([200, expect.stringMatching(new RegExp(`^The film is of the recording ${held}, made [^ ]+, [0-9.]+ s\\.$`))])
    const hoverless = await filmAsked(request, id, { take: held, hover: false })
    const all = await filmAsked(request, id, { take: held, ...ALL })
    const alone = { pointer: await filmAsked(request, id, { take: held, pointer: true }), canvasTools: await filmAsked(request, id, { take: held, canvasTools: true }), labels: await filmAsked(request, id, { take: held, labels: true }) }
    // The recording holds all three: the answer names it and says nothing more.
    expect([hoverless, all, ...Object.values(alone)].map((film) => [film.status, film.said])).toEqual(Array.from({ length: 5 }, () => [200, bare.said]))
    const pictures = picturesOfGif(bare.bytes)
    expect(pictures).toBeGreaterThan(20)
    expect([hoverless, all, ...Object.values(alone)].map((film) => picturesOfGif(film.bytes))).toEqual(Array.from({ length: 5 }, () => pictures))

    const look = process.env.RECORD_TICKS_LOOK
    if (look) {
      mkdirSync(look, { recursive: true })
      for (const [film, { bytes }] of Object.entries({ ticked: all, bare, hoverless })) writeFileSync(join(look, `${film}.gif`), bytes)
    }

    // The first picture in which the dots run along the connector of the wheel, which is highlighted: the film with the hover false has none of it.
    let hovered = -1
    let hover: Differs = { pixels: 0, box: null }
    while ((hover.box?.right ?? 0) < midway && hovered < pictures - 1) {
      hovered += 1
      hover = differ(await pictureOf(page, bare.bytes, hovered), await pictureOf(page, hoverless.bytes, hovered))
    }
    expect(hover.pixels, 'the pixels that the hover draws').toBeGreaterThanOrEqual(HOVER_AT_LEAST)
    const broughtUp = hover.box!
    expect(broughtUp.left < wheelAt.x && midway <= broughtUp.right && broughtUp.top < wheelAt.y && wheelAt.y < broughtUp.bottom).toBe(true)

    // A picture of the last half second: the phase holds the stage, the wheel is selected, the pointer rests.
    const late = pictures - 5
    const canvasOnly = await pictureOf(page, bare.bytes, late)
    // Off every shape the pointer brings nothing up: the two films show the same.
    expect(differ(canvasOnly, await pictureOf(page, hoverless.bytes, late)).pixels).toBe(0)
    const withTools = await pictureOf(page, alone.canvasTools.bytes, late)
    const drawn = { pointer: differ(await pictureOf(page, alone.pointer.bytes, late), canvasOnly), canvasTools: differ(withTools, canvasOnly), labels: differ(await pictureOf(page, alone.labels.bytes, late), canvasOnly) }
    const withAll = differ(await pictureOf(page, all.bytes, late), canvasOnly)
    for (const tick of TICKS) expect(drawn[tick].pixels, `the pixels that ${tick} draws`).toBeGreaterThanOrEqual(DRAWN_AT_LEAST[tick])
    // The arrow stands where the pointer rested, and nowhere else.
    const arrow = drawn.pointer.box!
    expect([arrow.left, arrow.right].every((x) => Math.abs(x - rests.x) < 0.05) && [arrow.top, arrow.bottom].every((y) => Math.abs(y - rests.y) < 0.09)).toBe(true)
    // The panel of the label stands in the lowest third, across the middle.
    const panel = drawn.labels.box!
    expect(panel.top).toBeGreaterThan(0.66)
    expect(panel.left < 0.5 && panel.right > 0.5).toBe(true)
    // The tools: the lines of the grid reach across the picture in their ink, of which the film with nothing asked holds none;
    // and what is drawn in another ink stands around the wheel: the outline of the selected shape with its handles.
    const grid = differ(withTools, canvasOnly, isGridInk)
    expect(grid.pixels).toBeGreaterThanOrEqual(DRAWN_AT_LEAST.canvasTools)
    expect(grid.box!.right - grid.box!.left).toBeGreaterThan(0.5)
    expect(differ(canvasOnly, withTools, isGridInk).pixels).toBe(0)
    const selection = differ(withTools, canvasOnly, (...ink) => !isGridInk(...ink))
    expect(selection.pixels).toBeGreaterThanOrEqual(SELECTION_AT_LEAST)
    const around = selection.box!
    expect(around.left < wheelAt.x && wheelAt.x < around.right && around.top < wheelAt.y && wheelAt.y < around.bottom).toBe(true)
    // The film with all three holds what each draws.
    expect(withAll.pixels).toBeGreaterThanOrEqual(Math.max(...TICKS.map((tick) => drawn[tick].pixels)))
    // Before the phase was taken in hand and before the pointer came, the first picture holds no panel and no arrow.
    const first = await pictureOf(page, bare.bytes, 0)
    expect([differ(await pictureOf(page, alone.labels.bytes, 0), first).pixels, differ(await pictureOf(page, alone.pointer.bytes, 0), first).pixels]).toEqual([0, 0])

    // A second take in which the pointer never comes onto the canvas: Record and Stop are pressed where they stand.
    await corner(page).getByRole('button', { name: RECORD }).click()
    await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
    await page.waitForTimeout(900)
    await corner(page).getByRole('button', { name: STOP }).click()
    await expect.poll(() => reads(page)).toEqual([PLAY, SAVE, DISCARD, CLOSE])
    const [still] = (await ownTakes()).filter((take) => take !== held)
    expect(still).toMatch(/^[0-9a-f]{32}$/)
    const unpointed = await filmAsked(request, id, { take: still })
    const pointed = await filmAsked(request, id, { take: still, pointer: true })
    expect([pointed.status, pointed.said]).toEqual([200, `${unpointed.said} "options.pointer" is not in the video: no pointer movement was recorded.`])
    const unhovered = await filmAsked(request, id, { take: still, hover: true })
    expect([unhovered.status, unhovered.said]).toEqual([200, `${unpointed.said} "options.hover" is not in the video: no hover was recorded.`])
    expect(unpointed.said).not.toContain('not in the video')
    const stillPictures = picturesOfGif(unpointed.bytes)
    expect(picturesOfGif(pointed.bytes)).toBe(stillPictures)
    expect(differ(await pictureOf(page, pointed.bytes, stillPictures - 1), await pictureOf(page, unpointed.bytes, stillPictures - 1)).pixels).toBe(0)
    expect(errors).toEqual([])

    if (!look) return
    // The moments: the dots first shown and half a second later, the wheel just selected with the pointer on it, the phase in hand with the pointer at rest, and the last half second.
    const moments = { hovered, resting: Math.min(hovered + 7, pictures - 1), selected: Math.round(pictures * 0.3), phase: Math.round(pictures * 0.7), late }
    for (const [moment, index] of Object.entries(moments)) {
      writeFileSync(join(look, `ticked-${moment}.png`), (await pictureOf(page, all.bytes, index)).png)
      writeFileSync(join(look, `bare-${moment}.png`), (await pictureOf(page, bare.bytes, index)).png)
      writeFileSync(join(look, `hoverless-${moment}.png`), (await pictureOf(page, hoverless.bytes, index)).png)
    }
    const seen = { pictures, stillPictures, size: [canvasOnly.width, canvasOnly.height], moments, hover, drawn, grid, selection, withAll, said: { bare: bare.said, all: all.said, pointed: pointed.said }, seconds: { bare: bare.seconds, hoverless: hoverless.seconds, all: all.seconds, pointer: alone.pointer.seconds, canvasTools: alone.canvasTools.seconds, labels: alone.labels.seconds, pointed: pointed.seconds }, bytes: { bare: bare.bytes.length, hoverless: hoverless.bytes.length, all: all.bytes.length } }
    writeFileSync(join(look, 'seen.json'), JSON.stringify(seen, null, 1))
  } finally {
    await forgetKeptTakes(page, name).catch(() => undefined)
    await request.delete(`/api/diagrams/${id}`)
  }
})
