import { describe, expect, it } from 'vitest'
import { homeLoopsCopied, layCopies } from './copy'
import type { Fragment } from './copy'
import { createDocument, createNode } from './defaults'
import { contentOf } from './diagrams'
import { homeLoopsOf } from './homeLoop'
import { homeLoopsNotCopiedSentence } from './homeLoopTravel'
import { withLoopedDiagrams, withManyHomeLoops } from './testing/homeLoops'
import type { ArchDocument, DiagramContent, HomeLoop, ID } from './types'
import { LIMITS } from './validate'

/**
 * A loop comes with its two shapes into a copy: `layCopies`, the one place that lays a copy, lays it between
 * the two copies under a new id, as it was, and counts the loops that found no room.
 */

/** From the oven to the sink and back, past the shelf, with everything that a loop can hold. */
const STEW: HomeLoop = { id: 'k1', home: 'oven', end: 'sink', color: '#ff8fb1', out: ['shelf'], wide: 0.4, outBends: [{ at: 0.5, by: 30 }], outLabel: 'simmer', backLabel: 'rinse', hidden: 'back' }
/** The other way round, plain. */
const RINSE: HomeLoop = { id: 'k2', home: 'sink', end: 'oven', color: '#3ddc97' }

/** Four shapes in a row and a zone under them; `STEW` between the first two, and these loops after it. */
function kitchen(...more: HomeLoop[]): ArchDocument {
  const doc = createDocument('Kitchen')
  const layerId = doc.layers[0].id
  ;['oven', 'sink', 'shelf', 'fridge'].forEach((id, at) => (doc.nodes[id] = createNode({ id, layerId, x: at * 220, z: 0, label: id })))
  doc.nodes.floor = createNode({ id: 'floor', kind: 'zone', layerId, x: 0, z: 500, label: 'floor' })
  doc.loops = Object.fromEntries([STEW, ...more].map((loop) => [loop.id, loop]))
  return doc
}

/** These shapes of a diagram with the loops among them: what a copy within the diagram brings. */
function picked(content: DiagramContent, ids: readonly ID[]): Fragment {
  const nodes = ids.map((id) => content.nodes[id])
  return { nodes, edges: [], homeLoops: homeLoopsCopied(content, nodes) }
}

/** Lays a fragment into a diagram of a document, under ids nc1, nc2, hc3 … */
function lay(doc: ArchDocument, fragment: Fragment, into: DiagramContent = doc) {
  let dealt = 0
  return layCopies(doc, into, fragment, { offset: { x: 0, z: 300 }, fallbackLayerId: into.layers[0].id, inHand: null, id: (prefix) => `${prefix}c${++dealt}` })
}

describe('the loops to copy with shapes of a diagram', () => {
  it('are those whose home and end are both among the shapes, in the order of the diagram, the very loops', () => {
    const doc = kitchen(RINSE, { id: 'k3', home: 'fridge', end: 'oven', color: '#c4a7ff' })
    const loops = homeLoopsCopied(doc, [doc.nodes.sink, doc.nodes.oven])
    expect(Object.keys(loops ?? {})).toEqual(['k1', 'k2'])
    expect(loops?.k2).toBe(RINSE)
  })

  it('are none where one shape of a pair is copied alone, or where the diagram has no loop', () => {
    const doc = kitchen()
    expect(homeLoopsCopied(doc, [doc.nodes.oven, doc.nodes.shelf])).toBeUndefined()
    expect(homeLoopsCopied(createDocument('Bare'), [doc.nodes.oven, doc.nodes.sink])).toBeUndefined()
  })
})

describe('a pair of shapes laid with the loop between them', () => {
  it('gives the diagram one loop more under a new id, as the original but for its id and its shapes', () => {
    const doc = kitchen()
    const laid = lay(doc, picked(doc, ['oven', 'sink', 'shelf']))
    const [oven, sink, shelf] = laid.nodeIds
    expect(laid.homeLoopIds).toEqual(['hc4'])
    expect(laid.homeLoopsPast).toBeUndefined()
    expect(homeLoopsOf(doc)).toEqual([STEW, { ...STEW, id: 'hc4', home: oven, end: sink, out: [shelf] }])
  })

  it('leaves the originals their loops, the very objects', () => {
    const doc = kitchen(RINSE)
    lay(doc, picked(doc, ['oven', 'sink', 'shelf']))
    expect(doc.loops?.k1).toBe(STEW)
    expect(doc.loops?.k2).toBe(RINSE)
  })

  it('shares nothing with its original: a bend of the copy that is changed leaves the original as it was', () => {
    const doc = kitchen()
    const laid = lay(doc, picked(doc, ['oven', 'sink']))
    const copy = doc.loops![laid.homeLoopIds![0]]
    copy.outBends![0].by = 99
    expect(STEW.outBends).toEqual([{ at: 0.5, by: 30 }])
  })

  it('brings no loop where one shape of the pair is copied alone, and the diagram keeps its very record', () => {
    const doc = kitchen()
    const stood = doc.loops
    const laid = lay(doc, picked(doc, ['oven', 'shelf', 'fridge']))
    expect(laid.homeLoopIds).toBeUndefined()
    expect(doc.loops).toBe(stood)
  })

  it('no longer passes a shape that was not copied with it', () => {
    const doc = kitchen()
    const laid = lay(doc, picked(doc, ['oven', 'sink']))
    const copy = doc.loops![laid.homeLoopIds![0]]
    expect(copy).toEqual({ ...STEW, id: copy.id, home: laid.nodeIds[0], end: laid.nodeIds[1], out: undefined })
    expect(Object.hasOwn(copy, 'out')).toBe(false)
  })

  it('does not pass the copy of a zone, as no loop passes a zone', () => {
    const doc = kitchen()
    const fragment = picked(doc, ['oven', 'sink', 'floor'])
    fragment.homeLoops = { k1: { ...STEW, out: ['floor'] } }
    const laid = lay(doc, fragment)
    expect(Object.hasOwn(doc.loops![laid.homeLoopIds![0]], 'out')).toBe(false)
  })

  it('brings both loops of a pair that has one each way, after the loops that stand, in their order', () => {
    const doc = kitchen(RINSE, { id: 'k3', home: 'fridge', end: 'oven', color: '#c4a7ff' })
    const laid = lay(doc, picked(doc, ['sink', 'oven']))
    const [sink, oven] = laid.nodeIds
    expect(homeLoopsOf(doc).map((loop) => [loop.id, loop.home, loop.end])).toEqual([
      ['k1', 'oven', 'sink'],
      ['k2', 'sink', 'oven'],
      ['k3', 'fridge', 'oven'],
      ['hc3', oven, sink],
      ['hc4', sink, oven],
    ])
    expect(laid.homeLoopIds).toEqual(['hc3', 'hc4'])
  })

  it('goes into another diagram under a new id, after the loop that stands there under the id of the original', () => {
    const doc = kitchen()
    const pantry = createDocument('Pantry')
    pantry.nodes.jar = createNode({ id: 'jar', layerId: pantry.layers[0].id, label: 'jar' })
    pantry.nodes.lid = createNode({ id: 'lid', layerId: pantry.layers[0].id, x: 300, label: 'lid' })
    const own: HomeLoop = { id: 'k1', home: 'jar', end: 'lid', color: '#8fb4ff' }
    pantry.loops = { k1: own }
    doc.diagrams = { pantry: { id: 'pantry', name: 'Pantry', ...contentOf(pantry) } }
    const into = doc.diagrams.pantry
    const laid = lay(doc, picked(doc, ['oven', 'sink']), into)
    expect(Object.keys(into.loops ?? {})).toEqual(['k1', 'hc3'])
    expect(into.loops?.k1).toBe(own)
    expect(into.loops?.hc3).toMatchObject({ home: laid.nodeIds[0], end: laid.nodeIds[1], outLabel: 'simmer' })
    expect(homeLoopsOf(doc)).toEqual([STEW])
  })

  it('brings none where the fragment says that it brings none, and none where it does not say', () => {
    const doc = kitchen()
    const stood = doc.loops
    const nodes = [doc.nodes.oven, doc.nodes.sink]
    expect(lay(doc, { nodes, edges: [], homeLoops: {} }).homeLoopIds).toBeUndefined()
    expect(lay(doc, { nodes, edges: [] }).homeLoopIds).toBeUndefined()
    expect(doc.loops).toBe(stood)
  })
})

describe('copied loops at the bounds', () => {
  it('a diagram one loop short of its bound takes the first of two and counts the other', () => {
    const doc = withManyHomeLoops(kitchen(RINSE), LIMITS.loops - 3)
    expect(homeLoopsOf(doc)).toHaveLength(LIMITS.loops - 1)
    const laid = lay(doc, picked(doc, ['oven', 'sink']))
    expect(laid.homeLoopIds).toHaveLength(1)
    expect(laid.homeLoopsPast).toBe(1)
    expect(homeLoopsOf(doc)).toHaveLength(LIMITS.loops)
    expect(doc.loops![laid.homeLoopIds![0]].outLabel).toBe('simmer')
  })

  it('a document one loop short of its bound takes the first of two and counts the other', () => {
    const doc = withLoopedDiagrams(kitchen(RINSE), 9, LIMITS.loops)
    doc.diagrams!.rest = { id: 'rest', name: 'rest', ...contentOf(withManyHomeLoops(createDocument('rest'), LIMITS.loopsInAll - 9 * LIMITS.loops - 3)) }
    const inAll = () => [doc, ...Object.values(doc.diagrams ?? {})].reduce((sum, diagram) => sum + homeLoopsOf(diagram).length, 0)
    expect(inAll()).toBe(LIMITS.loopsInAll - 1)
    const laid = lay(doc, picked(doc, ['oven', 'sink']))
    expect(laid.homeLoopIds).toEqual(['hc3'])
    expect(laid.homeLoopsPast).toBe(1)
    expect(inAll()).toBe(LIMITS.loopsInAll)
  })

  it('a full diagram takes none, makes no id for a loop and counts both', () => {
    const doc = withManyHomeLoops(kitchen(RINSE), LIMITS.loops - 2)
    const made: string[] = []
    const laid = layCopies(doc, doc, picked(doc, ['oven', 'sink']), { fallbackLayerId: doc.layers[0].id, inHand: null, id: (prefix) => `${prefix}x${made.push(prefix)}` })
    expect(laid.homeLoopIds).toBeUndefined()
    expect(laid.homeLoopsPast).toBe(2)
    expect(made).toEqual(['n', 'n'])
    expect(homeLoopsOf(doc)).toHaveLength(LIMITS.loops)
  })

  it('says how many were not copied, for one and for more, and nothing where all were', () => {
    expect(homeLoopsNotCopiedSentence(0)).toBe('')
    expect(homeLoopsNotCopiedSentence(1)).toBe('1 loop was not copied: a diagram keeps 2,000 loops at the most, and a document 20,000.')
    expect(homeLoopsNotCopiedSentence(3)).toBe('3 loops were not copied: a diagram keeps 2,000 loops at the most, and a document 20,000.')
  })
})

describe('what a copy with loops costs, by a count', () => {
  /** The record with a counter: `told` each time its loops are listed, which whoever walks or copies them does first. */
  const counted = <T extends object>(record: T, told: () => void): T => new Proxy(record, { ownKeys: (target) => (told(), Reflect.ownKeys(target)) })

  /** How often a copy of `shapes` shapes with `loops` loops among them lists the loops of the taking diagram and those of the fragment. */
  function listings(shapes: number, loops: number): { taking: number; fragment: number; laid: number } {
    const doc = withManyHomeLoops(createDocument('Hall'), loops)
    for (let at = Object.keys(doc.nodes).length; at < shapes; at++) doc.nodes[`t${at}`] = createNode({ id: `t${at}`, layerId: doc.layers[0].id, x: at * 10, z: 900, label: `t${at}` })
    const fragment = picked(doc, Object.keys(doc.nodes))
    const seen = { taking: 0, fragment: 0 }
    doc.loops = counted(doc.loops!, () => seen.taking++)
    fragment.homeLoops = counted(fragment.homeLoops!, () => seen.fragment++)
    const laid = lay(doc, fragment)
    return { ...seen, laid: laid.homeLoopIds?.length ?? 0 }
  }

  it('lists the loops of the taking diagram four times and those of the fragment once, for 2 loops and for 1,000 among 500 shapes', () => {
    expect(listings(500, 1000)).toEqual({ taking: 4, fragment: 1, laid: 1000 })
    expect(listings(500, 2)).toEqual({ taking: 4, fragment: 1, laid: 2 })
  })
})

describe('a fragment that memory holds and no file would', () => {
  /** A word that every object answers, from its code points: never typed. */
  const word = (...points: number[]): string => String.fromCodePoint(...points)
  const PROTO = word(95, 95, 112, 114, 111, 116, 111, 95, 95)
  const CONSTRUCTOR = word(99, 111, 110, 115, 116, 114, 117, 99, 116, 111, 114)
  const TO_STRING = word(116, 111, 83, 116, 114, 105, 110, 103)

  it('lays loops that stand under words of every object under new ids, and none under a key of the prototype', () => {
    const doc = kitchen()
    const nodes = [doc.nodes.oven, doc.nodes.sink, doc.nodes.shelf]
    const homeLoops = Object.fromEntries([
      [PROTO, { id: PROTO, home: 'oven', end: 'sink', color: '#41e0ff' }],
      [CONSTRUCTOR, { id: CONSTRUCTOR, home: 'sink', end: 'shelf', color: '#41e0ff' }],
      [TO_STRING, { id: TO_STRING, home: 'shelf', end: 'oven', color: '#41e0ff' }],
    ])
    const laid = lay(doc, { nodes, edges: [], homeLoops })
    expect(laid.homeLoopIds).toEqual(['hc4', 'hc5', 'hc6'])
    expect(Object.keys(doc.loops ?? {})).toEqual(['k1', 'hc4', 'hc5', 'hc6'])
    expect(Object.getPrototypeOf(doc.loops)).toBe(Object.prototype)
    expect(({} as Record<string, unknown>).home).toBeUndefined()
  })

  it('copies no loop whose home or end is no shape of the fragment, is one shape twice, or is no text, and no second loop of a pair', () => {
    const doc = kitchen()
    const nodes = [doc.nodes.oven, doc.nodes.sink]
    const none = [
      { id: 'a', home: 'oven', end: 'fridge', color: '#41e0ff' },
      { id: 'b', home: PROTO, end: 'sink', color: '#41e0ff' },
      { id: 'c', home: 'oven', end: 'oven', color: '#41e0ff' },
      { id: 'd', home: 7, end: ['sink'], color: '#41e0ff' },
      null,
      'oven',
    ]
    const homeLoops = Object.fromEntries([['first', { id: 'first', home: 'sink', end: 'oven', color: '#41e0ff' }], ['second', { id: 'second', home: 'sink', end: 'oven', color: '#3ddc97' }], ...none.map((loop, at) => [`x${at}`, loop])]) as Record<ID, HomeLoop>
    const laid = lay(doc, { nodes, edges: [], homeLoops })
    expect(laid.homeLoopIds).toEqual(['hc3'])
    expect(laid.homeLoopsPast).toBeUndefined()
    expect(doc.loops?.hc3).toMatchObject({ home: laid.nodeIds[1], end: laid.nodeIds[0], color: '#41e0ff' })
    expect(homeLoopsOf(doc)).toHaveLength(2)
  })
})
