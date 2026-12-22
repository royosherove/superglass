import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { footprintBounds, footprintUnion, rectCenter, rectsIntersect } from '../model/geometry'
import { homeLoopsOf } from '../model/homeLoop'
import { shapeAsOf } from '../model/phases'
import type { ArchDocument, NodeItem } from '../model/types'
import { LIMITS } from '../model/validate'
import { OpError } from './fields'
import { applyOps } from './ops'

/**
 * copyShapes: an agent's copy of shapes, with the connectors between them, laid by the rule that lays a
 * person's copy (src/model/copy.ts) and placed where Duplicate places it (src/geometry/copyBeside.ts).
 */

/** Lint hands work to Unit tests, which hands it to Deploy on the layer above; "Notes" is a second layer above, empty. */
function start(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  doc.settings.snapToGrid = false
  return applyOps(doc, [
    { op: 'addLayer', id: 'l2', name: 'Agents' },
    { op: 'addLayer', id: 'l3', name: 'Notes' },
    { op: 'addShape', id: 'a', label: 'Lint', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'b', label: 'Unit tests', position: { x: 300, z: 0 } },
    { op: 'addShape', id: 'd', label: 'Deploy', layer: 'l2', position: { x: 600, z: 0 } },
    { op: 'connect', id: 'ab', from: 'a', to: 'b', waypoints: [{ x: 150, z: -90 }] },
    { op: 'connect', id: 'bd', from: 'b', to: 'd' },
  ]).doc
}

const refusal = (doc: ArchDocument, ops: unknown[]): string => {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'applied'
}

const overlap = (a: NodeItem, b: NodeItem): boolean => rectsIntersect(footprintBounds(a), footprintBounds(b))

/** What the answer adds where a "position" laid copies exactly on their originals: one copy, and two. */
const ONE_ON_ITS_ORIGINAL = 'Of these, 1 copy lies exactly on its original. Without "position" the copies stand beside their originals.'
const TWO_ON_THEIR_ORIGINALS = 'Of these, 2 copies lie exactly on their originals. Without "position" the copies stand beside their originals.'
/** The count that an answer says so. */
const COUNT_SAID = /Of these, (\d+) cop(?:y lies|ies lie) exactly on /
/** How far from the middle of the originals a seeded position lies, in x or in z: within half a step of a grid of 40, just past it, and far. */
const NEAR_AND_FAR = [0, 0, 19, -19, 21, -40, 400] as const

/** A small generator of numbers that is the same every time (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('copyShapes within one diagram', () => {
  it('copies one shape beside its original, on its layer, with everything the shape holds, and answers the new id', () => {
    const given = applyOps(start(), [{ op: 'updateShape', shape: 'a', rotation: 90, size: { width: 200 }, explanation: 'Checks the style.' }]).doc
    const { doc, results } = applyOps(given, [{ op: 'copyShapes', shapes: ['Lint'] }])
    expect(results[0]).toEqual({ op: 'copyShapes', ids: ['n1'], connectors: [], say: 'Copied 1 shape beside its original in the diagram: the new shape is n1.' })
    const copy = doc.nodes.n1
    expect({ ...copy, id: 'a', position: doc.nodes.a.position }).toEqual(doc.nodes.a)
    expect(copy.explainedBy).toBe(doc.nodes.a.explainedBy)
    expect(copy.explainedBy).toBeDefined()
    expect(copy.position).not.toEqual(doc.nodes.a.position)
    expect(Object.values(doc.nodes).filter((other) => other !== copy && overlap(other, copy))).toEqual([])
    expect(given.nodes.n1).toBeUndefined()
  })

  it('copies the connectors between the shapes with their bends moved along, and none that leaves them', () => {
    const { doc, results } = applyOps(start(), [{ op: 'copyShapes', shapes: ['b', 'a'] }])
    expect(results[0]).toEqual({ op: 'copyShapes', ids: ['n2', 'n1'], connectors: ['e1'], say: 'Copied 2 shapes and 1 connector beside their originals in the diagram: the new shapes are n2, n1 and the new connector is e1.' })
    const by = { x: doc.nodes.n1.position.x - doc.nodes.a.position.x, z: doc.nodes.n1.position.z - doc.nodes.a.position.z }
    expect({ x: doc.nodes.n2.position.x - doc.nodes.b.position.x, z: doc.nodes.n2.position.z - doc.nodes.b.position.z }).toEqual(by)
    expect(doc.edges.e1).toEqual({ ...doc.edges.ab, id: 'e1', source: { ...doc.edges.ab.source, nodeId: 'n1' }, target: { ...doc.edges.ab.target, nodeId: 'n2' }, waypoints: [{ x: 150 + by.x, z: -90 + by.z }] })
    expect(Object.keys(doc.edges)).toEqual(['ab', 'bd', 'e1'])
  })

  it('answers the copies in the order their originals were named, and takes a shape named twice once', () => {
    const { doc, results } = applyOps(start(), [{ op: 'copyShapes', shapes: ['Unit tests', 'a', 'b', 'Lint'] }])
    expect(results[0].ids?.map((id) => doc.nodes[id].label)).toEqual(['Unit tests', 'Lint'])
    expect(Object.keys(doc.nodes)).toHaveLength(5)
  })

  it('lays the middle of the copies at a position, each in its place among the others, and snaps the shift where the drawing snaps', () => {
    const { doc, results } = applyOps(start(), [{ op: 'copyShapes', shapes: ['a', 'b'], position: { x: 1150, z: 500 } }])
    expect(results[0].say).toBe('Copied 2 shapes and 1 connector to x 1150, z 500 in the diagram: the new shapes are n1, n2 and the new connector is e1.')
    expect([doc.nodes.n1.position, doc.nodes.n2.position]).toEqual([
      { x: 1000, z: 500 },
      { x: 1300, z: 500 },
    ])
    expect(doc.edges.e1.waypoints).toEqual([{ x: 1150, z: 410 }])
    const snapping = applyOps(start(), [{ op: 'setSettings', snapToGrid: true, gridSize: 40 }, { op: 'copyShapes', shapes: ['a', 'b'], position: { x: 1161, z: 507 } }]).doc
    expect([snapping.nodes.n1.position, snapping.nodes.n2.position]).toEqual([
      { x: 1000, z: 520 },
      { x: 1300, z: 520 },
    ])
  })

  it('a position at the middle of one shape lays the copy exactly on it, and the answer says so', () => {
    const { doc, results } = applyOps(start(), [{ op: 'copyShapes', shapes: ['a'], position: { x: 0, z: 0 } }])
    expect(results[0].say).toBe(`Copied 1 shape to x 0, z 0 in the diagram: the new shape is n1. ${ONE_ON_ITS_ORIGINAL}`)
    expect(doc.nodes.n1.position).toEqual(doc.nodes.a.position)
    expect(applyOps(start(), [{ op: 'copyShapes', shapes: ['a', 'Lint', 'a'], into: 'root', position: { x: 0, z: 0 } }]).results[0].say).toBe(results[0].say)
  })

  it('a position within half a step of the grid of that middle does too where the drawing snaps', () => {
    const { doc, results } = applyOps(start(), [{ op: 'setSettings', snapToGrid: true, gridSize: 40 }, { op: 'copyShapes', shapes: ['a'], position: { x: 19, z: -19 } }])
    expect(results[1].say).toBe(`Copied 1 shape to x 19, z -19 in the diagram: the new shape is n1. ${ONE_ON_ITS_ORIGINAL}`)
    expect(doc.nodes.n1.position).toEqual({ x: 0, z: 0 })
  })

  it('with a layer named, only the copy that lands on the layer of its original is counted', () => {
    const { doc, results } = applyOps(start(), [{ op: 'copyShapes', shapes: ['b', 'd'], layer: 'l2', position: { x: 450, z: 0 } }])
    expect(results[0].say).toBe(`Copied 2 shapes and 1 connector to x 450, z 0 on layer "Agents" (l2): the new shapes are n1, n2 and the new connector is e1. ${ONE_ON_ITS_ORIGINAL}`)
    expect([doc.nodes.n1, doc.nodes.n2].map((copy) => [copy.layerId, copy.position])).toEqual([
      ['l2', { x: 300, z: 0 }],
      ['l2', { x: 600, z: 0 }],
    ])
  })

  it('two shapes of one layer copied to their middle: both are counted', () => {
    const { doc, results } = applyOps(start(), [{ op: 'copyShapes', shapes: ['a', 'b'], position: { x: 150, z: 0 } }])
    expect(results[0].say).toBe(`Copied 2 shapes and 1 connector to x 150, z 0 in the diagram: the new shapes are n1, n2 and the new connector is e1. ${TWO_ON_THEIR_ORIGINALS}`)
    expect([doc.nodes.n1.position, doc.nodes.n2.position]).toEqual([doc.nodes.a.position, doc.nodes.b.position])
  })

  it('with places in tenths in a drawing that does not snap, two copies that a position lays exactly on their originals are both counted', () => {
    const places = [
      { x: 1923, z: 1685.4 },
      { x: -1542.2, z: -117 },
    ]
    const { doc, results } = applyOps(start(), [
      { op: 'updateShape', shape: 'a', position: places[0] },
      { op: 'updateShape', shape: 'b', position: places[1] },
      { op: 'copyShapes', shapes: ['a', 'b'], position: { x: 190.4, z: 784.2 } },
    ])
    expect([doc.nodes.a.position, doc.nodes.b.position, doc.nodes.n1.position, doc.nodes.n2.position]).toEqual([...places, ...places])
    expect(results[2].say).toBe(`Copied 2 shapes and 1 connector to x 190.4, z 784.2 in the diagram: the new shapes are n1, n2 and the new connector is e1. ${TWO_ON_THEIR_ORIGINALS}`)
  })

  it('on the grid, in 600 batches made from a seed, the count is that of the copies that stand on their originals as the batch ends', () => {
    const next = seeded(130)
    const pick = <T>(of: readonly T[]): T => of[Math.floor(next() * of.length)]
    const began = applyOps(start(), [{ op: 'setSettings', snapToGrid: true, gridSize: 40 }]).doc
    const counts = new Map<number, number>()
    for (let batch = 0; batch < 600; batch++) {
      const shapes = pick([['a'], ['b'], ['d'], ['a', 'b'], ['b', 'd'], ['a', 'b', 'd']] as const)
      const middle = rectCenter(footprintUnion(shapes.map((id) => began.nodes[id]))!)
      const position = { x: middle.x + pick(NEAR_AND_FAR), z: middle.z + pick(NEAR_AND_FAR) }
      const layer = pick([undefined, undefined, 'l1', 'l2'])
      const copy = { op: 'copyShapes', shapes, position, ...(layer ? { layer } : {}) }
      const moved = pick(shapes)
      const later = pick([[], [], [{ op: 'updateShape', shape: moved, position: { x: 0, z: 800 } }], [{ op: 'removeShape', shape: moved }]])
      const { doc, results } = applyOps(began, [copy, ...later])
      const copies = (results[0] as { ids: string[] }).ids
      const standing = shapes.filter((id, at) => {
        const [original, laid] = [doc.nodes[id], doc.nodes[copies[at]]]
        return original !== undefined && original.layerId === laid.layerId && original.position.x === laid.position.x && original.position.z === laid.position.z
      }).length
      expect(Number(COUNT_SAID.exec(results[0].say ?? '')?.[1] ?? 0), JSON.stringify([copy, ...later])).toBe(standing)
      counts.set(standing, (counts.get(standing) ?? 0) + 1)
    }
    // The walk meets what it is for: answers with no word of it, with one copy and with several.
    expect([0, 1, 2, 3].every((count) => (counts.get(count) ?? 0) > 5), JSON.stringify([...counts])).toBe(true)
  })

  it('one unit from the middle in a drawing that does not snap: no word of it', () => {
    const { doc, results } = applyOps(start(), [{ op: 'copyShapes', shapes: ['a'], position: { x: 1, z: 0 } }])
    expect(results[0].say).toBe('Copied 1 shape to x 1, z 0 in the diagram: the new shape is n1.')
    expect(doc.nodes.n1.position).toEqual({ x: 1, z: 0 })
  })

  it('the same middle into another diagram: no word of it', () => {
    const { doc, results } = applyOps(start(), [{ op: 'createSubDiagram', shape: 'd', name: 'Inside' }, { op: 'copyShapes', shapes: ['a'], into: 'Inside', position: { x: 0, z: 0 } }])
    expect(results[1].say).toBe('Copied 1 shape to x 0, z 0 in sub-diagram "Inside" (g1): the new shape is n1.')
    expect(doc.diagrams?.g1.nodes.n1.position).toEqual({ x: 0, z: 0 })
  })

  it('a position at the middle of another shape: no word of it', () => {
    const { doc, results } = applyOps(start(), [{ op: 'copyShapes', shapes: ['a'], position: { x: 300, z: 0 } }])
    expect(results[0].say).toBe('Copied 1 shape to x 300, z 0 in the diagram: the new shape is n1.')
    expect(doc.nodes.n1.position).toEqual(doc.nodes.b.position)
  })

  it('the same operation twice with a position far from the originals: no word of it, and the second copy stands where the first stands', () => {
    const far = { op: 'copyShapes', shapes: ['a'], position: { x: 1000, z: 500 } }
    const { doc, results } = applyOps(start(), [far, far])
    expect(results.map((result) => result.say)).toEqual(['Copied 1 shape to x 1000, z 500 in the diagram: the new shape is n1.', 'Copied 1 shape to x 1000, z 500 in the diagram: the new shape is n2.'])
    expect([doc.nodes.n1.position, doc.nodes.n2.position]).toEqual([far.position, far.position])
  })

  it('a copy on its original that a later operation removes: the sentence of the copies that stand, alone', () => {
    const { doc, results } = applyOps(start(), [
      { op: 'copyShapes', shapes: ['a', 'b'], position: { x: 150, z: 0 } },
      { op: 'removeShape', shape: 'n1' },
    ])
    expect(results[0].say).toBe('A later operation of this batch took some of the copies made here away again: n2 stands at its end.')
    expect(doc.nodes.n2.position).toEqual(doc.nodes.b.position)
  })

  it('copied to their own place and the originals removed in the same batch (a move): no word of it', () => {
    const { doc, results } = applyOps(start(), [
      { op: 'copyShapes', shapes: ['a'], position: { x: 0, z: 0 } },
      { op: 'removeShape', shape: 'a' },
    ])
    expect(results[0].say).toBe('Copied 1 shape to x 0, z 0 in the diagram: the new shape is n1.')
    expect(doc.nodes.n1.position).toEqual({ x: 0, z: 0 })
    expect(doc.nodes.a).toBeUndefined()
  })

  it('an original that a later operation of the batch moves away is not counted, and one that an earlier operation moved is', () => {
    const copy = { op: 'copyShapes', shapes: ['a'], position: { x: 0, z: 0 } }
    const away = { op: 'updateShape', shape: 'a', position: { x: 0, z: 400 } }
    const after = applyOps(start(), [copy, away])
    expect(after.results[0].say).toBe('Copied 1 shape to x 0, z 0 in the diagram: the new shape is n1.')
    expect([after.doc.nodes.n1.position, after.doc.nodes.a.position]).toEqual([copy.position, away.position])
    const before = applyOps(start(), [away, { ...copy, position: away.position }])
    expect(before.results[1].say).toBe(`Copied 1 shape to x 0, z 400 in the diagram: the new shape is n1. ${ONE_ON_ITS_ORIGINAL}`)
    expect(before.doc.nodes.n1.position).toEqual(before.doc.nodes.a.position)
  })

  it('lays every copy on the named layer at the place of its original, and beside where that is the layer of an original', () => {
    const { doc, results } = applyOps(start(), [{ op: 'copyShapes', shapes: ['a', 'b', 'd'], layer: 'Notes' }])
    expect(results[0].say).toBe('Copied 3 shapes and 2 connectors onto layer "Notes" (l3), at the places of their originals: the new shapes are n1, n2, n3 and the new connectors are e1, e2.')
    expect(results[0].ids?.map((id) => [doc.nodes[id].layerId, doc.nodes[id].position])).toEqual([
      ['l3', doc.nodes.a.position],
      ['l3', doc.nodes.b.position],
      ['l3', doc.nodes.d.position],
    ])
    const beside = applyOps(start(), [{ op: 'copyShapes', shapes: ['a'], layer: 'l1' }])
    expect(beside.results[0].say).toBe('Copied 1 shape beside its original in the diagram: the new shape is n1.')
    expect(overlap(beside.doc.nodes.n1, beside.doc.nodes.a)).toBe(false)
  })

  it('keeps each copy on the layer of its original where no layer is named', () => {
    const { doc, results } = applyOps(start(), [{ op: 'copyShapes', shapes: ['b', 'd'] }])
    expect(results[0].ids?.map((id) => doc.nodes[id].layerId)).toEqual(['l1', 'l2'])
    expect(results[0].connectors).toHaveLength(1)
  })

  it('copies a locked shape, and its copy is not locked', () => {
    const { doc, results } = applyOps(start(), [{ op: 'updateShape', shape: 'a', locked: true }, { op: 'copyShapes', shapes: ['a'] }])
    expect(doc.nodes.a.locked).toBe(true)
    expect(doc.nodes[results[1].ids![0]].locked).toBeUndefined()
  })

  it('a copy opens the same diagram as its original, and no diagram is made', () => {
    const given = applyOps(start(), [{ op: 'createSubDiagram', shape: 'a', name: 'Inside Lint' }]).doc
    const { doc, results } = applyOps(given, [{ op: 'copyShapes', shapes: ['a', 'b'] }])
    expect(results[0].say).toBe('Copied 2 shapes and 1 connector beside their originals in the diagram: the new shapes are n1, n2 and the new connector is e1. 1 copy opens the same diagram as its original.')
    expect(doc.nodes[results[0].ids![0]].explodesTo).toBe(given.nodes.a.explodesTo)
    expect(Object.keys(doc.diagrams ?? {})).toEqual(Object.keys(given.diagrams ?? {}))
  })

  it('brings the loop between two copied shapes, as a copy made by a person does; the steps of a story and a decision stay with the originals', () => {
    const given = applyOps(start(), [
      { op: 'addLoop', id: 'around', home: 'a', end: 'b' },
      { op: 'setScenario', scenario: 'Checks', steps: [{ hop: 'ab', say: 'Lint hands it on.' }] },
      { op: 'setDecision', title: 'Lint first', why: 'It is the quickest check.', shapes: ['a'] },
    ]).doc
    const { doc } = applyOps(given, [{ op: 'copyShapes', shapes: ['a', 'b'] }])
    const [around] = homeLoopsOf(given)
    expect(homeLoopsOf(doc)).toEqual([around, { ...around, id: 'h1', home: 'n1', end: 'n2' }])
    expect(doc.factory?.scenarios).toEqual(given.factory?.scenarios)
    expect(doc.decisions).toEqual(given.decisions)
  })

  it('a copy keeps what its original says of phases', () => {
    const given = applyOps(start(), [{ op: 'setPhase', name: 'Now' }, { op: 'setPhase', name: 'Later' }, { op: 'updateShape', shape: 'b', phase: 'Later' }]).doc
    const { doc, results } = applyOps(given, [{ op: 'copyShapes', shapes: ['a', 'b'] }])
    expect(given.nodes.b.phase).toBeDefined()
    expect(results[0].ids?.map((id) => doc.nodes[id].phase)).toEqual([given.nodes.a.phase, given.nodes.b.phase])
  })

  it('a copy of a shape that is another shape from a later phase on says the same changes and is drawn as its original in every phase', () => {
    const given = applyOps(start(), [{ op: 'setPhase', name: 'Now' }, { op: 'setPhase', name: 'Later' }]).doc
    const later = given.phases![1].id
    given.nodes.b.later = [{ from: later, kind: 'cylinder' }]
    const { doc, results } = applyOps(given, [{ op: 'copyShapes', shapes: ['b'] }])
    const copy = doc.nodes[results[0].ids![0]]
    expect(copy.later).toEqual(given.nodes.b.later)
    for (const phase of given.phases!) expect(shapeAsOf(doc, copy, phase.id).kind).toBe(shapeAsOf(doc, doc.nodes.b, phase.id).kind)
    expect(shapeAsOf(doc, copy, later).kind).toBe('cylinder')
  })

  it('no answer names a copy that a later operation of the same batch took away again', () => {
    const { doc, results } = applyOps(start(), [
      { op: 'copyShapes', shapes: ['a', 'b'] },
      { op: 'copyShapes', shapes: ['d'] },
      { op: 'removeShape', shape: 'n1' },
      { op: 'removeShape', shape: 'n3' },
    ])
    expect(results[0]).toEqual({ op: 'copyShapes', ids: ['n2'], connectors: [], say: 'A later operation of this batch took some of the copies made here away again: n2 stands at its end.' })
    expect(results[1]).toEqual({ op: 'copyShapes', ids: [], connectors: [], say: 'A later operation of this batch took the copies made here away again: none stands at its end.' })
    expect(Object.keys(doc.nodes)).toEqual(['a', 'b', 'd', 'n2'])
  })

  it('hands its new ids to the next operations of the same batch', () => {
    const { doc, results } = applyOps(start(), [
      { op: 'copyShapes', shapes: ['a'] },
      { op: 'updateShape', shape: 'n1', label: 'Lint again' },
      { op: 'copyShapes', shapes: ['n1', 'b'] },
      { op: 'connect', from: 'n1', to: 'n3' },
    ])
    expect(results[2].ids).toEqual(['n3', 'n2'])
    expect(doc.nodes.n3.label).toBe('Lint again')
    expect(doc.nodes.n2.label).toBe('Unit tests')
    expect(Object.values(doc.edges).some((edge) => edge.source.nodeId === 'n1' && edge.target.nodeId === 'n3')).toBe(true)
  })
})

describe('what copyShapes refuses, with nothing changed', () => {
  const REQUIRED = 'ops[0] (copyShapes): "shapes" is required: the shapes to copy, one or more of them by id or label, like { "op": "copyShapes", "shapes": ["Lint", "Unit tests"] }.'

  it('no shapes: left out, not a list, or an empty list', () => {
    for (const shapes of [undefined, 'a', []]) expect(refusal(start(), [{ op: 'copyShapes', shapes }])).toBe(REQUIRED)
  })

  it('a name that fits no shape or several, in the words every operation has for a shape', () => {
    expect(refusal(start(), [{ op: 'copyShapes', shapes: ['a', 'Lynt'] }])).toContain('ops[0] (copyShapes): "shapes[1]" "Lynt" is not the id or the label of a shape in the diagram.')
    const twice = applyOps(start(), [{ op: 'addShape', label: 'Lint' }]).doc
    expect(refusal(twice, [{ op: 'copyShapes', shapes: ['Lint'] }])).toContain('"shapes[0]" "Lint" is ambiguous: 2 shapes in the diagram have that label')
  })

  it('a layer that the diagram has not', () => {
    expect(refusal(start(), [{ op: 'copyShapes', shapes: ['a'], layer: 'Cellar' }])).toContain('ops[0] (copyShapes): "layer" "Cellar" is not the id or the name of a layer in the diagram.')
  })

  it('a layer that would take a copy and is hidden or locked: the sentence names the layer and the operation that shows or unlocks it', () => {
    expect(refusal(start(), [{ op: 'updateLayer', layer: 'l1', visible: false }, { op: 'copyShapes', shapes: ['a'] }])).toBe(
      'ops[1] (copyShapes): the copies would stand on layer "Layer 1" (l1), which is hidden: nobody would see them there. Show it first with { "op": "updateLayer", "layer": "l1", "visible": true }, or name another layer with "layer".',
    )
    expect(refusal(start(), [{ op: 'updateLayer', layer: 'Notes', locked: true }, { op: 'copyShapes', shapes: ['a'], layer: 'Notes' }])).toBe(
      'ops[1] (copyShapes): the copies would stand on layer "Notes" (l3), which is locked: nobody could move them there. Unlock it first with { "op": "updateLayer", "layer": "l3", "locked": false }, or name another layer with "layer".',
    )
    // A shape of a hidden layer is copied onto a layer that is shown.
    expect(refusal(start(), [{ op: 'updateLayer', layer: 'l1', visible: false }, { op: 'copyShapes', shapes: ['a'], layer: 'Notes' }])).toBe('applied')
  })

  it('a position that is no point, or that lays a copy outside what a position may be', () => {
    expect(refusal(start(), [{ op: 'copyShapes', shapes: ['a'], position: [1, 2] }])).toBe('ops[0] (copyShapes): "position" must be { "x": number, "z": number }, not a list.')
    expect(refusal(start(), [{ op: 'copyShapes', shapes: ['a'], position: { x: 2_000_000, z: 0 } }])).toContain('ops[0] (copyShapes): "position.x"')
    expect(refusal(start(), [{ op: 'copyShapes', shapes: ['a', 'b'], position: { x: 999_950, z: 0 } }])).toBe(
      'ops[0] (copyShapes): a copy would land at x 1000100, z 0, which is outside what a position may be (-1000000 to 1000000). Give a "position" nearer the middle.',
    )
  })

  it('a field that the operation does not read', () => {
    expect(refusal(start(), [{ op: 'copyShapes', shapes: ['a'], count: 3 }])).toContain('ops[0] (copyShapes): ')
    expect(refusal(start(), [{ op: 'copyShapes', shapes: ['a'], count: 3 }])).toContain('"count"')
  })

  it('more shapes than a document keeps, counted over the whole document', () => {
    const full = start()
    for (let at = Object.keys(full.nodes).length; at < LIMITS.nodes - 1; at++) full.nodes[`f${at}`] = { ...full.nodes.d, id: `f${at}`, position: { x: 1000 + at * 200, z: 4000 } }
    expect(refusal(full, [{ op: 'copyShapes', shapes: ['a'] }])).toBe('applied')
    expect(refusal(full, [{ op: 'copyShapes', shapes: ['a', 'b'] }])).toBe('ops[0] (copyShapes): that would make 20,001 shapes in the document, and a document keeps 20,000 at the most.')
  })
})
