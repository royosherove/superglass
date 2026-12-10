import { describe, expect, it } from 'vitest'
import { toolRefused } from '../../server/agent/style'
import { COMMAND_REQUEST, TAB_REQUEST } from './describeRepo'
import { hostsOf } from './webStands'

/**
 * The requests that ask an agent to draw a folder's architecture are words of the app's, sent for a person. What
 * a message opens for the agent is read from its words, so these must open nothing by theirs.
 */
describe.each([
  ["the Agent tab's request", TAB_REQUEST],
  ["the command's request", COMMAND_REQUEST],
])('%s', (_whose, request) => {
  it('holds no address, so it gives the agent no site to read', () => {
    expect(hostsOf(request)).toEqual([])
  })

  it('does not name the style guide, so it does not open the tool that changes it', () => {
    expect(toolRefused(request)).not.toBeNull()
  })
})
