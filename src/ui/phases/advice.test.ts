// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApp } from '../../commands/defs/testkit'
import { registerAdvice, useRun } from '../../factory'
import { adviseFactory } from '../../factory/advice'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { asOfPhaseOnStage, onPhaseOnStageChanged } from './advice'
import { startHolding } from './hold'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * The check as of the phase on the stage, on the model's fixture with one shape more: "Lone audit", which comes
 * in with Pilot and has no connector. The whole drawing has it to fix; Today has not.
 */

const { today: TODAY, pilot: PILOT } = FIXTURE_PHASES
const LONE = 'n_lone_audit'
const aboutLone = (): boolean => useRun.getState().advice.some((finding) => JSON.stringify(finding).includes(LONE))
const showPhase = (id: string | null): void => useUI.getState().showPhase(id)

beforeEach(() => {
  resetApp(phasesFixture())
  useUI.setState({ appMode: 'factory', factoryView: 'phases', phaseAt: null, phaseHolds: null, shownNodeIds: null, shownBy: null })
  startHolding()
  const { doc } = useDoc.getState()
  useDoc.getState().addNode({ id: LONE, label: 'Lone audit', layerId: Object.values(doc.nodes)[0].layerId, x: 900, z: 900, phase: PILOT })
  const advise = asOfPhaseOnStage(adviseFactory)
  const stops = [registerAdvice(advise), onPhaseOnStageChanged(() => registerAdvice(advise))]
  return () => stops.forEach((stop) => stop())
})

describe('the check reads the drawing on the stage', () => {
  it('reads the whole drawing with all phases at once', () => {
    expect(useDoc.getState().doc.nodes[LONE].phase).toBe(PILOT)
    expect(aboutLone()).toBe(true)
  })

  it('leaves out what comes in with a later phase while an earlier one holds the stage, and says it again from that phase on', () => {
    showPhase(TODAY)
    expect(aboutLone()).toBe(false)
    showPhase(PILOT)
    expect(aboutLone()).toBe(true)
    showPhase(null)
    expect(aboutLone()).toBe(true)
  })

  it('asks again when a shape is given another phase under the phase that holds', () => {
    showPhase(TODAY)
    expect(aboutLone()).toBe(false)
    useDoc.getState().setPhaseOf({ nodes: [LONE], edges: [] }, { phase: null })
    expect(aboutLone()).toBe(true)
  })

  it('reads the whole drawing where no phase holds the stage, whatever is in hand', () => {
    showPhase(TODAY)
    useUI.setState({ factoryView: 'bottleneck' })
    expect(useUI.getState().phaseHolds).toBeNull()
    expect(aboutLone()).toBe(true)
  })

  it('in Build reads the drawing as of the phase in hand, as the view Phases does, and the whole drawing with all phases at once', () => {
    showPhase(TODAY)
    useUI.setState({ factoryView: 'build' })
    expect(useUI.getState().phaseHolds?.phase).toBe(TODAY)
    expect(aboutLone()).toBe(false)
    showPhase(null)
    expect(aboutLone()).toBe(true)
  })

  it('in the view Phases reads the drawing as of the phase in hand again, back from Build', () => {
    showPhase(TODAY)
    useUI.setState({ factoryView: 'build' })
    useUI.setState({ factoryView: 'phases' })
    expect(useUI.getState().phaseHolds?.phase).toBe(TODAY)
    expect(aboutLone()).toBe(false)
  })
})
