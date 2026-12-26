import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The command of the person that holds what moves on their page still, in the table of ways: the word `moving`
 * of the action `view` answers it, as a word of that action answers the three other switches of the page.
 */
describe('the table of ways: the switch of what moves on the page', () => {
  it('answers view.stopMoving by the view action "view", and owes it nothing', () => {
    expect(agentWayOf('view.stopMoving')).toEqual({ view: 'view' })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain('view.stopMoving')
  })

  it('goes the way of the three other switches of the page', () => {
    for (const id of ['view.theme', 'factory.waits', 'factory.present.spotlight']) expect(agentWayOf(id)).toEqual(agentWayOf('view.stopMoving'))
  })
})
