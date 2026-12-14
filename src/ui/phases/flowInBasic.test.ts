// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The data flow reads routes through the real router; straight ones stand in, so that the row holds the flow alone.
vi.mock('../../geometry/routing', async () => {
  const { straightRoutes } = await import('../../sim/testkit')
  return { getRoutes: straightRoutes }
})
vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

import { resetApp, ui } from '../../commands/defs/testkit'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { syncFlowTopology } from '../../sim/runtime'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { startHolding } from './hold'

/*
 * Play in Basic with a phase in hand: the data flow carries data where the stage has a shape and a connector, by
 * the rule that "Show only" has, and this folder writes no line of it. On the model's fixture: the connector
 * Build to Review is gone from Pilot, where the reviewer agent comes in with its two connectors.
 */

const { today: TODAY, pilot: PILOT } = FIXTURE_PHASES
const carrying = (): string[] => [...syncFlowTopology().edges.keys()].sort()

beforeEach(() => {
  resetApp(phasesFixture())
  useUI.setState({ appMode: 'basic', phaseAt: null, phaseHolds: null, shownNodeIds: null, shownBy: null })
  startHolding()
})

describe('the data flow of Basic while a phase is in hand', () => {
  it('carries data on every connector of the drawing with all phases at once', () => {
    expect(carrying()).toEqual(Object.keys(useDoc.getState().doc.edges).sort())
  })

  it('carries data only where the phase in hand has a shape and a connector, and on the others again with the next phase', () => {
    ui().showPhase(TODAY)
    expect(carrying()).toEqual(['e_build_review', 'e_manual_deploy_production', 'e_review_manual_deploy', 'e_ticket_build'])
    ui().showPhase(PILOT)
    expect(carrying()).toEqual(['e_build_reviewer_agent', 'e_manual_deploy_production', 'e_review_manual_deploy', 'e_reviewer_agent_review', 'e_ticket_build'])
    ui().showPhase(null)
    expect(carrying()).toContain('e_build_review')
  })
})
