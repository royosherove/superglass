import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SWITCH } from '../src/ui/factory/picture/words.ts'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * The example "What production sends back" is marked as a picture, not a factory, and stores no number on a
 * shape. So no shape of it says a line of numbers under its name: the usual numbers of a kind of shape stay
 * off the drawing until the mark is taken off.
 */

const EXAMPLE = 'sample=from-production'
/** The steps of the upper row: each has usual numbers of its kind. */
const STEPS = ['n_backlog', 'n_agent', 'n_ci', 'n_deploy'] as const
const AGENT = 'n_agent'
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

/** The mark turned by the list of commands, as a person does: its title typed and run. */
async function turnMark(page: Page, marked: boolean): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(SWITCH)
  await page.keyboard.press('Enter')
  await page.waitForFunction((is) => (window.__app.useDoc.getState().doc.factory?.picture === true) === is, marked)
}

test('on a drawing marked as a picture no usual number comes under a shape: not while the pointer rests on it in Build, not under Shapes show: Numbers, flat or in 3D, in either interface; with the mark off the usual numbers are back', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors: string[] = []

  for (const mode of ['2d', '3d']) {
    errors.push(...(await openApp(page, `${EXAMPLE}&mode=${mode}`)))
    await viewAtRest(page)
    expect(await page.evaluate(() => window.__app.useDoc.getState().doc.factory?.picture), mode).toBe(true)
    const before = await still(page, AGENT)
    expect(before.name, mode).not.toBeNull()

    // The pointer at rest on a shape lends it no line, and its name stands where it stood.
    await pointAt(page, AGENT)
    for (const frame of await read(page, AGENT, 'forFrames')) {
      expect(frame.lines, mode).toEqual({})
      expect(frame.drawn, mode).toBe(0)
      expect(Math.abs(frame.name!.x - before.name!.x), mode).toBeLessThanOrEqual(1)
      expect(Math.abs(frame.name!.y - before.name!.y), mode).toBeLessThanOrEqual(1)
    }

    const numbers = await showNumbers(page)
    expect(numbers.lines, mode).toEqual({})
    expect(numbers.drawn, mode).toBe(0)
  }

  // Still in 3D, under Numbers: with the mark off the usual numbers are back, and they go when it is set again.
  await turnMark(page, false)
  const runs = await still(page, AGENT)
  for (const step of STEPS) expect(runs.lines[step], step).toMatch(/\d/)
  await turnMark(page, true)
  expect((await still(page, AGENT)).lines).toEqual({})

  errors.push(...(await openApp(page, `shell=lean&${EXAMPLE}&mode=2d`)))
  await viewAtRest(page)
  const simple = await showNumbers(page)
  expect(simple.lines).toEqual({})
  expect(simple.drawn).toBe(0)

  expect(errors).toEqual([])
})
