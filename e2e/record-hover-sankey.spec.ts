import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { RECORD, RECORD_CORNER, SAVE, STOP } from '../src/ui/record/recordWords.ts'
import { openApp, settled, shapeOnPage, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'
import { layBudget } from './sankeyLayKit.ts'

/*
 * A film of a Sankey fades the bands that are not up or down the flow from the band or the bar that was pointed
 * at in the recording, as the canvas did, in the flat view and in 3D. With the tick Hover off no band fades, and
 * neither film changes with what the person who saves has selected. By a real pointer at 1280 x 720, read from
 * the colours of two GIFs of one take. The Sankey is laid by the sources in the page: a development server.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const exportWindow = (page: Page) => page.getByRole('dialog', { name: 'Export', exact: true })
const hoverTick = (page: Page) => exportWindow(page).getByRole('switch', { name: 'Hover', exact: true })
/** What the corner reads while a take is held after Stop, by its first words. */
let held: string[] = []
test.beforeEach(async ({ request }) => void (held = await heldAfterStop(request)))
test.afterEach(({ page }) => forgetKeptTakes(page))
const takeIsHeld = (page: Page) => expect(page.locator('.record-corner').locator('button')).toHaveCount(held.length)

interface Spot {
  x: number
  y: number
}

/** The band that is pointed at, by its connector, and the bar that it reaches. */
const BAND = 'e-Budget-Rent'
const BAR = 'Rent'

/** Where the middle of each band is on the page: the place of the plate that a picked band wears. */
async function bandsOnPage(page: Page): Promise<Record<string, Spot>> {
  const pick = async (edgeIds: string[]) => {
    await page.evaluate((ids) => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: ids }), edgeIds)
    await settled(page)
  }
  await pick(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.edges)))
  const spots = await page.evaluate(() => {
    const root = window.__app.bridge.root!
    const camera = root.camera
    camera.updateMatrixWorld()
    const stage = root.gl.domElement.getBoundingClientRect()
    const found: Record<string, { x: number; y: number }> = {}
    for (const id of Object.keys(window.__app.useDoc.getState().doc.edges)) {
      const at = root.scene.getObjectByName(`sankey-amount:${id}`)!.getWorldPosition(camera.position.clone()).project(camera)
      found[id] = { x: stage.left + ((at.x + 1) / 2) * stage.width, y: stage.top + ((1 - at.y) / 2) * stage.height }
    }
    return found
  })
  await pick([])
  return spots
}

/** The GIF of the take as the window stands, and a copy of it for a look where the run names a folder. */
async function savedGif(page: Page, name: string): Promise<Buffer> {
  const coming = page.waitForEvent('download')
  await exportWindow(page).getByRole('button', { name: /^Export / }).click()
  const path = await (await coming).path()
  await expect(exportWindow(page)).toBeHidden()
  await takeIsHeld(page)
  if (process.env.RECORD_KINDS_LOOK) copyFileSync(path, join(process.env.RECORD_KINDS_LOOK, name))
  return readFileSync(path)
}

/** The mean colour of a small square round each place, in the pictures of a GIF that are drawn at these milliseconds. */
const coloursAt = (page: Page, gif: Buffer, times: number[], places: Spot[]) =>
  page.evaluate(
    async ({ text, times, places }) => {
      /** The decoder of pictures that this browser has, as far as the case asks it. */
      type Decoder = new (from: { data: Uint8Array; type: string }) => { completed: Promise<void>; tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } }; decode: (which: { frameIndex: number }) => Promise<{ image: VideoFrame }> }
      const decoder = new (window as unknown as { ImageDecoder: Decoder }).ImageDecoder({ data: Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)), type: 'image/gif' })
      await decoder.tracks.ready
      await decoder.completed
      const read: number[][][] = []
      for (const ms of times) {
        const { image } = await decoder.decode({ frameIndex: Math.min(Math.ceil((ms * 15) / 1000), decoder.tracks.selectedTrack.frameCount - 1) })
        const pen = new OffscreenCanvas(image.displayWidth, image.displayHeight).getContext('2d')!
        pen.drawImage(image, 0, 0)
        image.close()
        read.push(
          places.map(({ x, y }) => {
            const { data } = pen.getImageData(Math.round(x) - 2, Math.round(y) - 2, 5, 5)
            return [0, 1, 2].map((channel) => data.reduce((sum, value, at) => (at % 4 === channel ? sum + value : sum), 0) / 25)
          }),
        )
      }
      return read
    },
    { text: gif.toString('base64'), times, places },
  )

/** How far two colours are apart, over the three channels. */
const apart = (one: number[], other: number[]): number => Math.hypot(...one.map((value, channel) => value - other[channel]))

for (const { mode, view } of [
  { mode: '2d', view: 'the flat view' },
  { mode: '3d', view: '3D' },
]) {
  test(`A GIF of a Sankey in ${view} fades the other bands while a band is pointed at in the recording and while a bar is, and draws them whole before, between and after; saved with Hover off it fades none (the case lays the Sankey by the sources in the page)`, async ({ page }) => {
    const errors = await openApp(page, `app=basic&sample=tiny&mode=${mode}&shell=lean`)
    await layBudget(page)
    await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ showGrid: false }))
    await viewAtRest(page)
    const stage = (await page.locator('canvas').first().boundingBox())!
    const spots = await bandsOnPage(page)
    const bar = await shapeOnPage(page, BAR)
    const empty = { x: stage.x + 40, y: stage.y + stage.height - 60 }

    /** The bands that the canvas draws whole while the band is pointed at, read from the sources: the others fade. */
    const whole = await page.evaluate(
      async ({ band, paths }) => {
        const { sankeyReach } = await import(paths.reach)
        const { sankeyLaid } = await import(paths.laid)
        const { readSankeys } = await import(paths.model)
        const { doc } = window.__app.useDoc.getState()
        return [...(sankeyReach(sankeyLaid(doc, readSankeys(doc).sankeyOf(band).id).bands, { band }) as Set<string>)]
      },
      { band: BAND, paths: { reach: '/src/geometry/sankeyReach.ts', laid: '/src/geometry/sankeyLaid.ts', model: '/src/model/sankey.ts' } },
    )
    const far = (id: string) => Math.hypot(spots[id].x - bar.x, spots[id].y - bar.y)
    // The faded band that lies furthest from the pointer: no card of the film lies over it.
    const faded = Object.keys(spots).filter((id) => !whole.includes(id)).sort((a, b) => far(b) - far(a))[0]
    const places = [faded, whole.find((id) => id !== BAND)!].map((id) => ({ x: spots[id].x - stage.x, y: spots[id].y - stage.y }))

    await page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name: RECORD, exact: true }).click()
    await page.mouse.move(empty.x, empty.y)
    await corner(page).getByRole('button', { name: RECORD }).click()
    await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
    await page.waitForTimeout(500)
    for (const [name, on] of [['band', spots[BAND]], ['bar', bar]] as const) {
      await page.mouse.move(on.x, on.y, { steps: 4 })
      await page.waitForTimeout(1000)
      if (process.env.RECORD_KINDS_LOOK) await page.screenshot({ path: join(process.env.RECORD_KINDS_LOOK, `sankey-app-${name}-${mode}.png`) })
      await page.mouse.move(empty.x, empty.y, { steps: 4 })
      await page.waitForTimeout(900)
    }
    await corner(page).getByRole('button', { name: STOP }).click()
    await takeIsHeld(page)
    await viewAtRest(page)

    const track = await page.evaluate(async () => {
      const { useTake } = await import('/src/record/takeSession.ts' as string)
      return (useTake.getState().take as { hover: Array<{ ms: number; is: { nodeId: string | null; bandId?: string } }> }).hover
    })
    /** The middle of the rest on the band or the bar: from its first entry to the entry that ends it. */
    const during = (holds: (is: (typeof track)[number]['is']) => boolean): number => {
      const from = track.findIndex(({ is }) => holds(is))
      const to = track.findIndex(({ is }, at) => at > from && !holds(is))
      expect([from >= 0, to > from]).toEqual([true, true])
      return (track[from].ms + track[to].ms) / 2
    }
    const [onBand, onBar] = [during(({ bandId, nodeId }) => bandId === BAND && nodeId === null), during(({ nodeId }) => nodeId === BAR)]
    const end = track.at(-1)!.ms + 400
    const times = [100, onBand, (onBand + onBar) / 2, onBar, end]

    // The person who saves has a bar selected: neither film changes with it.
    await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), BAR)
    await corner(page).getByRole('button', { name: SAVE }).click()
    await exportWindow(page).locator('[role="option"][data-format="gif"]').click()
    await expect(hoverTick(page)).toBeChecked()
    const shown = await savedGif(page, `sankey-on-${mode}.gif`)
    await corner(page).getByRole('button', { name: SAVE }).click()
    await hoverTick(page).focus()
    await page.keyboard.press('Space')
    await expect(hoverTick(page)).not.toBeChecked()
    const bare = await savedGif(page, `sankey-off-${mode}.gif`)

    /** How far the faded band and the whole one are from their colours in the first picture, at each of the times. */
    const turned = async (gif: Buffer): Promise<number[][]> => {
      const [first, ...later] = await coloursAt(page, gif, times, places)
      return later.map((now) => now.map((colour, nth) => Math.round(apart(colour, first[nth]))))
    }
    const [withHover, without] = [await turned(shown), await turned(bare)]
    test.info().annotations.push({ type: 'read', description: JSON.stringify({ faded, times, withHover, without }) })
    for (const [nth, isFaded] of [true, false, true, false].entries()) {
      const [fades, stays] = withHover[nth]
      if (isFaded) expect(fades, `the faded band at ${times[nth + 1]} ms`).toBeGreaterThan(20)
      else expect(fades, `the faded band at ${times[nth + 1]} ms`).toBeLessThan(6)
      expect(stays, `the band up the flow at ${times[nth + 1]} ms`).toBeLessThan(6)
    }
    expect(Math.max(...without.flat())).toBeLessThan(6)
    expect(errors).toEqual([])
  })
}
