// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands, unregisterCommands } from '../../../../commands/registry'
import { useRun } from '../../../../factory'
import { gained } from '../../../../factory/bottleneck'
import type { Tried } from '../../../../factory/bottleneck'
import { AT_REVIEWER } from '../../../../factory/bottleneck/testkit'
import { lineAtReviewer } from '../../../../factory/waits/testkit'
import type { RunTotals } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { DOCK_TITLE } from '../../shellWords'
import { registerWhatIfActions } from '../../whatIfActions'
import { BottleneckDock } from './Dock'
import { triedWithDrawing } from './rows'

/*
 * The dock "Tried" (ai-factory-toc.md, T3.5) in a DOM without layout: what the table shows for the rows the
 * session hands it, and what a press does. The rows are written out here in the shape the view's pure half
 * gives them; the one rule of a gain is stood in for by its rule for a run that falls behind. Where things sit
 * and how they look is seen in the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../session', async (original) => ({ ...(await original<typeof import('../session')>()), useSession: vi.fn(() => 0) }))
// The rows the dock reads: `triedRows` with the drawing handed in (./rows.ts, held by its own test).
vi.mock('./rows', () => ({ triedWithDrawing: vi.fn(() => []) }))
vi.mock('../../../../factory/bottleneck', async (original) => ({ ...(await original<typeof import('../../../../factory/bottleneck')>()), gained: vi.fn(() => 'same') }))

const initialRun = useRun.getState()
const totals = lineAtReviewer().run.totals
const with_ = (over: Partial<RunTotals>): RunTotals => ({ ...totals, ...over })
const row = (over: Partial<Tried>): Tried => ({ whatIf: null, name: 'No what-if', play: null, by: null, totals: null, constraint: null, before: null, trial: false, ...over })

let host: HTMLDivElement
let root: Root
let staged: Array<string | null>

const all = (selector: string): HTMLElement[] => [...host.querySelectorAll<HTMLElement>(selector)]
const rows = (): string[] => all('[data-testid="bottleneck-tried-row"]').map((el) => [...el.children].map((cell) => cell.textContent?.trim()).join(' | '))
const draw = (): void => act(() => root.render(<BottleneckDock />))

beforeEach(() => {
  useDoc.getState().setDocument(lineAtReviewer().doc)
  useRun.setState(initialRun, true)
  useUI.setState({ appMode: 'factory', factoryView: 'bottleneck', toasts: [] })
  useUI.setState((state) => ({ dock: { ...state.dock, bottleneck: { open: true, height: 200 } } }))
  vi.mocked(gained).mockReset().mockImplementation((now, was) => (now.done > was.done ? 'more' : now.done < was.done ? 'less' : 'same'))
  staged = []
  const none = () => {}
  const hand: Parameters<typeof registerWhatIfActions>[0] = {
    tryChanges: none, tryTrials: async () => {}, putOnStage: (id) => void staged.push(id), stepWhatIf: none, dropWhatIf: none, adoptWhatIf: none,
    keepWhatIf: none, dropOwnChange: none, sendStream: none, selectStation: () => true, applyFix: none,
  }
  registerWhatIfActions(hand)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the dock "Tried"', () => {
  const base = row({ totals: with_({ done: 108, started: 704 }), constraint: AT_REVIEWER })
  const allHours = row({ whatIf: 'w1', name: 'Open when work is waiting', play: 'allHours', totals: with_({ done: 308, started: 704 }), constraint: AT_REVIEWER })
  const six = row({ whatIf: 'w2', name: 'Six reviewers', play: 'oneMore' })

  it('says its title with how many rows the table has, what each is compared with, and its seven columns', () => {
    vi.mocked(triedWithDrawing).mockReturnValue([base, allHours, six])
    draw()
    // The count of rows, with numbers or not (T3.2: "Tried 5" as the view opens, when only "No what-if" has numbers).
    expect(host.querySelector('.bn-dock__title')?.textContent).toBe('Tried 3')
    expect(host.querySelector('.bn-dock__compared')?.textContent).toBe('each compared with no what-if')
    expect(all('.bn-dock__col').map((el) => el.textContent)).toEqual(['Tried', 'Done', 'Lead time', 'Still open', 'Cost', 'Escaped', 'Bottleneck'])
  })

  it('lists "No what-if" and every what-if with its numbers, a triangle by the one rule, and "not run yet" for one with none', () => {
    vi.mocked(triedWithDrawing).mockReturnValue([base, allHours, six])
    useRun.setState({ whatIf: 'w1' })
    draw()
    const said = rows()
    expect(said[0]).toMatch(/^No what-if \| 108 \| .* \| Reviewer$/)
    expect(said[1]).toMatch(/^Open when work is waiting \| 308 ▲ \| .* \| still Reviewer$/)
    expect(said[2]).toBe('Six reviewers | not run yet in this session')
    expect(host.querySelector('.bn-dock__triangle')?.getAttribute('aria-label')).toBe('better')
    // The run on the stage is the lit row, and only that one.
    expect(all('[data-testid="bottleneck-tried-row"].is-staged').map((el) => el.getAttribute('data-what-if'))).toEqual(['w1'])
  })

  it('points a triangle the way the number went, in the tone and with the name of better or worse: a lead time that fell is better and points down, as on the card (10.3)', () => {
    const keepsUp = { ...AT_REVIEWER, none: 'keepsUp' as const, limits: 'leadTime' as const }
    const was = row({ totals: with_({ done: 40, started: 40, leadTime: { typical: 190_080, slow: 250_000 } }), constraint: keepsUp })
    const faster = row({ whatIf: 'w1', name: 'Clients upload within the hour', totals: with_({ done: 40, started: 40, leadTime: { typical: 103_680, slow: 200_000 } }), constraint: keepsUp })
    const slower = row({ whatIf: 'w2', name: 'Twice the work', totals: with_({ done: 40, started: 40, leadTime: { typical: 400_000, slow: 500_000 } }), constraint: keepsUp })
    vi.mocked(gained).mockImplementation((now, before) => ((now.leadTime?.typical ?? 0) < (before.leadTime?.typical ?? 0) ? 'more' : 'less'))
    vi.mocked(triedWithDrawing).mockReturnValue([was, faster, slower])
    draw()
    expect(all('.bn-dock__triangle').map((el) => [el.textContent, el.getAttribute('aria-label'), el.dataset.gain])).toEqual([
      ['▼', 'better', 'more'],
      ['▲', 'worse', 'less'],
    ])
  })

  it('stands the triangle for worse in the cell of Done where a run that keeps up finishes a smaller share while its lead time fell', async () => {
    const real = await vi.importActual<typeof import('../../../../factory/bottleneck')>('../../../../factory/bottleneck')
    vi.mocked(gained).mockImplementation(real.gained)
    const keepsUp = { ...AT_REVIEWER, none: 'keepsUp' as const, limits: 'leadTime' as const }
    const was = row({ totals: with_({ started: 90, done: 83, failed: 0, leadTime: { typical: 2.1 * 3600, slow: 19 * 3600 } }), constraint: keepsUp })
    const trial = row({ name: 'Trial: Coding agent 2 at once', totals: with_({ started: 90, done: 82, failed: 0, leadTime: { typical: 1.4 * 3600, slow: 13 * 3600 } }), constraint: keepsUp, trial: true })
    vi.mocked(triedWithDrawing).mockReturnValue([was, trial])
    draw()
    expect(rows()[1]).toMatch(/^Trial: Coding agent 2 at once \| 82 ▼ \| 1\.4 h \| /)
    const triangle = host.querySelector<HTMLElement>('.bn-dock__triangle')
    expect([triangle?.getAttribute('aria-label'), triangle?.dataset.gain, triangle?.closest('td')?.cellIndex]).toEqual(['worse', 'less', 1])
    expect(all('.bn-dock__triangle')).toHaveLength(1)
  })

  it('keeps the triangle’s place in every row of Done, Lead time and Still open and under their headings, so that the digits of a column end on one line', () => {
    vi.mocked(triedWithDrawing).mockReturnValue([base, allHours, six])
    draw()
    // Under the three headings that can carry a triangle, and under no other; the headings read as they did.
    expect(all('.bn-dock__col').map((el) => el.querySelectorAll('.bn-dock__mark').length)).toEqual([0, 1, 1, 1, 0, 0, 0])
    expect(all('.bn-dock__col').map((el) => el.textContent)).toEqual(['Tried', 'Done', 'Lead time', 'Still open', 'Cost', 'Escaped', 'Bottleneck'])
    // In those cells of every row that has numbers, with a triangle in it or not; a row with none has one cell and no slot.
    const slots = all('[data-testid="bottleneck-tried-row"]').map((el) => [...el.children].map((cell) => cell.querySelectorAll('.bn-dock__mark').length))
    expect(slots).toEqual([[0, 1, 1, 1, 0, 0, 0], [0, 1, 1, 1, 0, 0, 0], [0, 0]])
    // The triangle stands inside its slot (Done, of the row that got more done); every other slot is empty.
    expect(all('.bn-dock__mark').map((el) => el.textContent?.trim())).toEqual(['', '', '', '', '', '', '▲', '', ''])
  })

  it('stands the triangle for worse in the cell of Still open for a row that falls behind where "No what-if" kept up, though it got more done sooner', async () => {
    const real = await vi.importActual<typeof import('../../../../factory/bottleneck')>('../../../../factory/bottleneck')
    vi.mocked(gained).mockImplementation(real.gained)
    const keepsUp = { ...AT_REVIEWER, none: 'keepsUp' as const, limits: 'leadTime' as const }
    const was = row({ totals: with_({ started: 90, done: 83, failed: 0, open: 7, leadTime: { typical: 2.1 * 3600, slow: 19 * 3600 } }), constraint: keepsUp })
    const behind = row({ whatIf: 'w3', name: 'The filter keeps half', totals: with_({ started: 180, done: 170, failed: 0, open: 10, leadTime: { typical: 1.9 * 3600, slow: 9 * 3600 } }), constraint: AT_REVIEWER })
    vi.mocked(triedWithDrawing).mockReturnValue([was, behind])
    draw()
    expect(rows()[1]).toMatch(/^The filter keeps half \| 170 of 180 \| 1\.9 h \| 10 ▲ \| /)
    const triangle = host.querySelector<HTMLElement>('.bn-dock__triangle')
    expect([triangle?.getAttribute('aria-label'), triangle?.dataset.gain, triangle?.closest('td')?.cellIndex]).toEqual(['worse', 'less', 3])
    expect(all('.bn-dock__triangle')).toHaveLength(1)
  })

  it('puts a row on the stage with a click or with Enter on its name, "No what-if" too', () => {
    vi.mocked(triedWithDrawing).mockReturnValue([base, allHours, six])
    draw()
    act(() => all('[data-testid="bottleneck-tried-row"]')[2].click())
    expect(staged).toEqual(['w2'])
    // Enter on a button is a click on it: the name is the row's stop for the keyboard.
    act(() => all('.bn-dock__name-button')[0].click())
    expect(staged).toEqual(['w2', null])
  })

  it('keeps the trials of "Prove it" under their fold and the rounds before, muted, under the line that names their ground', () => {
    const trial = row({ name: 'Trial: Reviewer 2 at once', totals: with_({ done: 149, started: 704 }), constraint: AT_REVIEWER, trial: true })
    const before = row({ whatIf: 'w1', name: 'Open when work is waiting', totals: with_({ done: 90, started: 704 }), constraint: AT_REVIEWER, before: 'Before, as drawn:' })
    vi.mocked(triedWithDrawing).mockReturnValue([base, allHours, trial, before])
    draw()
    const trials = host.querySelector('[data-testid="bottleneck-trials"]')!
    expect(trials.querySelector('.bn-dock__fold')?.textContent).toBe('Trials 1')
    expect(trials.querySelector('[data-testid="bottleneck-tried-row"]')?.textContent).toContain('Trial: Reviewer 2 at once')
    // A trial is in no file: its row cannot be put on the stage.
    act(() => trials.querySelector<HTMLElement>('[data-testid="bottleneck-tried-row"]')!.click())
    expect(staged).toEqual([])
    // Folded, the trials are out of sight and the fold stays.
    act(() => trials.querySelector<HTMLElement>('.bn-dock__fold')!.click())
    expect(trials.querySelectorAll('[data-testid="bottleneck-tried-row"]')).toHaveLength(0)
    expect(trials.querySelector('.bn-dock__fold')?.getAttribute('aria-expanded')).toBe('false')

    const round = host.querySelector('[data-testid="bottleneck-before"]')!
    expect(round.querySelector('.bn-dock__group')?.textContent).toBe('Before, as drawn:')
    const muted = round.querySelector<HTMLElement>('[data-testid="bottleneck-tried-row"]')!
    expect(muted.classList.contains('is-muted')).toBe(true)
    act(() => muted.click())
    expect(staged).toEqual([])
  })

  it('closes with its button', () => {
    vi.mocked(triedWithDrawing).mockReturnValue([base])
    draw()
    act(() => host.querySelector<HTMLElement>('button.bn-dock__close')!.click())
    expect(useUI.getState().dock.bottleneck.open).toBe(false)
  })

  it('has the first row’s name as its first stop for the keyboard: "Close" comes after the table (T3.5: Enter puts a row on the stage)', () => {
    vi.mocked(triedWithDrawing).mockReturnValue([base, allHours, six])
    draw()
    // The shell's way into the dock ("Show what was tried") takes the first control in the document's order.
    const stops = all('button')
    expect(stops[0].classList.contains('bn-dock__name-button')).toBe(true)
    expect(stops[0].textContent).toBe('No what-if')
    expect(stops.at(-1)?.getAttribute('aria-label')).toBe('Close')
    expect(host.querySelector('.bn-dock__head button')).toBeNull()
    // Enter on that stop is a press on it: the row goes on the stage, and the dock stays open.
    act(() => stops[1].click())
    expect(staged).toEqual(['w1'])
    expect(useUI.getState().dock.bottleneck.open).toBe(true)
  })

  it('runs the shell’s command for the dock with "Close", and shows its key (Y)', () => {
    const ran: string[] = []
    registerCommands([{ id: 'factory.dock', title: DOCK_TITLE, group: 'Factory', keys: ['Y'], run: () => void ran.push('factory.dock') }])
    try {
      vi.mocked(triedWithDrawing).mockReturnValue([base])
      draw()
      const close = host.querySelector<HTMLElement>('button.bn-dock__close')!
      expect(close.getAttribute('aria-keyshortcuts')).toBe('Y')
      act(() => close.click())
      expect(ran).toEqual(['factory.dock'])
    } finally {
      unregisterCommands(['factory.dock'])
    }
  })
})
