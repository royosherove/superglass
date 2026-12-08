import { describe, expect, it, vi } from 'vitest'
import * as runtime from './index'
import type { RunState, TriedRun } from './index'
import { registerConstraint, useRun } from './runStore'
import type { Constraint } from './waits'
import type { TriedRun as TrailRow } from './waits'

/**
 * The run store's part of what work waits for (ai-factory-toc.md, T9.4), where no run was ever made: `constraint`
 * and `tried` are there with their types, and a reading that is handed in is asked nothing, since no record of a
 * load is held. What the store makes of a record is held in runStore.tried.test.ts (on a stand-in for the engine)
 * and in runtime.waits.test.ts (on the engine itself).
 */

/** The members of T9.4 with their types: a store that holds anything else there does not compile. */
const MEMBERS: Pick<RunState, 'constraint' | 'tried'> = { constraint: null as Constraint | null, tried: [] as readonly TriedRun[] }
/** The trail's row is one type, wherever it is imported from: the run store passes on what stands beside `Constraint`. */
const SAME_ROW = (row: TriedRun): TrailRow => row

describe('the bottleneck in the run store, before any run', () => {
  it('holds no bottleneck and an empty trail', () => {
    expect(useRun.getState().constraint).toBeNull()
    expect(useRun.getState().tried).toEqual([])
    expect(MEMBERS).toEqual({ constraint: null, tried: [] })
    expect(typeof SAME_ROW).toBe('function')
  })

  it('takes the reading a view hands in, and takes it out again; with no record of a load held it is asked nothing', () => {
    const read = vi.fn((): Constraint => ({ none: 'unknown', at: null, seenAt: null, kind: null, rule: false, limits: 'leadTime', share: 0, closedShare: 0, also: null, second: null, room: [], moment: 0, usual: false }))
    expect(runtime.registerConstraint).toBe(registerConstraint)
    const takeBack = registerConstraint(read)
    expect(typeof takeBack).toBe('function')
    expect(read).not.toHaveBeenCalled()
    expect(useRun.getState().constraint).toBeNull()
    expect(useRun.getState().tried).toEqual([])
    // Taking it out twice, or after another view handed its own in, changes nothing.
    const other = registerConstraint(read)
    takeBack()
    takeBack()
    other()
    expect(read).not.toHaveBeenCalled()
    expect(useRun.getState().constraint).toBeNull()
  })

  it('passes on what the strip and the trail read beside the store', () => {
    expect(typeof runtime.chipWaits).toBe('function')
    expect(typeof runtime.groundOf).toBe('function')
    // No run on the stage: the strip is handed nothing, and says what it said before.
    expect(runtime.chipWaits()).toEqual({})
  })
})
