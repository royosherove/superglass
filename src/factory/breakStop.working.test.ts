import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The engine is tested where it lives; here a small stand-in works a record out in slices, so that a run can
// stand at a stop while its record is still being worked out.
vi.mock('./engine', async () => (await import('./testkit')).fakeEngine)

import type { ArchDocument } from '../model/types'
import { docOf } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { setBreakpoints, useRunDebug } from '../store/runDebug'
import { useUI } from '../store/uiStore'
import { breakNumber, runStandsAtStop } from './breakStop'
import { advancePlayback } from './playback'
import { playhead, runInternals, useRun } from './runStore'
import { fake } from './testkit'

/** Trigger, Agent, CI, Review: one piece of work comes to the agent at 0 s, to CI at 100 s and to the review at 300 s. */
function line(): ArchDocument {
  const doc = docOf(
    [
      { id: 'a', x: 0, label: 'Trigger' },
      { id: 'b', x: 240, label: 'Agent' },
      { id: 'c', x: 480, label: 'CI' },
      { id: 'd', x: 720, label: 'Review' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
      { id: 'cd', source: 'c', target: 'd' },
    ],
  )
  doc.nodes.b.factory = { takes: 100 }
  doc.nodes.c.factory = { takes: 200 }
  doc.nodes.d.factory = { takes: 300 }
  return doc
}

const run = () => useRun.getState()

beforeEach(() => {
  vi.useFakeTimers()
  fake.reset()
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], exporting: false })
  useRunDebug.setState({ kept: [], stopped: null, byStop: null })
  useDoc.getState().setDocument(line())
  run().wantPart('keep')
  run().setPart('load')
  fake.reset()
})

afterEach(() => {
  run().pause()
  vi.useRealTimers()
})

describe('which stop at a breakpoint the run stands at, while its record is still being worked out', () => {
  it('says which and no total, since work may yet arrive; once the record is whole the next asking has the total', () => {
    fake.events = 6_000_000
    setBreakpoints(useDoc.getState().doc, ['b', 'c'], true)
    useUI.getState().setFactoryView('simulate')
    run().ensure()
    expect(run().motion).toBe('time')
    expect(run().status).toBe('working')
    run().play()
    for (let frames = 0; run().playing && frames < 600; frames++) advancePlayback(1 / 60)
    expect(runStandsAtStop()).toBe(true)
    expect(useRunDebug.getState().stopped).toMatchObject({ shape: 'b', why: 'breakpoint' })
    expect(runInternals.isWorking()).toBe(true)
    expect(playhead().time).toBeLessThan(100)
    expect(breakNumber()).toEqual({ which: 1, of: null })
    // The rest of the record is worked out: the run still stands at the stop.
    fake.events = 100
    runInternals.workAhead(true)
    expect(runInternals.isWorking()).toBe(false)
    expect(runStandsAtStop()).toBe(true)
    expect(breakNumber()).toEqual({ which: 1, of: 2 })
  })
})
