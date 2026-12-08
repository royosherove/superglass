import { describe, expect, it } from 'vitest'
import { createEdge } from './defaults'
import { layPhases, planSetPhaseOf, sortedForDelete, thereIn } from './phases'
import { FIXTURE_PHASES, phasesFixture } from './phasesFixture'

/**
 * Delete while a later phase is in hand (./phases.ts, `sortedForDelete`): each phase is the whole drawing at its
 * time, so a thing that was there in a phase before stays there and only what was in no earlier phase goes.
 * Read on the drawing in three phases: "Ticket" is there from the first, "Deploy pipeline" comes in with Scale,
 * "Manual deploy" is gone from Scale.
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const NONE = { nodes: [], edges: [] }
const shapes = (...nodes: string[]) => ({ nodes, edges: [] })
const connectors = (...edges: string[]) => ({ nodes: [], edges })

describe('Delete while a later phase is in hand', () => {
  it('a shape that was there in a phase before stays, and one that came in with the phase in hand goes', () => {
    expect(sortedForDelete(phasesFixture(), shapes('n_ticket', 'n_deploy_pipeline'), SCALE)).toEqual({ stay: shapes('n_ticket'), go: shapes('n_deploy_pipeline') })
    expect(sortedForDelete(phasesFixture(), shapes('n_ticket', 'n_reviewer_agent'), PILOT)).toEqual({ stay: shapes('n_ticket'), go: shapes('n_reviewer_agent') })
  })

  it('what stays, made gone from the phase in hand, is there as of every phase before it and in none from it on', () => {
    const doc = phasesFixture()
    const plan = planSetPhaseOf(doc, sortedForDelete(doc, shapes('n_ticket'), PILOT).stay, { until: PILOT })
    if (!plan.ok) throw new Error(plan.why)
    layPhases(doc, plan)
    expect([TODAY, PILOT, SCALE].map((phase) => thereIn(doc, phase, null).shapes.includes('n_ticket'))).toEqual([true, false, false])
  })

  it('a connector chosen by itself takes the same rule, read through its ends: one whose end came in with the phase in hand was in no phase before', () => {
    const doc = phasesFixture()
    // It says nothing of phases itself, and leads to a shape that comes in with Scale.
    doc.edges.e_ticket_deploy_pipeline = createEdge({ id: 'e_ticket_deploy_pipeline', source: 'n_ticket', target: 'n_deploy_pipeline' })
    expect(sortedForDelete(doc, connectors('e_ticket_build', 'e_ticket_deploy_pipeline', 'e_review_deploy_pipeline'), SCALE)).toEqual({
      stay: connectors('e_ticket_build'),
      go: connectors('e_ticket_deploy_pipeline', 'e_review_deploy_pipeline'),
    })
  })

  it('a thing that is gone already as of the phase in hand is left as it is: nothing is taken from the phases it is in', () => {
    // "Manual deploy" is gone from Scale, and today's way from Build to Review is gone from Pilot.
    expect(sortedForDelete(phasesFixture(), { nodes: ['n_manual_deploy'], edges: ['e_build_review'] }, SCALE)).toEqual({ stay: NONE, go: NONE })
  })

  it('with the first phase in hand, and with a word that is no phase, everything goes', () => {
    const chosen = { nodes: ['n_ticket'], edges: ['e_ticket_build'] }
    for (const phase of [TODAY, 'p_none']) expect(sortedForDelete(phasesFixture(), chosen, phase)).toEqual({ stay: NONE, go: chosen })
  })
})
