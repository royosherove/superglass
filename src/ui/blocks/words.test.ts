import { describe, expect, it } from 'vitest'
import { isRefusal, planInsert } from '../../model/block'
import type { InsertPlan } from '../../model/block'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import type { ID } from '../../model/types'
import { expectNameSaidSafely } from '../../testing/namesSaid'
import { blockDocument } from '../../patterns/block'
import { didSay, willSay } from './words'

/** The plan of Review on a hand-off of the example in three phases, with a phase in hand or none. */
function planned(edge: ID, phase?: ID): InsertPlan {
  const made = blockDocument('review')
  if ('refused' in made) throw new Error(made.refused)
  const doc = phasesFixture()
  const plan = planInsert(doc, doc, { name: made.doc.name, doc: made.doc, ways: made.ways }, { on: edge }, phase ? { phase } : {})
  if (isRefusal(plan)) throw new Error(plan)
  return plan
}

const STAYS = 'Before Pilot the work still goes from Ticket straight to Build, and “A ticket, from the board to production” is told as before.'

describe('what the dialog and the toast say of a block that comes in with a phase', () => {
  it('says what stays for the phases before, where an earlier phase has the connector too', () => {
    const plan = planned('e_ticket_build', FIXTURE_PHASES.pilot)
    expect(willSay(plan, phasesFixture())).toContain(`Review goes between Ticket and Build. ${STAYS}`)
    expect(didSay(plan, phasesFixture(), [], undefined)).toContain(`3 shapes, 7 connectors. ${STAYS}`)
  })

  it('says nothing of an earlier phase where the connector comes in with the phase in hand, and where no phase is in hand', () => {
    expect(willSay(planned('e_reviewer_agent_review', FIXTURE_PHASES.pilot), phasesFixture())).not.toContain('Before ')
    expect(didSay(planned('e_ticket_build'), phasesFixture(), [], undefined)).not.toContain('Before ')
  })
})

describe('the name of the phase that a block comes in with', () => {
  it('is said on one line by its first 48 characters, a mark that is not seen by its number', () => {
    const says = (name: string): string => {
      const doc = phasesFixture()
      doc.phases!.find((phase) => phase.id === FIXTURE_PHASES.pilot)!.name = name
      const said = willSay(planned('e_ticket_build', FIXTURE_PHASES.pilot), doc)
      // The sentence of what stays, up to its stories: one of them is named after the phase.
      return said.slice(said.indexOf('Before '), said.indexOf(', and “'))
    }
    expectNameSaidSafely(says, { bare: true })
  })
})
