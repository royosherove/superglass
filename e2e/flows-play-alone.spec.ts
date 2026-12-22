import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * In AI factory, on a drawing where no piece of work would take a step, Play sends dots along the connectors
 * that carry data and makes no run: one wave, which ends by itself once every connector has carried a dot. The
 * examples of a review by risk and of an attack tree: their connectors hand no work on. What is read is the
 * data flow of the page, which only the clock of the stage moves: its dots, and how far along its connector
 * each one is.
 */

/** The Play of the run bar, as it stands while something plays with no run on the stage. */
const RUN_BAR_PLAYS = '[data-testid="playback-bar"][data-run="none"] button[data-command="run.toggle"][aria-pressed="true"]'

const dotCount = (page: Page): Promise<number> => page.evaluate(() => window.__app.sim.flowEngine.packets.length)

/** Waits, frame by frame, until a dot is on a connector and then until it stands further along, or another dot has come. */
async function seeADotMove(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__app.sim.flowEngine.packets.length > 0)
  const was = await page.evaluate(() => {
    const [dot] = window.__app.sim.flowEngine.packets
    return dot ? { id: dot.id as number, t: dot.t as number } : null
  })
  await page.waitForFunction(
    (first) => window.__app.sim.flowEngine.packets.some((dot: { id: number; t: number }) => first === null || dot.id !== first.id || dot.t !== first.t),
    was,
  )
}

/**
 * Watches the dots frame by frame, from now until the data flow of the page plays no more: how many connectors
 * were seen to carry a dot, and how many the flow has.
 */
const watchTheDotsOut = (page: Page): Promise<{ carried: number; connectors: number }> =>
  page.evaluate(
    () =>
      new Promise<{ carried: number; connectors: number }>((done) => {
        const { flowEngine, useSim } = window.__app.sim
        const connectors: number = flowEngine.topology.edges.size
        const carried = new Set<string>()
        const look = (): void => {
          for (const dot of flowEngine.packets) carried.add(dot.edgeId as string)
          if (useSim.getState().playing) requestAnimationFrame(look)
          else done({ carried: carried.size, connectors })
        }
        look()
      }),
  )

/** Nothing but the dots came: no run, and no message. */
async function nothingElse(page: Page): Promise<void> {
  const seen = await page.evaluate(() => {
    const { useUI, factory } = window.__app
    return { run: factory.useRun.getState().run !== null, said: useUI.getState().toasts.map((toast: { message: string }) => toast.message) }
  })
  expect(seen).toEqual({ run: false, said: [] })
}

test('in AI factory, where no piece of work would take a step, Play sends dots along the connectors in the flat view and in 3D, is lit meanwhile, makes no run and says nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  // An example where no shape is a start: the loop examples say where work starts, so Play makes a run there.
  const errors = await openApp(page, 'app=factory&view=build&mode=2d&sample=data-flows')
  await viewAtRest(page)
  expect(await dotCount(page)).toBe(0)
  await expect(page.locator(RUN_BAR_PLAYS)).toHaveCount(0)

  await page.keyboard.press(PLAY_KEY)
  await seeADotMove(page)
  await expect(page.locator(RUN_BAR_PLAYS)).toBeVisible()
  await nothingElse(page)

  // A second press takes the dots away, and Play is no longer lit.
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => dotCount(page)).toBe(0)
  await expect(page.locator(RUN_BAR_PLAYS)).toHaveCount(0)
  await nothingElse(page)

  // In the 3D view they play too, and Shift+P takes them away.
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('3d'))
  await viewAtRest(page)
  await page.keyboard.press(PLAY_KEY)
  await seeADotMove(page)
  await expect(page.locator(RUN_BAR_PLAYS)).toBeVisible()
  await page.keyboard.press('Shift+p')
  await expect.poll(() => dotCount(page)).toBe(0)
  await nothingElse(page)
  expect(errors).toEqual([])
})

/** The run beside the dots: whether one is on the stage, how many steps it counts and pieces of work it holds, whether it plays. */
const runBeside = (page: Page): Promise<{ stands: boolean; steps: number; pieces: number; plays: boolean }> =>
  page.evaluate(() => {
    const { run, beats, playing } = window.__app.factory.useRun.getState()
    return { stands: run !== null, steps: beats as number, pieces: run ? (run.items.length as number) : 0, plays: playing as boolean }
  })

/** The empty run that presenting and a link that plays leave on a drawing where nothing takes part in a run. */
const EMPTY_RUN = { stands: true, steps: 0, pieces: 0, plays: false }

test('in AI factory, while presenting a drawing where no piece of work would take a step, Play sends dots beside the empty run that presenting made; a second press takes them away', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=factory&view=build&mode=2d&sample=data-flows')
  await viewAtRest(page)
  await page.keyboard.press('Shift+5')
  await expect.poll(() => page.evaluate(() => Boolean(window.__app.useUI.getState().presenting))).toBe(true)
  await expect.poll(() => runBeside(page)).toEqual(EMPTY_RUN)
  expect(await dotCount(page)).toBe(0)

  await page.keyboard.press(PLAY_KEY)
  await seeADotMove(page)
  expect(await runBeside(page)).toEqual(EMPTY_RUN)

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => dotCount(page)).toBe(0)
  expect(errors).toEqual([])
})

test('in AI factory, on such a drawing opened from a link that plays, an empty run is on the stage and Play sends dots beside it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=factory&view=build&mode=2d&sample=data-flows&play=1')
  await viewAtRest(page)
  await expect.poll(() => runBeside(page)).toEqual(EMPTY_RUN)

  await page.keyboard.press(PLAY_KEY)
  await seeADotMove(page)
  expect(await runBeside(page)).toEqual(EMPTY_RUN)
  expect(errors).toEqual([])
})

test('in AI factory the dots end by themselves once every connector has carried one: Play is then no longer lit, and a press plays them again, in the flat view and in 3D', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=factory&view=build&mode=2d&sample=attack-tree')
  for (const mode of ['2d', '3d'] as const) {
    await page.evaluate((to) => window.__app.useUI.getState().setViewMode(to), mode)
    await viewAtRest(page)
    await page.keyboard.press(PLAY_KEY)
    const watched = watchTheDotsOut(page)
    await seeADotMove(page)
    await expect(page.locator(RUN_BAR_PLAYS)).toBeVisible()

    const { carried, connectors } = await watched
    expect(connectors).toBeGreaterThan(5)
    expect(carried).toBe(connectors)
    expect(await dotCount(page)).toBe(0)
    await expect(page.locator(RUN_BAR_PLAYS)).toHaveCount(0)
    await nothingElse(page)

    // A press plays the wave again from the start; a second one takes it away.
    await page.keyboard.press(PLAY_KEY)
    await seeADotMove(page)
    await expect(page.locator(RUN_BAR_PLAYS)).toBeVisible()
    await page.keyboard.press(PLAY_KEY)
    await expect.poll(() => dotCount(page)).toBe(0)
    await expect(page.locator(RUN_BAR_PLAYS)).toHaveCount(0)
  }
  expect(errors).toEqual([])
})
