import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PAUSE, PLAY, RECORD, RECORD_CORNER, SAVE, STOP } from '../src/ui/record/recordWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * A video of a recording shows the small 3D model of the diagram inside a shape where it stood on the canvas
 * while the pointer rested on that shape, small and grown in hand, and the card of the shape stands off it. With
 * the tick Hover off it shows none, and after a video none of it is left on the stage. In the 3D view, by a real
 * pointer at 1280 x 720: where a model stood is read from the scene as each picture is drawn, and that the video
 * holds it from the colours of two GIFs of one take. Play shows the model at the same place: it stands still while
 * Play is paused, a pull of the track brings the one of that moment, and once Play ends the person has their own again.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const AGENT = 'Orchestrator'
const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const exportWindow = (page: Page) => page.getByRole('dialog', { name: 'Export', exact: true })
const hoverTick = (page: Page) => exportWindow(page).getByRole('switch', { name: 'Hover', exact: true })
/** What the corner reads while a take is held after Stop, by its first words. */
let held: string[] = []
test.beforeEach(async ({ request }) => void (held = await heldAfterStop(request)))
test.afterEach(({ page }) => forgetKeptTakes(page))
const takeIsHeld = (page: Page) => expect(page.locator('.record-corner').locator('button')).toHaveCount(held.length)

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}
/** A model as the scene draws it: where its origin is in the drawing, its size there, and its box on the page. */
interface Drawn {
  at: number[]
  scale: number
  box: Box
}
/** What was on the page as a picture of the video was drawn: the model, and the card where one had its place. */
interface Seen {
  model: Drawn
  card: Box | null
}

/** Gives the page the two questions of the case: how a model is drawn, by its name in the scene, and what is seen as each picture is drawn. */
async function layQuestions(page: Page): Promise<void> {
  await page.evaluate(() => {
    const root = () => window.__app.bridge.root!
    const drawn = (name: string) => {
      const holder = root().scene.getObjectByName(name)
      if (!holder?.visible || holder.children.length === 0) return null
      const canvas = root().gl.domElement.getBoundingClientRect()
      const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
      holder.updateMatrixWorld(true)
      holder.traverse((part: any) => {
        if (!part.geometry || part.name === 'miniature-press') return
        part.geometry.computeBoundingBox()
        const { min, max } = part.geometry.boundingBox
        for (const x of [min.x, max.x])
          for (const y of [min.y, max.y])
            for (const z of [min.z, max.z]) {
              const seen = holder.position.clone().set(x, y, z).applyMatrix4(part.matrixWorld).project(root().camera)
              const [left, top] = [canvas.left + ((seen.x + 1) / 2) * canvas.width, canvas.top + ((1 - seen.y) / 2) * canvas.height]
              Object.assign(box, { left: Math.min(box.left, left), right: Math.max(box.right, left), top: Math.min(box.top, top), bottom: Math.max(box.bottom, top) })
            }
      })
      return { at: holder.position.toArray(), scale: holder.scale.x, box }
    }
    const seen: unknown[] = []
    const { scene } = root()
    const after = scene.onAfterRender
    scene.onAfterRender = (...told: unknown[]) => {
      ;(after as (...told: unknown[]) => void).apply(scene, told)
      const model = drawn('film-miniature')
      if (!model) return
      const card = document.querySelector<HTMLElement>('.whatis[data-filmed]')
      const at = card && card.style.opacity !== '0' ? card.getBoundingClientRect() : null
      seen.push({ model, card: at && { left: at.left, top: at.top, right: at.right, bottom: at.bottom } })
    }
    Object.assign(window, { caseAsks: { drawn, seen } })
  })
}
const drawnNow = (page: Page, name: string) => page.evaluate((asked) => (window as unknown as { caseAsks: { drawn: (name: string) => Drawn | null } }).caseAsks.drawn(asked), name)
/** What was seen since the last asking. */
const seenInPictures = (page: Page) => page.evaluate(() => (window as unknown as { caseAsks: { seen: Seen[] } }).caseAsks.seen.splice(0))

/** The model of the person once it stands still: two looks a moment apart find it at one place and of one size. */
async function modelAtRest(page: Page): Promise<Drawn> {
  let was: Drawn | null = null
  await expect(async () => {
    const [before, now] = [was, (was = await drawnNow(page, 'miniature'))]
    expect(now).not.toBeNull()
    expect([now!.at, now!.scale]).toEqual([before?.at, before?.scale])
  }).toPass({ timeout: 15_000, intervals: [150] })
  return was!
}

/** The hand finds the shape in 3D: straight up from its place on the ground, until the scene says that the pointer is on it. */
async function placeOf(page: Page, id: string): Promise<{ x: number; y: number }> {
  const from = await shapeOnPage(page, id)
  for (let up = 0; up <= 200; up += 8) {
    await page.mouse.move(from.x, from.y - up)
    await page.waitForTimeout(60)
    if ((await page.evaluate(() => window.__app.useUI.getState().hoveredNodeId)) === id) return { x: from.x, y: from.y - up - 4 }
  }
  throw new Error('The pointer did not find the shape above its place on the ground.')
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

/** Which part of the pixels of a box differs plainly between two GIFs, in each of their pictures. */
const partsThatDiffer = (page: Page, gifs: [Buffer, Buffer], box: { x: number; y: number; width: number; height: number }) =>
  page.evaluate(
    async ({ texts, box }) => {
      /** The decoder of pictures that this browser has, as far as the case asks it. */
      type Decoder = new (from: { data: Uint8Array; type: string }) => { completed: Promise<void>; tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } }; decode: (which: { frameIndex: number }) => Promise<{ image: VideoFrame }> }
      const { ImageDecoder } = window as unknown as { ImageDecoder: Decoder }
      const [one, other] = texts.map((text) => new ImageDecoder({ data: Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)), type: 'image/gif' }))
      for (const decoder of [one, other]) {
        await decoder.tracks.ready
        await decoder.completed
      }
      const pixels = async (decoder: typeof one, frameIndex: number): Promise<Uint8ClampedArray> => {
        const { image } = await decoder.decode({ frameIndex })
        const pen = new OffscreenCanvas(image.displayWidth, image.displayHeight).getContext('2d')!
        pen.drawImage(image, 0, 0)
        image.close()
        return pen.getImageData(box.x, box.y, box.width, box.height).data
      }
      const parts: number[] = []
      for (let frame = 0; frame < one.tracks.selectedTrack.frameCount; frame++) {
        const [a, b] = [await pixels(one, frame), await pixels(other, frame)]
        let differ = 0
        for (let at = 0; at < a.length; at += 4) if (Math.hypot(a[at] - b[at], a[at + 1] - b[at + 1], a[at + 2] - b[at + 2]) > 40) differ++
        parts.push((4 * differ) / a.length)
      }
      return parts
    },
    { texts: gifs.map((gif) => gif.toString('base64')), box },
  )

const meet = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/** The drawing with the diagram inside a shape, in 3D, with Record on: a place on the canvas where nothing is, and one where the hand is on that shape. */
async function opened(page: Page): Promise<{ errors: string[]; stage: { x: number; y: number; width: number; height: number }; empty: { x: number; y: number }; hand: { x: number; y: number } }> {
  const errors = await openApp(page, 'app=basic&sample=ai-software-factory&mode=3d&shell=lean')
  await page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name: RECORD, exact: true }).click()
  await viewAtRest(page)
  await layQuestions(page)
  const stage = (await page.locator('canvas').first().boundingBox())!
  const empty = { x: stage.x + 40, y: stage.y + stage.height - 60 }
  const id = await page.evaluate((label) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((shape) => shape.label === label)!.id, AGENT)
  const hand = await placeOf(page, id)
  await page.mouse.move(empty.x, empty.y)
  await expect.poll(() => drawnNow(page, 'miniature')).toBeNull()
  return { errors, stage, empty, hand }
}

/** A take in which the pointer rests on the shape and then on its model: the model of the person small and grown in hand, once each stood still. */
async function takeOfTheModel(page: Page, { empty, hand }: { empty: { x: number; y: number }; hand: { x: number; y: number } }): Promise<{ small: Drawn; inHand: Drawn }> {
  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  await page.waitForTimeout(500)
  await page.mouse.move(hand.x, hand.y, { steps: 4 })
  const small = await modelAtRest(page)
  await page.waitForTimeout(800)
  await page.mouse.move((small.box.left + small.box.right) / 2, (small.box.top + small.box.bottom) / 2, { steps: 6 })
  await expect.poll(async () => (await drawnNow(page, 'miniature'))?.scale).toBeGreaterThan(small.scale)
  const inHand = await modelAtRest(page)
  await page.mouse.move(empty.x, empty.y, { steps: 6 })
  await expect.poll(() => drawnNow(page, 'miniature')).toBeNull()
  await page.waitForTimeout(400)
  await corner(page).getByRole('button', { name: STOP }).click()
  await takeIsHeld(page)
  await viewAtRest(page)
  return { small, inHand }
}

test('A video shows the small 3D model where it stood over its shape, small and in hand, with the card off it; with Hover off it shows none, and the model of the person comes again after both', async ({ page }) => {
  const { errors, stage, empty, hand } = await opened(page)
  const { small, inHand } = await takeOfTheModel(page, { empty, hand })

  await seenInPictures(page)
  await corner(page).getByRole('button', { name: SAVE }).click()
  await exportWindow(page).locator('[role="option"][data-format="gif"]').click()
  await expect(hoverTick(page)).toBeChecked()
  const shown = await savedGif(page, 'model-on.gif')
  const pictures = await seenInPictures(page)
  expect(await page.evaluate(() => Boolean(window.__app.bridge.root!.scene.getObjectByName('film-miniature')))).toBe(false)

  await corner(page).getByRole('button', { name: SAVE }).click()
  await hoverTick(page).focus()
  await page.keyboard.press('Space')
  await expect(hoverTick(page)).not.toBeChecked()
  const bare = await savedGif(page, 'model-off.gif')
  expect(await seenInPictures(page)).toEqual([])

  // Small and in hand it stands in pictures of the video where it stood on the canvas, and as large.
  const stoodAt = ({ at, scale }: Drawn) => pictures.filter(({ model }) => Math.hypot(...model.at.map((value, axis) => value - at[axis])) < 0.01 && Math.abs(model.scale - scale) < 1e-4).length
  test.info().annotations.push({ type: 'read', description: JSON.stringify({ pictures: pictures.length, small: stoodAt(small), inHand: stoodAt(inHand), withCard: pictures.filter(({ card }) => card).length }) })
  expect(stoodAt(small)).toBeGreaterThan(5)
  expect(stoodAt(inHand)).toBeGreaterThan(2)
  const beside = pictures.filter(({ card }) => card !== null)
  expect(beside.length).toBeGreaterThan(5)
  expect(beside.filter(({ model, card }) => meet(model.box, card!))).toEqual([])

  // The video holds it: in the middle of its place the two videos differ while it stood, and neither before nor after.
  const [width, height] = [Math.floor((small.box.right - small.box.left) / 2), Math.floor((small.box.bottom - small.box.top) / 2)]
  const parts = await partsThatDiffer(page, [shown, bare], { x: Math.round(small.box.left - stage.x + width / 2), y: Math.round(small.box.top - stage.y + height / 2), width, height })
  expect(Math.max(...parts.slice(0, 5), ...parts.slice(-3))).toBeLessThan(0.02)
  expect(parts.filter((part) => part > 0.3).length).toBeGreaterThan(10)

  await page.mouse.move(hand.x, hand.y, { steps: 4 })
  expect((await modelAtRest(page)).at.map(Math.round)).toEqual(small.at.map(Math.round))
  expect(errors).toEqual([])
})

/** The track of the look, and the moment that it is at. */
const track = (page: Page) => corner(page).getByRole('slider')
const moment = async (page: Page) => Number(await track(page).getAttribute('aria-valuenow'))
/** The names of the holders of a model that the scene draws now. */
const modelsDrawn = async (page: Page) => {
  const drawn: string[] = []
  for (const name of ['miniature', 'film-miniature']) if (await drawnNow(page, name)) drawn.push(name)
  return drawn
}

test('Play shows the small 3D model where it stood, small and in hand; it stands still while Play is paused, a pull of the track brings the one of that moment, and it is gone after Escape, at the end of Play and under another drawing, where the person has their own model again', async ({ page }) => {
  const { errors, empty, hand } = await opened(page)
  const { small, inHand } = await takeOfTheModel(page, { empty, hand })
  const stoodAt = (drawn: Drawn | null, live: Drawn): boolean => drawn !== null && Math.hypot(...drawn.at.map((value, axis) => value - live.at[axis])) < 0.01 && Math.abs(drawn.scale - live.scale) < 1e-4
  const turn = () => page.evaluate(() => window.__app.bridge.root!.scene.getObjectByName('film-miniature')!.children[0].rotation.y)
  /** Pulls the track by its keys until the model of that moment stands as `live` did. */
  const pullTo = async (key: string, live: Drawn): Promise<void> => {
    for (let step = 0; step < 80; step++) {
      if (stoodAt(await drawnNow(page, 'film-miniature'), live)) return
      await page.keyboard.press(key)
      await page.waitForTimeout(80)
    }
    throw new Error('The model did not come to stand there.')
  }

  // The hand of whoever plays rests on the shape meanwhile, and no model comes of that.
  await corner(page).getByRole('button', { name: PLAY }).click()
  await page.mouse.move(hand.x, hand.y, { steps: 4 })
  await expect.poll(() => modelsDrawn(page), { intervals: [60] }).toEqual(['film-miniature'])
  await corner(page).getByRole('button', { name: PAUSE }).click()

  await track(page).focus()
  await page.keyboard.press('Home')
  await expect.poll(() => modelsDrawn(page)).toEqual([])
  await pullTo('ArrowRight', small)
  const [at, turned] = [await moment(page), await turn()]
  if (process.env.RECORD_KINDS_LOOK) await page.screenshot({ path: join(process.env.RECORD_KINDS_LOOK, 'play-small.png') })
  await page.waitForTimeout(700)
  expect([await moment(page), await turn()]).toEqual([at, turned])
  expect(await modelsDrawn(page)).toEqual(['film-miniature'])
  await pullTo('ArrowRight', inHand)
  expect(await turn()).not.toBe(turned)
  if (process.env.RECORD_KINDS_LOOK) await page.screenshot({ path: join(process.env.RECORD_KINDS_LOOK, 'play-in-hand.png') })
  await pullTo('ArrowLeft', small)
  await page.keyboard.press('End')
  await expect.poll(() => modelsDrawn(page)).toEqual([])
  await pullTo('ArrowLeft', small)

  await page.keyboard.press('Escape')
  await takeIsHeld(page)
  await expect.poll(() => page.evaluate(() => Boolean(window.__app.bridge.root!.scene.getObjectByName('film-miniature')))).toBe(false)
  await page.mouse.move(empty.x, empty.y)
  await page.mouse.move(hand.x, hand.y, { steps: 4 })
  expect((await modelAtRest(page)).at.map(Math.round)).toEqual(small.at.map(Math.round))
  await page.mouse.move(empty.x, empty.y)

  // Play that runs to its end leaves none either, and the hand has its own.
  await corner(page).getByRole('button', { name: PLAY }).click()
  await expect.poll(() => modelsDrawn(page), { intervals: [60] }).toEqual(['film-miniature'])
  await takeIsHeld(page)
  await expect.poll(() => modelsDrawn(page)).toEqual([])
  await page.mouse.move(hand.x, hand.y, { steps: 4 })
  expect((await modelAtRest(page)).at.map(Math.round)).toEqual(small.at.map(Math.round))

  // Another drawing is opened with the model of the look up.
  await page.mouse.move(empty.x, empty.y)
  await corner(page).getByRole('button', { name: PLAY }).click()
  await expect.poll(() => modelsDrawn(page), { intervals: [60] }).toEqual(['film-miniature'])
  await page.evaluate(() => window.__app.runCommand('file.new'))
  await expect.poll(() => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)).toBe(0)
  await expect.poll(() => modelsDrawn(page)).toEqual([])
  expect(errors).toEqual([])
})
