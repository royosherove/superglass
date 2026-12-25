import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The three commands that the view action `raiseLayer` answers: raise a layer, let it down, and put all layers
 * back. Each has that action as its way and is owed no longer. The page obeys them as
 * src/remote/raiseAsked.test.ts says, and a list that holds one is judged as it arrives
 * (src/remote/sync.raiseArrives.test.ts).
 */
const BY_THE_ACTION = ['layer.raise', 'layer.letDown', 'layer.putAllBack'] as const

describe('the table of ways: a layer raised to look under it', () => {
  it.each(BY_THE_ACTION)('%s answers the view action "raiseLayer" and is not owed', (id) => {
    expect(agentWayOf(id)).toEqual({ view: 'raiseLayer' })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(id)
  })

  it('leaves no row owed under the word raise', () => {
    expect(Object.values(AGENT_WAYS.owed).filter((word) => (word as string) === 'raise')).toEqual([])
  })

  it('leaves 23 rows owed', () => {
    expect(Object.keys(AGENT_WAYS.owed)).toHaveLength(23)
  })
})
