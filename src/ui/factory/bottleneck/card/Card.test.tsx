// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { openScenario, REDO_DELAY, useRun } from '../../../../factory'
import { inHand, playsFor, sayAfter, saySure } from '../../../../factory/bottleneck'
import type { Offer, Play } from '../../../../factory/bottleneck'
import { PUT_IN_THE_CHAT } from '../../../../factory/bottleneck/plays/most'
import { AT_REVIEWER } from '../../../../factory/bottleneck/testkit'
import { readRun } from '../../../../factory/engine'
import { HOUR } from '../../../../factory/engine/testkit'
import { verdict, verdictText } from '../../../../factory/simulate'
import { heldLongest, sayConstraint, sayHeld } from '../../../../factory/waits'
import type { Constraint, Wait } from '../../../../factory/waits'
import { lineAtReviewer } from '../../../../factory/waits/testkit'
import type { ID } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { startStoreSync } from '../../../../store/sync'
import { useUI } from '../../../../store/uiStore'
import { agent } from '../../../agent/agent'
import { loadSaid } from '../../scenarios'
import { RUN_AGAIN_SHORT } from '../../shellWords'
import { registerWhatIfActions } from '../../whatIfActions'
import type { WhatIfActions } from '../../whatIfActions'
import { resetSession } from '../session'
import { initialBottleneck, useBottleneck } from '../store'
import { Card } from './Card'

/*
 * The Bottleneck view's card as a person finds it (ai-factory-toc.md, T3.3), drawn on the real stores with a
 * record the product's engine makes: its nine parts in Simulate's order, and its other states. What the rows and
 * the sentences are made of is `model.test.ts`; what a press does is `../session.test.ts`. The playbook's and
 * the sentences' writers are watched and made to answer, so that the card's own part is what is held.
 */

vi.mock('../../../../factory/bottleneck', async (original) => {
  const actual = await original<typeof import('../../../../factory/bottleneck')>()
  return { ...actual, playsFor: vi.fn(actual.playsFor), inHand: vi.fn(actual.inHand), sayAfter: vi.fn(actual.sayAfter), saySure: vi.fn(actual.saySure) }
})
vi.mock('../../../../factory/waits', async (original) => {
  const actual = await original<typeof import('../../../../factory/waits')>()
  return { ...actual, sayConstraint: vi.fn(actual.sayConstraint), heldLongest: vi.fn(actual.heldLongest), sayHeld: vi.fn(actual.sayHeld) }
})

const initialRun = useRun.getState()
let host: HTMLDivElement
let root: Root
let stopSync: () => void
let takeBack: (() => void) | null = null
let scenarioId: ID

const words = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
const part = (name: string): HTMLElement | null => host.querySelector(`[data-part="${name}"]`)
const parts = (): string[] => [...host.querySelectorAll('[data-part]')].map((el) => el.getAttribute('data-part') ?? '')
const card = (): HTMLElement | null => host.querySelector('[data-testid="bottleneck-card"]')

function settle(): void {
  for (let i = 0; i < 400 && useRun.getState().status !== 'ready'; i++) act(() => void vi.advanceTimersByTime(REDO_DELAY + 50))
  expect(useRun.getState().status).toBe('ready')
}

/** Puts the small factory on the stage with a scenario of its own in hand and its run worked out. */
function stage(load: 'stream' | 'one', constraint: Constraint | null = AT_REVIEWER): void {
  act(() => {
    useDoc.getState().setDocument(lineAtReviewer().doc)
    scenarioId = useDoc.getState().addScenario({ name: 'A busy morning', load, clock: { day: 0, hour: 9, lasts: 4 * HOUR, seed: 1 } })
    useUI.getState().setScenario(scenarioId)
    useRun.getState().setMotion('time')
    useRun.getState().wantPart('load')
    useRun.getState().rerun()
  })
  settle()
  act(() => useRun.setState({ constraint }))
}

const OFFER: Offer = { why: 'Why.', watch: 'Watch.', usual: false, at: { node: 'reviewer' }, makes: 'whatIf', button: 'Try: one more at once', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }
const ONE_MORE: Play = { id: 'oneMore', of: 4, name: 'One more at once', offer: () => OFFER }

beforeAll(() => {
  // React is told that this is a test: what `act` wraps is drawn before it returns.
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  stopSync = startStoreSync()
})
afterAll(() => {
  stopSync()
})

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  useUI.setState((state) => ({ appMode: 'factory', factoryView: 'bottleneck', scenarioId: null, exporting: false, sidePanel: 'view', selection: { nodeIds: [], edgeIds: [] }, toasts: [], dock: { ...state.dock, bottleneck: { open: false, height: 200 } } }))
  useRun.setState(initialRun, true)
  useBottleneck.setState(initialBottleneck())
  agent.store.setState({ service: 'unknown', harnesses: [], defaultHarness: null, harnessChoice: null })
  resetSession()
  vi.mocked(playsFor).mockReset().mockImplementation(() => [])
  vi.mocked(inHand).mockReset().mockImplementation(() => ({ of: 1, play: null }))
  vi.mocked(sayAfter).mockReset().mockImplementation(() => '')
  vi.mocked(saySure).mockReset().mockImplementation(() => '')
  vi.mocked(sayConstraint).mockReset().mockImplementation(() => '')
  vi.mocked(heldLongest).mockReset().mockImplementation(() => [])
  vi.mocked(sayHeld).mockReset().mockImplementation(() => '')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  takeBack?.()
  takeBack = null
  vi.useRealTimers()
})

describe('the card of a load', () => {
  it('has its nine parts in Simulate’s order: the scenario, the load, the what-if, the verdict word for word, the bottleneck, the five, the thing in hand, the rows, the model', () => {
    stage('stream')
    vi.mocked(sayConstraint).mockImplementation(() => 'The bottleneck is Reviewer: too few at once.')
    vi.mocked(saySure).mockImplementation(() => 'Not tried yet.')
    vi.mocked(playsFor).mockImplementation(() => [{ play: ONE_MORE, offer: OFFER, not: null, tried: null }])
    vi.mocked(inHand).mockImplementation(() => ({ of: 4, play: 'oneMore' }))
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('whole')
    expect(parts()).toEqual(['scenario', 'load', 'whatIf', 'verdict', 'bottleneck', 'five', 'hand', 'ask', 'rows', 'model'])
    expect(words(part('scenario'))).toBe('A busy morningwhole run')
    // The load in the window's one writer's words, with a capital: the model's "stream" is a script's word.
    const said = loadSaid(useDoc.getState().doc, openScenario())
    expect(words(part('load'))).toBe(`${said.charAt(0).toUpperCase()}${said.slice(1)}`)
    expect(words(part('load'))).toMatch(/^Work keeps arriving for 4 /)
    expect(words(part('whatIf'))).toBe('No what-if')
    // Simulate's sentence, word for word: the one writer's.
    const { graph } = lineAtReviewer()
    const run = useRun.getState().run!
    expect(words(part('verdict'))).toBe(verdictText(verdict(run, graph, readRun(run, graph))))
    expect(words(part('verdict'))).toMatch(/^Falls behind at Reviewer: /)
    expect([...part('bottleneck')!.querySelectorAll('p')].map(words)).toEqual(['The bottleneck is Reviewer: too few at once.', 'Not tried yet.'])
    expect(words(part('five'))).toBe('123454 of 5: Add to itWhat would more of it get done?')
    expect(part('five')!.querySelector('[aria-current="step"]')?.textContent).toBe('4')
    expect(words(part('hand')?.querySelector('.bn-card-handname'))).toBe('One more at once')
    expect(words(part('hand')?.querySelector('.bn-card-try'))).toBe('Try: one more at once')
    expect(words(part('ask'))).toBe(PUT_IN_THE_CHAT)
    expect([...part('rows')!.querySelectorAll('[data-row]')].map((el) => el.getAttribute('data-row'))).toEqual(['done', 'open', 'cost'])
    expect(words(part('model'))).toBe('A model, not a forecast. Run 1.Run again')
  })

  it('reads "Copy the question" in place of the question for the chat from the moment the agent chat says that nobody is signed in (T5.2)', () => {
    stage('stream')
    act(() => root.render(<Card />))
    expect(words(part('ask'))).toBe(PUT_IN_THE_CHAT)
    act(() => agent.store.setState({ service: 'ready', harnesses: [{ id: 'kiro', name: 'Kiro CLI', installed: true, signedOut: true }], defaultHarness: 'kiro', harnessChoice: null }))
    expect(words(part('ask'))).toBe('Copy the question')
    // Somebody signed in: it asks again.
    act(() => agent.store.setState({ harnesses: [{ id: 'kiro', name: 'Kiro CLI', installed: true }] }))
    expect(words(part('ask'))).toBe(PUT_IN_THE_CHAT)
  })

  it('says nothing of the bottleneck until it was read, has "1 of 5: Find it" in hand, and no button to try', () => {
    stage('stream', null)
    act(() => root.render(<Card />))
    expect(part('bottleneck')).toBeNull()
    expect(words(part('five'))).toBe('123451 of 5: Find itWhat holds the factory back?')
    expect(part('hand')?.querySelector('.bn-card-try')).toBeNull()
    expect(words(part('ask'))).toBe(PUT_IN_THE_CHAT)
  })

  it('tries the thing in hand with its one button, through the shared action; a number of the five asks the tab for its heading; "Less" folds it to its first row', () => {
    stage('stream')
    const calls: unknown[][] = []
    const hand = { tryChanges: (...args: unknown[]) => void calls.push(args) } as unknown as WhatIfActions
    takeBack = registerWhatIfActions(hand)
    vi.mocked(playsFor).mockImplementation(() => [{ play: ONE_MORE, offer: OFFER, not: null, tried: null }])
    vi.mocked(inHand).mockImplementation(() => ({ of: 4, play: 'oneMore' }))
    act(() => root.render(<Card />))
    act(() => host.querySelector<HTMLElement>('.bn-card-try')?.click())
    expect(calls).toEqual([[OFFER.changes, { name: 'One more at once', play: 'oneMore', alone: true }]])
    act(() => host.querySelector<HTMLElement>('[data-of="3"]')?.click())
    expect(useBottleneck.getState().asked).toEqual({ of: 3, tick: 1 })
    act(() => host.querySelector<HTMLElement>('.bn-card-more')?.click())
    expect(card()?.dataset.form).toBe('short')
    // The short form: the scenario, the what-if, the verdict, the bottleneck when it says something, the thing in hand,
    // Done, and the model's line, which is always there (T3.3, part 9): on the fold's line, before "More".
    expect(parts()).toEqual(['scenario', 'whatIf', 'verdict', 'hand', 'ask', 'rows', 'model'])
    expect(words(part('model'))).toBe('A model, not a forecast. Run 1.Run againMore')
    expect(part('model')?.classList.contains('bn-card-fold')).toBe(true)
    expect([...host.querySelectorAll('[data-row]')].map((el) => el.getAttribute('data-row'))).toEqual(['done'])
    expect(useBottleneck.getState().cardFolded).toBe(true)
    act(() => host.querySelector<HTMLElement>('.bn-card-more')?.click())
    expect(card()?.dataset.form).toBe('whole')
    expect(parts()).toContain('five')
  })
})

describe('part 8: a row with "was" (T3.3: "was" and its triangle as 10.3)', () => {
  it('draws "was" right after the number it is the other run’s, before what says more about the row: never as what the expectation was', () => {
    stage('stream')
    const every = useDoc.getState().doc.nodes.tickets.factory?.every as number
    act(() => {
      useDoc.getState().updateScenario(scenarioId, (draft) => {
        draft.expects = [{ measure: 'done', is: 'over', value: 200 }]
      })
      useDoc.getState().setWhatIf(scenarioId, { id: 'twice', name: 'Twice the tickets', changes: [{ target: { node: 'tickets' }, set: { every: every / 2 } }] })
      useRun.getState().setWhatIf('twice')
    })
    act(() => void vi.advanceTimersByTime(REDO_DELAY + 50))
    settle()
    act(() => useRun.setState({ constraint: AT_REVIEWER }))
    act(() => root.render(<Card />))
    const done = host.querySelector('[data-row="done"] .bn-card-value')
    // "8 of 97 was 8, 2 an hour, expected over 200": the number, "was" with the other run's, then the rest.
    expect(words(done)).toMatch(/^[\d,]+ of [\d,]+ was [\d,]+[▲▼]?, .*expected over 200$/)
    expect(words(done).indexOf(' was ')).toBeLessThan(words(done).indexOf('expected'))
    // Cost likewise: what one costs, what it was, then the whole.
    expect(words(host.querySelector('[data-row="cost"] .bn-card-value'))).toMatch(/ each was [^,]+, /)
    // The short form keeps the number and "was".
    act(() => host.querySelector<HTMLElement>('.bn-card-more')?.click())
    expect(card()?.dataset.form).toBe('short')
    expect(words(host.querySelector('[data-row="done"] .bn-card-value'))).toMatch(/^[\d,]+ of [\d,]+ was [\d,]+[▲▼]?$/)
  })
})

describe('part 9: "A model, not a forecast." and the luck (T3.3: as 10.3, part 11)', () => {
  it('names the run, and runs it again with different chances at a click on the button after the name, in the whole card and in the short one', () => {
    stage('stream')
    act(() => root.render(<Card />))
    const luck = (): HTMLElement | null => host.querySelector<HTMLElement>('[data-part="model"] .bn-card-luck')
    expect(luck()?.tagName).toBe('BUTTON')
    expect(words(luck())).toBe(RUN_AGAIN_SHORT)
    const named = (): string => words(host.querySelector<HTMLElement>('[data-part="model"] .bn-card-grow'))
    expect(named()).toBe('A model, not a forecast. Run 1.')
    const seed = useRun.getState().run!.seed
    act(() => luck()?.click())
    settle()
    act(() => useRun.setState({ constraint: AT_REVIEWER }))
    expect(useRun.getState().run!.seed).not.toBe(seed)
    expect(named()).toBe(`A model, not a forecast. Run ${useRun.getState().run!.seed}.`)
    // Folded: the line is still there, and the luck can still be pressed.
    act(() => host.querySelector<HTMLElement>('.bn-card-more')?.click())
    expect(card()?.dataset.form).toBe('short')
    const second = useRun.getState().run!.seed
    act(() => luck()?.click())
    settle()
    expect(useRun.getState().run!.seed).not.toBe(second)
  })
})

describe('the card while the what-if of the push is on the stage', () => {
  /** Puts a what-if on the stage that sends the tickets twice as often, and works its run out. */
  function push(play: string | undefined): void {
    const every = useDoc.getState().doc.nodes.tickets.factory?.every as number
    act(() => {
      useDoc.getState().setWhatIf(scenarioId, { id: 'twice', name: 'Twice the tickets', ...(play ? { play } : {}), changes: [{ target: { node: 'tickets' }, set: { every: every / 2 } }] })
      useRun.getState().setWhatIf('twice')
    })
    act(() => void vi.advanceTimersByTime(REDO_DELAY + 50))
    settle()
    act(() => useRun.setState({ constraint: AT_REVIEWER }))
  }

  it('says what the push came to in Simulate’s own sentence where `sayAfter`’s would stand, and never the verdict a second time', () => {
    stage('stream')
    vi.mocked(sayConstraint).mockImplementation(() => 'The bottleneck is Reviewer: too few at once.')
    vi.mocked(saySure).mockImplementation(() => 'Not tried yet.')
    push('push')
    act(() => root.render(<Card />))
    const said = [...part('bottleneck')!.querySelectorAll('p')].map(words)
    // The line already grew in front of the reviewer: twice the tickets fall behind there, which the verdict says.
    expect(words(part('verdict'))).toMatch(/alls behind at Reviewer: /)
    // What the push showed, with the shape named where "It" would have lost its subject.
    expect(said).toEqual(['Reviewer is the first shape to fill up.', 'Not tried yet.'])
    expect(sayConstraint).not.toHaveBeenCalled()
  })

  it('says of a what-if that is no push what it says of any what-if', () => {
    stage('stream')
    vi.mocked(sayConstraint).mockImplementation(() => 'The bottleneck is Reviewer: too few at once.')
    push(undefined)
    act(() => root.render(<Card />))
    expect([...part('bottleneck')!.querySelectorAll('p')].map(words)).toEqual(['The bottleneck is Reviewer: too few at once.'])
  })
})

describe('the card on a stage too low for it', () => {
  /** The shell's surface as a browser would measure it: `needs` px of card on `has` px of surface. */
  function surface(needs: number, has: number): void {
    host.className = 'factory-card'
    Object.defineProperty(host, 'scrollHeight', { configurable: true, get: () => needs })
    Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => has })
  }
  const dock = (open: boolean): void => act(() => useUI.setState((state) => ({ dock: { ...state.dock, bottleneck: { open, height: 200 } } })))
  const more = (): HTMLElement | null => host.querySelector<HTMLElement>('.bn-card-more')

  it('is short by itself wherever the whole card would scroll, with the dock open or closed, until "More"; the fold stays the person’s', () => {
    stage('stream')
    surface(480, 300)
    dock(true)
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('short')
    expect(card()?.dataset.low).toBe('true')
    expect([...host.querySelectorAll('[data-row]')].map((el) => el.getAttribute('data-row'))).toEqual(['done'])
    // The model's line is always there (T3.3, part 9).
    expect(words(part('model'))).toBe('A model, not a forecast. Run 1.Run againMore')
    // Nothing was folded by the person, and nothing is remembered.
    expect(useBottleneck.getState().cardFolded).toBe(false)
    expect(words(more())).toBe('More')
    act(() => more()?.click())
    expect(card()?.dataset.form).toBe('whole')
    expect(useBottleneck.getState().cardFolded).toBe(false)
    // The dock closed, and the stage is still too low for the whole card: asked anew, it is short by itself.
    dock(false)
    expect(card()?.dataset.form).toBe('short')
    expect(card()?.dataset.low).toBe('true')
    // With the dock closed "More" gives the whole card too, for as long as the dock stays as it is.
    act(() => more()?.click())
    expect(card()?.dataset.form).toBe('whole')
    dock(true)
    expect(card()?.dataset.form).toBe('short')
    // The command that flips the fold (`bottleneck.card`) gives the other form than the one on the stage: whole, then the person's fold, then whole again.
    const flip = (): void => act(() => useBottleneck.getState().foldCard(!useBottleneck.getState().cardFolded))
    flip()
    expect(card()?.dataset.form).toBe('whole')
    expect(useBottleneck.getState().cardFolded).toBe(false)
    flip()
    expect(card()?.dataset.form).toBe('short')
    expect(useBottleneck.getState().cardFolded).toBe(true)
    flip()
    expect(card()?.dataset.form).toBe('whole')
    // A card the person folded is unfolded by one press of "More", also where it would be short by itself.
    act(() => more()?.click())
    expect(card()?.dataset.form).toBe('short')
    dock(false)
    dock(true)
    act(() => more()?.click())
    expect(card()?.dataset.form).toBe('whole')
    expect(useBottleneck.getState().cardFolded).toBe(false)
  })

  it('keeps the row something tried is judged by in its short form: Lead time where nothing limits what gets done', () => {
    stage('stream', { ...AT_REVIEWER, none: 'keepsUp', limits: 'leadTime' })
    surface(480, 300)
    dock(true)
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('short')
    expect([...host.querySelectorAll('[data-row]')].map((el) => el.getAttribute('data-row'))).toEqual(['leadTime'])
    act(() => more()?.click())
    expect([...host.querySelectorAll('[data-row]')].map((el) => el.getAttribute('data-row'))).toEqual(['done', 'leadTime', 'open', 'cost'])
  })

  it('says how sure in its first sentence alone in its short form, by itself and folded; "More" gives what follows it (the reference’s "Month-end close" after "Prove it")', () => {
    const about = 'No bottleneck: it finishes what arrives. Two waits of about one size set how long work takes: Wait for documents (held on purpose, 1.2 days of 2.2 days) and Reviewer (its hours, 1 day, seen in Inbox).'
    const first = 'Tried: the timer at an hour at Wait for documents takes 22 h off the lead time: 1.3 days, was 2.2 days.'
    const sure = `${first} Tried: works all hours at Reviewer takes 1 day off the lead time: 1.2 days, was 2.2 days. Read from usual numbers: nobody set Wait for documents' at once, takes or hours.`
    const said = (): string[] => [...part('bottleneck')!.querySelectorAll('p')].map(words)
    stage('stream', { ...AT_REVIEWER, none: 'keepsUp', limits: 'leadTime' })
    vi.mocked(sayConstraint).mockImplementation(() => about)
    vi.mocked(saySure).mockImplementation(() => sure)
    surface(480, 300)
    dock(true)
    act(() => root.render(<Card />))
    // Short by itself: the sentence about the bottleneck whole, then the first sentence of how sure and no more.
    expect(card()?.dataset.low).toBe('true')
    expect(said()).toEqual([about, first])
    act(() => more()?.click())
    expect(card()?.dataset.form).toBe('whole')
    expect(said()).toEqual([about, sure])
    // The person's own fold says it the same way.
    act(() => useBottleneck.getState().foldCard(true))
    expect(card()?.dataset.form).toBe('short')
    expect(said()).toEqual([about, first])
  })

  it('never scrolls by itself with the dock closed either (the reference’s "Month-end close" at 1280 x 720); and stays whole where the stage has room for it', () => {
    stage('stream')
    // The whole card of that example as a browser measured it: 513 px on a surface of 492 px.
    surface(513, 492)
    dock(false)
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('short')
    expect(card()?.dataset.low).toBe('true')
    expect(useBottleneck.getState().cardLow).toBe(true)
    expect(words(part('model'))).toBe('A model, not a forecast. Run 1.Run againMore')
    // The person asks for the whole card: it scrolls then, because they asked.
    act(() => more()?.click())
    expect(card()?.dataset.form).toBe('whole')
    expect(parts()).toContain('five')
    act(() => root.unmount())
    act(() => useBottleneck.setState(initialBottleneck()))
    root = createRoot(host)
    surface(480, 600)
    for (const open of [false, true]) {
      dock(open)
      act(() => root.render(<Card />))
      expect(card()?.dataset.form).toBe('whole')
      expect(card()?.dataset.low).toBeUndefined()
      expect(useBottleneck.getState().cardLow).toBe(false)
    }
  })

  it('tries the whole card again, short by itself, once the stage has room for what it needed', () => {
    stage('stream')
    // A stage of 420 px that leaves the card's surface 300 px: the whole card needs 480.
    const stageBox = document.createElement('div')
    document.body.append(stageBox)
    stageBox.append(host)
    let tall = 420
    Object.defineProperty(stageBox, 'clientHeight', { configurable: true, get: () => tall })
    let has = 300
    host.className = 'factory-card'
    Object.defineProperty(host, 'scrollHeight', { configurable: true, get: () => 480 })
    Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => Math.min(480, has) })
    dock(true)
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('short')
    // The dock is closed and the stage is 200 px taller: the surface may take 500 px, and the whole card fits.
    tall = 620
    has = 500
    dock(false)
    expect(card()?.dataset.form).toBe('whole')
    expect(card()?.dataset.low).toBeUndefined()
    // Opened again: short by itself anew.
    tall = 420
    has = 300
    dock(true)
    expect(card()?.dataset.form).toBe('short')
    document.body.append(host)
    stageBox.remove()
  })

  it('is tried whole again when it is another card: a card that was short by itself is whole where the whole card of another record fits (the reference’s "A budget runs out" after "Month-end close")', () => {
    stage('stream')
    // The whole card of this record needs 513 px on a surface that may take 492.
    let needs = 513
    host.className = 'factory-card'
    Object.defineProperty(host, 'scrollHeight', { configurable: true, get: () => needs })
    Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => Math.min(needs, 492) })
    dock(false)
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('short')
    expect(card()?.dataset.low).toBe('true')
    // Another record on the same stage (the run again, with other luck), whose whole card needs 456 px: whole.
    needs = 456
    act(() => useRun.getState().rerun({ reseed: true }))
    settle()
    expect(card()?.dataset.form).toBe('whole')
    expect(card()?.dataset.low).toBeUndefined()
    expect(useBottleneck.getState().cardLow).toBe(false)
    // Its bottleneck is read, and the whole card with it does not fit: short by itself again.
    needs = 513
    act(() => useRun.setState({ constraint: { ...AT_REVIEWER } }))
    expect(card()?.dataset.form).toBe('short')
    expect(card()?.dataset.low).toBe('true')
    // Something was tried, and the whole card fits again: whole, with nobody having asked.
    needs = 456
    act(() => useRun.setState({ tried: [...useRun.getState().tried] }))
    expect(card()?.dataset.form).toBe('whole')
    // The same card on the same stage is not looked at again: nothing it is made of is another.
    needs = 513
    act(() => useBottleneck.getState().ask(2))
    expect(card()?.dataset.form).toBe('whole')
  })
})

describe('the card beside the legend', () => {
  /** The window of 1280 by 720: a stage of 614 px, the card's surface 12 px under its top, the legend's lower edge 58 px above its bottom. */
  let stageBox: HTMLDivElement
  let legend: HTMLDivElement
  let tall = 614
  let needs = 485
  const box = (top: number, height: number): DOMRect => ({ x: 12, y: top, left: 12, top, width: 240, height, right: 252, bottom: top + height, toJSON: () => ({}) })
  const dock = (open: boolean): void => act(() => useUI.setState((state) => ({ dock: { ...state.dock, bottleneck: { open, height: 200 } } })))
  const more = (): HTMLElement | null => host.querySelector<HTMLElement>('.bn-card-more')

  beforeEach(() => {
    tall = 614
    needs = 485
    stageBox = document.createElement('div')
    document.body.append(stageBox)
    stageBox.append(host)
    legend = document.createElement('div')
    legend.dataset.testid = 'legend'
    stageBox.append(legend)
    Object.defineProperty(stageBox, 'clientHeight', { configurable: true, get: () => tall })
    host.className = 'factory-card'
    // The surface may take the stage less 120 px, and is as tall as its card where that fits.
    Object.defineProperty(host, 'scrollHeight', { configurable: true, get: () => needs })
    Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => Math.min(needs, tall - 120) })
    host.getBoundingClientRect = () => box(12, Math.min(needs, tall - 120))
    legend.getBoundingClientRect = () => box(tall - 58 - 34, 34)
  })
  afterEach(() => {
    document.body.append(host)
    stageBox.remove()
  })

  it('is short by itself where the whole card does not scroll but leaves the legend less than its sentence needs ("Two agents at once": 485 px, the legend’s room 51 px)', () => {
    stage('stream')
    act(() => root.render(<Card />))
    // 614 − 58 − (12 + 485) − 8 = 51 px: under the 74 the legend's title and the two rows of its sentence need.
    expect(card()?.dataset.form).toBe('short')
    expect(card()?.dataset.low).toBe('true')
    expect(useBottleneck.getState().cardLow).toBe(true)
    expect(useBottleneck.getState().cardFolded).toBe(false)
    expect(words(part('model'))).toBe('A model, not a forecast. Run 1.Run againMore')
    // "More" gives the whole card, because the person asked for it.
    act(() => more()?.click())
    expect(card()?.dataset.form).toBe('whole')
    expect(useBottleneck.getState().cardFolded).toBe(false)
  })

  it('stays whole where the legend keeps its sentence: 462 px leave it 74, and one pixel more does not ("A thousand agents on a hundred computers": 473 px, 63 px)', () => {
    stage('stream')
    needs = 462
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('whole')
    expect(card()?.dataset.low).toBeUndefined()
    expect(useBottleneck.getState().cardLow).toBe(false)
    act(() => root.unmount())
    root = createRoot(host)
    for (const px of [463, 473]) {
      needs = px
      act(() => root.render(<Card />))
      expect(card()?.dataset.form).toBe('short')
      expect(card()?.dataset.low).toBe('true')
      act(() => root.unmount())
      root = createRoot(host)
    }
  })

  it('counts both: a whole card that scrolls is tried again only when the stage has room for it and for the legend’s sentence', () => {
    stage('stream')
    // 513 px of card on a surface of 494: it scrolls by 19, and the legend is left 42 px, 32 under what it needs.
    needs = 513
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('short')
    // The stage grows by the 19 px the card lacked, not yet by the legend's 32: it stays short by itself.
    tall = 614 + 19
    dock(true)
    expect(card()?.dataset.form).toBe('short')
    // By all 51: the whole card, and the legend has its sentence.
    tall = 614 + 51
    dock(false)
    expect(card()?.dataset.form).toBe('whole')
    expect(card()?.dataset.low).toBeUndefined()
  })

  it('takes no notice of a legend that is not drawn, and with no legend on the stage only a card that scrolls is short by itself', () => {
    stage('stream')
    legend.getBoundingClientRect = () => box(0, 0)
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('whole')
    act(() => root.unmount())
    root = createRoot(host)
    legend.remove()
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('whole')
  })
})

describe('the card in its other states', () => {
  it('with no load: the card’s sentence and the one of the lead alone from its one writer, what held the one piece of work in its writer’s words, and keeping work arriving', async () => {
    // The writer of what one piece of work can say of a bottleneck, itself: the card writes that sentence nowhere (T6, T11).
    const { sayConstraint: writer } = await vi.importActual<typeof import('../../../../factory/waits')>('../../../../factory/waits')
    vi.mocked(sayConstraint).mockImplementation(writer)
    stage('one', null)
    vi.mocked(heldLongest).mockImplementation(() => [{ at: 'reviewer' }] as unknown as Wait[])
    vi.mocked(sayHeld).mockImplementation(() => 'Held at Reviewer in line: 25 min.')
    const sent: string[] = []
    takeBack = registerWhatIfActions({ sendStream: () => void sent.push('stream') } as unknown as WhatIfActions)
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('noLoad')
    expect(words(part('noLoad'))).toBe('This scenario sends one piece of work. One piece of work shows what holds it, not what holds the factory back.')
    // The second sentence is whatever the writer says of the lead's own reading.
    expect(vi.mocked(sayConstraint).mock.lastCall?.[0]).toMatchObject({ none: 'lead' })
    vi.mocked(sayConstraint).mockImplementation(() => 'The writer’s own words.')
    act(() => useBottleneck.getState().ask(1))
    expect(words(part('noLoad'))).toBe('This scenario sends one piece of work. The writer’s own words.')
    expect(words(part('held'))).toBe('Held at Reviewer in line: 25 min.')
    expect(part('verdict')).toBeNull()
    expect(part('five')).toBeNull()
    act(() => host.querySelector<HTMLElement>('[data-offer="stream"]')?.click())
    expect(sent).toEqual(['stream'])
  })

  it('with no load and a lead that nothing held: the strip’s own sentence of it, and no wait is named', async () => {
    const { sayConstraint: writer } = await vi.importActual<typeof import('../../../../factory/waits')>('../../../../factory/waits')
    vi.mocked(sayConstraint).mockImplementation(writer)
    stage('one', null)
    // The one reader names no wait worth telling for this lead: the runtime and the card ask the same one.
    vi.mocked(heldLongest).mockImplementation(() => [])
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('noLoad')
    expect(words(part('noLoad'))).toBe('This scenario sends one piece of work. One piece of work shows what holds it, not what holds the factory back.')
    expect([...host.querySelectorAll('[data-part="held"]')].map(words)).toEqual(['Nothing held this piece of work up.'])
    expect(sayHeld).not.toHaveBeenCalled()
    expect(host.querySelector('[data-offer="stream"]')).not.toBeNull()
  })

  /** A finding of advice that stops a run: something will not run. */
  const WILL_NOT_RUN = { id: 'callIntoNothing:x', code: 'callIntoNothing', level: 'error', at: { node: 'reviewer' }, all: [{ node: 'reviewer' }], title: 'Calls nothing', say: 'Reviewer calls Tickets, which only starts work: nobody would answer.' }

  it('with a run on the stage and something that will not run: says so under the verdict and has the button Simulate’s card has there, "Go to Build" (T3.3)', () => {
    stage('stream')
    act(() => useRun.setState({ advice: [WILL_NOT_RUN] as never }))
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('whole')
    expect([...host.querySelectorAll('[data-part="problems"]')].map(words)).toEqual(['1 thing will not run. See it in Build.'])
    const go = host.querySelector<HTMLElement>('[data-part="offers"] [data-offer="build"]')
    expect(words(go)).toMatch(/^Go to Build/)
    // It stands with the sentence, before the bottleneck and the five.
    expect(parts().slice(0, 7)).toEqual(['scenario', 'load', 'whatIf', 'verdict', 'problems', 'offers', 'five'])
    act(() => go?.click())
    expect(useUI.getState().factoryView).toBe('build')
  })

  it('with no run and something that will not run: the strip’s words say how many, once, and the button goes to Build (T6: nothing twice on one screen)', () => {
    stage('stream')
    act(() => useRun.setState({ advice: [WILL_NOT_RUN], run: null, status: 'none' } as never))
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('state')
    expect(words(part('state'))).toBe('1 will not run')
    expect(part('problems')).toBeNull()
    expect(words(card())).not.toContain('1 thing will not run')
    expect([...host.querySelectorAll('[data-offer]')].map((el) => el.getAttribute('data-offer'))).toEqual(['build'])
    expect(words(host.querySelector('[data-offer="build"]'))).toMatch(/^Go to Build/)
    // While a run is being worked out the strip's words are of that, and the card's own sentence says what will not run.
    act(() => useRun.setState({ status: 'working' } as never))
    expect(words(part('state'))).toBe('Working it out…')
    expect(words(part('problems'))).toBe('1 thing will not run. See it in Build.')
  })

  it('with no run and nothing that will not run the strip has no words for the state, and the card draws no paragraph for them', () => {
    stage('stream')
    act(() => useRun.setState({ advice: [], run: null, status: 'none' } as never))
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('state')
    expect(part('state')).toBeNull()
  })

  it('on a new diagram: the strip’s words for that state and the buttons Simulate’s card has there', () => {
    act(() => useDoc.getState().newDocument())
    act(() => root.render(<Card />))
    expect(card()?.dataset.form).toBe('state')
    expect(card()?.dataset.state).toBe('empty')
    expect(words(part('state'))).not.toBe('')
    expect([...host.querySelectorAll('[data-offer]')].map((el) => [el.getAttribute('data-offer'), words(el)])).toEqual([
      ['build', 'Go to Build'],
      ['examples', 'Open an example'],
    ])
    expect(part('rows')).toBeNull()
  })
})
