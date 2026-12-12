import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, homeLoopHeights, homeLoopReach, homeLoopTravellers, openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * While it plays, a loop shows which way it runs: small arrowheads travel along it, round it in the flat view,
 * and in the 3D view out along the floor under its arch and back over the arch. The testing example of loops on a
 * drawing that plays: five loops, and a connector from each shape to the next. What is read is what the stage
 * draws.
 */

const travellers = async (page: Page): Promise<number> => (await homeLoopTravellers(page)).count

/** Waits until a traveller stands elsewhere than the first one stood when this was called. They are drawn for as long as it plays. */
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

test('while the data flow plays, small arrowheads go round a loop; paused, the loop is as before', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=basic&mode=2d&sample=loops-play')
  await viewAtRest(page)
  const playing = () => page.evaluate(() => window.__app.sim.useSim.getState().playing)
  expect(await homeLoopCount(page)).toBe(5)
  const reach = await homeLoopReach(page, 'h_review')
  expect(reach).not.toBeNull()
  expect(await travellers(page)).toBe(0)

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(playing).toBe(true)
  await seeThemMove(page)

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(playing).toBe(false)
  await expect.poll(() => travellers(page)).toBe(0)
  expect(await homeLoopCount(page)).toBe(5)
  expect(await homeLoopReach(page, 'h_review')).toEqual(reach)

  // With less motion asked of the system the data flow still plays, and nothing travels round a loop.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(playing).toBe(true)
  await expect.poll(() => page.evaluate(() => window.__app.sim.useSim.getState().stats.emitted)).toBeGreaterThan(1)
  expect(await travellers(page)).toBe(0)
  await page.keyboard.press(PLAY_KEY)
  expect(errors).toEqual([])
})

test('while a run plays in AI factory the arrowheads go round too', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=loops-play')
  await viewAtRest(page)
  const playing = () => page.evaluate(() => window.__app.factory.useRun.getState().playing)
  // Build says which part of the scenario Space plays; a Space pressed before it has loaded plays the whole load, which Build pauses as it comes.
  await page.waitForFunction(() => !!window.__app.factory.build)
  expect(await homeLoopCount(page)).toBe(5)
  expect(await travellers(page)).toBe(0)

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(playing).toBe(true)
  await seeThemMove(page)

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(playing).toBe(false)
  await expect.poll(() => travellers(page)).toBe(0)
  expect(errors).toEqual([])
})

/** The Play buttons that an opening shows, each as it stands while it plays. */
const TOP_BAR_PLAYS = '.chrome-flow.is-playing'
const FLOW_BAR_PLAYS = '[data-testid="flow-bar"] button[aria-pressed="true"]'
const RUN_BAR = '[data-testid="playback-bar"]'
const RUN_BAR_PLAYS = `${RUN_BAR}[data-run="none"] button[data-command="run.toggle"][aria-pressed="true"]`
const TOOL_LINE_PLAYS = 'button.lean-tools__play[aria-pressed="true"]:not([aria-disabled="true"])'

const LOOPS_ALONE = [
  { opening: 'the classic interface on a plain diagram', query: 'app=basic', lit: [TOP_BAR_PLAYS, FLOW_BAR_PLAYS], button: TOP_BAR_PLAYS.replace('.is-playing', '') },
  { opening: 'the classic interface in AI factory', query: 'app=factory&view=build', lit: [TOP_BAR_PLAYS, RUN_BAR_PLAYS], button: `${RUN_BAR} button[data-command="run.toggle"]` },
  { opening: 'the simple interface in Build', query: 'shell=lean&app=factory&view=build', lit: [TOOL_LINE_PLAYS], button: 'button.lean-tools__play' },
] as const

for (const { opening, query, lit, button } of LOOPS_ALONE) {
  test(`a diagram of two shapes and one loop and no connector plays: the arrowheads go round the loop until it is paused or stopped, no run is made and nothing is said (${opening})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    // The example of one home with a loop to each of three ends, and no connector: two of the ends are taken away.
    const errors = await openApp(page, `${query}&mode=2d&sample=loops`)
    await page.evaluate(() => window.__app.useDoc.getState().removeNodes(['n_north', 'n_southwest']))
    await viewAtRest(page)
    const basic = query === 'app=basic'
    const lean = query.startsWith('shell=lean')
    /** Nothing but the arrowheads came: no run, no packet, no message; and the run bar is as it is at rest, or not there. */
    const nothingElse = async () => {
      const seen = await page.evaluate(() => {
        const { useUI, sim, factory, useDoc } = window.__app
        const doc = useDoc.getState().doc
        return { run: factory.useRun.getState().run !== null, sent: sim.useSim.getState().stats.emitted, said: useUI.getState().toasts.map((toast: { message: string }) => toast.message), shapes: Object.keys(doc.nodes).length, connectors: Object.keys(doc.edges).length }
      })
      expect(seen).toEqual({ run: false, sent: 0, said: [], shapes: 2, connectors: 0 })
      if (lean) await expect(page.locator(RUN_BAR)).toHaveCount(0)
      else if (!basic) await expect(page.locator(RUN_BAR)).toHaveAttribute('data-run', 'none')
    }
    await expect.poll(() => homeLoopCount(page)).toBe(1)
    const reach = await homeLoopReach(page, 'h_east')
    expect(reach).not.toBeNull()
    expect(await travellers(page)).toBe(0)
    await nothingElse()

    await page.keyboard.press(PLAY_KEY)
    await seeThemMove(page)
    for (const plays of lit) await expect(page.locator(plays)).toBeVisible()
    await nothingElse()

    await page.keyboard.press(PLAY_KEY)
    await expect.poll(() => travellers(page)).toBe(0)
    for (const plays of lit) await expect(page.locator(plays)).toHaveCount(0)
    expect(await homeLoopReach(page, 'h_east')).toEqual(reach)

    await page.locator(button).click()
    await seeThemMove(page)
    await nothingElse()

    await page.keyboard.press('Shift+p')
    await expect.poll(() => travellers(page)).toBe(0)
    await nothingElse()

    // In the 3D view it plays too: the arrowheads travel, Play is lit and nothing is said.
    await page.evaluate(() => window.__app.useUI.getState().setViewMode('3d'))
    await viewAtRest(page)
    await page.keyboard.press(PLAY_KEY)
    await seeThemMove(page)
    for (const plays of lit) await expect(page.locator(plays)).toBeVisible()
    await nothingElse()
    await page.keyboard.press('Shift+p')
    await expect.poll(() => travellers(page)).toBe(0)
    for (const plays of lit) await expect(page.locator(plays)).toHaveCount(0)

    if (basic) {
      const said = () => page.evaluate(() => window.__app.useUI.getState().toasts.map((toast: { message: string }) => toast.message))
      const playing = () => page.evaluate(() => window.__app.sim.useSim.getState().playing)
      await page.evaluate(() => {
        window.__app.useUI.getState().setViewMode('2d')
        window.__app.useUI.setState({ toasts: [] })
      })
      await viewAtRest(page)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.keyboard.press(PLAY_KEY)
      await expect.poll(said).toEqual(['Motion is reduced on this computer, so nothing travels round a loop.'])
      expect([await playing(), await travellers(page)]).toEqual([false, 0])
    }
    expect(errors).toEqual([])
  })
}

const NESTED = ['h_checks', 'h_ci', 'h_review', 'h_ticket', 'h_approver']

/** How high the dashed line of a drawn loop lies, on the floor under its arch: the height of its first point. */
const dashedLineHeight = (page: Page, id: string) =>
  page.evaluate((loopId) => {
    interface WithDashedLines {
      userData: { homeLoopsDrawn: Map<string, { sheaf: string; firstShadow: number }> }
      getObjectByName(name: string): { geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } } }
    }
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): WithDashedLines }).getObjectByName('home-loops')
    const stands = loops.userData.homeLoopsDrawn.get(loopId)!
    return loops.getObjectByName(`home-loop-shadows:${stands.sheaf}`).geometry.attributes.instanceStart.data.array[stands.firstShadow * 6 + 1]
  }, id)

test('in the 3D view a diagram of loops alone plays: the arrowheads go out on the floor and back over the arches, a turn of the view keeps them going, and nothing is said', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=basic&sample=loops-nested&mode=3d')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(NESTED.length)
  // The floor that the dashed lines of the loops lie on, and the highest point of their arches.
  const stand = await Promise.all(NESTED.map((id) => homeLoopHeights(page, id)))
  const floor = Math.min(...(await Promise.all(NESTED.map((id) => dashedLineHeight(page, id)))))
  const top = Math.max(...stand.map((loop) => loop!.highest))
  expect(top).toBeGreaterThan(floor + 20)
  const heights = async (): Promise<number[]> => (await homeLoopTravellers(page)).tips.map((tip) => tip.y)
  const onFloor = (y: number): boolean => Math.abs(y - floor) < 0.01
  /** Some traveller lies on the floor and some stands over it, on an arch and under the highest of them. */
  const outAndBack = async (): Promise<boolean> => {
    const now = await heights()
    return now.some(onFloor) && now.some((y) => y > floor + 1 && y < top) && now.every((y) => onFloor(y) || (y > floor && y < top))
  }
  /** Nothing but the arrowheads came: no run, no packet, no message. */
  const nothingElse = async () => {
    const seen = await page.evaluate(() => {
      const { useUI, sim, factory } = window.__app
      return { run: factory.useRun.getState().run !== null, sent: sim.useSim.getState().stats.emitted, said: useUI.getState().toasts.map((toast: { message: string }) => toast.message) }
    })
    expect(seen).toEqual({ run: false, sent: 0, said: [] })
  }
  const lit = async (shown: boolean) => {
    for (const plays of [TOP_BAR_PLAYS, FLOW_BAR_PLAYS]) await expect(page.locator(plays)).toHaveCount(shown ? 1 : 0)
  }
  expect(await travellers(page)).toBe(0)

  await page.keyboard.press(PLAY_KEY)
  await seeThemMove(page)
  await lit(true)
  await expect.poll(outAndBack).toBe(true)
  await nothingElse()

  // The key 2 turns the view while it plays: Play stays lit and the arrowheads go on, all of them on the floor.
  await page.keyboard.press('2')
  await viewAtRest(page)
  await lit(true)
  await seeThemMove(page)
  expect((await heights()).every(onFloor)).toBe(true)

  // The key 3 turns it back: they go on, out on the floor and back over the arches.
  await page.keyboard.press('3')
  await viewAtRest(page)
  await lit(true)
  await seeThemMove(page)
  await expect.poll(outAndBack).toBe(true)
  await nothingElse()

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => travellers(page)).toBe(0)
  await lit(false)

  await page.keyboard.press(PLAY_KEY)
  await seeThemMove(page)
  await page.keyboard.press('Shift+p')
  await expect.poll(() => travellers(page)).toBe(0)
  await nothingElse()
  expect(errors).toEqual([])
})
