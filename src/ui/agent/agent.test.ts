// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { localMemory, tabMemory } from '../../store/browserMemory'
import type { AgentDeps } from './store'

/* The app's own chat (agent.ts): what its store is made with. */

const made = vi.hoisted(() => ({ with: null as AgentDeps | null }))
vi.mock('./store', async (original) => ({
  ...(await original<typeof import('./store')>()),
  createAgent: (deps: AgentDeps) => {
    made.with = deps
    return {}
  },
}))

describe('the app\'s own chat', () => {
  it('a store that is handed a storage gets the door\'s', async () => {
    await import('./agent')
    expect(made.with?.session).toBe(tabMemory)
    expect(made.with?.local).toBe(localMemory)
  })
})
