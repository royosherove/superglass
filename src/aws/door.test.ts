// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { factoryGraph, useRun } from '../factory'
import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { takeDropped } from '../ui/factory/traces/drop'
import { openText } from '../ui/factory/traces/open'
import { resetTraces, useTraces } from '../ui/factory/traces/store'
import { failuresSaid, failuresWorthALook } from '../ui/factory/traces/told'
import { recordedRequestText } from './fixture'

/** The app's door, "Open a recorded run…": the text goes through the bindings' stamp before the reader reads it. */
describe('the app\'s door', () => {
  beforeEach(() => {
    localStorage.clear()
    resetTraces()
    useRun.getState().unload()
    useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], dialog: null })
    useDoc.getState().setDocument(structuredClone(loadSample('agentcore-on-aws')!))
  })

  it('opens the recorded request in Observe with no table of names: a recorded run of two pieces of work on the stage', () => {
    expect(openText(recordedRequestText, 'recorded-request.json')).toBe('opened')
    expect(useTraces.getState().asking).toBeNull()
    expect(useUI.getState().factoryView).toBe('observe')
    const run = useRun.getState().run!
    expect(run.source).toBe('recorded')
    expect(run.recorded?.traces).toBe(2)
  })

  it('says the failure in the trace\'s own words where Observe lists what is worth a look, and says nothing of a run that was not recorded', () => {
    openText(recordedRequestText, 'recorded-request.json')
    const run = useRun.getState().run!
    const graph = factoryGraph()
    const rows = failuresWorthALook(run, graph, null)
    // Once, at the shape it began at: the agent's span and the client's call above it carry the same words.
    expect(rows.map((row) => row.say)).toEqual(['Orders tool failed at 21.2 s: the tool refused order 0'])
    expect(rows.every((row) => row.level === 'bad' && row.code === 'failureSaid')).toBe(true)
    expect(failuresSaid(run).map((mark) => graph.stations.get(mark.at)?.label)).toContain('Orders tool')
    expect(failuresWorthALook({ ...run, source: 'simulated' }, graph, null)).toEqual([])
  })

  it('says how many spans the bindings added where it says how many are placed', () => {
    openText(recordedRequestText, 'recorded-request.json')
    expect(useUI.getState().toasts.at(-1)?.message).toContain('11 of 11 spans are placed on 5 shapes. 2 added by Superglass, not read from the file.')
  })

  it('reads a file that was let go on the app and whose head does not tell its kind as the command does: by the bindings', async () => {
    // A head of more than a thousand characters that says nothing: the reader is asked, through the same stamp.
    const text = `{"padding":"${' '.repeat(1100)}",${recordedRequestText.trimStart().slice(1)}`
    expect(await takeDropped(new File([text], 'let-go.json'))).toBe('trace')
    expect(useTraces.getState().asking).toBeNull()
    expect(useRun.getState().run?.recorded).toMatchObject({ traces: 2, placed: 11, shapes: 5 })
  })
})
