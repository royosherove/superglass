// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { commandUnavailable } from '../../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../../commands/registry'
import { HANDED_REFUSALS, useRun } from '../../../factory'
import { drawing, sample } from '../../../factory/traces/testkit'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { FactoryView } from '../../../store/uiStore'
import { closeRecordedRun, finish, openText } from './open'
import { enterObserve, isOnStage, leaveObserve, resetTraces, useTraces } from './store'

/**
 * What changes a simulated run, while a recorded run is on the stage: `run.again`, "Keep this
 * run to compare with later", "Send one piece of work now" and the comparison (Shift+M) are greyed, each with the
 * runtime's own sentence for it (`HANDED_REFUSALS`), never with a sentence that is untrue of the record,
 * and the path of a recorded run is not kept as a scenario's steps. "Save this run as a
 * file" stays: that is how a recorded run is kept. On the real stores, the app's own commands and the runtime's
 * own `load`; the shell's lifecycle does not run in a test, so `go()` changes the view as the shell does. The
 * sample is MADE UP.
 */

const FIRST = 'agent-3-model-2-tool.otlp.json'
const ONE_PIECE = 'One piece of work goes the main way: chance plays no part'
/** What the row "New scenario from the path this piece of work took" says of the path of a recorded run. */
const NOT_TOLD = 'A recorded run is not told in steps, so there is no path to keep'

const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

function go(view: FactoryView): void {
  const was = useUI.getState().factoryView
  useUI.setState({ factoryView: view })
  if (was === 'observe' && view !== 'observe') leaveObserve()
  if (view === 'observe' && was !== 'observe') enterObserve()
}

beforeAll(() => registerAllCommands())

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetTraces()
  useRun.getState().unload()
  useUI.setState({ appMode: 'factory', factoryView: 'observe', scenarioId: null, toasts: [], dialog: null, exporting: false })
  useDoc.getState().setDocument(drawing())
})

afterEach(() => {
  resetTraces()
  useRun.getState().unload()
  vi.useRealTimers()
})

/** What a row says while it is greyed; null while it is live. */
const greyed = (id: string): string | null | undefined => (isEnabled(getCommand(id)!) ? null : commandUnavailable(id))

function openFirst(): void {
  expect(openText(sample(FIRST), FIRST)).toBe('asked')
  const asking = useTraces.getState().asking!
  expect(finish(asking.file, asking.choices, { keep: false }).outcome).toBe('opened')
  expect(isOnStage()).toBe(true)
}

describe('what changes a simulated run, with a recorded run on the stage', () => {
  it('`run.again`, "Keep this run", "Send one piece of work" and the comparison are greyed with the runtime’s own reasons, and say nothing when pressed; "Save this run as a file" stays', () => {
    openFirst()
    expect(greyed('run.again')).toBe(HANDED_REFUSALS.again)
    expect(greyed('run.keep')).toBe(HANDED_REFUSALS.keep)
    expect(greyed('run.sendOne')).toBe(HANDED_REFUSALS.send)
    expect(greyed('run.compare')).toBe(HANDED_REFUSALS.compare)
    expect(greyed('run.save')).toBeNull()
    // A greyed row does nothing: no toast, nothing written into the diagram, the record where it was.
    const record = useRun.getState().run
    const doc = useDoc.getState().doc
    useUI.setState({ toasts: [] })
    for (const id of ['run.again', 'run.keep', 'run.sendOne', 'run.compare']) expect(runCommand(id), id).toBe(false)
    expect(toasts()).toEqual([])
    expect(useDoc.getState().doc).toBe(doc)
    expect(useRun.getState().run).toBe(record)
    expect(isOnStage()).toBe(true)
  })

  it('after another view noted the lead, `run.again` is not greyed with the sentence about one piece of work: it says the reason that is true of a record', () => {
    openFirst()
    // Build is visited: it shows no run by itself and notes the lead for the next one. Back in Observe the
    // record is handed in again, and the part the runtime notes is still the lead's, not the record's.
    go('build')
    useRun.getState().wantPart('lead')
    go('observe')
    expect(isOnStage()).toBe(true)
    expect(useRun.getState().part).toBe('lead')
    expect(greyed('run.again')).toBe(HANDED_REFUSALS.again)
    expect(greyed('run.again')).not.toBe(ONE_PIECE)
  })

  it('the path of a recorded run is not kept as a scenario’s steps: nothing selected, the row is greyed, and nothing of the trace is written into the diagram', () => {
    openFirst()
    expect(useUI.getState().selection.nodeIds).toEqual([])
    expect(greyed('scenario.fromHere')).toBe(NOT_TOLD)
    const doc = useDoc.getState().doc
    expect(runCommand('scenario.fromHere')).toBe(false)
    expect(useDoc.getState().doc).toBe(doc)
    expect(isOnStage()).toBe(true)
  })

  it('with the recorded run closed every row answers for the scenario as it always did', () => {
    openFirst()
    closeRecordedRun()
    vi.advanceTimersByTime(2000)
    expect(useRun.getState().handed).toBe(false)
    expect(useRun.getState().run?.source).toBe('simulated')
    for (const id of ['run.keep', 'run.sendOne', 'run.save']) expect(greyed(id), id).toBeNull()
    for (const id of ['run.again', 'run.keep', 'run.sendOne', 'run.compare', 'scenario.fromHere']) {
      const said = greyed(id)
      if (said) for (const reason of [...Object.values(HANDED_REFUSALS), NOT_TOLD]) expect(said, id).not.toBe(reason)
    }
    useRun.getState().wantPart('lead')
    expect(greyed('run.again')).toBe(ONE_PIECE)
  })
})
