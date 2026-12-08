import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The engine is tested where it lives; here a small stand-in works out a record that can be checked by hand:
// a record's seed is the luck it was asked with, and what was asked is kept in `fake.options`.
vi.mock('./engine', async () => (await import('./testkit')).fakeEngine)

// The way into a shape's diagram is the stage's; nothing here goes inside.
vi.mock('../scene/diagramTransition', () => ({ openDiagramOf: async () => false, closeTo: async () => true }))

import type { ArchDocument } from '../model/types'
import { docOf } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { openScenario, pickScenario, playhead, REDO_DELAY, useRun } from './runStore'
import { fake } from './testkit'

/**
 * A luck by its number (the owner's feature "lucks"): `rerun({ seed })` puts one luck on the stage exactly as
 * `rerun({ reseed: true })` puts the next one. The store's own tests (`runStore.test.ts`) hold everything else
 * of `rerun` and pass unchanged.
 */

/** Trigger → Agent → CI → Review: one piece of work, done at 600 s. */
function line(): ArchDocument {
  const doc = docOf(
    [
      { id: 'a', x: 0, label: 'Trigger' },
      { id: 'b', x: 240, label: 'Agent' },
      { id: 'c', x: 480, label: 'CI' },
      { id: 'd', x: 720, label: 'Review' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
      { id: 'cd', source: 'c', target: 'd' },
    ],
  )
  doc.nodes.b.factory = { takes: 100 }
  doc.nodes.c.factory = { takes: 200 }
  doc.nodes.d.factory = { takes: 300 }
  return doc
}

const run = () => useRun.getState()
const asked = () => fake.options.at(-1)
const moment = (): void => {
  vi.advanceTimersByTime(REDO_DELAY)
}

function toasts(): string[] {
  return useUI.getState().toasts.map((toast) => toast.message)
}

beforeEach(() => {
  vi.useFakeTimers()
  fake.reset()
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
  useDoc.getState().setDocument(line())
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
  useRun.getState().wantPart('keep')
  useRun.getState().setPart('load')
  fake.reset()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('a luck by its number', () => {
  it('puts that luck on the stage and leaves the playhead where it was', () => {
    run().setMotion('time')
    run().play()
    run().pause()
    run().seek(120)
    expect(run().run?.seed).toBe(1)
    run().rerun({ seed: 7 })
    expect(run().run?.seed).toBe(7)
    expect(asked()?.seed).toBe(7)
    expect(run().status).toBe('ready')
    expect(playhead().time).toBe(120)
  })

  it("the scenario's own number takes the choice away: the run is asked as it was before any luck was chosen", () => {
    run().play()
    const first = { ...asked() }
    expect(openScenario().clock.seed).toBe(1)
    run().rerun({ seed: 7 })
    run().rerun({ seed: 1 })
    expect(run().run?.seed).toBe(1)
    // The store's `null`: no luck is named in what the engine is asked, exactly as at the start.
    expect(asked()?.seed).toBeUndefined()
    expect(asked()).toEqual(first)
    // And an edit keeps it so.
    useDoc.getState().updateNode('b', { factory: { takes: 110 } })
    moment()
    expect(run().run?.seed).toBe(1)
    expect(asked()?.seed).toBeUndefined()
  })

  it("a scenario with a luck of its own: its number is the store's null, another number is that luck", () => {
    const id = useDoc.getState().addScenario({ name: 'Its own luck', clock: { day: 0, hour: 9, lasts: 0, seed: 5 } })
    run().play()
    expect(run().run?.scenario.id).toBe(id)
    expect(run().run?.seed).toBe(5)
    run().rerun({ seed: 1 })
    expect(run().run?.seed).toBe(1)
    expect(asked()?.seed).toBe(1)
    run().rerun({ seed: 5 })
    expect(run().run?.seed).toBe(5)
    expect(asked()?.seed).toBeUndefined()
  })

  it('the next luck after run 7 is run 8', () => {
    run().play()
    run().rerun({ seed: 7 })
    run().rerun({ reseed: true })
    expect(run().run?.seed).toBe(8)
    // And a number wins over "the next" where both are said.
    run().rerun({ seed: 3, reseed: true })
    expect(run().run?.seed).toBe(3)
  })

  it('lives through an edit, a what-if, a change of part, and working the run out again', () => {
    const id = useDoc.getState().addScenario({ name: 'With a what-if', load: 'stream', whatIfs: [{ id: 'w1', name: 'A faster review', changes: [{ target: { node: 'd' }, set: { takes: 30 } }] }] })
    run().play()
    expect(run().run?.scenario.id).toBe(id)
    run().rerun({ seed: 19 })
    expect(run().run?.seed).toBe(19)
    useDoc.getState().updateNode('b', { factory: { takes: 110 } })
    moment()
    expect(run().run?.seed).toBe(19)
    run().setWhatIf('w1')
    moment()
    expect(run().run?.whatIf?.id).toBe('w1')
    expect(run().run?.seed).toBe(19)
    run().setWhatIf(null)
    moment()
    expect(run().run?.seed).toBe(19)
    run().setPart('lead')
    moment()
    expect(run().run?.seed).toBe(19)
    run().setPart('load')
    moment()
    expect(run().run?.seed).toBe(19)
    run().rerun()
    expect(run().run?.seed).toBe(19)
  })

  it('goes with another scenario', () => {
    const one = useDoc.getState().addScenario({ name: 'One' })
    const two = useDoc.getState().addScenario({ name: 'Two' })
    pickScenario(one, { remember: false })
    run().play()
    run().rerun({ seed: 19 })
    expect(run().run?.seed).toBe(19)
    pickScenario(two, { remember: false })
    run().ensure()
    moment()
    expect(run().run?.scenario.id).toBe(two)
    expect(run().run?.seed).toBe(1)
  })

  it('goes with another document', () => {
    run().play()
    run().rerun({ seed: 19 })
    expect(run().run?.seed).toBe(19)
    useDoc.getState().setDocument(line())
    run().play()
    expect(run().run?.seed).toBe(1)
  })

  it('a luck that cannot be worked out is not kept: the luck that was on the stage stays', () => {
    run().play()
    run().rerun({ seed: 7 })
    fake.broken = true
    run().rerun({ seed: 12 })
    expect(toasts()).toEqual(['This scenario could not be worked out.'])
    fake.broken = false
    run().rerun()
    expect(run().run?.seed).toBe(7)
  })

  it('in Basic nothing is worked out, and no luck is remembered', () => {
    run().play()
    const before = run().run
    useUI.setState({ appMode: 'basic' })
    const calls = fake.calls.startSimulation
    run().rerun({ seed: 7 })
    expect(fake.calls.startSimulation).toBe(calls)
    useUI.setState({ appMode: 'factory' })
    run().play()
    expect(run().run?.seed).toBe(before?.seed)
  })
})
