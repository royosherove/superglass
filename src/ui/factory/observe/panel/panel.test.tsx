// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryCommands, registerViewCommands } from '../../../../commands/defs/factory'
import { splitDefs } from '../../../../commands/meta'
import { getCommand, registerCommands, runCommand, unregisterCommands } from '../../../../commands/registry'
import { selectedByGoing } from '../../../../commands/selectedByGoing'
import { REDO_DELAY, useRun } from '../../../../factory'
import { batchWithInbox } from '../../../../factory/engine/testcases'
import { factoryDoc } from '../../../../factory/engine/testkit'
import type { ShapeSpec } from '../../../../factory/engine/testkit'
import { sayRun, sayWork } from '../../../../factory/observe'
import { factoryOf } from '../../../../model/factory'
import type { ArchDocument } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { loadRestsOn } from '../../quietDrawing/actions'
import { ALL_THE_WORK, ONE_PIECE } from '../../shellWords'
import { canShow, findingToFix, pick, setLook } from '../actions'
import { CAPTIONS_TITLE, observeCommands } from '../commands'
import { ObservePanel } from '../ObservePanel'
import { findings, listing, reading, startReading } from '../reading'
import { observeStart } from '../start'
import { useObserve } from '../store'
import { madeToSayNothing } from '../../../../model/testing/madeToSayNothing'

/**
 * The Observe tab on the real stores, the real engine and the real functions of src/factory/observe, in a DOM
 * without layout. How it looks and where things sit are checked in the running app; this covers what each
 * section says for a run and what pressing its buttons does.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
vi.setConfig({ testTimeout: 60_000 })

/**
 * A small factory: requests arrive; a coding agent reads a memory, calls a model and writes the memory; CI,
 * where a third fail and nothing takes the failed on; production. Notes is a shape that takes no part.
 */
function plant(every = 600, more: ShapeSpec[] = []): ArchDocument {
  const doc = plantOf(every, more)
  // What each shape is: the memory is a store of the Context family, the pipeline is said by its concept's name.
  doc.nodes.memory.concept = 'long-term-memory'
  doc.nodes.ci.concept = 'ci-pipeline'
  return doc
}

function plantOf(every: number, more: ShapeSpec[]): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every, varies: 0 },
      { id: 'coder', label: 'Coding agent', by: 'agent', workers: 0, takes: 300, varies: 0, cost: 0.5, tokens: 2000, makes: 'pull-request' },
      { id: 'model', label: 'Bedrock', by: 'system', takes: 5, varies: 0, cost: 0.02, tokens: 500 },
      { id: 'memory', label: 'Long-term memory', by: 'system', takes: 1, varies: 0 },
      { id: 'ci', label: 'CI pipeline', by: 'code', workers: 4, takes: 120, varies: 0, outcomes: { passed: 0.67, failed: 0.33 } },
      { id: 'prod', label: 'Production', by: 'system' },
      { id: 'notes', label: 'Notes', role: 'none' },
      ...more,
    ],
    [
      { id: 'e1', from: 'src', to: 'coder' },
      { id: 'e2', from: 'coder', to: 'memory', role: 'call', carries: 'context' },
      { id: 'e3', from: 'coder', to: 'model', role: 'call', times: 2, carries: 'model-call' },
      { id: 'e4', from: 'coder', to: 'memory', role: 'call', carries: 'memory' },
      { id: 'e5', from: 'coder', to: 'ci' },
      { id: 'e6', from: 'ci', to: 'prod', on: 'passed' },
    ],
  )
}

let host: HTMLDivElement
let root: Root
let stop: (() => void) | null = null

const q = <T extends HTMLElement = HTMLElement>(selector: string) => host.querySelector<T>(selector)
const all = (selector: string) => [...host.querySelectorAll<HTMLElement>(selector)]
const text = (selector: string) => q(selector)?.textContent ?? ''
const titles = () => all('.k-section__title').map((el) => el.textContent)
const button = (label: string) => all('button').find((el) => el.textContent?.trim().startsWith(label))

function fact(name: string, within = '[data-testid="observe-panel"]'): string | undefined {
  const term = all(`${within} dt`).find((el) => el.textContent === name)
  return term?.nextElementSibling?.textContent ?? undefined
}

function click(el: HTMLElement | undefined | null): void {
  if (!el) throw new Error('nothing to click')
  act(() => el.click())
}

/** Works the run out to its end, however many slices it takes. */
function settle(): void {
  for (let i = 0; i < 400 && useRun.getState().status !== 'ready'; i++) act(() => void vi.advanceTimersByTime(50))
  act(() => void vi.advanceTimersByTime(300))
}

/** Puts a factory on the stage with Observe open, works a run out, and draws the tab. */
function stage(scenario: 'one' | 'hour' | 'day', doc: ArchDocument = plant()): void {
  act(() => {
    useDoc.getState().setDocument(doc)
    // The one built-in scenario is a working day's stream: a run of one piece of work is a scenario of the document's own.
    if (scenario === 'one') useDoc.getState().addScenario({ name: 'One piece of work' })
    else useDoc.getState().addScenario({ name: scenario === 'hour' ? 'An hour' : 'A long day', load: 'stream', clock: { day: 0, hour: 9, lasts: scenario === 'hour' ? 3600 : 8 * 3600, seed: 1 } })
    useRun.getState().rerun()
  })
  settle()
  act(() => {
    stop = startReading()
  })
  act(() => root.render(<ObservePanel />))
}

function select(nodeIds: string[], edgeIds: string[] = []): void {
  act(() => useUI.getState().select({ nodeIds, edgeIds }))
}

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({
    appMode: 'factory',
    factoryView: 'observe',
    scenarioId: null,
    toasts: [],
    selection: { nodeIds: [], edgeIds: [] },
    shownNodeIds: null,
    sidePanel: 'view',
    lens: { build: 'setup', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' },
  })
  useDoc.getState().setDocument(factoryDoc([], []))
  // Everything the scenario sends, as the store starts: a test that reads the lead leaves it to the next otherwise.
  useRun.setState({ part: 'load', lastChange: null })
  useObserve.setState(observeStart(), true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stop?.()
  stop = null
  act(() => useRun.getState().compare(null))
  vi.useRealTimers()
})

/** The two options of "Reading", by their words. */
function readingOption(label: string): HTMLButtonElement {
  const option = all('[data-testid="observe-reading"] [role="radio"]').find((el) => el.textContent === label)
  if (!option) throw new Error(`no option ${label}`)
  return option as HTMLButtonElement
}

describe('the Run section and the Summary (11.4)', () => {
  it('says what the run came to; one piece of work has its Summary, which begins with its story', () => {
    stage('one')
    expect(titles()).toEqual(['Run', 'Worth a look', 'Summary'])
    const read = reading()
    if (!read) throw new Error('no run')
    // A run of one piece of work is said by its name: how it ended, where, after how long (the pure half's sentence).
    expect(text('[data-testid="observe-run-say"]')).toBe(sayRun(read.run, read.graph))
    expect(text('[data-testid="observe-run-say"]')).toMatch(/^.+ 1: (done at Production|failed at CI pipeline) after /)
    // The Summary: the story of the piece of work in a sentence, then its lines.
    expect(q('[data-testid="observe-summary"]')?.getAttribute('data-of')).toBe('one')
    expect(text('[data-testid="observe-summary-say"]')).toBe(sayWork(read.cases[0], read.say))
    expect(text('[data-testid="observe-summary-say"]')).toMatch(/^Entered Mon 09:00 as a request at Chat message\./)
    expect(q('[data-testid="observe-summary"]')?.firstElementChild).toBe(q('[data-testid="observe-summary-say"]'))
    expect(fact('Lead time')).toBeDefined()
    expect(fact('Time went to')).toMatch(/^working /)
    expect(fact('Money')).toMatch(/^\$0\.54, /)
    expect(fact('Calls')).toBe('2 model calls, 1 context read, 1 memory write')
    expect(fact('People')).toBe('nobody touched this work')
    // Something is worth a look, and it is open.
    expect(all('[data-testid="observe-findings"] li').length).toBeGreaterThan(0)
    expect(q('.k-section__toggle')?.getAttribute('aria-expanded')).toBe('true')
  })

  it('"Reading" says which part of the scenario is read, and reads the other', () => {
    stage('hour')
    // A stream has a load, and the run on the stage is of it.
    expect(text('[data-testid="observe-reading"] .k-field__label')).toBe('Reading')
    expect(all('[data-testid="observe-reading"] [role="radio"]').map((el) => el.textContent)).toEqual(['One piece of work', 'All the work'])
    expect(useRun.getState().part).toBe('load')
    expect(readingOption(ALL_THE_WORK).getAttribute('aria-checked')).toBe('true')
    expect(readingOption(ALL_THE_WORK).disabled).toBe(false)
    expect(text('[data-testid="observe-run-say"]')).toMatch(/^\d+ pieces of work in 1 h: /)
    expect(q('[data-testid="observe-summary"]')?.getAttribute('data-of')).toBe('all')
    // The lead: one piece of work, said by its name, and the Summary begins with its story.
    click(readingOption(ONE_PIECE))
    settle()
    expect(useRun.getState().part).toBe('lead')
    expect(useRun.getState().run?.part).toBe('lead')
    expect(readingOption(ONE_PIECE).getAttribute('aria-checked')).toBe('true')
    expect(text('[data-testid="observe-run-say"]')).toMatch(/^.+ 1: (done at Production|failed at CI pipeline) after /)
    expect(q('[data-testid="observe-summary"]')?.getAttribute('data-of')).toBe('one')
    expect(text('[data-testid="observe-summary-say"]')).toMatch(/^Entered Mon 09:00 as a request at Chat message\./)
    // And back.
    click(readingOption(ALL_THE_WORK))
    settle()
    expect(useRun.getState().part).toBe('load')
    expect(text('[data-testid="observe-run-say"]')).toMatch(/^\d+ pieces of work in 1 h: /)
  })

  it('all of the work cannot be chosen, and is never shown as chosen, for a scenario that sends one piece of work; it says why', () => {
    stage('one')
    // Whatever part the store holds for it (it starts on the load): the tab never shows the load as chosen.
    act(() => useRun.setState({ part: 'load' }))
    expect(useRun.getState().part).toBe('load')
    expect(q('[data-testid="observe-reading"]')?.getAttribute('data-part')).toBe('lead')
    expect(readingOption(ONE_PIECE).getAttribute('aria-checked')).toBe('true')
    expect(readingOption(ALL_THE_WORK).getAttribute('aria-checked')).toBe('false')
    expect(readingOption(ALL_THE_WORK).disabled).toBe(true)
    // Its reason is its tooltip: the pointer over it shows it.
    act(() => void readingOption(ALL_THE_WORK).dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    act(() => void vi.advanceTimersByTime(600))
    expect([...document.querySelectorAll('[role="tooltip"]')].map((tip) => tip.textContent)).toEqual(['This scenario sends one piece of work: it has no load'])
    // And it is said in the tab, under the control, for whoever is on the keyboard: a greyed option takes no focus.
    expect(readingOption(ALL_THE_WORK).tabIndex).toBe(-1)
    expect(text('[data-testid="observe-reading-why"]')).toBe('This scenario sends one piece of work: it has no load.')
    expect(q('[data-testid="observe-reading-why"]')?.closest('.k-field__hint')).not.toBeNull()
  })

  it('a scenario with a load says no reason under "Reading"', () => {
    stage('hour')
    expect(readingOption(ALL_THE_WORK).disabled).toBe(false)
    expect(q('[data-testid="observe-reading-why"]')).toBeNull()
    expect(q('[data-testid="observe-reading"] .k-field__hint')).toBeNull()
  })

  it('a tour has no load either, and all of the work says so in the tour\'s own words: nothing travels', () => {
    // A scenario of captions only is a tour (2.3): it sends nothing, so "sends one piece of work" would not be so.
    act(() => {
      useDoc.getState().setDocument(plant())
      useDoc.getState().addScenario({
        name: 'The line, part by part',
        steps: [
          { id: 't1', hops: [], say: 'Requests arrive here.' },
          { id: 't2', hops: [], say: 'An agent writes the change.' },
        ],
      })
      useRun.getState().rerun()
    })
    settle()
    act(() => {
      stop = startReading()
    })
    act(() => root.render(<ObservePanel />))
    expect(readingOption(ONE_PIECE).getAttribute('aria-checked')).toBe('true')
    expect(readingOption(ALL_THE_WORK).disabled).toBe(true)
    act(() => void readingOption(ALL_THE_WORK).dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    act(() => void vi.advanceTimersByTime(600))
    expect([...document.querySelectorAll('[role="tooltip"]')].map((tip) => tip.textContent)).toEqual(['This scenario is a tour: nothing travels, so it has no load'])
    expect(text('[data-testid="observe-reading-why"]')).toBe('This scenario is a tour: nothing travels, so it has no load.')
    // Nothing travelled: the run says so, nothing stands out, and the Summary has nothing to sum up.
    expect(text('[data-testid="observe-run-say"]')).toMatch(/^No work entered/)
    expect(titles()).toEqual(['Run', 'Worth a look', 'Summary'])
    expect(text('[data-testid="observe-summary"]')).toBe('No work entered the factory in this run, so there is nothing to sum up.')
  })

  it('with all work in hand and nothing picked the third section is the Summary of all work; each sentence says its level in words', () => {
    stage('hour')
    expect(titles()).toEqual(['Run', 'Worth a look', 'Summary'])
    expect(q('[data-testid="observe-panel"]')?.getAttribute('data-detail')).toBe('summary')
    expect(text('[data-testid="observe-run-say"]')).toMatch(/^\d+ pieces of work in 1 h: /)
    // The Summary of all work: no story; the lead time, where the time went, money, people.
    expect(q('[data-testid="observe-summary"]')?.getAttribute('data-of')).toBe('all')
    expect(q('[data-testid="observe-summary-say"]')).toBeNull()
    expect(fact('Lead time')).toMatch(/ typical, .+ slow$/)
    expect(fact('Time went to')).toMatch(/^working .+: .+ on average for each one done$/)
    expect(fact('Money')).toMatch(/^\$\d+(\.\d+)? in all, \$\d+\.\d+ for each one done, \d+k tokens$/)
    expect(fact('People')).toBe('nobody touched this work')
    expect(fact('Escaped')).toBeUndefined()
    const first = q('[data-testid="observe-findings"] li')
    expect(first?.getAttribute('data-level')).toBe('bad')
    expect(first?.textContent).toMatch(/^Problem: .*ended at CI pipeline, failed\. Nothing leaves CI pipeline for failed, so the work stops there\./)
    expect(first?.querySelector('.observe-panel__dot')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('"Show" on a sentence about a shape selects it: the third section is the shape, and Worth a look folds', () => {
    stage('hour')
    click(q('[data-testid="observe-findings"] li button'))
    expect(useUI.getState().selection.nodeIds).toEqual(['ci'])
    expect(titles()).toEqual(['Run', 'Worth a look', 'CI pipeline'])
    expect(q('.k-section__toggle')?.getAttribute('aria-expanded')).toBe('false')
    // Nothing selected again: it opens again, over the Summary.
    select([])
    expect(titles()).toEqual(['Run', 'Worth a look', 'Summary'])
    expect(q('.k-section__toggle')?.getAttribute('aria-expanded')).toBe('true')
  })

  /** A factory with eight gates in a row, each of which fails some of what reaches it: more than six sentences. */
  function manyGates(): ArchDocument {
    const gates: ShapeSpec[] = []
    for (let i = 1; i <= 8; i++) gates.push({ id: `gate${i}`, label: `Gate ${i}`, by: 'code', takes: 10, varies: 0, outcomes: { passed: 0.7, failed: 0.3 } })
    const doc = plant(60, gates)
    const { edges } = factoryDoc(
      [{ id: 'prod' }, ...gates],
      gates.map((gate, index) => ({ id: `g${index}`, from: index === 0 ? 'prod' : gates[index - 1].id, to: gate.id, on: index === 0 ? '' : 'passed' })),
    )
    Object.assign(doc.edges, edges)
    return doc
  }

  it('"Show all" stays in the page as "Show six" and keeps the keyboard; another run is shown as it opens', () => {
    stage('hour', manyGates())
    const more = button('Show all')
    const total = Number(more?.textContent?.replace(/\D+/g, ''))
    act(() => more?.focus())
    click(more)
    expect(all('[data-testid="observe-findings"] li')).toHaveLength(total)
    // The same button, where it was: the keyboard is still on it, and it takes the six back.
    expect(document.activeElement).toBe(more)
    expect(more?.textContent).toBe('Show six')
    // Not said as "expanded": the kit keeps the keyboard on a control that says so, as on an open menu's button.
    expect(more?.hasAttribute('aria-expanded')).toBe(false)
    click(more)
    expect(all('[data-testid="observe-findings"] li')).toHaveLength(6)
    expect(more?.textContent).toBe(`Show all ${total}`)
    // All of them again, and then the factory changes: the new run is shown six at most.
    click(more)
    expect(all('[data-testid="observe-findings"] li').length).toBeGreaterThan(6)
    act(() => useDoc.getState().updateNode('gate8', { factory: { takes: 11 } }))
    act(() => void vi.advanceTimersByTime(REDO_DELAY))
    settle()
    expect(all('[data-testid="observe-findings"] li')).toHaveLength(6)
    expect(button('Show all')).toBeDefined()
  })

  it('a "Show" pressed from the keyboard leaves the keyboard in the tab, on the header of the section the view folded', () => {
    stage('hour')
    const show = q<HTMLButtonElement>('[data-testid="observe-findings"] li button')
    act(() => show?.focus())
    expect(document.activeElement).toBe(show)
    click(show)
    expect(useUI.getState().selection.nodeIds).toEqual(['ci'])
    // The section was drawn again, folded: the button is gone, and the keyboard is on the section's header.
    expect(show?.isConnected).toBe(false)
    const header = q('.k-section__toggle')
    expect(header?.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(header)
    // A line of the log that is followed: the log goes, the keyboard goes to the first control of the visit shown.
    const line = all('.observe-panel__logline')[0]
    act(() => line.focus())
    click(line)
    expect(titles()[2]).toBe('Visit')
    expect(document.activeElement).toBe(button('Show its properties'))
    // The keyboard was not in the tab: nothing takes it.
    act(() => (document.activeElement as HTMLElement).blur())
    select([])
    act(() => pick(null))
    expect(document.activeElement).toBe(document.body)
  })

  it('"Stop comparing" pressed from the keyboard leaves the keyboard in the tab', () => {
    stage('hour')
    act(() => useRun.getState().compare('asDrawn'))
    settle()
    const stopComparing = button('Stop comparing')
    act(() => stopComparing?.focus())
    click(stopComparing)
    expect(q('[data-testid="observe-compare"]')).toBeNull()
    // The button is gone with the table: the keyboard is on the first control of the Run section, "Reading".
    expect(document.activeElement).toBe(readingOption(ALL_THE_WORK))
    expect(readingOption(ALL_THE_WORK).tabIndex).toBe(0)
  })

  it('shows six sentences at most, then all of them', () => {
    const gates: ShapeSpec[] = []
    for (let i = 1; i <= 8; i++) gates.push({ id: `gate${i}`, label: `Gate ${i}`, by: 'code', takes: 10, varies: 0, outcomes: { passed: 0.7, failed: 0.3 } })
    const doc = plant(60, gates)
    // Production hands on to eight gates in a row; each fails some of what reaches it and nothing takes the failed on.
    const { edges } = factoryDoc(
      [{ id: 'prod' }, ...gates],
      gates.map((gate, index) => ({ id: `g${index}`, from: index === 0 ? 'prod' : gates[index - 1].id, to: gate.id, on: index === 0 ? '' : 'passed' })),
    )
    Object.assign(doc.edges, edges)
    stage('hour', doc)
    const shown = all('[data-testid="observe-findings"] li')
    expect(shown).toHaveLength(6)
    const more = button('Show all')
    const total = Number(more?.textContent?.replace(/\D+/g, ''))
    expect(total).toBeGreaterThan(6)
    click(more)
    expect(all('[data-testid="observe-findings"] li')).toHaveLength(total)
    expect(button('Show all')).toBeUndefined()
    expect(button('Show six')).toBeDefined()
  })

  it('says that the run is being worked out, and that the factory has changed', () => {
    stage('one')
    expect(host.textContent).not.toContain('working it out again')
    act(() => useRun.setState({ status: 'old' }))
    expect(text('[data-testid="observe-panel"] .k-status')).toBe('The factory has changed: working it out again')
    // What the run came to stays where it is until the new one is there.
    expect(text('[data-testid="observe-run-say"]')).toMatch(/^.+ 1: (done|failed) at /)
    act(() => useRun.setState({ status: 'working' }))
    expect(text('[data-testid="observe-panel"] .k-status')).toBe('Working the run out')
    act(() => useRun.setState({ status: 'ready' }))
    expect(q('[data-testid="observe-panel"] .k-status')).toBeNull()
  })

  it('the switch of the captions in the Run section turns the caption under the stage on and off', () => {
    stage('one')
    const toggle = q<HTMLInputElement>('[data-testid="observe-captions"] input')
    expect(text('[data-testid="observe-captions"]')).toBe(CAPTIONS_TITLE)
    expect(toggle?.checked).toBe(false)
    click(toggle)
    expect(useObserve.getState().captions).toBe(true)
    expect(q<HTMLInputElement>('[data-testid="observe-captions"] input')?.checked).toBe(true)
    click(toggle)
    expect(useObserve.getState().captions).toBe(false)
  })

  it('says what the last edit did, and "Compare" sets the run before it beside this one', () => {
    stage('hour')
    expect(q('[data-testid="observe-last-change"]')).toBeNull()
    const before = useRun.getState().run
    if (!before) throw new Error('no run')
    // The store sets the earlier record aside and says the difference (5.4): here it is handed the record of this very run.
    act(() => useRun.setState({ lastChange: { say: 'After your change: 19 done, was 18.', before, at: 0 } }))
    expect(text('[data-testid="observe-last-change"] p')).toBe('After your change: 19 done, was 18.')
    const compare = button('Compare')
    act(() => compare?.focus())
    click(compare)
    const comparing = useRun.getState().comparing
    expect(comparing?.what).toBe('run')
    // The store's name of the record is the card's; the tab's sentence says it as a sentence does.
    expect(comparing?.name).toBe('Before my last change')
    expect(comparing?.run).toBe(before)
    expect(text('[data-testid="observe-compare"] p')).toBe('Compared with the run before my last change')
    expect(all('[data-testid="observe-compare"] thead th').map((el) => el.textContent)).toEqual(['Measure', 'This run', 'Before'])
    // "Compare" has done its work: it is gone, the sentence stays, and the keyboard is on "Stop comparing".
    expect(button('Compare')).toBeUndefined()
    expect(text('[data-testid="observe-last-change"] p')).toBe('After your change: 19 done, was 18.')
    expect(document.activeElement).toBe(button('Stop comparing'))
    click(button('Stop comparing'))
    expect(q('[data-testid="observe-compare"]')).toBeNull()
    expect(button('Compare')).toBeDefined()
    // The next edit replaces it, another scenario or part clears it, in the store: the line goes with it.
    act(() => useRun.setState({ lastChange: null }))
    expect(q('[data-testid="observe-last-change"]')).toBeNull()
  })

  it('a real edit says what it did; after the next edit the record still compared with is said as what it is now', () => {
    stage('hour')
    const original = useRun.getState().run
    // An edit that changes the run: nothing fails at CI pipeline any more. The store says what it did (5.4).
    act(() => useDoc.getState().updateNode('ci', { factory: { outcomes: { passed: 1 } } }))
    act(() => void vi.advanceTimersByTime(REDO_DELAY))
    settle()
    const first = useRun.getState().lastChange
    if (!first) throw new Error('the store said nothing of the edit')
    expect(first.before).toBe(original)
    expect(first.say).toMatch(/^After your change: /)
    expect(text('[data-testid="observe-last-change"] p')).toBe(first.say)
    click(button('Compare'))
    expect(useRun.getState().comparing?.run).toBe(original)
    expect(text('[data-testid="observe-compare"] p')).toBe('Compared with the run before my last change')
    expect(all('[data-testid="observe-compare"] thead th').map((el) => el.textContent)).toEqual(['Measure', 'This run', 'Before'])
    expect(button('Compare')).toBeUndefined()

    // The next edit replaces the sentence. The store keeps the record in hand beside the run, as it was given:
    // it is the run of two edits ago now, and the tab no longer calls it "before my last change".
    act(() => useDoc.getState().updateNode('ci', { factory: { outcomes: { passed: 0.5, failed: 0.5 } } }))
    act(() => void vi.advanceTimersByTime(REDO_DELAY))
    settle()
    const second = useRun.getState().lastChange
    if (!second) throw new Error('the store said nothing of the second edit')
    expect(second.before).not.toBe(original)
    expect(text('[data-testid="observe-last-change"] p')).toBe(second.say)
    expect(useRun.getState().comparing?.run).toBe(original)
    expect(useRun.getState().comparing?.name).toBe('Before my last change')
    expect(text('[data-testid="observe-compare"] p')).toBe('Compared with the run before an earlier change')
    expect(all('[data-testid="observe-compare"] thead th').map((el) => el.textContent)).toEqual(['Measure', 'This run', 'Earlier'])

    // "Compare" is offered again, for the new change: it sets the run before that one beside this one.
    click(button('Compare'))
    expect(useRun.getState().comparing?.run).toBe(second.before)
    expect(text('[data-testid="observe-compare"] p')).toBe('Compared with the run before my last change')
    expect(all('[data-testid="observe-compare"] thead th').map((el) => el.textContent)).toEqual(['Measure', 'This run', 'Before'])
  })

  it('says once what a load rests on where nothing in the drawing says how work runs; nothing of it for one piece of work, or on a drawing that says work', () => {
    const rests = () => all('[data-testid="load-rests-on-usual"]').map((el) => el.textContent)
    stage('hour')
    expect(useRun.getState().run?.part).toBe('load')
    expect(rests()).toEqual([])
    // Where nothing says work the view reads one piece of work until a load is asked for: nothing is said of what a load rests on.
    act(() => useDoc.getState().setDocument(madeToSayNothing(useDoc.getState().doc)))
    settle()
    expect(useRun.getState().run?.part).toBe('lead')
    expect(rests()).toEqual([])
    // "All the work" asks for the load.
    click(readingOption(ALL_THE_WORK))
    settle()
    const run = useRun.getState().run
    if (!run) throw new Error('no run')
    expect(run.part).toBe('load')
    expect(rests()).toEqual([loadRestsOn(useDoc.getState().doc, run)])
    expect(rests()[0]).toMatch(/rests on the usual numbers/)
  })

  it('says that a run was worked out without each call', () => {
    stage('hour')
    expect(q('[data-testid="observe-light"]')).toBeNull()
    const run = useRun.getState().run
    if (!run) throw new Error('no run')
    // The engine falls back to light detail for a run too big to hold whole: here the run on the stage is marked so.
    act(() => useRun.setState({ run: { ...run, detail: 'light' } }))
    expect(text('[data-testid="observe-light"]')).toBe('Worked out without each call, so models and tools never run short here.')
    // Such a record has no call of its own: the Summary does not say that nobody touched the work.
    expect(fact('People')).toBe('not counted in this run')
  })

  it('a finding that brings a fix has it as a button with its label; it mends the drawing in one undo step', async () => {
    stage('hour')
    const first = q('[data-testid="observe-findings"] li')
    expect(first?.getAttribute('data-code')).toBe('endedBadly')
    expect(first?.textContent).toMatch(/ended at CI pipeline, failed\. Nothing leaves CI pipeline for failed, so the work stops there\./)
    const fix = first?.querySelector<HTMLButtonElement>('[data-testid="observe-fix"] button')
    expect(fix?.textContent).toBe('Send failed work back to Coding agent')
    // "Show" is on every row that has something to show: what its "Show" does, a shape, or pieces of work.
    const rows = all('[data-testid="observe-findings"] li')
    findings()
      .slice(0, rows.length)
      .forEach((finding, index) => {
        const shows = finding.show !== undefined || finding.at !== undefined || (finding.cases?.length ?? 0) > 0
        expect(rows[index].querySelector('button[aria-label^="Show: "]') !== null).toBe(shows)
      })
    // Only the finding about the drawing brings a fix.
    expect(all('[data-testid="observe-fix"]')).toHaveLength(1)

    const edges = Object.keys(useDoc.getState().doc.edges).length
    await act(async () => {
      fix?.click()
      await Promise.resolve()
    })
    // The way back is drawn, the toast says what was done, and the button is gone at once: the drawing no longer has the finding.
    const drawn = Object.values(useDoc.getState().doc.edges).filter((edge) => edge.source.nodeId === 'ci' && edge.target.nodeId === 'coder')
    expect(drawn).toHaveLength(1)
    expect(Object.keys(useDoc.getState().doc.edges)).toHaveLength(edges + 1)
    expect(useUI.getState().toasts.map((toast) => toast.message)).toContain('Failed work at CI pipeline goes back to Coding agent, which gives up after 3 laps.')
    expect(q('[data-testid="observe-fix"]')).toBeNull()
    act(() => void vi.advanceTimersByTime(REDO_DELAY))
    settle()
    expect(host.textContent).not.toContain('Nothing leaves CI pipeline for failed')
    expect(q('[data-testid="observe-fix"]')).toBeNull()

    // One undo takes the connector away: the finding and its fix are back.
    act(() => useDoc.getState().undo())
    expect(Object.keys(useDoc.getState().doc.edges)).toHaveLength(edges)
    act(() => void vi.advanceTimersByTime(REDO_DELAY))
    settle()
    expect(text('[data-testid="observe-findings"] li')).toContain('Nothing leaves CI pipeline for failed, so the work stops there.')
    expect(q('[data-testid="observe-fix"] button')?.textContent).toBe('Send failed work back to Coding agent')
  })

  it('a row has "Show" where the view has something to show for it as things stand: the actions say', () => {
    // One piece of work, whose trace is listed: a finding about that piece of work alone, with no shape, has no list to narrow.
    stage('one')
    const rows = all('[data-testid="observe-findings"] li')
    expect(rows.length).toBeGreaterThan(0)
    findings()
      .slice(0, rows.length)
      .forEach((finding, index) => {
        expect(rows[index].querySelector('button[aria-label^="Show: "]') !== null).toBe(canShow(finding))
      })
  })

  it('says when there is no run, and offers to play', () => {
    act(() => root.render(<ObservePanel />))
    useRun.setState({ run: null, status: 'none' })
    act(() => root.render(<ObservePanel />))
    expect(titles()).toEqual(['Run'])
    expect(host.textContent).toContain('No run to read yet')
    expect(button('Play')).toBeDefined()
  })

  it('with no run, nothing stands between “No run to read yet” and the button “Play”', () => {
    act(() => root.render(<ObservePanel />))
    useRun.setState({ run: null, status: 'none' })
    act(() => root.render(<ObservePanel />))
    expect(all('.k-empty > *').map((el) => el.className)).toEqual(['k-empty__title', 'k-empty__action'])
    expect(text('.k-empty__title')).toBe('No run to read yet')
    expect(text('.k-empty__action .k-btn__label')).toBe('Play')
  })

  it('says so when no work entered the run', () => {
    stage('one', factoryDoc([{ id: 'notes', label: 'Notes', role: 'none' }], []))
    expect(text('[data-testid="observe-run-say"]')).toMatch(/^No work entered/)
    expect(titles().slice(0, 1)).toEqual(['Run'])
    // The Summary is always there: it says that there is nothing to sum up.
    expect(titles().at(-1)).toBe('Summary')
    expect(text('[data-testid="observe-summary"]')).toBe('No work entered the factory in this run, so there is nothing to sum up.')
  })

  it('counts the expectations that are met and says the others in words', () => {
    const doc = plant()
    act(() => {
      useDoc.getState().setDocument(doc)
      useDoc.getState().addScenario({
        name: 'With expectations',
        load: 'stream',
        clock: { day: 0, hour: 9, lasts: 3600, seed: 1 },
        expects: [
          { measure: 'failed', is: 'under', value: 1, say: 'nothing fails' },
          { measure: 'done', is: 'over', value: 0 },
        ],
      })
      useRun.getState().rerun()
    })
    settle()
    act(() => {
      stop = startReading()
    })
    act(() => root.render(<ObservePanel />))
    const block = text('[data-testid="observe-expectations"]')
    expect(block).toMatch(/^Expectations: 1 of 2 met/)
    // The one that is not met is a finding about the run: its line here is the sentence of its row in "Worth a look".
    expect(block).toMatch(/Expected: nothing fails\. Failed was \d+, (over|not under) 1\./)
    const row = all('[data-testid="observe-findings"] li').find((li) => li.getAttribute('data-code') === 'notMet')
    expect(row).toBeDefined()
    expect(all('[data-testid="observe-expectations"] li').map((li) => li.textContent)).toEqual([row?.querySelector('.observe-panel__finding-say')?.textContent?.replace(/^Problem: /, '')])
  })

  it('sets the totals of two runs side by side while the run is compared, and takes them away again', () => {
    stage('hour')
    expect(q('[data-testid="observe-compare"]')).toBeNull()
    act(() => useRun.getState().compare('asDrawn'))
    settle()
    expect(text('[data-testid="observe-compare"] p')).toBe('Compared with the factory as drawn')
    const head = all('[data-testid="observe-compare"] thead th').map((el) => el.textContent)
    expect(head).toEqual(['Measure', 'This run', 'As drawn'])
    const rows = all('[data-testid="observe-compare"] tbody tr').map((row) => [...row.children].map((cell) => cell.textContent))
    const done = rows.find((row) => row[0] === 'Done')
    expect(done).toBeDefined()
    // The same scenario as drawn has no changes here: the two columns say the same.
    expect(done?.[1]).toBe(done?.[2])
    expect(rows.map((row) => row[0])).not.toContain('Longest line')
    click(button('Stop comparing'))
    expect(q('[data-testid="observe-compare"]')).toBeNull()
  })

  it('compared with a kept run whose factory has changed since, says that only its totals remain', () => {
    stage('hour')
    act(() => useRun.getState().keep('Before the change'))
    const kept = factoryOf(useDoc.getState().doc).kept[0]
    expect(kept?.name).toBe('Before the change')
    // The factory changes: the kept run cannot be worked out again, its totals are what is left of it.
    act(() => useDoc.getState().updateNode('ci', { factory: { outcomes: { passed: 1 } } }))
    act(() => void vi.advanceTimersByTime(REDO_DELAY))
    settle()
    act(() => useRun.getState().compare(kept.id))
    settle()
    const block = text('[data-testid="observe-compare"]')
    expect(block).toMatch(/^Compared with Before the change/)
    expect(block).toContain('Only the totals of this kept run remain: the factory has changed since.')
    expect(all('[data-testid="observe-compare"] thead th').map((el) => el.textContent)).toEqual(['Measure', 'This run', 'Kept'])
    const failed = all('[data-testid="observe-compare"] tbody tr')
      .map((row) => [...row.children].map((cell) => cell.textContent))
      .find((row) => row[0] === 'Failed')
    expect(failed?.[1]).toBe('0')
    expect(Number(failed?.[2])).toBeGreaterThan(0)
  })
})

describe('a picked row (3.5 b)', () => {
  /** Picks the visit of the piece of work in hand at a shape. */
  function pickAt(station: string): void {
    const rows = listing()?.rows ?? []
    const row = rows.find((one) => one.station === station && one.type === 'visit')
    if (!row) throw new Error(`no visit at ${station}`)
    act(() => pick({ case: row.case, row: row.id }))
  }

  it('shows the visit: its title, name, piece of work, when it began, its bar and its facts; Worth a look folds', () => {
    stage('one')
    pickAt('coder')
    expect(titles()).toEqual(['Run', 'Worth a look', 'Visit'])
    expect(q('.k-section__toggle')?.getAttribute('aria-expanded')).toBe('false')
    const detail = q('[data-testid="observe-row-detail"]')
    const heading = [...(detail?.querySelectorAll('.observe-panel__heading p') ?? [])].map((el) => el.textContent)
    expect(heading[0]).toBe('Coding agent')
    expect(heading[1]).toBe('invoke_agent Coding agent')
    expect(heading[2]).toMatch(/, lap 1$/)
    expect(heading[3]).toBe('Mon 09:00, at the start')
    expect(detail?.querySelector('.observe-panel__bar')?.getAttribute('aria-label')).toMatch(/^Its time: 5\.\d min: working /)
    expect(detail?.querySelectorAll('.observe-panel__bar-part').length).toBeGreaterThan(0)
    expect(fact('Took')).toMatch(/^5\.\d min: working 5\.\d min$/)
    expect(fact('Ended')).toBe('done')
    expect(fact('Worked by')).toBe('an agent')
    expect(fact('Cost')).toBe('$0.50, $0.54 with the rows under it')
    // In the order the Summary lists them.
    expect(fact('Calls')).toBe('2 model calls, 1 context read, 1 memory write')
    expect(fact('Came by')).toBe('the connector from Chat message')
    expect(fact('Went on')).toBe('to CI pipeline')
  })

  it('"Show its properties" selects the shape and shows Design', () => {
    stage('one')
    pickAt('ci')
    click(button('Show its properties'))
    expect(useUI.getState().selection.nodeIds).toEqual(['ci'])
    expect(useUI.getState().sidePanel).toBe('design')
  })

  it('"Show its properties" pressed from the keyboard puts the keyboard on the properties it asked for', () => {
    // The Design tab's properties, as the side panel has them beside the view's tab: a stand-in with one field.
    const side = document.createElement('div')
    side.className = 'side'
    side.innerHTML = '<div class="insp"><input aria-label="Name" /></div>'
    document.body.append(side)
    try {
      stage('one')
      pickAt('ci')
      const properties = button('Show its properties')
      act(() => properties?.focus())
      expect(document.activeElement).toBe(properties)
      click(properties)
      expect(useUI.getState().selection.nodeIds).toEqual(['ci'])
      expect(useUI.getState().sidePanel).toBe('design')
      // The keyboard is not left on nothing: it is in the properties, where a shape's menu puts it.
      act(() => void vi.advanceTimersByTime(100))
      expect(document.activeElement).toBe(side.querySelector('input'))
      // A click of the pointer leaves the keyboard with the stage, as every button of the tab does.
      act(() => (document.activeElement as HTMLElement).blur())
      act(() => {
        useUI.getState().setSidePanel('view')
        useUI.getState().clearSelection()
      })
      pickAt('coder')
      click(button('Show its properties'))
      expect(useUI.getState().selection.nodeIds).toEqual(['coder'])
      act(() => void vi.advanceTimersByTime(100))
      expect(document.activeElement).toBe(document.body)
    } finally {
      side.remove()
    }
  })

  it('of a picked row and a selection, shows the one touched last', () => {
    stage('one')
    pickAt('ci')
    expect(titles()[2]).toBe('Visit')
    select(['coder'])
    expect(titles()[2]).toBe('Coding agent')
    pickAt('coder')
    expect(titles()[2]).toBe('Visit')
    select(['prod'])
    expect(titles()[2]).toBe('Production')
    // Nothing selected: the picked row is what is left.
    select([])
    expect(titles()[2]).toBe('Visit')
    act(() => pick(null))
    expect(titles()).toEqual(['Run', 'Worth a look', 'Summary'])
  })

  it('shows the Summary for the piece of work own row', () => {
    stage('one')
    const rows = listing()?.rows ?? []
    act(() => pick({ case: rows[0].case, row: rows[0].id }))
    expect(rows[0].type).toBe('work')
    expect(titles()).toEqual(['Run', 'Worth a look', 'Summary'])
    expect(fact('Lead time')).toBeDefined()
  })
})

describe('a selection on the stage (3.5 c)', () => {
  it('shows what the shape is, what the run came to there, what is there now, and its log', () => {
    stage('hour')
    select(['ci'])
    expect(titles()).toEqual(['Run', 'Worth a look', 'CI pipeline'])
    const detail = q('[data-testid="observe-shape-detail"]')
    expect(detail?.querySelector('p')?.textContent).toBe('A CI pipeline, worked by code, 4 at once')
    const visits = fact('Visits') ?? ''
    expect(visits).toMatch(/^\d+: \d+ passed, \d+ failed/)
    const count = Number(visits.split(':')[0])
    expect(fact('Took')).toBe('2 min typical, 2 min slow')
    expect(fact('In line')).toBe('nothing waited here')
    expect(fact('Busy')).toMatch(/^\d+% of its 4$/)
    expect(fact('Cost')).toBe('none')
    expect(text('[data-testid="observe-now"] h4')).toMatch(/^Now, Mon \d\d:\d\d$/)
    expect(text('[data-testid="observe-log"] h4')).toBe(`Log, ${count} visits`)
    const lines = all('.observe-panel__logline')
    expect(lines).toHaveLength(count)
    // The latest first.
    const times = lines.map((line) => line.firstElementChild?.textContent ?? '')
    expect([...times].sort().reverse()).toEqual(times)
    // One Tab stop: the first line.
    expect(lines.filter((line) => line.tabIndex === 0)).toHaveLength(1)
  })

  it('"Failed only" keeps the visits that failed', () => {
    stage('hour')
    select(['ci'])
    const failed = Number(/(\d+) failed/.exec(fact('Visits') ?? '')?.[1])
    const before = all('.observe-panel__logline').length
    // A switch, as 11.4 has it, named by its words.
    const failedOnly = q<HTMLInputElement>('[data-testid="observe-log"] input[role="switch"]')
    expect(failedOnly?.closest('label')?.textContent).toBe('Failed only')
    expect(failedOnly?.checked).toBe(false)
    expect(q('[data-testid="observe-log"] .k-check')).toBeNull()
    click(failedOnly)
    expect(q<HTMLInputElement>('[data-testid="observe-log"] input[role="switch"]')?.checked).toBe(true)
    const lines = all('.observe-panel__logline')
    expect(lines).toHaveLength(failed)
    expect(lines.every((line) => line.lastElementChild?.textContent === 'failed')).toBe(true)
    expect(text('[data-testid="observe-log"] h4')).toBe(`Log, ${failed} of ${before} visits`)
  })

  it('a line of the log follows its piece of work and picks that visit', () => {
    stage('hour')
    select(['ci'])
    const line = all('.observe-panel__logline')[1]
    const work = line.children[1].textContent
    click(line)
    const { picked, detail, scope } = useObserve.getState()
    expect(scope).toBe('one')
    expect(detail).toBe('row')
    expect(picked).not.toBeNull()
    expect(useRun.getState().followCase).toBe(picked?.case)
    expect(picked?.row).toMatch(/^v\d+:ci:1$/)
    expect(reading()?.say.workName(picked?.case ?? -1)).toBe(work)
    expect(titles()[2]).toBe('Visit')
    expect(text('[data-testid="observe-row-detail"] .observe-panel__title')).toBe('CI pipeline')
  })

  it('a line of the log whose words are cut says them whole in its tooltip', () => {
    // A desk that sends every task back: "sent back with changes" is longer than the column of how a visit ended.
    stage(
      'hour',
      factoryDoc(
        [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
          { id: 'desk', label: 'Desk', by: 'code', takes: 60, varies: 0, outcomes: { changed: 1 } },
        ],
        [{ id: 'e1', from: 'src', to: 'desk' }],
      ),
    )
    select(['desk'])
    const line = all('.observe-panel__logline')[0]
    const words = [...line.children].map((cell) => cell.textContent ?? '')
    expect(words[1]).toMatch(/^Task \d+$/)
    expect(words[3]).toBe('sent back with changes')
    // The pointer over the line shows the whole line.
    act(() => void line.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    act(() => void vi.advanceTimersByTime(600))
    expect([...document.querySelectorAll('[role="tooltip"]')].map((tip) => tip.textContent)).toEqual([words.join(', ')])
  })

  it('a visit that is still under way says "so far", which its column cuts: the whole line is in its tooltip', () => {
    // A desk that takes fifty minutes for a task, and a task every ten: when the hour is up most of them are still there.
    stage(
      'hour',
      factoryDoc(
        [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
          { id: 'desk', label: 'Desk', by: 'code', workers: 1, takes: 3000, varies: 0 },
        ],
        [{ id: 'e1', from: 'src', to: 'desk' }],
      ),
    )
    select(['desk'])
    const line = all('.observe-panel__logline').find((one) => one.children[2].textContent?.endsWith(' so far'))
    if (!line) throw new Error('no visit is under way')
    const words = [...line.children].map((cell) => cell.textContent ?? '')
    expect(words[2]).toMatch(/^\d+(\.\d+)? (s|min) so far$/)
    expect(['working', 'in line']).toContain(words[3])
    act(() => void line.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    act(() => void vi.advanceTimersByTime(600))
    expect([...document.querySelectorAll('[role="tooltip"]')].map((tip) => tip.textContent)).toEqual([words.join(', ')])
  })

  it('a line of the log that fits its columns has no tooltip', () => {
    // Tasks that a desk closes: "Task 3" and "done" are short enough for their columns.
    stage(
      'hour',
      factoryDoc(
        [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
          { id: 'desk', label: 'Desk', by: 'code', takes: 60, varies: 0 },
        ],
        [{ id: 'e1', from: 'src', to: 'desk' }],
      ),
    )
    select(['desk'])
    const line = all('.observe-panel__logline')[0]
    expect(line.children[1].textContent).toMatch(/^Task \d+$/)
    expect(line.lastElementChild?.textContent).toBe('done')
    act(() => void line.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    act(() => void vi.advanceTimersByTime(600))
    expect(document.querySelectorAll('[role="tooltip"]')).toHaveLength(0)
  })

  it('the visit that failed says where it went on: nowhere, and why', () => {
    stage('hour')
    select(['ci'])
    click(q('[data-testid="observe-log"] input[role="switch"]'))
    click(all('.observe-panel__logline')[0])
    expect(titles()[2]).toBe('Visit')
    expect(fact('Ended')).toBe('failed')
    expect(fact('Went on')).toBe('nowhere: nothing leaves CI pipeline for failed')
    expect(fact('Worked by')).toMatch(/^code, \d of 4 busy$/)
  })

  it('reads the run again after a change to the factory', () => {
    stage('hour')
    expect(text('[data-testid="observe-findings"]')).toContain('ended at CI pipeline, failed')
    const before = text('[data-testid="observe-run-say"]')
    // CI never fails any more: 250 ms later the run has been worked out again, and the tab says the new one.
    act(() => useDoc.getState().updateNode('ci', { factory: { outcomes: { passed: 1 } } }))
    expect(text('[data-testid="observe-panel"] .k-status')).toBe('The factory has changed: working it out again')
    act(() => void vi.advanceTimersByTime(REDO_DELAY))
    settle()
    expect(q('[data-testid="observe-panel"] .k-status')).toBeNull()
    expect(text('[data-testid="observe-run-say"]')).not.toBe(before)
    expect(text('[data-testid="observe-run-say"]')).not.toContain('failed')
    expect(host.textContent).not.toContain('ended at CI pipeline, failed')
  })

  it('a store shows its visits by what they carried, and a read and a write in its log', () => {
    stage('one')
    select(['memory'])
    expect(fact('Visits')).toBe('2: 1 context read, 1 memory write')
    const ends = all('.observe-panel__logline').map((line) => line.lastElementChild?.textContent)
    expect(ends).toEqual(['written', 'read'])
    // Visits of a second: the log says when to the second, and the two lines do not carry the same time.
    const whens = all('.observe-panel__logline').map((line) => line.firstElementChild?.textContent ?? '')
    expect(whens.every((when) => /^\d\d:\d\d:\d\d$/.test(when))).toBe(true)
    expect(whens[0]).not.toBe(whens[1])
  })

  it('a log of thousands of visits has only the lines in view in the page', () => {
    // A request every 10 seconds for eight hours: 2,880 pieces of work, each with a visit to the coding agent.
    stage('day', plant(10))
    select(['coder'])
    const count = Number((fact('Visits') ?? '').split(':')[0].replace(/,/g, ''))
    expect(count).toBeGreaterThan(2000)
    expect(text('[data-testid="observe-log"] h4')).toBe(`Log, ${count.toLocaleString('en-US')} visits`)
    expect(all('.observe-panel__logline').length).toBeLessThan(60)
    // The list is as tall as all its lines, so the page scrolls through every one of them.
    expect(q('.observe-panel__log')?.style.height).toBe(`${count * 24}px`)
  })

  it('says in one line that a shape takes no part in a run, and that no work came to one', () => {
    stage('one')
    select(['notes'])
    expect(titles()[2]).toBe('Notes')
    expect(text('[data-testid="observe-shape-detail"]')).toMatch(/takes no part in a run$/)
    expect(q('[data-testid="observe-log"]')).toBeNull()
  })

  it('with several selected says how many and shows the first; a connector says how often it was travelled', () => {
    stage('hour')
    select(['ci', 'prod', 'coder'])
    expect(titles()[2]).toBe('CI pipeline')
    expect(text('[data-testid="observe-shape-detail"] .observe-panel__small')).toBe('3 shapes are selected. This is the first of them.')
    select([], ['e5'])
    expect(titles()[2]).toBe('Coding agent to CI pipeline')
    expect(text('[data-testid="observe-shape-detail"] p')).toBe('A hand-off from Coding agent to CI pipeline.')
    // A connector with a label is still titled by the names of its ends: "ships" does not say which connector it is.
    act(() => useDoc.getState().updateEdge('e5', { label: 'ships' }))
    select([], ['e5'])
    expect(titles()[2]).toBe('Coding agent to CI pipeline')
    expect(text('[data-testid="observe-shape-detail"] p')).toBe('A hand-off from Coding agent to CI pipeline. It is labelled "ships".')
    expect(text('[data-testid="observe-connector-passed"]')).toMatch(/^(Travelled (once|twice|\d+ times) so far|Nothing has travelled it so far), Mon \d\d:\d\d\.$/)
  })
})

describe("a look's table (3.5 d)", () => {
  it('memory and context: the stores with their reads and writes; a name selects its shape', () => {
    stage('one')
    act(() => setLook('memory'))
    // The look's table stands under the Summary and under the look's own name.
    expect(titles()).toEqual(['Run', 'Worth a look', 'Summary'])
    expect(text('[data-testid="observe-look"] h4')).toBe('Memory and context')
    expect(q('[data-testid="observe-summary"]')?.compareDocumentPosition(q('[data-testid="observe-look"]') as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    // What a look counts, it counts up to the playhead: nothing at the start, all of it at the end.
    expect(text('[data-testid="observe-look-table"] p')).toMatch(/ read nothing and wrote nothing so far\.$/)
    act(() => useRun.getState().seek(useRun.getState().run?.ended ?? 0))
    const table = q('[data-testid="observe-look-table"]')
    expect(table?.getAttribute('data-look')).toBe('memory')
    expect(table?.querySelector('p')?.textContent).toMatch(/ read once and wrote once\.$/)
    expect([...(table?.querySelectorAll('thead th') ?? [])].map((el) => el.textContent)).toEqual(['Shape', 'Reads', 'Writes'])
    const row = table?.querySelector('tbody tr')
    expect([...(row?.children ?? [])].map((el) => el.textContent)).toEqual(['Long-term memory', '1', '1'])
    click(row?.querySelector('button'))
    expect(useUI.getState().selection.nodeIds).toEqual(['memory'])
    expect(titles()[2]).toBe('Long-term memory')
  })

  it('a pressed name is a going to its shape, until the selection is made anew', () => {
    stage('one')
    act(() => setLook('memory'))
    act(() => useRun.getState().seek(useRun.getState().run?.ended ?? 0))
    click(q('[data-testid="observe-look-table"] tbody tr button'))
    expect(useUI.getState().selection.nodeIds).toEqual(['memory'])
    expect(selectedByGoing(useUI.getState().selection)).toBe(true)
    select(['memory'])
    expect(selectedByGoing(useUI.getState().selection)).toBe(false)
  })

  it('people: who waits on whom now stands over the table, as 3.5 e draws it', () => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Mailbox', role: 'source', by: 'system', makes: 'request' },
        { id: 'agent', label: 'Mail agent', by: 'agent', takes: 20, varies: 0 },
        { id: 'inbox', label: 'Inbox', role: 'wait' },
        { id: 'approver', label: 'Approver', by: 'person', workers: 1, takes: 100, varies: 0, outcomes: { approved: 1 } },
        { id: 'send', label: 'Mail tool', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'ask', from: 'agent', to: 'inbox', role: 'call', carries: 'approval' },
        { id: 'pick', from: 'inbox', to: 'approver' },
        { id: 'e2', from: 'agent', to: 'send', on: 'approved' },
      ],
    )
    stage('one', doc)
    act(() => setLook('people'))
    // While the approver has the ask and has not answered it.
    act(() => useRun.getState().seek(50))
    expect(titles()[2]).toBe('Summary')
    expect(text('[data-testid="observe-look"] h4')).toBe('People')
    const table = q('[data-testid="observe-look-table"]')
    const parts = [...(table?.children ?? [])].map((el) => (el.tagName === 'TABLE' ? 'table' : (el.querySelector('h4')?.textContent ?? 'sentence')))
    const waiting = parts.findIndex((part) => part.startsWith('Waiting on people now'))
    expect(waiting).toBeGreaterThan(-1)
    expect(parts.indexOf('table')).toBeGreaterThan(waiting)
    expect(parts.indexOf('What reached people')).toBeGreaterThan(parts.indexOf('table'))
    expect(parts[0]).toBe('sentence')
  })

  it('says what a look says when it keeps nothing', () => {
    const doc = plant()
    delete doc.edges.e2
    delete doc.edges.e4
    delete doc.nodes.memory
    stage('one', doc)
    act(() => setLook('memory'))
    expect(titles()[2]).toBe('Summary')
    expect(text('[data-testid="observe-look"] h4')).toBe('Memory and context')
    expect(host.textContent).toMatch(/read nothing and wrote nothing|No memory or context was read or written/)
    // Everything again: the Summary alone.
    act(() => setLook('all'))
    expect(q('[data-testid="observe-look"]')).toBeNull()
    expect(q('[data-testid="observe-summary"]')).not.toBeNull()
  })

  it('a look that is chosen brings its block to the top of the tab, by the tab’s own scroll; the playhead and Everything scroll nothing', () => {
    // jsdom lays nothing out: the tab scrolls, its top at 100 px, and the look's block stands 600 px under that.
    host.style.overflowY = 'auto'
    const rects = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const top = this === host ? 100 : 700
      return { left: 0, top, right: 0, bottom: top, x: 0, y: top, width: 0, height: 0, toJSON: () => ({}) }
    })
    try {
      stage('one')
      expect(host.scrollTop).toBe(0)
      act(() => setLook('memory'))
      expect(host.scrollTop).toBe(600)
      host.scrollTop = 0
      act(() => useRun.getState().seek(useRun.getState().run?.ended ?? 0))
      expect(host.scrollTop).toBe(0)
      act(() => setLook('people'))
      expect(host.scrollTop).toBe(600)
      host.scrollTop = 0
      act(() => setLook('all'))
      expect(host.scrollTop).toBe(0)
    } finally {
      rects.mockRestore()
      host.style.overflowY = ''
    }
  })
})

describe('"Fix it" and its chord (11.8)', () => {
  /** The view's commands, as the app registers them: the tab prints the chord of "Fix it", and the chord runs it. */
  let registered: string[] = []
  beforeEach(() => {
    registerViewCommands('observe', observeCommands())
    const list = splitDefs(factoryCommands())
    registerCommands(list)
    registered = list.map((command) => command.id)
  })
  afterEach(() => {
    // The other tests of this file draw the tab with no command registered: the plain thing is done there.
    unregisterCommands(registered)
    registerViewCommands('observe', [])
  })

  const rows = () => all('[data-testid="observe-findings"] > li')
  const fixButton = (li: HTMLElement) => li.querySelector<HTMLButtonElement>('[data-testid="observe-fix"] button')
  const chordOn = (li: HTMLElement) => fixButton(li)?.getAttribute('aria-keyshortcuts') ?? null
  const withFix = () => rows().filter((li) => fixButton(li) !== null)

  it('the chord is printed on the button it presses: the first fix, and after a "Show" the fix of that finding', async () => {
    // The engine's batch with an inbox, and computers the step holds while it waits: two findings, two different fixes.
    const spec = batchWithInbox()
    const doc = factoryDoc(
      [...spec.shapes, { id: 'computers', label: 'Cloud computers', by: 'system', workers: 10, takes: 10, costPerHour: 0.5 }],
      [...spec.connectors, { id: 'use', from: 'step', to: 'computers', role: 'uses' }],
    )
    act(() => {
      useDoc.getState().setDocument(doc)
      useDoc.getState().addScenario({ name: 'A week', load: 'stream', clock: { day: 0, hour: 9, lasts: 5 * 86_400, seed: 1 } })
      useRun.getState().rerun()
    })
    settle()
    act(() => {
      stop = startReading()
    })
    act(() => root.render(<ObservePanel />))
    expect(getCommand('observe.fix')?.keys).toEqual(['Shift+Z'])

    // Two fixes are offered, and they are not the same. At first the chord is on the first: that is what it applies.
    expect(withFix().map((li) => [li.getAttribute('data-code'), fixButton(li)?.querySelector('.k-btn__label')?.textContent, chordOn(li)])).toEqual([
      ['endedBadly', 'Send it to a person', 'Shift+Z'],
      ['heldMachine', 'Free its place while it waits', null],
    ])
    expect(findingToFix()?.code).toBe('endedBadly')

    // "Show" on the second: "Fix it" is about that finding now (11.8), and the chord has moved to its button.
    const second = withFix()[1]
    const show = second.querySelector<HTMLButtonElement>('button[aria-label^="Show: "]')
    click(show)
    expect(findingToFix()?.code).toBe('heldMachine')
    // The view folded the section when the "Show" selected a shape: a person opens it again.
    const toggle = q('.k-section__toggle')
    if (toggle?.getAttribute('aria-expanded') === 'false') click(toggle)
    expect(withFix().map((li) => [li.getAttribute('data-code'), chordOn(li)])).toEqual([
      ['endedBadly', null],
      ['heldMachine', 'Shift+Z'],
    ])
    expect(all('[data-testid="observe-fix"] button[aria-keyshortcuts]')).toHaveLength(1)

    // The chord's command applies the fix its button names: the ask frees its place while it waits, and no connector is drawn.
    const edges = Object.keys(useDoc.getState().doc.edges).length
    await act(async () => {
      runCommand('observe.fix')
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(Object.keys(useDoc.getState().doc.edges)).toHaveLength(edges)
    expect(useDoc.getState().doc.edges.ask.factory?.parks).toBe(true)
    expect(useUI.getState().toasts.map((toast) => toast.message).join(' ')).toContain('frees its place and what it uses while it waits')
  })
})
