import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../../factory/runStore'
import { hold, LATER, TODAY, twoPhases } from '../../factory/runStore.phasesTestkit'
import { verdict } from '../../factory/simulate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { inHandSentence } from './context'

vi.mock('../../factory/simulate', async (original) => {
  const real = await original<typeof import('../../factory/simulate')>()
  return { ...real, verdict: vi.fn(real.verdict) }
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

describe('what the chat has in hand of the run in Simulate where a phase holds the stage', () => {
  it('is the verdict of the run read on the graph of that phase: no shape and no connector that comes in later', () => {
    hold(TODAY)
    useRun.getState().play()
    expect(inHandSentence(null)).not.toBeNull()
    const graph = vi.mocked(verdict).mock.calls.at(-1)![1]
    expect([...graph.stations.keys(), ...graph.links.keys()].filter((id) => LATER.includes(id))).toEqual([])
  })
})
