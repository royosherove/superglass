import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * The example "AI software factory" as its card opens it in the flat view, in a window of 1280 by 720: it opens
 * a little larger than the stage fits it, with the strip at the top of the stage given to the drawing. What the
 * start leaves as it was is held against the same example opened by its address, which the stage frames by
 * itself: the key of the 3D view straight after the card, and Fit.
 */
const WINDOW = { width: 1280, height: 720 }
test.use({ viewport: WINDOW })

const EXAMPLE = 'AI software factory'
const ADDRESS = 'sample=ai-software-factory'
/** The px that the entry of the example keeps free at the top of the stage, and the strip that the fit of the stage keeps at the top and at the foot. */
const TOP_ROOM = 12
const STRIP = 56

/** Where the camera rests, and what of the drawing is on the stage. */
interface Seen {
  mode: string
  automatic: boolean
  position: number[]
  target: number[]
  zoom: number
  stageHeight: number
  /** The shapes of which a corner lies outside the stage, by their names. */
  cut: string[]
}

const seen = (page: Page): Promise<Seen> =>
  page.evaluate(() => {
    const { bridge, useDoc, useUI } = window.__app
    const { camera, scene, size } = bridge.root
    const pose = bridge.camera.getPose()
    const cut: string[] = []
    const nodes = useDoc.getState().doc.nodes as Record<string, { label?: string; size: { width: number; depth: number; height: number } }>
    for (const [id, node] of Object.entries(nodes)) {
      const shape = scene.getObjectByName(`node:${id}`)
      if (!shape?.parent) continue
      for (const dx of [-node.size.width / 2, node.size.width / 2])
        for (const dz of [-node.size.depth / 2, node.size.depth / 2])
          for (const dy of [0, node.size.height]) {
            const corner = shape.parent.localToWorld(shape.position.clone().set(shape.position.x + dx, shape.position.y + dy, shape.position.z + dz)).project(camera)
            if (Math.abs(corner.x) > 1 || Math.abs(corner.y) > 1) cut.push(node.label ?? id)
          }
    }
    return {
      mode: useUI.getState().viewMode as string,
      automatic: bridge.camera.framingIsAutomatic?.() === true,
      position: [...pose.position],
      target: [...pose.target],
      zoom: pose.zoom,
      stageHeight: size.height,
      cut: [...new Set(cut)],
    }
  })

/** A page of its own context with the example opened by its card, from the flat view. */
async function byCard(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext({ viewport: WINDOW })).newPage()
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator('.ex-dialog').getByRole('tab', { name: 'AI factories', exact: true }).click()
  await page.locator('.ex-dialog .ex-card', { has: page.locator('.ex-card__name', { hasText: new RegExp(`^${EXAMPLE}$`) }) }).click()
  await expect(page.locator('.ex-dialog')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)).toBe(EXAMPLE)
  await viewAtRest(page)
  expect(errors).toEqual([])
  return page
}

/** A page of its own context with the example opened by its address: the stage frames it by itself. */
async function byAddress(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext({ viewport: WINDOW })).newPage()
  const errors = await openApp(page, ADDRESS)
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)).toBe(EXAMPLE)
  await viewAtRest(page)
  expect(errors).toEqual([])
  return page
}

async function press(page: Page, key: string): Promise<Seen> {
  await page.keyboard.press(key)
  await viewAtRest(page)
  return seen(page)
}

/** How far two places are apart, in units of the drawing. */
const apart = (a: number[], b: number[]) => Math.hypot(...a.map((at, axis) => at - b[axis]))

test('the card opens the example flat with 12 px free at the top of the stage where its address opens it between the strips of the bars: larger, its foot where it was, every shape on the stage', async ({ browser }) => {
  const [card, address] = [await seen(await byCard(browser)), await seen(await byAddress(browser))]
  expect([address.mode, address.automatic]).toEqual(['2d', true])
  expect([card.mode, card.automatic, card.cut]).toEqual(['2d', false, []])
  // The zoom grows as the part grows: the height of the stage less the room at the top and the strip at the foot, over the height less both strips.
  const height = card.stageHeight
  expect(card.zoom / address.zoom).toBeCloseTo((height - TOP_ROOM - STRIP) / (height - 2 * STRIP), 3)
  // The foot stays: the middle of the stage shows a place of the drawing that lies lower by half of what the top gave up.
  expect((card.target[2] - address.target[2]) * card.zoom).toBeCloseTo((STRIP - TOP_ROOM) / 2, 0)
  expect(card.target[0]).toBeCloseTo(address.target[0], 3)
})

test('the key of the 3D view straight after the card frames the four layers as the stage frames them for the example opened by its address, every shape on the stage', async ({ browser }) => {
  const [card, address] = [await press(await byCard(browser), '3'), await press(await byAddress(browser), '3')]
  expect([address.mode, address.automatic, address.cut]).toEqual(['3d', true, []])
  expect([card.mode, card.automatic, card.cut]).toEqual(['3d', true, []])
  expect(apart(card.position, address.position)).toBeLessThan(1)
  expect(apart(card.target, address.target)).toBeLessThan(1)
})

test('Fit after the card gives the fit of the stage, as the example opened by its address shows it', async ({ browser }) => {
  const [card, address] = [await press(await byCard(browser), '1'), await seen(await byAddress(browser))]
  expect([card.mode, card.automatic]).toEqual(['2d', true])
  expect(card.zoom).toBeCloseTo(address.zoom, 6)
  expect(apart(card.target, address.target)).toBeLessThan(0.001)
})

test('a person in the 3D view who opens the card stays there, framed as the stage frames the example', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: WINDOW })).newPage()
  await openApp(page, 'sample=tiny&mode=3d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator('.ex-dialog').getByRole('tab', { name: 'AI factories', exact: true }).click()
  await page.locator('.ex-dialog .ex-card', { has: page.locator('.ex-card__name', { hasText: new RegExp(`^${EXAMPLE}$`) }) }).click()
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)).toBe(EXAMPLE)
  await viewAtRest(page)
  const card = await seen(page)
  const address = await press(await byAddress(browser), '3')
  expect([card.mode, card.automatic, card.cut]).toEqual(['3d', true, []])
  expect(apart(card.position, address.position)).toBeLessThan(1)
  expect(apart(card.target, address.target)).toBeLessThan(1)
})
