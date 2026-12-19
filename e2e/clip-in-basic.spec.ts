import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A clip of AI factory films the wave of dots and sends it again whenever it has ended, for as long as the clip
 * lasts. The tab Basic can be pressed while it films: from then on the dots are of the run that Basic keeps, and
 * the clip sends none there. Pause can be pressed on the run bar while it films: the clip ends there. What is
 * read is the data flow of the page: whether it plays, whether a wave is on its way, and the run it holds.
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

/** What the status line says once Pause has ended the clip. */
const VIDEO_ENDS_HERE = 'The video that was being recorded in this tab ends here, with what it filmed until now.'

/** The classic interface and the simple one: what the address adds, and where the Play of the run bar stands. */
const INTERFACES = {
  classic: { shell: '', bar: '[data-testid="playback-bar"]' },
  simple: { shell: '&shell=lean', bar: '[data-testid="lean-tools"]' },
}

for (const [name, { shell, bar }] of Object.entries(INTERFACES)) {
  test(`a press of Pause on the run bar while a clip films the wave of dots, in the ${name} interface: the clip ends there and is made of the frames it has, nothing plays after it, Play is not lit, and one sentence says so`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, `app=factory&view=build&mode=2d&sample=data-flows${shell}`)
    await viewAtRest(page)
    const play = page.locator(`${bar} button[data-command="run.toggle"]`)
    await expect(play).toHaveAttribute('aria-pressed', 'false')

    // The clip is asked for and not waited for; each word of its progress is kept, which says how many frames it filmed.
    await page.evaluate((options) => {
      const told: string[] = []
      const made = window.__app.exportApi
        .exportDiagram('mp4', options, (_: number, message?: string) => {
          if (message) told.push(message)
        })
        .then(
          (result: { blob: Blob }) => ({ size: result.blob.size, failed: null, told }),
          (error: unknown) => ({ size: 0, failed: String(error), told }),
        )
      Object.assign(window, { clipAtPause: made })
    }, LONG_CLIP)
    await page.waitForFunction(() => {
      const { waveUnderWay, flowEngine } = window.__app.sim
      return window.__app.useUI.getState().exporting && waveUnderWay() && flowEngine.stats.time > 0.5
    })
    await expect(play).toHaveAttribute('aria-pressed', 'true')

    await play.click()
    const clip = await page.evaluate(() => (window as unknown as { clipAtPause: Promise<{ size: number; failed: string | null; told: string[] }> }).clipAtPause)
    expect(clip.failed).toBeNull()
    expect(clip.size).toBeGreaterThan(200)
    const [filmed, asked] = clip.told
      .map((word) => /^Rendering frame (\d+) of (\d+)/.exec(word))
      .filter((found) => found !== null)
      .map((found) => [Number(found[1]), Number(found[2])])
      .at(-1) ?? [0, 0]
    expect(filmed, 'frames filmed before the press').toBeGreaterThan(0)
    expect(filmed, 'frames filmed, of those asked for').toBeLessThan(asked)

    // After the clip, as after a pause where none is filmed: nothing plays, no run was made, and the line says what the video did.
    const after = await page.evaluate(() => {
      const { useUI, factory, sim } = window.__app
      return {
        exporting: useUI.getState().exporting as boolean,
        playing: sim.useSim.getState().playing as boolean,
        wave: sim.waveUnderWay() as boolean,
        dots: sim.flowEngine.packets.length as number,
        run: factory.useRun.getState().run !== null,
        said: useUI.getState().toasts.map((toast: { message: string }) => toast.message),
      }
    })
    expect(after).toEqual({ exporting: false, playing: false, wave: false, dots: 0, run: false, said: [VIDEO_ENDS_HERE] })
    await expect(play).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByText(VIDEO_ENDS_HERE).first()).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('after-pause.png') })

    // Play then plays the wave as always, and says nothing of a video.
    await play.click()
    await page.waitForFunction(() => window.__app.sim.waveUnderWay())
    await expect(play).toHaveAttribute('aria-pressed', 'true')
    expect(await page.evaluate(() => window.__app.useUI.getState().toasts.map((toast: { message: string }) => toast.message))).toEqual([VIDEO_ENDS_HERE])
    expect(errors).toEqual([])
  })
}
