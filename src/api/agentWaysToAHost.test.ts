import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, PERSON_REASONS } from './agentWays'

describe('the commands that stay with the person because they send a request to a host on the network', () => {
  it('are the three of a linked diagram, the live feed and the last answer read by a speech service', () => {
    const sends = Object.entries(AGENT_WAYS.ways)
      .filter(([, way]) => 'person' in way && way.person === 'sends')
      .map(([id]) => id)
    expect(sends.sort()).toEqual(['diagram.checkLinked', 'diagram.previousLinked', 'diagram.updateLinked', 'flow.liveFeed', 'voice.answerOnce', 'voice.answerOnce.cartesia'])
    expect(PERSON_REASONS.sends).toBe('It sends a request to a host on the network.')
  })
})
