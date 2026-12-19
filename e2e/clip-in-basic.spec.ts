import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A clip of AI factory films the wave of dots and sends it again whenever it has ended, for as long as the clip
 * lasts. The tab Basic can be pressed while it films: from then on the dots are of the run that Basic keeps, and
 * the clip sends none there. What is read is the data flow of the page: whether it plays, whether a wave is on
 * its way, and the run it holds.
 */

/** A clip long enough for a press to land in the middle of it: the recorder makes its frames far faster than they play. */
const LONG_CLIP = { duration: 60, width: 640, height: 360 }

/** The tab of an interface in the top bar, by its name. */
const interfaceTab = (page: Page, name: 'AI factory' | 'Basic') => page.getByRole('radiogroup', { name: 'Interface' }).getByRole('radio', { name })

/** How the data flow of the page stands: whether it plays, whether a wave is on its way, and the run that it holds, as text. */
const flowNow = (page: Page): Promise<{ playing: boolean; wave: boolean; run: string }> =>
  page.evaluate(() => {
    const { useSim, waveUnderWay, snapshotFlow } = window.__app.sim
    return { playing: useSim.getState().playing as boolean, wave: waveUnderWay() as boolean, run: JSON.stringify(snapshotFlow()) }
  })

test('a press of the tab Basic while a clip films the wave of dots: the clip is made whole, no dot is sent in Basic through the rest of it or after it, and the run that Basic keeps is as it was', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  // An example where no piece of work would take a step: in AI factory its flows play alone, as a wave.
  const errors = await openApp(page, 'app=basic&mode=2d&sample=data-flows')
  await viewAtRest(page)

  // A run of Basic that played for a moment and was paused: what Basic keeps while the other interface is up.
  await page.evaluate(() => window.__app.sim.useSim.getState().play())
  await page.waitForFunction(() => window.__app.sim.flowEngine.packets.length > 0)
  await page.evaluate(() => window.__app.sim.useSim.getState().pause())
  const kept = await flowNow(page)
  expect([kept.playing, kept.wave]).toEqual([false, false])

  await interfaceTab(page, 'AI factory').click()
  await viewAtRest(page)
  expect(await flowNow(page)).toEqual(kept)

  // The clip is asked for and not waited for: the press comes while it films.
  await page.evaluate((options) => {
    const made = window.__app.exportApi.exportDiagram('mp4', options).then(
      (result: { blob: Blob }) => ({ size: result.blob.size, failed: null }),
      (error: unknown) => ({ size: 0, failed: String(error) }),
    )
    Object.assign(window, { clipInBasic: made })
  }, LONG_CLIP)
  // It films once the wave it sent has moved: the clock of the dots is stepped by its frames alone.
  await page.waitForFunction(() => {
    const { waveUnderWay, flowEngine } = window.__app.sim
    return window.__app.useUI.getState().exporting && waveUnderWay() && flowEngine.stats.time > 0.5
  })

  await interfaceTab(page, 'Basic').click()
  // Read in every frame from the press on, until the clip is made: whether the press came in mid clip, and how often dots played in Basic.
  const rest = await page.evaluate(
    () =>
      new Promise<{ inMidClip: boolean; frames: number; played: number }>((done) => {
        const { useUI, sim } = window.__app
        const inMidClip: boolean = useUI.getState().appMode === 'basic' && useUI.getState().exporting
        let frames = 0
        let played = 0
        const look = (): void => {
          frames += 1
          if (sim.useSim.getState().playing || sim.waveUnderWay()) played += 1
          if (useUI.getState().exporting) requestAnimationFrame(look)
          else done({ inMidClip, frames, played })
        }
        look()
      }),
  )
  expect(rest.inMidClip, 'the press came while the clip filmed').toBe(true)
  expect(rest.frames).toBeGreaterThan(1)
  expect(rest.played, 'frames of Basic in which dots played').toBe(0)

  const clip = await page.evaluate(() => (window as unknown as { clipInBasic: Promise<{ size: number; failed: string | null }> }).clipInBasic)
  expect(clip.failed).toBeNull()
  expect(clip.size).toBeGreaterThan(200)
  expect(await page.evaluate(() => window.__app.useUI.getState().appMode)).toBe('basic')
  expect(await flowNow(page)).toEqual(kept)
  expect(errors).toEqual([])
})
