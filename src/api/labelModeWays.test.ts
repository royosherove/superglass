import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The four commands by which a person says how the name of a shape is shown each have an operation that does
 * the same for an agent: `style.labelMode` by updateShape, and over the whole drawing by updateWhere.
 */

describe('the four commands of a person in the table of ways', () => {
  it.each([
    ['look.label.billboard', 'updateShape'],
    ['look.label.flat', 'updateShape'],
    ['look.label.drawing', 'updateShape'],
    ['look.label.drawing.all', 'updateWhere'],
  ])('%s is answered by the operation %s', (command, op) => {
    expect(agentWayOf(command)).toEqual({ op })
  })

  it('no command is owed under the word labelMode', () => {
    expect(Object.values<string>(AGENT_WAYS.owed)).not.toContain('labelMode')
    expect(Object.keys(AGENT_WAYS.owed).filter((command) => command.startsWith('look.label.'))).toEqual([])
  })
})
