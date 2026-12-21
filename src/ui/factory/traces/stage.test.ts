// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { entryBaseName, exportDiagram, exportText, handedRunName } from '../../../export'
import { exportFileName } from '../../../export/download'
import { entryTitle, outputFileName, useExportSettings } from '../../../export/dialog/settings'
import { chipWaits, chipWords, factoryGraph, openScenario, runReader, useRun } from '../../../factory'
import { traceText } from '../../../factory/observe'
import { reportOf, sayElsewhere, sayFigures, sayGone, TRACE_NAMES_FACT } from '../../../factory/traces'
import { agentSays, otlpOf, toolSays } from '../../../factory/traces/fixtures'
import { drawing, sample } from '../../../factory/traces/testkit'
import type { ArchDocument, FactoryRun } from '../../../model/types'
import { recordedInHand } from '../../../remote/recordedInHand'
import { currentViewState } from '../../../remote/uiActions'
import { useExportRun } from '../../../export/dialog/run'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { FactoryView } from '../../../store/uiStore'
import { observeCommands } from '../observe/commands'
import { nowWords, rowFacts, rowHeading, runSummary, shapeFacts, summaryOf } from '../observe/panel/facts'
import { copyTrace, findingToFix, fixOf } from '../observe/actions'
import { caseInHand, findings, reading, startReading, traceOfCase } from '../observe/reading'
import { closeRecordedRun, finish, onStage, openText, sayOpenedFile, SENT_LET_GO } from './open'
import { enterObserve, isBeside, isOnStage, leaveObserve, NOT_READ_HERE, PLACE_AGAIN_AFTER, resetTraces, showAgain, showOnly, useTraces } from './store'
import { chipOfRecorded, COST_NOT_KNOWN, costUnknown, notKnownOf, recordedBand, recordedFacts, recordedHint, tokensUnknown, worthALookOf } from './told'

/**
 * A recorded run ON THE STAGE (docs/traces.md), on the real stores, the runtime's own `load` and `unload`, the
 * reader's fixtures and its small drawing (Support agent, Bedrock, search_orders, send_reply, a call from the
 * agent to each). The shell's lifecycle does not run in a test: `go()` changes the view as the shell does and
 * calls Observe's `leave` and `enter` for it. Every sample is MADE UP: no system wrote it.
 */

const FIRST = 'agent-3-model-2-tool.otlp.json'
const WAITS = 'The recorded run waits in Observe (Shift+4).'

const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

function stage(doc: ArchDocument = drawing(), view: FactoryView = 'observe'): void {
  useUI.setState({ appMode: 'factory', factoryView: view, scenarioId: null, toasts: [], dialog: null, exporting: false })
  useDoc.getState().setDocument(doc)
}

/** The first sample opened with the table answered as it stands. */
function opened(keep = false): void {
  expect(openText(sample(FIRST), FIRST)).toBe('asked')
  const asking = useTraces.getState().asking
  if (!asking) throw new Error('nothing asked')
  expect(finish(asking.file, asking.choices, { keep }).outcome).toBe('opened')
}

/** Another view is opened as the shell opens it: Observe's `leave` when it closes, its `enter` when it opens. */
function go(view: FactoryView): void {
  const was = useUI.getState().factoryView
  useUI.setState({ factoryView: view })
  if (was === 'observe' && view !== 'observe') leaveObserve()
  if (view === 'observe' && was !== 'observe') enterObserve()
}

/** Two runs in one file, a minute apart: 0.9 s and 1.5 s. Every name lands by the text on a shape, so nothing is asked. */
function twoRuns(): string {
  const first = otlpOf(
    [
      { name: 'invoke_agent Support agent', from: 0, to: 900, says: agentSays('Support agent') },
      { name: 'execute_tool search_orders', from: 100, to: 300, parent: 0, says: toolSays('search_orders') },
    ],
    { trace: 'a'.repeat(32) },
  )
  const second = otlpOf(
    [
      { name: 'invoke_agent Support agent', from: 60_000, to: 61_500, says: agentSays('Support agent') },
      { name: 'execute_tool send_reply', from: 60_200, to: 61_000, parent: 0, says: toolSays('send_reply') },
    ],
    { trace: 'b'.repeat(32) },
  )
  return `${first}\n${second}\n`
}

let stopReading: (() => void) | null = null

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetTraces()
  useRun.getState().unload()
  useRun.getState().compare(null)
  stage()
})

afterEach(() => {
  stopReading?.()
  stopReading = null
  resetTraces()
  useRun.getState().unload()
  vi.useRealTimers()
})

describe('a recorded run is on the stage while Observe is open', () => {
  it('a file opened from another view opens Observe with the record handed in: nothing beside it, no what-if, the trail and the bottleneck as they were', () => {
    stage(drawing(), 'build')
    const before = useRun.getState()
    expect(onStage()).toBe(true)
    opened()
    const hand = useTraces.getState().inHand
    expect(useUI.getState().factoryView).toBe('observe')
    expect(hand?.run?.source).toBe('recorded')
    expect(useRun.getState().run).toBe(hand?.run)
    expect(useRun.getState()).toMatchObject({ handed: true, status: 'ready', comparing: null, whatIf: null, constraint: null, playing: false })
    expect(isOnStage()).toBe(true)
    expect(isBeside()).toBe(false)
    expect(useRun.getState().tried).toEqual(before.tried)
    // One toast, the reader's sentence, and no word about work sent by hand where none was.
    expect(toasts()).toEqual([sayOpenedFile(hand!.report)])
    expect(toasts()[0]).toBe('Opened “agent-3-model-2-tool.otlp.json”. 6 of 6 spans are placed on 4 shapes.')
  })

  it('work a person sent while watching is let go with the scenario’s run, and the toast says so after "Opened …"', () => {
    opened()
    const record = useRun.getState().run as FactoryRun
    closeRecordedRun()
    // The scenario's own run with two pieces of work sent by hand, as the runtime marks it.
    useRun.setState({ run: { ...record, id: 'r_scenario', source: 'simulated', recorded: undefined, sent: 2 }, status: 'ready', handed: false })
    useUI.setState({ toasts: [] })
    opened()
    expect(isOnStage()).toBe(true)
    expect(toasts()).toEqual([`Opened “agent-3-model-2-tool.otlp.json”. 6 of 6 spans are placed on 4 shapes. ${SENT_LET_GO}`])
    expect(SENT_LET_GO).toBe('Work you sent by hand was let go.')
  })

  it('leaving Observe takes it off the stage and says once where it waits; back in Observe it is on the stage again at the moment it was left at', () => {
    opened()
    const record = useRun.getState().run
    useRun.getState().seek(12)
    expect(useRun.getState().time).toBe(12)
    useUI.setState({ toasts: [] })
    go('simulate')
    expect(useRun.getState().handed).toBe(false)
    expect(useRun.getState().run).toBeNull()
    expect(isOnStage()).toBe(false)
    expect(useTraces.getState().inHand).toMatchObject({ shown: true })
    expect(toasts()).toEqual([sayElsewhere({ view: 'Simulate', scenario: openScenario().name, chord: 'Shift+4' })])
    expect(toasts()[0]).toBe(`Simulate shows the scenario “${openScenario().name}”, simulated. ${WAITS}`)
    go('observe')
    expect(useRun.getState().run).toBe(record)
    expect(useRun.getState()).toMatchObject({ handed: true, status: 'ready', time: 12, playing: false })
    // No second toast for the way back.
    expect(toasts()).toHaveLength(1)
  })

  it('says where the page asks that a recorded run is in hand: from when it is opened until it is closed, on the stage or waiting in Observe, shown or not', () => {
    expect(recordedInHand()).toBe(false)
    opened()
    expect([isOnStage(), recordedInHand()]).toEqual([true, true])
    for (const view of ['simulate', 'build', 'story', 'bottleneck'] as const) {
      go(view)
      expect([view, isOnStage(), recordedInHand()]).toEqual([view, false, true])
    }
    useUI.setState({ appMode: 'basic' })
    expect(recordedInHand()).toBe(true)
    useUI.setState({ appMode: 'factory' })
    const hand = useTraces.getState().inHand
    if (hand) useTraces.setState({ inHand: { ...hand, shown: false } })
    expect(recordedInHand()).toBe(true)
    go('observe')
    closeRecordedRun()
    expect(recordedInHand()).toBe(false)
  })

  it('in Build the toast is the short form; a capture, and the interface left for Basic, say nothing', () => {
    opened()
    useUI.setState({ toasts: [] })
    go('build')
    expect(toasts()).toEqual([WAITS])
    go('observe')
    expect(isOnStage()).toBe(true)
    // A capture leaves Observe and comes back: no toast, and the record is off the stage meanwhile.
    useUI.setState({ toasts: [], exporting: true })
    go('story')
    expect(toasts()).toEqual([])
    expect(useRun.getState().handed).toBe(false)
    go('observe')
    useUI.setState({ exporting: false })
    expect(isOnStage()).toBe(true)
    // A capture of the results opens their view BEFORE `exporting` is set (only a story's sets it first): the
    // export that runs says so from its start to its end, and nothing is said then either.
    useUI.setState({ toasts: [] })
    useExportRun.getState().start('png', 'results')
    go('simulate')
    expect(useUI.getState().exporting).toBe(false)
    expect(toasts()).toEqual([])
    expect(useRun.getState().handed).toBe(false)
    go('observe')
    useExportRun.getState().finish()
    expect(toasts()).toEqual([])
    expect(isOnStage()).toBe(true)
    // With no export under way the same way says where the recorded run waits.
    go('simulate')
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0]).toContain(WAITS)
    go('observe')
    useUI.setState({ toasts: [] })
    // The interface is left: Basic shows no run, and nothing is said there.
    useUI.setState({ appMode: 'basic' })
    leaveObserve()
    expect(toasts()).toEqual([])
    expect(useRun.getState().handed).toBe(false)
    useUI.setState({ appMode: 'factory' })
    enterObserve()
    expect(isOnStage()).toBe(true)
  })

  it('the piece of work that was followed is followed again on the way back, when the record still has it', () => {
    expect(openText(twoRuns(), 'two-runs.otlp.jsonl')).toBe('opened')
    const second = useRun.getState().run!.items.filter((item) => item.parent === null)[1].case
    useRun.getState().follow(second)
    useRun.getState().seek(60.5)
    go('simulate')
    expect(useRun.getState().followCase).toBeNull()
    go('observe')
    expect(useRun.getState()).toMatchObject({ handed: true, followCase: second, time: 60.5 })
  })

  it('"Close the recorded run" takes it off the stage and asks for the scenario’s own run; what was kept with the diagram stays', () => {
    opened(true)
    expect(isOnStage()).toBe(true)
    closeRecordedRun()
    expect(useTraces.getState().inHand).toBeNull()
    expect(useRun.getState().handed).toBe(false)
    expect(useRun.getState().run?.source ?? 'simulated').toBe('simulated')
    // The scenario's own run is asked for at once (the runtime asks for none by itself after a record).
    expect(useRun.getState().status).not.toBe('none')
    expect(factoryGraph().stations.get('bedrock')?.facts?.[TRACE_NAMES_FACT]).toBe('example-model-1')
  })

  it('another scenario taken in hand: the runtime lets the record go, it stays in hand, not shown, until "Show the recorded run"', async () => {
    opened()
    const record = useRun.getState().run
    const { id: _id, ...rest } = openScenario()
    const other = useDoc.getState().addScenario({ ...structuredClone(rest), name: 'Another scenario' })
    expect(openScenario().id).toBe(other)
    expect(useRun.getState().handed).toBe(false)
    expect(useTraces.getState().inHand).toMatchObject({ shown: false })
    await vi.advanceTimersByTimeAsync(3000)
    // That scenario's own run stands; the recorded run is still in hand.
    expect(useRun.getState().run?.source).toBe('simulated')
    expect(useTraces.getState().inHand?.run).toBe(record)
    showAgain()
    expect(useRun.getState().run).toBe(record)
    expect(isOnStage()).toBe(true)
    expect(useTraces.getState().inHand).toMatchObject({ shown: true })
  })

  it('another document lets the trace in hand go with it, and nothing is handed in any more', () => {
    opened()
    useDoc.getState().setDocument(drawing())
    expect(useTraces.getState().inHand).toBeNull()
    expect(useRun.getState().handed).toBe(false)
    expect(useRun.getState().run?.source ?? 'simulated').toBe('simulated')
  })

  it('opening another file hands the new record in, in the old one’s place', () => {
    opened(true)
    const old = useRun.getState().run
    expect(openText(twoRuns(), 'two-runs.otlp.jsonl')).toBe('opened')
    const hand = useTraces.getState().inHand
    expect(hand?.file.name).toBe('two-runs.otlp.jsonl')
    expect(useRun.getState().run).toBe(hand?.run)
    expect(useRun.getState().run).not.toBe(old)
    expect(useRun.getState().handed).toBe(true)
  })

  it('the table of the trace on the stage answered again ("Place them"): the new record takes its place at the same moment', () => {
    opened()
    useRun.getState().seek(10)
    const old = useRun.getState().run
    const hand = useTraces.getState().inHand!
    // The model's name is left with no shape this time: another placing, another record.
    const model = hand.placing.rows.find((row) => row.name === 'example-model-1')!
    expect(finish(hand.file, new Map([[model.key, null]]), { keep: false, again: true }).outcome).toBe('opened')
    expect(useRun.getState().run).not.toBe(old)
    expect(useRun.getState().run).toBe(useTraces.getState().inHand?.run)
    expect(useRun.getState()).toMatchObject({ handed: true, time: 10 })
    expect(useTraces.getState().inHand?.report.recorded).toMatchObject({ spans: 6, placed: 3 })
  })

  it('a record the runtime cannot read on the drawing stays in hand, not shown, and one toast says so', () => {
    const { load } = useRun.getState()
    useRun.setState({ load: () => false })
    try {
      opened()
      expect(useRun.getState().handed).toBe(false)
      expect(useTraces.getState().inHand).toMatchObject({ shown: false })
      expect(toasts()).toContain(NOT_READ_HERE)
    } finally {
      useRun.setState({ load })
    }
    showAgain()
    expect(isOnStage()).toBe(true)
  })
})

describe('when the drawing changes under a recorded run on the stage', () => {
  it('a shape that held spans is deleted: 300 ms later the trace is placed again and the new record is on the stage at the same moment, with one toast', () => {
    opened()
    useRun.getState().seek(10)
    const old = useRun.getState().run
    useUI.setState({ toasts: [] })
    useDoc.getState().apply((draft) => {
      delete draft.nodes.send
      delete draft.edges.c3
    })
    // Never "working it out again": the record stays as it is until it is placed again.
    expect(useRun.getState()).toMatchObject({ handed: true, status: 'ready' })
    vi.advanceTimersByTime(PLACE_AGAIN_AFTER - 50)
    expect(useRun.getState().run).toBe(old)
    vi.advanceTimersByTime(100)
    const hand = useTraces.getState().inHand!
    expect(hand.run).not.toBe(old)
    expect(useRun.getState().run).toBe(hand.run)
    expect(useRun.getState()).toMatchObject({ handed: true, status: 'ready', time: 10, lastChange: null })
    expect(hand.report.recorded).toMatchObject({ spans: 6, placed: 5, shapes: 3 })
    expect(hand.placing.rows.find((row) => row.name === 'send_reply')).toMatchObject({ shape: null })
    expect(toasts()).toEqual([sayGone('send_reply', 1)])
    // The tokens are what they were, and no span of the new record stands at an id the drawing lacks.
    expect(hand.run!.totals.tokens).toBe(old!.totals.tokens)
    const graph = factoryGraph()
    for (const span of hand.run!.spans) expect(graph.stations.has(span.at) || graph.links.has(span.at), span.at).toBe(true)
    // Mod+Z: the shape is back, and the trace is placed on it again with no question.
    useDoc.getState().undo()
    vi.advanceTimersByTime(PLACE_AGAIN_AFTER + 50)
    expect(useTraces.getState().inHand?.report.recorded).toMatchObject({ spans: 6, placed: 6, shapes: 4 })
    expect(isOnStage()).toBe(true)
    expect(useRun.getState().time).toBe(10)
    expect(useUI.getState().dialog).toBeNull()
  })

  it('a shape moved or its number changed costs nothing: the same record stays on the stage, and it is never worked out again', () => {
    opened()
    const record = useRun.getState().run
    const hand = useTraces.getState().inHand
    useDoc.getState().apply((draft) => {
      draft.nodes.agent.position.x += 400
      draft.nodes.send.factory = { ...draft.nodes.send.factory, takes: 99 }
    })
    vi.advanceTimersByTime(PLACE_AGAIN_AFTER + 2000)
    expect(useTraces.getState().inHand).toBe(hand)
    expect(useRun.getState().run).toBe(record)
    expect(useRun.getState()).toMatchObject({ handed: true, status: 'ready' })
  })

  it('in another view it is placed again when Observe is entered, before it goes onto the stage', () => {
    opened()
    go('build')
    useDoc.getState().apply((draft) => {
      delete draft.nodes.send
      delete draft.edges.c3
    })
    vi.advanceTimersByTime(PLACE_AGAIN_AFTER + 50)
    // Nothing is placed again outside Observe.
    expect(useTraces.getState().inHand?.report.recorded).toMatchObject({ placed: 6 })
    go('observe')
    const hand = useTraces.getState().inHand!
    expect(hand.report.recorded).toMatchObject({ spans: 6, placed: 5, shapes: 3 })
    expect(useRun.getState().run).toBe(hand.run)
    expect(isOnStage()).toBe(true)
  })

  it('nothing of the trace is placed any more: the record leaves the stage for the scenario’s own run, and is back when a shape is', () => {
    opened()
    const before = useDoc.getState().doc
    useDoc.getState().apply((draft) => {
      for (const id of Object.keys(draft.nodes)) delete draft.nodes[id]
      for (const id of Object.keys(draft.edges)) delete draft.edges[id]
    })
    vi.advanceTimersByTime(PLACE_AGAIN_AFTER + 50)
    expect(useTraces.getState().inHand).toMatchObject({ run: null })
    expect(useRun.getState().handed).toBe(false)
    expect(before).not.toBe(useDoc.getState().doc)
    useDoc.getState().undo()
    vi.advanceTimersByTime(PLACE_AGAIN_AFTER + 50)
    expect(useTraces.getState().inHand?.report.recorded).toMatchObject({ placed: 6 })
    expect(isOnStage()).toBe(true)
  })
})

describe('one run of a file that holds many', () => {
  it('"This piece of work alone" hands in the record of that run, which plays over the time it really took; "All 2 runs of the file" brings the whole back', () => {
    expect(openText(twoRuns(), 'two-runs.otlp.jsonl')).toBe('opened')
    const whole = useTraces.getState().inHand!
    expect(whole.file.traces).toBe(2)
    expect(whole.only).toBeNull()
    expect(whole.runs.map((one) => one.id)).toEqual(['a'.repeat(32), 'b'.repeat(32)])
    expect(whole.run!.ended).toBeCloseTo(61.5, 6)
    expect(whole.run!.items.filter((item) => item.parent === null)).toHaveLength(2)

    expect(showOnly(whole.runs[1].id)).toBe(true)
    const alone = useTraces.getState().inHand!
    expect(alone.only).toBe('b'.repeat(32))
    expect(useRun.getState().run).toBe(alone.run)
    expect(useRun.getState().handed).toBe(true)
    expect(alone.run!.ended).toBeCloseTo(1.5, 6)
    expect(alone.run!.items.filter((item) => item.parent === null)).toHaveLength(1)
    // The runs of the file are still known, for the way back.
    expect(alone.runs).toBe(whole.runs)

    expect(showOnly(null)).toBe(true)
    const back = useTraces.getState().inHand!
    expect(back.only).toBeNull()
    expect(useRun.getState().run).toBe(back.run)
    expect(back.run!.ended).toBeCloseTo(61.5, 6)
    // A run the file does not hold changes nothing.
    expect(showOnly('c'.repeat(32))).toBe(false)
    expect(useTraces.getState().inHand).toBe(back)
  })

  it('placed again while one run is shown alone, it stays that run alone', () => {
    expect(openText(twoRuns(), 'two-runs.otlp.jsonl')).toBe('opened')
    showOnly('a'.repeat(32))
    useDoc.getState().apply((draft) => {
      delete draft.nodes.send
      delete draft.edges.c3
    })
    vi.advanceTimersByTime(PLACE_AGAIN_AFTER + 50)
    const hand = useTraces.getState().inHand!
    expect(hand.only).toBe('a'.repeat(32))
    expect(hand.run!.ended).toBeCloseTo(0.9, 6)
    expect(isOnStage()).toBe(true)
  })

  it('one piece of work in the file: its trace is in hand at once', () => {
    stopReading = startReading()
    opened()
    expect(reading()?.run).toBe(useRun.getState().run)
    expect(reading()?.cases).toHaveLength(1)
    expect(caseInHand()).toBe(reading()!.cases[0].case)
  })
})

describe('told apart, and no money a trace does not carry', () => {
  it('the band, the status bar and what is not known are read off the run itself; a simulated run has none of them', () => {
    opened()
    const run = useRun.getState().run
    expect(recordedBand(run)).toBe('Recorded 21 Nov, 14:02 UTC')
    expect(recordedHint(run)).toBe('Recorded 21 Nov, 14:02 UTC, read from agent-3-model-2-tool.otlp.json. Nothing here is simulated.')
    expect(costUnknown(run)).toBe(true)
    expect(tokensUnknown(run)).toBe(false)
    expect(notKnownOf(run)).toBe('cost not in the trace')
    expect(COST_NOT_KNOWN).toBe('Cost not in the trace')
    const simulated = { ...run!, source: 'simulated' as const, recorded: undefined }
    expect(recordedFacts(simulated)).toBeNull()
    expect(recordedBand(simulated)).toBeNull()
    expect(recordedHint(simulated)).toBeNull()
    expect(costUnknown(simulated)).toBe(false)
    expect(notKnownOf(simulated)).toBe('')
    expect(recordedBand(null)).toBeNull()
    // A recorded run that says nothing of itself (saved before a record carried its facts) is still told apart,
    // and what its totals do not hold is not known, as the tab's block says of the same record (the reader's
    // `reportOf`): nobody can tell a trace that said 0 from one that said nothing.
    const { recorded: _none, ...bare } = run!
    expect(recordedBand(bare)).toBe('A recorded run, saved from Superglass: when it was recorded is not in the file')
    expect(recordedFacts(bare)?.unknown).toEqual(reportOf(bare).recorded.unknown)
    expect(costUnknown(bare)).toBe(true)
    expect(tokensUnknown(bare)).toBe(false)
    expect(notKnownOf(bare)).toBe('cost not in the trace')
    // What its totals do hold is known, and said by whoever says it of any run.
    const priced = { ...bare, totals: { ...bare.totals, cost: 0.05 } }
    expect(recordedFacts(priced)?.unknown).toEqual(reportOf(priced).recorded.unknown)
    expect(costUnknown(priced)).toBe(false)
    expect(notKnownOf(priced)).toBe('')
    const neither = { ...bare, totals: { ...bare.totals, tokens: 0 } }
    expect(recordedFacts(neither)?.unknown).toEqual(reportOf(neither).recorded.unknown)
    expect(notKnownOf(neither)).toBe('cost and tokens not in the trace')
  })

  it('the strip’s chip: "Recorded …" before a headline of the record’s own figures, with no money where the trace carries none; nothing worth fixing, no line of waits, no "What if"', () => {
    /** The chip as the strip writes it from what the store holds, with the one value this seat hands in. */
    const chip = () => {
      const { run, status, part, advice, alone, lastChange } = useRun.getState()
      const state = { run, status, graph: factoryGraph(), scenario: openScenario(), part, advice, whatIf: null, alone, lastChange, now: Date.now(), ...chipWaits() }
      return { with: chipWords({ ...state, recorded: chipOfRecorded(run, factoryGraph()) }), without: chipWords(state) }
    }
    // A simulated run, and no run: nothing is handed in, and the chip is what it was.
    expect(chipOfRecorded(null, factoryGraph())).toBeNull()
    useRun.getState().ensure()
    vi.advanceTimersByTime(2000)
    expect(useRun.getState().run?.source).toBe('simulated')
    expect(chipOfRecorded(useRun.getState().run, factoryGraph())).toBeNull()
    expect(chip().with).toEqual(chip().without)
    // The first sample: one piece of work, 42.5 s, 7,040 tokens, and no span says a cost.
    opened()
    const run = useRun.getState().run!
    expect(chipOfRecorded(run, factoryGraph())).toEqual({ before: 'Recorded 21 Nov, 14:02 UTC', text: 'Done in 42.5 s, 7,040 tokens' })
    expect(chip().with).toEqual({ before: 'Recorded 21 Nov, 14:02 UTC', text: 'Done in 42.5 s, 7,040 tokens', tone: 'plain', after: '', busy: false, toFix: false })
    // Without the value the chip is the scenario's as before: the record's headline in the app's rounding, and what there is to fix.
    expect(chip().without.before).toBe('')
    expect(chip().without.text).toBe('Done in 43 s')
    // Where the trace says a cost the headline says it, and never a sum of nothing.
    const priced: FactoryRun = { ...run, totals: { ...run.totals, cost: 0.05 }, recorded: { ...run.recorded!, unknown: [] } }
    expect(chipOfRecorded(priced, factoryGraph())?.text).toBe('Done in 42.5 s, 7,040 tokens, $0.05')
    expect(chipOfRecorded({ ...priced, totals: { ...priced.totals, cost: 0 } }, factoryGraph())?.text).toBe('Done in 42.5 s, 7,040 tokens')
    // A trace that says neither: the time it really took, alone.
    expect(chipOfRecorded({ ...run, recorded: { ...run.recorded!, unknown: ['cost', 'tokens'] } }, factoryGraph())?.text).toBe('Done in 42.5 s')
    // A record that says nothing of itself (saved before a record carried its facts): the reader's words for no instant.
    const { recorded: _none, ...bare } = run
    // Its tokens are one sum in the record's totals: said as the tab's block says them of such a run.
    expect(chipOfRecorded(bare, factoryGraph())).toEqual({ before: 'A recorded run, saved from Superglass: when it was recorded is not in the file', text: 'Done in 42.5 s, 7,040 tokens' })
    expect(sayFigures(reportOf(bare))).toBe('42.5 s, 7,040 tokens, cost not in the trace')
    // A file of two runs reads as the app says any run of several pieces of work, with no money in it.
    closeRecordedRun()
    expect(openText(twoRuns(), 'two-runs.otlp.jsonl')).toBe('opened')
    const two = chipOfRecorded(useRun.getState().run, factoryGraph())!
    expect(two.before).toBe('Recorded 21 Nov, 14:02 UTC')
    expect(two.text).toMatch(/^2 of 2 done/)
    expect(two.text).not.toMatch(/\$|none/)
    // The made-up run never says "Recorded".
    closeRecordedRun()
    expect(chipOfRecorded({ ...run, recorded: { ...run.recorded!, madeUp: true } }, factoryGraph())?.before).toBe('Made up, dated 21 Nov, 14:02 UTC')
  })

  it('one run, one figure: the chip’s headline says the time and the tokens the tab’s block says, also where the trace’s first span has no shape', () => {
    // The two-agents sample on the small drawing: only Bedrock's three spans are placed. The trace begins 0.3 s
    // before its first placed span, and the record is as long as the trace was until its last placed span ended.
    const TWO = 'two-agents-hand-off.otlp.jsonl'
    expect(openText(sample(TWO), TWO)).toBe('asked')
    const asking = useTraces.getState().asking!
    expect(finish(asking.file, asking.choices, { keep: false }).outcome).toBe('opened')
    const run = useRun.getState().run!
    const { report } = useTraces.getState().inHand!
    expect(report.recorded.placed).toBe(3)
    expect(run.totals.started).toBe(1)
    // The piece of work is younger than the record: the app's own lead time is not the record's length.
    expect(run.totals.leadTime?.typical).toBeCloseTo(29.8, 5)
    expect(run.ended).toBeCloseTo(30.1, 5)
    // The block's line (the reader's `sayFigures`) and the chip: one time, one count of tokens.
    expect(sayFigures(report)).toBe('30.1 s, 4,850 tokens, cost not in the trace')
    expect(chipOfRecorded(run, factoryGraph())).toEqual({ before: 'Recorded 21 Nov, 14:02 UTC', text: 'Done in 30.1 s, 4,850 tokens' })
    // And the record read back from itself, as one opened from a run file is said.
    expect(sayFigures(reportOf(run))).toBe('30.1 s, 4,850 tokens, cost not in the trace')
  })

  it('the export’s "The trace" is named after the run it writes: the record while one is on the stage, the scenario otherwise', async () => {
    vi.useRealTimers()
    const scenario = openScenario().name
    const asked = { name: 'Small drawing', documentName: 'Small drawing', factory: { scenario, motion: 'time' as const, playback: null } }
    const trace = { what: 'trace' as const, format: 'md' as const }
    // The scenario's own run: the file, the dialog's line and its heading are the scenario's, as they were.
    expect(handedRunName()).toBeNull()
    const before = (await exportDiagram('md', { what: 'trace' })).filename
    expect(before).toBe(exportFileName(entryBaseName('trace', { diagram: useDoc.getState().doc.name, document: useDoc.getState().doc.name, scenario }), 'md'))
    expect(entryTitle(trace, asked)).toBe(scenario)
    // The first sample on the stage: the record's own name, in all three places.
    opened()
    const RECORD = 'agent-3-model-2-tool.otlp'
    expect(useRun.getState().run!.scenario.name).toBe(RECORD)
    expect(handedRunName()).toBe(RECORD)
    const named = (await exportDiagram('md', { what: 'trace' })).filename
    expect(named).toBe(before.replace(scenario, RECORD))
    expect(named).toContain(` - ${RECORD} - trace.md`)
    const withRecord = { ...asked, factory: { ...asked.factory, recorded: RECORD } }
    expect(entryTitle(trace, withRecord)).toBe(RECORD)
    expect(outputFileName({ ...useExportSettings.getState(), ...trace }, withRecord)).toBe(`Small drawing - ${RECORD} - trace.md`)
    // Every other entry is of the scenario in hand, with a record on the stage too: a capture of the story or the results takes it off the stage first.
    for (const what of ['story', 'results', 'bottleneck'] as const) expect(entryTitle({ what }, withRecord), what).toBe(scenario)
    expect(outputFileName({ ...useExportSettings.getState(), what: 'results', format: 'md' }, withRecord)).toBe(`Small drawing - ${scenario} - results.md`)
    expect((await exportDiagram('md', { what: 'results' })).filename).toContain(` - ${scenario} - results.md`)
    // Closed: the scenario's again.
    closeRecordedRun()
    expect(handedRunName()).toBeNull()
    expect((await exportDiagram('md', { what: 'trace' })).filename).toBe(before)
  })

  it('"Worth a look" keeps only what is true of a trace: no finding about waiting, none that brings a fix or a thing to try; a simulated run’s list is what it was', () => {
    stopReading = startReading()
    // The scenario's own run of one piece of work says what a trace cannot: that nothing waited.
    useRun.getState().ensure()
    vi.advanceTimersByTime(2000)
    expect(reading()!.run.source).toBe('simulated')
    const simulated = findings()
    expect(worthALookOf(reading()!.run, simulated)).toBe(simulated)
    // The first sample on the stage, as a whole run and with its one piece of work in hand.
    opened()
    expect(reading()!.run.source).toBe('recorded')
    const whole = findings()
    const one = (useRun.getState().follow(reading()!.cases[0].case, { camera: false }), findings())
    for (const list of [whole, one]) {
      expect(list.map((finding) => finding.code).filter((code) => !['endedBadly', 'stillOpen', 'wentRound', 'longestVisit', 'costliest'].includes(code))).toEqual([])
      // No span of this trace says a cost: nothing is called the costliest.
      expect(list.some((finding) => finding.code === 'costliest')).toBe(false)
      for (const finding of list) {
        expect(finding.say).not.toMatch(/wait|line|\$0|none/i)
        expect(finding.advice).toBeUndefined()
        expect(finding.play).toBeUndefined()
        expect(fixOf(finding)).toBeNull()
      }
    }
    // Nothing for "Fix it" to fix: the row has no button and the command is greyed with its own reason.
    expect(findingToFix()).toBeNull()
    expect(observeCommands().find((command) => command.id === 'observe.fix')!.enabled?.()).toBe(false)
    // The rule by itself: what holds of a trace stays, with no fix; the rest goes. Cost in the trace: the costliest stays.
    const made = [
      { code: 'endedBadly', advice: { code: 'x' }, play: 'p' },
      { code: 'nothingWaited' },
      { code: 'waitsMost' },
      { code: 'costliest' },
      { code: 'longestVisit' },
    ]
    const run = reading()!.run
    expect(worthALookOf(run, made).map((finding) => finding.code)).toEqual(['endedBadly', 'longestVisit'])
    expect(worthALookOf(run, made)[0]).toEqual({ code: 'endedBadly', advice: undefined, play: undefined })
    expect(worthALookOf({ ...run, recorded: { ...run.recorded!, unknown: [] } }, made).map((finding) => finding.code)).toEqual(['endedBadly', 'costliest', 'longestVisit'])
    expect(worthALookOf(null, made)).toBe(made)
  })

  it('a text made in Observe is of the run on the stage: "Copy the trace as text" and the export’s "Trace" begin with where the record comes from and write the recorded run, the export in one fenced block of plain text around the text that is copied; a simulated run’s text is what it was', async () => {
    stopReading = startReading()
    const copied: string[] = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text: string) => (copied.push(text), Promise.resolve()) } })
    // The scenario's own run first: its text says nothing of a record.
    useRun.getState().ensure()
    vi.advanceTimersByTime(2000)
    // The file of the export is the writer's text in one fenced block of plain text: no word of these holds a backtick.
    const fence = '`'.repeat(3)
    const inBlock = (text: string): string => `${fence}text\n${text}${fence}\n`
    const simulated = exportText('trace')
    expect(simulated).not.toMatch(/Recorded|read from|Nothing here is simulated/)
    expect(simulated).toBe(inBlock(traceText(useRun.getState().run!, factoryGraph(), runReader()!, null)))
    // The first sample on the stage.
    opened()
    const run = useRun.getState().run!
    expect(run.source).toBe('recorded')
    const FROM = 'Recorded 21 Nov, 14:02 UTC, read from agent-3-model-2-tool.otlp.json. Nothing here is simulated.'
    const exported = exportText('trace')
    expect(exported.startsWith(`${fence}text\n${FROM} `)).toBe(true)
    // It is the recorded run's: its one piece of work is in hand, so the text is its trace, the three model calls folded.
    expect(exported).toContain('\n\nTrace\n')
    expect(exported).toMatch(/Bedrock ×3/)
    expect(exported).toMatch(/search_orders/)
    expect(exported).not.toMatch(/\$0|Simulated|worked out/)
    // The block is around the text that "Copy the trace as text" puts on the clipboard, which gets no fence.
    await copyTrace()
    expect(copied).toHaveLength(1)
    expect(copied[0].startsWith(`${FROM} `)).toBe(true)
    expect(exported).toBe(inBlock(copied[0]))
    // The whole run as a list of work begins the same way.
    expect(traceText(run, factoryGraph(), runReader()!, null).startsWith(`${FROM} `)).toBe(true)
    // A recorded run that says nothing of itself: the reader's words for no instant, and still no word of a simulation that is not there.
    const { recorded: _none, ...bare } = run
    expect(traceText(bare, factoryGraph(), runReader()!, null).startsWith('A recorded run, saved from Superglass: when it was recorded is not in the file. Nothing here is simulated. ')).toBe(true)
    // Closed: the export is the scenario's own again.
    closeRecordedRun()
    vi.advanceTimersByTime(2000)
    expect(exportText('trace')).toBe(simulated)
  })

  it('the facts of a row, the Summary’s "Money" and a shape’s facts say what the trace does not carry: never "$0", never "none"', () => {
    stopReading = startReading()
    opened()
    const read = reading()!
    expect(read.run.source).toBe('recorded')
    const caseId = read.cases[0].case
    const trace = traceOfCase(caseId)!
    const said: string[] = []
    for (const row of trace.rows.values()) {
      const facts = rowFacts(row, trace, read)
      expect(facts.find((fact) => fact.name === 'Cost')?.value, row.id).toBe('cost not in the trace')
      for (const fact of facts) said.push(`${fact.name}: ${fact.value}`)
    }
    const one = summaryOf(read, caseId, trace)!
    expect(one.facts.find((fact) => fact.name === 'Money')?.value).toBe('7,040 tokens, cost not in the trace')
    const all = runSummary(read.reader.totals(), 0, false, read.run)
    expect(all.facts.find((fact) => fact.name === 'Money')?.value).toBe('7,040 tokens, cost not in the trace')
    const shape = shapeFacts(read.run.stations.bedrock, null, 1, read.run)
    expect(shape.find((fact) => fact.name === 'Cost')?.value).toBe('cost not in the trace')
    for (const fact of [...one.facts, ...all.facts, ...shape]) said.push(`${fact.name}: ${fact.value}`)
    const money = said.filter((line) => /^(Cost|Money|Tokens): /.test(line))
    expect(money.length).toBeGreaterThan(4)
    for (const line of money) expect(line).not.toMatch(/\$0|none/)
    // A trace does not say what work waited for: of a recorded run "nothing waited here" is not said, at a shape or at the playhead.
    expect(shape.some((fact) => fact.name === 'In line')).toBe(false)
    expect(shape.map((fact) => fact.value).join(' ')).not.toMatch(/nothing waited|none/)
    const quiet = { working: 0, waiting: 0, held: 0, inside: 0, state: 'open', last: null } as unknown as Parameters<typeof nowWords>[0]
    expect(nowWords(quiet, read.run, 0)).toBe('None working. Nothing has ended here yet.')
    expect(nowWords({ ...quiet, working: 2 }, read.run, 0)).toBe('2 working. Nothing has ended here yet.')
    // With no run handed in the Summary says what it always said.
    expect(runSummary(read.reader.totals(), 0).facts.find((fact) => fact.name === 'Money')?.value).toBe('7k tokens')
    // A shape's facts are of the run that is handed in (the tab's "In this run" hands in the run it reads):
    // of the recorded run they say what the trace does not carry.
    const asked = shapeFacts(read.run.stations.search, null, 1, read.run)
    expect(asked.find((fact) => fact.name === 'Cost')?.value).toBe('cost not in the trace')
    expect(asked.some((fact) => fact.name === 'In line')).toBe(false)
    // The file asks no store: with none handed in, though a recorded run is on the
    // stage, and with no run and with a run the engine worked out, the same totals say what they always said.
    expect(isOnStage()).toBe(true)
    const simulated = { ...read.run, source: 'simulated' as const, recorded: undefined }
    for (const run of [undefined, null, simulated]) {
      const as = shapeFacts(read.run.stations.search, null, 1, run)
      expect(as.find((fact) => fact.name === 'Cost')?.value).toBe('none')
      expect(as.find((fact) => fact.name === 'In line')?.value).toBe('nothing waited here')
    }
    expect(nowWords(quiet, simulated, 0)).toBe('None working, none in line. Nothing has ended here yet.')
  })

  it('a row says the trace’s own name in place of the name the app makes up from the shape', () => {
    stopReading = startReading()
    opened()
    const read = reading()!
    const trace = traceOfCase(read.cases[0].case)!
    const report = useTraces.getState().inHand!.report
    const rows = [...trace.rows.values()].filter((row) => row.spans.some((id) => typeof report.said[id] === 'string'))
    expect(rows.length).toBeGreaterThan(0)
    const names = rows.map((row) => rowHeading(row, trace, read, report.said))
    for (const heading of names) expect(heading.own).toBe(true)
    expect(names.map((heading) => heading.name)).toContain('invoke_agent Support agent')
    // Without the report (a simulated run) the heading is what it was.
    const plain = rowHeading(rows[0], trace, read)
    expect(plain.own).toBeUndefined()
    expect(plain.name).toBe(rows[0].name.trim())
  })

  it('"Bars show cost" and "Bars show time or cost" are greyed with the reason while such a run is on the stage, and not otherwise', () => {
    const commands = observeCommands()
    const cost = commands.find((command) => command.id === 'observe.bars.cost')!
    const next = commands.find((command) => command.id === 'observe.bars.next')!
    const time = commands.find((command) => command.id === 'observe.bars.time')!
    const why = (command: typeof cost): string | undefined => (typeof command.meta?.unavailable === 'function' ? command.meta.unavailable() : command.meta?.unavailable)
    expect(cost.enabled?.() ?? true).toBe(true)
    expect(next.enabled?.() ?? true).toBe(true)
    opened()
    expect(cost.enabled?.()).toBe(false)
    expect(why(cost)).toBe('Cost not in the trace')
    expect(next.enabled?.()).toBe(false)
    expect(why(next)).toBe('Cost not in the trace')
    expect(time.enabled?.() ?? true).toBe(true)
    closeRecordedRun()
    expect(cost.enabled?.() ?? true).toBe(true)
    expect(why(cost)).toBeUndefined()
  })
})

describe('the guard for the chat', () => {
  it('with a recorded run handed in and a piece of work followed, the tab tells its server that there is one and nothing of it', () => {
    opened()
    const run = useRun.getState().run!
    useRun.getState().follow(run.items[0].case)
    useRun.getState().seek(12.3)
    expect(useRun.getState()).toMatchObject({ handed: true, time: 12.3, followCase: run.items[0].case })
    const state = currentViewState()
    expect(state.run).toEqual({ status: 'ready', headline: 'A recorded run' })
    expect(state).toMatchObject({ time: 0, beat: -1, steps: 0, following: null, picked: null })
    const told = JSON.stringify(state)
    for (const word of ['agent-3-model-2-tool', 'example-model-1', 'search_orders', 'send_reply', 'Support agent', 'Recorded 21', '14:02', '42.5', '7,040', '7040', '12.3']) {
      expect(told, word).not.toContain(word)
    }
  })
})
