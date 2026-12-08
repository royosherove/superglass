import { describe, expect, it } from 'vitest'
import { SETUP_CAUSES, SIGN_IN_WAYS } from './agentSetup'

describe('the wire of setting the agent up', () => {
  it('names three ways of signing in, each once', () => {
    expect([...SIGN_IN_WAYS]).toEqual(['login', 'key', 'bedrock'])
  })

  it('names seventeen causes, each once, and the one for words nobody recognises last', () => {
    expect(SETUP_CAUSES).toHaveLength(17)
    expect(new Set(SETUP_CAUSES).size).toBe(17)
    expect(SETUP_CAUSES.at(-1)).toBe('unknown')
  })
})
