import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { openScenario, REDO_DELAY, useRun } from '../../factory'
import { factoryDoc } from '../../factory/engine/testkit'
import type { ArchDocument, ID, Scenario, ScenarioChange } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { whatIfsOf } from './simulate/model/whatIf'
import * as session from './simulate/session'
import { initialSimulate, useSimulate } from './simulate/store'
import { WHAT_IFS_NOT_READY, whatIfActions } from './whatIfActions'

/**
 * The × beside each change of a what-if (ai-factory-toc.md, T3.4), on the real stores:
 * once Simulate's folder has loaded, the shell's `dropWhatIfChange` is the session's own `dropChange`, the very
 * function the × of Simulate's list calls, so that the tab of Bottleneck takes a change out exactly as Simulate
 * does: one change, one undo step, and a what-if named after its changes named anew.
 */

/** Tickets every 10 min, an agent that takes 15, a reviewer who takes 20 in office hours. */
function line(): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 600, makes: 'task' },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 900 },
      { id: 'review', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, hours: 'office' },
      { id: 'merge', label: 'Merge' },
    ],
    [
      { id: 'e1', from: 'src', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'review' },
      { id: 'e3', from: 'review', to: 'merge' },
    ],
  )
}

const stream = (name: string): Partial<Omit<Scenario, 'id'>> => ({ name, load: 'stream', clock: { day: 0, hour: 9, lasts: 8 * 3600, seed: 1 } })

const docs = () => useDoc.getState()
const whatIfs = () => whatIfsOf(openScenario())
const steps = () => docs().past.length
const said = () => useUI.getState().toasts.map((toast) => toast.message)
/** The run follows the document a quarter of a second after the last change. */
const settle = () => vi.advanceTimersByTime(REDO_DELAY + 50)

const reviewers: ScenarioChange = { target: { node: 'review' }, set: { workers: 2 } }
const agents: ScenarioChange = { target: { node: 'agent' }, set: { workers: 3 } }

let stopSync: () => void

beforeAll(() => {
  stopSync = startStoreSync()
})

afterAll(() => {
  stopSync()
})

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null })
  docs().setDocument(line())
  docs().addScenario(stream('Monday'))
  docs().setDocument(docs().doc)
  useSimulate.setState(initialSimulate())
  useUI.setState({ toasts: [], selection: { nodeIds: [], edgeIds: [] } })
  useUI.getState().setFactoryView('simulate')
  useRun.getState().wantPart('load')
  useRun.getState().ensure()
  settle()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Simulate hands the × of a what-if’s change to the shell', () => {
  it('is the session’s own dropChange once Simulate’s folder has loaded', async () => {
    await import('./simulate/index')
    expect(whatIfActions().dropWhatIfChange).toBe(session.dropChange)
  })

  it('takes that one change out of that what-if in one undo step, names it anew, and one undo brings it back', async () => {
    await import('./simulate/index')
    const actions = whatIfActions()
    // Two changes on one what-if, as two Tries in Simulate leave them.
    actions.tryChanges([reviewers])
    actions.tryChanges([agents])
    expect(whatIfs()).toHaveLength(1)
    const id = whatIfs()[0].id as ID
    expect(whatIfs()[0].changes).toEqual([reviewers, agents])
    const named = whatIfs()[0].name
    const before = steps()

    actions.dropWhatIfChange?.(id, 1)
    expect(whatIfs()[0].changes).toEqual([reviewers])
    expect(whatIfs()[0].name).toBe('Reviewer: 2 at once')
    expect(whatIfs()[0].name).not.toBe(named)
    expect(steps()).toBe(before + 1)
    // It stays on the stage: the what-if is not deleted with its change.
    expect(useRun.getState().whatIf).toBe(id)

    docs().undo()
    expect(whatIfs()[0].changes).toEqual([reviewers, agents])
    expect(whatIfs()[0].name).toBe(named)
    expect(said()).not.toContain(WHAT_IFS_NOT_READY)
  })

  it('writes nothing for a what-if the scenario does not have and for an index that is none of its changes', async () => {
    await import('./simulate/index')
    const actions = whatIfActions()
    actions.tryChanges([reviewers])
    const id = whatIfs()[0].id as ID
    const doc = docs().doc
    const before = steps()
    actions.dropWhatIfChange?.('nobody', 0)
    for (const index of [1, -1, 0.5, Number.NaN]) actions.dropWhatIfChange?.(id, index)
    expect(docs().doc).toBe(doc)
    expect(steps()).toBe(before)
    expect(said()).toEqual([])
  })
})
