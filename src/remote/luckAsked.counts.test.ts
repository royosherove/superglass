// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, LUCK_WORDS } from '../api/view'
import type { UiLuck } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { resetApp } from '../commands/defs/testkit'
import { REDO_DELAY, useRun } from '../factory'
import { resetLucks } from '../factory/lucks/live'
import { useUI } from '../store/uiStore'
import { LUCK_COMMANDS } from '../ui/factory/lucks/commands'
import { LUCK_SAID } from './luckAsked'
import { BEST_RUN, countIn, later, madeClock, OWN_RUN, personPresses, shiftDrawing, WORST_RUN } from './luckTestkit'
import { press } from './speedAsked'
import { MOST_SWITCH_TURNS, SWITCH_REST_MS } from './switchAsked'
import { applyAndTell } from './uiActions'

/*
 * How many runs a program has the page work out by the verb `luck` of a `playback`: one in the rest of a
 * switch, as many as a switch has turns until the person presses, and one for a whole list. Counted over the
 * real registry of commands, the real runtime and the real engine, by a clock that the row hands the page and
 * moves: no row waits.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const BOUND = 'refused: A program shows another run once in 2 seconds, and 8 times until the person presses a key or a button of the page: nothing was changed. Tell the person so; do not try again at once.'
const LATER = 'nothing to do; a later luck of this list says which run the stage plays, and this one was not worked out.'

const seed = (): number | undefined => useRun.getState().run?.seed
const asks = (word: UiLuck): object => ({ type: 'playback', do: 'luck', luck: word })
const said = async (actions: readonly object[]): Promise<string[]> => (await applyAndTell(actions)).map((one) => one.did)
const luck = async (word: UiLuck): Promise<string> => (await said([asks(word)]))[0]
/** The worst and the best by turns, so that each luck asks for another run than the one before it. */
const byTurns = (at: number): UiLuck => (at % 2 === 0 ? 'worst' : 'best')
/** One request of `each` lucks, the worst and the best by turns, whose last asks for another run than the stage plays as the request is made. */
const request = (each: number): object[] => Array.from({ length: each }, (_, at) => asks(byTurns(each - 1 - at + (seed() === WORST_RUN ? 1 : 0))))
const count = (answers: readonly string[], sentence: string): number => answers.filter((answer) => answer === sentence).length

/** How many runs the page worked out since the row began. */
let worked = 0
let unheard = (): void => {}
let pageClock = (): void => {}

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  vi.useFakeTimers()
  pageClock = madeClock()
  resetLucks()
  resetApp(shiftDrawing())
  useUI.getState().setAppMode('factory')
  useUI.getState().setFactoryView('simulate')
  useRun.getState().wantPart('load')
  useRun.getState().ensure()
  vi.advanceTimersByTime(REDO_DELAY + 50)
  countIn()
  personPresses()
  later()
  worked = 0
  unheard = useRun.subscribe((now, was) => {
    if (now.run !== was.run) worked++
  })
})
afterEach(() => {
  unheard()
  resetLucks()
  vi.useRealTimers()
  pageClock()
})

describe('the runs that the lucks of a program work out on one page', () => {
  it('are one for 10,000 lucks that 200 requests bring in one instant: every other luck is answered and works no run out', async () => {
    const answers: string[] = []
    for (let list = 0; list < 200; list++) answers.push(...(await said(request(50))))
    expect(worked).toBe(1)
    expect(answers).toHaveLength(10_000)
    expect([count(answers, LATER), count(answers, LUCK_SAID.shown('worst')), count(answers, BOUND)]).toEqual([9_800, 1, 199])
    expect(seed()).toBe(WORST_RUN)
    later()
    expect([await luck('best'), worked]).toEqual([LUCK_SAID.shown('best'), 2])
  }, 300_000)

  it('are as many as a switch has turns for 10,000 lucks that 200 requests bring over twenty seconds, each done one a rest apart', async () => {
    const done: number[] = []
    for (let list = 0; list < 200; list++) {
      later(100)
      const answers = await said(request(50))
      expect([count(answers, LATER), answers[49] === BOUND || answers[49].startsWith(DID.done)], `request ${list}`).toEqual([49, true])
      if (answers[49] !== BOUND) done.push(list)
    }
    expect([MOST_SWITCH_TURNS, SWITCH_REST_MS]).toEqual([8, 2000])
    expect(worked).toBe(MOST_SWITCH_TURNS)
    expect(done).toEqual([0, 20, 40, 60, 80, 100, 120, 140])
  }, 300_000)

  it('are one for a list of 50 lucks, the last: each earlier one says in fixed words that a later one decides', async () => {
    const answers = await said(request(50))
    expect(worked).toBe(1)
    expect(answers.slice(0, 49).every((answer) => answer === LATER)).toBe(true)
    expect([answers[49], seed()]).toEqual([LUCK_SAID.shown('worst'), WORST_RUN])
    expect(LUCK_SAID.later).toBe(LATER)
  })

  it('leave a luck that stands in a form of its own in a list to be judged by itself', async () => {
    const answers = await said([asks('worst'), { ...asks('best'), beat: 2 }, { type: 'playback', do: 'luck', luck: 'median' }, asks('own')])
    expect(answers).toEqual([LATER, 'not understood', 'not understood', LUCK_SAID.stands('own')])
    expect([worked, seed()]).toEqual([0, OWN_RUN])
  })
})

describe('the rest between two lucks of a program', () => {
  it('refuses the second of two in one instant in one fixed sentence that says the rest in seconds, and the stage stays', async () => {
    expect(await luck('worst')).toBe(LUCK_SAID.shown('worst'))
    expect(await luck('best')).toBe(BOUND)
    expect(LUCK_SAID.bound).toBe(BOUND)
    expect([worked, seed()]).toEqual([1, WORST_RUN])
  })

  it('refuses a luck a thousandth sooner than the rest, which does not move the clock: a thousandth later it is done', async () => {
    await luck('worst')
    later(SWITCH_REST_MS - 1)
    expect(await luck('best')).toBe(BOUND)
    later(1)
    expect(await luck('best')).toBe(LUCK_SAID.shown('best'))
    expect(worked).toBe(2)
  })

  it('holds no luck that asks for the run that the stage plays already, and counts it as none', async () => {
    await luck('worst')
    for (let ask = 0; ask < 20; ask++) expect(await luck('worst')).toBe(LUCK_SAID.stands('worst'))
    for (let turn = 1; turn < MOST_SWITCH_TURNS; turn++) {
      later()
      expect((await luck(byTurns(turn))).startsWith(DID.done), `luck ${turn}`).toBe(true)
    }
    expect(worked).toBe(MOST_SWITCH_TURNS)
  })

  it('is not ended by a press of the person, and never holds their own command', async () => {
    await luck('worst')
    personPresses()
    expect(await luck('best')).toBe(BOUND)
    expect([press(LUCK_COMMANDS.best), seed()]).toEqual([true, BEST_RUN])
    expect([press(LUCK_COMMANDS.own), seed()]).toEqual([true, OWN_RUN])
  })
})

describe('the most lucks of a program on one page', () => {
  /** `times` lucks, each a rest after the one before it and another run than it: the answers. */
  async function shows(times: number): Promise<string[]> {
    const answers: string[] = []
    for (let turn = 0; turn < times; turn++) {
      later()
      answers.push(await luck(seed() === WORST_RUN ? 'best' : 'worst'))
    }
    return answers
  }

  it('are as many as a switch has turns: the next is refused in the same fixed sentence however long it rests', async () => {
    expect((await shows(MOST_SWITCH_TURNS)).every((answer) => answer.startsWith(DID.done))).toBe(true)
    later(1000 * SWITCH_REST_MS)
    expect(await shows(3)).toEqual([BOUND, BOUND, BOUND])
    expect(worked).toBe(MOST_SWITCH_TURNS)
  })

  it('are given back by a key or a button of the person, and not by a key that the page made itself', async () => {
    await shows(MOST_SWITCH_TURNS)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(await shows(1)).toEqual([BOUND])
    personPresses()
    expect((await shows(MOST_SWITCH_TURNS)).every((answer) => answer.startsWith(DID.done))).toBe(true)
    expect(await shows(1)).toEqual([BOUND])
    personPresses(new Event('pointerdown'))
    expect((await shows(1))[0].startsWith(DID.done)).toBe(true)
    expect(worked).toBe(2 * MOST_SWITCH_TURNS + 1)
  })

  it('do not count a luck that the command of the person refuses', async () => {
    useUI.getState().setFactoryView('build')
    resetLucks()
    for (const word of LUCK_WORDS) for (let ask = 0; ask < 5; ask++) expect((later(), await luck(word)).startsWith(DID.refused)).toBe(true)
    useUI.getState().setFactoryView('simulate')
    countIn()
    expect((await shows(MOST_SWITCH_TURNS)).every((answer) => answer.startsWith(DID.done))).toBe(true)
  })
})
