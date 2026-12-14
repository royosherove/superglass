import { afterEach, describe, expect, it } from 'vitest'
import { NO_SERVER, WAITING_SAYS } from '../../api/connect'
import { agent } from '../agent/agent'
import { noBoxHere } from './where'

describe('why there is no message box to talk into', () => {
  const was = agent.store.getState()
  afterEach(() => agent.store.setState(was, true))

  it('says that the chat waits where the page stopped waiting for its server, and that the server is not running only where none is there', () => {
    agent.store.setState({ service: 'unanswered' })
    expect(noBoxHere()).toBe('Waiting for Superglass.')
    expect(noBoxHere()).toBe(WAITING_SAYS)
    agent.store.setState({ service: 'absent' })
    expect(noBoxHere()).toBe(NO_SERVER)
  })
})
