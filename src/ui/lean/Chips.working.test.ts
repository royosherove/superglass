// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The engine is tested where it lives; here a small stand-in works a record out in slices, so that a run can
// stand at a stop while its record is still being worked out.
vi.mock('../../factory/engine', async () => (await import('../../factory/testkit')).fakeEngine)

import { advancePlayback } from '../../factory/playback'
import { runInternals, useRun } from '../../factory/runStore'
import { fake } from '../../factory/testkit'
import type { ArchDocument } from '../../model/types'
import { stopCount } from '../../runDebug/words'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { setBreakpoints, useRunDebug } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { sentenceOf, stopCountNow, stopWordsNow } from '../breakpoints/onStop'
import { onStopChange } from './Chips'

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

describe('the count of a stop while the record of the run is still being worked out', () => {
  it('says which stop it is and no total; once the record is whole the chip is told to draw anew, and the count has the total', () => {
    fake.events = 6_000_000
    setBreakpoints(useDoc.getState().doc, ['b', 'c'], true)
    useUI.getState().setFactoryView('simulate')
    run().ensure()
    run().play()
    for (let frames = 0; run().playing && frames < 600; frames++) advancePlayback(1 / 60)
    expect(runInternals.isWorking()).toBe(true)
    expect(stopCountNow()).toBe(stopCount(1, null))
    const says = sentenceOf(useRunDebug.getState().stopped!)
    expect(says).toMatch(/^Paused at Agent: /)
    expect(stopWordsNow()).toBe(`${says} ${stopCount(1, null)}`)
    let told = 0
    const unheard = onStopChange(() => void told++)
    // The rest of the record is worked out: the run still stands at the stop.
    fake.events = 100
    runInternals.workAhead(true)
    unheard()
    expect(runInternals.isWorking()).toBe(false)
    expect(told).toBeGreaterThan(0)
    expect(stopCountNow()).toBe(stopCount(1, 2))
    expect(stopWordsNow()).toBe(`${says} ${stopCount(1, 2)}`)
  })
})
