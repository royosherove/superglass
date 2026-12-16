// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { describeFactory } from '../../../api/factoryText'
import { factoryGraph, graphOfRun, openScenario, useRun } from '../../../factory'
import { madeUpTrace, readTraceFile, sayFigures, sayGone, TRACE_LIMITS, TRACE_NAMES_FACT } from '../../../factory/traces'
import type { TraceFile } from '../../../factory/traces'
import { drawing, fileOf, sample } from '../../../factory/traces/testkit'
import type { DrawingOptions } from '../../../factory/traces/testkit'
import { agentSays, modelSays, otlpOf, toolSays } from '../../../factory/traces/fixtures'
import type { ArchDocument } from '../../../model/types'
import { currentViewState } from '../../../remote/uiActions'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { inHandSentence } from '../../agent/context'
import { compareLines, recordedLines } from '../observe/panel/facts'
import { findings, reading } from '../observe/reading'
import type { CompareLine } from '../observe/panel/facts'
import { LEFT_OUT_KEY, leftOut, leftOutNow, rememberLeftOut, sayStillKept } from './keep'
import { STRANGERS_NAME_ALONE, strangersName } from '../../../testing/strangersName'
import { askAgain, asks, cancelAsking, closeRecordedRun, finish, onStage, openFile, openMadeUp, openText, SAY_READING_OVER, sayOpenedFile } from './open'
import { phaseLacks, sayPhaseLacks } from './phaseLacks'
import { drawingPrint, enterObserve, isBeside, leaveObserve, PLACE_AGAIN_AFTER, placeOn, resetTraces, showAgain, showBesideOnly, useTraces } from './store'

/**
 * The way from a trace file to a recorded run in hand, on the real stores and the reader's own fixtures and
 * small drawing (Support agent, Bedrock, search_orders, send_reply, a call from the agent to each). Every sample
 * is MADE UP: no system wrote it.
 *
 * This file holds the door, the table's answer, what is kept and placing again, and the way a record is set
 * BESIDE the scenario's own run: what a runtime that takes no record leaves (`showBesideOnly(true)`, for every
 * test here). The record ON THE STAGE, which is what the app does, is held in ./stage.test.ts.
 */

const FIRST = 'agent-3-model-2-tool.otlp.json'

const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
/** The facts of a shape as the runtime reads them off the open document. */
const factsOf = (id: string): Record<string, string> => factoryGraph().stations.get(id)?.facts ?? {}
const kept = (id: string): string | undefined => factsOf(id)[TRACE_NAMES_FACT]

function stage(doc: ArchDocument = drawing(), view: 'observe' | 'build' = 'observe'): void {
  useUI.setState({ appMode: 'factory', factoryView: view, scenarioId: null, toasts: [], dialog: null })
  useDoc.getState().setDocument(doc)
}

/** The first sample opened with the table answered as it stands, the box ticked or not. */
function opened(keep: boolean): TraceFile {
  expect(openText(sample(FIRST), FIRST)).toBe('asked')
  const asking = useTraces.getState().asking
  if (!asking) throw new Error('nothing asked')
  expect(finish(asking.file, asking.choices, { keep }).outcome).toBe('opened')
  return asking.file
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetTraces()
  showBesideOnly(true)
  useRun.getState().compare(null)
  stage()
})

afterEach(() => {
  resetTraces()
  showBesideOnly(false)
  useRun.getState().compare(null)
  vi.useRealTimers()
})

describe('a recorded record beside the scenario’s own run', () => {
  it('is taken by compare({ run, name }), and neither the trail of what was tried nor the bottleneck moves', () => {
    const before = useRun.getState()
    const placed = placeOn(fileOf(sample(FIRST), FIRST), new Map())
    expect(placed.run?.source).toBe('recorded')
    useRun.getState().compare({ run: placed.run!, name: 'Recorded 21 Nov, 14:02 UTC' })
    const after = useRun.getState()
    expect(after.comparing).toMatchObject({ what: 'run', name: 'Recorded 21 Nov, 14:02 UTC' })
    expect(after.comparing?.run).toBe(placed.run)
    expect(after.tried).toBe(before.tried)
    expect(after.constraint).toBe(before.constraint)
    expect(after.run).toBe(before.run)
  })

  it('is where the record goes when the runtime takes no record: the one place that asks says no here, and yes where the runtime has `load`', () => {
    expect(onStage()).toBe(false)
    showBesideOnly(false)
    expect(typeof useRun.getState().load).toBe('function')
    expect(onStage()).toBe(true)
  })
})

describe('opening a trace file', () => {
  it('asks the table when a model was placed by a guess, and changes nothing until it is answered', () => {
    const doc = useDoc.getState().doc
    expect(openText(sample(FIRST), FIRST)).toBe('asked')
    expect(useUI.getState().dialog).toBe('traces')
    expect(useTraces.getState().asking?.file.name).toBe(FIRST)
    expect(useTraces.getState().inHand).toBeNull()
    expect(useRun.getState().comparing).toBeNull()
    expect(useDoc.getState().doc).toBe(doc)
    expect(toasts()).toEqual([])
  })

  it('Cancel leaves everything as it was: the file is not opened', () => {
    const doc = useDoc.getState().doc
    openText(sample(FIRST), FIRST)
    cancelAsking()
    expect(useUI.getState().dialog).toBeNull()
    expect(useTraces.getState()).toMatchObject({ inHand: null, asking: null })
    expect(useDoc.getState().doc).toBe(doc)
    expect(useRun.getState().comparing).toBeNull()
  })

  it('opened with the box ticked: the model’s name is kept on Bedrock in one undo step, Observe is open, the record is beside the run and a toast says what was placed', () => {
    stage(drawing(), 'build')
    const before = useDoc.getState().doc
    const file = opened(true)
    expect(kept('bedrock')).toBe('example-model-1')
    expect(kept('agent')).toBeUndefined()
    const hand = useTraces.getState().inHand
    expect(hand?.file).toBe(file)
    expect(hand?.run?.source).toBe('recorded')
    // The table as it then stands: what was a guess is kept with the diagram.
    expect(hand?.placing.rows.find((row) => row.name === 'example-model-1')).toMatchObject({ shape: 'bedrock', how: 'kept', guess: false })
    expect(useUI.getState().factoryView).toBe('observe')
    expect(useUI.getState().dialog).toBeNull()
    expect(isBeside()).toBe(true)
    expect(useRun.getState().comparing).toMatchObject({ what: 'run', name: 'Recorded 21 Nov, 14:02 UTC' })
    expect(toasts()).toContain(sayOpenedFile(hand!.report))
    expect(toasts()).toContain('Opened “agent-3-model-2-tool.otlp.json”. 6 of 6 spans are placed on 4 shapes.')
    // One step back and the fact is gone; nothing else of the file was ever written into the document.
    useDoc.getState().undo()
    expect(useDoc.getState().doc.nodes).toEqual(before.nodes)
    useDoc.getState().redo()
    expect(kept('bedrock')).toBe('example-model-1')
  })

  it('says the name of the file that was opened as a sentence says the one file that it names', () => {
    opened(true)
    useUI.setState({ toasts: [] })
    expect(openText(sample(FIRST), strangersName('.otlp.json'))).toBe('opened')
    expect(toasts()).toContain(`Opened ${STRANGERS_NAME_ALONE}. 6 of 6 spans are placed on 4 shapes.`)
  })

  it('the second trace of the same system asks nothing', () => {
    opened(true)
    useUI.setState({ toasts: [] })
    expect(openText(sample(FIRST), FIRST)).toBe('opened')
    expect(useUI.getState().dialog).toBeNull()
    expect(toasts()).toContain('Opened “agent-3-model-2-tool.otlp.json”. 6 of 6 spans are placed on 4 shapes.')
  })

  it('opened with the box cleared: nothing is written into the document, and the next trace asks again', () => {
    const doc = useDoc.getState().doc
    opened(false)
    expect(useDoc.getState().doc).toBe(doc)
    expect(kept('bedrock')).toBeUndefined()
    expect(openText(sample(FIRST), FIRST)).toBe('asked')
  })

  it('a new step never opens the table: placed by a guess or listed with no shape, the run is opened', () => {
    const text = otlpOf([
      { name: 'invoke_agent Support agent', from: 0, to: 900, says: agentSays('Support agent') },
      { name: 'POST /v1/orders', from: 10, to: 300, parent: 0, says: { 'http.request.method': 'POST', 'http.route': '/v1/orders' } },
      { name: 'execute_tool search_orders', from: 310, to: 600, parent: 0, says: toolSays('search_orders') },
    ])
    // The step's service is called as the agent's shape is: placed by a guess, with no question.
    expect(openText(text, 'with-a-step.otlp.json')).toBe('opened')
    expect(useTraces.getState().inHand?.placing.rows.find((row) => row.what === 'step')).toMatchObject({ shape: 'agent', how: 'service', guess: true })
    expect(useUI.getState().dialog).toBeNull()
    // A step of a service the drawing has no shape for: listed with no shape, and still no question.
    const other = otlpOf(
      [
        { name: 'invoke_agent Support agent', from: 0, to: 900, says: agentSays('Support agent') },
        { name: 'GET /health', from: 10, to: 300, parent: 0, says: { 'http.request.method': 'GET', 'http.route': '/health' } },
      ],
      { service: 'orders-api' },
    )
    expect(openText(other, 'another-step.otlp.json')).toBe('opened')
    expect(useTraces.getState().inHand?.placing.rows.find((row) => row.what === 'step')).toMatchObject({ shape: null, how: 'none' })
    expect(useUI.getState().dialog).toBeNull()
  })

  it('a new tool or a new model asks, and a name left with no shape before does not ask again', () => {
    const text = otlpOf([
      { name: 'invoke_agent Support agent', from: 0, to: 900, says: agentSays('Support agent') },
      { name: 'execute_tool refund_order', from: 310, to: 600, parent: 0, says: toolSays('refund_order') },
    ])
    const file = fileOf(text, 'a-new-tool.otlp.json')
    expect(asks(placeOn(file, new Map()).placing)).toBe(true)
    expect(openText(text, 'a-new-tool.otlp.json')).toBe('asked')
    finish(file, new Map(), { keep: true })
    expect(leftOut(useDoc.getState().doc.id)).toEqual(['tool\nrefund_order'])
    expect(openText(text, 'a-new-tool.otlp.json')).toBe('opened')
    expect(useTraces.getState().inHand?.placing.rows.find((row) => row.name === 'refund_order')).toMatchObject({ shape: null, how: 'you' })
  })

  it('a file of which nothing is placed asks, and cannot be opened as it stands', () => {
    stage(drawing({ without: ['agent', 'bedrock', 'search', 'send'], more: [['other', 'Something else', 'mcp-server']] }))
    expect(openText(sample(FIRST), FIRST)).toBe('asked')
    const asking = useTraces.getState().asking!
    expect(finish(asking.file, asking.choices, { keep: true }).outcome).toBe('refused')
    expect(useTraces.getState().inHand).toBeNull()
    expect(toasts()).toContain('No span of this file is placed on a shape of the drawing.')
  })

  it('a file that is not read: one toast with the reader’s sentence, nothing changes, and the tab keeps the sentence with the file’s shape and no value of it', () => {
    const doc = useDoc.getState().doc
    // Made up here: the shape of Jaeger's download, a kind the reader names and does not read.
    const text = JSON.stringify({ data: [{ traceID: 'secret-id-4812', spans: [{ operationName: 'secret-operation' }] }] })
    expect(openText(text, 'download.json')).toBe('refused')
    const refused = useTraces.getState().refused
    expect(toasts()).toEqual([refused!.say])
    expect(refused!.say).toBe("This looks like Jaeger's download, which is not OTLP.")
    expect(refused!.shape).toMatch(/traceID/)
    expect(refused!.shape).toMatch(/operationName/)
    expect(refused!.shape).not.toMatch(/secret/)
    expect(useTraces.getState().inHand).toBeNull()
    expect(useDoc.getState().doc).toBe(doc)
    expect(useUI.getState().dialog).toBeNull()
  })

  it('a file over the limit is refused by its size, before its text is read', async () => {
    const text = vi.fn(async () => '')
    const big = { name: 'big.otlp.json', size: TRACE_LIMITS.text + 1, text } as unknown as File
    expect(await openFile(big)).toBe('refused')
    expect(text).not.toHaveBeenCalled()
    expect(toasts()).toEqual(['This file is larger than Superglass reads as a recorded run: 64 MB of text at the most.'])
  })

  it('says "Reading {name}…" before a text over 4 MB is parsed, and not for a small one', async () => {
    const file = (size: number) => ({ name: 'folder/run\n.otlp.json', size, text: async () => '{}' }) as unknown as File
    await openFile(file(100))
    expect(toasts().some((say) => say.startsWith('Reading'))).toBe(false)
    await openFile(file(SAY_READING_OVER + 1))
    expect(toasts()).toContain('Reading “folder/run .otlp.json”…')
  })

  it('says the name of the file that is being read as a sentence says the one file that it names, and “a file with no name” where it shows nothing', async () => {
    const large = (name: string) => ({ name, size: SAY_READING_OVER + 1, text: async () => '{}' }) as unknown as File
    await openFile(large(strangersName('.otlp.json')))
    await openFile(large('\u202e \u2028'))
    expect(toasts().filter((say) => say.startsWith('Reading'))).toEqual([`Reading ${STRANGERS_NAME_ALONE}…`, 'Reading a file with no name…'])
  })

  it('does nothing in Basic', () => {
    useUI.setState({ appMode: 'basic' })
    expect(openText(sample(FIRST), FIRST)).toBe('refused')
    expect(useTraces.getState()).toMatchObject({ inHand: null, asking: null, refused: null })
    expect(toasts()).toEqual([])
  })

  it('opening another file lets the one in hand go, and "Close the recorded run" leaves the facts and nothing else', () => {
    opened(true)
    const first = useTraces.getState().inHand!.run
    expect(openMadeUp()).toBe('asked')
    // Asked about, not opened yet: the one in hand stays until the table is answered.
    expect(useTraces.getState().inHand?.run).toBe(first)
    cancelAsking()
    closeRecordedRun()
    expect(useTraces.getState().inHand).toBeNull()
    expect(useRun.getState().comparing).toBeNull()
    expect(kept('bedrock')).toBe('example-model-1')
  })
})

describe('a recorded run is Observe’s', () => {
  it('leaving Observe ends the comparison, and coming back sets the record beside again', () => {
    opened(false)
    expect(isBeside()).toBe(true)
    useUI.setState({ factoryView: 'simulate' })
    leaveObserve()
    expect(useRun.getState().comparing).toBeNull()
    expect(useTraces.getState().inHand?.shown).toBe(true)
    useUI.setState({ factoryView: 'observe' })
    enterObserve()
    expect(isBeside()).toBe(true)
  })

  it('"Stop comparing" keeps it in hand, not shown, until "Show the recorded run"', () => {
    opened(false)
    useRun.getState().compare(null)
    expect(useTraces.getState().inHand?.shown).toBe(false)
    enterObserve()
    expect(isBeside()).toBe(false)
    showAgain()
    expect(isBeside()).toBe(true)
  })
})

/** A run of this part of the scenario stands whole on the stage. */
function runOf(part: 'lead' | 'load'): void {
  useRun.getState().ensure()
  vi.advanceTimersByTime(3000)
  useRun.getState().setPart(part)
  vi.advanceTimersByTime(3000)
  expect(useRun.getState()).toMatchObject({ part, status: 'ready' })
  expect(useRun.getState().run?.part).toBe(part)
}

/** A visit to Build and back, as Observe's `leave` and `enter` make it. */
function toBuildAndBack(): void {
  useUI.setState({ factoryView: 'build' })
  leaveObserve()
  useUI.setState({ factoryView: 'observe' })
  enterObserve()
}

// A trace's record is of the load (src/factory/traces/record.ts). The runtime lets a record of the other part go
// whenever a run comes to stand (its `refreshBaseline`: the comparison follows the part): beside a run of the
// lead, that is every time the run is worked out again. That stop is the runtime's, never the person's.
describe('beside a run of the lead: the runtime’s own stop is not the person’s "Stop comparing"', () => {
  // Which part is read is the runtime's own state and outlives a document: the tests after these read the load again, as they always did.
  afterEach(() => {
    useRun.getState().setPart('load')
    vi.advanceTimersByTime(3000)
  })

  it('a shape deleted after a visit to Build: the trace is placed again and the new record is beside the run, as with the load; Mod+Z the same', async () => {
    for (const part of ['load', 'lead'] as const) {
      resetTraces()
      useRun.getState().compare(null)
      stage()
      runOf(part)
      opened(false)
      toBuildAndBack()
      expect(isBeside(), part).toBe(true)
      useUI.setState({ toasts: [] })
      useDoc.getState().removeNodes(['send'])
      await vi.advanceTimersByTimeAsync(2500)
      const hand = useTraces.getState().inHand!
      expect(hand.report.recorded, part).toMatchObject({ spans: 6, placed: 5, shapes: 3 })
      expect(hand.shown, part).toBe(true)
      expect(isBeside(), part).toBe(true)
      expect(useRun.getState().comparing?.run, part).toBe(hand.run)
      expect(toasts(), part).toEqual([sayGone('send_reply', 1)])
      useDoc.getState().undo()
      await vi.advanceTimersByTimeAsync(2500)
      expect(useTraces.getState().inHand!.report.recorded, part).toMatchObject({ placed: 6, shapes: 4 })
      expect(useTraces.getState().inHand!.shown, part).toBe(true)
      expect(isBeside(), part).toBe(true)
    }
  })

  it('one piece of work chosen in the tab while the record is beside the load, and a number changed that placing does not read: beside the run once it stands again', async () => {
    runOf('load')
    opened(false)
    const before = useTraces.getState().inHand
    useRun.getState().setPart('lead')
    await vi.advanceTimersByTimeAsync(3000)
    expect(useRun.getState().run?.part).toBe('lead')
    expect(isBeside()).toBe(true)
    // The run is worked out again and nothing of what placing reads changed: the same record, beside it again.
    const run = useRun.getState().run
    useDoc.getState().apply((draft) => {
      draft.nodes.send.factory = { ...draft.nodes.send.factory, takes: 99 }
    })
    await vi.advanceTimersByTimeAsync(3000)
    expect(useRun.getState().run).not.toBe(run)
    expect(useTraces.getState().inHand).toBe(before)
    expect(isBeside()).toBe(true)
  })

  it('the person’s "Stop comparing" stays theirs: not shown, a change of the drawing places it again and does not show it, until "Show the recorded run"', async () => {
    runOf('lead')
    opened(false)
    toBuildAndBack()
    useRun.getState().compare(null)
    expect(useTraces.getState().inHand?.shown).toBe(false)
    useDoc.getState().removeNodes(['send'])
    await vi.advanceTimersByTimeAsync(2500)
    expect(useTraces.getState().inHand?.report.recorded.placed).toBe(5)
    expect(useTraces.getState().inHand?.shown).toBe(false)
    expect(useRun.getState().comparing).toBeNull()
    showAgain()
    expect(isBeside()).toBe(true)
    // Compared with something else by the person: theirs too.
    useRun.getState().compare('asDrawn')
    expect(useTraces.getState().inHand?.shown).toBe(false)
  })

  it('another scenario taken in hand, and the runtime lets the record go: in hand, not shown, until "Show the recorded run"', async () => {
    runOf('lead')
    opened(false)
    expect(openScenario().id).toBe('builtin:day')
    // The document's first scenario of its own is the scenario in hand from the moment it is there.
    const { id: _id, ...rest } = openScenario()
    const other = useDoc.getState().addScenario({ ...structuredClone(rest), name: 'Another scenario' })
    expect(openScenario().id).toBe(other)
    // Until its run stands the record is beside the run that is there; then the runtime lets it go.
    expect(isBeside()).toBe(true)
    await vi.advanceTimersByTimeAsync(3000)
    expect(useRun.getState()).toMatchObject({ part: 'lead', status: 'ready', comparing: null })
    expect(useTraces.getState().inHand).toMatchObject({ shown: false })
    showAgain()
    expect(isBeside()).toBe(true)
    // Beside this scenario's run now: worked out again, the record is beside it again.
    useDoc.getState().apply((draft) => {
      draft.nodes.send.factory = { ...draft.nodes.send.factory, takes: 99 }
    })
    await vi.advanceTimersByTimeAsync(3000)
    expect(useTraces.getState().inHand).toMatchObject({ shown: true })
    expect(isBeside()).toBe(true)
  })
})

/** A scenario of the document's own with one what-if (and, asked for, a change of its own), taken in hand. */
function withWhatIf(changes = false): void {
  const { id: _id, ...rest } = openScenario()
  const id = useDoc.getState().addScenario({
    ...structuredClone(rest),
    name: 'With a what-if',
    ...(changes ? { changes: [{ target: { node: 'search' }, set: { takes: 30 } }] } : {}),
    whatIfs: [{ id: 'slow', name: 'A slow tool', changes: [{ target: { node: 'send' }, set: { takes: 900 } }] }],
  })
  useUI.getState().setScenario(id)
}

/** What the run on the stage is compared with, as "what: name"; null for nothing. */
const compared = (): string | null => {
  const { comparing } = useRun.getState()
  return comparing ? `${comparing.what}: ${comparing.name}` : null
}

/** A number changed that placing does not read: the run is worked out again. */
async function runAgain(takes: number): Promise<void> {
  useDoc.getState().apply((draft) => {
    draft.nodes.send.factory = { ...draft.nodes.send.factory, takes }
  })
  await vi.advanceTimersByTimeAsync(3000)
  expect(useRun.getState().status).toBe('ready')
}

// The record takes the place of what the run was compared with, and the runtime reads the end of a comparison as
// the person's "Stop comparing" (with a what-if on the stage: not compared unasked again). So this seat asks the
// runtime again for what stood there, wherever it ends the record's comparison for good.
describe('what the run was compared with comes back when the record leaves its place', () => {
  afterEach(() => {
    resetTraces()
    useRun.getState().compare(null)
    useRun.getState().setWhatIf(null)
    useRun.getState().setPart('load')
    vi.advanceTimersByTime(3000)
  })

  it('a what-if on the stage, Observe left: compared with "No what-if" again, and still after the next run; load and lead', async () => {
    for (const part of ['load', 'lead'] as const) {
      resetTraces()
      useRun.getState().compare(null)
      stage()
      withWhatIf()
      runOf(part)
      useRun.getState().setWhatIf('slow')
      await vi.advanceTimersByTimeAsync(3000)
      expect(compared(), part).toBe('noWhatIf: No what-if')
      opened(false)
      await vi.advanceTimersByTimeAsync(3000)
      expect(isBeside(), part).toBe(true)
      useUI.setState({ factoryView: 'simulate' })
      leaveObserve()
      await vi.advanceTimersByTimeAsync(3000)
      expect(compared(), part).toBe('noWhatIf: No what-if')
      expect(useRun.getState().comparing?.run?.whatIf, part).toBeUndefined()
      await runAgain(77)
      expect(compared(), part).toBe('noWhatIf: No what-if')
      // The trace is still in hand, and back in Observe it is beside the run again.
      useUI.setState({ factoryView: 'observe' })
      enterObserve()
      expect(isBeside(), part).toBe(true)
    }
  })

  it('a what-if on the stage, "Close the recorded run": compared with "No what-if" again, and still after the next run; load and lead', async () => {
    for (const part of ['load', 'lead'] as const) {
      resetTraces()
      useRun.getState().compare(null)
      stage()
      withWhatIf()
      runOf(part)
      useRun.getState().setWhatIf('slow')
      await vi.advanceTimersByTimeAsync(3000)
      opened(false)
      await vi.advanceTimersByTimeAsync(3000)
      expect(isBeside(), part).toBe(true)
      closeRecordedRun()
      await vi.advanceTimersByTimeAsync(3000)
      expect(useTraces.getState().inHand, part).toBeNull()
      expect(compared(), part).toBe('noWhatIf: No what-if')
      await runAgain(78)
      expect(compared(), part).toBe('noWhatIf: No what-if')
    }
  })

  it('a what-if that came onto the stage while the record was beside the run is compared with "No what-if" once Observe is left', async () => {
    withWhatIf()
    runOf('load')
    opened(false)
    useRun.getState().setWhatIf('slow')
    await vi.advanceTimersByTimeAsync(3000)
    expect(isBeside()).toBe(true)
    useUI.setState({ factoryView: 'simulate' })
    leaveObserve()
    await vi.advanceTimersByTimeAsync(3000)
    expect(compared()).toBe('noWhatIf: No what-if')
  })

  it('a comparison the person chose (the factory as drawn, a kept run) is there again after a visit to Observe', async () => {
    withWhatIf(true)
    runOf('load')
    opened(false)
    useUI.setState({ factoryView: 'simulate' })
    leaveObserve()
    expect(compared()).toBeNull()
    useRun.getState().compare('asDrawn')
    await vi.advanceTimersByTimeAsync(3000)
    expect(compared()).toBe('asDrawn: As drawn')
    useUI.setState({ factoryView: 'observe' })
    enterObserve()
    expect(isBeside()).toBe(true)
    // The trace placed again under it is the seat's own swap: what is owed is still what the record first took the place of.
    useDoc.getState().removeNodes(['bedrock'])
    await vi.advanceTimersByTimeAsync(2500)
    expect(isBeside()).toBe(true)
    useUI.setState({ factoryView: 'simulate' })
    leaveObserve()
    await vi.advanceTimersByTimeAsync(3000)
    expect(compared()).toBe('asDrawn: As drawn')

    useRun.getState().keep('Kept before')
    const keptRun = useDoc.getState().doc.factory?.kept?.[0]
    expect(keptRun?.name).toBe('Kept before')
    useRun.getState().compare({ kept: keptRun!.id })
    await vi.advanceTimersByTimeAsync(3000)
    expect(compared()).toBe('kept: Kept before')
    useUI.setState({ factoryView: 'observe' })
    enterObserve()
    expect(isBeside()).toBe(true)
    closeRecordedRun()
    await vi.advanceTimersByTimeAsync(3000)
    expect(compared()).toBe('kept: Kept before')
  })

  it('the person’s own stop keeps its meaning: turned off before the record came, or while it was beside, nothing is compared afterwards', async () => {
    withWhatIf()
    runOf('load')
    useRun.getState().setWhatIf('slow')
    await vi.advanceTimersByTimeAsync(3000)
    expect(compared()).toBe('noWhatIf: No what-if')
    // Turned off by the person with the what-if on the stage, before any recorded run.
    useRun.getState().compare(null)
    opened(false)
    expect(isBeside()).toBe(true)
    useUI.setState({ factoryView: 'simulate' })
    leaveObserve()
    await vi.advanceTimersByTimeAsync(3000)
    expect(compared()).toBeNull()
    await runAgain(77)
    expect(compared()).toBeNull()

    // And the person's "Stop comparing" while the record is beside the run: nothing comes back when Observe is left.
    useRun.getState().compare('noWhatIf')
    await vi.advanceTimersByTimeAsync(3000)
    expect(compared()).toBe('noWhatIf: No what-if')
    useUI.setState({ factoryView: 'observe' })
    enterObserve()
    expect(isBeside()).toBe(true)
    useRun.getState().compare(null)
    expect(useTraces.getState().inHand?.shown).toBe(false)
    useUI.setState({ factoryView: 'simulate' })
    leaveObserve()
    await runAgain(78)
    expect(compared()).toBeNull()
  })

  it('nothing of the trace is placed any more: what the record took the place of is back at once, and the record takes it again when a shape is back', async () => {
    withWhatIf(true)
    runOf('load')
    useRun.getState().compare('asDrawn')
    await vi.advanceTimersByTimeAsync(3000)
    opened(false)
    expect(isBeside()).toBe(true)
    useDoc.getState().removeNodes(['agent', 'bedrock', 'search', 'send'])
    await vi.advanceTimersByTimeAsync(PLACE_AGAIN_AFTER + 3000)
    expect(useTraces.getState().inHand?.run).toBeNull()
    expect(compared()).toBe('asDrawn: As drawn')
    useDoc.getState().undo()
    await vi.advanceTimersByTimeAsync(PLACE_AGAIN_AFTER + 3000)
    expect(isBeside()).toBe(true)
    useUI.setState({ factoryView: 'simulate' })
    leaveObserve()
    await vi.advanceTimersByTimeAsync(3000)
    expect(compared()).toBe('asDrawn: As drawn')
  })

  it('Basic and back while the record is beside the run: what it took the place of is still owed, and is there when Observe is left for another view', async () => {
    withWhatIf()
    runOf('load')
    useRun.getState().setWhatIf('slow')
    await vi.advanceTimersByTimeAsync(3000)
    expect(compared()).toBe('noWhatIf: No what-if')
    opened(false)
    expect(isBeside()).toBe(true)
    // The interface is left: Observe's `leave` is called, and the runtime compares nothing in Basic.
    useUI.setState({ appMode: 'basic' })
    leaveObserve()
    await vi.advanceTimersByTimeAsync(3000)
    expect(compared()).toBeNull()
    // AI factory again, in the view that was open.
    useUI.setState({ appMode: 'factory' })
    enterObserve()
    await vi.advanceTimersByTimeAsync(3000)
    expect(isBeside()).toBe(true)
    useUI.setState({ factoryView: 'simulate' })
    leaveObserve()
    await vi.advanceTimersByTimeAsync(3000)
    expect(compared()).toBe('noWhatIf: No what-if')
  })

  it('another document asks nothing of its run: the trace goes, and nothing is compared', async () => {
    withWhatIf(true)
    runOf('load')
    useRun.getState().compare('asDrawn')
    await vi.advanceTimersByTimeAsync(3000)
    opened(false)
    const other = drawing()
    other.name = 'Another diagram'
    // What the seat asks of the runtime from here on, listened to on the runtime's own action.
    const compare = useRun.getState().compare
    const asked: unknown[] = []
    useRun.setState({
      compare: (what) => {
        asked.push(what)
        compare(what)
      },
    })
    try {
      useDoc.getState().setDocument(other)
      await vi.advanceTimersByTimeAsync(3000)
    } finally {
      useRun.setState({ compare })
    }
    expect(useTraces.getState().inHand).toBeNull()
    expect(asked).toEqual([])
    expect(compared()).toBeNull()
  })
})

describe('the table of the trace in hand, answered again', () => {
  it('"Place them" says what is placed now, and not "Opened …" a second time', () => {
    const file = opened(false)
    useUI.setState({ toasts: [] })
    askAgain()
    const asking = useTraces.getState().asking!
    expect(asking).toMatchObject({ again: true, file })
    // The person takes send_reply off its shape in the table (a row's key is what it is and its name) and presses "Place them".
    const row = useTraces.getState().inHand!.placing.rows.find((one) => one.name === 'send_reply')!
    expect(finish(file, new Map([...asking.choices, [row.key, null]]), { keep: false, again: asking.again }).outcome).toBe('opened')
    expect(toasts()).toEqual(['5 of 6 spans are placed on 3 shapes. 1 has no shape.'])
    // A file that is opened says "Opened …", as before.
    useUI.setState({ toasts: [] })
    expect(finish(file, new Map(), { keep: false }).outcome).toBe('opened')
    expect(toasts()).toEqual([sayOpenedFile(useTraces.getState().inHand!.report)])
  })
})

describe('a trace stays here', () => {
  it('what the tab tells its server holds nothing of a recorded run that is set beside the scenario’s own: no name of the file, no name of the trace, no figure', () => {
    opened(false)
    const told = JSON.stringify(currentViewState())
    for (const word of ['agent-3-model-2-tool', 'example-model-1', 'search_orders', 'send_reply', 'Recorded', '14:02', '42.5', '7,040', '7040']) expect(told, word).not.toContain(word)
  })

  it('the guard for the chat: with a recorded record ON the stage the tab tells its server that there is one and nothing of it', () => {
    const placed = placeOn(fileOf(sample(FIRST), FIRST), new Map())
    const before = useRun.getState()
    useRun.setState({ run: placed.run, status: 'ready', time: 12.3, followCase: placed.run!.items[0]?.case ?? null })
    try {
      const state = currentViewState()
      expect(state.run).toEqual({ status: 'ready', headline: 'A recorded run' })
      expect(state).toMatchObject({ time: 0, beat: -1, steps: 0, following: null, picked: null })
      const told = JSON.stringify(state)
      for (const word of ['agent-3-model-2-tool', 'example-model-1', 'search_orders', 'send_reply', 'Support agent', '14:02', '42.5', '7,040', '7040', '12.3']) expect(told, word).not.toContain(word)
    } finally {
      useRun.setState({ run: before.run, status: before.status, time: before.time, followCase: before.followCase })
    }
  })

  it('the guard for the chat under a phase: with a recorded run on the stage and a phase in hand that lacks its shapes, the tab and the chat are told what they are told with no phase in hand', () => {
    const doc = drawing()
    doc.phases = [
      { id: 'first', name: 'First' },
      { id: 'second', name: 'Second' },
    ]
    for (const shape of Object.values(doc.nodes)) shape.phase = 'second'
    useDoc.getState().setDocument(doc)
    const placed = placeOn(fileOf(sample(FIRST), FIRST), new Map())
    const before = useRun.getState()
    useRun.setState({ run: placed.run, status: 'ready', time: 12.3, followCase: placed.run!.items[0]?.case ?? null })
    try {
      const free = currentViewState()
      expect(inHandSentence(null)).toBeNull()
      useUI.getState().holdPhase({ phase: 'first', shapes: [], gone: [] })
      const sentence = sayPhaseLacks(phaseLacks(placed.run!, useDoc.getState().doc, 'first', { whole: factoryGraph(), inHand: graphOfRun() })!)
      expect(sentence).toBe('None of its shapes is there yet in “First”: press “Second” to see the run.')
      const state = currentViewState()
      expect(state.run).toEqual(free.run)
      expect(state.run).toEqual({ status: 'ready', headline: 'A recorded run' })
      expect(inHandSentence(null)).toBeNull()
      const told = JSON.stringify(state)
      for (const word of [sentence, 'None of its shapes', 'there yet', 'to see the run']) expect(told, word).not.toContain(word)
    } finally {
      useUI.getState().holdPhase(null)
      useRun.setState({ run: before.run, status: before.status, time: before.time, followCase: before.followCase })
    }
  })

  it('under a phase that lacks the shapes of a recorded run, "Worth a look" and the card are handed their names as not there yet, and no shape is said to be no longer in the drawing', () => {
    const doc = drawing()
    doc.phases = [
      { id: 'first', name: 'First' },
      { id: 'second', name: 'Second' },
    ]
    for (const shape of Object.values(doc.nodes)) shape.phase = 'second'
    useDoc.getState().setDocument(doc)
    const placed = placeOn(fileOf(sample(FIRST), FIRST), new Map())
    const worth = (): string => findings().map((one) => one.say).join(' ')
    try {
      useUI.getState().holdPhase({ phase: 'first', shapes: [], gone: [] })
      expect(useRun.getState().load(placed.run!, { keep: false })).toBe(true)
      const lacked = phaseLacks(placed.run!, useDoc.getState().doc, 'first', { whole: factoryGraph(), inHand: graphOfRun() })!
      const names = [...reading()!.notThere!.values()]
      expect(names).toHaveLength(lacked.lacking)
      expect(names).toContain('Support agent (not there yet in “First”)')
      expect(worth()).toContain('Support agent (not there yet in “First”) took longest: ')
      expect(worth()).not.toContain('no longer in the drawing')
      useUI.getState().holdPhase(null)
      expect(reading()!.notThere!.size).toBe(0)
      expect(worth()).toContain('Support agent took longest: ')
    } finally {
      useUI.getState().holdPhase(null)
      useRun.getState().unload()
    }
  })

  it('the recorded column never says "$0" of money the trace does not carry, nor a wait or a person’s time a trace cannot say', () => {
    const line = (measure: string, there: string): CompareLine => ({ measure, name: measure, here: 'x', there, better: true }) as CompareLine
    const lines = [line('done', '1'), line('cost', '$0.00'), line('costPerDone', '$0.00'), line('tokens', '0'), line('waiting', '0 s'), line('longestWait', '0 s'), line('peopleTime', '0 s'), line('touches', '0'), line('laps', '0')]
    const said = recordedLines(lines, { unknown: ['cost'] })
    expect(said.map((one) => one.there)).toEqual(['1', 'cost not in the trace', 'cost not in the trace', '0', '–', '–', '–', '–', '0'])
    expect(said.map((one) => one.here)).toEqual(lines.map((one) => one.here))
    expect(said.filter((one) => one.there !== '1' && one.there !== '0').every((one) => one.better === null)).toBe(true)
    expect(recordedLines(lines, { unknown: ['cost', 'tokens'] })[3].there).toBe('tokens not in the trace')
    expect(recordedLines(lines, { unknown: [] }).slice(1, 4).map((one) => one.there)).toEqual(['$0.00', '$0.00', '0'])
  })

  it('the recorded column says the time it really took and its tokens as the block says them: one run is said one way in one tab', () => {
    opened(false)
    const hand = useTraces.getState().inHand!
    const there = useRun.getState().comparing!.summary.totals
    const lines = recordedLines(compareLines(there, there), hand.report.recorded, there)
    const cell = (measure: string): string | undefined => lines.find((line) => line.measure === measure)?.there
    // The block: "42.5 s, 7,040 tokens, cost not in the trace". The engine's rounding would say "43 s" and "7k".
    expect(sayFigures(hand.report)).toBe('42.5 s, 7,040 tokens, cost not in the trace')
    expect(cell('leadTime')).toBe('42.5 s')
    expect(cell('tokens')).toBe('7,040')
    expect(cell('cost')).toBe('cost not in the trace')
    expect(cell('waiting')).toBe('–')
    // The scenario's own column is the engine's, untouched.
    expect(lines.find((line) => line.measure === 'leadTime')?.here).toBe('43 s')
    expect(lines.find((line) => line.measure === 'tokens')?.here).toBe('7k')
  })
})

describe('when the drawing changes under it', () => {
  it('a shape moved or its number changed costs nothing: the fingerprint is the same and nothing is placed again', () => {
    opened(false)
    const hand = useTraces.getState().inHand
    useDoc.getState().apply((draft) => {
      draft.nodes.agent.position.x += 400
      draft.nodes.send.factory = { ...draft.nodes.send.factory, takes: 99 }
    })
    vi.advanceTimersByTime(PLACE_AGAIN_AFTER + 50)
    expect(drawingPrint(factoryGraph())).toBe(hand!.print)
    expect(useTraces.getState().inHand).toBe(hand)
  })

  it('a shape that held spans is deleted: 300 ms later the trace is placed again, the record beside is the new one, and one toast says what is gone', () => {
    opened(false)
    const before = useTraces.getState().inHand!
    useUI.setState({ toasts: [] })
    useDoc.getState().apply((draft) => {
      delete draft.nodes.send
      delete draft.edges.c3
    })
    vi.advanceTimersByTime(PLACE_AGAIN_AFTER - 50)
    expect(useTraces.getState().inHand).toBe(before)
    vi.advanceTimersByTime(100)
    const after = useTraces.getState().inHand!
    expect(after).not.toBe(before)
    expect(after.placing.rows.find((row) => row.name === 'send_reply')).toMatchObject({ shape: null })
    expect(after.report.recorded).toMatchObject({ spans: 6, placed: 5, shapes: 3 })
    expect(after.run).not.toBe(before.run)
    expect(useRun.getState().comparing?.run).toBe(after.run)
    expect(toasts()).toEqual([sayGone('send_reply', 1)])
    // No span of the new record stands at an id the drawing lacks.
    const graph = factoryGraph()
    for (const span of after.run!.spans) expect(graph.stations.has(span.at) || graph.links.has(span.at), span.at).toBe(true)
  })

  it('in another view it is placed again when Observe is entered, before it is shown', () => {
    opened(false)
    const before = useTraces.getState().inHand!
    useUI.setState({ factoryView: 'build' })
    leaveObserve()
    useDoc.getState().apply((draft) => {
      draft.nodes.search.label = 'Search'
    })
    vi.advanceTimersByTime(PLACE_AGAIN_AFTER + 50)
    expect(useTraces.getState().inHand).toBe(before)
    useUI.setState({ factoryView: 'observe' })
    enterObserve()
    const after = useTraces.getState().inHand!
    expect(after.placing.rows.find((row) => row.name === 'search_orders')).toMatchObject({ shape: null, how: 'none' })
    expect(useRun.getState().comparing?.run).toBe(after.run)
  })

  it('another document lets the trace in hand go with it', () => {
    opened(false)
    useDoc.getState().setDocument(drawing())
    expect(useTraces.getState().inHand).toBeNull()
    expect(useRun.getState().comparing?.run ?? null).toBeNull()
  })

  // A document is told by its id here as in the runtime (which keeps its run, the scenario in hand and the
  // what-if for a file of the same id) and in what this browser remembers of a diagram's names: a copy of the
  // open diagram opened again is that diagram's drawing as it was, and the trace follows the drawing.
  it('a file of the open diagram itself (the same id) is its drawing changed under the trace: in hand still, placed again on the drawing as the file has it', () => {
    opened(true)
    expect(kept('bedrock')).toBe('example-model-1')
    expect(useTraces.getState().inHand?.placing.rows.find((row) => row.name === 'example-model-1')).toMatchObject({ shape: 'bedrock', guess: false })
    // The diagram as it was saved before the name was kept, opened again.
    const copy = drawing()
    copy.id = useDoc.getState().doc.id
    copy.name = 'The saved copy'
    useUI.setState({ toasts: [] })
    useDoc.getState().setDocument(copy)
    vi.advanceTimersByTime(PLACE_AGAIN_AFTER)
    const hand = useTraces.getState().inHand
    expect(hand?.docId).toBe(copy.id)
    expect(hand?.print).toBe(drawingPrint(factoryGraph()))
    expect(hand?.report.recorded).toMatchObject({ spans: 6, placed: 6, shapes: 4 })
    // The name is not kept in this copy: it is placed by the guess again, which the block lists with "Place…".
    expect(kept('bedrock')).toBeUndefined()
    expect(hand?.placing.rows.find((row) => row.name === 'example-model-1')).toMatchObject({ shape: 'bedrock', guess: true })
    expect(isBeside()).toBe(true)
    expect(useRun.getState().comparing?.run).toBe(hand?.run)
    // No shape that held spans is gone: nothing is said.
    expect(toasts()).toEqual([])
  })
})

/** A drawing on which Old place keeps "lookup", and beside it a shape that keeps nothing. */
const ALIKE: DrawingOptions = {
  without: ['bedrock', 'search', 'send'],
  more: [['old', 'Old place', 'mcp-server'], ['new', 'New place', 'mcp-server']],
  facts: { old: { [TRACE_NAMES_FACT]: 'lookup' } },
}
/** Made up: the tool "LOOKUP" beside the step "lookup", two names of one trace that read alike. A service no shape is called as. */
const alike = (): string =>
  otlpOf(
    [
      { name: 'invoke_agent Support agent', from: 0, to: 20_000, says: agentSays('Support agent') },
      { name: 'execute_tool LOOKUP', from: 1000, to: 1400, parent: 0, says: toolSays('LOOKUP') },
      { name: 'lookup', from: 6000, to: 6400, parent: 0 },
    ],
    { service: 'svc' },
  )

describe('kept with the diagram', () => {
  it('a kept name is in the text whoever reads the diagram reads (get_factory), as the foot says; with the box cleared no name of the trace is', () => {
    opened(false)
    expect(describeFactory(useDoc.getState().doc)).not.toContain('example-model-1')
    resetTraces()
    opened(true)
    const text = describeFactory(useDoc.getState().doc)
    expect(text).toContain('example-model-1')
    expect(text).toContain(TRACE_NAMES_FACT)
    // Nothing else of the file is in it: no name that was placed by the text on a shape was written anywhere.
    expect(text).not.toContain('agent-3-model-2-tool')
  })

  it('a name that is not plain is never kept in a fact; a hostile name of plain letters is kept as what it is: text, the value of a fact and never a key', () => {
    const name = 'broken-hostile-names.otlp.json'
    const file = fileOf(sample(name), name)
    const rows = placeOn(file, new Map()).placing.rows
    // The sample's four names: one of markup, and three that every object has as a member.
    expect(rows.map((row) => row.name).sort()).toEqual(['<script>alert(1)</script>', 'constructor', 'hasOwnProperty', 'toString'])
    const choices = new Map(rows.map((row) => [row.key, 'send'] as const))
    const before = useDoc.getState().doc
    const { kept: said } = finish(file, choices, { keep: true })
    const after = useDoc.getState().doc
    // The reader's rule (PLAIN_NAME in src/factory/traces/place.ts): letters, digits, spaces and a few signs.
    for (const id of Object.keys(after.nodes)) expect(factsOf(id)[TRACE_NAMES_FACT] ?? '', id).not.toMatch(/[<>"'`={}]/)
    expect(said).toMatchObject({ names: 3, shapes: 1, notKept: 1, say: '1 name cannot be kept with the diagram: the next trace asks for it again.' })
    expect((kept('send') ?? '').split(', ').sort()).toEqual(['constructor', 'hasOwnProperty', 'toString'])
    // Text and no more: the facts of the shape have the one key of their own, and no object gained a member.
    expect(Object.keys(after.nodes.send.factory?.facts ?? {})).toEqual([TRACE_NAMES_FACT])
    expect(Object.keys(after.nodes)).toEqual(Object.keys(before.nodes))
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined()
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false)
  })

  it('a person’s "No shape" for a name a shape keeps takes it out of that fact; where no name is left the key goes, in one undo step, and no empty fact is written', () => {
    const file = opened(true)
    expect(kept('bedrock')).toBe('example-model-1')
    // "Names of this trace…": the person chooses "No shape" for the model's name and presses "Place them".
    askAgain()
    const asking = useTraces.getState().asking!
    const row = useTraces.getState().inHand!.placing.rows.find((one) => one.name === 'example-model-1')!
    expect(row).toMatchObject({ shape: 'bedrock', how: 'kept' })
    const before = useDoc.getState().doc
    expect(finish(file, new Map([...asking.choices, [row.key, null]]), { keep: true, again: true }).outcome).toBe('opened')
    const node = useDoc.getState().doc.nodes.bedrock
    // No key that says nothing, and no empty list of facts where the shape has no other: the shape that kept
    // nothing else is as it was drawn, with no empty `factory` left on it.
    expect(Object.hasOwn(node.factory?.facts ?? {}, TRACE_NAMES_FACT)).toBe(false)
    expect(node.factory?.facts).toBeUndefined()
    expect(node.factory).toBeUndefined()
    expect(Object.hasOwn(node, 'factory')).toBe(false)
    expect(JSON.stringify(useDoc.getState().doc)).not.toContain('example-model-1')
    expect(kept('bedrock')).toBeUndefined()
    expect(useTraces.getState().inHand!.report.recorded).toMatchObject({ spans: 6, placed: 3 })
    // One step: Mod+Z gives the fact back as it was.
    useDoc.getState().undo()
    expect(useDoc.getState().doc).toBe(before)
    expect(kept('bedrock')).toBe('example-model-1')
  })

  it('a name taken out of a fact that keeps others leaves the others; with the box cleared nothing is taken out', () => {
    const file = opened(true)
    useDoc.getState().apply((draft) => {
      draft.nodes.bedrock.factory = { ...draft.nodes.bedrock.factory, facts: { Region: 'eu-west-1', [TRACE_NAMES_FACT]: 'another-model, Example-Model-1' } }
    })
    askAgain()
    const asking = useTraces.getState().asking!
    const row = useTraces.getState().inHand!.placing.rows.find((one) => one.name === 'example-model-1')!
    const choices = new Map([...asking.choices, [row.key, null]])
    // The box cleared: the document is not written.
    const untouched = useDoc.getState().doc
    expect(finish(file, choices, { keep: false, again: true }).outcome).toBe('opened')
    expect(useDoc.getState().doc).toBe(untouched)
    // The box ticked: the name goes as the next trace would compare it (folded), the other name and the other fact stay.
    askAgain()
    expect(finish(file, choices, { keep: true, again: true }).outcome).toBe('opened')
    expect(useDoc.getState().doc.nodes.bedrock.factory?.facts).toEqual({ Region: 'eu-west-1', [TRACE_NAMES_FACT]: 'another-model' })
  })

  it('a person’s word that moves a kept name to another shape empties the old fact: the reader answers it with nothing left, and the door deletes its key', () => {
    const file = opened(true)
    expect(kept('bedrock')).toBe('example-model-1')
    askAgain()
    const asking = useTraces.getState().asking!
    const row = useTraces.getState().inHand!.placing.rows.find((one) => one.name === 'example-model-1')!
    expect(finish(file, new Map([...asking.choices, [row.key, 'search']]), { keep: true, again: true }).outcome).toBe('opened')
    expect(kept('search')).toBe('example-model-1')
    const old = useDoc.getState().doc.nodes.bedrock
    expect(Object.hasOwn(old.factory?.facts ?? {}, TRACE_NAMES_FACT)).toBe(false)
    expect(kept('bedrock')).toBeUndefined()
  })

  it('the fact wins: a name this browser remembers as left out and a shape’s fact keeps since is not handed to the reader, is forgotten here, and nothing is taken out of the diagram; only a word of the table before the person takes a name out', () => {
    const file = opened(true)
    expect(kept('bedrock')).toBe('example-model-1')
    // "Names of this trace…": "No shape" for the model's name, "Place them": the fact goes, and this browser remembers the name.
    askAgain()
    const asking = useTraces.getState().asking!
    const model = useTraces.getState().inHand!.placing.rows.find((one) => one.name === 'example-model-1')!
    expect(finish(file, new Map([...asking.choices, [model.key, null]]), { keep: true, again: true }).outcome).toBe('opened')
    expect(kept('bedrock')).toBeUndefined()
    expect(leftOut(useDoc.getState().doc.id)).toEqual(['model\nexample-model-1'])
    closeRecordedRun()
    // Later the name is written into Bedrock's fact (in Build, under Design), and send_reply is called "Send".
    useDoc.getState().apply((draft) => {
      draft.nodes.bedrock.factory = { ...draft.nodes.bedrock.factory, facts: { [TRACE_NAMES_FACT]: 'example-model-1' } }
      draft.nodes.send.label = 'Send'
    })
    expect(kept('bedrock')).toBe('example-model-1')
    // The file again: the table asks for send_reply alone. The diagram is the later word and the shared one:
    // the model stands on Bedrock, "kept with the diagram", as in every other browser, and this
    // browser has forgotten that the name was left out.
    expect(openText(sample(FIRST), FIRST)).toBe('asked')
    const again = useTraces.getState().asking!
    expect([...again.choices]).toEqual([])
    expect(leftOut(useDoc.getState().doc.id)).toEqual([])
    const rows = placeOn(again.file, again.choices).placing.rows
    expect(rows.find((one) => one.name === 'example-model-1')).toMatchObject({ shape: 'bedrock', how: 'kept' })
    const send = rows.find((one) => one.name === 'send_reply')!
    expect(send).toMatchObject({ shape: null, how: 'none' })
    // The person answers THAT row alone and opens, the box ticked.
    const said = finish(again.file, new Map([[send.key, 'send']]), { keep: true })
    expect(said.outcome).toBe('opened')
    expect(said.kept).toMatchObject({ names: 1, shapes: 1, notKept: 0 })
    expect(kept('send')).toBe('send_reply')
    // The fact nobody touched in this table stands: what one browser remembers does not edit the diagram.
    expect(kept('bedrock')).toBe('example-model-1')
    expect(useDoc.getState().doc.nodes.bedrock.factory?.facts).toEqual({ [TRACE_NAMES_FACT]: 'example-model-1' })
    // Said in the table itself, the same "No shape" does take it out.
    askAgain()
    const third = useTraces.getState().asking!
    const row = useTraces.getState().inHand!.placing.rows.find((one) => one.name === 'example-model-1')!
    expect(finish(third.file, new Map([...third.choices, [row.key, null]]), { keep: true, again: true }).outcome).toBe('opened')
    expect(kept('bedrock')).toBeUndefined()
    expect(kept('send')).toBe('send_reply')
  })

  it('a remembered name is held against the facts as the reader compares a kept name, on the shapes that take part; a name no fact keeps stays remembered', () => {
    const id = useDoc.getState().doc.id
    rememberLeftOut(id, ['Example Model 1', 'search-orders', 'nobody keeps this', '--'], [])
    useDoc.getState().apply((draft) => {
      draft.nodes.bedrock.factory = { ...draft.nodes.bedrock.factory, facts: { [TRACE_NAMES_FACT]: 'other, example-model-1' } }
    })
    // "Example Model 1" reads as the kept "example-model-1": not handed in, and forgotten at that moment. A shape's
    // TEXT ("search_orders") is no fact: the person's "No shape" for it stands, as the reader's rule 1 has it.
    expect(leftOutNow(id, factoryGraph())).toEqual(['search-orders', 'nobody keeps this', '--'])
    expect(leftOut(id)).toEqual(['search-orders', 'nobody keeps this', '--'])
    // Another document's names are not touched, and with nothing remembered nothing is written.
    rememberLeftOut('elsewhere', ['example-model-1'], [])
    expect(leftOutNow(id, factoryGraph())).toEqual(['search-orders', 'nobody keeps this', '--'])
    expect(leftOut('elsewhere')).toEqual(['example-model-1'])
    expect(leftOutNow('nothing-here', factoryGraph())).toEqual([])
  })

  it('a "No shape" for a name that reads as another name of the trace, which stands on the shape that keeps it: nothing is taken out, the other name keeps its shape, and the door says a sentence of its own', () => {
    stage(drawing(ALIKE))
    // Both stand on Old place by its fact ("lookup"), so nothing asks: the file opens with no table.
    expect(openText(alike(), 'alike.otlp.json')).toBe('opened')
    const hand = useTraces.getState().inHand!
    expect(hand.placing.rows.map((row) => [row.what, row.name, row.shape, row.how])).toEqual([
      ['agent', 'Support agent', 'agent', 'name'],
      ['tool', 'LOOKUP', 'old', 'kept'],
      ['step', 'lookup', 'old', 'kept'],
    ])
    // "Names of this trace…": "No shape" for the TOOL alone, the box ticked, "Place them".
    askAgain()
    const asking = useTraces.getState().asking!
    const tool = hand.placing.rows.find((row) => row.name === 'LOOKUP')!
    const before = useDoc.getState().doc
    const said = finish(asking.file, new Map([...asking.choices, [tool.key, null]]), { keep: true, again: true })
    expect(said.outcome).toBe('opened')
    // Nothing is written: the fact stands, and the step, of which the person said nothing, stands on its shape
    // (the door's own step took the fact away here, and the step lost its shape).
    expect(useDoc.getState().doc).toBe(before)
    expect(kept('old')).toBe('lookup')
    expect(useTraces.getState().inHand!.placing.rows.map((row) => [row.name, row.shape, row.how])).toEqual([
      ['Support agent', 'agent', 'name'],
      ['LOOKUP', null, 'you'],
      ['lookup', 'old', 'kept'],
    ])
    expect(useTraces.getState().inHand!.report.recorded).toMatchObject({ spans: 3, placed: 2 })
    // Counted into neither count of "cannot be kept with the diagram", and said in the door's own words.
    expect(said.kept).toEqual({ names: 0, shapes: 0, notKept: 0, say: '', still: 1, sayStill: sayStillKept(1) })
    expect(sayStillKept(1)).toBe('The diagram still keeps 1 of them, because another name of this trace stands on its shape by it: the next trace finds it there, in any browser.')
    expect(sayStillKept(3)).toBe('The diagram still keeps 3 of them, because other names of this trace stand on their shapes by them: the next trace finds them there, in any browser.')
    expect(sayStillKept(0)).toBe('')
    // The next trace, in this browser too: the fact wins over what the browser remembered, and nothing asks.
    closeRecordedRun()
    expect(openText(alike(), 'alike.otlp.json')).toBe('opened')
    expect(useTraces.getState().inHand!.placing.rows.map((row) => [row.name, row.shape, row.how])).toEqual([
      ['Support agent', 'agent', 'name'],
      ['LOOKUP', 'old', 'kept'],
      ['lookup', 'old', 'kept'],
    ])
    expect(leftOut(useDoc.getState().doc.id)).toEqual([])
  })

  it('a name put on another shape that cannot be kept there, because the diagram keeps it where a name that reads as it stands: the foot says that the next trace puts it back', () => {
    stage(drawing(ALIKE))
    expect(openText(alike(), 'alike.otlp.json')).toBe('opened')
    askAgain()
    const asking = useTraces.getState().asking!
    const tool = useTraces.getState().inHand!.placing.rows.find((row) => row.name === 'LOOKUP')!
    const said = finish(asking.file, new Map([...asking.choices, [tool.key, 'new']]), { keep: true, again: true })
    expect(said.kept).toEqual({ names: 0, shapes: 0, notKept: 1, say: '1 name cannot be kept with the diagram: the next trace puts it back where the diagram keeps it.', still: 0, sayStill: '' })
    expect(kept('old')).toBe('lookup')
    expect(kept('new')).toBeUndefined()
    // And so it does: the same file again stands on Old place, with nothing asked.
    closeRecordedRun()
    expect(openText(alike(), 'alike.otlp.json')).toBe('opened')
    expect(useTraces.getState().inHand!.placing.rows.find((row) => row.name === 'LOOKUP')).toMatchObject({ shape: 'old', how: 'kept' })
  })

  it('what this browser remembers as left out is the ROW, its kind with its name: a "No shape" for a tool leaves a step of the same spelling on its shape at the next trace', () => {
    // Made up: a tool "lookup" and a step "lookup" of ONE spelling, both on the shape that is called so, by its name.
    stage(drawing({ more: [['look', 'lookup', 'mcp-server']] }))
    const same = (): string =>
      otlpOf(
        [
          { name: 'invoke_agent Support agent', from: 0, to: 20_000, says: agentSays('Support agent') },
          { name: 'execute_tool lookup', from: 1000, to: 1400, parent: 0, says: toolSays('lookup') },
          { name: 'lookup', from: 6000, to: 6400, parent: 0 },
        ],
        { service: 'svc' },
      )
    const places = () => useTraces.getState().inHand!.placing.rows.map((row) => [row.what, row.name, row.shape, row.how])
    expect(openText(same(), 'same.otlp.json')).toBe('opened')
    expect(places()).toEqual([
      ['agent', 'Support agent', 'agent', 'name'],
      ['tool', 'lookup', 'look', 'name'],
      ['step', 'lookup', 'look', 'name'],
    ])
    // "Names of this trace…": "No shape" for the TOOL alone, the box ticked, "Place them".
    askAgain()
    const asking = useTraces.getState().asking!
    const tool = useTraces.getState().inHand!.placing.rows.find((row) => row.what === 'tool')!
    expect(finish(asking.file, new Map([...asking.choices, [tool.key, null]]), { keep: true, again: true }).outcome).toBe('opened')
    expect(leftOut(useDoc.getState().doc.id)).toEqual(['tool\nlookup'])
    // The next trace, in this browser: the tool has no shape, by the person's word; the step, of which nothing was said, stands where it stood.
    closeRecordedRun()
    expect(openText(same(), 'same.otlp.json')).toBe('opened')
    expect(places()).toEqual([
      ['agent', 'Support agent', 'agent', 'name'],
      ['tool', 'lookup', null, 'you'],
      ['step', 'lookup', 'look', 'name'],
    ])
    // The tool placed again in the table, the box ticked: the row is forgotten in this browser.
    askAgain()
    const again = useTraces.getState().asking!
    expect(finish(again.file, new Map([[tool.key, 'look']]), { keep: true, again: true }).outcome).toBe('opened')
    expect(leftOut(useDoc.getState().doc.id)).toEqual([])
    // A bare name remembered before rows were (an older sitting of this browser) still leaves every row of that
    // name with no shape, as it did: on the same drawing made anew, where no fact keeps the name.
    closeRecordedRun()
    stage(drawing({ more: [['look', 'lookup', 'mcp-server']] }))
    rememberLeftOut(useDoc.getState().doc.id, ['lookup'], [])
    expect(placeOn(again.file, new Map()).placing.rows.map((row) => [row.what, row.shape, row.how])).toEqual([
      ['agent', 'agent', 'name'],
      ['tool', null, 'you'],
      ['step', null, 'you'],
    ])
  })

  it('names left with no shape are remembered in this browser by the document’s id, 2,000 a document, and forgotten once placed', () => {
    expect(rememberLeftOut('d1', ['a', 'b'], [])).toBe(2)
    expect(rememberLeftOut('d2', ['c'], [])).toBe(1)
    expect(leftOut('d1')).toEqual(['a', 'b'])
    expect(rememberLeftOut('d1', ['__proto__'], ['a'])).toBe(2)
    expect(leftOut('d1')).toEqual(['b', '__proto__'])
    expect(leftOut('d2')).toEqual(['c'])
    expect(leftOut('nowhere')).toEqual([])
    const many = Array.from({ length: 2500 }, (_, index) => `n${index}`)
    expect(rememberLeftOut('d3', many, [])).toBe(2000)
    expect(leftOut('d3')[0]).toBe('n500')
    localStorage.setItem(LEFT_OUT_KEY, '{"not":"a list"}')
    expect(leftOut('d1')).toEqual([])
  })
})

describe('the made-up trace', () => {
  it('is read, says of itself that no system wrote it, and asks on the small drawing because nothing of it is placed there', () => {
    const made = madeUpTrace()
    const file = readTraceFile(made.text, made.name) as TraceFile
    expect(file.madeUp).toBe(true)
    expect(openMadeUp()).toBe('asked')
  })
})

describe('nothing is sent', () => {
  it('no source of this folder, and neither the tab’s block nor the drop, makes a request', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const sources = [
      ...readdirSync(here)
        .filter((name) => /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name))
        .map((name) => join(here, name)),
      join(here, '../observe/panel/RecordedRun.tsx'),
      join(here, '../../../scene/overlay/FileDrop.tsx'),
      join(here, '../../../scene/overlay/dropFiles.ts'),
    ]
    expect(sources.length).toBeGreaterThan(8)
    for (const path of sources) {
      const text = readFileSync(path, 'utf8')
      expect(text, path).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/)
    }
  })
})

// A trace of an agent, a model and a tool whose names a person has never seen: what `modelSays` writes is placed by who serves it.
describe('the fixtures this file leans on', () => {
  it('the first sample has one name placed by a guess and three by the text on a shape', () => {
    const rows = placeOn(fileOf(sample(FIRST), FIRST), new Map()).placing.rows
    expect(rows.map((row) => [row.what, row.name, row.spans, row.shape, row.how])).toEqual(
      expect.arrayContaining([
        ['agent', 'Support agent', 1, 'agent', 'name'],
        ['model', 'example-model-1', 3, 'bedrock', 'provider'],
        ['tool', 'search_orders', 1, 'search', 'name'],
        ['tool', 'send_reply', 1, 'send', 'name'],
      ]),
    )
    expect(modelSays('m')['gen_ai.provider.name']).toBe('aws.bedrock')
  })
})
