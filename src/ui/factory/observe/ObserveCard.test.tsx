// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryCommands, registerViewCommands } from '../../../commands/defs/factory'
import { splitDefs } from '../../../commands/meta'
import { getCommand, registerCommands } from '../../../commands/registry'
import { useRun } from '../../../factory'
import { doorway } from '../../../factory/engine/testcases'
import { factoryDoc } from '../../../factory/engine/testkit'
import { LOOK_ORDER, LOOKS } from '../../../factory/observe'
import { formatClock, formatCount, formatShare, formatSpan } from '../../../factory/words'
import type { ArchDocument, RunSpan } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { openTrace } from './actions'
import { observeCommands } from './commands'
import { HIGHLIGHT_NEXT, highlighting, lookName } from './lookWords'
import { ObserveCard } from './ObserveCard'
import { ObserveExtras } from './ObserveExtras'
import { reading, startReading } from './reading'
import type { Reading } from './reading'
import { observeStart } from './start'
import { useObserve } from './store'

/**
 * The card on the stage and the three buttons on the playback bar as components (docs/design/ai-factory-spec.md,
 * 11.6), on the real stores, the real engine and the view's real reading and actions, in a DOM without layout:
 * which picture the card reads, what it prints for all work and for one piece of work, and which commands its
 * buttons and the extras' run. What the lines say case by case is card.test.ts's; how it looks is seen in the app.
 *
 * The factory is the engine's fixture "A doorway" (two shapes that open one diagram), with changes arriving every
 * ten seconds and Build letting everything in: the line is inside the closed shape, at Compile.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
vi.setConfig({ testTimeout: 60_000 })

function flooded(): ArchDocument {
  const spec = doorway()
  const shapes = spec.shapes.map((shape) => (shape.id === 'first' ? { ...shape, workers: 0 } : shape.id === 'src' ? { ...shape, every: 10, varies: 0 } : shape))
  return factoryDoc(shapes, spec.connectors, spec.inner)
}

let host: HTMLDivElement
let root: Root
let stop: (() => void) | null = null

const q = <T extends HTMLElement = HTMLElement>(selector: string) => host.querySelector<T>(selector)
const all = (selector: string) => [...host.querySelectorAll<HTMLElement>(selector)]

// jsdom has no scrollIntoView, and a menu that opens brings its row in hand into view.
Element.prototype.scrollIntoView ??= () => {}
const lines = () => all('[data-testid="observe-card"] .observe-card__title, [data-testid="observe-card"] p.observe-card__line').map((el) => el.textContent ?? '')

/** Works the run out to its end, however many slices it takes. */
function settle(): void {
  for (let i = 0; i < 400 && useRun.getState().status !== 'ready'; i++) act(() => void vi.advanceTimersByTime(50))
  act(() => void vi.advanceTimersByTime(300))
}

function seek(time: number): void {
  act(() => useRun.getState().seek(time))
}

/** What the view has read of the run. */
function read(): Reading {
  const now = reading()
  if (!now) throw new Error('no run')
  return now
}

/** By hand, from the record: how many stand in line at each shape at a moment. */
function waitingAt(time: number): Map<string, number> {
  const by = new Map<string, number>()
  for (const span of read().run.spans) if (span.kind === 'wait' && span.start <= time && time < span.end) by.set(span.at, (by.get(span.at) ?? 0) + 1)
  return by
}

beforeEach(() => {
  vi.useFakeTimers()
  if (!getCommand('factory.view.build')) registerCommands(splitDefs(factoryCommands()))
  registerViewCommands('observe', observeCommands())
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
  useRun.setState({ part: 'load', lastChange: null })
  useObserve.setState(observeStart(), true)
  act(() => {
    useDoc.getState().setDocument(flooded())
    useDoc.getState().addScenario({ name: 'Half an hour', load: 'stream', clock: { day: 0, hour: 9, lasts: 1800, seed: 1 } })
    useRun.getState().rerun()
  })
  settle()
  act(() => {
    stop = startReading()
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root.render(
      <>
        <ObserveCard />
        <ObserveExtras />
      </>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stop?.()
  stop = null
  act(() => useRun.getState().compare(null))
  vi.useRealTimers()
})

describe('the card for all work, as it is drawn', () => {
  it('says the clock, the counts, the money and the longest line, which is inside a closed shape here', () => {
    const { run, reader } = read()
    const time = 900
    seek(time)
    // By hand: the line is at Compile inside Build, and nowhere as long.
    const waiting = waitingAt(time)
    const inside = waiting.get('first/build') ?? 0
    expect(inside).toBeGreaterThan(5)
    expect(Math.max(...waiting.values())).toBe(inside)
    const cases = reader.cases()
    const started = cases.filter((work) => work.born <= time).length
    const over = (fate: string) => cases.filter((work) => work.fate === fate && work.ended !== null && work.ended <= time).length
    expect(q('[data-testid="observe-card"]')?.getAttribute('data-scope')).toBe('all')
    expect(lines().slice(0, 2)).toEqual([
      `All work, ${formatClock(run, time)}`,
      `${formatCount(started)} started, ${formatCount(over('done'))} done, ${formatCount(over('failed'))} failed, ${formatCount(started - over('done') - over('failed'))} inside`,
    ])
    expect(lines()[2]).toMatch(/^\$[\d,.]+ so far$/)
    const last = q('[data-testid="observe-card-last"]')
    expect(last?.textContent).toBe(`Longest line now: Compile inside Build, ${formatCount(inside)} waiting`)
    expect(last?.getAttribute('data-says')).toBe('line')
    // It may run on to a second line, and its tooltip has the whole of it.
    expect(last?.classList.contains('observe-card__line--long')).toBe(true)
    expect(last?.getAttribute('title')).toBe(last?.textContent)
    // No arrows and no cross on the card for all work.
    expect(all('[data-testid="observe-card"] button')).toEqual([])
  })

  it('says what the look in use has counted in place of the longest line, and what the run is compared with before both', () => {
    seek(900)
    act(() => useObserve.setState({ look: 'blind' }))
    const look = q('[data-testid="observe-card-last"]')
    if (look?.getAttribute('data-says') === 'look') expect(look.textContent?.startsWith(`${LOOKS.blind.name}: `)).toBe(true)
    else expect(look?.getAttribute('data-says')).toBe('line')
    act(() => useRun.getState().compare('asDrawn'))
    settle()
    const comparing = useRun.getState().comparing
    if (!comparing) throw new Error('the run is compared with nothing')
    const { started, done, failed } = comparing.summary.totals
    const said = `${comparing.name}: ${formatCount(started)} started, ${formatCount(done)} done, ${formatCount(failed)} failed`
    expect(q('[data-testid="observe-card-last"]')?.getAttribute('data-says')).toBe('compared')
    expect(q('[data-testid="observe-card-last"]')?.textContent).toBe(said)
    // With a piece of work in hand the card says what that run was too, on a line of its own.
    act(() => openTrace(read().reader.cases()[0].case))
    expect(q('[data-testid="observe-card"]')?.getAttribute('data-scope')).toBe('one')
    expect(q('[data-testid="observe-card-compared"]')?.textContent).toBe(said)
    act(() => useRun.getState().compare(null))
    expect(q('[data-testid="observe-card-compared"]')).toBeNull()
  })
})

describe('the card for one piece of work, as it is drawn', () => {
  /** A piece of work that stood in line at Compile inside Build for over a minute, and that wait. */
  function inLine(): { caseId: number; wait: RunSpan } {
    const { run, reader } = read()
    const ended = new Set(reader.cases().filter((work) => work.ended !== null).map((work) => work.case))
    const wait = run.spans.find((span) => span.kind === 'wait' && span.at === 'first/build' && span.end - span.start > 60 && ended.has(span.case))
    if (!wait) throw new Error('nothing stood in line inside Build')
    return { caseId: wait.case, wait }
  }

  it('names the work, says where it stands in line inside the closed shape, and draws its strip with the share beside it', () => {
    const { caseId, wait } = inLine()
    const work = read().reader.cases().find((one) => one.case === caseId)
    if (!work) throw new Error('no such piece of work')
    act(() => openTrace(caseId))
    const time = (wait.start + wait.end) / 2
    seek(time)
    const card = q('[data-testid="observe-card"]')
    expect(card?.getAttribute('data-scope')).toBe('one')
    expect(card?.getAttribute('data-case')).toBe(String(caseId))
    expect(q('.observe-card__title')?.textContent).toBe(work.name)
    const where = q('[data-testid="observe-card-where"]')
    // The line gains what the work waits for (ai-factory-toc.md, T2.6): Compile's two places are taken.
    expect(where?.textContent).toMatch(new RegExp(`^In line at Compile inside Build for ${formatSpan(time - wait.start)}, (nothing|[\\d,]+) ahead of it\\. All 2 places are taken\\.( The next comes free in about .+\\.)?$`))
    // A long sentence runs on to a second line, and its tooltip has the whole of it.
    expect(where?.classList.contains('observe-card__line--long')).toBe(true)
    expect(where?.getAttribute('title')).toBe(where?.textContent)
    // The strip ends in line, as the second line says; under way the share is of its time so far.
    const stretches = all('.observe-card__stretch')
    expect(stretches.length).toBeGreaterThan(0)
    expect(stretches[stretches.length - 1].getAttribute('data-kind')).toBe('wait')
    const share = q('[data-testid="observe-card-share"]')
    expect(share?.textContent).toMatch(/^working \d+%$/)
    expect(share?.getAttribute('title')).toMatch(/^Worked on for .+ of its .+ so far$/)
    // Once it has ended: how it ended, and the engine's account of where its time went.
    seek(read().run.ended)
    const whole = Object.values(work.time).reduce((sum, part) => sum + part, 0)
    expect(q('[data-testid="observe-card-where"]')?.textContent).toMatch(/^(Done|Failed) at /)
    expect(q('[data-testid="observe-card-share"]')?.textContent).toBe(`working ${formatShare((work.time.working + work.time.withPeople) / whole)}`)
    expect(q('[data-testid="observe-card-share"]')?.getAttribute('title')).toBe(`Worked on for ${formatSpan(work.time.working + work.time.withPeople)} of its ${formatSpan(whole)}`)
    expect(q('[data-testid="observe-card-compared"]')).toBeNull()
  })

  it('its arrows and its cross run the view’s commands and show their chords', () => {
    const { caseId } = inLine()
    act(() => openTrace(caseId))
    const button = (command: string) => q<HTMLButtonElement>(`[data-testid="observe-card"] button[data-command="${command}"]`)
    expect(all('[data-testid="observe-card"] button').map((el) => el.getAttribute('data-command'))).toEqual(['observe.work.previous', 'observe.work.next', 'observe.allWork'])
    expect(button('observe.work.previous')?.getAttribute('aria-label')).toMatch(/^Previous piece of work/)
    expect(button('observe.work.previous')?.getAttribute('aria-keyshortcuts')).toBe('Shift+8')
    expect(button('observe.work.next')?.getAttribute('aria-label')).toMatch(/^Next piece of work/)
    expect(button('observe.work.next')?.getAttribute('aria-keyshortcuts')).toBe('Shift+9')
    expect(button('observe.allWork')?.getAttribute('aria-label')).toMatch(/^Stop following: back to all work/)
    expect(button('observe.allWork')?.getAttribute('aria-keyshortcuts')).toBeNull()
    // Next follows another piece of work; the cross goes back to all work.
    act(() => button('observe.work.next')?.click())
    expect(q('[data-testid="observe-card"]')?.getAttribute('data-scope')).toBe('one')
    expect(q('[data-testid="observe-card"]')?.getAttribute('data-case')).not.toBe(String(caseId))
    act(() => button('observe.allWork')?.click())
    expect(q('[data-testid="observe-card"]')?.getAttribute('data-scope')).toBe('all')
  })
})

describe('the buttons on the playback bar, as they are drawn', () => {
  it('are Previous problem, Next problem with its chord, and Highlight, which names the look in use and shows no chord, then AWS', () => {
    const buttons = all('button').filter((el) => !el.closest('[data-testid="observe-card"]'))
    expect(buttons.map((el) => el.getAttribute('data-command'))).toEqual(['observe.problem.previous', 'observe.problem.next', null, null])
    const [previous, next, look] = buttons
    expect(previous.getAttribute('aria-label')).toMatch(/^Previous problem/)
    expect(previous.getAttribute('aria-keyshortcuts')).toBeNull()
    expect(next.getAttribute('aria-label')).toMatch(/^Next problem/)
    expect(next.getAttribute('aria-keyshortcuts')).toBe('Shift+Y')
    expect(look.getAttribute('aria-label') ?? look.textContent).toContain(highlighting(lookName('all').toLowerCase()))
    expect(look.getAttribute('aria-keyshortcuts')).toBeNull()
    expect(look.classList.contains('observe-extras__look--on')).toBe(false)
    // With a look on, the button says which and is marked.
    act(() => useObserve.setState({ look: 'people' }))
    const now = all('button').filter((el) => !el.closest('[data-testid="observe-card"]'))[2]
    expect(now.getAttribute('aria-label') ?? now.textContent).toContain(highlighting(lookName('people').toLowerCase()))
    expect(now.classList.contains('observe-extras__look--on')).toBe(true)
  })

  it('lists in the menu of Highlight what can be highlighted, “Nothing” first, and last the command for the next one, by its title', () => {
    act(() => all('button').filter((el) => !el.closest('[data-testid="observe-card"]'))[2].click())
    const rows = [...document.querySelectorAll('[role="menu"] .k-menu__label')].map((el) => el.textContent)
    expect(rows).toEqual([...LOOK_ORDER.map(lookName), HIGHLIGHT_NEXT])
  })
})
