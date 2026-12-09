// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useExportContext } from '../../../export/dialog/hooks'
import { entryTitle, outputFileName, useExportSettings } from '../../../export/dialog/settings'
import { useRun } from '../../../factory'
import { cells, sayRun } from '../../../factory/observe'
import { agentSays, otlpOf, toolSays } from '../../../factory/traces/fixtures'
import { drawing, sample } from '../../../factory/traces/testkit'
import { serializeRun } from '../../../model/validate'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { openTrace, pick } from '../observe/actions'
import { Rows } from '../observe/dock/Rows'
import { DockToolbar } from '../observe/dock/Toolbar'
import { dockColumns } from '../observe/dock/window'
import { ObserveCard } from '../observe/ObserveCard'
import { RecordedRun } from '../observe/panel/RecordedRun'
import { RowDetail } from '../observe/panel/RowDetail'
import { RunSection } from '../observe/panel/RunSection'
import { ShapeDetail } from '../observe/panel/ShapeDetail'
import { RunChip } from '../RunChip'
import { Summary } from '../observe/panel/Summary'
import { caseInHand, listing, reading, startReading, traceOfCase } from '../observe/reading'
import { closeRecordedRun, finish, openText } from './open'
import { isOnStage, placeOn, resetTraces, useTraces } from './store'

/**
 * What a person sees of a recorded run on the stage (docs/traces.md), in a DOM without layout: the card's first
 * line, the band at the head of the dock's toolbar, the facts of a row and the Summary, and the block's way to
 * one run of a file that holds many. On the real stores and the runtime's own `load`. Every sample is MADE UP.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FIRST = 'agent-3-model-2-tool.otlp.json'

let host: HTMLDivElement
let root: Root
let stop: (() => void) | null = null

const text = (selector: string) => document.querySelector(selector)?.textContent ?? ''
const has = (selector: string) => document.querySelector(selector) !== null

/** Two runs in one file, a minute apart, and no span says a token or a cost. Every name lands by the text on a shape. */
function twoRuns(): string {
  const run = (trace: string, from: number, to: number, tool: string) =>
    otlpOf(
      [
        { name: 'invoke_agent Support agent', from, to, says: agentSays('Support agent') },
        { name: `execute_tool ${tool}`, from: from + 100, to: from + 300, parent: 0, says: toolSays(tool) },
      ],
      { trace },
    )
  return `${run('a'.repeat(32), 0, 900, 'search_orders')}\n${run('b'.repeat(32), 60_000, 61_500, 'send_reply')}\n`
}

function openFirst(): void {
  act(() => void openText(sample(FIRST), FIRST))
  const asking = useTraces.getState().asking
  if (!asking) throw new Error('nothing asked')
  act(() => void finish(asking.file, asking.choices, { keep: false }))
}

function Page() {
  const read = reading()
  const one = read && read.cases.length > 0 ? read.cases[0].case : null
  const trace = one === null ? null : traceOfCase(one)
  const row = trace ? [...trace.rows.values()].find((candidate) => candidate.type !== 'work') : undefined
  return (
    <>
      <ObserveCard />
      <DockToolbar list={null} read={read} inHand={null} at={null} wide />
      <RecordedRun />
      <div data-testid="summary-of-all">
        <Summary />
      </div>
      {row && <RowDetail row={row} />}
    </>
  )
}

function render(): void {
  act(() => root.render(<Page key={Math.random()} />))
}

/**
 * Every place of this seat that names a piece of work, with the piece of work in hand: the card, the crumb of the
 * dock's toolbar, the sentence of the tab's Run section and the line over a picked row; and the dock's rows.
 */
function Named() {
  const read = reading()
  const one = caseInHand()
  const list = listing()
  const trace = one === null ? null : traceOfCase(one)
  const row = trace ? [...trace.rows.values()].find((candidate) => candidate.type !== 'work') : undefined
  return (
    <>
      <ObserveCard />
      <DockToolbar list={list} read={read} inHand={one} at={null} wide />
      <RunSection />
      {read && list && <Rows list={list} read={read} columns={dockColumns(1252, list.scope)} marked={new Set()} old={false} />}
      {row && <RowDetail row={row} />}
    </>
  )
}

/** The first piece of work of the run is taken in hand, and every place that names it is drawn. */
function renderNamed(): string {
  const first = reading()!.cases[0]
  act(() => openTrace(first.case))
  act(() => root.render(<Named key={Math.random()} />))
  return first.name
}

/** A name as a trace might carry it: markup, a mark that turns the text, and 446 characters. */
const HOSTILE = `<img src=x onerror="window.__pwned=1">\u202egnp.exe ${'W'.repeat(400)}`

/** The four places, and for each the name inside a `<bdi>` (null: the place has none). */
function namedAt(): Record<'card' | 'crumb' | 'say' | 'row', string | null> {
  const bdi = (selector: string) => document.querySelector(`${selector} bdi`)?.textContent ?? null
  return {
    card: bdi('[data-testid="observe-card"] .observe-card__title'),
    crumb: bdi('[data-observe-work]'),
    say: bdi('[data-testid="observe-run-say"]'),
    row: bdi('[data-testid="observe-row-work"]'),
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetTraces()
  useRun.getState().unload()
  useUI.setState({ appMode: 'factory', factoryView: 'observe', scenarioId: null, toasts: [], dialog: null, exporting: false })
  useDoc.getState().setDocument(drawing())
  act(() => {
    stop = startReading()
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stop?.()
  stop = null
  resetTraces()
  useRun.getState().unload()
  vi.useRealTimers()
})

describe('a recorded run on the stage, as a person sees it', () => {
  it('the card’s first line and the band on the dock’s toolbar say when it was recorded; the card says no "$0"', () => {
    openFirst()
    expect(isOnStage()).toBe(true)
    render()
    expect(text('[data-testid="observe-card-recorded"]')).toBe('Recorded 21 Nov, 14:02 UTC')
    // The first line of the card: above everything it says of any run.
    expect(document.querySelector('[data-testid="observe-card"]')?.firstElementChild?.getAttribute('data-testid')).toBe('observe-card-recorded')
    expect(text('[data-testid="observe-recorded-band"]')).toBe('Recorded 21 Nov, 14:02 UTC')
    expect(text('[data-testid="observe-card"]')).toContain('cost not in the trace')
    expect(text('[data-testid="observe-card"]')).not.toMatch(/\$0|Nothing spent|\bnone\b/)
    // All work (nothing followed, and more than one piece of work): the money line stands alone and says so.
    act(() => void openText(twoRuns(), 'two-runs.otlp.jsonl'))
    render()
    expect(document.querySelector('[data-testid="observe-card"]')?.getAttribute('data-scope')).toBe('all')
    expect(text('[data-testid="observe-card"]')).toContain('Cost and tokens not in the trace')
    expect(text('[data-testid="observe-card"]')).not.toMatch(/\$0|Nothing spent/)
  })

  it('a record saved before it carried its facts says one thing of its cost on the card, in the block, in the Summary and over a row: not in the trace', () => {
    openFirst()
    const old = JSON.parse(serializeRun(useRun.getState().run!)) as Record<string, unknown>
    delete old.recorded
    act(() => closeRecordedRun())
    act(() => void openText(JSON.stringify(old), 'old.superglass-run.json'))
    expect(isOnStage()).toBe(true)
    expect(useRun.getState().run!.recorded).toBeUndefined()
    render()
    const NO_INSTANT = 'A recorded run, saved from Superglass: when it was recorded is not in the file'
    expect(text('[data-testid="observe-card-recorded"]')).toBe(NO_INSTANT)
    expect(text('[data-testid="observe-recorded-band"]')).toBe(NO_INSTANT)
    // The block's figures are the reader's; the card, the Summary and the row say the same of the cost.
    expect(text('[data-testid="traces-figures"]')).toBe('42.5 s, 7,040 tokens, cost not in the trace')
    expect(text('[data-testid="observe-card"]')).toContain('cost not in the trace')
    expect(text('[data-testid="observe-card"]')).not.toMatch(/\$0|Nothing spent|\bnone\b/)
    expect(text('[data-testid="summary-of-all"]')).toContain('7,040 tokens, cost not in the trace')
    expect(text('[data-testid="observe-row-detail"]')).toContain('cost not in the trace')
    expect(text('[data-testid="observe-row-detail"]')).not.toMatch(/\$0|\bnone\b/)
  })

  it('the strip’s chip says "Recorded 21 Nov, 14:02 UTC" before the record’s own headline, with nothing worth fixing, no line of waits and no button; closed, it is the scenario’s chip again', () => {
    openFirst()
    act(() => root.render(<RunChip />))
    expect(isOnStage()).toBe(true)
    expect(text('[data-testid="run-chip-before"]')).toBe('Recorded 21 Nov, 14:02 UTC')
    expect(text('[data-testid="run-chip-headline"]')).toBe('Done in 42.5 s, 7,040 tokens')
    expect(has('[data-testid="run-chip-after"]')).toBe(false)
    expect(has('[data-testid="run-chip-waits"]')).toBe(false)
    expect(has('[data-testid="run-chip-stream"]')).toBe(false)
    expect(text('[data-testid="run-chip"]')).not.toMatch(/\$|none|worth fixing|Simulated/)
    // "Close the recorded run": no word of the record is left on the strip.
    act(() => closeRecordedRun())
    act(() => void vi.advanceTimersByTime(2000))
    expect(useRun.getState().run?.source).toBe('simulated')
    expect(has('[data-testid="run-chip-before"]')).toBe(false)
    expect(text('[data-testid="run-chip"]')).not.toMatch(/Recorded|42\.5/)
  })

  it('a selected shape’s "In this run" says "cost not in the trace", and neither "none" of money nor that nothing waited: the tab asks the run on the stage', () => {
    openFirst()
    act(() => useUI.setState({ selection: { nodeIds: ['bedrock'], edgeIds: [] } }))
    act(() => root.render(<ShapeDetail />))
    const said = text('[data-testid="observe-shape-detail"]')
    expect(said).toContain('In this run')
    expect(said).toContain('Costcost not in the trace')
    expect(said).toContain('Tokens7k')
    expect(said).not.toMatch(/\$0|Costnone|nothing waited|none in line/)
    // The scenario's own run again: a shape says what it always said of a simulated run.
    act(() => closeRecordedRun())
    act(() => void vi.advanceTimersByTime(3000))
    act(() => root.render(<ShapeDetail key="simulated" />))
    expect(useRun.getState().run?.source).toBe('simulated')
    expect(text('[data-testid="observe-shape-detail"]')).not.toContain('not in the trace')
    act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] } }))
  })

  it('"Cost" of "Bars show" is greyed on the toolbar while its trace carries no cost, and not once the recorded run is closed', () => {
    const option = (label: string) =>
      [...document.querySelectorAll<HTMLButtonElement>('[data-observe-bars-show] button, [data-observe-bars-show] [role="radio"]')].find((el) => el.textContent?.includes(label))
    const greyed = (label: string) => option(label)!.disabled || option(label)!.getAttribute('aria-disabled') === 'true'
    openFirst()
    render()
    expect(option('Cost')).toBeDefined()
    expect(greyed('Cost')).toBe(true)
    expect(greyed('Time')).toBe(false)
    // (The reason is the option's tooltip, which a DOM without a pointer does not open: the command's own reason is held in ./stage.test.ts.)
    act(() => closeRecordedRun())
    act(() => void vi.advanceTimersByTime(3000))
    render()
    expect(has('[data-testid="observe-recorded-band"]')).toBe(false)
    expect(has('[data-testid="observe-card-recorded"]')).toBe(false)
    expect(greyed('Cost')).toBe(false)
  })

  it('a simulated run has no band and no such line: the card and the toolbar are what they were', () => {
    act(() => {
      useRun.getState().ensure()
    })
    act(() => void vi.advanceTimersByTime(3000))
    render()
    expect(has('[data-testid="observe-recorded-band"]')).toBe(false)
    expect(has('[data-testid="observe-card-recorded"]')).toBe(false)
    expect(document.querySelector('[data-testid="traces-block"]')?.getAttribute('data-state')).toBe('none')
  })

  it('a picked row says the trace’s own name as text in a <bdi>, and its facts and the Summary say what the trace does not carry', () => {
    openFirst()
    render()
    expect(text('[data-testid="observe-row-name"] bdi')).toBe('invoke_agent Support agent')
    const detail = text('[data-testid="observe-row-detail"]')
    expect(detail).toContain('cost not in the trace')
    expect(detail).not.toMatch(/\$0|\bnone\b/)
    expect(text('[data-testid="summary-of-all"]')).toContain('7,040 tokens, cost not in the trace')
    expect(text('[data-testid="summary-of-all"]')).not.toMatch(/\$0|\bnone\b/)
  })

  it('a trace that carries neither cost nor tokens: "cost and tokens not in the trace", and a row says each', () => {
    act(() => void openText(twoRuns(), 'two-runs.otlp.jsonl'))
    expect(useRun.getState().run?.recorded?.unknown).toEqual(expect.arrayContaining(['cost', 'tokens']))
    render()
    expect(text('[data-testid="summary-of-all"]')).toContain('cost and tokens not in the trace')
    const detail = text('[data-testid="observe-row-detail"]')
    expect(detail).toContain('cost not in the trace')
    expect(detail).toContain('tokens not in the trace')
    expect(`${detail} ${text('[data-testid="summary-of-all"]')}`).not.toMatch(/\$0|\bnone\b/)
  })

  it('the name of a piece of work is the trace’s own: text in a <bdi> on the card, on the toolbar’s crumb, in the tab’s sentence and over a picked row', () => {
    openFirst()
    const name = renderNamed()
    expect(name.trim()).not.toBe('')
    expect(document.querySelector('[data-testid="observe-card"]')?.getAttribute('data-scope')).toBe('one')
    // A sentence begins the name with a capital; every other place says it as the list has it.
    const said = name[0].toUpperCase() + name.slice(1)
    expect(namedAt()).toEqual({ card: name, crumb: name, say: said, row: name })
    // The sentence and the line are what they were, with the name apart in them: on one line, cut where it does not fit.
    const read = reading()!
    expect(text('[data-testid="observe-run-say"]')).toBe(sayRun(read.run, read.graph))
    expect(text('[data-testid="observe-run-say"]')).toBe(`${said}${text('[data-testid="observe-run-say"]').slice(said.length)}`)
    expect(text('[data-testid="observe-row-work"]')).toBe(`${name}, lap 1`)
    // One line each (traces.css): in the sentence the name leaves room for the mark after it; over a row the words after it stay on its line.
    expect(document.querySelector('[data-testid="observe-run-say"] bdi')?.className).toBe('traces-name traces-name--lead')
    expect(document.querySelector('[data-testid="observe-row-work"] bdi')?.className).toBe('traces-name')
    expect(document.querySelector('[data-testid="observe-row-work"]')?.className).toBe('traces-named')
    expect(text('[data-testid="observe-row-work"] > span')).toBe(', lap 1')
    // The whole name is the tooltip of each.
    for (const place of ['[data-testid="observe-run-say"]', '[data-testid="observe-row-work"]']) expect(document.querySelector(`${place} bdi`)?.getAttribute('title')?.toLowerCase()).toBe(name.toLowerCase())
  })

  it('a hostile name of a piece of work stays text in those four places: no element comes of it, no mark turns the line, 200 characters with its true length', () => {
    const hostile = otlpOf(
      [
        { name: `invoke_agent ${HOSTILE}`, from: 0, to: 4000, says: agentSays(HOSTILE) },
        { name: 'execute_tool send_reply', from: 500, to: 1500, parent: 0, says: toolSays('send_reply') },
      ],
      { trace: 'd'.repeat(32), service: HOSTILE },
    )
    act(() => void openText(hostile, 'hostile-work.otlp.json'))
    const asking = useTraces.getState().asking
    if (!asking) throw new Error('nothing asked')
    const row = placeOn(asking.file, asking.choices).placing.rows.find((one) => one.what === 'agent')
    expect(row).toMatchObject({ shape: null, how: 'none' })
    // The person places the agent's name on "Support agent" and opens it.
    act(() => void finish(asking.file, new Map([[row!.key, 'agent']]), { keep: false }))
    expect(isOnStage()).toBe(true)
    const name = renderNamed()
    expect(name).toContain('<img src=x')
    expect(name).toContain('(446 characters)')
    expect(name.length).toBeLessThanOrEqual(200)
    expect(name).not.toMatch(/[\u202a-\u202e\u2066-\u2069\n\r]/)
    const said = name[0].toUpperCase() + name.slice(1)
    expect(namedAt()).toEqual({ card: name, crumb: name, say: said, row: name })
    expect(text('[data-testid="observe-run-say"]').slice(said.length)).toMatch(/^: done at Support agent after 4 s/)
    expect(document.querySelectorAll('img, script').length).toBe(0)
    expect((window as { __pwned?: unknown }).__pwned).toBeUndefined()
  })

  it('of a simulated run those four places say the name as plain text, as before: no <bdi>', () => {
    act(() => {
      useRun.getState().ensure()
    })
    act(() => void vi.advanceTimersByTime(3000))
    expect(useRun.getState().run?.source).toBe('simulated')
    const name = renderNamed()
    expect(namedAt()).toEqual({ card: null, crumb: null, say: null, row: null })
    expect(text('[data-testid="observe-card"] .observe-card__title')).toBe(name)
    expect(text('[data-observe-work]')).toBe(name)
    const read = reading()!
    expect(text('[data-testid="observe-run-say"]')).toBe(sayRun(read.run, read.graph))
    expect(text('[data-testid="observe-row-work"]')).toBe(`${name}, lap 1`)
    expect(document.querySelector('[data-testid="observe-row-work"]')?.className ?? '').toBe('')
    // The lead alone is a run of one piece of work, and its sentence begins with that name: plain text too.
    act(() => useRun.getState().setPart('lead'))
    act(() => void vi.advanceTimersByTime(3000))
    expect(useRun.getState().run).toMatchObject({ source: 'simulated', part: 'lead' })
    const lead = renderNamed()
    expect(text('[data-testid="observe-run-say"]').startsWith(`${lead}: `)).toBe(true)
    expect(namedAt()).toEqual({ card: null, crumb: null, say: null, row: null })
  })

  it('in the dock a row of a recorded run whose own sum is nothing leaves its Cost and Tokens cells empty; a simulated run’s says a dash as before', () => {
    /** The cells Took, Cost and Tokens of the rows with that title. */
    const numbers = (title: string): string[][] =>
      [...document.querySelectorAll('[role="row"]')]
        .filter((row) => row.querySelector('.observe-dock__title')?.textContent === title)
        .map((row) => [...row.querySelectorAll('.observe-dock__number')].map((cell) => cell.textContent ?? ''))
    const dash = cells.cost(0)
    expect(dash.trim()).not.toBe('')
    expect(cells.tokens(0)).toBe(dash)
    openFirst()
    renderNamed()
    // The first sample carries tokens on its model's calls and no cost anywhere: a tool's call says no tokens,
    // and is not known to have used none.
    expect(useRun.getState().run?.recorded?.unknown).toEqual(['cost'])
    for (const tool of ['search_orders', 'send_reply']) {
      const [row] = numbers(tool)
      expect(row, tool).toHaveLength(3)
      expect(row[0], tool).toMatch(/\d/)
      expect(row.slice(1), tool).toEqual(['', ''])
    }
    // The model's calls say their tokens, and no cost.
    expect(numbers('Bedrock')[0].slice(1)).toEqual(['', expect.stringMatching(/\d/)])
    // No cell of the recorded run is the dash that says "none".
    expect([...document.querySelectorAll('.observe-dock__number')].map((cell) => cell.textContent)).not.toContain(dash)
    // The scenario's own run: a row that spent nothing says the dash, as it always did.
    act(() => closeRecordedRun())
    act(() => void vi.advanceTimersByTime(3000))
    expect(useRun.getState().run?.source).toBe('simulated')
    renderNamed()
    expect([...document.querySelectorAll('.observe-dock__number')].map((cell) => cell.textContent)).toContain(dash)
  })

  it('one run of a file that holds many: the block offers "This piece of work alone" for the piece of work in hand, says how many other runs the file holds, and brings the whole back', () => {
    act(() => void openText(twoRuns(), 'two-runs.otlp.jsonl'))
    render()
    expect(document.querySelector('[data-testid="traces-block"]')?.getAttribute('data-state')).toBe('stage')
    // The whole file is shown: the block says how many runs it holds.
    expect(text('[data-testid="traces-runs"]')).toBe('This file holds 2 runs.')
    expect(has('[data-testid="traces-other-runs"]')).toBe(false)
    // Nothing in hand yet: nothing is offered.
    expect(has('[data-testid="traces-alone"]')).toBe(false)
    const second = reading()!.cases[1].case
    act(() => openTrace(second))
    render()
    expect(text('[data-testid="traces-alone"]')).toBe('This piece of work alone')
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-alone"]')?.click())
    render()
    expect(useTraces.getState().inHand?.only).toBe('b'.repeat(32))
    expect(useRun.getState().run?.ended).toBeCloseTo(1.5, 6)
    expect(isOnStage()).toBe(true)
    expect(text('[data-testid="traces-other-runs"]')).toBe('This file holds 1 other run.')
    expect(has('[data-testid="traces-runs"]')).toBe(false)
    expect(text('[data-testid="traces-all"]')).toBe('All 2 runs of the file')
    expect(has('[data-testid="traces-alone"]')).toBe(false)
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-all"]')?.click())
    render()
    expect(useTraces.getState().inHand?.only).toBeNull()
    expect(useRun.getState().run?.ended).toBeCloseTo(61.5, 6)
    expect(has('[data-testid="traces-other-runs"]')).toBe(false)
    expect(text('[data-testid="traces-runs"]')).toBe('This file holds 2 runs.')
    // A file of one run offers neither, and says no count.
    openFirst()
    act(() => pick(null))
    render()
    expect(has('[data-testid="traces-alone"]')).toBe(false)
    expect(has('[data-testid="traces-runs"]')).toBe(false)
    expect(has('[data-testid="traces-all"]')).toBe(false)
  })

  it('the export dialog is told the record’s name while it is on the stage, so that "The trace" is headed by it and its file named after it; with none handed in the dialog knows of none', () => {
    const trace = { ...useExportSettings.getState(), what: 'trace' as const, format: 'md' as const }
    /** What the dialog knows of the app, as its own hook gathers it, and what it then says of "The trace" and of the results. */
    function Asks() {
      const context = useExportContext()
      return (
        <output
          data-testid="export-knows"
          data-recorded={context.factory?.recorded ?? 'none'}
          data-scenario={context.factory?.scenario}
          data-diagram={context.name}
          data-title={entryTitle(trace, context)}
          data-file={outputFileName(trace, context)}
          data-results={entryTitle({ what: 'results' }, context)}
        />
      )
    }
    const knows = () => ({ ...document.querySelector<HTMLElement>('[data-testid="export-knows"]')!.dataset })
    act(() => root.render(<Asks />))
    const { scenario, diagram } = knows()
    expect(scenario).not.toBe('')
    expect(knows()).toMatchObject({ recorded: 'none', title: scenario, file: `${diagram} - ${scenario} - trace.md`, results: scenario })
    // The first sample on the stage: the dialog hears of it the moment it is handed in.
    openFirst()
    expect(isOnStage()).toBe(true)
    const RECORD = 'agent-3-model-2-tool.otlp'
    // The results are of the scenario in hand, whatever is on the stage.
    expect(knows()).toMatchObject({ recorded: RECORD, scenario, title: RECORD, file: `${diagram} - ${RECORD} - trace.md`, results: scenario })
    // Closed: nothing of the record is left in what the dialog knows.
    act(() => closeRecordedRun())
    expect(knows()).toMatchObject({ recorded: 'none', title: scenario, file: `${diagram} - ${scenario} - trace.md` })
  })
})
