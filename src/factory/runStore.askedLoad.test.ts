import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { isTour } from '../model/factory'
import { saysNoWork } from '../model/saysNoWork'
import { madeToSayWork } from '../model/testing/madeToSayWork'
import type { ArchDocument } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { lendingDesk } from '../samples/onlyTellsTestkit'
import { ONLY_TELL } from '../samples/standards'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { factoryDoc } from './engine/testkit'
import { advancePlayback } from './playback'
import { chipWaits, openScenario, REDO_DELAY, takeRunOff, useRun } from './runStore'

/**
 * The load of a drawing in which nothing says how work runs (src/model/saysWork.ts), on the
 * engine itself: a view that plays the load as it opens gets one, the strip's chip says nothing of it, and a
 * wide drawing is worked out in slices as every load is.
 */

const FRAME = 1 / 60
const run = () => useRun.getState()

/** Lays a drawing on the stage in AI factory, in Build, with no run, the part as the store starts and no view's wish yet. */
function lay(doc: ArchDocument, says: 'nothing of work' | 'work'): void {
  takeRunOff()
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
  useDoc.getState().setDocument(says === 'work' ? madeToSayWork(structuredClone(doc)) : structuredClone(doc))
  useRun.setState({ part: 'load' })
  useRun.getState().wantPart('keep')
}

/** The part each view asks for as it opens (src/ui/factory/slots.ts): Simulate the load, Build the lead, Observe the one it finds. */
const ASKS = { simulate: 'load', build: 'lead', observe: 'keep' } as const

/** What a view does as it opens (src/ui/factory/lifecycle.ts): it says its part and shows a run at once. */
function open(view: keyof typeof ASKS): void {
  useUI.getState().setFactoryView(view)
  run().wantPart(ASKS[view])
  run().ensure()
}

/** Frames, until the run on the stage stands whole. */
function workOut(): void {
  vi.advanceTimersByTime(REDO_DELAY)
  for (let i = 0; i < 20_000 && run().status !== 'ready'; i++) advancePlayback(FRAME)
  expect(run().status).toBe('ready')
}

/** The examples in which nothing says how work runs. */
const QUIET = SAMPLES.map(({ id }) => id).filter((id) => {
  const doc = loadSample(id, CLASSIC_THEME)
  return doc !== null && saysNoWork(doc)
})

function example(id: string): ArchDocument {
  const doc = loadSample(id, CLASSIC_THEME)
  if (!doc) throw new Error(`The example ${id} did not load`)
  return doc
}

/** How many shapes of the wide drawing nothing feeds, and how many they hand their work to. */
const WIDE = { starts: 240, takers: 12 }

/** A wide drawing as an import leaves it: many shapes that nothing feeds, each with one connector to a shape further on. */
function wideDrawing(): ArchDocument {
  const starts = Array.from({ length: WIDE.starts }, (_, i) => ({ id: `start${i}` }))
  const takers = Array.from({ length: WIDE.takers }, (_, i) => ({ id: `taker${i}` }))
  const connectors = starts.map((start, i) => ({ id: `way${i}`, from: start.id, to: `taker${i % WIDE.takers}` }))
  const doc = factoryDoc([...starts, ...takers], connectors)
  // The fixture stores every property of a run on each shape and connector: an import stores none.
  for (const item of [...Object.values(doc.nodes), ...Object.values(doc.edges)]) delete item.factory
  return doc
}

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'basic' })
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
})

afterEach(() => {
  takeRunOff()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('a view that plays the load, opened on a drawing in which nothing says how work runs', () => {
  it('has examples to hold', () => {
    expect(QUIET.length).toBeGreaterThan(0)
  })

  // An example that only tells has a tour in hand: a tour has no load, and the row below holds what the view shows of it.
  it.each(QUIET.filter((id) => !ONLY_TELL.includes(id)))('works the load of the example %s out', (id) => {
    lay(example(id), 'nothing of work')
    open('simulate')
    expect(run().part).toBe('load')
    workOut()
    expect(run().run?.part).toBe('load')
  })

  it('keeps the lead over a drawing that only tells, a made-up one and each example of the kind, and its run starts no work', () => {
    for (const doc of [lendingDesk(), ...ONLY_TELL.map(example)]) {
      expect(saysNoWork(doc), doc.name).toBe(true)
      lay(doc, 'nothing of work')
      expect(isTour(openScenario()), doc.name).toBe(true)
      open('simulate')
      expect(run().part, doc.name).toBe('lead')
      workOut()
      expect([run().run?.part, run().run?.totals.started], doc.name).toEqual(['lead', 0])
    }
  })

  it('plays the lead again in a view that plays the lead', () => {
    lay(example(QUIET[0]), 'nothing of work')
    open('simulate')
    workOut()
    open('build')
    workOut()
    expect([run().part, run().run?.part]).toEqual(['lead', 'lead'])
  })
})

describe('a view that keeps the part it finds, opened on a drawing in which nothing says how work runs', () => {
  it('finds the lead as the store starts, where the same drawing with a kind of work of its own finds the load', () => {
    lay(example(QUIET[0]), 'nothing of work')
    open('observe')
    expect(run().part).toBe('lead')
    lay(example(QUIET[0]), 'work')
    open('observe')
    expect(run().part).toBe('load')
  })

  it('keeps the load once a view that plays the load has asked for it', () => {
    lay(example(QUIET[0]), 'nothing of work')
    open('simulate')
    open('observe')
    workOut()
    expect([run().part, run().run?.part]).toEqual(['load', 'load'])
  })

  it('takes a choice of the load as an ask', () => {
    lay(example(QUIET[0]), 'nothing of work')
    open('observe')
    run().setPart('load')
    workOut()
    expect([run().part, run().run?.part]).toEqual(['load', 'load'])
  })

  it('finds the lead again on another such drawing', () => {
    lay(example(QUIET[0]), 'nothing of work')
    open('simulate')
    open('observe')
    expect(run().part).toBe('load')
    lay(example(QUIET[1]), 'nothing of work')
    open('observe')
    expect(run().part).toBe('lead')
  })
})

describe('the strip’s chip, back in Build with the load of the drawing held', () => {
  /** Simulate works the load out, then Build has the lead on the stage: what the chip says after its headline. */
  function chipInBuildAfterSimulate(says: 'nothing of work' | 'work'): ReturnType<typeof chipWaits> {
    lay(example(QUIET[0]), says)
    open('simulate')
    workOut()
    open('build')
    workOut()
    return chipWaits()
  }

  it('says nothing on a drawing in which nothing says how work runs', () => {
    expect(chipInBuildAfterSimulate('nothing of work')).toEqual({})
  })

  it('says what waits on the same drawing with a kind of work of its own', () => {
    expect(Object.keys(chipInBuildAfterSimulate('work'))).not.toEqual([])
  })
})

describe('a wide drawing in which nothing says how work runs, opened in a view that plays the load', () => {
  /** A clock on which every look is `ms` later than the one before. */
  function clockLeaps(ms: number): void {
    let at = 0
    vi.spyOn(performance, 'now').mockImplementation(() => (at += ms))
  }

  it('is not worked out whole as the view opens: the opening works one slice and the frames after it the rest', () => {
    lay(wideDrawing(), 'nothing of work')
    // Each look at the clock says that a slice's time is over: the opening takes one step of the engine and returns.
    clockLeaps(1000)
    open('simulate')
    expect([run().part, run().status]).toEqual(['load', 'working'])
    vi.restoreAllMocks()
    workOut()
    expect(run().run?.part).toBe('load')
  })

  /** The quickest of five openings of the wide drawing, in milliseconds on the real clock: the time the call holds the page. */
  function opening(says: 'nothing of work' | 'work'): number {
    const doc = wideDrawing()
    return quickestOf(
      5,
      () => {
        lay(doc, says)
        open('simulate')
      },
      steadyMs,
    )
  }

  itByTheClock('opens in the time the same drawing takes with a kind of work of its own, within a wide margin', () => {
    vi.useRealTimers()
    const plain = opening('work')
    expect(opening('nothing of work')).toBeLessThan(plain * 4 + 20)
  })
})
