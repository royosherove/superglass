import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The four commands that show one of the forty runs of the load on the stage: the worst, the typical one, the
 * best and the own run of the scenario. Each has the action `playback` as its way, by the verb `luck`, and is
 * owed no longer. The page obeys them as src/remote/luckAsked.test.ts says.
 */
const BY_THE_VERB = ['run.luck.worst', 'run.luck.typical', 'run.luck.best', 'run.luck.own'] as const

describe('the table of ways: one of the forty runs on the stage', () => {
  it.each(BY_THE_VERB)('%s answers the view action "playback" and is not owed', (id) => {
    expect(agentWayOf(id)).toEqual({ view: 'playback' })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(id)
  })

  it('leaves 23 rows owed, none of them under the word unplanned for a run', () => {
    expect(Object.keys(AGENT_WAYS.owed)).toHaveLength(23)
    expect(Object.keys(AGENT_WAYS.owed).filter((id) => id.startsWith('run.'))).toEqual([])
  })
})
