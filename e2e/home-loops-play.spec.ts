import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, homeLoopReach, homeLoopTravellers, openApp, viewAtRest } from './helpers.ts'

/**
 * While it plays, a loop shows which way it runs, in the flat view: small arrowheads travel round it, out along the
 * way out and back along the way back. The testing example of loops on a drawing that plays: five loops, and a
 * connector from each shape to the next. What is read is what the stage draws.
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

  await page.keyboard.press('p')
  await expect.poll(playing).toBe(true)
  await seeThemMove(page)

  await page.keyboard.press('p')
  await expect.poll(playing).toBe(false)
  await expect.poll(() => travellers(page)).toBe(0)
  expect(await homeLoopCount(page)).toBe(5)
  expect(await homeLoopReach(page, 'h_review')).toEqual(reach)

  // With less motion asked of the system the data flow still plays, and nothing travels round a loop.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press('p')
  await expect.poll(playing).toBe(true)
  await expect.poll(() => page.evaluate(() => window.__app.sim.useSim.getState().stats.emitted)).toBeGreaterThan(1)
  expect(await travellers(page)).toBe(0)
  await page.keyboard.press('p')
  expect(errors).toEqual([])
})

test('while a run plays in AI factory the arrowheads go round too', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=loops-play')
  await viewAtRest(page)
  const playing = () => page.evaluate(() => window.__app.factory.useRun.getState().playing)
  // Build says which part of the scenario P plays; a P pressed before it has loaded plays the whole load, which Build pauses as it comes.
  await page.waitForFunction(() => !!window.__app.factory.build)
  expect(await homeLoopCount(page)).toBe(5)
  expect(await travellers(page)).toBe(0)

  await page.keyboard.press('p')
  await expect.poll(playing).toBe(true)
  await seeThemMove(page)

  await page.keyboard.press('p')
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

    await page.keyboard.press('p')
    await seeThemMove(page)
    for (const plays of lit) await expect(page.locator(plays)).toBeVisible()
    await nothingElse()

    await page.keyboard.press('p')
    await expect.poll(() => travellers(page)).toBe(0)
    for (const plays of lit) await expect(page.locator(plays)).toHaveCount(0)
    expect(await homeLoopReach(page, 'h_east')).toEqual(reach)

    await page.locator(button).click()
    await seeThemMove(page)
    await nothingElse()

    await page.keyboard.press('Shift+p')
    await expect.poll(() => travellers(page)).toBe(0)
    await nothingElse()

    if (basic) {
      const said = () => page.evaluate(() => window.__app.useUI.getState().toasts.map((toast: { message: string }) => toast.message))
      const playing = () => page.evaluate(() => window.__app.sim.useSim.getState().playing)
      await page.evaluate(() => window.__app.useUI.getState().setViewMode('3d'))
      await viewAtRest(page)
      await page.keyboard.press('p')
      await expect.poll(said).toEqual(['Loops play in the 2D view: switch to it first.'])
      expect([await playing(), await travellers(page)]).toEqual([false, 0])

      await page.evaluate(() => {
        window.__app.useUI.getState().setViewMode('2d')
        window.__app.useUI.setState({ toasts: [] })
      })
      await viewAtRest(page)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.keyboard.press('p')
      await expect.poll(said).toEqual(['Motion is reduced on this computer, so nothing travels round a loop.'])
      expect([await playing(), await travellers(page)]).toEqual([false, 0])
    }
    expect(errors).toEqual([])
  })
}
