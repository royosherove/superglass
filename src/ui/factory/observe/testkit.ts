import { vi } from 'vitest'
import { factoryDoc } from '../../../factory/engine/testkit'
import type { ArchDocument } from '../../../model/types'

/** What two or more test files of the Observe view are written with. Nothing of the app reads it. */

/**
 * Runs a row as a browser answers after a press of the pointer: what takes the keyboard then shows no ring. This
 * DOM shows a ring on whatever has the keyboard, so for that row alone it is made to say no.
 */
export async function afterThePointer(row: () => void | Promise<void>): Promise<void> {
  const matches = HTMLElement.prototype.matches
  const spy = vi.spyOn(HTMLElement.prototype, 'matches').mockImplementation(function (this: HTMLElement, selector: string) {
    return selector === ':focus-visible' ? false : matches.call(this, selector)
  })
  try {
    await row()
  } finally {
    spy.mockRestore()
  }
}

/**
 * A small factory whose run can be read by eye: tickets every ten minutes; a planner with a diagram inside
 * (think, then write); a coding agent that calls a model four times and writes to a memory; CI, where half
 * fail and nothing takes the failed on; production.
 */
export function plant(): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
      { id: 'planner', label: 'Planner', by: 'agent', workers: 2, inside: 'plan' },
      { id: 'coder', label: 'Coding agent', by: 'agent', workers: 2, takes: 300, varies: 0, cost: 0.5, tokens: 2000 },
      { id: 'model', label: 'Model', by: 'system', takes: 5, varies: 0, cost: 0.02, tokens: 500 },
      { id: 'memory', label: 'Memory', by: 'system', takes: 1, varies: 0 },
      { id: 'ci', label: 'CI', by: 'code', workers: 4, takes: 120, varies: 0, outcomes: { passed: 0.5, failed: 0.5 } },
      { id: 'prod', label: 'Production', by: 'system' },
    ],
    [
      { id: 'e1', from: 'src', to: 'planner' },
      { id: 'e2', from: 'planner', to: 'coder' },
      { id: 'e3', from: 'coder', to: 'model', role: 'call', times: 4, carries: 'model-call' },
      { id: 'e4', from: 'coder', to: 'memory', role: 'call', carries: 'memory' },
      { id: 'e5', from: 'coder', to: 'ci' },
      { id: 'e6', from: 'ci', to: 'prod', on: 'passed' },
    ],
    {
      plan: {
        shapes: [
          { id: 'think', label: 'Think', by: 'agent', takes: 30, varies: 0, cost: 0.1, tokens: 400 },
          { id: 'write', label: 'Write', by: 'agent', takes: 30, varies: 0 },
        ],
        connectors: [{ id: 'i1', from: 'think', to: 'write' }],
      },
    },
  )
}
