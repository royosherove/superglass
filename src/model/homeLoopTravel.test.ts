import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from './defaults'
import { homeLoopsOf } from './homeLoop'
import { carryHomeLoops, homeLoopsAt, homeLoopsLetGoSentence, homeLoopsTravel, homeLoopsUnwrappedSentence } from './homeLoopTravel'
import type { ArchDocument, DiagramContent, HomeLoop, ID } from './types'
import { LIMITS } from './validate'

type Held = Pick<DiagramContent, 'nodes' | 'loops'>

/** A harbour: five shapes in a row on one layer, and no loop yet. */
function harbour(ids: ID[] = ['quay', 'crane', 'depot', 'gate', 'tug']): ArchDocument {
  const doc = createDocument('Harbour')
  ids.forEach((id, at) => {
    doc.nodes[id] = createNode({ id, concept: 'step', label: id, layerId: doc.groundLayerId, x: at * 300, z: 0, theme: 'classic' })
  })
  return doc
}

/** The loop of the crane: everything a loop can hold, so that a move that drops a part of it shows. */
const LIFT: HomeLoop = { id: 'lift', home: 'quay', end: 'crane', color: '#ff9d5c', out: ['depot'], wide: 0.4, outBends: [{ at: 0.5, by: 0.3 }], outLabel: 'lift', backLabel: 'lower', hidden: 'back' }

const withLoops = (doc: ArchDocument, ...loops: HomeLoop[]): ArchDocument => {
  doc.loops = Object.fromEntries(loops.map((loop) => [loop.id, loop]))
  return doc
}

/** The shapes go under the ids they have. */
const same = (...ids: ID[]): Map<ID, ID> => new Map(ids.map((id) => [id, id]))

/** Moves these shapes of `giving` into `taking` as a wrap or an unwrap does, then their loops by the one rule. */
function moved(giving: Held, taking: Held, shapes: ReadonlyMap<ID, ID>, make?: () => ID) {
  const travel = homeLoopsTravel(giving, taking, shapes, make)
  for (const [from, id] of shapes) {
    taking.nodes[id] = { ...giving.nodes[from], id }
    delete giving.nodes[from]
  }
  carryHomeLoops(giving, taking, shapes, travel)
  return travel
}

const empty = (): Held => ({ nodes: {} })

describe('the loops of a diagram when shapes of it go into another diagram', () => {
  it('a loop goes whole and under its id with its home, its end and the shape that it passes', () => {
    const doc = withLoops(harbour(), LIFT)
    const taking = empty()
    const travel = moved(doc, taking, same('quay', 'crane', 'depot'))
    expect(travel).toEqual({ go: [{ from: 'lift', id: 'lift' }], split: [], full: [] })
    expect(taking.loops).toEqual({ lift: LIFT })
    expect(doc.loops).toBeUndefined()
  })

  it('a shape that it passed and that did not come leaves its list, and the loop keeps the rest', () => {
    const doc = withLoops(harbour(), { ...LIFT, back: ['gate'] })
    const taking = empty()
    moved(doc, taking, same('quay', 'crane', 'gate'))
    const { out: _out, ...rest } = LIFT
    expect(taking.loops).toEqual({ lift: { ...rest, back: ['gate'] } })
  })

  it('a loop of which one shape goes is let go, whichever of the two', () => {
    const doc = withLoops(harbour(), LIFT, { id: 'tow', home: 'tug', end: 'gate', color: '#41e0ff' })
    const taking = empty()
    expect(moved(doc, taking, same('crane', 'tug'))).toEqual({ go: [], split: ['lift', 'tow'], full: [] })
    expect(taking.loops).toBeUndefined()
    expect(doc.loops).toBeUndefined()
  })

  it('a loop of which neither shape goes is not touched and keeps its place', () => {
    const tow: HomeLoop = { id: 'tow', home: 'tug', end: 'gate', color: '#41e0ff' }
    const doc = withLoops(harbour(), tow, LIFT)
    const stood = doc.loops?.tow
    expect(moved(doc, empty(), same('quay', 'crane', 'depot')).go).toHaveLength(1)
    expect(Object.keys(doc.loops ?? {})).toEqual(['tow'])
    expect(doc.loops?.tow).toBe(stood)
  })

  it('the loops that come stand after the loops that are there, in the order they had', () => {
    const doc = withLoops(harbour(), { id: 'b', home: 'quay', end: 'crane', color: '#41e0ff' }, { id: 'a', home: 'crane', end: 'quay', color: '#3ddc97' })
    const taking = withLoops(harbour(['pier', 'buoy']), { id: 'z', home: 'pier', end: 'buoy', color: '#c4a7ff' })
    moved(doc, taking, same('quay', 'crane'))
    expect(Object.keys(taking.loops ?? {})).toEqual(['z', 'b', 'a'])
  })

  it('a loop takes a new id where the taking diagram has its id, and follows the new ids of its shapes', () => {
    const doc = withLoops(harbour(), LIFT)
    const taking = withLoops(harbour(['quay', 'buoy']), { id: 'lift', home: 'quay', end: 'buoy', color: '#c4a7ff' })
    const made = ['lift', 'h_new']
    const travel = moved(doc, taking, new Map([['quay', 'q2'], ['crane', 'crane'], ['depot', 'd2']]), () => made.shift() as ID)
    expect(travel.go).toEqual([{ from: 'lift', id: 'h_new' }])
    expect(taking.loops?.h_new).toEqual({ ...LIFT, id: 'h_new', home: 'q2', out: ['d2'] })
    expect(homeLoopsOf(taking).map((loop) => loop.id)).toEqual(['lift', 'h_new'])
  })

  it('a shape of the taking diagram that bears the id of a shape that did not come is not passed', () => {
    const doc = withLoops(harbour(), LIFT)
    const taking = harbour(['depot'])
    moved(doc, taking, same('quay', 'crane'))
    expect(taking.loops?.lift.out).toBeUndefined()
  })

  it('past what a file keeps of one diagram the first are kept and the rest are let go, never kept', () => {
    const doc = withLoops(harbour(), { id: 'one', home: 'quay', end: 'crane', color: '#41e0ff' }, { id: 'two', home: 'crane', end: 'quay', color: '#3ddc97' })
    const taking = harbour(['pier', 'buoy'])
    for (let at = 0; at < LIMITS.loops - 1; at++) {
      taking.nodes[`s${at}`] = { ...taking.nodes.pier, id: `s${at}` }
      taking.loops = { ...taking.loops, [`m${at}`]: { id: `m${at}`, home: `s${at}`, end: 'buoy', color: '#41e0ff' } }
    }
    expect(moved(doc, taking, same('quay', 'crane'))).toEqual({ go: [{ from: 'one', id: 'one' }], split: [], full: ['two'] })
    expect(homeLoopsOf(taking)).toHaveLength(LIMITS.loops)
    expect(doc.loops).toBeUndefined()
  })

  it('a loop that the rules of a loop refuse in the taking diagram is let go, never laid there', () => {
    const twice: HomeLoop = { id: 'twice', home: 'quay', end: 'crane', color: '#41e0ff' }
    const doc = withLoops(harbour(), { ...twice, id: 'first' }, twice)
    const taking = empty()
    expect(moved(doc, taking, same('quay', 'crane'))).toEqual({ go: [{ from: 'first', id: 'first' }], split: ['twice'], full: [] })
    expect(Object.keys(taking.loops ?? {})).toEqual(['first'])
  })
})

describe('what memory may hold in the place of a loop, a shape or a list', () => {
  /** Ids that an object answers without having them: written by their code points. */
  const PROTO = String.fromCodePoint(95, 95, 112, 114, 111, 116, 111, 95, 95)
  const INHERITED = [PROTO, 'constructor', 'toString']

  it('shapes and loops under ids that every object answers go as own entries, and no prototype is touched', () => {
    const doc = harbour()
    // Laid as the reader of a file lays them: as entries of their own, whatever the id.
    doc.nodes = Object.fromEntries(INHERITED.map((id) => [id, { ...doc.nodes.quay, id }]))
    doc.loops = Object.fromEntries([[PROTO, { id: PROTO, home: PROTO, end: 'constructor', color: '#41e0ff', out: ['toString'] }], ['constructor', { id: 'constructor', home: 'constructor', end: 'toString', color: '#3ddc97' }], ['toString', { id: 'toString', home: 'toString', end: PROTO, color: '#c4a7ff' }]])
    const taking: Held = { nodes: {} }
    const shapes = same(...INHERITED)
    const travel = homeLoopsTravel(doc, taking, shapes)
    taking.nodes = Object.fromEntries(INHERITED.map((id) => [id, doc.nodes[id]]))
    doc.nodes = {}
    carryHomeLoops(doc, taking, shapes, travel)
    expect(travel.go.map((one) => one.id)).toEqual(INHERITED)
    expect(INHERITED.every((id) => Object.hasOwn(taking.loops ?? {}, id))).toBe(true)
    expect(Object.getPrototypeOf(taking.loops)).toBe(Object.prototype)
    expect(homeLoopsOf(taking).map((loop) => loop.out)).toEqual([['toString'], undefined, undefined])
    expect(({} as Record<string, unknown>).home).toBeUndefined()
  })

  it('an id that no shape goes under and that an object answers is no shape that goes', () => {
    const doc = withLoops(harbour(['quay', 'constructor']), { id: 'odd', home: 'quay', end: 'constructor', color: '#41e0ff' })
    expect(homeLoopsTravel(doc, null, same('quay'))).toEqual({ go: [], split: ['odd'], full: [] })
  })

  it('a null, a number and a text in the place of a loop are passed over and nothing throws', () => {
    const doc = withLoops(harbour(), LIFT)
    doc.loops = { nothing: null, seven: 7, said: 'loop', ...doc.loops } as unknown as Record<ID, HomeLoop>
    const taking = empty()
    expect(moved(doc, taking, same('quay', 'crane', 'depot'))).toEqual({ go: [{ from: 'lift', id: 'lift' }], split: [], full: [] })
    expect(Object.keys(taking.loops ?? {})).toEqual(['lift'])
    expect(Object.keys(doc.loops ?? {})).toEqual(['nothing', 'seven', 'said'])
  })

  it('of a list of ten thousand entries no more is read than a loop may pass', () => {
    const long = Array.from({ length: 10_000 }, (_, at) => `none${at}`)
    long[2] = 'depot'
    const doc = withLoops(harbour(), { ...LIFT, out: long, back: 'gate' as unknown as ID[] })
    const taking = empty()
    moved(doc, taking, same('quay', 'crane', 'depot', 'gate'))
    expect(taking.loops?.lift.out).toEqual(['depot'])
    expect(taking.loops?.lift.back).toBeUndefined()
  })

  it('a plan that names a loop that is gone since moves nothing and does not throw', () => {
    const doc = withLoops(harbour(), LIFT)
    const taking = empty()
    const shapes = same('quay', 'crane')
    const travel = homeLoopsTravel(doc, taking, shapes)
    delete doc.loops
    expect(() => carryHomeLoops(doc, taking, shapes, travel)).not.toThrow()
    expect(taking.loops).toBeUndefined()
  })
})

describe('the loops at one shape', () => {
  it('are those that leave it or end at it, never one that passes it', () => {
    const doc = withLoops(harbour(), LIFT, { id: 'tow', home: 'tug', end: 'quay', color: '#41e0ff' }, { id: 'far', home: 'gate', end: 'tug', color: '#3ddc97' })
    expect(homeLoopsAt(doc, 'quay')).toEqual(['lift', 'tow'])
    expect(homeLoopsAt(doc, 'depot')).toEqual([])
  })
})

describe('what is said of loops that were let go', () => {
  it('nothing where none was', () => {
    expect(homeLoopsLetGoSentence({ split: [], full: [] })).toBe('')
    expect(homeLoopsUnwrappedSentence({ homeLoops: { split: [], full: [] }, homeLoopsAtShape: [] })).toBe('')
  })

  it('one loop and several, to the letter', () => {
    expect(homeLoopsLetGoSentence({ split: ['a'], full: [] })).toBe('1 loop was let go: its two shapes are no longer in one diagram.')
    expect(homeLoopsLetGoSentence({ split: ['a', 'b', 'c'], full: [] })).toBe('3 loops were let go: their two shapes are no longer in one diagram.')
  })

  it('a loop that found no room is said with the bound, apart from a loop that was split', () => {
    expect(homeLoopsLetGoSentence({ split: [], full: ['a'] })).toBe('1 loop was let go: a diagram keeps 2,000 loops at the most.')
    expect(homeLoopsLetGoSentence({ split: ['a'], full: ['b', 'c'] })).toBe('1 loop was let go: its two shapes are no longer in one diagram. 2 loops were let go: a diagram keeps 2,000 loops at the most.')
  })

  it('the loops at a shape that was unwrapped, after those that found no room', () => {
    expect(homeLoopsUnwrappedSentence({ homeLoops: { split: [], full: [] }, homeLoopsAtShape: ['a'] })).toBe('1 loop of the unwrapped shape went with it.')
    expect(homeLoopsUnwrappedSentence({ homeLoops: { split: [], full: [] }, homeLoopsAtShape: ['a', 'b', 'c'] })).toBe('3 loops of the unwrapped shape went with it.')
    expect(homeLoopsUnwrappedSentence({ homeLoops: { split: [], full: ['z'] }, homeLoopsAtShape: ['a'] })).toBe('1 loop was let go: a diagram keeps 2,000 loops at the most. 1 loop of the unwrapped shape went with it.')
  })
})
