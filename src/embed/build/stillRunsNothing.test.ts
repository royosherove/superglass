// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readRun } from '../../factory/engine/reader'
import { isSingle, simulate, startSimulation, tellStory } from '../../factory/engine/simulate'
import { useRun } from '../../factory/runStore'
import { heldLongest, waitingAt, worthTelling } from '../../factory/waits/chain'
import { loadSample } from '../../samples'
import { holdReadOnly } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useWorkspaceNames } from '../../ui/linkedDiagram/workspaceNames'
import { holdStill } from '../viewer/holdStill'

vi.mock('../../factory/engine/reader', async (app) => {
  const { readRun, ...rest } = await app<typeof import('../../factory/engine/reader')>()
  return { ...rest, readRun: vi.fn(readRun) }
})
vi.mock('../../factory/waits/chain', async (app) => {
  const { heldLongest, waitingAt, worthTelling, ...rest } = await app<typeof import('../../factory/waits/chain')>()
  return { ...rest, heldLongest: vi.fn(heldLongest), waitingAt: vi.fn(waitingAt), worthTelling: vi.fn(worthTelling) }
})
vi.mock('../../factory/engine/simulate', async (app) => {
  const { isSingle, simulate, startSimulation, tellStory, ...rest } = await app<typeof import('../../factory/engine/simulate')>()
  return { ...rest, isSingle: vi.fn(isSingle), simulate: vi.fn(simulate), startSimulation: vi.fn(startSimulation), tellStory: vi.fn(tellStory) }
})

/** Examples of the app that hold scenarios with a load, stations with workers and queues, phases and diagrams inside. */
const WITH_SCENARIOS = ['review-bottleneck', 'emails-filtered', 'ticket-in-three-phases', 'built-the-fast-lane']

afterEach(() => {
  holdReadOnly(false)
  useWorkspaceNames.setState({ names: undefined })
  // The interface of a frame that has shown nothing yet.
  useUI.setState({ appMode: 'factory' })
  vi.clearAllMocks()
})

describe('a drawing with scenarios, laid on the still stage of a fresh frame', () => {
  it.each(WITH_SCENARIOS)('has no run: none is worked out, no story is told, and neither the reader of a run nor the waits of one are asked: %s', (id) => {
    const drawing = loadSample(id)
    expect(drawing?.factory?.scenarios?.length).toBeGreaterThan(0)
    holdStill(drawing!)
    expect(useRun.getState().run).toBeNull()
    for (const door of [isSingle, simulate, startSimulation, tellStory, readRun, heldLongest, waitingAt, worthTelling]) expect(door).not.toHaveBeenCalled()
  })
})
