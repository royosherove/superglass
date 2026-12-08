// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { useRun } from '../factory/runStore'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { applyUiAction } from './uiActions'

/**
 * The scenario a `factory` action names comes from outside (docs/design/ai-factory-spec.md, 3.2): there is one
 * built-in scenario, and the id of the one there was before, "builtin:one", is read as "builtin:day".
 */

function line(): ArchDocument {
  return applyOps(createDocument('Line'), [
    { op: 'addShape', concept: 'agent', label: 'Coder' },
    { op: 'addShape', concept: 'reviewer', label: 'Reviewer' },
    { op: 'connect', from: 'Coder', to: 'Reviewer' },
    { op: 'setScenario', scenario: 'A ticket' },
  ]).doc
}

const startUi = useUI.getState()
const startRun = useRun.getState()
const startDoc = useDoc.getState()

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null })
  useDoc.setState((s) => ({ doc: line(), past: [], future: [], revision: s.revision + 1 }))
})

afterEach(() => {
  useUI.setState(startUi, true)
  useRun.setState(startRun, true)
  useDoc.setState(startDoc, true)
})

describe('the scenario of a factory action', () => {
  it('takes the working day in hand for "builtin:one", the id of the built-in scenario of before', async () => {
    expect(useUI.getState().scenarioId).toBeNull()
    expect(await applyUiAction({ type: 'factory', scenario: 'builtin:one' })).toBe(true)
    expect(useUI.getState().scenarioId).toBe('builtin:day')
  })

  it('takes a scenario by its id and by its name, as before; a name that names nothing leaves what is in hand', async () => {
    const [own] = useDoc.getState().doc.factory?.scenarios ?? []
    await applyUiAction({ type: 'factory', scenario: own.id })
    expect(useUI.getState().scenarioId).toBe(own.id)
    await applyUiAction({ type: 'factory', scenario: ' a working DAY ' })
    expect(useUI.getState().scenarioId).toBe('builtin:day')
    await applyUiAction({ type: 'factory', scenario: 'a ticket' })
    expect(useUI.getState().scenarioId).toBe(own.id)
    // Only the id of before is read as the other: "One piece of work" is no scenario's name now.
    expect(await applyUiAction({ type: 'factory', scenario: 'One piece of work' })).toBe(true)
    expect(useUI.getState().scenarioId).toBe(own.id)
  })
})
