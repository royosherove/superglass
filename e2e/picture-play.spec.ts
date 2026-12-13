import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { CHIP, PLAY_STARTS_NO_RUN, STORIES_PLAY_IN_STORY } from '../src/ui/factory/picture/words.ts'
import { homeLoopTravellers, openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'

/**
 * Play on a drawing that is marked as a picture, not a factory. In AI factory, where no run is on the stage, Space
 * starts none: the loops that the picture shows travel alone, and a picture with no loop says why nothing runs.
 * A run that a view puts on the stage plays as on every drawing, and Basic plays the data flow.
 */

const RUN_BAR = '[data-testid="playback-bar"]'
const travellers = async (page: Page): Promise<number> => (await homeLoopTravellers(page)).count
const run = (page: Page) =>
  page.evaluate(() => {
    const { run, playing } = window.__app.factory.useRun.getState()
    return { made: run !== null, playing }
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

test('on a drawing marked as a picture Space starts no run: the ticket line of a factory folder says why in one message and plays its story in Story, the loops of a failed run travel alone, and in Basic the data flow plays', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })

  // A picture with no loop: one message, and no run until Story puts one on the stage.
  const errors = await openApp(page, 'sample=open-factory-ticket-line&mode=2d')
  await viewAtRest(page)
  await expect(page.getByTestId('factory-rest-chip')).toBeVisible()
  expect(await run(page)).toEqual({ made: false, playing: false })
  expect(await said(page)).toEqual([])
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => said(page)).toEqual([PLAY_STARTS_NO_RUN])
  expect(await run(page)).toEqual({ made: false, playing: false })
  await expect(page.locator(RUN_BAR)).toHaveAttribute('data-run', 'none')
  expect(await travellers(page)).toBe(0)

  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Story$/ }).click()
  await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null)
  await viewAtRest(page)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await run(page)).playing).toBe(true)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await run(page)).playing).toBe(false)
  // The message of the first press may have gone by now: no other one came.
  expect((await said(page)).filter((message) => message !== PLAY_STARTS_NO_RUN)).toEqual([])
  expect((await said(page)).length).toBeLessThanOrEqual(1)

  // A picture with loops: the arrowheads travel, with no run and no message, and the next press takes them away.
  // The address names Build, where the app would open in the view of the last visit, Story.
  errors.push(...(await openApp(page, 'sample=failed-run&mode=2d&view=build')))
  await viewAtRest(page)
  await expect(page.getByTestId('factory-rest-chip')).toBeVisible()
  expect(await run(page)).toEqual({ made: false, playing: false })
  await page.keyboard.press(PLAY_KEY)
  await seeThemMove(page)
  expect(await run(page)).toEqual({ made: false, playing: false })
  expect(await said(page)).toEqual([])
  await expect(page.locator(RUN_BAR)).toHaveAttribute('data-run', 'none')
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => travellers(page)).toBe(0)
  expect(await run(page)).toEqual({ made: false, playing: false })

  // In Basic the mark has no say: the data flow of the same drawing plays.
  errors.push(...(await openApp(page, 'app=basic&sample=open-factory-ticket-line&mode=2d')))
  await viewAtRest(page)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => page.evaluate(() => window.__app.sim.useSim.getState().playing)).toBe(true)
  expect(await said(page)).toEqual([])
  await page.keyboard.press(PLAY_KEY)
  expect(errors).toEqual([])
})

test('on a drawing marked as a picture nothing invites a run in Build: the dock names Story and offers nothing to try, a run that Story made leaves the stage on the way back, and the Play of the simple interface is grey with the sentence', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const tab = (name: string) => page.locator('.factory-tabs [role="tab"]', { hasText: new RegExp(`^${name}$`) })
  const stop = (): Promise<number> => page.evaluate(() => window.__app.factory.useRun.getState().beat)

  // The classic interface: the list of what to fix says where the stories play, and offers nothing.
  const errors = await openApp(page, 'sample=open-factory-ticket-line&mode=2d&view=build')
  await viewAtRest(page)
  const dock = page.getByTestId('build-dock')
  if (!(await dock.isVisible())) {
    const key = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === 'factory.dock')!.keys![0])
    await pressChord(page, key, 'windows')
  }
  await expect(dock).toContainText(`${CHIP}: `)
  await expect(dock.locator('.build-fix__empty .k-empty__title')).toHaveText('Nothing to fix')
  await expect(dock.locator('.build-fix__empty .k-empty__hint')).toHaveText(STORIES_PLAY_IN_STORY)
  await expect(dock.locator('.build-fix__empty button')).toHaveCount(0)
  expect(await run(page)).toEqual({ made: false, playing: false })

  // Story puts a run on the stage and plays it; back in Build the drawing is at rest.
  await tab('Story').click()
  await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null)
  await viewAtRest(page)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await run(page)).playing).toBe(true)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await run(page)).playing).toBe(false)
  const left = await stop()
  await tab('Build').click()
  await expect.poll(() => run(page)).toEqual({ made: false, playing: false })
  await expect(page.locator(RUN_BAR)).toHaveAttribute('data-run', 'none')
  await expect(page.getByTestId('build-dock-run')).toHaveCount(0)
  await viewAtRest(page)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => said(page)).toEqual([PLAY_STARTS_NO_RUN])
  expect(await run(page)).toEqual({ made: false, playing: false })

  // Back in Story the story stands where it was left.
  await tab('Story').click()
  await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null)
  await expect.poll(stop).toBe(left)

  // The simple interface: Play is grey, says the sentence once and starts nothing.
  errors.push(...(await openApp(page, 'shell=lean&sample=open-factory-ticket-line&mode=2d&view=build')))
  await viewAtRest(page)
  const play = page.locator('button.lean-tools__play')
  await expect(play).toHaveAttribute('aria-disabled', 'true')
  // A grey button is not disabled for the browser: the pointer still presses it.
  await play.click({ force: true })
  await expect.poll(() => said(page)).toEqual([PLAY_STARTS_NO_RUN])
  await play.click({ force: true })
  expect(await said(page)).toEqual([PLAY_STARTS_NO_RUN])
  expect(await run(page)).toEqual({ made: false, playing: false })
  expect(errors).toEqual([])
})
