// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkScenario } from '../../factory/engine/graph'
import { useRun } from '../../factory/runStore'
import { createDocument } from '../../model/defaults'
import { loadSample } from '../../samples'
import { holdReadOnly } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useWorkspaceNames } from '../../ui/linkedDiagram/workspaceNames'
import { holdStill } from './holdStill'

vi.mock('../../factory/engine/graph', async (app) => {
  const { checkScenario, ...rest } = await app<typeof import('../../factory/engine/graph')>()
  return { ...rest, checkScenario: vi.fn(checkScenario) }
})

afterEach(() => {
  holdReadOnly(false)
  useWorkspaceNames.setState({ names: undefined })
  // The interface of a frame that has shown nothing yet.
  useUI.setState({ appMode: 'factory' })
  vi.clearAllMocks()
})

describe('a drawing on the still stage', () => {
  it('has no workspace behind it: the names of its diagrams are none, so a shape that links to a diagram asks no server for them', () => {
    expect(useWorkspaceNames.getState().names).toBeUndefined()
    holdStill(createDocument('A drawing'))
    expect(useWorkspaceNames.getState().names).toBeNull()
  })

  it('is laid under the Basic interface: the AI factory interface of a fresh frame never looks at it, so its scenarios are not checked and it has no run', () => {
    expect(useUI.getState().appMode).toBe('factory')
    const drawing = loadSample('review-bottleneck')
    expect(drawing?.factory?.scenarios?.length).toBeGreaterThan(0)
    holdStill(drawing!)
    expect(useUI.getState().appMode).toBe('basic')
    expect(checkScenario).not.toHaveBeenCalled()
    expect(useRun.getState().run).toBeNull()
  })
})
