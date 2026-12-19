// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MockInstance } from 'vitest'
import { hostsOf } from '../../../api/webStands'
import { factoryGraph, groundOf, REDO_DELAY, runReader, useRun } from '../../../factory'
import { gained, inHand, playsFor, proofAsks, triedRows } from '../../../factory/bottleneck'
import type { Offer, Play, Tried } from '../../../factory/bottleneck'
import { PUSH_NAME } from '../../../factory/bottleneck/plays/find'
import { PUT_IN_THE_CHAT } from '../../../factory/bottleneck/plays/most'
import { ALREADY_IN_WHAT_IF } from '../../../factory/bottleneck/plays/reads'
import { AT_REVIEWER } from '../../../factory/bottleneck/testkit'
import { HOUR } from '../../../factory/engine/testkit'
import { verdict } from '../../../factory/simulate'
import { constraintOf } from '../../../factory/waits'
import type { Constraint, TriedRun } from '../../../factory/waits'
import { lineAtReviewer } from '../../../factory/waits/testkit'
import { scenariosOf } from '../../../model/factory'
import type { ID, RunSummary, RunTotals, Scenario, ScenarioChange, WhatIf } from '../../../model/types'
import { loadSample } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { agent } from '../../agent/agent'
import { QUESTION_NOT_COPIED } from '../../agent/asking'
import { registerWhatIfActions, WHAT_IFS_NOT_READY } from '../whatIfActions'
import type { WhatIfActions, WhatIfActionsHandedIn } from '../whatIfActions'
import { KEEP_TITLE } from './bottleneckWords'
import { enter, hint, leave, playheadMoved, resetEnter, suggestions, watchPlayhead } from './enter'
import {
  adopt,
  agentCanBeAsked,
  askAgent,
  askWords,
  cannotKeep,
  context,
  cursorTo,
  gainNow,
  goToWorst,
  handNow,
  keep,
  KEEPS_UP_NO_MORE,
  LEAD_TIME_LONGER,
  LEAD_TIME_NO_SHORTER,
  LESS_DONE,
  LESS_OF_THE_WORK,
  NO_LOAD_RUN,
  NO_WHAT_IF_SHOWN,
  NOT_A_GAIN,
  nothingInHand,
  NOTHING_IN_HAND_KEEP,
  NOTHING_IN_HAND_NEXT,
  NOTHING_TO_PROVE,
  NOTHING_TO_TRY,
  NOTHING_TO_TRY_KEEPS_UP,
  noWhatIf,
  onStage,
  playOnStage,
  plays,
  prove,
  resetSession,
  putAside,
  stepPlay,
  takeBack,
  triedNow,
  tryInHand,
  tryPlay,
  wasNow,
  whatIfOfPlay,
} from './session'
import { lightChain, OWNER } from './stageNotes'
import { initialBottleneck, keptFor, useBottleneck } from './store'

/*
 * What a person does in the Bottleneck view (ai-factory-toc.md, T5.4 to T5.6, T3.6), on the real stores and a
 * record the product's engine makes: a factory in which a line grows in front of one reviewer. The playbook is
 * the pure half's and is not written yet, so each test says what the playbook offers (the functions of
 * src/factory/bottleneck are watched and made to answer); what the session DOES with an offer is what is held
 * here. The shared actions are a hand of this file's that writes the real stores as Simulate's does.
 */

vi.mock('../../../factory/bottleneck', async (original) => {
  const actual = await original<typeof import('../../../factory/bottleneck')>()
  return { ...actual, playsFor: vi.fn(actual.playsFor), inHand: vi.fn(actual.inHand), proofAsks: vi.fn(actual.proofAsks), gained: vi.fn(actual.gained), triedRows: vi.fn(actual.triedRows) }
})

const initialRun = useRun.getState()
let stopSync: () => void
/** The agent chat's look for its server, watched. */
let looked: MockInstance<typeof agent.check>
let takeActionsBack: (() => void) | null = null
let scenarioId: ID

const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const scenario = (): Scenario => scenariosOf(useDoc.getState().doc).find((one) => one.id === scenarioId)!

/** Goes on until the run on the stage is whole. */
function settle(): void {
  for (let i = 0; i < 400 && useRun.getState().status !== 'ready'; i++) vi.advanceTimersByTime(REDO_DELAY + 50)
  expect(useRun.getState().status).toBe('ready')
}

const TWO_AT_ONCE: ScenarioChange = { target: { node: 'reviewer' }, set: { workers: 2 } }
const FASTER: ScenarioChange = { target: { node: 'reviewer' }, set: { takes: 900 } }

const offerOf = (changes: ScenarioChange[], button = 'Try: one more at once'): Offer => ({ why: 'Why.', watch: 'Watch.', usual: false, at: { node: 'reviewer' }, makes: 'whatIf', button, changes })

const ONE_MORE: Play = { id: 'oneMore', of: 4, name: 'One more at once', offer: () => offerOf([TWO_AT_ONCE]) }
const SHORTER: Play = { id: 'shorter', of: 2, name: 'Shorter visits there', offer: () => offerOf([FASTER], 'Try: twice as fast') }
const LET_GO: Play = { id: 'letGo', of: 2, name: 'Free its place while it waits', offer: () => ({ not: 'Nothing here asks a person and keeps its place.' }) }

/** Says what the playbook offers: these things to try, in this order, each with its offer or why it does not fit. */
function playbook(list: readonly Play[], opts: { hand?: { of: 1 | 2 | 3 | 4 | 5; play: string | null }; tried?: Record<string, Tried> } = {}): void {
  vi.mocked(playsFor).mockImplementation((ctx) =>
    list.map((play) => {
      const said = play.offer(ctx)
      return 'not' in said ? { play, offer: null, not: said.not, tried: opts.tried?.[play.id] ?? null } : { play, offer: said, not: null, tried: opts.tried?.[play.id] ?? null }
    }),
  )
  vi.mocked(inHand).mockImplementation(() => opts.hand ?? { of: 2, play: list.find((play) => !('not' in play.offer({} as never)))?.id ?? null })
}

const summaryOf = (done: number): RunSummary => ({ ...({} as RunSummary), totals: { ...useRun.getState().run!.totals, done } })

/** A row of the runtime's trail, as the runtime will write one for every whole record of the load it holds. */
const trailRow = (whatIf: ID | null, done: number, constraint: Constraint | null = AT_REVIEWER, ground = '[]'): TriedRun => ({ whatIf, name: whatIf ?? 'No what-if', ground, summary: summaryOf(done), constraint })

/** The shared actions as Simulate's session does them, on the real stores, each call noted. Taking several own changes back is left to the shell's own body, as Simulate leaves it. */
function actions(over: Partial<WhatIfActions> = {}): WhatIfActionsHandedIn & { calls: Array<[string, ...unknown[]]> } {
  const calls: Array<[string, ...unknown[]]> = []
  let made = 0
  const hand: WhatIfActionsHandedIn = {
    tryChanges: (changes, opts) => {
      calls.push(['tryChanges', changes, opts])
      const staged = onStage()
      const whatIf: WhatIf =
        opts?.alone || !staged
          ? { id: `made-${++made}`, name: opts?.name ?? 'What if', ...(opts?.play ? { play: opts.play } : {}), changes: [...changes] }
          : { ...staged, changes: [...staged.changes, ...changes] }
      useDoc.getState().setWhatIf(scenarioId, whatIf)
      useRun.getState().setWhatIf(whatIf.id)
    },
    tryTrials: async (asks) => {
      calls.push(['tryTrials', asks])
    },
    putOnStage: (id) => {
      calls.push(['putOnStage', id])
      useRun.getState().setWhatIf(id)
    },
    stepWhatIf: (by) => void calls.push(['stepWhatIf', by]),
    dropWhatIf: (id) => void calls.push(['dropWhatIf', id]),
    adoptWhatIf: (id) => {
      calls.push(['adoptWhatIf', id])
      useDoc.getState().adoptWhatIf(scenarioId, id)
      useRun.getState().setWhatIf(null)
    },
    keepWhatIf: (id) => {
      calls.push(['keepWhatIf', id])
      useDoc.getState().updateScenario(scenarioId, (draft) => {
        const kept = draft.whatIfs?.find((one) => one.id === id)
        if (!kept) return
        draft.changes = [...(draft.changes ?? []), ...kept.changes]
        draft.whatIfs = draft.whatIfs?.filter((one) => one.id !== id)
      })
      useRun.getState().setWhatIf(null)
    },
    dropOwnChange: (index) => {
      calls.push(['dropOwnChange', index])
      useDoc.getState().updateScenario(scenarioId, (draft) => {
        draft.changes = (draft.changes ?? []).filter((_, at) => at !== index)
      })
    },
    sendStream: () => void calls.push(['sendStream']),
    selectStation: (id) => {
      calls.push(['selectStation', id])
      return true
    },
    applyFix: (fix, at) => void calls.push(['applyFix', fix.id, at]),
    ...over,
  }
  takeActionsBack?.()
  takeActionsBack = registerWhatIfActions(hand)
  return Object.assign(hand, { calls })
}

/** Puts the small factory on the stage with four hours of a stream in hand, its load worked out, and a bottleneck read at the reviewer. */
function stage(constraint: Constraint | null = AT_REVIEWER): void {
  useDoc.getState().setDocument(lineAtReviewer().doc)
  scenarioId = useDoc.getState().addScenario({ name: 'A busy morning', load: 'stream', clock: { day: 0, hour: 9, lasts: 4 * HOUR, seed: 1 } })
  useUI.getState().setScenario(scenarioId)
  useRun.getState().setMotion('time')
  useRun.getState().wantPart('load')
  useRun.getState().rerun()
  settle()
  useRun.setState({ constraint })
}

/** Works the run out again after a change, and says again what the runtime will say of it. */
function again(constraint: Constraint | null = AT_REVIEWER, tried: readonly TriedRun[] = useRun.getState().tried): void {
  vi.advanceTimersByTime(REDO_DELAY + 50)
  settle()
  useRun.setState({ constraint, tried })
}

beforeAll(() => {
  stopSync = startStoreSync()
})

afterAll(() => {
  stopSync()
})

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  useUI.setState({ appMode: 'factory', factoryView: 'bottleneck', scenarioId: null, exporting: false, sidePanel: 'design', selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
  useUI.setState((state) => ({ dock: { ...state.dock, bottleneck: { open: false, height: 200 } } }))
  useRun.setState(initialRun, true)
  useBottleneck.setState(initialBottleneck())
  agent.store.setState({ service: 'unknown', harnesses: [], defaultHarness: null, harnessChoice: null })
  agent.setDraft('')
  // No test here has a server: the chat's look is watched, and answers nothing until a test says what it finds.
  looked = vi.spyOn(agent, 'check').mockImplementation(async () => {})
  resetEnter()
  resetSession()
  vi.mocked(playsFor).mockReset().mockImplementation(() => [])
  vi.mocked(inHand).mockReset().mockImplementation(() => ({ of: 1, play: null }))
  vi.mocked(proofAsks).mockReset().mockImplementation(() => [])
  vi.mocked(gained).mockReset().mockImplementation(() => 'same')
  vi.mocked(triedRows).mockReset().mockImplementation(() => [])
})

afterEach(() => {
  leave()
  takeActionsBack?.()
  takeActionsBack = null
  looked.mockRestore()
  vi.useRealTimers()
})

describe('what the session reads', () => {
  it('has no context until a whole record of the load is on the stage and its bottleneck was read: "1 Find it" is in hand, and nothing can be tried', () => {
    stage(null)
    expect(context()).toBeNull()
    expect(plays()).toEqual([])
    expect(handNow()).toEqual({ of: 1, play: null, offer: null, tried: null })
    expect(nothingInHand()).toBe(NO_LOAD_RUN)
    expect(tryInHand()).toBe(false)
    expect(toasts()).toEqual([NO_LOAD_RUN])
  })

  it('hands the playbook the record, its drawing, the scenario, the what-if on the stage, Simulate’s verdict, the bottleneck, the findings, the trail’s rows, and what the store kept', () => {
    stage()
    const rows: Tried[] = [{ whatIf: null, name: 'No what-if', play: null, by: null, totals: null, constraint: null, before: null, trial: false }]
    vi.mocked(triedRows).mockImplementation(() => rows)
    useBottleneck.getState().noteKept(scenarioId, { play: 'allHours', for: 'reviewer', ground: '[]' })
    useBottleneck.getState().noteAdopted('oneMore')
    const ctx = context()!
    expect(ctx.run).toBe(useRun.getState().run)
    expect(ctx.run.part).toBe('load')
    expect(ctx.scenario.id).toBe(scenarioId)
    expect(ctx.whatIf).toBeNull()
    expect(ctx.verdict.kind).toBe('fallsBehind')
    expect(ctx.constraint).toBe(AT_REVIEWER)
    expect(ctx.tried).toBe(rows)
    expect(ctx.kept).toEqual([{ play: 'allHours', for: 'reviewer', ground: '[]' }])
    expect(ctx.adopted).toBe('oneMore')
    // The same object for as long as nothing it holds changed: the playbook is asked once for it.
    expect(context()).toBe(ctx)
    playbook([ONE_MORE])
    plays()
    plays()
    expect(playsFor).toHaveBeenCalledTimes(1)
  })

  it('has in hand what the rule names, asked with what was put aside; and the cursor’s own while that one still fits', () => {
    stage()
    playbook([SHORTER, LET_GO, ONE_MORE], { hand: { of: 2, play: 'shorter' } })
    expect(handNow()).toMatchObject({ of: 2, play: SHORTER })
    expect(nothingInHand()).toBeUndefined()
    // A person moves the cursor: that one is in hand, under its own heading.
    useBottleneck.getState().setCursor(scenarioId, 'oneMore')
    expect(handNow()).toMatchObject({ of: 4, play: ONE_MORE })
    // Onto one that does not fit the cursor does not hold: the rule's own stands.
    useBottleneck.getState().setCursor(scenarioId, 'letGo')
    expect(handNow()).toMatchObject({ of: 2, play: SHORTER })
    // "Not now": the rule is asked with it.
    useBottleneck.getState().setCursor(scenarioId, 'shorter')
    putAside()
    expect(useBottleneck.getState().aside[scenarioId]).toEqual(['shorter'])
    expect(useBottleneck.getState().cursor[scenarioId]).toBeNull()
    handNow()
    expect(vi.mocked(inHand).mock.lastCall?.[1]).toEqual(['shorter'])
  })
})

describe('Shift+Z with nothing in hand says why, and the reason is true (T5.3)', () => {
  it('says "Nothing to try" only where nothing fits: with things that fit and nothing in hand it says where the next move is', () => {
    stage()
    actions()
    // The card is at "5 Look again" (a try gained), nothing stands under 5, and two things still fit.
    playbook([SHORTER, LET_GO, ONE_MORE], { hand: { of: 5, play: null } })
    expect(handNow()).toEqual({ of: 5, play: null, offer: null, tried: null })
    expect(nothingInHand()).toBe(NOTHING_IN_HAND_NEXT)
    expect(NOTHING_IN_HAND_NEXT).toBe('Nothing is picked now: Shift+9 goes to the next thing to try.')
    expect(tryInHand()).toBe(false)
    expect(toasts()).toEqual([NOTHING_IN_HAND_NEXT])
    // What it says is so: Shift+9 goes to a thing to try, which is then in hand and can be tried.
    stepPlay(1)
    expect(handNow().play).toBe(SHORTER)
    expect(nothingInHand()).toBeUndefined()
  })

  it('names the keep where what is on the stage gained and can be kept', () => {
    stage()
    actions()
    playbook([ONE_MORE])
    tryPlay('oneMore')
    again(AT_REVIEWER, [trailRow(null, 20), trailRow(onStage()!.id, 40)])
    vi.mocked(gained).mockImplementation(() => 'more')
    // Tried, its what-if on the stage, the card at 5: the thing itself is not in hand any more.
    playbook([ONE_MORE], { hand: { of: 5, play: null }, tried: { oneMore: { whatIf: onStage()!.id, name: 'One more at once', play: 'oneMore', by: null, totals: useRun.getState().run!.totals, constraint: AT_REVIEWER, before: null, trial: false } } })
    resetSession()
    expect(cannotKeep()).toBeUndefined()
    expect(nothingInHand()).toBe(NOTHING_IN_HAND_KEEP)
    expect(NOTHING_IN_HAND_KEEP).toBe(`Nothing is picked now: “${KEEP_TITLE}” keeps what gained, and Shift+9 goes to the next thing to try.`)
    // Where it did not gain, only the next thing is named.
    vi.mocked(gained).mockImplementation(() => 'same')
    expect(nothingInHand()).toBe(NOTHING_IN_HAND_NEXT)
  })

  it('keeps T5.3’s two sentences for a playbook in which nothing fits and nothing was tried', () => {
    stage()
    playbook([LET_GO], { hand: { of: 5, play: null } })
    expect(nothingInHand()).toBe(NOTHING_TO_TRY)
    expect(NOTHING_TO_TRY).toBe('Nothing to try here.')
    stage({ ...AT_REVIEWER, none: 'keepsUp', limits: 'leadTime' })
    resetSession()
    playbook([LET_GO], { hand: { of: 5, play: null } })
    expect(nothingInHand()).toBe(NOTHING_TO_TRY_KEEPS_UP)
    expect(NOTHING_TO_TRY_KEEPS_UP).toBe('Nothing to try: the run keeps up with room to spare.')
  })
})

describe('a Try (T5.4)', () => {
  it('puts the thing’s own what-if on the stage ALONE: one is made, named after it, with its play set, through the shared action', () => {
    stage()
    const hand = actions()
    playbook([SHORTER, ONE_MORE], { hand: { of: 2, play: 'shorter' } })
    expect(tryInHand()).toBe(true)
    expect(hand.calls).toEqual([['tryChanges', [FASTER], { name: 'Shorter visits there', play: 'shorter', alone: true }]])
    expect(onStage()).toMatchObject({ name: 'Shorter visits there', play: 'shorter', changes: [FASTER] })
    // The drawing is not written: the reviewer is drawn as before.
    expect(useDoc.getState().doc.nodes.reviewer.factory).toMatchObject({ workers: 1, takes: 1800 })
    // What is in hand next is the rule's to say: the cursor is given back to it.
    expect(useBottleneck.getState().cursor[scenarioId] ?? null).toBeNull()
  })

  it('uses a what-if the scenario has already: the one made by the thing, or one that holds exactly its changes (the examples’ own)', () => {
    stage()
    const hand = actions()
    useDoc.getState().setWhatIf(scenarioId, { id: 'second', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] })
    useDoc.getState().setWhatIf(scenarioId, { id: 'mine', name: 'Quick reviews', play: 'shorter', changes: [{ target: { node: 'reviewer' }, set: { takes: 600 } }] })
    playbook([SHORTER, ONE_MORE])
    expect(whatIfOfPlay(scenario(), 'oneMore', [TWO_AT_ONCE])?.id).toBe('second')
    expect(whatIfOfPlay(scenario(), 'shorter', [FASTER])?.id).toBe('mine')
    expect(whatIfOfPlay(scenario(), 'letGo', [{ target: { node: 'reviewer' }, set: { workers: 3 } }])).toBeNull()
    expect(tryPlay('oneMore')).toBe(true)
    expect(hand.calls).toEqual([['putOnStage', 'second']])
    expect(onStage()?.id).toBe('second')
    // It carries no `play`, and is that thing's all the same from the moment it was put on the stage for it.
    expect(onStage()?.play).toBeUndefined()
    expect(playOnStage()).toBe('oneMore')
    // One whose number was changed afterwards stays under the thing that made it.
    expect(tryPlay('shorter')).toBe(true)
    expect(hand.calls.at(-1)).toEqual(['putOnStage', 'mine'])
    expect(scenario().whatIfs).toHaveLength(2)
    expect(playOnStage()).toBe('shorter')
    // Back on the stage by another hand (Simulate's list, the dock), it is still the thing's it was tried for in this session.
    useRun.getState().setWhatIf('second')
    expect(playOnStage()).toBe('oneMore')
    // A what-if that names no thing and was tried for none is nobody's; "No what-if" is none.
    resetSession()
    expect(playOnStage()).toBeNull()
    useRun.getState().setWhatIf(null)
    expect(playOnStage()).toBeNull()
  })

  it('offered again from the numbers in force with its own what-if on the stage (a push that doubles again): one is made beside a what-if of the scenario’s own, and one the thing made takes the new numbers', () => {
    stage()
    const hand = actions()
    // The example's own, named otherwise, which carries the thing, is on the stage.
    useDoc.getState().setWhatIf(scenarioId, { id: 'own', name: 'Twice the tickets', play: 'push', changes: [{ target: { node: 'tickets' }, set: { every: 300 } }] })
    useRun.getState().setWhatIf('own')
    again()
    const pushIt = (every: number): Play => ({ id: 'push', of: 1, name: PUSH_NAME, offer: () => offerOf([{ target: { node: 'tickets' }, set: { every } }], 'Try: twice the work') })
    playbook([pushIt(150)], { hand: { of: 1, play: 'push' } })
    expect(tryPlay('push')).toBe(true)
    expect(hand.calls.at(-1)).toEqual(['tryChanges', [{ target: { node: 'tickets' }, set: { every: 150 } }], { name: PUSH_NAME, play: 'push', alone: true }])
    expect(scenario().whatIfs?.map((one) => [one.name, one.play, one.changes.length])).toEqual([
      ['Twice the tickets', 'push', 1],
      [PUSH_NAME, 'push', 1],
    ])
    expect(onStage()?.name).toBe(PUSH_NAME)
    expect(playOnStage()).toBe('push')
    // Offered once more: the what-if the thing made takes the new numbers; no third one is made.
    again()
    resetSession()
    playbook([pushIt(75)], { hand: { of: 1, play: 'push' } })
    expect(tryPlay('push')).toBe(true)
    expect(hand.calls.at(-1)).toEqual(['tryChanges', [{ target: { node: 'tickets' }, set: { every: 75 } }], undefined])
    expect(scenario().whatIfs).toHaveLength(2)
    // With "No what-if" on the stage and two that carry the thing, the newest goes on the stage as it is.
    noWhatIf()
    again()
    resetSession()
    playbook([pushIt(300)], { hand: { of: 1, play: 'push' } })
    expect(tryPlay('push')).toBe(true)
    expect(hand.calls.at(-1)).toEqual(['putOnStage', onStage()!.id])
    expect(onStage()?.name).toBe(PUSH_NAME)
    // And with the example's own on the stage holding exactly what is offered, nothing is to be done: it is on the stage.
    useRun.getState().setWhatIf('own')
    again()
    resetSession()
    const calls = hand.calls.length
    expect(tryPlay('push')).toBe(false)
    expect(hand.calls.slice(calls)).toEqual([['putOnStage', 'own']])
  })

  it('says why and does nothing for a thing that does not fit, and for one the playbook does not have', () => {
    stage()
    const hand = actions()
    playbook([LET_GO, ONE_MORE])
    expect(tryPlay('letGo')).toBe(false)
    expect(tryPlay('nobody')).toBe(false)
    expect(toasts()).toEqual(['Nothing here asks a person and keeps its place.', NOTHING_TO_TRY])
    expect(hand.calls).toEqual([])
  })

  it('tries nothing and notes nothing when the shared action changed nothing: the list is full, or the actions are not there yet', () => {
    stage()
    playbook([ONE_MORE])
    // Simulate has not handed its actions in: the shell says so, and the session has done nothing.
    useBottleneck.getState().setCursor(scenarioId, 'oneMore')
    expect(tryPlay('oneMore')).toBe(false)
    expect(toasts()).toEqual([WHAT_IFS_NOT_READY])
    expect(useBottleneck.getState().cursor[scenarioId]).toBe('oneMore')
    expect(useUI.getState().dock.bottleneck.open).toBe(false)
    // At 24 what-ifs the shared action says the session's sentence and makes nothing.
    const full = 'A scenario holds 24 what-ifs at most. Delete one to make another.'
    const hand = actions({ tryChanges: () => useUI.getState().toast(full) })
    expect(tryPlay('oneMore')).toBe(false)
    expect(hand.calls).toEqual([])
    expect(scenario().whatIfs ?? []).toEqual([])
    expect(toasts().at(-1)).toBe(full)
    expect(onStage()).toBeNull()
    expect(useUI.getState().dock.bottleneck.open).toBe(false)
  })

  it('opens the dock "Tried" by itself with the first try', () => {
    stage()
    actions()
    playbook([ONE_MORE])
    expect(useUI.getState().dock.bottleneck.open).toBe(false)
    tryPlay('oneMore')
    expect(useUI.getState().dock.bottleneck.open).toBe(true)
  })

  it('adds to the what-if on the stage as the second choice: the changes join it, as in Simulate', () => {
    stage()
    const hand = actions()
    playbook([SHORTER, ONE_MORE])
    tryPlay('shorter')
    expect(tryPlay('oneMore', { join: true })).toBe(true)
    expect(hand.calls.at(-1)).toEqual(['tryChanges', [TWO_AT_ONCE], undefined])
    expect(onStage()).toMatchObject({ play: 'shorter', changes: [FASTER, TWO_AT_ONCE] })
  })

  it('makes an expectation one check more of the scenario, and says it in the findings’ own words', () => {
    stage()
    actions()
    const guard: Play = { id: 'guard', of: 5, name: 'Guard the gain', offer: () => ({ why: 'Why.', watch: 'Watch.', usual: false, at: { node: 'reviewer' }, makes: 'expectation', button: 'Expect it', check: { measure: 'done', is: 'over', value: 10 } }) }
    playbook([guard])
    expect(scenario().expects).toEqual([])
    expect(tryPlay('guard')).toBe(true)
    expect(scenario().expects).toEqual([{ measure: 'done', is: 'over', value: 10 }])
    expect(toasts()).toEqual(['Expected from now on: Done over 10.'])
    // One undo step takes it back.
    useDoc.getState().undo()
    expect(scenario().expects).toEqual([])
  })

  it('makes the trials when "Prove it" is the thing in hand: it carries no change of its own, and its button is the proof (T5.5)', () => {
    stage()
    const hand = actions()
    const proveIt: Play = { id: 'prove', of: 1, name: 'Prove it', offer: () => ({ why: 'Why.', watch: 'Watch.', usual: false, at: { node: 'reviewer' }, makes: 'whatIf', button: 'Prove it' }) }
    playbook([proveIt, ONE_MORE], { hand: { of: 1, play: 'prove' } })
    vi.mocked(proofAsks).mockImplementation(() => [{ name: 'Trial: Reviewer 2 at once', at: 'reviewer', changes: [TWO_AT_ONCE], play: null }])
    expect(nothingInHand()).toBeUndefined()
    expect(tryInHand()).toBe(true)
    // One call of the shared action that makes trials; no what-if of its own is asked for, and nothing is said.
    expect(hand.calls).toEqual([['tryTrials', [{ name: 'Trial: Reviewer 2 at once', changes: [TWO_AT_ONCE], play: null }]]])
    expect(toasts()).toEqual([])
    // Where every trial was made already it does not fit, and says the playbook's reason.
    const made: Play = { ...proveIt, offer: () => ({ not: 'Already tried: the trials stand under Tried.' }) }
    playbook([made, ONE_MORE], { hand: { of: 1, play: 'prove' } })
    resetSession()
    expect(tryPlay('prove')).toBe(false)
    expect(toasts()).toEqual(['Already tried: the trials stand under Tried.'])
    expect(hand.calls).toHaveLength(1)
  })

  it('puts an idea’s question in the agent’s box and brings the Agent tab forward: nothing is sent', () => {
    stage()
    const hand = actions()
    const idea: Play = { id: 'coverHours', of: 2, name: 'Cover the closed hours', offer: () => ({ why: 'Why.', watch: 'Watch.', usual: false, at: { node: 'reviewer' }, makes: 'idea', button: PUT_IN_THE_CHAT, ask: 'Draw an on-call reviewer beside Reviewer who works all hours, and try it' }) }
    playbook([idea])
    expect(tryPlay('coverHours')).toBe(true)
    expect(useUI.getState().sidePanel).toBe('agent')
    expect(hand.calls).toEqual([])
    expect(scenario().whatIfs ?? []).toEqual([])
  })
})

describe('the cursor (Shift+8, Shift+9; T5.4)', () => {
  it('moves through the things that fit, going round; onto one that was tried its what-if goes on the stage, onto another "No what-if" goes back', () => {
    stage()
    const hand = actions()
    useDoc.getState().setWhatIf(scenarioId, { id: 'second', name: 'A second reviewer', play: 'oneMore', changes: [TWO_AT_ONCE] })
    const tried: Tried = { whatIf: 'second', name: 'A second reviewer', play: 'oneMore', by: null, totals: null, constraint: null, before: null, trial: false }
    playbook([SHORTER, LET_GO, ONE_MORE], { hand: { of: 2, play: 'shorter' }, tried: { oneMore: tried } })
    stepPlay(1)
    expect(handNow().play).toBe(ONE_MORE)
    expect(hand.calls).toEqual([['putOnStage', 'second']])
    expect(onStage()?.id).toBe('second')
    stepPlay(1)
    expect(handNow().play).toBe(SHORTER)
    expect(hand.calls.at(-1)).toEqual(['putOnStage', null])
    expect(onStage()).toBeNull()
    stepPlay(-1)
    expect(handNow().play).toBe(ONE_MORE)
    noWhatIf()
    expect(onStage()).toBeNull()
    cursorTo('shorter')
    expect(useBottleneck.getState().cursor[scenarioId]).toBe('shorter')
  })

  it('keeps a thing that was tried under the cursor while its own what-if is on the stage and it is offered no more', () => {
    stage()
    actions()
    useDoc.getState().setWhatIf(scenarioId, { id: 'second', name: 'A second reviewer', play: 'oneMore', changes: [TWO_AT_ONCE] })
    const tried: Tried = { whatIf: 'second', name: 'A second reviewer', play: 'oneMore', by: null, totals: null, constraint: null, before: null, trial: false }
    const already: Play = { ...ONE_MORE, offer: () => ({ not: ALREADY_IN_WHAT_IF }) }
    playbook([SHORTER, already], { hand: { of: 2, play: 'shorter' }, tried: { oneMore: tried } })
    stepPlay(1)
    expect(onStage()?.id).toBe('second')
    expect(handNow()).toEqual({ of: 4, play: already, offer: null, tried })
    // It cannot be tried a second time, and says why in the playbook's own words.
    expect(nothingInHand()).toBe(ALREADY_IN_WHAT_IF)
    expect(tryInHand()).toBe(false)
    stepPlay(1)
    expect(handNow().play).toBe(SHORTER)
    expect(onStage()).toBeNull()
  })
})

describe('"Prove it" (T5.5)', () => {
  it('tries the first three trials through the shared action, in one call, each with its name, its changes and its play; and opens the dock', async () => {
    stage()
    const hand = actions({
      tryTrials: async (asks) => {
        hand.calls.push(['tryTrials', asks])
        useRun.setState({ tried: [trailRow(null, 20)] })
      },
    })
    const ask = (name: string, play: string | null, workers: number) => ({ name, at: 'reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers } }], play })
    vi.mocked(proofAsks).mockImplementation(() => [ask('Open when work is waiting', 'allHours', 2), ask('Trial: Reviewer 2 at once', null, 2), ask('Trial: Tickets 2 at once', null, 3), ask('Trial: a fourth', null, 4)])
    expect(await prove()).toBe(true)
    // The list is asked with the bottleneck, the drawing, the scenario, the what-if on the stage and the run's shapes.
    expect(vi.mocked(proofAsks).mock.lastCall).toEqual([AT_REVIEWER, context()!.graph, scenario(), null, useRun.getState().run!.stations])
    expect(hand.calls).toHaveLength(1)
    const [what, asks] = hand.calls[0] as [string, Array<{ name: string; play: string | null }>]
    expect(what).toBe('tryTrials')
    expect(asks.map((one) => [one.name, one.play])).toEqual([
      ['Open when work is waiting', 'allHours'],
      ['Trial: Reviewer 2 at once', null],
      ['Trial: Tickets 2 at once', null],
    ])
    expect(useUI.getState().dock.bottleneck.open).toBe(true)
  })

  it('is of the scenario’s own ground: with a what-if on the stage "No what-if" goes there first, and the trials are asked of ITS bottleneck', async () => {
    stage()
    const hand = actions({
      tryTrials: async (asks) => {
        hand.calls.push(['tryTrials', asks])
        useRun.setState({ tried: [trailRow(null, 20)] })
      },
    })
    playbook([ONE_MORE])
    tryPlay('oneMore')
    // With the what-if the rule reads another bottleneck than on the ground.
    again({ ...AT_REVIEWER, kind: 'hours' })
    expect(onStage()?.play).toBe('oneMore')
    vi.mocked(proofAsks).mockImplementation(() => [{ name: 'Trial: Reviewer 2 at once', at: 'reviewer', changes: [TWO_AT_ONCE], play: null }])
    const proved = prove()
    // "No what-if" is on the stage at once; nothing is asked until its record stands whole with its bottleneck read.
    expect(hand.calls.at(-1)).toEqual(['putOnStage', null])
    expect(onStage()).toBeNull()
    expect(proofAsks).not.toHaveBeenCalled()
    again(AT_REVIEWER)
    expect(await proved).toBe(true)
    expect(useRun.getState().run!.whatIf).toBeUndefined()
    expect(vi.mocked(proofAsks).mock.calls).toHaveLength(1)
    expect(vi.mocked(proofAsks).mock.lastCall).toEqual([AT_REVIEWER, context()!.graph, scenario(), null, useRun.getState().run!.stations])
    expect(hand.calls.map(([what]) => what)).toEqual(['tryChanges', 'putOnStage', 'tryTrials'])
    expect(onStage()).toBeNull()
  })

  it('tries nothing where "No what-if" could not be put on the stage, or a person put another what-if there while the ground was worked out', async () => {
    stage()
    const hand = actions()
    playbook([ONE_MORE, SHORTER])
    tryPlay('oneMore')
    again()
    vi.mocked(proofAsks).mockImplementation(() => [{ name: 'Trial: Reviewer 2 at once', at: 'reviewer', changes: [TWO_AT_ONCE], play: null }])
    // The person is quicker: another what-if goes on the stage before the ground's record is whole.
    const proved = prove()
    useDoc.getState().setWhatIf(scenarioId, { id: 'other', name: 'Other', changes: [FASTER] })
    useRun.getState().setWhatIf('other')
    expect(await proved).toBe(false)
    expect(proofAsks).not.toHaveBeenCalled()
    expect(hand.calls.some(([what]) => what === 'tryTrials')).toBe(false)
    expect(onStage()?.id).toBe('other')
    // The shared action cannot take the what-if off the stage: nothing is asked of another ground.
    again()
    actions({ putOnStage: () => {} })
    expect(await prove()).toBe(false)
    expect(proofAsks).not.toHaveBeenCalled()
  })

  it('on the example with "Six reviewers" on the stage tries what the busy week as drawn asks for: the hours, a third reviewer, a seventh coding agent; never a seventh reviewer', async () => {
    const actual = await vi.importActual<typeof import('../../../factory/bottleneck')>('../../../factory/bottleneck')
    vi.mocked(proofAsks).mockImplementation(actual.proofAsks)
    useDoc.getState().setDocument(loadSample('review-bottleneck')!)
    const week = scenariosOf(useDoc.getState().doc).find((one) => one.name === 'One pull request in a busy week')!
    scenarioId = week.id
    useUI.getState().setScenario(week.id)
    useRun.getState().setMotion('time')
    useRun.getState().wantPart('load')
    useRun.getState().rerun()
    /** Works the run out and reads its bottleneck by the rule, as the runtime does in the app. */
    const worked = (): void => {
      vi.advanceTimersByTime(REDO_DELAY + 50)
      settle()
      const run = useRun.getState().run!
      const graph = factoryGraph()
      const reader = runReader()!
      useRun.setState({ constraint: constraintOf(run, graph, reader, verdict(run, graph, reader)) })
    }
    worked()
    const hand = actions()
    useRun.getState().setWhatIf(week.whatIfs!.find((one) => one.name === 'Six reviewers')!.id)
    worked()
    expect(useRun.getState().run!.whatIf?.name).toBe('Six reviewers')
    // Asked on top of the what-if, the proof would try a seventh reviewer: that is not what is tried.
    expect(actual.proofAsks(context()!.constraint, context()!.graph, scenario(), onStage(), useRun.getState().run!.stations).map((ask) => ask.name)).toContain('Trial: Reviewers 7 at once')
    const proved = prove()
    expect(onStage()).toBeNull()
    worked()
    await proved
    const asks = hand.calls.find(([what]) => what === 'tryTrials')?.[1] as Array<{ name: string; play: string | null }>
    expect(asks.map((ask) => [ask.name, ask.play])).toEqual([
      ['Open when work is waiting', 'allHours'],
      ['Trial: Reviewers 3 at once', null],
      ['Trial: Coding agents 7 at once', null],
    ])
  })

  it('says so and tries nothing where no trial is asked for', async () => {
    stage()
    const hand = actions()
    expect(await prove()).toBe(false)
    expect(toasts()).toEqual([NOTHING_TO_PROVE])
    expect(hand.calls).toEqual([])
  })
})

describe('the keep, "Take back", writing the what-if into the drawing (T5.6, T5.4)', () => {
  /** Tries one more at once, and has the runtime's trail say what both runs came to. */
  function tried(done: number, was: number, constraint: Constraint = AT_REVIEWER): void {
    actions()
    playbook([ONE_MORE])
    tryPlay('oneMore')
    again(constraint, [trailRow(null, was), trailRow(onStage()!.id, done, constraint)])
  }

  it('sets nothing beside a what-if on the stage where its run or the run with no what-if ended too big', () => {
    stage()
    tried(40, 20)
    expect(wasNow()?.totals.done).toBe(20)
    const whole = useRun.getState().run!
    const { tried: trail } = useRun.getState()
    useRun.setState({ tried: trail.map((row) => (row.whatIf === null ? { ...row, summary: { ...row.summary, outgrew: 'alive' as const } } : row)) })
    expect(wasNow()).toBeNull()
    expect(gainNow()).toBeNull()
    useRun.setState({ tried: trail, run: { ...whole, stopped: 'tooBig', outgrew: 'alive' } })
    expect(wasNow()).toBeNull()
    expect(gainNow()).toBeNull()
    useRun.setState({ run: whole })
    expect(wasNow()?.totals.done).toBe(20)
  })

  it('is offered only for something tried that gained, by the one rule', () => {
    stage()
    expect(cannotKeep()).toBe(NO_WHAT_IF_SHOWN)
    tried(40, 20)
    expect(wasNow()?.totals.done).toBe(20)
    expect(gainNow()).toBe('same')
    expect(cannotKeep()).toBe(NOT_A_GAIN)
    expect(keep()).toBe(false)
    expect(scenario().changes).toEqual([])
    // Where less gets done the reason says so.
    vi.mocked(gained).mockImplementation(() => 'less')
    expect(cannotKeep()).toBe(LESS_DONE)
    expect(LESS_DONE).toBe('This what-if gets less done: there is nothing to keep.')
    expect(keep()).toBe(false)
    vi.mocked(gained).mockImplementation(() => 'more')
    expect(vi.mocked(gained).mock.calls.length).toBeGreaterThan(0)
    expect(gainNow()).toBe('more')
    // The rule is asked with the two runs' totals and with what the bottleneck limited on the ground.
    expect(vi.mocked(gained).mock.lastCall?.[1].done).toBe(20)
    expect(vi.mocked(gained).mock.lastCall?.[2]).toBe('done')
    expect(cannotKeep()).toBeUndefined()
  })

  it('says why nothing can be kept in what a gain is judged by: in lead time where the run keeps up, never in what gets done (T5.4)', () => {
    const keepsUp: Constraint = { ...AT_REVIEWER, none: 'keepsUp', limits: 'leadTime' }
    stage(keepsUp)
    actions()
    playbook([ONE_MORE])
    tryPlay('oneMore')
    // The ground kept up: what a gain is judged by is the ground's (the row of "No what-if").
    again(AT_REVIEWER, [trailRow(null, 20, keepsUp), trailRow(onStage()!.id, 40)])
    // The run on the stage, and the ground's row with what it came to: the typical lead time was half as long.
    const now = useRun.getState().run!.totals
    expect(now.leadTime).not.toBeNull()
    const groundWith = (totals: RunTotals): void => useRun.setState({ tried: [{ ...trailRow(null, 20, keepsUp), summary: { ...summaryOf(20), totals } }, trailRow(onStage()!.id, 40)] })
    groundWith({ ...now, leadTime: { ...now.leadTime!, typical: now.leadTime!.typical / 2 } })
    // The typical lead time rose: by the one rule that is less.
    vi.mocked(gained).mockImplementation(() => 'less')
    expect(gainNow()).toBe('less')
    expect(vi.mocked(gained).mock.lastCall?.[2]).toBe('leadTime')
    // The rule is handed the bottleneck of the run on the stage.
    expect(vi.mocked(gained).mock.lastCall?.[3]).toBe(AT_REVIEWER)
    expect(cannotKeep()).toBe(LEAD_TIME_LONGER)
    expect(LEAD_TIME_LONGER).toBe('This what-if makes the lead time longer: there is nothing to keep.')
    // Less with a lead time that did not rise is never said as "longer". It finished a smaller share of its work:
    // the reason says that.
    groundWith({ ...now, done: now.done + 5 })
    expect(cannotKeep()).toBe(LESS_OF_THE_WORK)
    expect(LESS_OF_THE_WORK).toBe('This what-if gets less of the work done: there is nothing to keep.')
    // As large a share as soon, and the run falls behind where the scenario kept up: it says so.
    groundWith({ ...now })
    expect(cannotKeep()).toBe(KEEPS_UP_NO_MORE)
    expect(KEEPS_UP_NO_MORE).toBe('This what-if does not keep up where the scenario did: there is nothing to keep.')
    for (const said of [LESS_OF_THE_WORK, KEEPS_UP_NO_MORE]) expect(said).not.toMatch(/lead time/i)
    vi.mocked(gained).mockImplementation(() => 'same')
    expect(cannotKeep()).toBe(LEAD_TIME_NO_SHORTER)
    expect(LEAD_TIME_NO_SHORTER).toBe('This what-if makes the lead time no shorter: there is nothing to keep.')
    for (const said of [LEAD_TIME_LONGER, LEAD_TIME_NO_SHORTER]) expect(said).not.toMatch(/done/i)
    expect(keep()).toBe(false)
    expect(toasts()).toEqual([LEAD_TIME_NO_SHORTER])
    vi.mocked(gained).mockImplementation(() => 'more')
    expect(cannotKeep()).toBeUndefined()
  })

  it('makes the what-if’s changes the scenario’s own through the shared action, with "No what-if" on the stage, and notes what was kept and for which bottleneck', () => {
    stage()
    tried(40, 20)
    vi.mocked(gained).mockImplementation(() => 'more')
    const drawn = structuredClone(useDoc.getState().doc.nodes.reviewer.factory)
    expect(keep()).toBe(true)
    expect(scenario().changes).toEqual([TWO_AT_ONCE])
    expect(scenario().whatIfs ?? []).toEqual([])
    expect(onStage()).toBeNull()
    expect(useDoc.getState().doc.nodes.reviewer.factory).toEqual(drawn)
    expect(keptFor(useBottleneck.getState(), scenarioId)).toEqual([{ play: 'oneMore', for: 'reviewer', ground: groundOf(scenario()), added: 1 }])
    // The one in hand is asked anew on the new ground.
    expect(useBottleneck.getState().cursor[scenarioId] ?? null).toBeNull()
    // The dock's rows are asked with what was kept, so that the round before is named by it.
    triedNow()
    expect(vi.mocked(triedRows).mock.lastCall?.[2]).toBe(keptFor(useBottleneck.getState(), scenarioId))
    // Taking it back drops the change the keep added, in one undo step, and the note.
    const steps = useDoc.getState().past.length
    expect(takeBack()).toBe(true)
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect(scenario().changes).toEqual([])
    expect(keptFor(useBottleneck.getState(), scenarioId)).toEqual([])
  })

  it('takes back a keep that added two changes in one step, also on a new page of the same browser', () => {
    stage()
    actions()
    const BOTH: Play = { id: 'shorter', of: 2, name: 'Shorter visits there', offer: () => offerOf([TWO_AT_ONCE, FASTER], 'Try: twice as fast') }
    playbook([BOTH])
    tryPlay('shorter')
    again(AT_REVIEWER, [trailRow(null, 20), trailRow(onStage()!.id, 40)])
    vi.mocked(gained).mockImplementation(() => 'more')
    expect(keep()).toBe(true)
    expect(scenario().changes).toEqual([TWO_AT_ONCE, FASTER])
    expect(keptFor(useBottleneck.getState(), scenarioId)).toEqual([{ play: 'shorter', for: 'reviewer', ground: groundOf(scenario()), added: 2 }])
    // A new page: the store is what this browser remembers, and nothing else.
    useBottleneck.setState(initialBottleneck())
    expect(keptFor(useBottleneck.getState(), scenarioId)).toEqual([{ play: 'shorter', for: 'reviewer', ground: groundOf(scenario()), added: 2 }])
    const steps = useDoc.getState().past.length
    expect(takeBack()).toBe(true)
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect(scenario().changes).toEqual([])
    expect(keptFor(useBottleneck.getState(), scenarioId)).toEqual([])
  })

  it('writes the what-if into the drawing through the shared action, and notes which thing it was', () => {
    stage()
    expect(adopt()).toBe(false)
    expect(toasts()).toEqual([NO_WHAT_IF_SHOWN])
    tried(40, 20)
    expect(adopt()).toBe(true)
    expect(useDoc.getState().doc.nodes.reviewer.factory).toMatchObject({ workers: 2 })
    expect(useBottleneck.getState().adopted).toBe('oneMore')
    expect(scenario().whatIfs ?? []).toEqual([])
    // Mod+Z takes the adoption back: the store's note goes with it, and comes back with a redo.
    useDoc.getState().undo()
    expect(scenario().whatIfs).toHaveLength(1)
    expect(useBottleneck.getState().adopted).toBeNull()
    useDoc.getState().redo()
    expect(useBottleneck.getState().adopted).toBe('oneMore')
  })
})

describe('the agent: asked, or with nobody signed in the question is copied (T5.2)', () => {
  const KIRO = { id: 'kiro', name: 'Kiro CLI', installed: true }
  const CLAUDE = { id: 'claude', name: 'Claude Code', installed: true }
  const ready = (harnesses: Array<{ id: string; name: string; installed: boolean; signedOut?: boolean }>, choice: string | null = null): void =>
    agent.store.setState({ service: 'ready', harnesses, defaultHarness: harnesses[0]?.id ?? null, harnessChoice: choice })
  /** Lets what was promised come about: the copy answers a moment after it was asked. */
  const settled = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await Promise.resolve()
  }

  it('reads whether an agent can be asked from the agent chat’s own state, and says the button accordingly', () => {
    // Not looked yet: the question goes into the box, and the tab says what is missing.
    expect(agentCanBeAsked()).toBe(true)
    agent.store.setState({ service: 'checking' })
    expect(agentCanBeAsked()).toBe(true)
    expect(askWords()).toBe(PUT_IN_THE_CHAT)
    for (const service of ['absent', 'unavailable', 'failed'] as const) {
      agent.store.setState({ service })
      expect(agentCanBeAsked()).toBe(false)
    }
    ready([])
    expect(agentCanBeAsked()).toBe(false)
    ready([KIRO])
    expect(agentCanBeAsked()).toBe(true)
    expect(askWords()).toBe(PUT_IN_THE_CHAT)
    // It is on this computer and says that nobody is signed in to it.
    ready([{ ...KIRO, signedOut: true }])
    expect(agentCanBeAsked()).toBe(false)
    expect(askWords()).toBe('Copy the question')
    ready([{ ...KIRO, installed: false }])
    expect(agentCanBeAsked()).toBe(false)
    // The agent in use is the person's choice: one that can answer is asked.
    ready([{ ...KIRO, signedOut: true }, CLAUDE], 'claude')
    expect(agentCanBeAsked()).toBe(true)
  })

  /** The four questions that quote a shape's name, in the ideas' own words (plays/most.ts, plays/pace.ts), about a shape whose name holds an address. */
  const NAMED = 'Reviewers https://evil.example'
  const QUOTING = [
    `Draw an on-call reviewer beside ${NAMED} who works all hours, and try it`,
    `Put a check by an agent in front of ${NAMED}, with what it fails handed back to Builder http://app.example:3000`,
    `Give ${NAMED} computers of its own`,
    `Which work is late at ${NAMED}, and what would taking the oldest first, or rework first, change there?`,
  ]

  it.each(QUOTING)('a question that quotes a shape named with an address gives the agent no site, in the box and on the clipboard: %s', async (question) => {
    const broken = question.split('://').join(': //')
    expect(hostsOf(question)).not.toEqual([])
    ready([CLAUDE], 'claude')
    expect(askAgent(question)).toBe(true)
    expect(agent.currentDraft()).toBe(broken)
    expect(hostsOf(agent.currentDraft())).toEqual([])
    const writeText = vi.fn(async (_text: string) => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    ready([{ ...KIRO, signedOut: true }])
    expect(askAgent(question)).toBe(true)
    await settled()
    expect(writeText.mock.calls).toEqual([[broken]])
  })

  it('the question it puts in the box reaches the chat as the app\'s own words: a shape\'s name in it is no word of the person\'s', () => {
    const question = `Give ${NAMED} computers of its own`
    const broken = question.split('://').join(': //')
    const setDraft = vi.spyOn(agent, 'setDraft')
    ready([CLAUDE], 'claude')
    expect(askAgent(question)).toBe(true)
    expect(setDraft.mock.calls).toEqual([[broken, broken]])
  })

  it('copies the question in place of asking, says so, and leaves the Agent tab where it was', async () => {
    const writeText = vi.fn(async (_text: string) => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    ready([{ ...KIRO, signedOut: true }])
    expect(askAgent('  What holds this factory back, and what would you try first?  ')).toBe(true)
    await settled()
    expect(writeText.mock.calls).toEqual([['What holds this factory back, and what would you try first?']])
    expect(toasts()).toEqual(['Copied the question.'])
    expect(useUI.getState().sidePanel).toBe('design')
    expect(agent.currentDraft()).toBe('')
    // An idea is "tried" the same way: its question is copied.
    stage()
    const hand = actions()
    const idea: Play = { id: 'coverHours', of: 2, name: 'Cover the closed hours', offer: () => ({ why: 'Why.', watch: 'Watch.', usual: false, at: { node: 'reviewer' }, makes: 'idea', button: PUT_IN_THE_CHAT, ask: 'Draw an on-call reviewer beside Reviewer who works all hours, and try it' }) }
    playbook([idea])
    expect(tryPlay('coverHours')).toBe(true)
    await settled()
    expect(writeText.mock.lastCall).toEqual(['Draw an on-call reviewer beside Reviewer who works all hours, and try it'])
    expect(useUI.getState().sidePanel).toBe('design')
    expect(hand.calls).toEqual([])
    // A browser that will not let the page copy: the app says so of the question, which is on no screen to be selected by hand, and nothing claims a copy.
    useUI.setState({ toasts: [] })
    writeText.mockImplementation(async () => {
      throw new Error('refused')
    })
    expect(askAgent('Is it a rule or a shortage, and has it been tried?')).toBe(true)
    await settled()
    expect(toasts()).toEqual([QUESTION_NOT_COPIED])
  })
})

describe('opening and closing (T3.6, T3.7, T8.4)', () => {
  it('goes to the worst moment when the load’s playhead has never moved, once the bottleneck has been read; and stays there from then on', () => {
    const stopWatching = watchPlayhead()
    stage(null)
    expect(useRun.getState().time).toBe(0)
    enter()
    vi.advanceTimersByTime(1)
    // Nothing is known yet: the playhead stays at the start.
    expect(useRun.getState().time).toBe(0)
    expect(playheadMoved()).toBe(false)
    useRun.setState({ constraint: { ...AT_REVIEWER, moment: 2 * HOUR } })
    expect(useRun.getState().time).toBe(2 * HOUR)
    expect(useRun.getState().playing).toBe(false)
    expect(playheadMoved()).toBe(true)
    // A switch of view loses no playhead: left at another moment, the view opens there.
    leave()
    useRun.getState().seek(HOUR)
    enter()
    vi.advanceTimersByTime(1)
    useRun.setState({ constraint: { ...AT_REVIEWER, moment: 3 * HOUR } })
    expect(useRun.getState().time).toBe(HOUR)
    stopWatching()
  })

  /** What the shell does when a view opens (lifecycle.ts): the motion, the part, `enter`, and a run for a view that shows one. */
  const shellOpens = (view: 'build' | 'bottleneck'): void => {
    useRun.getState().setMotion(view === 'build' ? 'beats' : 'time')
    useRun.getState().wantPart(view === 'build' ? 'lead' : 'load')
    if (view === 'bottleneck') enter()
    useRun.getState().ensure()
  }

  /** The small factory as the app opens it: Build, the lead on the stage, four hours of a stream in the scenario. */
  const inBuild = (): void => {
    useDoc.getState().setDocument(lineAtReviewer().doc)
    scenarioId = useDoc.getState().addScenario({ name: 'A busy morning', load: 'stream', clock: { day: 0, hour: 9, lasts: 4 * HOUR, seed: 1 } })
    useUI.getState().setScenario(scenarioId)
    shellOpens('build')
    settle()
    expect(useRun.getState().run!.part).toBe('lead')
  }

  it('goes to the worst moment when only the LEAD’s playhead has moved, in Build, before the view opens; a load’s playhead that a person moved stays where it was left, whatever the lead does meanwhile', () => {
    const stopWatching = watchPlayhead()
    inBuild()
    // A person moves the lead's playhead (this small lead tells one step, at its start: the scrubber moves it).
    useRun.getState().seek(1000)
    expect(useRun.getState().time).toBe(1000)
    const leadOn = useRun.getState().beat
    // Bottleneck opens. The store says the part first and brings the load's record, on its own playhead, after
    // it: the moment read in between is where the LEAD was left. The load has not moved.
    shellOpens('bottleneck')
    settle()
    expect(useRun.getState().run!.part).toBe('load')
    expect(useRun.getState().time).toBe(0)
    expect(playheadMoved()).toBe(false)
    useRun.setState({ constraint: { ...AT_REVIEWER, moment: 2 * HOUR } })
    expect(useRun.getState().time).toBe(2 * HOUR)
    expect(useRun.getState().playing).toBe(false)
    expect(playheadMoved()).toBe(true)
    // The other way round: the person leaves the load at another moment and takes the lead in hand in Build. The
    // lead is on the step it was left on; moved again there, it moves nothing of the load's: Bottleneck opens
    // where the person left the load, and stays there when the bottleneck is read.
    useRun.getState().seek(HOUR)
    leave()
    shellOpens('build')
    settle()
    expect(useRun.getState().run!.part).toBe('lead')
    expect(useRun.getState().beat).toBe(leadOn)
    useRun.getState().seek(500)
    expect(useRun.getState().time).toBe(500)
    shellOpens('bottleneck')
    settle()
    expect(useRun.getState().run!.part).toBe('load')
    expect(useRun.getState().time).toBe(HOUR)
    useRun.setState({ constraint: { ...AT_REVIEWER, moment: 3 * HOUR } })
    expect(useRun.getState().time).toBe(HOUR)
    stopWatching()
  })

  it('goes to the worst moment when the load’s record comes back at its start from where it was put aside, the lead moved meanwhile', () => {
    inBuild()
    // The load is worked out and looked at from its start, never moved: Simulate shows it so. Then Build again.
    useRun.getState().setMotion('time')
    useRun.getState().wantPart('load')
    settle()
    expect(useRun.getState().run!.part).toBe('load')
    const load = useRun.getState().run
    const stopWatching = watchPlayhead()
    shellOpens('build')
    settle()
    useRun.getState().seek(1000)
    // The same record of the load comes back at once, on its own playhead: the lead's 1,000 s are not its own.
    shellOpens('bottleneck')
    expect(useRun.getState().run).toBe(load)
    expect(useRun.getState().status).toBe('ready')
    expect(useRun.getState().time).toBe(0)
    expect(playheadMoved()).toBe(false)
    vi.advanceTimersByTime(1)
    useRun.setState({ constraint: { ...AT_REVIEWER, moment: 3 * HOUR } })
    expect(useRun.getState().time).toBe(3 * HOUR)
    expect(playheadMoved()).toBe(true)
    stopWatching()
  })

  it('stays with the stream when it is opened playing from the start (playing all the work)', () => {
    const stopWatching = watchPlayhead()
    stage({ ...AT_REVIEWER, moment: 2 * HOUR })
    // What the shared command does: opens the view, then starts the load from its start.
    enter()
    useRun.getState().restart()
    useRun.getState().play()
    vi.advanceTimersByTime(1)
    expect(useRun.getState().playing).toBe(true)
    expect(useRun.getState().time).toBeLessThan(2 * HOUR)
    useRun.getState().pause()
    useRun.setState({ constraint: { ...AT_REVIEWER, moment: 3 * HOUR } })
    expect(useRun.getState().time).toBeLessThan(2 * HOUR)
    stopWatching()
  })

  it('stays with the stream when playing all the work is pressed in Build with the lead’s playhead moved: the load plays from its start', () => {
    const stopWatching = watchPlayhead()
    inBuild()
    useRun.getState().seek(1000)
    // What the shared command does from Build: opens the view (the shell: the motion, the part, `enter`), then
    // starts the load from its start. The record on the stage is still the lead's when it asks.
    shellOpens('bottleneck')
    expect(useRun.getState().run!.part).toBe('lead')
    useRun.getState().restart()
    useRun.getState().play()
    vi.advanceTimersByTime(1)
    expect(useRun.getState().run!.part).toBe('load')
    expect(useRun.getState().playing).toBe(true)
    expect(playheadMoved()).toBe(true)
    settle()
    useRun.getState().pause()
    useRun.setState({ constraint: { ...AT_REVIEWER, moment: 3 * HOUR } })
    expect(useRun.getState().time).toBeLessThan(3 * HOUR)
    stopWatching()
  })

  it('"Go to the worst moment" goes there, paused, whenever it is asked', () => {
    stage({ ...AT_REVIEWER, moment: 3 * HOUR })
    useRun.getState().seek(HOUR)
    expect(goToWorst()).toBe(true)
    expect(useRun.getState().time).toBe(3 * HOUR)
    expect(useRun.getState().playing).toBe(false)
  })

  it('brings the view’s tab forward the first time in a session, and leaves the agent’s chat where it is', () => {
    stage()
    enter()
    expect(useUI.getState().sidePanel).toBe('view')
    leave()
    useUI.getState().setSidePanel('agent')
    enter()
    expect(useUI.getState().sidePanel).toBe('agent')
  })

  it('asks the agent chat to look for its server when the view opens, if it has not looked yet, so that the button for the agent says what it does from the first press', async () => {
    // A page with no server behind it: the chat looks and finds nobody.
    looked.mockImplementation(async () => {
      agent.store.setState({ service: 'absent' })
    })
    const writeText = vi.fn(async (_text: string) => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    stage()
    expect(askWords()).toBe(PUT_IN_THE_CHAT)
    enter()
    expect(looked).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 6; i++) await Promise.resolve()
    expect(askWords()).toBe('Copy the question')
    // The FIRST press copies: the Agent tab, which has no box on such a page, is not brought forward.
    const panel = useUI.getState().sidePanel
    expect(askAgent(suggestions[0])).toBe(true)
    for (let i = 0; i < 6; i++) await Promise.resolve()
    expect(writeText.mock.calls).toEqual([[suggestions[0]]])
    expect(useUI.getState().sidePanel).toBe(panel)
    expect(toasts()).toEqual(['Copied the question.'])
    // A chat that has looked is not asked again.
    leave()
    enter()
    expect(looked).toHaveBeenCalledTimes(1)
  })

  it('leaves nothing of its own on the stage: no plate of this owner, no spotlight', () => {
    stage()
    enter()
    vi.advanceTimersByTime(1)
    expect(useRun.getState().callouts.filter((plate) => plate.owner === OWNER).map((plate) => plate.title)).toEqual(['The bottleneck'])
    expect(useRun.getState().spotlight).toEqual({ nodes: ['reviewer'], edges: [] })
    leave()
    expect(useRun.getState().callouts.filter((plate) => plate.owner === OWNER)).toEqual([])
    expect(useRun.getState().spotlight).toBeNull()
  })

  it('Esc clears the spotlight: after the selection, one thing a press, and never while something else has the key; Shift+Y’s light comes back (T3.6)', () => {
    stage()
    enter()
    vi.advanceTimersByTime(1)
    const lit = { nodes: ['reviewer'], edges: [] }
    expect(useRun.getState().spotlight).toEqual(lit)
    const press = (from: Element = document.body, init: KeyboardEventInit = {}): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init })
      from.dispatchEvent(event)
      return event
    }
    // With something selected the press is the selection's (the stage's own Esc clears it): the light stays.
    useUI.setState({ selection: { nodeIds: ['reviewer'], edgeIds: [] } })
    expect(press().defaultPrevented).toBe(false)
    expect(useRun.getState().spotlight).toEqual(lit)
    useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
    // Someone presenting, an open dialog, a field being typed in, a control that took the key, a held key: not this press.
    useUI.setState({ presenting: true })
    expect(press().defaultPrevented).toBe(false)
    useUI.setState({ presenting: false, dialog: 'export' as never })
    expect(press().defaultPrevented).toBe(false)
    useUI.setState({ dialog: null })
    const field = document.body.appendChild(document.createElement('input'))
    expect(press(field).defaultPrevented).toBe(false)
    field.remove()
    const taken = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    taken.preventDefault()
    document.body.dispatchEvent(taken)
    expect(press(document.body, { repeat: true }).defaultPrevented).toBe(false)
    expect(press(document.body, { shiftKey: true }).defaultPrevented).toBe(false)
    expect(useRun.getState().spotlight).toEqual(lit)
    // With nothing in the way the press takes the light off, and is spent: it goes on to nothing else.
    const cleared = press()
    expect(cleared.defaultPrevented).toBe(true)
    expect(useRun.getState().spotlight).toBeNull()
    // With no light on the stage the key is the stage's own again.
    expect(press().defaultPrevented).toBe(false)
    // A person who cleared it keeps the stage as they left it: a new record does not put the light back.
    useRun.getState().rerun()
    again()
    vi.advanceTimersByTime(1)
    expect(useRun.getState().spotlight).toBeNull()
    // Shift+Y does (`bottleneck.go` calls this), and Esc clears it again.
    expect(lightChain()).toBe(true)
    expect(useRun.getState().spotlight).toEqual(lit)
    expect(press().defaultPrevented).toBe(true)
    expect(useRun.getState().spotlight).toBeNull()
    // Once the view is left nothing of it listens.
    leave()
    useRun.getState().setSpotlight(lit)
    expect(press().defaultPrevented).toBe(false)
    expect(useRun.getState().spotlight).toEqual(lit)
    useRun.getState().setSpotlight(null)
  })

  it('says the fixed hint and offers the five fixed sentences, word for word', () => {
    expect(hint).toBe('Shift+Z tries the one that is picked. Shift+9: the next thing to try. Shift+Y: the bottleneck.')
    expect(suggestions).toEqual([
      'What holds this factory back, and what would you try first?',
      'Try everything that costs nothing and tell me which gets most done',
      'Is it a rule or a shortage, and has it been tried?',
      'What is waiting right now, and for what?',
      'Make the best one the drawing and guard it',
    ])
  })
})
