import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { flatStartView, noStartView, SLOW_TURN_COMMAND, SLOW_TURN_TITLE, TURN_SWITCHED } from '../src/commands/defs/slowTurnWords.ts'
import { openApp } from './helpers.ts'

/**
 * “Open with a slow turn” in the list of commands: a switch on the start view of the drawing. It is greyed with
 * its reason while the drawing has no start view or a flat one; switched on it lays the word in one step of Undo,
 * says how the drawing opens from now on, and starts no turn itself.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SETS_ONE = 'Set this view as the start view'
/** Where a run keeps the pictures of the row, when it is asked for them. */
const SHOTS = process.env.SLOW_TURN_SHOTS

const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
/** The start view of the drawing as the page keeps it: whether one stands and whether it says the word. */
const startView = (page: Page) =>
  page.evaluate(() => {
    const views = window.__app.useDoc.getState().doc.views as Array<{ start?: boolean; slowTurn?: boolean }>
    const start = views.find((view) => view.start === true)
    return { marked: start !== undefined, turns: start?.slowTurn === true }
  })
/** Makes the camera of the stage, or a camera right above the drawing through a lens without depth, the start view. */
const setStartView = (page: Page, how: 'as the stage stands' | 'flat') =>
  page.evaluate((flat) => {
    const pose = flat ? { position: [0, 2000, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 } : window.__app.bridge.camera!.getPose()
    window.__app.useDoc.getState().setStartView(pose)
  }, how === 'flat')
/** Where the camera stands round the point it looks at, in degrees. */
const heading = (page: Page) =>
  page.evaluate(() => {
    const { position, target } = window.__app.bridge.camera!.getPose()
    return (Math.atan2(position[0] - target[0], position[2] - target[2]) * 180) / Math.PI
  })
const tenFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let left = 10
        const tick = (): void => (left-- > 0 ? void requestAnimationFrame(tick) : resolve())
        requestAnimationFrame(tick)
      }),
  )

/** Opens the list of commands, types the name of the command and gives its row, which leads. */
async function leadingRow(page: Page): Promise<Locator> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(SLOW_TURN_TITLE.toLowerCase())
  const row = page.locator(`.palette__row[data-command="${SLOW_TURN_COMMAND}"]`)
  await expect(row).toHaveAttribute('aria-selected', 'true')
  return row
}

test('the row is greyed and says why while the drawing has no start view, and while its start view is flat', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  const before = await steps(page)

  const none = await leadingRow(page)
  await expect(none).toHaveAttribute('aria-disabled', 'true')
  await expect(none).toContainText(noStartView(SETS_ONE))
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/row-greyed.png` })
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  expect(await steps(page)).toBe(before)

  await setStartView(page, 'flat')
  const flat = await leadingRow(page)
  await expect(flat).toHaveAttribute('aria-disabled', 'true')
  await expect(flat).toContainText(flatStartView(SETS_ONE))
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/row-greyed-flat.png` })
  await page.keyboard.press('Escape')
  expect(await startView(page)).toEqual({ marked: true, turns: false })
  expect(errors).toEqual([])
})

test('the row switches the slow turn on and off for a 3D start view, each in one step of Undo, and starts no turn', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await setStartView(page, 'as the stage stands')
  const before = await steps(page)

  const on = await leadingRow(page)
  await expect(on).not.toHaveAttribute('aria-disabled', 'true')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/row-can-run.png` })
  const stood = await heading(page)
  await page.keyboard.press('Enter')
  await expect.poll(() => steps(page)).toBe(before + 1)
  expect(await startView(page)).toEqual({ marked: true, turns: true })
  await expect(page.getByText(TURN_SWITCHED.on)).toBeVisible()
  // The command lays the word for the next opening: the camera stays where it stands.
  await tenFrames(page)
  expect(await heading(page)).toBeCloseTo(stood, 3)

  const off = await leadingRow(page)
  await expect(off).not.toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Enter')
  await expect.poll(() => steps(page)).toBe(before + 2)
  expect(await startView(page)).toEqual({ marked: true, turns: false })
  await expect(page.getByText(TURN_SWITCHED.off)).toBeVisible()

  await page.evaluate(() => window.__app.useDoc.getState().undo())
  expect(await startView(page)).toEqual({ marked: true, turns: true })
  await page.evaluate(() => window.__app.useDoc.getState().undo())
  expect(await startView(page)).toEqual({ marked: true, turns: false })
  expect(errors).toEqual([])
})
