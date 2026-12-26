import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The commands that bend a band of a Sankey and straighten it (the keys of the dot in hand, Delete, and
 * "Straighten this band": every id that begins with `sankey.bend.`) have the operation `updateConnector` as
 * their way, by its field `bow`, and are owed no longer.
 */
const OF_THE_FAMILY = ['sankey.bend.straighten', 'sankey.bend.remove', 'sankey.bend.nudge.up', 'sankey.bend.nudgeBig.down', 'sankey.bend.of-a-later-build'] as const

describe('the table of ways: the bend of a band', () => {
  it.each(OF_THE_FAMILY)('%s answers the operation updateConnector', (id) => {
    expect(agentWayOf(id)).toEqual({ op: 'updateConnector' })
  })

  it('keeps the family among the families, as a way and not as an owed row', () => {
    expect(AGENT_WAYS.families).toContain('sankey.bend.')
    expect(AGENT_WAYS.ways['sankey.bend.']).toEqual({ op: 'updateConnector' })
    expect(Object.keys(AGENT_WAYS.owed).filter((id) => id.startsWith('sankey.'))).toEqual([])
  })

  it('leaves 11 rows owed', () => {
    expect(Object.keys(AGENT_WAYS.owed)).toHaveLength(11)
  })
})
