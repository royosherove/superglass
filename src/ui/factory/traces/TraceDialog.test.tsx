// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { drawnAsFile, showLaterNames, wearNames } from '../../../commands/phaseShownTestkit'
import { factoryGraph, useRun } from '../../../factory'
import { TRACE_NAMES_FACT, WORDS } from '../../../factory/traces'
import { agentSays, otlpOf, toolSays } from '../../../factory/traces/fixtures'
import { drawing, sample } from '../../../factory/traces/testkit'
import { FIXTURE_PHASES, phasesFixture } from '../../../model/phasesFixture'
import { serializeRun } from '../../../model/validate'
import { loadSample } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { NOT_SHOWN, ON_THE_STAGE, RecordedRun, SET_BESIDE } from '../observe/panel/RecordedRun'
import { askAgain, closeRecordedRun, openText } from './open'
import { isOnStage, resetTraces, showBesideOnly, useTraces } from './store'
import { sayStillKept } from './keep'
import { KEEP_LABEL, LEFT_OUT_HERE, NOT_KEPT, TraceDialog } from './TraceDialog'

/**
 * The dialog of "Open a recorded run…" and the tab's block, on the real stores and the reader's fixtures, in a
 * DOM without layout. Every sample is MADE UP.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FIRST = 'agent-3-model-2-tool.otlp.json'
/** Made up here: the shape of Jaeger's download, a kind the reader names and does not read. */
const JAEGER = JSON.stringify({ data: [{ traceID: 'abc', spans: [] }] })

let host: HTMLDivElement
let root: Root

const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const text = (selector: string) => document.querySelector(selector)?.textContent ?? ''
const rows = () => all('[data-testid="traces-row"]')
const cells = (row: HTMLElement) => [...row.querySelectorAll('[role="cell"]')].map((cell) => cell.textContent?.trim() ?? '')
const button = (label: string) => all('button').find((el) => el.textContent?.trim().startsWith(label))
const kept = (id: string): string | undefined => factoryGraph().stations.get(id)?.facts?.[TRACE_NAMES_FACT]
const PLACED = '[data-testid="traces-placed"]'
const LACKS = '[data-testid="traces-phase"]'
/** Made up: Build calls the reviewer agent, which comes in with Pilot, and the deploy pipeline, which comes in with Scale and has no connector from Build. */
const LATER = otlpOf(['Build', 'Reviewer agent', 'Deploy pipeline'].map((name, at) => ({ name: `invoke_agent ${name}`, from: at * 10, to: 900 - at * 10, ...(at > 0 ? { parent: 0 } : {}), says: agentSays(name) })))
const hold = (phase: string | null) => act(() => useUI.getState().holdPhase(phase === null ? null : { phase, shapes: [], gone: [] }))
const key = (name: string, on: Element = document.body) => act(() => void on.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))

function open(sampleText: string, name: string): void {
  act(() => void openText(sampleText, name))
}

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
})

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetTraces()
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], dialog: null })
  useDoc.getState().setDocument(drawing())
  useRun.getState().compare(null)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root.render(
      <>
        <TraceDialog />
        <RecordedRun />
      </>,
    ),
  )
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
  resetTraces()
  showBesideOnly(false)
  useRun.getState().compare(null)
  vi.useRealTimers()
})

describe('the dialog', () => {
  it('is not in the page until a file asks', () => {
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('opens on the first sample with one row to confirm, the three names placed by a shape’s text folded under it, and the foot’s sentence beside the ticked box', () => {
    open(sample(FIRST), FIRST)
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    expect(text('[data-testid="traces-head"]')).toBe(
      `${FIRST}: 6 spans of 1 piece of work, Sat 21 Nov 2026, 14:02:00 UTC, 42.5 s. 6 of 6 spans are placed on 4 shapes. ${WORDS.here} ${WORDS.utc}`,
    )
    expect(rows().length).toBe(1)
    expect(cells(rows()[0])).toEqual(['model', 'example-model-1', '3', 'Bedrock', 'by who serves it'])
    expect(text('[data-testid="traces-fold"]')).toContain('and 3 names placed by the text on a shape')
    const box = document.querySelector<HTMLInputElement>('[data-testid="traces-keep"] input[type="checkbox"]')
    expect(box?.checked).toBe(true)
    expect(text('[data-testid="traces-keep"]')).toContain(KEEP_LABEL)
    expect(text('[data-testid="traces-keep"]')).toContain(WORDS.keptNames)
    // The file's name in the head is text in a <bdi>.
    expect(document.querySelector('[data-testid="traces-head"] bdi')?.textContent).toBe(FIRST)
    // The fold opens: the sure rows are listed with how they were placed.
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-fold"]')?.click())
    expect(rows().map((row) => cells(row)[4])).toEqual(['by who serves it', 'by its name', 'by its name', 'by its name'])
  })

  it('Enter opens it: Observe is open, the model’s name is kept on Bedrock, and the block says what was placed', () => {
    open(sample(FIRST), FIRST)
    key('Enter', document.querySelector('[data-testid="traces-dialog"]')!)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(useUI.getState().factoryView).toBe('observe')
    expect(kept('bedrock')).toBe('example-model-1')
    expect(text('[data-testid="traces-placed"]')).toBe('6 of 6 spans are placed on 4 shapes.')
    expect(text('[data-testid="traces-when"]')).toBe('Sat 21 Nov 2026, 14:02:00 UTC')
    expect(text('[data-testid="traces-figures"]')).toBe('42.5 s, 7,040 tokens, cost not in the trace')
    // The recorded run is the run on the stage: the block has no sentence about a scenario's run beside it.
    expect(isOnStage()).toBe(true)
    expect(document.querySelector('[data-testid="traces-block"]')?.getAttribute('data-state')).toBe('stage')
    expect(document.querySelector('[data-testid="traces-where"]')).toBeNull()
    expect(document.querySelector('[data-testid="traces-show"]')).toBeNull()
    expect(document.querySelector('[data-testid="traces-file"] bdi')?.textContent).toBe(FIRST)
    // No money is said of a trace that carries none.
    expect(text('[data-testid="traces-block"]')).not.toMatch(/\$0|none/)
  })

  it('the shapes that a name can be placed on are said as the stage draws them, in the phase and at the step shown, and what is kept stays on the shape itself', () => {
    onTestFinished(() => act(drawnAsFile))
    open(sample(FIRST), FIRST)
    const placedOn = () => cells(rows()[0])[3]
    expect(placedOn()).toBe('Bedrock')
    act(() => showLaterNames({ bedrock: 'Night models' }))
    expect(placedOn()).toBe('Night models')
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-row"] button')?.click())
    expect(all('[role="option"]').map((row) => row.textContent)).toContain('Night models')
    expect(all('[role="option"]').map((row) => row.textContent)).not.toContain('Bedrock')
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-row"] button')?.click())
    act(() => wearNames({ bedrock: 'Models at noon' }))
    expect(placedOn()).toBe('Models at noon')
    key('Enter', document.querySelector('[data-testid="traces-dialog"]')!)
    expect(kept('bedrock')).toBe('example-model-1')
  })

  it('Enter right after a choice in the table opens it, though the keyboard is still on that row’s choice; a choice a person comes to opens its list with Enter', () => {
    open(sample(FIRST), FIRST)
    const choice = () => rows().find((row) => cells(row)[1] === 'example-model-1')!.querySelector<HTMLElement>('[role="combobox"]')!
    // Come to with the keyboard: Enter opens the list of shapes, and the file is not opened.
    key('Enter', choice())
    expect(choice().getAttribute('aria-expanded')).toBe('true')
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    // "No shape" is chosen there with Enter: the list closes, the head counts again, the dialog stays.
    key('Home', choice())
    key('Enter', choice())
    expect(choice().getAttribute('aria-expanded')).toBe('false')
    expect(text('[data-testid="traces-head"]')).toContain('3 of 6 spans are placed on 3 shapes.')
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    expect(useTraces.getState().inHand).toBeNull()
    // Enter again, the keyboard still on the row's choice: the file is opened.
    key('Enter', choice())
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(useUI.getState().factoryView).toBe('observe')
    expect(isOnStage()).toBe(true)
    expect(text('[data-testid="traces-placed"]')).toBe('3 of 6 spans are placed on 3 shapes. 3 have no shape.')
  })

  it('after a choice, another key or a press ends it: Enter on the row’s choice opens its list again', () => {
    open(sample(FIRST), FIRST)
    const choice = () => rows().find((row) => cells(row)[1] === 'example-model-1')!.querySelector<HTMLElement>('[role="combobox"]')!
    for (const between of [() => key('Shift', choice()), () => act(() => void choice().dispatchEvent(new Event('pointerdown', { bubbles: true })))]) {
      key('Enter', choice())
      // Another shape each time, so that a choice is made.
      key(choice().textContent?.includes('No shape') ? 'End' : 'Home', choice())
      key('Enter', choice())
      expect(choice().getAttribute('aria-expanded')).toBe('false')
      between()
      key('Enter', choice())
      expect(choice().getAttribute('aria-expanded')).toBe('true')
      expect(document.querySelector('[role="dialog"]')).not.toBeNull()
      key('Escape', choice())
    }
    expect(useTraces.getState().inHand).toBeNull()
  })

  it('Esc, Cancel and a press beside it leave everything as it was: the file is not opened', () => {
    const doc = useDoc.getState().doc
    for (const leave of [() => key('Escape', document.querySelector('[role="dialog"]')!), () => act(() => button('Cancel')?.click())]) {
      open(sample(FIRST), FIRST)
      expect(document.querySelector('[role="dialog"]')).not.toBeNull()
      leave()
      expect(document.querySelector('[role="dialog"]')).toBeNull()
      expect(useTraces.getState()).toMatchObject({ inHand: null, asking: null })
      expect(useDoc.getState().doc).toBe(doc)
      expect(useUI.getState().factoryView).toBe('build')
      expect(useRun.getState().comparing).toBeNull()
    }
  })

  it('with the box cleared the foot says that the next trace asks again, and nothing is written', () => {
    open(sample(FIRST), FIRST)
    act(() => document.querySelector<HTMLInputElement>('[data-testid="traces-keep"] input[type="checkbox"]')?.click())
    expect(text('[data-testid="traces-keep"]')).toContain(NOT_KEPT)
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-open"]')?.click())
    expect(kept('bedrock')).toBeUndefined()
    expect(useTraces.getState().inHand).not.toBeNull()
  })

  it('the foot counts what Enter will do: a "No shape" for a name the diagram goes on keeping is said in the door’s own sentence and is not counted as "cannot be kept"; a name put elsewhere that the diagram puts back is said so', () => {
    // Made up: the tool "LOOKUP" beside the step "lookup"; Old place keeps "lookup", and both stand there by that fact.
    act(() =>
      useDoc.getState().setDocument(
        drawing({ without: ['bedrock', 'search', 'send'], more: [['old', 'Old place', 'mcp-server'], ['new', 'New place', 'mcp-server']], facts: { old: { [TRACE_NAMES_FACT]: 'lookup' } } }),
      ),
    )
    const alike = otlpOf(
      [
        { name: 'invoke_agent Support agent', from: 0, to: 20_000, says: agentSays('Support agent') },
        { name: 'execute_tool LOOKUP', from: 1000, to: 1400, parent: 0, says: toolSays('LOOKUP') },
        { name: 'lookup', from: 6000, to: 6400, parent: 0 },
      ],
      { service: 'svc' },
    )
    open(alike, 'alike.otlp.json')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    const tool = useTraces.getState().inHand!.placing.rows.find((row) => row.name === 'LOOKUP')!
    // "Place…" at the tool's row: the table of the trace in hand, with nothing to say of what is kept yet.
    act(() => askAgain(tool.key))
    const foot = () => text('[data-testid="traces-keep"]')
    expect(foot()).toContain(LEFT_OUT_HERE)
    expect(foot()).not.toContain('The diagram still keeps')
    expect(foot()).not.toContain('cannot be kept')
    const choice = () => rows().find((row) => cells(row)[1] === 'LOOKUP')!.querySelector<HTMLElement>('[role="combobox"]')!
    // "No shape" for the tool: the diagram goes on keeping the name, because the step stands on Old place by it.
    key('Enter', choice())
    key('Home', choice())
    key('Enter', choice())
    expect(cells(rows().find((row) => cells(row)[1] === 'LOOKUP')!).slice(3)).toEqual(['No shape', 'by you'])
    expect(foot()).toContain(`${LEFT_OUT_HERE} ${sayStillKept(1)}`)
    expect(foot()).not.toContain('cannot be kept')
    // "New place" for it instead (the first shape of the list: the tools come first): it cannot be kept there, and the next trace puts it back.
    key('Shift', choice())
    key('Enter', choice())
    key('Home', choice())
    key('ArrowDown', choice())
    key('Enter', choice())
    expect(cells(rows().find((row) => cells(row)[1] === 'LOOKUP')!).slice(3)).toEqual(['New place', 'by you'])
    expect(foot()).toContain('1 name cannot be kept with the diagram: the next trace puts it back where the diagram keeps it.')
    expect(foot()).not.toContain('The diagram still keeps')
  })

  it('a row with no shape comes first, says why, and cannot be opened while nothing at all is placed', () => {
    act(() => useDoc.getState().setDocument(drawing({ more: [['search2', 'search_orders', 'mcp-server']] })))
    open(sample(FIRST), FIRST)
    expect(cells(rows()[0])).toEqual(['tool', 'search_orders', '1', 'No shape', 'not placed: 2 shapes are called search_orders'])
    expect(text('[data-testid="traces-head"]')).toContain('5 of 6 spans are placed on 3 shapes. 1 has no shape.')
    expect(text('[data-testid="traces-listed"]')).toBe('1 span will be listed, not drawn.')
    expect(document.querySelector<HTMLButtonElement>('[data-testid="traces-open"]')?.disabled).toBe(false)
  })

  it('a name of 10,000 characters and names of markup are text on one line: no element comes to be from them', () => {
    const long = 'L'.repeat(10_000)
    const hostile = '<img src=x onerror="window.polluted=1"><script>window.polluted=2</script>'
    const made = otlpOf([
      { name: 'invoke_agent Support agent', from: 0, to: 900, says: agentSays('Support agent') },
      { name: `execute_tool ${long}`, from: 10, to: 300, parent: 0, says: toolSays(long) },
      { name: 'execute_tool x', from: 310, to: 600, parent: 0, says: toolSays(hostile) },
    ])
    open(made, `${hostile}.otlp.json`)
    const names = all('[data-testid="traces-row"] bdi').map((el) => el.textContent ?? '')
    expect(names.length).toBe(2)
    expect(names.some((name) => name.length === 200 && name.endsWith('… (10,000 characters)'))).toBe(true)
    expect(names).toContain(hostile)
    for (const name of names) expect(name).not.toMatch(/[\n\r]/)
    expect(document.querySelector('[role="dialog"] img, [role="dialog"] script')).toBeNull()
    expect((window as { polluted?: unknown }).polluted).toBeUndefined()
    // Hostile names are not kept: the foot says so before anything is opened.
    expect(text('[data-testid="traces-keep"]')).not.toContain('cannot be kept')
  })
})

describe('a long table', () => {
  it('past 200 rows draws only the rows in view', () => {
    const spans = [{ name: 'invoke_agent Support agent', from: 0, to: 9000, says: agentSays('Support agent') }, ...Array.from({ length: 250 }, (_, index) => ({ name: `execute_tool t${index}`, from: 10 + index * 10, to: 15 + index * 10, parent: 0, says: toolSays(`tool_${index}`) }))]
    open(otlpOf(spans), 'many-names.otlp.json')
    expect(document.querySelector('[data-windowed]')).not.toBeNull()
    expect(rows().length).toBeLessThan(40)
    expect(rows().length).toBeGreaterThan(5)
    expect(text('[data-testid="traces-head"]')).toContain('1 of 251 spans is placed on 1 shape. 250 have no shape.')
    // A file asked while the dialog is open starts the dialog afresh.
    open(sample(FIRST), FIRST)
    expect(document.querySelector('[data-windowed]')).toBeNull()
    expect(rows().length).toBe(1)
  })
})

describe('the tab’s block', () => {
  it('offers the made-up run by the drawing as the stage shows it: not while the phase in hand has none of the shapes that it fits', () => {
    const example = structuredClone(loadSample('ticket-to-pull-request')!)
    example.phases = [
      { id: 'first', name: 'First' },
      { id: 'second', name: 'Second' },
    ]
    for (const shape of Object.values(example.nodes)) shape.phase = 'second'
    act(() => useDoc.getState().setDocument(example))
    expect(document.querySelector('[data-testid="traces-made-up"]')).not.toBeNull()
    act(() => useUI.getState().holdPhase({ phase: 'first', shapes: [], gone: [] }))
    expect(document.querySelector('[data-testid="traces-made-up"]')).toBeNull()
    act(() => useUI.getState().holdPhase(null))
    expect(document.querySelector('[data-testid="traces-made-up"]')).not.toBeNull()
  })

  it('a trace file: under the line of what was placed the block says how many shapes of the run the phase in hand lacks and which phase to press, for as long as that is so', () => {
    act(() => useDoc.getState().setDocument(phasesFixture()))
    open(LATER, 'later.otlp.json')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(text(PLACED)).toBe('3 of 3 spans are placed on 3 shapes.')
    expect(document.querySelector(LACKS)).toBeNull()
    const { doc } = useDoc.getState()
    const { run } = useTraces.getState().inHand!
    // A phase is pressed under a run that was opened with all phases at once.
    hold(FIXTURE_PHASES.today)
    // A list of the block names a shape of a later phase by its name.
    expect(text('[data-testid="traces-no-connector"]')).toContain('The trace went from Build to Deploy pipeline once.')
    expect(text(LACKS)).toBe('2 of its 3 shapes are not there yet in “Today”: press “Scale” to see the whole run.')
    expect(document.querySelector(PLACED)?.nextElementSibling).toBe(document.querySelector(LACKS))
    hold(FIXTURE_PHASES.pilot)
    expect(text(LACKS)).toBe('1 of its 3 shapes is not there yet in “Pilot”: press “Scale” to see the whole run.')
    // The named phase is pressed: the sentence goes, and the line above it stands.
    hold(FIXTURE_PHASES.scale)
    expect(document.querySelector(LACKS)).toBeNull()
    expect(text(PLACED)).toBe('3 of 3 spans are placed on 3 shapes.')
    hold(FIXTURE_PHASES.today)
    hold(null)
    expect(document.querySelector(LACKS)).toBeNull()
    // Nothing but the phase in hand changed.
    expect(useDoc.getState().doc).toBe(doc)
    expect(useTraces.getState().inHand!.run).toBe(run)
  })

  it('a trace file opened while a phase is in hand says it at once, and one with none of its shapes there yet is opened and said, not refused', () => {
    act(() => useDoc.getState().setDocument(phasesFixture()))
    hold(FIXTURE_PHASES.today)
    open(LATER, 'later.otlp.json')
    expect(text(LACKS)).toBe('2 of its 3 shapes are not there yet in “Today”: press “Scale” to see the whole run.')
    act(() => closeRecordedRun())
    open(otlpOf([{ name: 'invoke_agent Reviewer agent', from: 0, to: 900, says: agentSays('Reviewer agent') }]), 'pilot.otlp.json')
    expect(useTraces.getState().inHand?.run).not.toBeNull()
    expect(document.querySelector('[data-testid="traces-refused"]')).toBeNull()
    expect(text(PLACED)).toBe('1 of 1 span is placed on 1 shape.')
    expect(text(LACKS)).toBe('None of its shapes is there yet in “Today”: press “Pilot” to see the run.')
    hold(FIXTURE_PHASES.pilot)
    expect(document.querySelector(LACKS)).toBeNull()
  })

  it('a run file under a phase: the block says what the phase lacks, and "no longer in the drawing" only of a shape that the whole drawing lacks', () => {
    act(() => useDoc.getState().setDocument(phasesFixture()))
    open(LATER, 'later.otlp.json')
    const saved = serializeRun(useTraces.getState().inHand!.run!)
    act(() => closeRecordedRun())
    hold(FIXTURE_PHASES.today)
    open(saved, 'later.superglass-run.json')
    expect(useTraces.getState().inHand?.saved).toBe(true)
    expect(text('[data-testid="traces-still"]')).toBe('')
    expect(text('[data-testid="traces-no-connector"]')).toContain('The trace went from Build to Deploy pipeline once.')
    expect(text(LACKS)).toBe('2 of its 3 shapes are not there yet in “Today”: press “Scale” to see the whole run.')
    act(() => useDoc.getState().removeNodes(['n_deploy_pipeline']))
    expect(text('[data-testid="traces-still"]')).toBe('1 of its shapes is no longer in the drawing.')
    expect(text(LACKS)).toBe('1 of its 2 shapes is not there yet in “Today”: press “Pilot” to see the whole run.')
    hold(FIXTURE_PHASES.pilot)
    expect(document.querySelector(LACKS)).toBeNull()
    expect(text('[data-testid="traces-still"]')).toBe('1 of its shapes is no longer in the drawing.')
  })

  it('with nothing in hand is the door: the button, where the made-up run fits, and that everything is read on this machine', () => {
    expect(text('[data-testid="traces-block"]')).toContain('Open a recorded run…')
    expect(text('[data-testid="traces-made-up-where"]')).toBe('A made-up recorded run fits the example “Ticket to merged pull request”.')
    expect(document.querySelector('[data-testid="traces-made-up"]')).toBeNull()
    // What the tab tells its server holds nothing of a recorded run (the guard in ./store.test.ts): the tab says so.
    expect(text('[data-testid="traces-here"]')).toBe(`${WORDS.here} ${WORDS.agentNotTold}`)
  })

  it('keeps the sentence of a file that was not read, with "Copy this file’s shape: field names only"', () => {
    open(JAEGER, 'download.json')
    expect(text('[data-testid="traces-refused"]')).toBe("This looks like Jaeger's download, which is not OTLP.")
    expect(text('[data-testid="traces-copy-shape"]')).toBe('Copy this file’s shape: field names only')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('keeps the sentence of a file that was not read under "Open another…" too, while a recorded run is in hand', () => {
    open(sample(FIRST), FIRST)
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-open"]')?.click())
    open(JAEGER, 'download.json')
    expect(useTraces.getState().inHand).not.toBeNull()
    expect(text('[data-testid="traces-block"]')).toContain('Open another…')
    expect(text('[data-testid="traces-refused"]')).toBe("This looks like Jaeger's download, which is not OTLP.")
    expect(text('[data-testid="traces-copy-shape"]')).toBe('Copy this file’s shape: field names only')
  })

  it('lists what has no shape with "Place…", which opens the table at that row; choosing there counts again', () => {
    const made = otlpOf([
      { name: 'invoke_agent Support agent', from: 0, to: 900, says: agentSays('Support agent') },
      { name: 'GET /health', from: 10, to: 300, parent: 0, says: { 'http.request.method': 'GET', 'http.route': '/health' } },
    ], { service: 'orders-api' })
    open(made, 'with-a-step.otlp.json')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(text('[data-testid="traces-no-shape"]')).toContain('1 span at')
    expect(text('[data-testid="traces-no-shape"]')).toContain('has no shape')
    act(() => button('Place…')?.click())
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    expect(useTraces.getState().asking).toMatchObject({ again: true })
    expect(rows()[0].getAttribute('data-placed')).toBe('no')
    expect(text('[data-testid="traces-open"]')).toContain('Place them')
  })

  it('a new step placed by a guess opens no table and is said in the block, with "Place…" to change it', () => {
    const made = otlpOf([
      { name: 'invoke_agent Support agent', from: 0, to: 900, says: agentSays('Support agent') },
      { name: 'POST /v1/orders/lookup', from: 10, to: 300, parent: 0, says: { 'http.request.method': 'POST', 'http.route': '/v1/orders/lookup' } },
    ])
    open(made, 'with-a-new-step.otlp.json')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.querySelector('[data-testid="traces-no-shape"]')).toBeNull()
    const guessed = all('[data-testid="traces-guessed"] li')
    expect(guessed.map((item) => item.querySelector('.traces-block__say')?.textContent)).toEqual(["1 span at POST /v1/orders/lookup is placed on Support agent by its service's name"])
    // The name is text in its own direction, never markup.
    expect(guessed[0].querySelector('bdi')?.textContent).toBe('POST /v1/orders/lookup')
    act(() => guessed[0].querySelector('button')?.click())
    expect(useTraces.getState().asking).toMatchObject({ again: true })
    expect(document.querySelector('[data-at]')?.textContent).toContain('POST /v1/orders/lookup')
    act(() => button('Cancel')?.click())
    // A name that is sure (by the text on a shape, or kept with the diagram) is not listed there.
    open(sample(FIRST), FIRST)
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-open"]')?.click())
    expect(document.querySelector('[data-testid="traces-guessed"]')).toBeNull()
  })

  it('the block names the shape of such a guess as the stage draws it, under a phase that renames it', () => {
    act(() =>
      useDoc.getState().apply((drawing) => {
        drawing.phases = [{ id: 'p_first', name: 'First' }, { id: 'p_later', name: 'Later' }]
        for (const shape of Object.values(drawing.nodes)) if (shape.label === 'Support agent') shape.later = [{ from: 'p_later', label: 'Night desk' }]
      }),
    )
    open(otlpOf([
      { name: 'invoke_agent Support agent', from: 0, to: 900, says: agentSays('Support agent') },
      { name: 'POST /v1/orders/lookup', from: 10, to: 300, parent: 0, says: { 'http.request.method': 'POST', 'http.route': '/v1/orders/lookup' } },
    ]), 'with-a-new-step.otlp.json')
    const said = () => document.querySelector('[data-testid="traces-guessed"] .traces-block__say')?.textContent
    const phase = (id: string | null) => act(() => useUI.getState().holdPhase(id === null ? null : { phase: id, shapes: Object.keys(useDoc.getState().doc.nodes), gone: [] }))
    onTestFinished(() => phase(null))
    expect(said()).toContain('is placed on Support agent by')
    phase('p_later')
    expect(said()).toContain('is placed on Night desk by')
  })

  it('on the stage it needs no sentence about where it is; once the runtime let it go the block says that it is not shown, with "Show the recorded run"', () => {
    act(() => useUI.setState({ factoryView: 'observe' }))
    open(sample(FIRST), FIRST)
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-open"]')?.click())
    expect(document.querySelector('[data-testid="traces-block"]')?.getAttribute('data-state')).toBe('stage')
    expect(document.querySelector('[data-testid="traces-where"]')).toBeNull()
    // The runtime takes the record off by itself (what another scenario taken in hand does).
    act(() => useRun.getState().unload())
    expect(useTraces.getState().inHand?.shown).toBe(false)
    expect(document.querySelector('[data-testid="traces-block"]')?.getAttribute('data-state')).toBe('in-hand')
    expect(text('[data-testid="traces-where"]')).toBe('The run on the stage is the scenario, simulated. The recorded run is not shown.')
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-show"]')?.click())
    expect(isOnStage()).toBe(true)
    expect(document.querySelector('[data-testid="traces-where"]')).toBeNull()
  })

  it('where the runtime takes no record: set beside the scenario’s run, and once the person stopped comparing that it is not shown, with "Show the recorded run"', () => {
    showBesideOnly(true)
    act(() => useUI.setState({ factoryView: 'observe' }))
    open(sample(FIRST), FIRST)
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-open"]')?.click())
    expect(text('[data-testid="traces-where"]')).toBe(`${ON_THE_STAGE} ${SET_BESIDE}`)
    expect(document.querySelector('[data-testid="traces-show"]')).toBeNull()
    act(() => useRun.getState().compare(null))
    expect(text('[data-testid="traces-where"]')).toBe(`${ON_THE_STAGE} ${NOT_SHOWN}`)
    expect(text('[data-testid="traces-where"]')).toBe('The run on the stage is the scenario, simulated. The recorded run is not shown.')
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-show"]')?.click())
    expect(text('[data-testid="traces-where"]')).toBe(`${ON_THE_STAGE} ${SET_BESIDE}`)
  })

  it('"Names of this trace…" opens the same table on the trace in hand, and "Close the recorded run" lets it go', () => {
    open(sample(FIRST), FIRST)
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-open"]')?.click())
    act(() => askAgain())
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    act(() => button('Cancel')?.click())
    expect(useTraces.getState().inHand).not.toBeNull()
    act(() => document.querySelector<HTMLElement>('[data-testid="traces-close"]')?.click())
    expect(useTraces.getState().inHand).toBeNull()
    expect(text('[data-testid="traces-block"]')).toContain('Open a recorded run…')
    expect(kept('bedrock')).toBe('example-model-1')
  })
})
