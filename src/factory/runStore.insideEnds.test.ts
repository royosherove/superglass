import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { factoryDoc } from './engine/testkit'
import type { ConnectorSpec, ShapeSpec } from './engine/testkit'
import { factoryGraph, useRun } from './runStore'

/**
 * What there is to fix is published again when the engine's own list changes, whatever else stands still.
 * A connector's way in that stops holding while the document is open is read as if nothing
 * were said, so the basis, the labels, the facts and the layers are what they were: only the engine's list says
 * it ("Names no shape inside", brief I17 of the feature "doors").
 */

const flow = (id: string, from: string, to: string): ConnectorSpec => ({ id, from, to })
const inner = { shapes: [{ id: 'a', takes: 10 }, { id: 'b', takes: 20, z: 300 }, { id: 'c', takes: 5, x: 300 }] as ShapeSpec[], connectors: [flow('i1', 'a', 'c'), flow('i2', 'b', 'c')] }
const drawing = (): ArchDocument => factoryDoc([{ id: 'src', role: 'source', by: 'system' }, { id: 'w', inside: 'in' }, { id: 'out' }], [flow('e1', 'src', 'w'), flow('e3', 'w', 'out')], { in: inner })
const run = () => useRun.getState()
const listed = (): string[] => run().problems.map((problem) => `${problem.code}: ${problem.say}`)

beforeEach(() => {
  vi.useFakeTimers()
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], lens: { build: 'setup', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' } })
  useDoc.getState().setDocument(drawing())
  useRun.getState().wantPart('keep')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('what there is to fix follows the engine’s own list', () => {
  it('a way in that starts to name nothing while the document is open is listed at once, with the basis standing still', () => {
    expect(listed()).toEqual(['unreached: No work can get to b: draw a hand-off or a call into it, or make it a source.'])
    const basis = factoryGraph().basis
    // What a script or an operation can write and the store never leaves: an end that names a shape that is not inside.
    useDoc.getState().apply((doc) => {
      doc.edges.e1.target.inside = 'gone'
    })
    expect(useDoc.getState().doc.edges.e1.target.inside).toBe('gone')
    // Read as nothing said: the basis is the one it was.
    expect(factoryGraph().basis).toBe(basis)
    expect(listed()).toEqual([
      'unreached: No work can get to b: draw a hand-off or a call into it, or make it a source.',
      'insideNamesNothing: This connector says it goes in at a shape that is not inside w: the app chooses where it goes in.',
    ])
    expect(run().advice.map((finding) => finding.code)).toContain('insideNamesNothing')
    // And it leaves the list when the end says nothing again.
    useDoc.getState().apply((doc) => {
      delete doc.edges.e1.target.inside
    })
    expect(listed()).toEqual(['unreached: No work can get to b: draw a hand-off or a call into it, or make it a source.'])
  })
})
