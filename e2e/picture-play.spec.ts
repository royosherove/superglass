import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { restWords } from '../src/ui/factory/picture/words.ts'
import { homeLoopTravellers, openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'

/**
 * Play on a drawing that carries the mark `factory.picture`. In AI factory Space starts something as on every
 * drawing and says no sentence; the strip says nothing of the mark; the loops of a drawing travel while its run
 * plays. A run that Story put on the stage stays in Build, and Basic plays the data flow.
 */

const RUN_BAR = '[data-testid="playback-bar"]'
const REST_CHIP = '[data-testid="factory-rest-chip"]'
const travellers = async (page: Page): Promise<number> => (await homeLoopTravellers(page)).count
const run = (page: Page) =>
  page.evaluate(() => {
    const { run, playing } = window.__app.factory.useRun.getState()
    return { made: run !== null, playing }
  })
/** True once something started: a run stands on the stage, or something plays and Play is lit. */
const started = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const play = (window.__app.allCommands() as Array<{ id: string; checked?: () => boolean }>).find((one) => one.id === 'run.toggle')
    return window.__app.factory.useRun.getState().run !== null || play?.checked?.() === true
  })
const said = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().toasts.map((toast: { message: string }) => toast.message))

/** Waits until a traveller stands elsewhere than the first one stood when this was called. */
async function seeThemMove(page: Page): Promise<void> {
  await expect.poll(() => travellers(page)).toBeGreaterThan(0)
  const { first } = await homeLoopTravellers(page)
  await expect
    .poll(async () => {
      const now = (await homeLoopTravellers(page)).first
      return now !== null && (now.x !== first?.x || now.z !== first?.z)
    })
    .toBe(true)
}

test('on a drawing that carries the mark Space starts something and says no sentence: on the ticket line of a factory folder, and on a failed run, whose loops travel while it plays; the strip says nothing of the mark; in Basic the data flow plays', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })

  // A drawing with no loop: the press starts something, the bar shows it and nothing is said.
  const errors = await openApp(page, 'sample=open-factory-ticket-line&mode=2d')
  await viewAtRest(page)
  await expect(page.locator(REST_CHIP)).toHaveCount(0)
  expect(await run(page)).toEqual({ made: false, playing: false })
  expect(await said(page)).toEqual([])
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => started(page)).toBe(true)
  await expect(page.locator(RUN_BAR)).not.toHaveAttribute('data-run', 'none')
  expect(await said(page)).toEqual([])
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await run(page)).playing).toBe(false)

  // A drawing with loops: the arrowheads travel while it plays, and nothing is said.
  // The address names Build, where the app would open in the view of the last visit.
  errors.push(...(await openApp(page, 'sample=failed-run&mode=2d&view=build')))
  await viewAtRest(page)
  await expect(page.locator(REST_CHIP)).toHaveCount(0)
  expect(await run(page)).toEqual({ made: false, playing: false })
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => started(page)).toBe(true)
  await seeThemMove(page)
  expect(await said(page)).toEqual([])
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await run(page)).playing).toBe(false)

  // In Basic the mark has no say: the data flow of the same drawing plays.
  errors.push(...(await openApp(page, 'app=basic&sample=open-factory-ticket-line&mode=2d')))
  await viewAtRest(page)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => page.evaluate(() => window.__app.sim.useSim.getState().playing)).toBe(true)
  expect(await said(page)).toEqual([])
  await page.keyboard.press(PLAY_KEY)
  expect(errors).toEqual([])
})

test('on a drawing that carries the mark a run that Story made stays on the stage back in Build, at the stop it was left at, and Space plays it there; the Play of the simple interface is live and starts something; no sentence is said', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const tab = (name: string) => page.locator('.factory-tabs [role="tab"]', { hasText: new RegExp(`^${name}$`) })
  const stop = (): Promise<number> => page.evaluate(() => window.__app.factory.useRun.getState().beat)

  // The classic interface: the list of what to fix opens with how many findings are not listed, and offers to try the drawing.
  const errors = await openApp(page, 'sample=open-factory-ticket-line&mode=2d&view=build')
  await viewAtRest(page)
  const dock = page.getByTestId('build-dock')
  if (!(await dock.isVisible())) {
    const key = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === 'factory.dock')!.keys![0])
    await pressChord(page, key, 'windows')
  }
  const notListed = dock.getByTestId('build-dock-lines').locator('.build-dock__line').first()
  await expect(notListed).toHaveText(restWords(Number.parseInt(await notListed.innerText(), 10)))
  await expect(dock.locator('.build-fix__empty')).toHaveAttribute('data-empty', 'try')
  expect(await run(page)).toEqual({ made: false, playing: false })

  // Story puts a run on the stage and plays it; back in Build the run stands where the story was left.
  await tab('Story').click()
  await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null)
  await viewAtRest(page)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await run(page)).playing).toBe(true)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await run(page)).playing).toBe(false)
  const left = await stop()
  await tab('Build').click()
  await viewAtRest(page)
  expect([await run(page), await stop()]).toEqual([{ made: true, playing: false }, left])
  await expect(page.locator(RUN_BAR)).not.toHaveAttribute('data-run', 'none')
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await run(page)).playing).toBe(true)
  expect(await said(page)).toEqual([])
  await page.keyboard.press(PLAY_KEY)

  // The simple interface: Play is live, and a press starts something and says nothing.
  errors.push(...(await openApp(page, 'shell=lean&sample=open-factory-ticket-line&mode=2d&view=build')))
  await viewAtRest(page)
  const play = page.locator('button.lean-tools__play')
  await expect(play).not.toHaveAttribute('aria-disabled', 'true')
  await play.click()
  await expect.poll(() => started(page)).toBe(true)
  await expect(play).toHaveAttribute('aria-pressed', 'true')
  expect(await said(page)).toEqual([])
  await play.click()
  expect(errors).toEqual([])
})
