import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The command "Tidy the connectors" has a way for an agent since the word "connectorsOnly" of the operation
 * `layout` (src/api/connectorsAlone.ts): the table names that operation and owes the row no longer.
 */
const TIDY = 'arrange.tidyConnectors'

describe('the table of ways: Tidy the connectors', () => {
  it('answers the operation layout and is not owed', () => {
    expect(agentWayOf(TIDY)).toEqual({ op: 'layout' })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(TIDY)
  })

  it('leaves no row owed under the word tidy', () => {
    expect(Object.values(AGENT_WAYS.owed).filter((word) => word === 'tidy')).toEqual([])
  })
})
