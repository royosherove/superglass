import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/** The commands that walk the phases and the command of Record, in the table of what an agent does in their place. */

describe('the table of ways: the walk of the phases and Record', () => {
  it.each(['phase.next', 'phase.back', 'phase.everything'])('%s answers the view action view', (id) => {
    expect(agentWayOf(id)).toEqual({ view: 'view' })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(id)
  })

  it('no row of the list of what is owed waits for the phase on the stage', () => {
    expect(Object.values(AGENT_WAYS.owed)).not.toContain('phaseStage')
  })

  it('Record and the start or stop of a take answer the view action record, and the list of kept recordings is the person alone', () => {
    expect(agentWayOf('view.record')).toEqual({ view: 'record' })
    expect(agentWayOf('view.record.take')).toEqual({ view: 'record' })
    expect(agentWayOf('view.recordings')).toEqual({ person: 'hand' })
  })
})
