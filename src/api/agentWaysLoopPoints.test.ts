import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The commands that lay, move and take off a point of a loop in hand: an agent does the work of each with the
 * operation that changes a loop, by the whole list of a side. The rows that hold the operation against each
 * command stand in src/commands/defs/homeLoopPointsByOperation.test.ts.
 */
const POINT_COMMANDS = [
  'edit.homeLoop.addPoint',
  'edit.homeLoop.point.remove',
  ...['nudge', 'nudgeBig'].flatMap((step) => ['left', 'right', 'up', 'down'].map((way) => `edit.homeLoop.point.${step}.${way}`)),
]

describe('the table of ways: the points of a loop', () => {
  it('names ten commands', () => {
    expect(POINT_COMMANDS).toHaveLength(10)
  })

  it.each(POINT_COMMANDS)('%s answers the operation updateLoop and is not owed', (id) => {
    expect(agentWayOf(id)).toEqual({ op: 'updateLoop' })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(id)
  })

  it('which point is in hand stays of the hand of the person', () => {
    expect(agentWayOf('edit.homeLoop.point.next')).toEqual({ person: 'hand' })
    expect(agentWayOf('edit.homeLoop.point.previous')).toEqual({ person: 'hand' })
  })
})
