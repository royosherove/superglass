// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../../commands/defs'
import { registerViewCommands } from '../../../../commands/defs/factory'
import { allCommands, installHotkeys, IS_MAC, unregisterCommands } from '../../../../commands/registry'
import { openScenario, REDO_DELAY, useRun } from '../../../../factory'
import type { Fix } from '../../../../factory/advice'
import { factoryDoc } from '../../../../factory/engine/testkit'
import type { RunFinding } from '../../../../factory/findings'
import { KEEP_ARRIVING_TITLE } from '../../../../factory/words/loadTitles'
import type { ArchDocument, ID, ScenarioChange } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { startStoreSync } from '../../../../store/sync'
import { useUI } from '../../../../store/uiStore'
import { loadSaid } from '../../scenarios'
import type { Scorecard as Score } from '../model/score'
import { whatIfsOf } from '../model/whatIf'
import type { Target } from '../model/whatIf'
import { simulateCommands } from '../commands'
import { canStage, nameWhatIf, onStage, putOnStage, tryChanges } from '../session'
import { initialSimulate, useSimulate } from '../store'
import { Card } from './Card'
import { Foot } from './Foot'
import { HereFields } from './HereFields'
import { Scorecard } from './Scorecard'

/**
 * The stage card of the Simulate view (docs/design/ai-factory-spec.md, 10.3) in a DOM without layout: what each
 * part shows for a `Scorecard` written out here, what pressing it does to the real stores, and how the numbers
 * of a selection are read and changed through Build's rows. Where things sit and how they look are checked
 * against the running app.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
// jsdom lays nothing out and so scrolls nothing: the kit's menu asks for its highlighted row to be in view.
Element.prototype.scrollIntoView ??= () => {}

/** Tickets every half hour; an agent, a reviewer in office hours, a test that can fail; a note beside them. */
function line(): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1800 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 600 },
      { id: 'model', label: 'Model', by: 'system', workers: 8, takes: 6 },
      { id: 'tests', label: 'Unit tests', by: 'code', workers: 4, takes: 90, outcomes: { passed: 0.8, failed: 0.2 } },
      { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, hours: 'office' },
      { id: 'merged', label: 'Merged', by: 'system' },
      { id: 'wiki', label: 'Wiki', role: 'none' },
    ],
    [
      { id: 'toAgent', from: 'tickets', to: 'agent' },
      { id: 'toTests', from: 'agent', to: 'tests' },
      { id: 'ask', from: 'agent', to: 'model', role: 'call', times: 3 },
      { id: 'toReviewer', from: 'tests', to: 'reviewer', on: 'passed' },
      { id: 'toMerged', from: 'reviewer', to: 'merged' },
      { id: 'about', from: 'agent', to: 'wiki', role: 'link' },
    ],
  )
  // A reviewer by its concept, as the ready-made what-ifs for reviewers find one (10.6).
  doc.nodes.reviewer.concept = 'reviewer'
  return doc
}

/** A card as `scorecard()` gives it for a week that falls behind: every part of 10.3 has something in it. */
function score(over: Partial<Score> = {}): Score {
  return {
    state: 'ready',
    scenario: 'A working week',
    covers: 'whole run',
    coversTip: 'The result of the whole run, Mon 09:00 to Sat 09:00, not of what has played so far.',
    whatIf: null,
    headline: '127 of 437 done, 32 h typical, $6.50 each',
    verdict: { kind: 'fallsBehind', tone: 'warn', say: 'Falls behind at Reviewer', more: '54 a day arrive there, 12 a day leave.', at: 'reviewer' },
    changed: null,
    tries: [],
    rows: [
      { id: 'done', label: 'Done', value: '127 of 437', detail: '25 a day' },
      { id: 'leadTime', label: 'Lead time', value: '32 h typical', detail: '2.2 days slow' },
      { id: 'waitsMost', label: 'Waits most', value: 'Reviewer', detail: '146 in line, 2.5 days', at: 'reviewer' },
      { id: 'people', label: 'People', value: '82 h', detail: '1 time for each one done' },
      { id: 'cost', label: 'Cost', value: '$6.50 each', detail: '$825, 55.9M tokens' },
    ],
    findings: [],
    dropped: '101 dropped at Filter',
    notes: ['147 still open at the end, the oldest for 2.5 days.', 'Lead time counts only the 127 that finished.'],
    problems: null,
    offers: [],
    luck: 'Run 1',
    ...over,
  }
}

const FAILED: RunFinding = { id: 'endedBadly:tests', code: 'endedBadly', level: 'bad', say: '163 tasks ended at Unit tests, failed. Nothing leaves Unit tests for failed, so the work stops there.', at: 'tests', advice: { code: 'badEndsHere', at: { node: 'tests' } } }
const WAITS: RunFinding = { id: 'waitsMost:reviewer', code: 'waitsMost', level: 'warn', say: 'Work stood in line at Reviewer for 2.5 days at the longest, with up to 146 waiting.', at: 'reviewer' }

/** A fix as the advice gives one: it renames the shape it is for, so that the test can see it was applied. */
function fix(over: Partial<Fix> = {}): Fix {
  return {
    id: 'sendBack',
    label: 'Send failed work back to Coding agent',
    say: 'Failed work now goes back to Coding agent.',
    apply: (draft) => {
      draft.nodes.tests.label = 'Unit tests, fixed'
      return { nodes: ['tests'], edges: [] }
    },
    ...over,
  }
}

let host: HTMLDivElement
let root: Root
let stopSync: () => void

const q = <T extends HTMLElement = HTMLElement>(selector: string) => host.querySelector<T>(selector)
const all = (selector: string) => [...host.querySelectorAll<HTMLElement>(selector)]
const part = (name: string) => q(`[data-part="${name}"]`)
const words = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
const button = (name: string) => all('button').find((el) => words(el) === name)
/** The number of one of Build's rows in the foot, by the property it edits. */
const field = (id: string) => q<HTMLInputElement>(`.sim-card-rowof[data-field="${id}"] input`)!
const from = (id: string) => q(`.sim-card-rowof[data-field="${id}"]`)?.dataset.from
const menuRows = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
const docs = () => useDoc.getState()
const steps = () => docs().past.length
const whatIfs = () => whatIfsOf(openScenario())
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
const settle = () => act(() => void vi.advanceTimersByTime(REDO_DELAY + 50))

function show(node: ReactNode): void {
  act(() => root.render(node))
}

function click(el: HTMLElement | null | undefined): void {
  expect(el).toBeTruthy()
  act(() => el?.click())
}

function key(el: HTMLElement, name: string, type: 'keydown' | 'keyup' = 'keydown'): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true }))
  })
}

/** A chord as the keyboard sends it: the key, where it is on the board, and what is held. */
function chord(el: HTMLElement, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  act(() => void el.dispatchEvent(event))
  act(() => void el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, cancelable: true, ...init })))
  return event
}

/** One press of a key: down and up. */
function press(el: HTMLElement, name: string): void {
  key(el, name)
  key(el, name, 'keyup')
}

/** Types into a controlled input the way React expects to hear about it. */
function type(input: HTMLInputElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    input.focus()
    setValue?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function select(nodeIds: ID[], edgeIds: ID[] = []): void {
  act(() => useUI.getState().select({ nodeIds, edgeIds }))
}

const node = (id: ID): Target => ({ node: id })
const edge = (id: ID): Target => ({ edge: id })

/** The line under the scenario's name as the card of the scenario in hand says it: the window's words for its load, with a capital. */
function loadLine(): string {
  const said = loadSaid(useDoc.getState().doc, openScenario())
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}`
}

function scorecard(over: Partial<Score> = {}, props: Partial<Parameters<typeof Scorecard>[0]> = {}): void {
  show(<Scorecard card={score(over)} load="Work keeps arriving for 5 days" short={false} working={false} whatIfId={null} canStep={false} {...props} />)
}

beforeAll(() => {
  stopSync = startStoreSync()
})

afterAll(() => {
  stopSync()
})

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] } })
  docs().setDocument(line())
  // A browser that remembers nothing of the view: the card opens in its short form.
  localStorage.removeItem('superglass.simulate')
  useSimulate.setState(initialSimulate())
  act(() => {
    // As the shell opens the view (`lifecycle.ts`): it says which part the view plays and asks for its first run.
    useUI.getState().setFactoryView('simulate')
    useRun.getState().wantPart('load')
    useRun.getState().ensure()
    vi.advanceTimersByTime(REDO_DELAY + 50)
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('the scorecard, part by part (10.3)', () => {
  it('draws every part from the data, in the order of the card, and works nothing out', () => {
    scorecard()
    const card = q('[data-testid="simulate-card"]')!
    expect(card.dataset.state).toBe('ready')
    expect(card.dataset.form).toBe('whole')
    expect(words(part('scenario'))).toContain('A working week')
    expect(words(q('.sim-card-covers'))).toContain('whole run')
    expect(words(q('.sim-card-covers'))).toContain('Mon 09:00 to Sat 09:00')
    // Part 2, the load in words, stands under the scenario and over the what-if.
    expect(words(part('load'))).toBe('Work keeps arriving for 5 days')
    expect(part('scenario')!.compareDocumentPosition(part('load')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(part('load')!.compareDocumentPosition(part('whatIf')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(words(part('whatIf'))).toBe('No what-if')
    expect(part('verdict')?.dataset.tone).toBe('warn')
    expect(words(q('.sim-card-say'))).toBe('Falls behind at Reviewer')
    expect(words(q('.sim-card-more'))).toBe('54 a day arrive there, 12 a day leave.')
    // Parts 6 and 8: three rows, the fold, then People and Cost.
    expect(all('[data-part="rows"] .sim-card-row').map((row) => words(row))).toEqual(['Done127 of 43725 a day', 'Lead time32 h typical2.2 days slow', 'Waits mostReviewer146 in line, 2.5 days'])
    expect(all('[data-part="more"] .sim-card-row').map((row) => words(row))).toEqual(['People82 h1 time for each one done', 'Cost$6.50 each$825, 55.9M tokens'])
    expect(part('rows')!.compareDocumentPosition(part('fold')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(part('fold')!.compareDocumentPosition(part('more')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(words(part('dropped'))).toBe('101 dropped at Filter')
    expect(all('[data-part="note"]').map(words)).toEqual(['147 still open at the end, the oldest for 2.5 days.', 'Lead time counts only the 127 that finished.'])
    expect(words(part('model'))).toBe('A model, not a forecast. Run 1.Run again')
    // No row says "was" while nothing is compared, and nothing offers a way back to another scenario.
    expect(q('.sim-card-was')).toBeNull()
    expect(words(card)).not.toContain('Back to')
  })

  it('says what each row was, and whether that is better or worse in words as well as in colour', () => {
    scorecard({
      whatIf: 'A second reviewer',
      changed: 'Still falls behind at Reviewer.',
      rows: [
        { id: 'done', label: 'Done', value: '127 of 437', detail: '25 a day', was: '62', better: true },
        { id: 'leadTime', label: 'Lead time', value: '32 h typical', detail: '2.2 days slow', was: '2.4 days', better: true },
        { id: 'waitsMost', label: 'Waits most', value: 'Reviewer', detail: '146 in line, 2.5 days', at: 'reviewer', was: '211', better: null },
        { id: 'people', label: 'People', value: '82 h', was: '46 h', better: false },
        { id: 'cost', label: 'Cost', value: '$6.50 each', was: '$6.50', better: null },
        { id: 'escaped', label: 'Escaped', value: '9', was: '2', better: false },
      ],
    })
    const was = (id: string) => q(`[data-row="${id}"] .sim-card-was`)
    const mark = (id: string) => was(id)?.querySelector<HTMLElement>('[role="img"]')
    // The mark points the way the number went and is named for what that means: more done is better, a
    // shorter lead time is better, more of people's time and more escaped are worse.
    expect(words(was('done'))).toBe('was 62▲')
    expect(mark('done')?.getAttribute('aria-label')).toBe('better')
    expect(words(was('leadTime'))).toBe('was 2.4 days▼')
    expect(mark('leadTime')?.getAttribute('aria-label')).toBe('better')
    expect(words(was('people'))).toBe('was 46 h▲')
    expect(mark('people')?.getAttribute('aria-label')).toBe('worse')
    expect(mark('people')?.dataset.better).toBe('no')
    expect(words(was('escaped'))).toBe('was 2▲')
    expect(mark('escaped')?.getAttribute('aria-label')).toBe('worse')
    // What cannot be called better or worse has "was" and no mark. Every row has its "was".
    expect(words(was('waitsMost'))).toBe('was 211')
    expect(mark('waitsMost')).toBeNull()
    expect(words(was('cost'))).toBe('was $6.50')
    // In a row of two lines "was" stands at the end of the second, after what says more about the number.
    expect(words(q('[data-row="leadTime"]'))).toBe('Lead time32 h typical2.2 days slowwas 2.4 days▼')
    expect(words(q('.sim-card-changed'))).toBe('Still falls behind at Reviewer.')
  })

  it('in its short form the row "Lead time" keeps its second line where its "was" is the slow one', () => {
    const slow = score().rows.map((row) => (row.id === 'leadTime' ? { ...row, value: '1.3 days typical', detail: '2.9 days slow', was: '2.3 days slow', wasIsSlow: true as const, better: false } : row))
    // The row says it in its field `wasIsSlow`: the same words without the field keep one line, the words are never read.
    scorecard({ rows: slow.map(({ wasIsSlow: _field, ...row }) => row) }, { short: true })
    expect(q('[data-row="leadTime"]')?.classList.contains('sim-card-row--two')).toBe(false)
    scorecard({ rows: slow }, { short: true })
    // This run's slow time stands beside the slow time it was: never "1.3 days typical, was 2.3 days slow" alone.
    expect(words(q('[data-row="leadTime"]'))).toBe('Lead time1.3 days typical2.9 days slowwas 2.3 days slow▲')
    expect(q('[data-row="leadTime"]')?.classList.contains('sim-card-row--two')).toBe(true)
    // The other rows keep one line each, and so does this one where its "was" is the typical time.
    expect(q('[data-row="done"]')?.classList.contains('sim-card-row--two')).toBe(false)
    expect(q('[data-row="waitsMost"]')?.classList.contains('sim-card-row--two')).toBe(false)
    scorecard({ rows: score().rows.map((row) => (row.id === 'leadTime' ? { ...row, was: '2.4 days', better: true } : row)) }, { short: true })
    expect(q('[data-row="leadTime"]')?.classList.contains('sim-card-row--two')).toBe(false)
  })

  it('in its short form is parts 1 to 7: the whole verdict, what changed, the things to try, three rows on a line each, and "More"', () => {
    scorecard(
      {
        whatIf: 'A second reviewer',
        changed: 'Reviewer waits half as long.',
        tries: [{ id: 'oneMore', label: 'Try: one more at once', changes: [] }],
        findings: [FAILED],
        rows: score().rows.map((row) => (row.id === 'leadTime' ? { ...row, was: '2.4 days', better: true } : row)),
      },
      { short: true },
    )
    expect(q('[data-testid="simulate-card"]')?.dataset.form).toBe('short')
    expect(words(part('load'))).toBe('Work keeps arriving for 5 days')
    expect(words(part('whatIf'))).toContain('What if: A second reviewer')
    expect(words(part('verdict'))).toBe('Falls behind at Reviewer54 a day arrive there, 12 a day leave.Reviewer waits half as long.')
    expect(all('[data-part="tries"] button').map(words)).toEqual(['Try: one more at once'])
    // The shape that waits most has its line beside it; "was" stands in the short form too.
    expect(all('.sim-card-row').map((row) => words(row))).toEqual(['Done127 of 437', 'Lead time32 h typicalwas 2.4 days▼', 'Waits mostReviewer, 146 in line'])
    for (const name of ['more', 'finding', 'failed', 'dropped', 'note', 'model']) expect(part(name)).toBeNull()
    expect(words(part('fold'))).toBe('More')
    expect(part('fold')?.getAttribute('aria-expanded')).toBe('false')
    click(part('fold'))
    expect(useSimulate.getState().cardFolded).toBe(false)
  })

  it('folds again from the whole form', () => {
    scorecard()
    expect(words(part('fold'))).toBe('Less')
    click(part('fold'))
    expect(useSimulate.getState().cardFolded).toBe(true)
  })

  it('gives the keys back on Esc from "Less" as from every other control, and keeps the selection', () => {
    select(['reviewer'])
    scorecard()
    const fold = part('fold')!
    // It says it is unfolded, and has no popup: to the kit it is a control like any other, and Esc leaves it.
    expect(fold.getAttribute('aria-expanded')).toBe('true')
    expect(fold.hasAttribute('aria-haspopup')).toBe(false)
    act(() => fold.focus())
    expect(document.activeElement).toBe(fold)
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => void fold.dispatchEvent(esc))
    expect(document.activeElement).not.toBe(fold)
    // The key is used up: it does not go on to the stage, where it would clear the selection.
    expect(esc.defaultPrevented).toBe(true)
    expect(useUI.getState().selection.nodeIds).toEqual(['reviewer'])
  })

  it('has the foot in both forms, under "More" when folded and over the last line when not, and holds nothing in place', () => {
    const after = () => {
      const children = [...q('[data-testid="simulate-card"]')!.children]
      return children.slice(children.indexOf(q('.sim-card-body')!) + 1).map((child) => (child as HTMLElement).dataset.part ?? child.className)
    }
    scorecard({}, { short: true, foot: <Foot targets={[]} /> })
    expect(after()).toEqual(['foot'])
    // The fold is part of the result in both forms: it stands under the third row, and folded it is the result's last line.
    expect(q('.sim-card-body')!.lastElementChild).toBe(q('.sim-card-fold'))
    scorecard({}, { foot: <Foot targets={[]} /> })
    expect(after()).toEqual(['foot', 'model'])
    expect(q('.sim-card-body')!.contains(part('fold'))).toBe(true)
    expect(q('[data-part="rows"]')!.nextElementSibling).toBe(q('.sim-card-fold'))
    // On a stage too low for the card the shell's surface scrolls: the result is never behind the foot.
    expect(q('.sim-card-pinned')).toBeNull()
    // A card with nothing of a run on it has neither.
    scorecard({ state: 'empty', rows: [], dropped: null, notes: [] })
    expect(after()).toEqual([])
  })

  it('shows two notes at most, the first two it is given', () => {
    scorecard({ notes: ['Differences under a twentieth may be luck.', '5 still open at the end, the oldest for 1.1 h.', 'Few pieces of work: different chances change this a good deal.'] })
    expect(all('[data-part="note"]').map(words)).toEqual(['Differences under a twentieth may be luck.', '5 still open at the end, the oldest for 1.1 h.'])
  })

  it('names who a line in a waiting place is for, and a click goes to that shape, the one to change', () => {
    scorecard({ rows: score().rows.map((row) => (row.id === 'waitsMost' ? { ...row, value: 'Unit tests, for Reviewer', at: 'tests', toChange: 'reviewer' } : row)) })
    expect(words(q('[data-row="waitsMost"] .sim-card-value'))).toBe('Unit tests, for Reviewer')
    click(button('Unit tests, for Reviewer'))
    expect(useUI.getState().selection.nodeIds).toEqual(['reviewer'])
    // With no shape to change named, the shape the row is about.
    scorecard()
    click(button('Reviewer'))
    expect(useUI.getState().selection.nodeIds).toEqual(['reviewer'])
  })

  it('runs the scenario again with different chances from the button after the name of the run', () => {
    scorecard()
    const seed = useRun.getState().run?.seed
    click(button('Run again'))
    settle()
    expect(useRun.getState().run?.seed).not.toBe(seed)
  })
})

describe('the findings (10.3, part 9)', () => {
  it('shows two at most, each with a mark that is also named, its sentence, and its first fix or "See"', () => {
    scorecard({ findings: [FAILED, WAITS, { ...WAITS, id: 'third', say: 'A third.' }] }, { fixes: [fix(), null, null] })
    const rows = all('[data-part="finding"]')
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.dataset.level)).toEqual(['bad', 'warn'])
    // Colour is never the only sign: the mark has a shape of its own and the level is said in words.
    expect(rows.map((row) => words(row.querySelector('.sim-card-dot')))).toEqual(['●', '▲'])
    expect(words(rows[0].querySelector('.sim-card-findingsay'))).toBe(`Went wrong: ${FAILED.say}`)
    expect(words(rows[1].querySelector('.sim-card-findingsay'))).toBe(`Worth a look: ${WAITS.say}`)
    expect(words(rows[0].querySelector('button'))).toBe('Send failed work back to Coding agent')
    expect(words(rows[1].querySelector('button'))).toBe('See')
    // The fact that work failed is the finding's to say: the first wave's line gives way to it.
    expect(part('failed')).toBeNull()
    expect(words(part('dropped'))).toBe('101 dropped at Filter')
  })

  it('applies the fix to the drawing in one undo step, selects what it changed and says what it did', () => {
    scorecard({ findings: [FAILED] }, { fixes: [fix()] })
    const before = steps()
    click(button('Send failed work back to Coding agent'))
    expect(docs().doc.nodes.tests.label).toBe('Unit tests, fixed')
    expect(steps()).toBe(before + 1)
    expect(useUI.getState().selection.nodeIds).toEqual(['tests'])
    expect(toasts()).toContain('Failed work now goes back to Coding agent.')
  })

  it('selects the shape with "See" where there is no fix, and where the fix is a place to go', () => {
    scorecard({ findings: [WAITS, FAILED] }, { fixes: [null, fix({ go: { inside: { node: 'tests' } } })] })
    expect(all('[data-part="finding"] button').map(words)).toEqual(['See', 'See'])
    click(all('[data-part="finding"] button')[1])
    expect(useUI.getState().selection.nodeIds).toEqual(['tests'])
    expect(docs().doc.nodes.tests.label).toBe('Unit tests')
    expect(useUI.getState().factoryView).toBe('simulate')
  })

  it('opens the choices of a fix as a menu', () => {
    const choices = [fix({ id: 'a', label: 'Chat message' }), fix({ id: 'b', label: 'New ticket' })]
    scorecard({ findings: [FAILED] }, { fixes: [fix({ label: 'Add a trigger in front of Unit tests', choices })] })
    click(button('Add a trigger in front of Unit tests'))
    expect(menuRows().map((row) => row.querySelector('.k-menu__label')?.textContent)).toEqual(['Chat message', 'New ticket'])
    click(menuRows()[1])
    expect(docs().doc.nodes.tests.label).toBe('Unit tests, fixed')
  })

  it('leaves what failed to the findings: the first wave’s own line is gone, with findings and without', () => {
    scorecard()
    expect(part('failed')).toBeNull()
    expect(words(q('[data-testid="simulate-card"]'))).not.toContain('with no way on')
    // What was dropped is said by no finding, and stays.
    expect(words(part('dropped'))).toBe('101 dropped at Filter')
  })
})

describe('the what-if on the stage (10.3, part 3)', () => {
  const tried = (): ID => {
    act(() => tryChanges([{ target: node('reviewer'), set: { workers: 2 } }]))
    return onStage()!.id
  }
  const arrows = () => all('.sim-card-steps > button') as HTMLButtonElement[]
  const plus = () => q<HTMLButtonElement>('[data-sim-whatifs] button')!

  it('has nothing to step to in a scenario with no what-if', () => {
    scorecard()
    expect(arrows().map((el) => el.disabled)).toEqual([true, true])
  })

  it('steps to the what-if before and after', () => {
    const id = tried()
    act(() => putOnStage(null))
    scorecard({}, { canStep: true })
    click(arrows()[1])
    expect(onStage()?.id).toBe(id)
    click(arrows()[0])
    expect(onStage()).toBeNull()
  })

  it('turns its name into a field on a press, keeps what was typed on Enter and the old name on Esc', () => {
    const id = tried()
    const draw = () => scorecard({ whatIf: onStage()?.name ?? null }, { whatIfId: id, canStep: true })
    draw()
    expect(words(part('whatIf'))).toBe('What if: Reviewer: 2 at once')
    click(button('What if: Reviewer: 2 at once'))
    const input = q<HTMLInputElement>('.sim-card-name input')!
    expect(input.value).toBe('Reviewer: 2 at once')
    expect(document.activeElement).toBe(input)
    type(input, 'A second reviewer')
    key(input, 'Enter')
    expect(onStage()?.name).toBe('A second reviewer')
    expect(q('.sim-card-name')).toBeNull()

    draw()
    click(button('What if: A second reviewer'))
    type(q<HTMLInputElement>('.sim-card-name input')!, 'Never mind')
    key(q<HTMLInputElement>('.sim-card-name input')!, 'Escape')
    expect(onStage()?.name).toBe('A second reviewer')
    expect(q('.sim-card-name')).toBeNull()
  })

  describe('when its what-if is given another name while the field is open', () => {
    const input = () => q<HTMLInputElement>('.sim-card-name input')
    let id = ''
    const draw = () => scorecard({ whatIf: onStage()?.name ?? null }, { whatIfId: id, canStep: true })
    const givenAnother = () => {
      act(() => nameWhatIf(id, 'One more reader'))
      draw()
    }

    beforeEach(() => {
      id = tried()
      draw()
      click(button('What if: Reviewer: 2 at once'))
    })

    it.each([
      ['Enter', () => key(input()!, 'Enter')],
      ['a press elsewhere', () => act(() => input()!.blur())],
    ])('shows that name, whole selected, and keeps it on %s with nothing typed: no step of Undo is made', (_, leave) => {
      givenAnother()
      expect([input()!.value, input()!.selectionStart, input()!.selectionEnd]).toEqual(['One more reader', 0, 15])
      const before = steps()
      leave()
      expect(input()).toBeNull()
      expect(onStage()?.name).toBe('One more reader')
      expect(steps()).toBe(before)
    })

    it('keeps that name on Esc, whatever was typed', () => {
      type(input()!, 'Half a na')
      givenAnother()
      expect(input()!.value).toBe('Half a na')
      key(input()!, 'Escape')
      expect(onStage()?.name).toBe('One more reader')
    })

    it('takes the first name again where a person typed it', () => {
      givenAnother()
      type(input()!, 'Reviewer: 2 at once')
      key(input()!, 'Enter')
      expect(onStage()?.name).toBe('Reviewer: 2 at once')
    })
  })

  it('takes the keyboard for the name when the view asks for it', () => {
    const id = tried()
    scorecard({ whatIf: 'Reviewer: 2 at once' }, { whatIfId: id, canStep: true })
    expect(q('.sim-card-name')).toBeNull()
    act(() => useSimulate.getState().ask('name'))
    expect(document.activeElement).toBe(q('.sim-card-name input'))
  })

  it('closes the name with a toast when its what-if goes away while it is typed (5.6)', () => {
    const id = tried()
    const draw = () => scorecard({ whatIf: onStage()?.name ?? null }, { whatIfId: onStage()?.id ?? null, canStep: true })
    draw()
    click(button('What if: Reviewer: 2 at once'))
    type(q<HTMLInputElement>('.sim-card-name input')!, 'Two rev')
    // An undo from the menu, the agent or another tab takes the what-if away under the cursor.
    act(() => docs().undo())
    expect(whatIfs().some((whatIf) => whatIf.id === id)).toBe(false)
    draw()
    expect(q('.sim-card-name')).toBeNull()
    expect(toasts()).toContain('The what-if you were writing was removed by another change.')
  })

  it('lists the what-ifs under "+", marked for Shift+6 to find, an empty one first and then the ready-made', () => {
    scorecard()
    expect(plus().getAttribute('aria-label')).toBe('What if…')
    click(plus())
    const labels = menuRows().map((row) => row.querySelector('.k-menu__label')?.textContent)
    expect(labels.slice(0, 6)).toEqual(['An empty what-if', 'Twice the work', 'A second reviewer', 'No human review', 'A slower model', 'Free their place while waiting for people'])
    click(menuRows().find((row) => row.querySelector('.k-menu__label')?.textContent === 'A second reviewer'))
    expect(onStage()?.name).toBe('A second reviewer')
  })

  it('opens that list, its first row lit, when the view asks for the what-ifs, and for nothing else', () => {
    scorecard()
    act(() => useSimulate.getState().ask('here'))
    act(() => void vi.advanceTimersByTime(100))
    expect(plus().getAttribute('aria-expanded')).toBe('false')
    act(() => useSimulate.getState().ask('whatIfs'))
    act(() => void vi.advanceTimersByTime(100))
    expect(plus().getAttribute('aria-expanded')).toBe('true')
    expect(menuRows()[0].hasAttribute('data-active')).toBe(true)
    expect(menuRows()[0].querySelector('.k-menu__label')?.textContent).toBe('An empty what-if')
  })
})

describe('what is offered (10.3, part 5 and the other states)', () => {
  it('makes a what-if of a thing to try and puts it on the stage', () => {
    const changes: ScenarioChange[] = [{ target: node('reviewer'), set: { workers: 2 } }]
    scorecard({ tries: [{ id: 'oneMore', label: 'Try: one more at once', above: 'Reviewer has work waiting all week.', changes }] })
    expect(words(q('.sim-card-above'))).toBe('Reviewer has work waiting all week.')
    const before = steps()
    click(button('Try: one more at once'))
    expect(whatIfs().map((whatIf) => whatIf.name)).toEqual(['Reviewer: 2 at once'])
    expect(onStage()?.changes).toEqual(changes)
    // A built-in scenario was copied and changed in the same step.
    expect(steps()).toBe(before + 1)
  })

  it('offers to keep a load that was tried, beside the tries and not among them, and makes it part of the scenario', () => {
    act(() => tryChanges([{ target: node('tickets'), set: { every: 900 } }]))
    const id = onStage()!.id
    scorecard({ offers: [{ label: 'Keep this load and try fixes', action: 'keepLoad' }], tries: [{ id: 'oneMore', label: 'Try: one more at once', changes: [] }] }, { whatIfId: id })
    expect(all('[data-part="offers"] button').map(words)).toEqual(['Keep this load and try fixes'])
    expect(all('[data-part="tries"] button').map(words)).toEqual(['Try: one more at once'])
    click(button('Keep this load and try fixes'))
    expect(whatIfs()).toEqual([])
    expect(onStage()).toBeNull()
    expect(openScenario().changes.map((change) => change.set)).toEqual([{ every: 900 }])
  })

  it('says there is nothing to simulate on a new diagram, and offers Build and the examples', () => {
    scorecard(
      {
        state: 'empty',
        verdict: { kind: 'nothingTakesPart', tone: 'plain', say: 'Nothing to simulate yet', more: 'Draw a factory, or open an example.' },
        rows: [],
        dropped: null,
        notes: [],
        offers: [
          { label: 'Go to Build', action: 'build' },
          { label: 'Open an example', action: 'examples' },
        ],
      },
      { load: null },
    )
    expect(q('[data-testid="simulate-card"]')?.dataset.state).toBe('empty')
    expect(words(part('verdict'))).toBe('Nothing to simulate yetDraw a factory, or open an example.')
    // Nothing of a run stands on the card: no load, no what-if, no rows, nothing to fold, no luck.
    for (const name of ['load', 'whatIf', 'rows', 'fold', 'model']) expect(part(name)).toBeNull()
    expect(q('.sim-card-covers')).toBeNull()
    expect(all('[data-part="offers"] button').map(words)).toEqual(['Go to Build', 'Open an example'])
    click(button('Go to Build'))
    expect(useUI.getState().factoryView).toBe('build')
  })

  it('for a scenario with no load says what it sends, how its one piece of work ended, and offers a stream for the same scenario', () => {
    act(() => docs().addScenario({ name: 'One ticket, told', load: 'one', clock: { day: 0, hour: 9, lasts: 0, seed: 1 }, starts: [{ at: { node: 'tickets' }, when: 0, kind: 'task' }] }))
    const id = docs().doc.factory?.scenarios[0]?.id ?? null
    act(() => useUI.getState().setScenario(id))
    scorecard(
      { state: 'onePiece', scenario: 'One ticket, told', headline: 'Done in 23 min, $1.31', verdict: { kind: 'allDone', tone: 'plain', say: 'This scenario sends one piece of work', more: 'There is nothing to queue.' }, offers: [{ label: KEEP_ARRIVING_TITLE, action: 'stream' }] },
      { load: 'One piece of work', noLoad: 'onePiece', foot: <Foot targets={[]} /> },
    )
    expect(q('[data-testid="simulate-card"]')?.dataset.state).toBe('onePiece')
    expect(words(part('scenario'))).toBe('One ticket, told')
    expect(words(part('load'))).toBe('One piece of work')
    expect(words(part('noLoad'))).toBe('This scenario sends one piece of work. There is nothing to queue.')
    expect(words(part('headline'))).toBe('Done in 23 min, $1.31')
    // No what-if line, no rows, no foot, nothing to fold: the one button.
    for (const name of ['whatIf', 'rows', 'foot', 'fold', 'model', 'verdict']) expect(part(name)).toBeNull()
    expect(all('button').map(words)).toEqual(['One ticket, told', KEEP_ARRIVING_TITLE])
    click(button(KEEP_ARRIVING_TITLE))
    expect(openScenario().load).toBe('stream')
    expect(openScenario().name).toBe('One ticket, told')
    expect(openScenario().id).toBe(id)
  })

  it('for a tour says that nothing travels, over the same button', () => {
    scorecard({ state: 'tour', scenario: 'The platform, part by part', rows: [], offers: [{ label: KEEP_ARRIVING_TITLE, action: 'stream' }] }, { load: 'A tour', noLoad: 'tour' })
    expect(q('[data-testid="simulate-card"]')?.dataset.state).toBe('tour')
    expect(words(part('noLoad'))).toBe('This scenario is a tour of the drawing: nothing travels.')
    expect(part('headline')).toBeNull()
    expect(all('button').map(words)).toEqual(['The platform, part by part', KEEP_ARRIVING_TITLE])
  })

  it('says what will not run on the card of a scenario with no load too', () => {
    scorecard({ state: 'onePiece', problems: '1 thing will not run. See it in Build.', headline: 'Done in 23 min, $1.31' }, { load: 'One piece of work', noLoad: 'onePiece' })
    expect(words(part('problems'))).toBe('1 thing will not run. See it in Build.')
    expect(part('problems')!.compareDocumentPosition(part('noLoad')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    click(button('1 thing will not run. See it in Build.'))
    expect(useUI.getState().factoryView).toBe('build')
  })

  it('runs for a week where nothing finished in a day', () => {
    scorecard({ offers: [{ label: 'Run for a week', action: 'week' }] })
    click(button('Run for a week'))
    expect(openScenario().clock.lasts).toBe(5 * 86_400)
  })

  it('says "Too short to tell" in a plain tone, the two times of the run under it, and offers the week in the short form too', () => {
    scorecard(
      {
        verdict: { kind: 'tooShort', tone: 'plain', say: 'Too short to tell', more: 'work takes about 7 h here and the run lasts 8 h. Change "Runs for" under Load.' },
        tries: [],
        offers: [{ label: 'Run for a week', action: 'week' }],
      },
      { short: true },
    )
    expect(part('verdict')!.getAttribute('data-tone')).toBe('plain')
    expect([...part('verdict')!.children].map(words)).toEqual(['Too short to tell', 'work takes about 7 h here and the run lasts 8 h. Change "Runs for" under Load.'])
    expect(part('tries')).toBeNull()
    expect(all('[data-part="offers"] button').map(words)).toEqual(['Run for a week'])
    click(button('Run for a week'))
    expect(openScenario().clock.lasts).toBe(5 * 86_400)
  })

  it('opens Build on the shape where work stops moving', () => {
    scorecard({
      verdict: { kind: 'stalled', tone: 'bad', say: 'Stops moving at Reviewer', more: '12 pieces of work wait there for something that never comes.', at: 'reviewer' },
      offers: [{ label: 'See it in Build', action: 'build' }],
    })
    click(button('See it in Build'))
    expect(useUI.getState().factoryView).toBe('build')
    expect(useUI.getState().selection.nodeIds).toEqual(['reviewer'])
  })

  it('says "Working it out…" once before the first run has been read', () => {
    scorecard({ verdict: { kind: 'workingOut', tone: 'plain', say: 'Working it out…' }, rows: [], dropped: null, notes: [] }, { working: true })
    expect(all('[role="status"]').map(words)).toEqual(['Working it out…'])
    // Nothing has been read that "whole run" could be said of.
    expect(q('.sim-card-covers')).toBeNull()
    expect(words(part('verdict'))).toBe('Working it out…')
  })

  it('says over the verdict what will not run, as a button that goes to Build', () => {
    scorecard({ problems: '3 things will not run. See them in Build.', offers: [{ label: 'Go to Build', action: 'build' }] })
    const body = q('.sim-card-body')!
    expect(words(part('problems'))).toBe('3 things will not run. See them in Build.')
    expect([...body.children].indexOf(part('problems')!)).toBeLessThan([...body.children].indexOf(part('verdict')!))
    click(button('3 things will not run. See them in Build.'))
    expect(useUI.getState().factoryView).toBe('build')
  })

  it('keeps the last numbers while the run is worked out again, and says so', () => {
    scorecard({}, { working: true })
    const card = q('[data-testid="simulate-card"]')!
    expect(card.getAttribute('aria-busy')).toBe('true')
    expect(card.classList.contains('sim-card--working')).toBe(true)
    expect(words(card.querySelector('[role="status"]'))).toBe('Working it out…')
    expect(card.querySelector('[role="progressbar"]')).not.toBeNull()
    expect(all('.sim-card-row')).toHaveLength(5)
    // The thin bar says how far the run has been worked out once the runtime knows, and only moves until then.
    expect(card.querySelector('[role="progressbar"]')?.hasAttribute('aria-valuenow')).toBe(false)
    scorecard({}, { working: true, progress: 0.4 })
    expect(q('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('40')
  })
})

describe('the foot (10.3)', () => {
  it('with nothing selected holds one line, and neither a switch of what the shapes show nor a list of kinds', () => {
    show(<Foot targets={[]} />)
    expect(part('foot')?.dataset.holds).toBe('nothing')
    expect(words(part('foot'))).toBe('Select a shape to try a change on it.')
    expect(q('[role="radio"]')).toBeNull()
    expect(q('ul')).toBeNull()
  })

  it('with a shape selected holds its name, the first two numbers Build leads with, what is drawn, and the way back', () => {
    show(<Foot targets={[node('reviewer')]} />)
    expect(part('foot')?.dataset.holds).toBe('selection')
    expect(words(q('.sim-card-herename'))).toBe('Reviewer')
    // Build's own rows, by the names the Design tab gives them.
    expect(all('.sim-card-rowof').map((row) => row.dataset.field)).toEqual(['workers', 'takes'])
    expect(all('.sim-card-rowof .k-field__label').map(words)).toEqual(['At once', 'Takes'])
    expect(field('workers').value).toBe('1')
    expect(field('takes').value).toBe('20 min')
    expect(from('workers')).toBe('drawn')
    expect(q('.sim-card-rowof[data-field="workers"] .bf-row')?.classList.contains('is-usual')).toBe(true)
    expect(words(part('drawn'))).toBe('As drawn')
    expect(q<HTMLButtonElement>('[data-here="reset"]')?.disabled).toBe(true)
    expect(all('[data-here]').map(words)).toEqual(['Back to as drawn', 'Skip it'])
    // The ready-made changes for the selection are under a name of their own: "More" is the card's fold.
    expect(button('More')).toBeUndefined()
    click(button('More changes'))
    expect(menuRows().length).toBeGreaterThan(0)
    expect(menuRows().some((row) => row.querySelector('.k-menu__label')?.textContent === 'Closed')).toBe(true)
  })

  it('makes a what-if with the first arrow, changes the number it holds with the next, and takes it out again with "Back to as drawn"', () => {
    show(<HereFields targets={[node('agent')]} />)
    const before = steps()
    press(field('workers'), 'ArrowUp')
    expect(whatIfs().map((whatIf) => whatIf.name)).toEqual(['Coding agent: 2 at once'])
    expect(onStage()?.changes).toEqual([{ target: { node: 'agent' }, set: { workers: 2 } }])
    expect(field('workers').value).toBe('2')
    // The number in force is the what-if's: in ink with a dot, named for a screen reader, and what is drawn is said.
    expect(from('workers')).toBe('whatIf')
    expect(q('.sim-card-rowof[data-field="workers"] .bf-row')?.classList.contains('is-own')).toBe(true)
    expect(words(q('.sim-card-rowof[data-field="workers"] .sim-card-hidden'))).toBe('In this what-if.')
    expect(from('takes')).toBe('drawn')
    expect(words(part('drawn'))).toBe('drawn: 1 at once')
    expect(steps()).toBe(before + 1)

    press(field('workers'), 'ArrowUp')
    expect(onStage()?.changes).toEqual([{ target: { node: 'agent' }, set: { workers: 3 } }])
    expect(whatIfs()).toHaveLength(1)
    expect(steps()).toBe(before + 2)

    click(q('[data-here="reset"]'))
    expect(field('workers').value).toBe('1')
    expect(from('workers')).toBe('drawn')
    // 10.6, rule 3: the what-if stays in the list, with nothing in it.
    expect(whatIfs().map((whatIf) => whatIf.changes)).toEqual([[]])
    // A shape with a limit keeps one.
    press(field('workers'), 'ArrowDown')
    expect(field('workers').value).toBe('1')
  })

  it('takes one number out of the what-if with the row’s own way back, and leaves the other', () => {
    show(<HereFields targets={[node('agent')]} />)
    press(field('workers'), 'ArrowUp')
    type(field('takes'), '2 h')
    key(field('takes'), 'Enter')
    expect(onStage()?.changes).toEqual([{ target: { node: 'agent' }, set: { workers: 2, takes: 7200 } }])
    expect(words(part('drawn'))).toBe('drawn: 1 at once, takes 10 min')
    click(q('.sim-card-rowof[data-field="workers"] .bf-row__back button'))
    expect(onStage()?.changes).toEqual([{ target: { node: 'agent' }, set: { takes: 7200 } }])
    expect(field('workers').value).toBe('1')
    expect(field('takes').value).toBe('2 h')
  })

  it('says of a number the what-if holds that it is the what-if’s, and names its way back as the way to what is drawn', () => {
    show(<HereFields targets={[node('agent')]} />)
    const row = () => q('.sim-card-rowof[data-field="workers"]')!
    // As drawn: no dot before its name and no way back.
    expect(row().querySelector('.bf-dot')).toBeNull()
    expect(row().querySelector('.bf-row__back button')).toBeNull()
    press(field('workers'), 'ArrowUp')
    expect(row().querySelector('.bf-dot')?.getAttribute('aria-label')).toBe('In this what-if:')
    expect(row().querySelector('.bf-row__back button')?.getAttribute('aria-label')).toBe('Back to what is drawn: 1')
    // The other number is still as drawn.
    expect(q('.sim-card-rowof[data-field="takes"] .bf-dot')).toBeNull()
  })

  it('says which number the scenario itself holds, and leads to what is drawn with the row’s own way back', () => {
    act(() => {
      docs().addScenario({ name: 'A day with two agents', load: 'stream', clock: { day: 0, hour: 9, lasts: 8 * 3600, seed: 1 }, changes: [{ target: { node: 'agent' }, set: { workers: 2 } }] })
    })
    const id = docs().doc.factory?.scenarios[0]?.id ?? null
    act(() => {
      useUI.getState().setScenario(id)
      vi.advanceTimersByTime(REDO_DELAY + 50)
    })
    show(<HereFields targets={[node('agent')]} />)
    const back = () => q('.sim-card-rowof[data-field="workers"] .bf-row__back button')
    expect(field('workers').value).toBe('2')
    expect(from('workers')).toBe('scenario')
    // The line says whose the number is: "Back to as drawn" beside it has nothing of a what-if's to take out.
    expect(words(part('drawn'))).toBe('Scenario: 2 at once (drawn: 1)')
    expect(q<HTMLButtonElement>('[data-here="reset"]')?.disabled).toBe(true)
    // A what-if's number over the scenario's: the line still says what stands under it.
    press(field('workers'), 'ArrowUp')
    expect(field('workers').value).toBe('3')
    expect(from('workers')).toBe('whatIf')
    expect(words(part('drawn'))).toBe('Scenario: 2 at once (drawn: 1)')
    // 10.8: "Back to as drawn" takes the selection out of the what-if, and the scenario's number stands again.
    click(q('[data-here="reset"]'))
    expect(field('workers').value).toBe('2')
    expect(from('workers')).toBe('scenario')
    // The row's own way back names what is drawn and leads there: the drawn number goes into the what-if.
    expect(back()?.getAttribute('aria-label')).toBe('Back to what is drawn: 1')
    click(back())
    expect(field('workers').value).toBe('1')
    expect(from('workers')).toBe('whatIf')
    expect(onStage()?.changes).toEqual([{ target: { node: 'agent' }, set: { workers: 1 } }])
    // From a what-if's number over the scenario's it leads to what is drawn as well, not to the scenario's.
    press(field('workers'), 'ArrowUp')
    press(field('workers'), 'ArrowUp')
    expect(field('workers').value).toBe('3')
    click(back())
    expect(field('workers').value).toBe('1')
    expect(from('workers')).toBe('whatIf')
  })

  it('undoes one press in one step, and a held arrow in one step', () => {
    show(<HereFields targets={[node('agent')]} />)
    const before = steps()
    press(field('workers'), 'ArrowUp')
    expect(steps()).toBe(before + 1)
    act(() => docs().undo())
    expect(whatIfs()).toEqual([])
    expect(field('workers').value).toBe('1')

    const input = field('workers')
    for (let i = 0; i < 4; i++) key(input, 'ArrowUp')
    key(input, 'ArrowUp', 'keyup')
    expect(input.value).toBe('5')
    expect(steps()).toBe(before + 1)
    act(() => docs().undo())
    expect(field('workers').value).toBe('1')
    expect(whatIfs()).toEqual([])
  })

  it('closes the step of a held arrow when the field loses the keyboard', () => {
    show(<HereFields targets={[node('agent')]} />)
    const input = field('workers')
    act(() => input.focus())
    key(input, 'ArrowUp')
    expect(docs().inGesture()).toBe(true)
    act(() => input.blur())
    expect(docs().inGesture()).toBe(false)
  })

  it('reads a time as Build reads it, and steps it along Build’s ladder', () => {
    show(<HereFields targets={[node('agent')]} />)
    expect(field('takes').value).toBe('10 min')
    type(field('takes'), '2 h')
    key(field('takes'), 'Enter')
    expect(onStage()?.changes).toEqual([{ target: { node: 'agent' }, set: { takes: 7200 } }])
    expect(field('takes').value).toBe('2 h')
    press(field('takes'), 'ArrowUp')
    expect(onStage()?.changes[0].set).toEqual({ takes: 4 * 3600 })
    // What cannot be read puts the number in force back, and writes nothing.
    const before = steps()
    type(field('takes'), 'soon')
    key(field('takes'), 'Enter')
    expect(field('takes').value).toBe('4 h')
    expect(steps()).toBe(before)
  })

  it('leads with "Every" for a shape that starts work, and keeps its two buttons', () => {
    show(<HereFields targets={[node('tickets')]} />)
    expect(all('.sim-card-rowof').map((row) => row.dataset.field)).toEqual(['every'])
    expect(field('every').value).toBe('30 min')
    type(field('every'), '20 min')
    key(field('every'), 'Enter')
    expect(onStage()?.changes).toEqual([{ target: { node: 'tickets' }, set: { every: 1200 } }])
    expect(all('[data-here]').map(words)).toEqual(['Back to as drawn', 'Twice as often', 'Stops'])
    click(button('Twice as often'))
    expect(onStage()?.changes[0].set).toEqual({ every: 600 })
  })

  it('keeps a number that was typed for the shape it was typed for when another shape is selected', () => {
    // The foot as the card mounts it. A click on another shape changes the selection before the field hears
    // that it lost the keyboard.
    show(<Foot targets={[node('reviewer')]} />)
    type(field('takes'), '45 min')
    show(<Foot targets={[node('agent')]} />)
    expect(whatIfs().map((whatIf) => whatIf.name)).toEqual(['Reviewer: takes 45 min'])
    expect(onStage()?.changes).toEqual([{ target: { node: 'reviewer' }, set: { takes: 2700 } }])
    // The other shape shows its own number, as drawn, and nothing of what was typed.
    expect(words(q('.sim-card-herename'))).toBe('Coding agent')
    expect(field('takes').value).toBe('10 min')
    expect(from('takes')).toBe('drawn')
  })

  it('for several shapes shows the numbers they share, "Mixed" where they differ, and changes each in one step', () => {
    show(<HereFields targets={[node('agent'), node('reviewer')]} />)
    expect(words(q('.sim-card-herename'))).toBe('2 shapes')
    expect(field('workers').value).toBe('1')
    expect(field('takes').value).toBe('')
    expect(field('takes').placeholder).toBe('Mixed')
    const before = steps()
    press(field('workers'), 'ArrowUp')
    expect(onStage()?.changes).toEqual([
      { target: { node: 'agent' }, set: { workers: 2 } },
      { target: { node: 'reviewer' }, set: { workers: 2 } },
    ])
    expect(steps()).toBe(before + 1)
    type(field('takes'), '5 min')
    key(field('takes'), 'Enter')
    expect(onStage()?.changes.map((change) => change.set)).toEqual([
      { workers: 2, takes: 300 },
      { workers: 2, takes: 300 },
    ])
    expect(field('takes').value).toBe('5 min')
  })

  it('has nothing to try on a relation, or on a shape that takes no part', () => {
    show(<HereFields targets={[edge('about')]} />)
    expect(words(q('.sim-card-nothing'))).toBe('Nothing to try here.')
    expect(q('.sim-card-rowof')).toBeNull()
    expect(words(q('.sim-card-herename'))).toBe('Coding agent to Wiki')
    show(<HereFields targets={[node('wiki')]} />)
    expect(words(q('.sim-card-nothing'))).toBe('Nothing to try here.')
    expect(words(q('.sim-card-herename'))).toBe('Wiki')
  })

  it('shows "Times" and the switch for a call, and lets it go while it waits', () => {
    show(<HereFields targets={[edge('ask')]} />)
    expect(words(q('.sim-card-herename'))).toBe('Coding agent to Model')
    expect(all('.sim-card-rowof').map((row) => row.dataset.field)).toEqual(['times', 'parks'])
    expect(all('.sim-card-rowof .k-field__label').map(words)).toEqual(['Times', 'Frees its place while it waits'])
    expect(field('times').value).toBe('3')
    const toggle = () => q<HTMLInputElement>('.sim-card-rowof[data-field="parks"] [role="switch"]')!
    expect(toggle().checked).toBe(false)
    click(toggle())
    expect(onStage()?.changes).toEqual([{ target: { edge: 'ask' }, set: { parks: true } }])
    expect(onStage()?.name).toBe('Coding agent frees its place while it asks Model')
    expect(toggle().checked).toBe(true)
    expect(from('parks')).toBe('whatIf')
  })

  it('skips a shape, and takes the skip out when pressed again', () => {
    show(<HereFields targets={[node('reviewer')]} />)
    const skip = () => q<HTMLButtonElement>('[data-here="skip"]')!
    expect(skip().getAttribute('aria-pressed')).toBe('false')
    click(skip())
    expect(whatIfs().map((whatIf) => whatIf.name)).toEqual(['Reviewer is skipped'])
    expect(skip().getAttribute('aria-pressed')).toBe('true')
    click(skip())
    expect(onStage()?.changes).toEqual([])
    expect(skip().getAttribute('aria-pressed')).toBe('false')
  })

  it('says what the what-if holds for the selection where neither number shows it, instead of "As drawn"', () => {
    show(<HereFields targets={[node('reviewer')]} />)
    expect(words(part('drawn'))).toBe('As drawn')
    // A ready-made change of the list: the reviewer is closed. Its two numbers are as drawn; the shape is not.
    act(() => tryChanges([{ target: node('reviewer'), set: { hours: 'closed' } }]))
    expect(onStage()?.name).toBe('Reviewer is closed')
    expect(from('workers')).toBe('drawn')
    expect(words(part('drawn'))).toBe('In this what-if: closed')
    expect(q<HTMLButtonElement>('[data-here="reset"]')?.disabled).toBe(false)
    click(q('[data-here="reset"]'))
    expect(words(part('drawn'))).toBe('As drawn')
    expect(q<HTMLButtonElement>('[data-here="reset"]')?.disabled).toBe(true)
  })

  it('takes the keyboard in its first number when the view asks for it, and not for an asking that is past', () => {
    act(() => useSimulate.getState().ask('here'))
    act(() => void vi.advanceTimersByTime(5))
    show(<HereFields targets={[node('agent')]} />)
    expect(document.activeElement).not.toBe(field('workers'))
    act(() => useSimulate.getState().ask('here'))
    expect(document.activeElement).toBe(field('workers'))
  })

  it('keeps what is being typed through a new run, and closes it with a toast when its what-if goes away (5.6)', () => {
    show(<Card />)
    select(['agent'])
    press(field('workers'), 'ArrowUp')
    settle()
    const id = onStage()!.id
    type(field('workers'), '7')
    // The run is worked out again with other luck: the typing stays, and nothing is written.
    act(() => useRun.getState().rerun({ reseed: true }))
    settle()
    expect(field('workers').value).toBe('7')
    expect(onStage()?.changes).toEqual([{ target: { node: 'agent' }, set: { workers: 2 } }])
    // A change made elsewhere (the agent renames another shape, changes its time): the typing stays too.
    act(() => docs().updateNode('reviewer', { label: 'Second reader' }))
    settle()
    expect(field('workers').value).toBe('7')
    expect(onStage()?.changes).toEqual([{ target: { node: 'agent' }, set: { workers: 2 } }])
    // An undo from the menu takes the what-if away under the cursor.
    act(() => docs().undo())
    act(() => docs().undo())
    settle()
    expect(whatIfs().some((whatIf) => whatIf.id === id)).toBe(false)
    expect(toasts()).toContain('The what-if you were writing was removed by another change.')
    expect(field('workers').value).toBe('1')
    expect(whatIfs()).toEqual([])
  })
})

describe('a number being typed when its shape goes away (5.6)', () => {
  it('closes with a toast, and writes nothing', () => {
    show(<Card />)
    select(['agent'])
    type(field('workers'), '7')
    const before = whatIfs().length
    // Another change takes the shape out of the drawing under the cursor.
    act(() => docs().removeNodes(['agent']))
    settle()
    expect(q('.sim-card-rowof')).toBeNull()
    expect(part('foot')?.dataset.holds).toBe('nothing')
    expect(toasts()).toContain('The shape you were writing was removed by another change.')
    expect(whatIfs()).toHaveLength(before)
    expect(onStage()).toBeNull()
  })
})

describe('the keys while the cursor is in a number of the foot', () => {
  let stopKeys: () => void
  const mod = IS_MAC ? { metaKey: true } : { ctrlKey: true }

  beforeAll(() => {
    registerAllCommands()
    stopKeys = installHotkeys(window)
  })

  afterAll(() => {
    stopKeys()
    unregisterCommands(allCommands().map((command) => command.id))
  })

  it('undoes and redoes the document with the cursor still in the field, while nothing is being typed', () => {
    show(<Card />)
    select(['agent'])
    act(() => field('workers').focus())
    press(field('workers'), 'ArrowUp')
    expect(onStage()?.name).toBe('Coding agent: 2 at once')
    const undo = chord(field('workers'), { key: 'z', code: 'KeyZ', ...mod })
    expect(undo.defaultPrevented).toBe(true)
    expect(whatIfs()).toEqual([])
    expect(field('workers').value).toBe('1')
    expect(document.activeElement).toBe(field('workers'))
    chord(field('workers'), { key: 'z', code: 'KeyZ', shiftKey: true, ...mod })
    expect(whatIfs().map((whatIf) => whatIf.name)).toEqual(['Coding agent: 2 at once'])
    expect(document.activeElement).toBe(field('workers'))
    // ↑ again, as the walk does after its undo.
    chord(field('workers'), { key: 'z', code: 'KeyZ', ...mod })
    press(field('workers'), 'ArrowUp')
    expect(onStage()?.name).toBe('Coding agent: 2 at once')
  })

  it('leaves undo to the field while a number is being typed', () => {
    show(<Card />)
    select(['agent'])
    press(field('workers'), 'ArrowUp')
    const before = whatIfs().length
    type(field('workers'), '7')
    chord(field('workers'), { key: 'z', code: 'KeyZ', ...mod })
    // The what-if the arrow made is still there: the key was the field's own.
    expect(whatIfs()).toHaveLength(before)
    expect(onStage()).not.toBeNull()
  })

  it('runs the document’s undo again once the field’s own undo has taken the typing back', () => {
    show(<Card />)
    select(['agent'])
    act(() => field('workers').focus())
    press(field('workers'), 'ArrowUp')
    expect(onStage()?.name).toBe('Coding agent: 2 at once')
    // "7" after the 2: the key goes down, and the field reads 27.
    key(field('workers'), '7')
    type(field('workers'), '27')
    // The first Mod+Z is the field's own, and the browser puts its text back.
    const first = chord(field('workers'), { key: 'z', code: 'KeyZ', ...mod })
    expect(first.defaultPrevented).toBe(false)
    type(field('workers'), '2')
    expect(onStage()?.name).toBe('Coding agent: 2 at once')
    // Nothing is being typed any more: the next one takes the what-if back, and the field shows what is left.
    const second = chord(field('workers'), { key: 'z', code: 'KeyZ', ...mod })
    expect(second.defaultPrevented).toBe(true)
    expect(whatIfs()).toEqual([])
    expect(field('workers').value).toBe('1')
    expect(document.activeElement).toBe(field('workers'))
    // Leaving the field writes nothing: what was typed and taken back is no draft any more.
    act(() => field('workers').blur())
    expect(whatIfs()).toEqual([])
    expect(field('workers').value).toBe('1')
  })

  it('runs the view’s own chords from inside the field: Shift+6 lists the what-ifs, Shift+9 goes to the next, and nothing is typed', () => {
    registerViewCommands('simulate', simulateCommands())
    show(<Card />)
    select(['agent'])
    press(field('workers'), 'ArrowUp')
    settle()
    const id = onStage()!.id
    act(() => field('workers').focus())
    // The next what-if after the only one is "No what-if"; the cursor stays, and the field shows what is in force then.
    const next = chord(field('workers'), { key: '(', code: 'Digit9', shiftKey: true })
    expect(next.defaultPrevented).toBe(true)
    expect(onStage()).toBeNull()
    expect(document.activeElement).toBe(field('workers'))
    expect(field('workers').value).toBe('1')
    chord(field('workers'), { key: '*', code: 'Digit8', shiftKey: true })
    expect(onStage()?.id).toBe(id)
    expect(field('workers').value).toBe('2')
    // The list of what-ifs opens at the card's own button.
    const list = chord(field('workers'), { key: '^', code: 'Digit6', shiftKey: true })
    act(() => void vi.advanceTimersByTime(100))
    expect(list.defaultPrevented).toBe(true)
    expect(q('[data-sim-whatifs] button')?.getAttribute('aria-expanded')).toBe('true')
    expect(field('workers').value).toBe('2')
    // "%" is a share's own key: Shift+5 is left to the field.
    const percent = chord(field('workers'), { key: '%', code: 'Digit5', shiftKey: true })
    expect(percent.defaultPrevented).toBe(false)
  })

  it('switches the view with Shift+4 from inside the field, and types no "$"', () => {
    show(<Card />)
    select(['agent'])
    act(() => field('workers').focus())
    const same = chord(field('workers'), { key: '#', code: 'Digit3', shiftKey: true })
    expect(same.defaultPrevented).toBe(true)
    expect(useUI.getState().factoryView).toBe('simulate')
    expect(field('workers').value).toBe('1')
    const away = chord(field('workers'), { key: '$', code: 'Digit4', shiftKey: true })
    expect(away.defaultPrevented).toBe(true)
    expect(useUI.getState().factoryView).toBe('observe')
  })
})

describe('the card on the real run (10.3)', () => {
  it('opens in its short form: the scenario, its load in words, "No what-if", a verdict, three rows and the foot', () => {
    show(<Card />)
    const card = q('[data-testid="simulate-card"]')!
    expect(useRun.getState().status).toBe('ready')
    expect(card.dataset.state).toBe('ready')
    expect(card.dataset.form).toBe('short')
    expect(words(part('scenario'))).toContain('A working day')
    expect(words(part('load'))).toBe(loadLine())
    expect(loadLine()).toMatch(/^Work keeps arriving for a working /)
    expect(words(part('whatIf'))).toBe('No what-if')
    expect(words(q('.sim-card-say'))).not.toBe('')
    expect(all('.sim-card-row .sim-card-label').map(words)).toEqual(['Done', 'Lead time', 'Waits most'])
    expect(part('model')).toBeNull()
    expect(part('foot')?.dataset.holds).toBe('nothing')
    // Unfolded it adds People and Cost, and the line that says it is a model.
    click(part('fold'))
    expect(all('.sim-card-row .sim-card-label').map(words).slice(0, 5)).toEqual(['Done', 'Lead time', 'Waits most', 'People', 'Cost'])
    expect(words(part('model'))).toBe(`A model, not a forecast. Run ${useRun.getState().run?.seed}.Run again`)
    expect(part('foot')?.dataset.holds).toBe('nothing')
  })

  it('says the load of a scenario that lists its work', () => {
    act(() => docs().addScenario({ name: 'Forty at once', load: 'one', clock: { day: 0, hour: 9, lasts: 0, seed: 1 }, starts: [{ at: { node: 'tickets' }, when: 0, kind: 'task', count: 40 }] }))
    act(() => {
      useUI.getState().setScenario(docs().doc.factory?.scenarios[0]?.id ?? null)
      vi.advanceTimersByTime(REDO_DELAY + 50)
    })
    show(<Card />)
    expect(words(part('scenario'))).toContain('Forty at once')
    expect(words(part('load'))).toBe('40 at once')
  })

  it('for a scenario with no load shows its one piece of work and no foot, and after keeping work arriving the result of the same scenario', () => {
    act(() => docs().addScenario({ name: 'One ticket, told', load: 'one', clock: { day: 0, hour: 9, lasts: 0, seed: 1 }, starts: [{ at: { node: 'tickets' }, when: 0, kind: 'task' }] }))
    const id = docs().doc.factory?.scenarios[0]?.id ?? null
    act(() => {
      useUI.getState().setScenario(id)
      vi.advanceTimersByTime(REDO_DELAY + 50)
    })
    show(<Card />)
    select(['reviewer'])
    const card = () => q('[data-testid="simulate-card"]')!
    expect(card().dataset.form).toBe('noLoad')
    expect(card().dataset.state).toBe('onePiece')
    expect(words(part('scenario'))).toBe('One ticket, told')
    expect(words(part('load'))).toBe('One piece of work')
    expect(words(part('noLoad'))).toBe('This scenario sends one piece of work. There is nothing to queue.')
    // How the lead ended, in the strip's own sentence.
    expect(words(part('headline'))).toMatch(/^(Done in|Failed at) /)
    for (const name of ['whatIf', 'verdict', 'rows', 'fold', 'foot', 'model']) expect(part(name)).toBeNull()
    expect(all('button').map(words)).toEqual(['One ticket, told', KEEP_ARRIVING_TITLE])
    click(button(KEEP_ARRIVING_TITLE))
    settle()
    expect(openScenario().id).toBe(id)
    expect(card().dataset.form).toBe('short')
    expect(words(part('load'))).toBe(loadLine())
    expect(all('.sim-card-row .sim-card-label').map(words)).toEqual(['Done', 'Lead time', 'Waits most'])
    expect(part('foot')?.dataset.holds).toBe('selection')
  })

  it('for a tour says that nothing travels, whatever is selected', () => {
    act(() => docs().addScenario({ name: 'The line, part by part', load: 'one', clock: { day: 0, hour: 9, lasts: 0, seed: 1 }, starts: [], steps: [{ id: 'one', hops: [], say: 'Tickets arrive here.', at: { node: 'tickets' } }] }))
    act(() => {
      useUI.getState().setScenario(docs().doc.factory?.scenarios[0]?.id ?? null)
      vi.advanceTimersByTime(REDO_DELAY + 50)
    })
    show(<Card />)
    select(['reviewer'])
    expect(q('[data-testid="simulate-card"]')?.dataset.state).toBe('tour')
    expect(words(part('load'))).toBe('A tour')
    expect(words(part('noLoad'))).toBe('This scenario is a tour of the drawing: nothing travels.')
    for (const name of ['headline', 'whatIf', 'verdict', 'rows', 'fold', 'foot', 'model']) expect(part(name)).toBeNull()
    expect(all('button').map(words)).toEqual(['The line, part by part', KEEP_ARRIVING_TITLE])
  })

  it('does not move while the run plays', () => {
    show(<Card />)
    const before = host.innerHTML
    act(() => useRun.setState({ time: 3600, playing: true }))
    act(() => useRun.setState({ time: 7200 }))
    expect(host.innerHTML).toBe(before)
  })

  it('keeps the last numbers, dimmed, while the run is worked out again', () => {
    show(<Card />)
    const card = () => q('[data-testid="simulate-card"]')!
    const rows = () => all('.sim-card-row').map(words)
    const before = rows()
    expect(card().getAttribute('aria-busy')).toBeNull()
    for (const status of ['old', 'working'] as const) {
      act(() => useRun.setState({ status }))
      expect(card().getAttribute('aria-busy')).toBe('true')
      expect(words(card().querySelector('[role="status"]'))).toBe('Working it out…')
      expect(rows()).toEqual(before)
    }
    act(() => useRun.setState({ status: 'ready' }))
    expect(card().getAttribute('aria-busy')).toBeNull()
    expect(words(q('.sim-card-covers'))).toContain('whole run')
    expect(rows()).toEqual(before)
  })

  it('answers a change of the selected shape: a what-if on the stage, the run worked out again, "was" on every row', () => {
    show(<Card />)
    select(['agent'])
    expect(part('foot')?.dataset.holds).toBe('selection')
    press(field('workers'), 'ArrowUp')
    expect(words(part('whatIf'))).toContain('What if: Coding agent: 2 at once')
    settle()
    expect(q('[data-testid="simulate-card"]')?.getAttribute('aria-busy')).toBeNull()
    expect(useRun.getState().status).toBe('ready')
    expect(field('workers').value).toBe('2')
    expect(from('workers')).toBe('whatIf')
    // Once the runtime can put a what-if on the stage, the run is the what-if's and is compared with "No what-if".
    if (canStage()) {
      expect(useRun.getState().whatIf).toBe(onStage()?.id)
      expect(useRun.getState().comparing?.what).toBe('noWhatIf')
      expect(all('.sim-card-row').every((row) => /was /.test(words(row)))).toBe(true)
    }
  })

  it('is short or whole by the fold alone, and holds the numbers of what is selected in both forms', () => {
    show(<Card />)
    expect(q('[data-testid="simulate-card"]')?.dataset.form).toBe('short')
    select(['reviewer'])
    expect(part('foot')?.dataset.holds).toBe('selection')
    // "Try a change here" puts the cursor in its first number without unfolding the card.
    act(() => useSimulate.getState().ask('here'))
    expect(q('[data-testid="simulate-card"]')?.dataset.form).toBe('short')
    expect(document.activeElement).toBe(field('workers'))
    act(() => useSimulate.getState().foldCard(false))
    expect(q('[data-testid="simulate-card"]')?.dataset.form).toBe('whole')
    expect(part('foot')?.dataset.holds).toBe('selection')
  })

  it('puts the cursor in the first number when a shape is selected and the numbers are asked for in one act', () => {
    show(<Card />)
    // As Shift+Q does with nothing selected: it selects the shape to change, then asks.
    act(() => {
      useUI.getState().select({ nodeIds: ['reviewer'], edgeIds: [] })
      useSimulate.getState().ask('here')
    })
    expect(document.activeElement).toBe(field('workers'))
    // A shape selected later does not take the keyboard for an asking that is past.
    act(() => (document.activeElement as HTMLElement).blur())
    act(() => void vi.advanceTimersByTime(5))
    select(['agent'])
    expect(document.activeElement).not.toBe(field('workers'))
  })

  it('keeps the fold the person chose, whatever is asked of the card after it', () => {
    show(<Card />)
    select(['reviewer'])
    click(part('fold'))
    expect(useSimulate.getState().cardFolded).toBe(false)
    act(() => useSimulate.getState().ask('here'))
    expect(useSimulate.getState().cardFolded).toBe(false)
    expect(document.activeElement).toBe(field('workers'))
    click(part('fold'))
    act(() => useSimulate.getState().ask('here'))
    expect(useSimulate.getState().cardFolded).toBe(true)
    expect(q('[data-testid="simulate-card"]')?.dataset.form).toBe('short')
  })

  it('offers beside each of two bad ends at one shape the fix of its own outcome', () => {
    // Unit tests can fail and can be rejected, and neither has a way on.
    const doc = line()
    doc.nodes.tests.factory = { ...doc.nodes.tests.factory, outcomes: { passed: 0.6, failed: 0.2, rejected: 0.2 } }
    act(() => {
      docs().setDocument(doc)
      useRun.getState().ensure()
      vi.advanceTimersByTime(REDO_DELAY + 50)
    })
    show(<Card />)
    click(part('fold'))
    const rows = all('[data-part="finding"][data-code="endedBadly"]')
    // One row for each outcome, and the button beside it names that outcome, not the other row's.
    const ends = rows.map((row) => (/rejected/.test(words(row.querySelector('.sim-card-findingsay'))) ? 'rejected' : 'failed'))
    expect([...ends].sort()).toEqual(['failed', 'rejected'])
    rows.forEach((row, at) => expect(words(row.querySelector('button')).toLowerCase()).toContain(ends[at]))
  })

  it('keeps the keyboard on the fold when it folds and unfolds the card: it is one button whichever way it goes', () => {
    show(<Card />)
    const fold = part('fold')!
    act(() => fold.focus())
    click(fold)
    expect(q('[data-testid="simulate-card"]')?.dataset.form).toBe('whole')
    expect(part('fold')).toBe(fold)
    expect(words(fold)).toBe('Less')
    expect(document.activeElement).toBe(fold)
    click(fold)
    expect(q('[data-testid="simulate-card"]')?.dataset.form).toBe('short')
    expect(part('fold')).toBe(fold)
    expect(words(fold)).toBe('More')
    expect(document.activeElement).toBe(fold)
  })

  it('is drawn short while the keyboard is in the foot on a stage too low for the unfolded card, and as the person left it afterwards', () => {
    show(
      <div className="factory-card">
        <Card />
      </div>,
    )
    const form = () => q('[data-testid="simulate-card"]')?.dataset.form
    // The shell's surface. jsdom lays nothing out, so its two heights are said here: the unfolded card is too tall for it.
    const surface = q('.factory-card')!
    let room = 492
    Object.defineProperty(surface, 'scrollHeight', { configurable: true, get: () => (form() === 'whole' ? 709 : 408) })
    Object.defineProperty(surface, 'clientHeight', { configurable: true, get: () => room })
    select(['reviewer'])
    click(part('fold'))
    expect(form()).toBe('whole')
    // "Try a change here": the cursor is in the first number, and the result is drawn in its short form above it.
    act(() => useSimulate.getState().ask('here'))
    expect(document.activeElement).toBe(field('workers'))
    expect(form()).toBe('short')
    // The fold is still the person's.
    expect(useSimulate.getState().cardFolded).toBe(false)
    // On through the foot: nothing changes.
    act(() => q<HTMLElement>('[data-here="skip"]')!.focus())
    act(() => void vi.advanceTimersByTime(5))
    expect(form()).toBe('short')
    // The keyboard leaves the foot: the card is as the person left it.
    act(() => (document.activeElement as HTMLElement).blur())
    act(() => void vi.advanceTimersByTime(5))
    expect(form()).toBe('whole')
    // On a stage with room for the whole card it is never drawn short.
    room = 727
    act(() => useSimulate.getState().ask('here'))
    expect(document.activeElement).toBe(field('workers'))
    expect(form()).toBe('whole')
    // Another selection takes the number that had the keyboard away: the card is as the person left it then too.
    room = 492
    act(() => (document.activeElement as HTMLElement).blur())
    act(() => void vi.advanceTimersByTime(5))
    act(() => useSimulate.getState().ask('here'))
    expect(form()).toBe('short')
    // (The asking is past by then: the next shape's numbers do not take the keyboard for it.)
    act(() => void vi.advanceTimersByTime(5))
    select(['agent'])
    act(() => void vi.advanceTimersByTime(5))
    expect(document.activeElement).not.toBe(field('workers'))
    expect(form()).toBe('whole')
  })

  it('says "was" beside the rows when the run is compared with the factory as drawn', () => {
    act(() => {
      docs().addScenario({ name: 'A day with two agents', load: 'stream', clock: { day: 0, hour: 9, lasts: 8 * 3600, seed: 1 }, changes: [{ target: { node: 'agent' }, set: { takes: 3000 } }] })
    })
    const id = docs().doc.factory?.scenarios[0]?.id ?? null
    act(() => {
      useUI.getState().setScenario(id)
      vi.advanceTimersByTime(REDO_DELAY + 50)
    })
    show(<Card />)
    expect(q('.sim-card-was')).toBeNull()
    act(() => {
      useRun.getState().compare('asDrawn')
      vi.advanceTimersByTime(REDO_DELAY + 50)
    })
    expect(useRun.getState().comparing?.what).toBe('asDrawn')
    expect(all('.sim-card-was').length).toBeGreaterThan(0)
    expect(words(q('.sim-card-was'))).toMatch(/^was /)
  })
})
