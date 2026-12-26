import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The two commands that set the start point and the end point of the selected shapes: an agent writes the word
 * by `startPoint` and `endPoint` of updateShape, so each has that operation as its way and is owed no longer.
 */
const BY_A_WORD = ['startEnd.start', 'startEnd.end'] as const

describe('the table of ways: the start point and the end point of a shape', () => {
  it.each(BY_A_WORD)('%s answers the operation updateShape and is not owed', (id) => {
    expect(agentWayOf(id)).toEqual({ op: 'updateShape' })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(id)
  })

  it('leaves no row owed under the word points', () => {
    expect(Object.values(AGENT_WAYS.owed).filter((word) => (word as string) === 'points')).toEqual([])
  })
})
