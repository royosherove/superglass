// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { describeView } from '../api/view'
import { resetApp, toasts, ui } from '../commands/defs/testkit'
import type { FakeCamera } from '../commands/defs/testkit'
import { playhead, presentingStage } from '../commands/presentTestkit'
import { NEXT_SLIDE } from '../commands/presentIds'
import { runCommand } from '../commands/registry'
import { onLastSlideHeld, slidesNow } from '../commands/slides'
import { useRun } from '../factory'
import type { CameraPose } from '../model/types'
import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { presentingKeys } from '../ui/modes/words'
import { startHolding } from '../ui/phases/hold'
import { startWalking } from '../ui/phases/walk'
import { applyAndTell, currentViewState } from './uiActions'

/*
 * An agent starts a presentation where the tab is and turns its slides (the action `factory` with "present" and
 * "slide"): by the slides' one rule (src/commands/slides.ts), as the person's own keys do. The stores and the
 * commands are the app's own; the playhead's moves and the browser's whole screen are stand-ins.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('../commands/defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

let camera: FakeCamera
presentingStage((fresh) => {
  camera = fresh
})

const seekBeat = vi.fn()
const realSeek = useRun.getState().seekBeat
afterEach(() => useRun.setState({ seekBeat: realSeek }))

const FLAT: CameraPose = { position: [0, 500, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 2 }
const flatAt = (x: number): CameraPose => ({ ...FLAT, position: [x, 500, 0], target: [x, 0, 0] })
const trips = () => camera.calls.filter(([name]) => name === 'setPose').map(([, pose]) => pose)
const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 60))

/** What the tab answers one action `factory`, as an agent is told it. */
const did = async (fields: Record<string, unknown>): Promise<string> => (await applyAndTell([{ type: 'factory', ...fields }]))[0].did
const slides = () => currentViewState().slides

/** A tab in Basic on a drawing with three saved views. */
function inBasicWithViews(): void {
  useUI.setState({ appMode: 'basic' })
  for (const [name, x] of [['Overview', 0], ['Close-up', 100], ['Detail', 200]] as const) useDoc.getState().saveView(name, flatAt(x))
}

describe('an agent starts a presentation where the tab is', () => {
  it('in Basic: the tab stays in Basic, the saved views are the slides, and the answer says the keys of the stage and the slide in hand', async () => {
    inBasicWithViews()
    expect(await did({ present: true })).toBe(`done. ${presentingKeys('view')} Slide in hand: view 1 of 3, "Overview".`)
    expect(ui()).toMatchObject({ appMode: 'basic', presenting: true, showUI: false })
    expect(slides()).toEqual({ word: 'view', at: 1, count: 3, name: 'Overview' })
    expect(describeView(currentViewState()).split('\n').find((line) => line.startsWith('Interface:'))).toBe('Interface: Basic, presenting (the interface is hidden: only the stage shows); slide in hand: view 1 of 3, "Overview"')
    for (const asked of Object.values(playhead)) expect(asked).not.toHaveBeenCalled()
  })

  it('in AI factory: the steps are the slides, the first is the start before the first step, and a second "present": true starts nothing', async () => {
    useRun.setState({ motion: 'beats', beat: -1, beats: 4 })
    expect(await did({ present: true })).toBe(`done. ${presentingKeys('step')} Slide in hand: the start, before the first of 4 steps.`)
    expect(ui()).toMatchObject({ appMode: 'factory', presenting: true })
    expect(await did({ present: true })).toBe('nothing to do')
  })

  it('says no slide at rest, and none of a recorded run but that the tab presents', async () => {
    expect(slides()).toBeUndefined()
    useRun.setState({ motion: 'beats', beat: 2, beats: 4, run: { source: 'recorded', items: [], totals: { started: 0 }, scenario: { starts: [] } } as unknown as ReturnType<typeof useRun.getState>['run'] })
    await did({ present: true })
    expect(slides()).toEqual({ word: 'step', at: 0, count: 0 })
    useRun.setState({ run: null })
  })

  it('ends it by the one way out, and "present" is applied before "slide" where one action carries both', async () => {
    inBasicWithViews()
    expect(await did({ present: true, slide: 3 })).toBe(`done. ${presentingKeys('view')} Slide in hand: view 3 of 3, "Detail".`)
    expect(await did({ present: false })).toBe('done')
    expect(ui()).toMatchObject({ appMode: 'basic', presenting: false, showUI: true })
    expect(slides()).toBeUndefined()
  })
})

describe('an agent turns the slide as the person’s own key does', () => {
  it('next, back, first and a number, each answered with the slide in hand, and the person’s own key goes on from there', async () => {
    inBasicWithViews()
    await did({ present: true })
    await settled()
    expect(await did({ slide: 'next' })).toBe('done. Slide in hand: view 2 of 3, "Close-up".')
    runCommand(NEXT_SLIDE)
    expect(slides()).toMatchObject({ at: 3, name: 'Detail' })
    expect(await did({ slide: 'back' })).toBe('done. Slide in hand: view 2 of 3, "Close-up".')
    expect(await did({ slide: 3 })).toBe('done. Slide in hand: view 3 of 3, "Detail".')
    expect(await did({ slide: 'first' })).toBe('done. Slide in hand: view 1 of 3, "Overview".')
    await settled()
    expect(trips().at(-1)).toEqual(flatAt(0))
  })

  it('turns a step by the playhead’s own moves, and a number by one move to that step', async () => {
    useRun.setState({ motion: 'beats', beat: 1, beats: 4, seekBeat })
    await did({ present: true })
    vi.clearAllMocks()
    await did({ slide: 'next' })
    await did({ slide: 'back' })
    await did({ slide: 'first' })
    await did({ slide: 4 })
    expect([playhead.stepForward, playhead.stepBack, playhead.restart].map((move) => move.mock.calls.length)).toEqual([1, 1, 1])
    expect(seekBeat.mock.calls).toEqual([[3]])
  })

  it('answers a sentence and moves nothing: next on the last slide, back on the first, a number with no slide', async () => {
    inBasicWithViews()
    await did({ present: true })
    const held = vi.fn()
    const stop = onLastSlideHeld(held)
    expect(await did({ slide: 'back' })).toBe('refused: This is the first slide: there is none before it. Nothing was turned.')
    expect(await did({ slide: 9 })).toBe('refused: There is no view 9: this presentation has 3 (1 to 3). Nothing was turned.')
    expect(slides()).toMatchObject({ at: 1 })
    await did({ slide: 3 })
    await settled()
    const before = trips().length
    expect(await did({ slide: 'next' })).toBe('refused: This is the last slide (view 3 of 3, "Detail"): nothing was turned. "slide": "first" goes back to the start.')
    await settled()
    expect([slides()?.at, trips().length]).toEqual([3, before])
    // The line on the stage says "the last" for the person's own press alone.
    expect(held).not.toHaveBeenCalled()
    stop()
  })

  it('answers that no presentation runs where a slide is asked at rest, and how one is started', async () => {
    inBasicWithViews()
    expect(await did({ slide: 'next' })).toBe('refused: No presentation runs on this tab, so no slide was turned. "present": true starts one.')
    expect(ui().presenting).toBe(false)
  })

  it('answers how a slide is made on a drawing with none, and that a run in time has no numbered slide', async () => {
    useUI.setState({ appMode: 'basic' })
    await did({ present: true })
    expect(slidesNow().empty).toBe(true)
    for (const slide of ['next', 'first', 1]) expect(await did({ slide })).toBe('refused: This drawing has no saved view, so the presentation has no slide. Each saved view is one: the operation saveView makes it.')
    await did({ present: false })
    useUI.setState({ appMode: 'factory' })
    useRun.setState({ motion: 'time', beat: 0, beats: 4, time: 5 })
    await did({ present: true })
    expect(await did({ slide: 2 })).toBe('refused: No slide has a number here: this run counts no steps. "next" and "back" still turn it.')
    useRun.setState({ motion: 'beats', beat: -1, beats: 0, status: 'ready' })
    expect(await did({ slide: 'next' })).toBe('refused: The run on the stage has no step, so there is no slide to turn.')
  })
})

describe('a slide that the agent turns in the walk of the phases', () => {
  it('lays no word on the stage that the person’s own key does not lay: the scenario of the phase it shows is not said as opened by the agent', async () => {
    resetApp(loadSample('ticket-in-three-phases')!)
    startHolding()
    startWalking()
    useUI.setState({ factoryView: 'phases' })
    await did({ present: true })
    const said = toasts()
    expect(await did({ slide: 'next' })).toBe('done. Slide in hand: phase 2 of 3, "Pilot".')
    expect(await did({ slide: 3 })).toBe('done. Slide in hand: phase 3 of 3, "Scale".')
    expect(toasts()).toEqual(said)
  })
})
