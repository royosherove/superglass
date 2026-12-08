import { describe, expect, it } from 'vitest'
import { phasesOf, thereIn } from '../../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { holdsFor } from './hold'
import { connectorsThere } from './there'

const doc = phasesFixture()
const holdsOf = (phaseAt: string) => holdsFor(doc, { appMode: 'factory', factoryView: 'phases', phaseAt })

describe('the connectors that are there as of the phase on the stage', () => {
  it('counts Today’s four of the drawing’s connectors', () => {
    const holds = holdsOf(FIXTURE_PHASES.today)
    expect(holds?.shapes).toHaveLength(5)
    expect(holds && connectorsThere(doc, holds)).toBe(4)
  })

  it('counts, phase by phase, what the model says is there', () => {
    for (const phase of phasesOf(doc)) {
      const holds = holdsOf(phase.id)
      expect(holds && connectorsThere(doc, holds)).toBe(thereIn(doc, phase.id, null).connectors.length)
    }
  })
})
