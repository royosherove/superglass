import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { subDiagramsOf } from '../model/diagrams'
import { homeLoopsOf } from '../model/homeLoop'
import { withManyHomeLoops } from '../model/testing/homeLoops'
import type { ArchDocument, HomeLoop, ID } from '../model/types'
import { LIMITS } from '../model/validate'
import { applyOps } from './ops'

/**
 * A mill whose shape "Wheel" has a diagram inside (g1) with four shapes and two loops: one from Sluice to Race
 * that passes Gate, one from Race to Stone.
 */
function mill(): ArchDocument {
  return applyOps(createDocument('Mill'), [
    { op: 'addShape', label: 'Wheel', id: 'n_wheel' },
    { op: 'createSubDiagram', shape: 'n_wheel' },
    ...['Sluice', 'Race', 'Gate', 'Stone'].map((label) => ({ op: 'addShape', label, id: `n_${label.toLowerCase()}`, diagram: 'g1' })),
    { op: 'addLoop', home: 'Sluice', end: 'Race', id: 'h_water', diagram: 'g1' },
    { op: 'updateLoop', loop: 'h_water', out: ['Gate'], diagram: 'g1' },
    { op: 'addLoop', home: 'Race', end: 'Stone', id: 'h_grind', diagram: 'g1' },
  ]).doc
}

const loopsIn = (doc: ArchDocument, diagram: ID): HomeLoop[] => homeLoopsOf(subDiagramsOf(doc)[diagram])

describe('wrapShapes and the loops of a diagram that is not the open one', () => {
  it('the fixture holds what the rows lean on', () => {
    expect(loopsIn(mill(), 'g1').map(({ id, out }) => [id, out])).toEqual([['h_water', ['n_gate']], ['h_grind', undefined]])
  })

  it('a loop goes inside with its two shapes and the shape that it passes, and the split one is let go', () => {
    const before = mill()
    const water = loopsIn(before, 'g1')[0]
    const { doc, results } = applyOps(before, [{ op: 'wrapShapes', shapes: ['Sluice', 'Race', 'Gate'], label: 'Channel', id: 'n_channel', diagram: 'g1' }])
    const inner = subDiagramsOf(doc).g1.nodes.n_channel.explodesTo as ID
    expect(results[0].ids).toEqual(['n_sluice', 'n_race', 'n_gate'])
    expect(loopsIn(doc, inner)).toEqual([water])
    expect(loopsIn(doc, 'g1')).toEqual([])
    // The document that was handed in is not changed.
    expect(loopsIn(before, 'g1')).toHaveLength(2)
  })
})

describe('what wrapShapes and unwrapShape answer of the loops', () => {
  const wrap = (shapes: string[]) => ({ op: 'wrapShapes', shapes, label: 'Channel', id: 'n_channel', diagram: 'g1' })
  const unwrap = { op: 'unwrapShape', shape: 'n_channel', diagram: 'g1' }
  const says = (doc: ArchDocument, ops: unknown[]): string => applyOps(doc, ops).results.at(-1)?.say ?? ''
  const SPLIT_1 = '1 loop was let go: its two shapes are no longer in one diagram.'

  it('wrapShapes with none let go answers what it answered, with one and with three it counts them at the end', () => {
    expect(says(mill(), [wrap(['Sluice', 'Race', 'Stone'])])).toBe('Wrapped 3 shapes in "Channel" (n_channel): they are its diagram inside, "Inside Channel" (g2).')
    expect(says(mill(), [wrap(['Sluice', 'Gate'])])).toBe(`Wrapped 2 shapes in "Channel" (n_channel): they are its diagram inside, "Inside Channel" (g2). ${SPLIT_1}`)
    const third = { op: 'addLoop', home: 'Stone', end: 'Gate', diagram: 'g1' }
    expect(says(mill(), [third, wrap(['Sluice', 'Stone'])])).toBe('Wrapped 2 shapes in "Channel" (n_channel): they are its diagram inside, "Inside Channel" (g2). 3 loops were let go: their two shapes are no longer in one diagram.')
  })

  it('unwrapShape with none let go answers what it answered, and counts a loop at the shape and three of them', () => {
    const wrapped = applyOps(mill(), [wrap(['Sluice', 'Race', 'Gate'])]).doc
    const plain = says(wrapped, [unwrap])
    expect(plain).toBe('Unwrapped “Channel” (n_channel): 3 shapes are back on “Inside Wheel”.')
    const one = [{ op: 'addLoop', home: 'Stone', end: 'Channel', diagram: 'g1' }]
    expect(says(wrapped, [...one, unwrap])).toBe(`${plain} 1 loop of the unwrapped shape went with it.`)
    // A third shape for a third loop: what the Unwrap answers beside it is read first, without a loop.
    const weir = { op: 'addShape', label: 'Weir', diagram: 'g1' }
    const three = [...one, { op: 'addLoop', home: 'Channel', end: 'Stone', diagram: 'g1' }, { op: 'addLoop', home: 'Weir', end: 'Channel', diagram: 'g1' }]
    expect(says(wrapped, [weir, ...three, unwrap])).toBe(`${says(wrapped, [weir, unwrap])} 3 loops of the unwrapped shape went with it.`)
  })

  it('an unwrap onto a diagram that was filled meanwhile lets go of the loops that would come out and says how many', () => {
    const base = applyOps(createDocument('Weir'), ['Lock', 'Pool', 'Bank'].map((label) => ({ op: 'addShape', label, id: `n_${label.toLowerCase()}` }))).doc
    const start = applyOps(base, [{ op: 'addLoop', home: 'Lock', end: 'Pool' }, { op: 'addLoop', home: 'Pool', end: 'Lock' }, { op: 'wrapShapes', shapes: ['Lock', 'Pool'], label: 'Basin', id: 'n_basin' }]).doc
    expect(homeLoopsOf(start)).toEqual([])
    const full = withManyHomeLoops(start, LIMITS.loops)
    const { doc, results } = applyOps(full, [{ op: 'unwrapShape', shape: 'n_basin' }])
    expect(results[0].say).toBe('Unwrapped “Basin” (n_basin): 2 shapes are back on “Weir”. 2 loops were let go: a diagram keeps 2,000 loops at the most.')
    expect(homeLoopsOf(doc)).toHaveLength(LIMITS.loops)
  })
})
