import { describe, expect, it } from 'vitest'
import { workLeaves } from './leaves'

describe('which shapes work can leave', () => {
  it('is every shape that takes part in a run but a budget, which watches the spending and no work passes through', () => {
    expect(workLeaves('none')).toBe(false)
    expect(workLeaves('budget')).toBe(false)
    for (const kind of ['inner', 'start', 'wait', 'agent', 'person', 'decision', 'check', 'model', 'called', 'used', 'step', 'other'] as const) expect(workLeaves(kind), kind).toBe(true)
  })
})
