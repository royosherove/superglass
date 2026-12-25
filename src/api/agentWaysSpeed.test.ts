import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The three commands that the two verbs of the view action `playback` that play nothing answer: one step faster,
 * one step slower, and all work again in Observe. Each has that action as its way and is owed no longer. The
 * page obeys them as src/remote/speedAsked.test.ts says, and a list that holds one is judged as it arrives
 * (src/remote/sync.speedArrives.test.ts).
 */
const BY_THE_ACTION = ['run.faster', 'run.slower', 'observe.allWork'] as const

describe('the table of ways: the speed of a scenario and a piece of work let go', () => {
  it.each(BY_THE_ACTION)('%s answers the view action "playback" and is not owed', (id) => {
    expect(agentWayOf(id)).toEqual({ view: 'playback' })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(id)
  })

  it('leaves no row owed for what the playback does not do', () => {
    expect(Object.values(AGENT_WAYS.owed).filter((word) => (word as string) === 'playback')).toEqual([])
  })

  it('leaves 28 rows owed', () => {
    expect(Object.keys(AGENT_WAYS.owed)).toHaveLength(28)
  })
})
