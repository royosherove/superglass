// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, LUCK_WORDS, refusedBecause } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { resetApp } from '../commands/defs/testkit'
import { REDO_DELAY, useRun } from '../factory'
import { sayFilling, typicalOf } from '../factory/lucks'
import { resetLucks, useLucks } from '../factory/lucks/live'
import { useTake } from '../record/takeSession'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { NO_TALLY, SAME_RUN } from '../ui/factory/lucks/commands'
import { BEHIND_EARLIER_SAID, droppedAtOnceSaid, SHOWN_SAID } from './doneAtOnce'
import { handBusySaid } from './hand'
import { LUCK_SAID } from './luckAsked'
import { BEST_RUN, countIn, fortyRuns, later, madeClock, OWN_RUN, personPresses, shiftDrawing, WORST_RUN } from './luckTestkit'
import { SEND_SAID } from './sendAsked'
import { applyAndTell } from './uiActions'
import { WINDOW_STANDS_SAID } from './windowDoors'

/*
 * The verb `luck` of a `playback`, obeyed on a page over the real registry of commands, the real runtime and
 * the real engine: which run the stage plays afterwards and what the answer says of it. The count of the forty
 * is laid into its store by hand, and the made clock of the runner is moved: no row waits. Each luck is asked
 * after the rest of the one before it, by a clock that the row hands the page; the bound and the rest have
 * rows of their own (./luckAsked.counts.test.ts).
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const ui = () => useUI.getState()
const seed = (): number | undefined => useRun.getState().run?.seed
const ask = async (action: object): Promise<string> => (await applyAndTell([action]))[0].did
const luck = (word: unknown): Promise<string> => (later(), ask({ type: 'playback', do: 'luck', luck: word }))
const drawing = () => [useDoc.getState().doc, useDoc.getState().past, useDoc.getState().revision]
const startTake = useTake.getState()
let pageClock = (): void => {}

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  vi.useFakeTimers()
  pageClock = madeClock()
  personPresses()
  resetLucks()
  resetApp(shiftDrawing())
  ui().setAppMode('factory')
  ui().setFactoryView('simulate')
  useRun.getState().wantPart('load')
  useRun.getState().ensure()
  vi.advanceTimersByTime(REDO_DELAY + 50)
})
afterEach(() => {
  resetLucks()
  useTake.setState(startTake, true)
  useUI.setState({ presenting: false, exporting: false, dialog: null, editing: null, gesture: null })
  vi.useRealTimers()
  pageClock()
})

describe('a luck shown by an action, with the count of the forty in', () => {
  it('puts each of the four on the stage, says which run plays in one fixed sentence, and keeps the count', async () => {
    const count = fortyRuns()
    countIn(count)
    expect(seed()).toBe(OWN_RUN)
    expect(await luck('worst')).toBe('done; the stage plays the worst of the 40 runs now, and nothing was written into the drawing.')
    expect(seed()).toBe(WORST_RUN)
    expect(await luck('typical')).toBe('done; the stage plays the typical one of the 40 runs now, and nothing was written into the drawing.')
    expect(seed()).toBe(typicalOf(count))
    expect(await luck('best')).toBe('done; the stage plays the best of the 40 runs now, and nothing was written into the drawing.')
    expect(seed()).toBe(BEST_RUN)
    expect(await luck('own')).toBe('done; the stage plays the own run of the scenario now, and nothing was written into the drawing.')
    expect(seed()).toBe(OWN_RUN)
    expect([useLucks.getState().state, useLucks.getState().tally]).toEqual(['in', count])
  })

  it('writes nothing into the drawing and gives Undo no step', async () => {
    countIn()
    const before = drawing()
    for (const word of LUCK_WORDS) await luck(word)
    expect(drawing()).toEqual(before)
    expect(drawing()[0]).toBe(before[0])
  })

  it.each([['worst', WORST_RUN], ['best', BEST_RUN]] as const)('has nothing to do where the stage plays the %s already, and works no run out', async (word, run) => {
    countIn()
    await luck(word)
    const played = useRun.getState().run
    expect(await luck(word)).toBe(LUCK_SAID.stands(word))
    expect([seed(), useRun.getState().run === played]).toEqual([run, true])
  })

  it('has nothing to do for the own run while the stage plays it', async () => {
    countIn()
    const played = useRun.getState().run
    expect(await luck('own')).toBe('nothing to do; the stage plays the own run of the scenario already.')
    expect(useRun.getState().run).toBe(played)
  })

  it('says every answer of its own in under 200 letters', () => {
    const own = [...LUCK_WORDS.flatMap((word) => [LUCK_SAID.shown(word), LUCK_SAID.stands(word)]), LUCK_SAID.basic, LUCK_SAID.notHere, LUCK_SAID.bound, LUCK_SAID.later]
    expect(own.every((sentence) => typeof sentence === 'string')).toBe(true)
    expect(Math.max(...own.map((sentence) => sentence.length))).toBeLessThan(200)
  })
})

describe('a luck that the command of the person does not show', () => {
  it('is refused with the reason of the command while no count is in, in another view', async () => {
    ui().setFactoryView('build')
    for (const word of LUCK_WORDS) expect(await luck(word), word).toBe(refusedBecause(NO_TALLY))
    expect(seed()).toBe(OWN_RUN)
  })

  it('is refused while the count is on its way, with how far it is', async () => {
    useLucks.setState({ state: 'filling', tally: null, done: 12, of: 40 })
    expect(await luck('worst')).toBe(refusedBecause(sayFilling(12, 40)))
    expect(seed()).toBe(OWN_RUN)
  })

  it('is refused where every run comes out the same', async () => {
    countIn({ ...fortyRuns(), same: true })
    for (const word of LUCK_WORDS) expect(await luck(word), word).toBe(refusedBecause(SAME_RUN))
    expect(seed()).toBe(OWN_RUN)
  })

  it('is refused in one fixed sentence on a page in Basic', async () => {
    countIn()
    ui().setAppMode('basic')
    expect(await luck('best')).toBe('refused: This page shows Basic, where no run is counted. The 40 runs are of a scenario in AI factory.')
  })
})

describe('a luck asked while the page is not free', () => {
  it('is held while the person presents and while they record a take', async () => {
    countIn()
    useUI.setState({ presenting: true })
    expect(await luck('worst')).toBe(SHOWN_SAID.presenting)
    useUI.setState({ presenting: false })
    useTake.setState({ phase: 'recording' })
    expect(await luck('worst')).toBe(SHOWN_SAID.recording)
    expect(seed()).toBe(OWN_RUN)
  })

  it('is refused while a film or a picture of the stage is made', async () => {
    countIn()
    useUI.setState({ exporting: true })
    expect(await luck('worst')).toBe(SEND_SAID.filming)
    expect(seed()).toBe(OWN_RUN)
  })

  it('is dropped as its list arrives under a busy hand, behind a window and behind an earlier list, and held in a talk', () => {
    const list = [{ type: 'playback', do: 'luck', luck: 'worst' }]
    expect(droppedAtOnceSaid(list, 'typing', false)).toBe(`${DID.busy}. ${handBusySaid('typing')}`)
    expect(droppedAtOnceSaid(list, 'free', true)).toBe(BEHIND_EARLIER_SAID)
    expect(droppedAtOnceSaid(list, 'free', false)).toBeNull()
    ui().openDialog('settings')
    expect(droppedAtOnceSaid(list, 'free', false)).toBe(WINDOW_STANDS_SAID)
    ui().openDialog(null)
    useUI.setState({ presenting: true })
    expect(droppedAtOnceSaid(list, 'free', false)).toBe(SHOWN_SAID.presenting)
  })
})

describe('a luck in a form that the reader refuses, where it reaches a page all the same', () => {
  it.each([
    ['a word that names no run', { luck: 'median' }],
    ['a number', { luck: 20 }],
    ['no word', {}],
    ['a step beside it', { luck: 'worst', beat: 2 }],
    ['a speed beside it', { luck: 'worst', speed: 2 }],
  ])('is not understood with %s, and no run is shown', async (_title, fields) => {
    countIn()
    expect(await ask({ type: 'playback', do: 'luck', ...fields })).toBe('not understood')
    expect(seed()).toBe(OWN_RUN)
  })

  it('is not understood beside another verb', async () => {
    countIn()
    expect(await ask({ type: 'playback', do: 'sendOne', luck: 'worst' })).toBe('not understood')
    expect(seed()).toBe(OWN_RUN)
  })
})
