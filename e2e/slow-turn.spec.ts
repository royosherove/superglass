import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A drawing whose start view says `slowTurn` opens in 3D turning slowly round the point that the view looks at.
 * The first press, key or wheel stops it where it is, and a go to a saved view in the middle of the turn glides
 * to that view and rests there. It opens still where the system asks for less motion and where the start view is
 * flat. The page's address names no view mode here: a page that names one honours no
 * start view.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const viewMode = (page: Page) => page.evaluate(() => window.__app.useUI.getState().viewMode as string)
/** Where the camera stands round the point it looks at, in degrees, as the stage says it now. */
const heading = (page: Page) =>
  page.evaluate(() => {
    const { position, target } = window.__app.bridge.camera!.getPose()
    return (Math.atan2(position[0] - target[0], position[2] - target[2]) * 180) / Math.PI
  })
/** Ten frames: more than the stage is left before a start view is shown. */
const frames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let left = 10
        const tick = (): void => (left-- > 0 ? void requestAnimationFrame(tick) : resolve())
        requestAnimationFrame(tick)
      }),
  )
/** Two readings of the heading, ten frames apart. */
async function readTwice(page: Page): Promise<[number, number]> {
  const first = await heading(page)
  await frames(page)
  return [first, await heading(page)]
}

/**
 * The drawing on the stage comes again as another drawing, as a file opened would bring it. Its start view says
 * that it opens turning and looks at the middle of its shapes: from a slant, or from right above through a lens
 * without depth, which is the flat view.
 */
async function arrivesWithTheWord(page: Page, how: 'in 3D' | 'flat'): Promise<void> {
  await page.evaluate((flat) => {
    const store = window.__app.useDoc.getState()
    const nodes = Object.values(store.doc.nodes) as Array<{ position: { x: number; z: number } }>
    const x = nodes.reduce((sum, node) => sum + node.position.x, 0) / nodes.length
    const z = nodes.reduce((sum, node) => sum + node.position.z, 0) / nodes.length
    const pose = flat
      ? { position: [x, 2000, z], target: [x, 0, z], projection: 'orthographic', zoom: 1 }
      : { position: [x + 900, 800, z + 900], target: [x, 0, z], projection: 'perspective', zoom: 1 }
    store.setDocument({ ...structuredClone(store.doc), id: flat ? 'd_word_flat' : 'd_word_3d', views: [{ id: 'v_word', name: 'Start view', start: true, slowTurn: true, pose }] })
  }, how === 'flat')
  await frames(page)
}

/** A place of the page where the stage itself is on top: no bar and no panel. */
async function placeOnStage(page: Page): Promise<{ x: number; y: number }> {
  const place = await page.evaluate(() => {
    for (const [across, down] of [[0.5, 0.82], [0.2, 0.5], [0.8, 0.5], [0.5, 0.25]]) {
      const [x, y] = [Math.round(innerWidth * across), Math.round(innerHeight * down)]
      if (document.elementFromPoint(x, y)?.tagName === 'CANVAS') return { x, y }
    }
    return null
  })
  expect(place, 'a place where the stage is on top').not.toBeNull()
  return place!
}

/** What a person does first: each of them stops the turn. */
const FIRST_THINGS: [string, (page: Page) => Promise<void>][] = [
  [
    'a press on the stage',
    async (page) => {
      const { x, y } = await placeOnStage(page)
      await page.mouse.click(x, y)
    },
  ],
  ['a key', (page) => page.keyboard.press('Shift')],
  [
    'a turn of the wheel over the stage',
    async (page) => {
      const { x, y } = await placeOnStage(page)
      await page.mouse.move(x, y)
      await page.mouse.wheel(0, -120)
    },
  ],
]

for (const [what, does] of FIRST_THINGS) {
  test(`a drawing that arrives with a 3D start view that says slowTurn turns, and ${what} stops it where it is`, async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny')
    await viewAtRest(page)
    await arrivesWithTheWord(page, 'in 3D')

    expect(await viewMode(page)).toBe('3d')
    const [first, second] = await readTwice(page)
    expect(Math.abs(second - first), 'the camera has gone on round between two readings').toBeGreaterThan(0.01)

    await does(page)
    await viewAtRest(page)
    const [third, fourth] = await readTwice(page)
    expect(fourth, 'the camera stands where it was stopped').toBe(third)
    expect(errors).toEqual([])
  })
}

/** From where the camera looks, as the stage says it now: the point looked at, and how far round it and how high over the ground the eye stands, in degrees. */
const lookedFrom = (page: Page) =>
  page.evaluate(() => {
    const { position, target } = window.__app.bridge.camera!.getPose()
    const [dx, dy, dz] = position.map((at: number, axis: number) => at - target[axis])
    return { target, round: (Math.atan2(dx, dz) * 180) / Math.PI, high: (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI }
  })

test('a go to a saved view by its command in the middle of a turn glides to that view and rests there: the turn is over', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny')
  await viewAtRest(page)
  await arrivesWithTheWord(page, 'in 3D')

  // A second view is saved from another side while the drawing turns: the turn goes on.
  const other = await page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    const [x, , z] = store.doc.views[0].pose.target as number[]
    const pose = { position: [x - 660, 500, z + 250], target: [x + 40, 0, z - 30], projection: 'perspective', zoom: 1 }
    store.saveView('Other side', pose)
    return pose
  })
  const [first, second] = await readTwice(page)
  expect(Math.abs(second - first), 'the camera has gone on round between two readings').toBeGreaterThan(0.01)

  // The command of the second saved view, as Alt+2 runs it, with no key pressed: a key alone would end the turn.
  expect(await page.evaluate(() => window.__app.runCommand('view.saved.2') as boolean)).toBe(true)
  await viewAtRest(page)

  const rest = await lookedFrom(page)
  rest.target.forEach((at: number, axis: number) => expect(at, 'the point looked at is the saved view\'s').toBeCloseTo(other.target[axis], 1))
  expect(rest.round, 'the eye stands round that point where the view was saved from').toBeCloseTo((Math.atan2(-700, 280) * 180) / Math.PI, 1)
  expect(rest.high, 'and as high over the ground').toBeCloseTo((Math.atan2(500, Math.hypot(700, 280)) * 180) / Math.PI, 1)
  const [third, fourth] = await readTwice(page)
  expect(fourth, 'the camera stands at the saved view').toBe(third)
  expect(errors).toEqual([])
})

test('where the system asks for less motion the drawing opens still at its start view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = await openApp(page, 'sample=tiny')
  await viewAtRest(page)
  await arrivesWithTheWord(page, 'in 3D')

  expect(await viewMode(page)).toBe('3d')
  const [first, second] = await readTwice(page)
  expect(second).toBe(first)
  expect(first, 'the camera stands at the start view: a slant of 45 degrees').toBeCloseTo(45, 3)
  expect(errors).toEqual([])
})

test('a flat start view that says slowTurn opens flat and still, and keeps the word', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny')
  await viewAtRest(page)
  await arrivesWithTheWord(page, 'flat')

  expect(await viewMode(page)).toBe('2d')
  const [first, second] = await readTwice(page)
  expect(second).toBe(first)
  expect(await page.evaluate(() => window.__app.useDoc.getState().doc.views.map((view: { slowTurn?: boolean }) => view.slowTurn))).toEqual([true])
  expect(errors).toEqual([])
})
