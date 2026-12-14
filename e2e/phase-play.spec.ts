import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'
import { win } from './phasesWindow.ts'

/*
 * Play in the view "Phases" runs the phase in hand, by real keys and a real pointer: the work is that of the
 * drawing as of the phase, a press on another phase goes on playing with that phase, and with all phases at
 * once the run is of the whole drawing. In the classic interface and in the simple one.
 */

test.use({ viewport: { width: 1280, height: 800 } })

const EXAMPLE = 'sample=ticket-in-three-phases&mode=2d&view=phases'
const INTERFACES = { classic: EXAMPLE, simple: `${EXAMPLE}&shell=lean` }
const RUN_OF_ALL = 'This run is of all phases at once.'
/** The shape that comes in with "Pilot", and the one that comes in with "Scale". */
const WITH_PILOT = 'Reviewer agent'
const WITH_SCALE = 'Deploy pipeline'

/** The Play button of the open interface: the one button that says the key of Play. */
const playButton = (page: Page) => page.locator(`button[aria-keyshortcuts="${PLAY_KEY}"]:visible`).first()
const phase = (page: Page, name: string) => win(page).locator('[role="radio"]', { hasText: name })

/** The shapes of the main diagram that the run on the stage names; null with no run there. */
const shapesOfRun = (page: Page): Promise<string[] | null> =>
  page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    const { run } = window.__app.factory.useRun.getState()
    return run === null ? null : Object.keys(run.stations).flatMap((id) => (doc.nodes[id] ? [doc.nodes[id].label] : []))
  })

/** The shapes that the stage shows, by their names. */
const shapesOnStage = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    const holds = window.__app.useUI.getState().phaseHolds
    return (holds ? holds.shapes : Object.keys(doc.nodes)).map((id: string) => doc.nodes[id].label)
  })

/** Waits until a run stands whole on the stage that names `shape`, or does not. */
const runStands = (page: Page, shape: string, named: boolean) =>
  page.waitForFunction(
    ([label, wanted]) => {
      const { doc } = window.__app.useDoc.getState()
      const { run, status } = window.__app.factory.useRun.getState()
      return run !== null && status === 'ready' && Object.keys(run.stations).some((id) => doc.nodes[id]?.label === label) === wanted
    },
    [shape, named] as const,
  )

/** What must be the same at the end: the drawing as it is written, and how many steps Undo has. */
const written = (page: Page): Promise<{ drawing: string; undo: number }> =>
  page.evaluate(() => {
    const { doc, past } = window.__app.useDoc.getState()
    return { drawing: JSON.stringify(doc), undo: past.length }
  })

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`in the ${name} interface, in the view Phases, Play runs the phase in hand: on Pilot work moves and none of it is at a shape that Pilot lacks, a press on Today goes on playing with the work of Today, and Space pauses`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    const atStart = await written(page)

    await phase(page, 'Pilot').click()
    await page.keyboard.press(PLAY_KEY)
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'true')
    await runStands(page, WITH_PILOT, true)
    await page.waitForFunction(() => window.__app.factory.useRun.getState().beat >= 0)
    await expect(phase(page, 'Pilot')).toHaveAttribute('aria-checked', 'true')
    const onPilot = await shapesOnStage(page)
    const ofPilot = (await shapesOfRun(page))!
    expect(ofPilot).toContain(WITH_PILOT)
    expect(ofPilot.filter((shape) => !onPilot.includes(shape))).toEqual([])
    await expect(page.getByText(RUN_OF_ALL)).toHaveCount(0)

    await phase(page, 'Today').click()
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'true')
    await runStands(page, WITH_PILOT, false)
    const onToday = await shapesOnStage(page)
    expect((await shapesOfRun(page))!.filter((shape) => !onToday.includes(shape))).toEqual([])
    await expect(page.getByText(RUN_OF_ALL)).toHaveCount(0)

    await page.keyboard.press(PLAY_KEY)
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'false')

    await win(page).getByTestId('phase-all').click()
    await runStands(page, WITH_SCALE, true)
    expect(await shapesOfRun(page)).toEqual(expect.arrayContaining([WITH_PILOT, WITH_SCALE]))
    await expect(page.getByText(RUN_OF_ALL).first()).toBeVisible()
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'false')

    expect(await written(page)).toEqual(atStart)
    expect(errors).toEqual([])
  })
}
