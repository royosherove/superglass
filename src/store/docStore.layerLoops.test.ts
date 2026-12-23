import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { contentOf } from '../model/diagrams'
import { homeLoopsInAll, homeLoopsOf } from '../model/homeLoop'
import { homeLoopsNotCopiedSentence } from '../model/homeLoopTravel'
import { ringed, withLoopedDiagrams, withManyHomeLoops } from '../model/testing/homeLoops'
import type { ArchDocument, HomeLoop, ID } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from './docStore'
import { useUI } from './uiStore'

/**
 * A duplicated layer brings the loops between its shapes: each between the copies of its home and its end under
 * a new id, as it was, after the loops that stand. No more come than the diagram and the document have room
 * for, and one message counts the rest.
 */

const s = () => useDoc.getState()
const loops = () => homeLoopsOf(s().doc)
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const open = (doc: ArchDocument) => {
  s().setDocument(doc)
  useUI.setState({ toasts: [] })
}
/** The copy that a duplicate of a layer made of this shape: the one of its name on the layer of the copies. */
const copyOf = (shape: ID, layer: ID): ID => Object.values(s().doc.nodes).find((node) => node.layerId === layer && node.label === shape)!.id
const readBack = () => parseDocument(serializeDocument(s().doc))

/** From the saw to the plane, with every word that a loop can bear. */
const CUT: HomeLoop = { id: 'j1', home: 'saw', end: 'plane', color: '#ff9d5c', wide: 0.3, outBends: [{ at: 0.4, by: 0.2 }], outLabel: 'rough', backLabel: 'fine', hidden: 'back' }
const TURN: HomeLoop = { id: 'j2', home: 'plane', end: 'lathe', color: '#41e0ff' }
/** From the floor up to the loft: one end on another layer. */
const FIRE: HomeLoop = { id: 'j3', home: 'lathe', end: 'kiln', color: '#3ddc97' }

/** A floor of three shapes with a connector and two loops among them, and a loft with one shape that a third loop ends at. */
function mill(): ArchDocument {
  const doc = createDocument('Mill')
  doc.layers = [createLayer('Floor', 0, 'floor'), createLayer('Loft', 1, 'loft')]
  ;['saw', 'plane', 'lathe'].forEach((id, at) => (doc.nodes[id] = createNode({ id, layerId: 'floor', x: at * 240, z: 0, label: id })))
  doc.nodes.kiln = createNode({ id: 'kiln', layerId: 'loft', x: 0, z: 0, label: 'kiln' })
  doc.edges.belt = createEdge({ id: 'belt', source: 'saw', target: 'plane' })
  doc.loops = { j1: CUT, j2: TURN, j3: FIRE }
  return doc
}

const RACK = ['hook', 'peg', 'rail']

/**
 * The drawing with a layer `rack` of three shapes, a connector and three loops among them (`r0` to `r2`, each
 * from one shape to the next), which stand before every loop that is added after.
 */
function withRack<T extends ArchDocument>(doc: T): T {
  doc.layers.push(createLayer('Rack', doc.layers.length, 'rack'))
  RACK.forEach((id, at) => (doc.nodes[id] = createNode({ id, layerId: 'rack', x: at * 240, z: 0, label: id })))
  doc.edges.rope = createEdge({ id: 'rope', source: 'hook', target: 'peg' })
  doc.loops = Object.fromEntries(RACK.map((home, at) => [`r${at}`, { id: `r${at}`, home, end: RACK[(at + 1) % RACK.length], color: '#41e0ff' }]))
  return doc
}

/** A drawing whose one diagram holds so many loops, three of them on the rack. */
const oneDiagramOf = (held: number): ArchDocument => withManyHomeLoops(withRack(createDocument('Shed')), held - RACK.length)

/** What came with a duplicate of the rack: the shapes, the connectors and the loops of the copy. */
function cameWithTheRack(): { shapes: number; connectors: number; loops: HomeLoop[] } {
  const copy = s().duplicateLayer('rack')!
  const shapes = Object.values(s().doc.nodes).filter((node) => node.layerId === copy)
  const among = new Set(shapes.map((node) => node.id))
  return { shapes: shapes.length, connectors: Object.values(s().doc.edges).filter((edge) => among.has(edge.source.nodeId)).length, loops: loops().filter((loop) => among.has(loop.home)) }
}

describe('a duplicated layer', () => {
  beforeEach(() => open(mill()))

  it('brings each loop between its shapes between their copies under a new id, as it was, after the loops that stand', () => {
    const before = loops()
    const copy = s().duplicateLayer('floor')!
    const [cut, turn] = loops().slice(3)
    expect(loops()).toHaveLength(5)
    expect(cut).toEqual({ ...CUT, id: cut.id, home: copyOf('saw', copy), end: copyOf('plane', copy) })
    expect(turn).toEqual({ ...TURN, id: turn.id, home: copyOf('plane', copy), end: copyOf('lathe', copy) })
    expect(new Set(['j1', 'j2', 'j3', cut.id, turn.id]).size).toBe(5)
    loops().slice(0, 3).forEach((loop, at) => expect(loop).toBe(before[at]))
  })

  it('copies no loop of which one end stands on another layer, and says nothing', () => {
    const copy = s().duplicateLayer('loft')!
    expect(copyOf('kiln', copy)).toBeDefined()
    expect(loops()).toEqual([CUT, TURN, FIRE])
    expect(said()).toEqual([])
  })

  it('is one step: Undo leaves the drawing as it was, Redo brings the layer with its shapes, connectors and loops', () => {
    const before = s().doc
    s().duplicateLayer('floor')
    s().undo()
    expect(s().doc).toBe(before)
    s().redo()
    const { layers, nodes, edges } = s().doc
    expect([layers.length, Object.keys(nodes).length, Object.keys(edges).length, loops().length]).toEqual([3, 7, 2, 5])
  })
})

describe('a shape that a loop of a duplicated layer passes', () => {
  it('is passed by the copy under the id of its own copy where it stands on the layer, and by the original alone where it stands on another', () => {
    open(ringed(['p1', 'u'], ['p2']))
    const original = loops()[0]
    const layer = s().doc.layers[0].id
    const copy = s().duplicateLayer(layer)!
    expect(loops()[0]).toBe(original)
    expect(original.out).toEqual(['p1', 'u'])
    expect(loops()[1]).toMatchObject({ home: copyOf('a', copy), end: copyOf('b', copy), out: [copyOf('p1', copy)], back: [copyOf('p2', copy)] })
  })
})

describe('a duplicated layer in a diagram near the loops that a diagram keeps', () => {
  it('one short: the layer comes whole with the first of its three loops, and the message says 2', () => {
    open(oneDiagramOf(LIMITS.loops - 1))
    const came = cameWithTheRack()
    expect(came).toMatchObject({ shapes: 3, connectors: 1 })
    expect(came.loops.map((loop) => loop.home)).toEqual([copyOf('hook', s().doc.layers[2].id)])
    expect(said()).toEqual([homeLoopsNotCopiedSentence(2)])
    expect(said()[0]).toMatch(/^2 loops were not copied: /)
    expect(loops()).toHaveLength(LIMITS.loops)
    expect(readBack().warnings).toEqual([])
    expect(homeLoopsOf(readBack().doc)).toHaveLength(LIMITS.loops)
  })

  it('at the bound: the layer comes whole with no loop, and the message says 3', () => {
    open(oneDiagramOf(LIMITS.loops))
    expect(cameWithTheRack()).toEqual({ shapes: 3, connectors: 1, loops: [] })
    expect(said()).toEqual([homeLoopsNotCopiedSentence(3)])
    expect(readBack().warnings).toEqual([])
    expect(homeLoopsOf(readBack().doc)).toHaveLength(LIMITS.loops)
  })

  it('with room: all three come and nothing is said', () => {
    open(oneDiagramOf(40))
    expect(cameWithTheRack().loops).toHaveLength(3)
    expect(said()).toEqual([])
  })

  it('says no word of loops where the drawing takes no layer more', () => {
    const full = oneDiagramOf(LIMITS.loops)
    while (full.layers.length < LIMITS.layers) full.layers.push(createLayer(`Bay ${full.layers.length}`, full.layers.length))
    open(full)
    expect(s().duplicateLayer('rack')).toBeNull()
    expect(said()).toHaveLength(1)
    expect(said()[0]).not.toMatch(/loop/)
  })
})

describe('a duplicated layer in a document near the loops that a document keeps', () => {
  /** Nine diagrams inside of as many loops as a diagram keeps, and one more that holds `rest`. */
  const withTheRest = <T extends ArchDocument>(doc: T, rest: number): T => {
    withLoopedDiagrams(doc, 9, LIMITS.loops)
    doc.diagrams = { ...doc.diagrams, rest: { id: 'rest', name: 'rest', ...contentOf(withManyHomeLoops(createDocument('rest'), rest)) } }
    return doc
  }

  it('one short: the first of the three loops comes, the message says 2, and the file reads back whole', () => {
    open(withTheRest(withRack(createDocument('Port')), LIMITS.loops - RACK.length - 1))
    expect(homeLoopsInAll(s().doc)).toBe(LIMITS.loopsInAll - 1)
    expect(cameWithTheRack()).toMatchObject({ shapes: 3, connectors: 1, loops: [{ home: copyOf('hook', s().doc.layers[2].id) }] })
    expect(said()).toEqual([homeLoopsNotCopiedSentence(2)])
    expect(homeLoopsInAll(s().doc)).toBe(LIMITS.loopsInAll)
    expect(readBack().warnings).toEqual([])
    expect(homeLoopsInAll(readBack().doc)).toBe(LIMITS.loopsInAll)
  })

  it('the same from inside an opened diagram, while the diagrams above and beside it hold the loops', () => {
    const port = withTheRest(createDocument('Port'), LIMITS.loops - RACK.length - 1)
    port.nodes.door = { ...createNode({ id: 'door', layerId: port.layers[0].id, x: 0, z: 0, label: 'door' }), explodesTo: 'room' }
    port.diagrams = { ...port.diagrams, room: { id: 'room', name: 'room', ...contentOf(withRack(createDocument('room'))) } }
    open(port)
    expect(s().enterDiagram('door')).toBe(true)
    expect(cameWithTheRack().loops).toHaveLength(1)
    expect(said()).toEqual([homeLoopsNotCopiedSentence(2)])
    s().exitDiagram()
    expect(homeLoopsInAll(s().doc)).toBe(LIMITS.loopsInAll)
    expect(readBack().warnings).toEqual([])
    expect(homeLoopsInAll(readBack().doc)).toBe(LIMITS.loopsInAll)
  })
})

describe('a duplicated layer with a shape that opens a diagram', () => {
  it('lays no loop of the diagram inside a second time: the copy opens the same diagram', () => {
    const doc = withRack(createDocument('Port'))
    doc.nodes.hook.explodesTo = 'room'
    doc.diagrams = { room: { id: 'room', name: 'room', ...contentOf(withManyHomeLoops(createDocument('room'), 4)) } }
    open(doc)
    const copy = s().duplicateLayer('rack')!
    expect(s().doc.nodes[copyOf('hook', copy)].explodesTo).toBe('room')
    expect(Object.keys(s().doc.diagrams ?? {})).toEqual(['room'])
    expect(homeLoopsInAll(s().doc)).toBe(4 + 2 * RACK.length)
  })
})
