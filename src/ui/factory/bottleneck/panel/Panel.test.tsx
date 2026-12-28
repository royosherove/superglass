// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../../../commands/meta'
import { registerCommands, unregisterCommands } from '../../../../commands/registry'
import { baselineReader, editableScenario, openScenario, useRun } from '../../../../factory'
import { gained, inLineAt, sayAfter } from '../../../../factory/bottleneck'
import type { Offer, Play, PlayContext, Tried } from '../../../../factory/bottleneck'
import { PUT_IN_THE_CHAT } from '../../../../factory/bottleneck/plays/most'
import { AT_REVIEWER } from '../../../../factory/bottleneck/testkit'
import { findingsOf } from '../../../../factory/findings'
import type { RunFinding } from '../../../../factory/findings'
import { verdict } from '../../../../factory/simulate'
import { cannotSay, sayKind } from '../../../../factory/waits'
import { lineAtReviewer } from '../../../../factory/waits/testkit'
import type { ScenarioChange, WhatIf } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { registerWhatIfActions } from '../../whatIfActions'
import { loadRestsOn } from '../../quietDrawing/actions'
import { RUN_AGAIN } from '../../shellWords'
import { KEEP_WHAT_IF_ROW, WRITE_WHAT_IF_DOES, WRITE_WHAT_IF_ROW } from '../../whatIfWords'
import { EDIT_TITLE, JOIN_TITLE, NO_NUMBER } from '../commands'
import * as session from '../session'
import { initialBottleneck, useBottleneck } from '../store'
import type { PlaysRow } from './model'
import { BottleneckPanel, LOOKS_SHOWN } from './Panel'
import { resetSeenOffers, useTab } from './tabState'
import { madeToSayNothing } from '../../../../model/testing/madeToSayNothing'

/*
 * The side tab "Bottleneck" (ai-factory-toc.md, T3.4) in a DOM without layout: what it draws for what the view's
 * session reads, and what a press does. The session, the playbook's rows and the sentences of the bottleneck are
 * other seats' and are held by their tests: here the session answers what each test says, so that this file
 * holds the TAB. Where things sit and how they look is seen in the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
// jsdom lays nothing out and has no scrolling: the kit's menu asks for its row to be brought into view.
Element.prototype.scrollIntoView ??= () => {}

vi.mock('../session', async (original) => {
  const actual = await original<typeof import('../session')>()
  return {
    ...actual,
    useSession: vi.fn(() => 0),
    context: vi.fn(() => null),
    plays: vi.fn(() => []),
    handNow: vi.fn(() => ({ of: 1, play: null, offer: null, tried: null })),
    wasBeside: vi.fn(() => null),
    cannotKeep: vi.fn((): string | undefined => actual.NO_WHAT_IF_SHOWN),
    tryPlay: vi.fn(() => true),
    prove: vi.fn(async () => true),
    joinPlay: vi.fn(() => true),
    cursorTo: vi.fn(),
    putAside: vi.fn(),
    keep: vi.fn(() => true),
    takeBack: vi.fn(() => true),
    askWords: vi.fn(() => PUT_IN_THE_CHAT),
  }
})
vi.mock('../../../../factory/bottleneck', async (original) => ({ ...(await original<typeof import('../../../../factory/bottleneck')>()), gained: vi.fn(() => 'same'), sayAfter: vi.fn(() => '') }))
// The reader of the record the run is compared with is the runtime's, made when it works that record out: a test hands one in.
vi.mock('../../../../factory', async (original) => ({ ...(await original<typeof import('../../../../factory')>()), baselineReader: vi.fn(() => null) }))
vi.mock('../../../../factory/waits', async (original) => ({ ...(await original<typeof import('../../../../factory/waits')>()), sayKind: vi.fn(() => 'Too few at once.'), cannotSay: vi.fn(() => []) }))

const initialRun = useRun.getState()
const AT = { node: 'reviewer' }
const TWO_AT_ONCE: ScenarioChange = { target: AT, set: { workers: 2 } }
const play = (id: string, of: Play['of'], name: string): Play => ({ id, of, name, offer: () => ({ not: '' }) })
const offer = (over: Partial<Offer> = {}): Offer => ({ why: 'Why, in this run’s numbers.', watch: 'What to watch beside it.', usual: false, at: AT, makes: 'whatIf', button: 'Try: one more at once', changes: [TWO_AT_ONCE], ...over })
const fits = (p: Play, over: Partial<Offer> = {}, tried: Tried | null = null): PlaysRow => ({ play: p, offer: offer(over), not: null, tried })
const misfit = (p: Play, not: string): PlaysRow => ({ play: p, offer: null, not, tried: null })
const triedRow = (over: Partial<Tried>): Tried => ({ whatIf: null, name: 'No what-if', play: null, by: null, totals: null, constraint: null, before: null, trial: false, ...over })

const ALL = play('allHours', 2, 'Open when work is waiting')
const LESS = play('sendLess', 2, 'Send it only what needs it')
const LET_GO = play('letGo', 2, 'Free its place while it waits')
const START = play('startLess', 3, 'Start no more than it finishes')
const MORE = play('oneMore', 4, 'One more at once')

function context(over: Partial<PlayContext> = {}): PlayContext {
  const fixture = lineAtReviewer()
  const { run, graph, reader } = fixture
  return { ...fixture, whatIf: null, verdict: verdict(run, graph, reader), constraint: AT_REVIEWER, findings: findingsOf(run, graph, reader), tried: [], kept: [], adopted: null, ...over }
}

let host: HTMLDivElement
let root: Root
let calls: Array<[string, ...unknown[]]>
/** The eleven actions a view hands the shell, each noting its call: a test that needs the three optional ones hands these in again with them. */
let handed: Parameters<typeof registerWhatIfActions>[0]

/** The rows of the kit menu that is open (it is drawn outside the tab), by what each says. */
const menuRows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"], [role="menu"] [role="menuitemcheckbox"]')]
const menuLabels = (): Array<string | null | undefined> => menuRows().map((row) => row.querySelector('.k-menu__label')?.textContent)
const menuRow = (label: string): HTMLElement => menuRows().find((row) => row.querySelector('.k-menu__label')?.textContent === label)!
const key = (el: HTMLElement, name: string): void => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
/** Types into a field as a person does: React hears of it through the event a browser sends. */
function type(input: HTMLInputElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setValue?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const all = (selector: string): HTMLElement[] => [...host.querySelectorAll<HTMLElement>(selector)]
const one = (selector: string): HTMLElement => host.querySelector<HTMLElement>(selector)!
const draw = (): void => act(() => root.render(<BottleneckPanel />))
const heading = (of: number): HTMLElement => one(`[data-testid="bottleneck-heading"][data-of="${of}"]`)
const rowOf = (key: string): HTMLElement => one(`[data-testid="bottleneck-row"][data-key="${key}"]`)

/** What the session reads, for one test: the context, the playbook's rows and what is in hand. */
function reads(ctx: PlayContext, rows: PlaysRow[], hand: { of: Play['of']; play: Play | null }): void {
  vi.mocked(session.context).mockReturnValue(ctx)
  vi.mocked(session.plays).mockReturnValue(rows)
  const row = rows.find((r) => r.play === hand.play)
  vi.mocked(session.handNow).mockReturnValue({ of: hand.of, play: hand.play, offer: row?.offer ?? null, tried: row?.tried ?? null })
}

beforeEach(() => {
  vi.clearAllMocks()
  useDoc.getState().setDocument(lineAtReviewer().doc)
  useRun.setState(initialRun, true)
  useUI.setState({ appMode: 'factory', factoryView: 'bottleneck', sidePanel: 'view', toasts: [] })
  useBottleneck.setState(initialBottleneck())
  useTab.setState({ folds: {}, misfits: {}, all: false, cannot: false, editing: null, picker: 0, renaming: null })
  resetSeenOffers()
  vi.mocked(session.askWords).mockReturnValue(PUT_IN_THE_CHAT)
  vi.mocked(session.context).mockReturnValue(null)
  vi.mocked(session.plays).mockReturnValue([])
  vi.mocked(session.handNow).mockReturnValue({ of: 1, play: null, offer: null, tried: null })
  vi.mocked(session.wasBeside).mockReturnValue(null)
  vi.mocked(session.cannotKeep).mockReturnValue(session.NO_WHAT_IF_SHOWN)
  vi.mocked(baselineReader).mockReturnValue(null)
  vi.mocked(sayAfter).mockReset().mockReturnValue('')
  vi.mocked(gained).mockImplementation((now, was) => (now.done > was.done ? 'more' : now.done < was.done ? 'less' : 'same'))
  vi.mocked(sayKind).mockReturnValue('Too few at once.')
  vi.mocked(cannotSay).mockReturnValue([])
  calls = []
  const note = (name: string) => (...args: unknown[]) => void calls.push([name, ...args])
  handed = {
    tryChanges: note('tryChanges'), tryTrials: async () => {}, putOnStage: note('putOnStage'), stepWhatIf: note('stepWhatIf'), dropWhatIf: note('dropWhatIf'),
    adoptWhatIf: note('adoptWhatIf'), keepWhatIf: note('keepWhatIf'), dropOwnChange: note('dropOwnChange'), sendStream: note('sendStream'),
    selectStation: (id) => { calls.push(['selectStation', id]); return true }, applyFix: note('applyFix'),
  }
  registerWhatIfActions(handed)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the tab "Bottleneck"', () => {
  it('says, with no run of a load to read, the session’s one sentence under the playbook’s title', () => {
    draw()
    expect(host.textContent).toContain('The playbook: the theory of constraints')
    expect(host.textContent).toContain('Nothing to try yet: this view reads a run of all the work.')
    expect(all('[data-testid="bottleneck-heading"]')).toHaveLength(0)
  })

  it('says once, first under the playbook’s title, what the load rests on where nothing in the drawing says how work runs, and nothing of it on a drawing that says work', () => {
    const ctx = context()
    const rests = () => all('[data-testid="load-rests-on-usual"]').map((el) => el.textContent)
    reads(ctx, [], { of: 1, play: null })
    draw()
    expect(ctx.run.part).toBe('load')
    expect(rests()).toEqual([])
// The same shapes with nothing of a run stored on them rest on the usual numbers.
    act(() => useDoc.getState().setDocument(madeToSayNothing(useDoc.getState().doc)))
    expect(rests()).toEqual([loadRestsOn(useDoc.getState().doc, ctx.run)])
    expect(rests()[0]).toMatch(/rests on the usual numbers/)
    expect(one('.bn-tab__playbook .k-section__body, .bn-tab__playbook').querySelector('p')?.textContent).toBe(rests()[0])
  })

  it('draws the five; the one in hand is open with its question, the row in hand is lit with its why and its whole button', () => {
    reads(context(), [fits(ALL, { button: 'Try: works all hours', usual: true }), fits(LESS), misfit(LET_GO, 'Nothing here asks a person and keeps its place.'), fits(START), fits(MORE)], { of: 2, play: ALL })
    draw()
    expect(all('[data-testid="bottleneck-heading"] .bn-tab__heading-name').map((el) => el.textContent)).toEqual(['1 Find it, settled', '2 Get the most out of it', '3 Make everything else keep its pace', '4 Add to it', '5 Look again'])
    expect(all('[data-testid="bottleneck-heading"] .bn-tab__fold').map((el) => el.getAttribute('aria-expanded'))).toEqual(['false', 'true', 'false', 'false', 'false'])
    // "1 Find it" is found: its tick's words and its answer, from the one writer of the kind.
    expect(heading(1).querySelector('.bn-tab__answer')?.textContent).toBe('Reviewer · too few at once')
    expect(heading(2).querySelector('.bn-tab__asks')?.textContent).toBe('What does it do that it need not?')
    // Folded headings say what is left, and "4 Add to it" that it costs money.
    expect(heading(3).querySelector('.bn-tab__heading-note')?.textContent).toBe(' · 1 to try')
    expect(heading(4).querySelector('.bn-tab__heading-note')?.textContent).toBe(' · costs money')

    // The row in hand is the list's cursor: a lit row, not a radio.
    const lit = all('[data-testid="bottleneck-row"].is-hand')
    expect(lit.map((el) => el.getAttribute('data-play'))).toEqual(['allHours'])
    expect(lit[0].getAttribute('aria-current')).toBe('true')
    expect(lit[0].querySelector('input[type="radio"]')).toBeNull()
    expect(lit[0].querySelector('.bn-tab__why')?.textContent).toBe('Why, in this run’s numbers.')
    expect(lit[0].textContent).toContain('Read from usual numbers.')
    expect(lit[0].querySelector('.bn-tab__act button')?.textContent).toContain('Try: works all hours')
    // Another row says its button in a word and keeps its why for when it is in hand.
    const other = rowOf('sendLess')
    expect(other.querySelector('.bn-tab__why')).toBeNull()
    expect(other.querySelector('.bn-tab__row-head .k-button, .bn-tab__row-head button[aria-label^="Try"]')?.textContent).toBe('Try')
  })

  it('keeps "Prove it" in sight under "1 Find it" once it is found, and its button tries the trials, not a what-if', () => {
    const PROVE_IT = play('prove', 1, 'Prove it')
    // As the playbook offers it: a button and no change of its own.
    reads(context(), [fits(PROVE_IT, { button: 'Prove it', changes: undefined }), fits(ALL)], { of: 2, play: ALL })
    draw()
    expect(heading(1).querySelector('.bn-tab__fold')?.getAttribute('aria-expanded')).toBe('false')
    // Found and folded, it says no "1 to try": the button says it.
    expect(heading(1).querySelector('.bn-tab__heading-note')).toBeNull()
    const button = heading(1).querySelector<HTMLElement>('.bn-tab__found button')!
    expect(button.textContent).toBe('Prove it')
    act(() => button.click())
    expect(session.prove).toHaveBeenCalledTimes(1)
    expect(session.tryPlay).not.toHaveBeenCalled()
    // Unfolded, its row's button does the same.
    act(() => heading(1).querySelector<HTMLElement>('.bn-tab__fold')!.click())
    act(() => rowOf('prove').querySelector<HTMLElement>('.bn-tab__row-head button[aria-label^="Prove it"]')!.click())
    expect(session.prove).toHaveBeenCalledTimes(2)
    expect(session.tryPlay).not.toHaveBeenCalled()
  })

  it('says why at a press on "Prove it" where its command cannot run: a button on the screen acts or says why (T7.3)', () => {
    const PROVE_IT = play('prove', 1, 'Prove it')
    registerCommands(splitDefs([{ id: 'bottleneck.prove', title: 'Prove it', group: 'Factory', run: () => void session.prove(), enabled: () => false, meta: { unavailable: 'Already tried: the trials stand under Tried' } }]))
    try {
      reads(context(), [fits(PROVE_IT, { button: 'Prove it', changes: undefined }), fits(ALL)], { of: 2, play: ALL })
      draw()
      act(() => heading(1).querySelector<HTMLElement>('.bn-tab__found button')!.click())
      expect(session.prove).not.toHaveBeenCalled()
      expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Already tried: the trials stand under Tried.'])
    } finally {
      unregisterCommands(['bottleneck.prove'])
    }
    // Where the command can run, the press runs it: the trials, through the command, as the palette's row.
    let ran = 0
    registerCommands([{ id: 'bottleneck.prove', title: 'Prove it', group: 'Factory', run: () => void ran++ }])
    try {
      act(() => heading(1).querySelector<HTMLElement>('.bn-tab__found button')!.click())
      expect(ran).toBe(1)
    } finally {
      unregisterCommands(['bottleneck.prove'])
    }
  })

  it('unfolds "do not fit here" with each reason, and a heading at a press, whatever the rule says', () => {
    reads(context(), [fits(ALL), misfit(LET_GO, 'Nothing here asks a person and keeps its place.'), fits(START)], { of: 2, play: ALL })
    draw()
    const more = heading(2).querySelector<HTMLElement>('.bn-tab__misfits .bn-tab__more')!
    expect(more.textContent).toBe('1 that does not fit here')
    expect(heading(2).querySelector('.bn-tab__misfit')).toBeNull()
    act(() => more.click())
    expect(heading(2).querySelector('.bn-tab__misfit')?.textContent).toBe('Free its place while it waitsNothing here asks a person and keeps its place.')

    act(() => heading(3).querySelector<HTMLElement>('.bn-tab__fold')!.click())
    expect(all('[data-testid="bottleneck-heading"] .bn-tab__fold').map((el) => el.getAttribute('aria-expanded'))).toEqual(['false', 'true', 'true', 'false', 'false'])
    expect(heading(3).querySelector('[data-testid="bottleneck-row"]')?.getAttribute('data-play')).toBe('startLess')
    act(() => heading(2).querySelector<HTMLElement>('.bn-tab__fold')!.click())
    expect(heading(2).querySelector('.bn-tab__fold')?.getAttribute('aria-expanded')).toBe('false')
  })

  it('opens the heading the card or a command asks for, and gives it the keyboard', () => {
    reads(context(), [fits(ALL), fits(START), fits(MORE)], { of: 2, play: ALL })
    draw()
    act(() => useBottleneck.getState().ask(4))
    expect(heading(4).querySelector('.bn-tab__fold')?.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(heading(4).querySelector('.bn-tab__fold'))
  })

  it('puts the cursor on a row at a press on its name, and tries it with Enter or with its button', () => {
    reads(context(), [fits(ALL), fits(LESS)], { of: 2, play: ALL })
    draw()
    act(() => rowOf('sendLess').querySelector<HTMLElement>('.bn-tab__name')!.click())
    expect(session.cursorTo).toHaveBeenCalledWith('sendLess')
    expect(session.tryPlay).not.toHaveBeenCalled()
    act(() => void rowOf('sendLess').querySelector<HTMLElement>('.bn-tab__name')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    expect(session.tryPlay).toHaveBeenLastCalledWith('sendLess')
    act(() => rowOf('allHours').querySelector<HTMLElement>('.bn-tab__act button')!.click())
    expect(session.tryPlay).toHaveBeenLastCalledWith('allHours')
    // The arrows move the keyboard between the rows of the list.
    const names = all('.bn-tab__rows .bn-tab__name')
    names[0].focus()
    act(() => void names[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })))
    expect(document.activeElement).toBe(names[1])
  })

  it('shows what a tried row did with its triangle, what to watch under it, and the radio of what is on the stage', () => {
    const ctx = context()
    const whatIf: WhatIf = { id: 'w1', name: 'Open when work is waiting', play: 'allHours', changes: [{ target: AT, set: { hours: 'always' } }] }
    const base = triedRow({ totals: ctx.run.totals })
    const tried = triedRow({ whatIf: 'w1', name: whatIf.name, play: 'allHours', totals: { ...ctx.run.totals, done: ctx.run.totals.done + 20 } })
    reads({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [whatIf] }, whatIf, tried: [base, tried] }, [fits(ALL, { watch: 'People’s time and what it costs.' }, tried), fits(LESS)], { of: 2, play: LESS })
    draw()
    const row = rowOf('allHours')
    expect(row.querySelector('[data-testid="bottleneck-result"]')?.textContent).toBe(`${ctx.run.totals.done + 20} done, was ${ctx.run.totals.done} ▲`)
    expect(row.querySelector('.bn-tab__triangle')?.getAttribute('aria-label')).toBe('better')
    expect(row.querySelector('.bn-tab__watch')?.textContent).toBe('People’s time and what it costs.')
    expect(row.querySelector<HTMLInputElement>('input[type="radio"]')?.checked).toBe(true)
    // No button where the result stands; "No what-if" is not the one on the stage.
    expect(row.querySelector('.bn-tab__act')).toBeNull()
    expect(one('.bn-tab__others input[type="radio"]') as HTMLInputElement).toHaveProperty('checked', false)
  })

  it('gives the keyboard to the number of a row that is being changed; up and down step its what-if through the shared Try', () => {
    const ctx = context()
    const six: WhatIf = { id: 'w6', name: 'Six reviewers', play: 'oneMore', changes: [{ target: AT, set: { workers: 6 } }] }
    reads({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [six] }, whatIf: six }, [fits(MORE)], { of: 4, play: MORE })
    useRun.setState({ whatIf: 'w6' })
    draw()
    // The example's own what-if stands in the thing's place, said by its own name, with its number.
    expect(rowOf('oneMore').querySelector('.bn-tab__name')?.textContent).toBe('One more at once · Six reviewers')
    expect(rowOf('oneMore').querySelector('.bn-tab__number')?.textContent).toBe('At once 6')
    act(() => useTab.getState().edit('oneMore'))
    const number = rowOf('oneMore').querySelector<HTMLElement>('.bn-tab__number-value')!
    expect(document.activeElement).toBe(number)
    act(() => void number.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })))
    expect(calls).toEqual([['tryChanges', [{ target: AT, set: { workers: 7 } }]]])
    act(() => void number.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })))
    expect(calls[1]).toEqual(['tryChanges', [{ target: AT, set: { workers: 5 } }]])
    // Esc on the number ends it and the keyboard stays in the row; Esc once more gives the keyboard back to the stage.
    act(() => void number.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect(useTab.getState().editing).toBeNull()
    expect(document.activeElement).toBe(rowOf('oneMore').querySelector('.bn-tab__number-value'))
    act(() => void rowOf('oneMore').querySelector<HTMLElement>('.bn-tab__number-value')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect(document.activeElement).toBe(document.body)
  })

  it('says in a row’s menu why its number cannot be changed: nothing tried yet, or no number of how many at once', () => {
    const ctx = context()
    const hours: WhatIf = { id: 'w1', name: 'Open when work is waiting', play: 'allHours', changes: [{ target: AT, set: { hours: 'always' } }] }
    reads({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [hours] } }, [fits(ALL, { changes: hours.changes }), fits(MORE)], { of: 2, play: ALL })
    // The tab folds by the scenario in hand: "4 Add to it" is unfolded by hand.
    act(() => useTab.getState().setFold(openScenario().id, 4, true))
    draw()
    const descriptionOf = (row: string): string => {
      act(() => rowOf(row).querySelector<HTMLElement>('button[aria-label^="More for"]')!.click())
      // The row that adds the thing to try says the title of its command, read from it.
      expect(menuLabels()).toContain(JOIN_TITLE)
      const item = menuRow(EDIT_TITLE)
      const said = [item.getAttribute('aria-disabled'), item.querySelector('.k-menu__desc')?.textContent].join(' | ')
      key(document.activeElement as HTMLElement, 'Escape')
      return said
    }
    // Its what-if sets hours, no number.
    expect(descriptionOf('allHours')).toBe(`true | ${NO_NUMBER}`)
    // Not tried yet: it has no what-if to change.
    expect(descriptionOf('oneMore')).toBe('true | Try it first: this changes the number its what-if sets')
  })

  it('shows Shift+Q in a row’s menu on the one row its press would go to: the thing whose what-if with a number is on the stage, else the row in hand', () => {
    registerCommands(splitDefs([{ id: 'bottleneck.play.edit', title: EDIT_TITLE, group: 'Factory', keys: ['Shift+Q'], run: () => {} }]))
    try {
      const ctx = context()
      const two: WhatIf = { id: 'w2', name: 'Two agents at once', play: 'startLess', changes: [TWO_AT_ONCE] }
      // The scenario in hand holds the what-if, as after a Try: the command reads the stage and the file.
      act(() => useDoc.getState().updateScenario(editableScenario(openScenario().id), (draft) => void (draft.whatIfs = [two])))
      const scenario = { ...ctx.scenario, whatIfs: [two] }
      const tried = triedRow({ whatIf: 'w2', name: two.name, play: 'startLess', totals: { ...ctx.run.totals, done: ctx.run.totals.done - 11 } })
      const rows = [fits(ALL, { changes: [{ target: AT, set: { hours: 'always' } }] }), fits(START, {}, tried)]
      const editOf = (row: string): string => {
        act(() => rowOf(row).querySelector<HTMLElement>('button[aria-label^="More for"]')!.click())
        const item = menuRow(EDIT_TITLE)
        const said = [item.getAttribute('aria-disabled') ?? 'false', item.getAttribute('aria-keyshortcuts') ?? 'no key', item.querySelector('.k-menu__desc')?.textContent ?? ''].join(' | ')
        key(document.activeElement as HTMLElement, 'Escape')
        return said
      }

      // Right after a Try of "Start no more than it finishes": its what-if is on the stage, and the rule has put the
      // cursor on "Open when work is waiting". A press of Shift+Q goes to the number of the row on the stage.
      reads({ ...ctx, scenario, whatIf: two, tried: [triedRow({ totals: ctx.run.totals }), tried] }, rows, { of: 2, play: ALL })
      act(() => useRun.setState({ whatIf: 'w2' }))
      draw()
      expect(editOf('startLess')).toBe('false | Shift+Q | ')
      // The row in hand says why its own cannot be changed yet, and shows no key that would act on another row.
      expect(editOf('allHours')).toBe('true | no key | Try it first: this changes the number its what-if sets')

      // "No what-if" on the stage: the press is about the row in hand, and says that row's reason. The heading of
      // the row that was tried is folded again by the rule; a person unfolds it.
      reads({ ...ctx, scenario, tried: [triedRow({ totals: ctx.run.totals }), tried] }, rows, { of: 2, play: ALL })
      act(() => useRun.setState({ whatIf: null }))
      act(() => useTab.getState().setFold(openScenario().id, 3, true))
      draw()
      expect(editOf('allHours')).toBe('true | Shift+Q | Try it first: this changes the number its what-if sets')
      expect(editOf('startLess')).toBe('false | no key | ')
    } finally {
      unregisterCommands(['bottleneck.play.edit'])
    }
  })

  it('says "costs money" beside "4 Add to it" while it is open too (T3.4, T5.1); another heading’s note is the folded one’s alone', () => {
    reads(context(), [fits(ALL), fits(LESS), fits(START), fits(MORE)], { of: 4, play: MORE })
    draw()
    expect(heading(4).querySelector('.bn-tab__fold')?.getAttribute('aria-expanded')).toBe('true')
    expect(heading(4).querySelector('.bn-tab__heading-note')?.textContent).toBe(' · costs money')
    expect(heading(4).querySelector('.bn-tab__asks')?.textContent).toBe('What would more of it get done?')
    // "2 to try" stands after a folded heading; open, its rows say it.
    expect(heading(2).querySelector('.bn-tab__heading-note')?.textContent).toBe(' · 2 to try')
    act(() => heading(2).querySelector<HTMLElement>('.bn-tab__fold')!.click())
    expect(heading(2).querySelector('.bn-tab__heading-note')).toBeNull()
  })

  it('says under "5 Look again" where the bottleneck is now in the card’s one sentence, handed the two counts of a line that moved (T6)', () => {
    const ctx = context()
    const other = lineAtReviewer()
    const whatIf: WhatIf = { id: 'w2', name: 'Two agents at once', play: 'startLess', changes: [TWO_AT_ONCE] }
    const was = { whatIf: null, name: 'No what-if', ground: '', summary: { totals: other.run.totals } as never, constraint: AT_REVIEWER }
    vi.mocked(session.wasBeside).mockReturnValue(was)
    vi.mocked(sayAfter).mockReturnValue('Less gets done: 97, was 108. The line moved to Coding agents: 546 in line, was 185.')
    reads({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [whatIf] }, whatIf }, [fits(START)], { of: 5, play: null })
    // Both records are held, whole: the run on the stage and the one it is compared with, each with its reader.
    useRun.setState({ run: ctx.run, status: 'ready', whatIf: 'w2', comparing: { what: 'noWhatIf', name: 'No what-if', summary: { totals: other.run.totals } as never, run: other.run } })
    vi.mocked(baselineReader).mockReturnValue(other.reader)
    draw()
    expect(heading(5).querySelector('.bn-tab__again .bn-tab__why')?.textContent).toBe('Less gets done: 97, was 108. The line moved to Coding agents: 546 in line, was 185.')
    // The counts are the card's: the pieces of work in line at the end of each run at the shape work waited at for longest in the run on the stage.
    const at = ctx.run.totals.bottleneck!
    const lines = { now: inLineAt(ctx.run, ctx.graph, ctx.reader, at, ctx.run.ended), was: inLineAt(other.run, ctx.graph, other.reader, at, other.run.ended) }
    expect(lines.now).toBeGreaterThan(0)
    expect(vi.mocked(sayAfter)).toHaveBeenLastCalledWith(ctx.constraint, AT_REVIEWER, ctx.run.totals, other.run.totals, ctx.graph, lines)

    // While the record it is compared with is not held, the sentence is asked without them, as on the card.
    vi.mocked(baselineReader).mockReturnValue(null)
    useRun.setState({ comparing: { what: 'noWhatIf', name: 'No what-if', summary: { totals: other.run.totals } as never, run: null } })
    draw()
    expect(vi.mocked(sayAfter)).toHaveBeenLastCalledWith(ctx.constraint, AT_REVIEWER, ctx.run.totals, other.run.totals, ctx.graph, undefined)
  })

  it('begins with "On top of:" once the scenario has changes of its own: each with its ×, the last one takes back what was kept', () => {
    const ctx = context()
    reads({ ...ctx, scenario: { ...ctx.scenario, changes: [TWO_AT_ONCE, { target: AT, set: { takes: 900 } }] } }, [fits(ALL)], { of: 2, play: ALL })
    draw()
    const lines = all('[data-testid="bottleneck-ground"] li')
    expect(lines).toHaveLength(2)
    expect(lines[0].textContent).toContain('Reviewer: 2 at once (drawn: 1)')
    expect(host.textContent!.indexOf('On top of:')).toBeLessThan(host.textContent!.indexOf('The playbook'))
    act(() => lines[0].querySelector<HTMLElement>('button')!.click())
    expect(calls).toEqual([['dropOwnChange', 0]])
    act(() => lines[1].querySelector<HTMLElement>('button')!.click())
    expect(session.takeBack).toHaveBeenCalledTimes(1)
    // With none, the line is not there.
    reads(ctx, [fits(ALL)], { of: 2, play: ALL })
    draw()
    expect(host.textContent).not.toContain('On top of:')
  })

  it('lists the other what-ifs as radios after "No what-if", and puts one on the stage at a press', () => {
    const ctx = context()
    const own: WhatIf = { id: 'p1', name: 'Six reviewers', changes: [{ target: AT, set: { workers: 6 } }] }
    reads({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [own] } }, [fits(ALL)], { of: 2, play: ALL })
    draw()
    expect(all('.bn-tab__other-name').map((el) => el.textContent)).toEqual(['No what-if', 'Six reviewers'])
    expect(all('.bn-tab__others input[type="radio"]').map((el) => (el as HTMLInputElement).checked)).toEqual([true, false])
    act(() => all('.bn-tab__others input[type="radio"]')[1].click())
    expect(calls).toEqual([['putOnStage', 'p1']])
  })

  it('lists what the what-if on the stage holds under "Other what-ifs", a line a change, each with Simulate’s own × where the shell brings the action (T3.4)', () => {
    const ctx = context()
    const own: WhatIf = { id: 'p1', name: 'Night shift', changes: [{ target: AT, set: { workers: 6 } }, { target: AT, set: { hours: 'always' } }] }
    const idle: WhatIf = { id: 'p2', name: 'Not on the stage', changes: [TWO_AT_ONCE] }
    const empty: WhatIf = { id: 'p3', name: 'Nothing yet', changes: [] }
    const scenario = { ...ctx.scenario, whatIfs: [own, idle, empty] }
    const other = (id: string): HTMLElement => one(`[data-testid="bottleneck-other"][data-what-if="${id}"]`)

    // The shell brings no such action (a view registered without it): the lines are said, and nothing offers what cannot be done.
    reads({ ...ctx, scenario, whatIf: own }, [fits(ALL)], { of: 2, play: ALL })
    draw()
    expect([...other('p1').querySelectorAll('.bn-tab__why')].map((el) => el.textContent)).toHaveLength(2)
    expect(other('p1').querySelector('button[aria-label^="Take out"]')).toBeNull()

    const dropped: Array<[string, number]> = []
    registerWhatIfActions({ ...handed, dropWhatIfChange: (whatIf, index) => void dropped.push([whatIf, index]) })
    draw()
    const lines = [...other('p1').querySelectorAll<HTMLElement>('.bn-tab__change')]
    expect(lines).toHaveLength(2)
    expect(other('p1').querySelector('.bn-tab__changes')?.getAttribute('aria-label')).toBe('What Night shift changes')
    // Each × names the line it takes out, in the words of the one writer of a what-if's lines, as in Simulate.
    const said = lines.map((line) => line.querySelector('.bn-tab__why')?.textContent ?? '')
    expect(lines.map((line) => line.querySelector('button')?.getAttribute('aria-label'))).toEqual(said.map((line) => `Take out: ${line}`))
    act(() => lines[1].querySelector<HTMLElement>('button')!.click())
    act(() => lines[0].querySelector<HTMLElement>('button')!.click())
    expect(dropped).toEqual([['p1', 1], ['p1', 0]])
    // A what-if that is not on the stage lists nothing, and so has no ×.
    expect(other('p2').querySelector('.bn-tab__change, .bn-tab__why')).toBeNull()

    // An empty one on the stage says that nothing is in it, with nothing to take out.
    reads({ ...ctx, scenario, whatIf: empty }, [fits(ALL)], { of: 2, play: ALL })
    draw()
    expect(other('p3').textContent).toContain('Nothing in it yet.')
    expect(other('p3').querySelector('button[aria-label^="Take out"]')).toBeNull()
  })

  it('lists under a thing to try what its own what-if holds while that is on the stage, each change with Simulate’s own × (T3.4: the × beside each change of the what-if on the stage)', () => {
    const ctx = context()
    const whatIf: WhatIf = { id: 'w1', name: 'Six reviewers', play: 'allHours', changes: [{ target: AT, set: { hours: 'always' } }, TWO_AT_ONCE] }
    const tried = triedRow({ whatIf: 'w1', name: whatIf.name, play: 'allHours', totals: ctx.run.totals })
    const ground = { ...ctx, scenario: { ...ctx.scenario, whatIfs: [whatIf] }, tried: [triedRow({ totals: ctx.run.totals }), tried] }
    const rows = [fits(ALL, {}, tried), fits(LESS)]

    // The shell brings no such action (a view registered without it): the row is as it was, and nothing offers what cannot be done.
    reads({ ...ground, whatIf }, rows, { of: 2, play: LESS })
    draw()
    expect(rowOf('allHours').querySelector<HTMLInputElement>('input[type="radio"]')?.checked).toBe(true)
    expect(rowOf('allHours').querySelector('.bn-tab__changes')).toBeNull()

    const dropped: Array<[string, number]> = []
    registerWhatIfActions({ ...handed, dropWhatIfChange: (id, index) => void dropped.push([id, index]) })
    draw()
    const list = rowOf('allHours').querySelector<HTMLElement>('.bn-tab__changes')!
    // Named by the what-if's own name where that is another than the thing's.
    expect(list.getAttribute('aria-label')).toBe('What Six reviewers changes')
    const lines = [...list.querySelectorAll<HTMLElement>('.bn-tab__change')]
    const said = lines.map((line) => line.querySelector('.bn-tab__why')?.textContent ?? '')
    expect(said).toHaveLength(2)
    expect(new Set(said).size).toBe(2)
    expect(lines.map((line) => line.querySelector('button')?.getAttribute('aria-label'))).toEqual(said.map((line) => `Take out: ${line}`))
    act(() => lines[1].querySelector<HTMLElement>('button')!.click())
    expect(dropped).toEqual([['w1', 1]])
    // The what-if stands in the tab once: under its thing, not under "Other what-ifs" too.
    expect(all('[data-testid="bottleneck-other"]')).toHaveLength(0)

    // Off the stage the row lists nothing, and so has no ×.
    reads(ground, rows, { of: 2, play: LESS })
    draw()
    expect(rowOf('allHours').querySelector<HTMLInputElement>('input[type="radio"]')?.checked).toBe(false)
    expect(rowOf('allHours').querySelector('.bn-tab__changes')).toBeNull()
  })

  it('makes an empty what-if at the "+" of "Other what-ifs" through the shell’s action; its name is ready to type once its row is there, and Enter takes it', () => {
    const ctx = context()
    const made: WhatIf = { id: 'new1', name: 'New what-if', changes: [] }
    const named: Array<[string, string]> = []
    registerWhatIfActions({
      ...handed,
      // As Simulate's session makes one: written into the scenario in hand.
      newWhatIf: () => {
        calls.push(['newWhatIf'])
        useDoc.getState().updateScenario(editableScenario(openScenario().id), (draft) => {
          draft.whatIfs = [...(draft.whatIfs ?? []), made]
        })
      },
      nameWhatIf: (id, name) => void named.push([id, name]),
    })
    reads(ctx, [fits(ALL)], { of: 2, play: ALL })
    draw()
    const plus = one('.bn-tab__plus')
    expect(plus.getAttribute('aria-label')).toBe('An empty what-if')
    act(() => plus.click())
    expect(calls).toEqual([['newWhatIf']])
    // The tab reads the last whole record, which does not have the new what-if yet: its name waits for its row.
    expect(useTab.getState().renaming).toBe('new1')
    expect(host.querySelector('.bn-tab__rename input')).toBeNull()

    // The record of its run is there: its row stands under "Other what-ifs", on the stage, with the field where its name will be.
    reads({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [made] }, whatIf: made }, [fits(ALL)], { of: 2, play: ALL })
    draw()
    const field = one('.bn-tab__rename input') as HTMLInputElement
    expect(field.value).toBe('New what-if')
    expect(field.getAttribute('aria-label')).toBe('Name of the what-if')
    expect(document.activeElement).toBe(field)
    // What it holds, in the words of the one writer of a what-if's lines.
    expect(one('[data-testid="bottleneck-other"]').textContent).toContain('Nothing in it yet.')
    type(field, 'Night shift')
    key(field, 'Enter')
    expect(named).toEqual([['new1', 'Night shift']])
    expect(useTab.getState().renaming).toBeNull()
    expect(host.querySelector('.bn-tab__rename input')).toBeNull()
    // Typed with the keys: the keyboard stays on the row, on its radio.
    expect(document.activeElement).toBe(one('[data-testid="bottleneck-other"] input[type="radio"]'))
  })

  it('forgets a name that was to be typed when its what-if is gone from the scenario', () => {
    const ctx = context()
    reads(ctx, [fits(ALL)], { of: 2, play: ALL })
    act(() => useTab.getState().rename('nobody'))
    draw()
    expect(useTab.getState().renaming).toBeNull()
  })

  it('has Simulate’s menu on a row of "Other what-ifs", "Rename" and "Duplicate" where the shell brings them; Escape keeps the old name, leaving the field takes the new one', () => {
    const ctx = context()
    const own: WhatIf = { id: 'p1', name: 'Six reviewers', changes: [{ target: AT, set: { workers: 6 } }] }
    const empty: WhatIf = { id: 'p2', name: 'New what-if', changes: [] }
    // Both are what-ifs of the scenario in hand.
    useDoc.getState().updateScenario(editableScenario(openScenario().id), (draft) => {
      draft.whatIfs = [own, empty]
    })
    reads({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [own, empty] } }, [fits(ALL)], { of: 2, play: ALL })
    draw()
    // A view that hands in the eleven actions alone: no "+", and the three rows every row has.
    expect(host.querySelector('.bn-tab__plus')).toBeNull()
    act(() => one('button[aria-label="More for Six reviewers"]').click())
    expect(menuLabels()).toEqual([WRITE_WHAT_IF_ROW, 'Delete', KEEP_WHAT_IF_ROW])
    key(document.querySelector<HTMLElement>('[role="menu"]')!, 'Escape')

    const named: Array<[string, string]> = []
    registerWhatIfActions({ ...handed, newWhatIf: () => {}, nameWhatIf: (id, name) => void named.push([id, name]), copyWhatIf: (id) => void calls.push(['copyWhatIf', id]) })
    draw()
    expect(host.querySelector('.bn-tab__plus')).not.toBeNull()
    act(() => one('button[aria-label="More for Six reviewers"]').click())
    // Simulate's rows for a what-if, in its order.
    expect(menuLabels()).toEqual(['Rename', WRITE_WHAT_IF_ROW, 'Delete', 'Duplicate', KEEP_WHAT_IF_ROW])
    expect(menuRows().map((row) => row.getAttribute('aria-disabled'))).toEqual([null, null, null, null, null])
    // Under the row, the same sentence as in Simulate's tab about what writing into the drawing does.
    expect(menuRow(WRITE_WHAT_IF_ROW).querySelector('.k-menu__desc')?.textContent).toBe(WRITE_WHAT_IF_DOES)
    act(() => menuRow('Duplicate').click())
    expect(calls).toEqual([['copyWhatIf', 'p1']])

    // An empty one has nothing to write into the drawing or the scenario: both rows are greyed and say so.
    act(() => one('button[aria-label="More for New what-if"]').click())
    const greyed = menuRows().filter((row) => row.getAttribute('aria-disabled') === 'true')
    expect(greyed.map((row) => row.querySelector('.k-menu__label')?.textContent)).toEqual([WRITE_WHAT_IF_ROW, KEEP_WHAT_IF_ROW])
    for (const row of greyed) expect(row.textContent).toContain('Nothing in it yet')
    act(() => menuRow('Rename').click())
    const field = one('.bn-tab__rename input') as HTMLInputElement
    expect(document.activeElement).toBe(field)
    // The row's menu gives way to the field.
    expect(host.querySelector('button[aria-label="More for New what-if"]')).toBeNull()
    type(field, 'Thrown away')
    key(field, 'Escape')
    expect(named).toEqual([])
    expect(host.querySelector('.bn-tab__rename input')).toBeNull()

    act(() => one('button[aria-label="More for New what-if"]').click())
    act(() => menuRow('Rename').click())
    type(one('.bn-tab__rename input') as HTMLInputElement, 'Evening shift')
    act(() => (one('.bn-tab__rename input') as HTMLInputElement).blur())
    expect(named).toEqual([['p2', 'Evening shift']])
    expect(host.querySelector('.bn-tab__rename input')).toBeNull()
  })

  describe('when a what-if is given another name while its field is open', () => {
    const field = () => host.querySelector<HTMLInputElement>('.bn-tab__rename input')
    let named: Array<[string, string]> = []
    /** The tab as it reads while the what-if has this name. */
    const nameIs = (name: string) => {
      const ctx = context()
      const own: WhatIf = { id: 'p1', name, changes: [{ target: AT, set: { workers: 6 } }] }
      useDoc.getState().updateScenario(editableScenario(openScenario().id), (draft) => {
        draft.whatIfs = [own]
      })
      reads({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [own] } }, [fits(ALL)], { of: 2, play: ALL })
      draw()
    }

    beforeEach(() => {
      named = []
      registerWhatIfActions({ ...handed, nameWhatIf: (id, name) => void named.push([id, name]) })
      nameIs('Six reviewers')
      act(() => useTab.getState().rename('p1'))
    })

    it.each([
      ['Enter', () => key(field()!, 'Enter')],
      ['a press elsewhere', () => act(() => field()!.blur())],
    ])('shows that name, whole selected, and on %s with nothing typed writes none', (_, leave) => {
      act(() => nameIs('Half a dozen'))
      expect([field()!.value, field()!.selectionStart, field()!.selectionEnd]).toEqual(['Half a dozen', 0, 12])
      leave()
      expect(field()).toBeNull()
      expect(named).toEqual([])
    })

    it('writes none on Escape, whatever was typed', () => {
      type(field()!, 'Half a na')
      act(() => nameIs('Half a dozen'))
      expect(field()!.value).toBe('Half a na')
      key(field()!, 'Escape')
      expect(named).toEqual([])
    })

    it('takes the first name again where a person typed it', () => {
      act(() => nameIs('Half a dozen'))
      type(field()!, 'Six reviewers')
      key(field()!, 'Enter')
      expect(named).toEqual([['p1', 'Six reviewers']])
    })
  })

  it('ends the picker of things to try with "An empty what-if" where the shell can make one: every thing by its heading before it, what does not fit greyed', () => {
    reads(context(), [fits(ALL), misfit(LET_GO, 'Nothing here asks a person and keeps its place.'), fits(MORE)], { of: 2, play: ALL })
    draw()
    act(() => useTab.getState().askPicker())
    // The eleven actions alone: the playbook, and no last row.
    expect(menuLabels()).toEqual(['Open when work is waiting', 'Free its place while it waits', 'One more at once'])
    key(document.querySelector<HTMLElement>('[role="menu"]')!, 'Escape')

    registerWhatIfActions({ ...handed, newWhatIf: () => void calls.push(['newWhatIf']) })
    draw()
    act(() => useTab.getState().askPicker())
    expect(menuLabels()).toEqual(['Open when work is waiting', 'Free its place while it waits', 'One more at once', 'An empty what-if'])
    expect(menuRows().map((row) => row.getAttribute('aria-disabled'))).toEqual([null, 'true', null, null])
    act(() => menuRow('An empty what-if').click())
    expect(calls).toEqual([['newWhatIf']])
    // Nothing was made (this shell's action only notes the call): no name waits to be typed.
    expect(useTab.getState().renaming).toBeNull()
  })

  it('says on an idea’s button what the session says a press does: "Copy the question" with nobody signed in; the press is the session’s', () => {
    const COVER = play('coverHours', 2, 'Cover the closed hours')
    const idea: Partial<Offer> = { makes: 'idea', button: PUT_IN_THE_CHAT, changes: undefined, ask: 'Draw an on-call reviewer beside Reviewer who works all hours, and try it' }
    reads(context(), [fits(COVER, idea), fits(LESS)], { of: 2, play: COVER })
    draw()
    expect(rowOf('coverHours').querySelector('.bn-tab__act button')?.textContent).toContain(PUT_IN_THE_CHAT)
    vi.mocked(session.askWords).mockReturnValue('Copy the question')
    draw()
    expect(rowOf('coverHours').querySelector('.bn-tab__act button')?.textContent).toContain('Copy the question')
    expect(rowOf('coverHours').textContent).not.toContain(PUT_IN_THE_CHAT)
    // A thing that makes a what-if keeps its own words.
    expect(rowOf('sendLess').querySelector('.bn-tab__row-head button[aria-label^="Try"]')?.textContent).toBe('Try')
    act(() => rowOf('coverHours').querySelector<HTMLElement>('.bn-tab__act button')!.click())
    expect(session.tryPlay).toHaveBeenLastCalledWith('coverHours')
  })

  it('lists six findings and "Show all", each with "Show" where it names a shape and the button of the thing to try it names', () => {
    const ctx = context()
    const many: RunFinding[] = Array.from({ length: 7 }, (_, index) => ({ id: `f${index}`, code: 'waitsMost', level: 'warn', say: `Finding ${index + 1}.`, at: 'reviewer' }))
    const second: RunFinding = { id: 'second', code: 'secondLine', level: 'hint', say: 'A second line grows at Reviewer: 31 in line at the end.', at: 'reviewer', play: 'startLess' }
    reads({ ...ctx, findings: [second, ...many] }, [fits(START, { button: 'Try: 2 at once' })], { of: 3, play: START })
    draw()
    expect(all('.bn-tab__look')).toHaveLength(LOOKS_SHOWN)
    const first = all('.bn-tab__look')[0]
    expect(first.querySelector('.bn-tab__look-say')?.textContent).toBe('Note: A second line grows at Reviewer: 31 in line at the end.')
    const buttons = [...first.querySelectorAll<HTMLElement>('.bn-tab__look-acts button')]
    expect(buttons.map((el) => el.textContent)).toEqual(['Show', 'Try: 2 at once'])
    act(() => buttons[0].click())
    expect(calls).toEqual([['selectStation', 'reviewer']])
    act(() => buttons[1].click())
    expect(session.tryPlay).toHaveBeenLastCalledWith('startLess')
    const more = one('.bn-tab__more-row button')
    expect(more.textContent).toBe('Show all 8')
    act(() => more.click())
    expect(all('.bn-tab__look')).toHaveLength(8)
    expect(one('.bn-tab__more-row button').textContent).toBe('Show fewer')
  })

  it('keeps in sight, beyond the sixth, a finding that carries the button of a thing to try: the chapter’s five come last and are what the view suggests', () => {
    const ctx = context()
    const many: RunFinding[] = Array.from({ length: 7 }, (_, index) => ({ id: `f${index}`, code: 'waitsMost', level: 'warn', say: `Finding ${index + 1}.`, at: 'reviewer' }))
    const second: RunFinding = { id: 'second', code: 'secondLine', level: 'hint', say: 'A second line grows at Reviewer: 31 in line at the end.', at: 'reviewer', play: 'startLess' }
    const room: RunFinding = { id: 'room', code: 'hasRoom', level: 'hint', say: 'Tickets has room.', at: 'tickets' }
    // The eight of the run first, then the chapter's: the one that names a thing to try is the eighth of nine.
    reads({ ...ctx, findings: [...many, second, room] }, [fits(START, { button: 'Try: 2 at once' })], { of: 3, play: START })
    draw()
    expect(all('.bn-tab__look').map((el) => el.getAttribute('data-code'))).toEqual(['waitsMost', 'waitsMost', 'waitsMost', 'waitsMost', 'waitsMost', 'waitsMost', 'secondLine'])
    expect([...all('.bn-tab__look')[6].querySelectorAll('.bn-tab__look-acts button')].map((el) => el.textContent)).toEqual(['Show', 'Try: 2 at once'])
    expect(one('.bn-tab__more-row button').textContent).toBe('Show all 9')
    act(() => one('.bn-tab__more-row button').click())
    expect(all('.bn-tab__look')).toHaveLength(9)
    // Six or fewer, or nothing left out: no button.
    reads({ ...ctx, findings: [...many.slice(0, 6), second] }, [fits(START, { button: 'Try: 2 at once' })], { of: 3, play: START })
    act(() => useTab.getState().showAll(false))
    draw()
    expect(all('.bn-tab__look')).toHaveLength(7)
    expect(host.querySelector('.bn-tab__more-row')).toBeNull()
  })

  it('ends with what this cannot say, folded, and the line of the model and its luck', () => {
    vi.mocked(cannotSay).mockReturnValue(['One run. Different chances change this: run it again.', 'Work has no price here.'])
    reads(context(), [fits(ALL)], { of: 2, play: ALL })
    draw()
    const foot = one('.bn-tab__foot')
    expect(foot.querySelector('[data-testid="bottleneck-cannot"]')).toBeNull()
    act(() => foot.querySelector<HTMLElement>('.bn-tab__more')!.click())
    expect([...foot.querySelectorAll('[data-testid="bottleneck-cannot"] li')].map((el) => el.textContent)).toEqual(['One run. Different chances change this: run it again.', 'Work has no price here.'])
    expect(foot.querySelector('.bn-tab__luck')?.textContent).toMatch(new RegExp(`^A model, not a forecast\\. Run \\d+\\. ${RUN_AGAIN}$`))
  })

  it('says the session’s words when nothing fits', () => {
    reads(context(), [misfit(ALL, 'Reviewer works all hours already.')], { of: 1, play: null })
    draw()
    expect(host.textContent).toContain('Nothing to try here.')
    reads(context({ verdict: { kind: 'keepsUp', tone: 'good', say: 'Keeps up.' } }), [], { of: 1, play: null })
    draw()
    expect(host.textContent).toContain('Nothing to try: the run keeps up with room to spare.')
  })
})
