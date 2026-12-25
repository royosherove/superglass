import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The three commands that a verb of a view action answers since the burst, the piece of work and the route: a
 * burst of the data flow by the action `flow`, one piece of work sent and the route of a story by the action
 * `playback`. Each has that action as its way and is owed no longer. The page obeys them as
 * src/remote/burstAsked.test.ts and src/remote/sendOneAsked.test.ts say.
 */
const BY_A_VERB = [
  ['flow.burst', 'flow'],
  ['run.sendOne', 'playback'],
  ['story.route', 'playback'],
] as const

describe('the table of ways: a burst, one piece of work and the route of a story', () => {
  it.each(BY_A_VERB)('%s answers the view action "%s" and is not owed', (id, action) => {
    expect(agentWayOf(id)).toEqual({ view: action })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(id)
  })

  it('leaves the rows of the luck of a run owed', () => {
    expect(Object.keys(AGENT_WAYS.owed)).toEqual(expect.arrayContaining(['run.luck.worst', 'run.luck.typical', 'run.luck.best', 'run.luck.own']))
  })

  it('leaves 31 rows owed', () => {
    expect(Object.keys(AGENT_WAYS.owed)).toHaveLength(31)
  })
})
