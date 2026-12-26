import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { RECORD, RECORD_CORNER, SAVE, STOP } from '../src/ui/record/recordWords.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * A take in which a shape with a picture comes onto the stage, saved by the Export window as each kind of film.
 * A plain shape of a colour of its own comes in the same step, so the film itself says in which pictures the two
 * stand: every picture that shows the plain shape shows the picture of the other, in its own colour, to the last.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const ROOM = 'app=basic&mode=3d&shell=lean'
/** A picture of eight by eight pixels, all of one orange (240, 130, 20). */
const PROOF = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR42mP40CSCFTEMLQkAUAJhgQ+MY0wAAAAASUVORK5CYII='
/** The fill of the plain shape: no other green stands in the drawing. */
const INK = '#2fbf5f'
const STYLE = { fill: '#3d6fb4', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 }
const PRINT_ROOM = {
  format: 'superglass',
  version: 1,
  id: 'd_print_room',
  name: 'The print room',
  settings: { background: '#10263f', layerSpacing: 240, showLayerPlanes: true, showGrid: false, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } },
  layers: [{ id: 'l_bench', name: 'Bench', visible: true, locked: false, color: '#5b8cff' }],
  groundLayerId: 'l_bench',
  views: [],
  phases: [],
  nodes: { press: { id: 'press', layerId: 'l_bench', kind: 'box', label: 'Press', position: { x: 0, z: -120 }, lift: 0, size: { width: 140, depth: 90, height: 60 }, rotation: 0, style: STYLE } },
  edges: {},
}

const KINDS = ['mp4', 'webm', 'gif'] as const
type Kind = (typeof KINDS)[number]
/** Pictures in a second of a film of each kind. */
const RATE: Record<Kind, number> = { mp4: 30, webm: 30, gif: 15 }

const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const reads = async (page: Page) => (await page.locator('.record-corner').locator('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))
const exportWindow = (page: Page) => page.getByRole('dialog', { name: 'Export', exact: true })

test.afterEach(({ page }) => forgetKeptTakes(page))

/** What one picture of a film holds: how many of its pixels are of the orange of the picture and of the green of the plain shape. */
interface Held {
  readonly orange: number
  readonly green: number
}

/**
 * Every picture of a film as the browser decodes it, in order: its count of orange and of green pixels, and for
 * the places of `kept` the picture itself as a PNG.
 */
async function picturesOf(page: Page, film: Buffer, kind: Kind, kept: number[] = []): Promise<{ held: Held[]; pngs: Buffer[] }> {
  const read = await page.evaluate(
    async ([text, format, rate, wanted]) => {
      const bytes = Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))
      const held: Array<{ orange: number; green: number }> = []
      const pngs: string[] = []
      let sheet: OffscreenCanvas | null = null
      /** The picture that `source` holds now is counted and, where it is wanted, kept. */
      const take = async (source: CanvasImageSource, width: number, height: number): Promise<void> => {
        sheet ??= new OffscreenCanvas(width, height)
        const pen = sheet.getContext('2d', { willReadFrequently: true })!
        pen.drawImage(source, 0, 0, width, height)
        const { data } = pen.getImageData(0, 0, width, height)
        let orange = 0
        let green = 0
        for (let at = 0; at < data.length; at += 4) {
          if (data[at] > data[at + 1] + 40 && data[at + 1] > data[at + 2] + 40) orange += 1
          else if (data[at + 1] > data[at] + 50 && data[at + 1] > data[at + 2] + 30) green += 1
        }
        if (wanted.includes(held.length)) {
          const png = new Uint8Array(await (await sheet.convertToBlob({ type: 'image/png' })).arrayBuffer())
          let letters = ''
          for (let from = 0; from < png.length; from += 0x8000) letters += String.fromCharCode(...png.subarray(from, from + 0x8000))
          pngs.push(btoa(letters))
        }
        held.push({ orange, green })
      }
      if (format === 'gif') {
        /** The decoder of pictures that this browser has, as far as the case asks it. */
        type Decoder = new (from: { data: Uint8Array; type: string }) => { completed: Promise<void>; tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null }; decode: (which: { frameIndex: number }) => Promise<{ image: VideoFrame }> }
        const decoder = new (window as unknown as { ImageDecoder: Decoder }).ImageDecoder({ data: bytes, type: 'image/gif' })
        await Promise.all([decoder.tracks.ready, decoder.completed])
        const count = decoder.tracks.selectedTrack?.frameCount ?? 0
        for (let index = 0; index < count; index++) {
          const { image } = await decoder.decode({ frameIndex: index })
          await take(image, image.displayWidth, image.displayHeight)
          image.close()
        }
      } else {
        const video = document.createElement('video')
        video.muted = true
        const loaded = new Promise<void>((resolve, reject) => {
          video.onloadeddata = () => resolve()
          video.onerror = () => reject(new Error(video.error?.message ?? 'this browser does not play the film'))
        })
        video.src = URL.createObjectURL(new Blob([bytes], { type: `video/${format}` }))
        await loaded
        const count = Math.round(video.duration * rate)
        for (let index = 0; index < count; index++) {
          // The middle of the time in which the picture stands.
          await new Promise<void>((resolve) => {
            video.onseeked = () => resolve()
            video.currentTime = (index + 0.5) / rate
          })
          await new Promise((resolve) => requestAnimationFrame(resolve))
          await take(video, video.videoWidth, video.videoHeight)
        }
        URL.revokeObjectURL(video.src)
      }
      return { held, pngs }
    },
    [film.toString('base64'), kind, RATE[kind], kept] as const,
  )
  return { held: read.held, pngs: read.pngs.map((png) => Buffer.from(png, 'base64')) }
}

/** For a look where the run names a folder: the picture a tenth of a second after the two shapes came and the last one, with what the case read. */
async function keptForALook(page: Page, film: Buffer, kind: Kind, held: Held[], came: number, without: number[]): Promise<void> {
  const look = process.env.PICTURE_MID_TAKE_LOOK
  if (!look) return
  const soonAfter = Math.min(held.length - 1, Math.max(came, 0) + Math.ceil(RATE[kind] / 10))
  const { pngs } = await picturesOf(page, film, kind, [soonAfter, held.length - 1])
  writeFileSync(join(look, `${kind}-soon-after.png`), pngs[0])
  writeFileSync(join(look, `${kind}-last.png`), pngs[1])
  writeFileSync(join(look, `${kind}.json`), JSON.stringify({ kind, bytes: film.length, pictures: held.length, came, soonAfter, heldSoonAfter: held[soonAfter], heldLast: held[held.length - 1], without }))
}

for (const kind of KINDS) {
  test(`A film of a take in which a shape with a picture comes shows the picture wherever it shows the shape, to its last picture: ${kind}`, async ({ page, request }) => {
    const errors = await openApp(page, ROOM)
    if (kind !== 'gif') test.skip(await page.evaluate(() => typeof VideoEncoder === 'undefined'), 'this browser has no encoder for a video')
    const heldAtStop = await heldAfterStop(request)
    await page.evaluate((drawing) => window.__app.useDoc.getState().setDocument(drawing as never), PRINT_ROOM)
    await page.waitForFunction(() => window.__app.bridge.root!.scene.getObjectByName('node:press') !== undefined)
    await viewAtRest(page)

    await page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name: RECORD, exact: true }).click()
    await corner(page).getByRole('button', { name: RECORD }).click()
    await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
    await page.waitForTimeout(900)
    // One step of the page lays both: the take holds no moment with one of them alone.
    await page.evaluate(
      ([picture, fill]) => {
        const { addNode } = window.__app.useDoc.getState()
        addNode({ id: 'proof', kind: 'image', layerId: 'l_bench', x: -170, z: 60, label: 'Proof', imageSrc: picture })
        addNode({ id: 'ink', kind: 'box', layerId: 'l_bench', x: 170, z: 60, label: 'Ink', style: { fill } })
        window.__app.useUI.getState().clearSelection()
      },
      [PROOF, INK],
    )
    await page.waitForTimeout(900)
    await corner(page).getByRole('button', { name: STOP }).click()
    await expect.poll(() => reads(page)).toEqual(heldAtStop)
    await viewAtRest(page)

    await corner(page).getByRole('button', { name: SAVE }).click()
    await expect(exportWindow(page).getByRole('radio', { name: 'The recording', exact: true })).toBeChecked()
    await exportWindow(page).locator(`[role="option"][data-format="${kind}"]`).click()
    const coming = page.waitForEvent('download')
    await exportWindow(page).getByRole('button', { name: /^Export / }).click()
    const film = readFileSync(await (await coming).path())
    await expect(exportWindow(page)).toBeHidden()

    const { held } = await picturesOf(page, film, kind)
    const last = held[held.length - 1]
    const came = held.findIndex(({ green }) => green > last.green / 2)
    const without = held.map(({ orange }, index) => (index >= came && orange < last.orange * 0.9 ? index : -1)).filter((index) => index >= 0)
    await keptForALook(page, film, kind, held, came, without)
    // The film begins before the two came and ends with both: the picture in its orange, the plain shape in its green.
    expect([held[0].orange, held[0].green]).toEqual([0, 0])
    expect(last.green).toBeGreaterThan(1000)
    expect(last.orange).toBeGreaterThan(1000)
    expect(without, `the pictures from ${came} on that show the shape without its picture, of ${held.length}`).toEqual([])
    expect(errors).toEqual([])
  })
}
