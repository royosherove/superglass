import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The three commands that a word of the action `view` answers since the switches of the page: dark or light,
 * the signs for waiting work and the spotlight while presenting. Each has that action as its way and is owed
 * no longer. The page obeys them as src/remote/switchAsked.test.ts says.
 */
const BY_A_WORD = ['view.theme', 'factory.waits', 'factory.present.spotlight'] as const

describe('the table of ways: the three switches of the page', () => {
  it.each(BY_A_WORD)('%s answers the view action "view" and is not owed', (id) => {
    expect(agentWayOf(id)).toEqual({ view: 'view' })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(id)
  })

  it('leaves the rows of the luck of a run owed, and no row under the word page', () => {
    expect(Object.keys(AGENT_WAYS.owed)).toEqual(expect.arrayContaining(['run.luck.worst', 'run.luck.typical', 'run.luck.best', 'run.luck.own']))
    expect(Object.values(AGENT_WAYS.owed).filter((word) => (word as string) === 'page')).toEqual([])
  })

  it('leaves 28 rows owed', () => {
    expect(Object.keys(AGENT_WAYS.owed)).toHaveLength(28)
  })
})
