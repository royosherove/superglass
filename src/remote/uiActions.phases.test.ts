import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../factory/runStore'
import { hold, LATER, TODAY, twoPhases } from '../factory/runStore.phasesTestkit'
import { chipWords } from '../factory/words'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { currentViewState } from './uiActions'

vi.mock('../factory/words', async (original) => {
  const real = await original<typeof import('../factory/words')>()
  return { ...real, chipWords: vi.fn(real.chipWords) }
})

beforeEach(() => {
  vi.useFakeTimers()
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
  useDoc.getState().setDocument(twoPhases())
})

afterEach(() => {
  hold(null)
  vi.useRealTimers()
})

describe('what a tab reports of the run on its stage where a phase holds the stage', () => {
  it('says the headline of the run read on the graph of that phase: no shape and no connector that comes in later', () => {
    hold(TODAY)
    useRun.getState().play()
    vi.mocked(chipWords).mockClear()
    currentViewState()
    const { graph } = vi.mocked(chipWords).mock.calls.at(-1)![0]
    expect([...graph.stations.keys(), ...graph.links.keys()].filter((id) => LATER.includes(id))).toEqual([])
  })
})
