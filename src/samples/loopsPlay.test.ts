// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../factory/engine'
import { useRun } from '../factory/runStore'
import { scenariosOf } from '../model/factory'
import { homeLoopsOf } from '../model/homeLoop'
import type { ArchDocument } from '../model/types'
import { advanceFlow, flowEngine, useSim } from '../sim/simStore'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { loadSample } from './index'

/**
 * The testing example of loops on a drawing that plays: Play begins on it in both interfaces, and what plays is
 * what plays on the same drawing without its loops. A run does not read a loop, and neither does the data flow.
 */

const sample = (): ArchDocument => loadSample('loops-play') as ArchDocument

/** The same drawing with its loops taken out. */
function withoutLoops(doc: ArchDocument): ArchDocument {
  const { loops: _none, ...bare } = doc
  return bare
}

/** What the data flow of a drawing holds after three seconds of playing: its counts and every packet on its way. */
function flowOf(doc: ArchDocument) {
  useDoc.getState().setDocument(doc)
  useSim.getState().stop()
  useSim.getState().play()
  expect(useSim.getState().playing).toBe(true)
  for (let frame = 0; frame < 180; frame++) advanceFlow(1 / 60)
  const { flights, waits, emitters } = flowEngine.snapshot()
  const played = { stats: flowEngine.stats, flights, waits, emitters }
  useSim.getState().stop()
  return played
}

beforeEach(() => {
  useUI.getState().setAppMode('basic')
})

describe('the example of loops on a drawing that plays', () => {
  it('has the five loops of the loops inside each other, and a connector from each shape to the next', () => {
    const doc = sample()
    expect(homeLoopsOf(doc).map(({ id }) => id)).toEqual(homeLoopsOf(loadSample('loops-nested') as ArchDocument).map(({ id }) => id))
    expect(Object.values(doc.edges).map(({ source, target }) => `${source.nodeId}>${target.nodeId}`)).toEqual(['n_ticket>n_agent', 'n_agent>n_checks', 'n_checks>n_ci', 'n_ci>n_review', 'n_review>n_approver'])
  })

  it('Play begins on it in Basic and in AI factory; on the loops alone Basic declines as before', () => {
    useDoc.getState().setDocument(sample())
    useSim.getState().play()
    expect(useSim.getState().playing).toBe(true)
    useSim.getState().stop()
    useUI.getState().setAppMode('factory')
    useRun.getState().play()
    expect(useRun.getState().playing).toBe(true)
    useRun.getState().pause()

    useUI.getState().setAppMode('basic')
    useDoc.getState().setDocument(loadSample('loops-nested') as ArchDocument)
    useSim.getState().play()
    expect(useSim.getState().playing).toBe(false)
    expect(useUI.getState().toasts.map(({ message }) => message)).toContain('Connect some shapes first: data flows along connectors.')
  })

  it('a drawing with loops plays the same data flow as without them: packet for packet, count for count', () => {
    const withLoops = flowOf(sample())
    expect(withLoops.stats.emitted).toBeGreaterThan(0)
    expect(withLoops.flights.length + withLoops.waits.length).toBeGreaterThan(0)
    expect(flowOf(withoutLoops(sample()))).toEqual(withLoops)
  })

  it('a run of a drawing with loops is the same record as without them', () => {
    const doc = sample()
    const bare = withoutLoops(sample())
    for (const part of ['lead', 'load'] as const) {
      const run = simulate(readFactory(doc), scenariosOf(doc)[0], { part })
      expect(run.items.length).toBeGreaterThan(0)
      expect(simulate(readFactory(bare), scenariosOf(bare)[0], { part })).toEqual(run)
    }
  })
})
