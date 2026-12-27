import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The command that fills the selected shapes with a picture: an agent lays the same two words by the style of
 * `updateShape` (./pictureOnShapes.ts), so the command has that operation as its way and is owed no longer.
 */
const PICTURE_FILL_COMMAND = 'style.picture'

describe('the table of ways: a picture on the selected shapes', () => {
  it('answers the operation updateShape and is not owed', () => {
    expect(agentWayOf(PICTURE_FILL_COMMAND)).toEqual({ op: 'updateShape' })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(PICTURE_FILL_COMMAND)
  })

  it('leaves no row owed under the word picture', () => {
    expect(Object.values(AGENT_WAYS.owed).filter((word) => word === 'picture')).toEqual([])
  })
})
