import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from './defaults'
import { homeLoopsOf } from './homeLoop'
import type { ArchDocument, HomeLoop, ID } from './types'
import { applyWrap, planWrap, readyWrap, wrapShape } from './wrap'
import type { WrapIds } from './wrap'

const IDS: WrapIds = { diagram: 'yard', layers: ['yl1'] }

/** A kitchen: five shapes in a row on one layer. */
function kitchen(): ArchDocument {
  const doc = createDocument('Kitchen')
  ;['oven', 'pass', 'sink', 'larder', 'door'].forEach((id, at) => {
    doc.nodes[id] = createNode({ id, concept: 'step', label: id, layerId: doc.groundLayerId, x: at * 300, z: 0, theme: 'classic' })
  })
  return doc
}

/** A loop with everything a loop can hold. */
const BAKE: HomeLoop = { id: 'bake', home: 'oven', end: 'pass', color: '#c4a7ff', out: ['sink'], wide: 0.6, backBends: [{ at: 0.4, by: 0.2 }], outLabel: 'plate', backLabel: 'tray', hidden: 'out' }
const FETCH: HomeLoop = { id: 'fetch', home: 'larder', end: 'door', color: '#3ddc97' }

const withLoops = (doc: ArchDocument, ...loops: HomeLoop[]): ArchDocument => {
  doc.loops = Object.fromEntries(loops.map((loop) => [loop.id, loop]))
  return doc
}

/** Wraps these shapes of the open diagram in a shape `w` and answers the plan that was carried out. */
function wrapped(doc: ArchDocument, ids: ID[]) {
  const plan = planWrap(doc, ids, wrapShape(doc, { concept: 'step', label: 'Line' }, 'w'))
  if (!plan) throw new Error('no plan')
  applyWrap(doc, doc, null, plan, IDS)
  return plan
}

describe('a wrap and the loops of the shapes that go inside', () => {
  it('a loop of two shapes that go stands in the diagram inside under its id, as it was, and the diagram holds none', () => {
    const doc = withLoops(kitchen(), BAKE)
    const plan = wrapped(doc, ['oven', 'pass', 'sink'])
    expect(plan.homeLoops).toEqual({ go: [{ from: 'bake', id: 'bake' }], split: [], full: [] })
    expect(doc.diagrams?.yard.loops).toEqual({ bake: BAKE })
    expect(doc.loops).toBeUndefined()
  })

  it('a plan changes nothing: the loops stand where they stood', () => {
    const doc = withLoops(kitchen(), BAKE, FETCH)
    const stood = doc.loops
    planWrap(doc, ['oven', 'pass'], wrapShape(doc, { concept: 'step', label: 'Line' }, 'w'))
    expect(doc.loops).toBe(stood)
    expect(Object.keys(doc.loops ?? {})).toEqual(['bake', 'fetch'])
  })

  it('a loop of which one shape goes is let go, and the plan counts it', () => {
    const doc = withLoops(kitchen(), BAKE, FETCH)
    const plan = wrapped(doc, ['pass', 'sink'])
    expect(plan.homeLoops).toEqual({ go: [], split: ['bake'], full: [] })
    expect(doc.diagrams?.yard.loops).toBeUndefined()
    expect(Object.keys(doc.loops ?? {})).toEqual(['fetch'])
  })

  it('a loop between two shapes that stay is the very loop at its place in the record', () => {
    const doc = withLoops(kitchen(), FETCH, BAKE, { id: 'wash', home: 'sink', end: 'door', color: '#41e0ff' })
    const stood = doc.loops?.wash
    wrapped(doc, ['oven', 'pass'])
    expect(Object.keys(doc.loops ?? {})).toEqual(['fetch', 'wash'])
    expect(doc.loops?.wash).toBe(stood)
    expect(homeLoopsOf(doc).map((loop) => loop.id)).toEqual(['fetch', 'wash'])
  })

  it('a shape that the loop passes and that stays behind leaves its list; one that goes too stays in it', () => {
    const behind = withLoops(kitchen(), { ...BAKE, back: ['larder'] })
    wrapped(behind, ['oven', 'pass', 'larder'])
    const { out: _out, ...rest } = BAKE
    expect(behind.diagrams?.yard.loops).toEqual({ bake: { ...rest, back: ['larder'] } })
  })

  it('the wrap that the store makes ready reckons the loops as well', () => {
    const doc = withLoops(kitchen(), BAKE, FETCH)
    const ready = readyWrap(doc, ['oven', 'pass', 'larder'], { concept: 'step', label: 'Line' })
    expect(ready?.plan.homeLoops).toEqual({ go: [{ from: 'bake', id: 'bake' }], split: ['fetch'], full: [] })
  })

  it('a diagram without loops gains no key of loops, inside or outside', () => {
    const doc = kitchen()
    wrapped(doc, ['oven', 'pass'])
    expect(Object.hasOwn(doc, 'loops')).toBe(false)
    expect(Object.hasOwn(doc.diagrams?.yard ?? {}, 'loops')).toBe(false)
  })
})
