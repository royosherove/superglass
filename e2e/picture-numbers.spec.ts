import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * The small example of three plain shapes stores no number on a shape, and nothing in it says how work runs. So
 * no shape of it says a line of numbers under its name: the usual numbers of a kind of shape stay off the
 * drawing until one shape stores a number of a run, and go again when that number is taken off.
 */

const EXAMPLE = 'sample=tiny'
/** The shape in the middle: the pointer rests on it, and it is the one that stores a number. */
const AGENT = 'n_b'
/** A shape that never stores a number: what it says under its name is usual for its kind. */
const OTHER = 'n_a'
const FRAMES = 40

/** What the stage says under its shapes: the line of each shape that says one, how many lines it draws, and where the name of one shape stands on the page. */
interface Said {
  lines: Record<string, string>
  drawn: number
  name: { x: number; y: number } | null
}

/**
 * The stage read in every frame: each reading that differs from the one before, in order. `forFrames`: for
 * forty frames in a row, whatever they show. `untilStill`: until forty frames in a row show the same.
 */
const read = (page: Page, shape: string, wait: 'forFrames' | 'untilStill') =>
  page.evaluate(
    ([id, untilStill, frames]) =>
      new Promise<Said[]>((resolve) => {
        const now = (): Said => {
          const { useDoc, bridge, factory } = window.__app
          const group = bridge.root!.scene.getObjectByName('shape-names')
          const lines: Record<string, string> = {}
          for (const node of Object.keys(useDoc.getState().doc.nodes)) {
            const badge = factory.stage.stationLook(node)?.badge
            if (badge) lines[node] = badge.text
          }
          const plate = group?.children.find((one: { name: string; visible: boolean }) => one.name === `name:${id}` && one.visible)
          const box = plate?.userData.box
          return { lines, drawn: ((group?.userData.lines ?? []) as unknown[]).length, name: box ? { x: Math.round(box.x), y: Math.round(box.y) } : null }
        }
        const seen: string[] = []
        let same = 0
        let looked = 0
        const look = () => {
          const reading = JSON.stringify(now())
          if (seen.at(-1) === reading) same += 1
          else {
            seen.push(reading)
            same = 1
          }
          looked += 1
          if (untilStill ? same >= frames : looked >= frames) resolve(seen.map((one) => JSON.parse(one) as Said))
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
    [shape, wait === 'untilStill', FRAMES] as const,
  )

const still = async (page: Page, shape: string): Promise<Said> => (await read(page, shape, 'untilStill')).at(-1)!

/** True where the readable copy of a name stands where it stood: within a pixel, or the stage draws none as it drew none. */
const stoodStill = (now: Said['name'], before: Said['name']): boolean => (now === null || before === null ? now === before : Math.abs(now.x - before.x) <= 1 && Math.abs(now.y - before.y) <= 1)

/** Where the middle of what the scene draws for a shape is on the page, flat and in 3D, on whichever layer it stands. */
const drawnOnPage = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = bridge.root!.scene.getObjectByName(`node:${nodeId}`)!.getWorldPosition(camera.position.clone()).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, id)

/** The pointer brought to rest on a shape, as a hand brings it: the app says that the shape is under it. */
async function pointAt(page: Page, id: string): Promise<void> {
  const at = await drawnOnPage(page, id)
  await page.mouse.move(at.x - 40, at.y - 40)
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await page.waitForFunction((shape) => window.__app.useUI.getState().hoveredNodeId === shape, id)
}

/** "Shapes show: Numbers", by its key, once the stage shows it and its lines stand still. */
async function showNumbers(page: Page): Promise<Said> {
  await page.keyboard.press('9')
  await expect(page.getByTestId('legend')).toContainText('Shapes show: Numbers')
  return still(page, AGENT)
}

/** How long the shape in the middle takes, stored on it or taken off again, as the Design tab writes it. */
async function storeNumber(page: Page, stored: boolean): Promise<void> {
  await page.evaluate(([id, on]) => window.__app.useDoc.getState().updateNode(id, { factory: { takes: on ? 300 : undefined } }), [AGENT, stored] as const)
}

test('on a drawing in which nothing says how work runs no usual number comes under a shape: not while the pointer rests on it in Build, not under Shapes show: Numbers, flat or in 3D, in either interface; once one shape stores a number the usual numbers are there, and they go when it is taken off', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors: string[] = []

  for (const mode of ['2d', '3d']) {
    errors.push(...(await openApp(page, `${EXAMPLE}&mode=${mode}`)))
    await viewAtRest(page)
    expect(await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ factory?: object; concept?: string }>).some((shape) => shape.factory !== undefined || shape.concept !== undefined)), mode).toBe(false)
    const before = await still(page, AGENT)

    // The pointer at rest on a shape lends it no line, and its name stands where it stood.
    await pointAt(page, AGENT)
    for (const frame of await read(page, AGENT, 'forFrames')) {
      expect(frame.lines, mode).toEqual({})
      expect(frame.drawn, mode).toBe(0)
      expect(stoodStill(frame.name, before.name), mode).toBe(true)
    }

    const numbers = await showNumbers(page)
    expect(numbers.lines, mode).toEqual({})
    expect(numbers.drawn, mode).toBe(0)
  }

  // Still in 3D, under Numbers: with one number stored the shape says it and another says the usual ones of its kind; they go when it is taken off.
  await storeNumber(page, true)
  await page.waitForFunction((id) => Boolean(window.__app.factory.stage.stationLook(id)?.badge), AGENT)
  const runs = await still(page, AGENT)
  expect(runs.lines[AGENT]).toMatch(/5 min/)
  expect(runs.lines[OTHER]).toMatch(/\d/)
  await storeNumber(page, false)
  await page.waitForFunction((id) => !window.__app.factory.stage.stationLook(id)?.badge, AGENT)
  expect((await still(page, AGENT)).lines).toEqual({})

  errors.push(...(await openApp(page, `shell=lean&${EXAMPLE}&mode=2d`)))
  await viewAtRest(page)
  const simple = await showNumbers(page)
  expect(simple.lines).toEqual({})
  expect(simple.drawn).toBe(0)

  expect(errors).toEqual([])
})
