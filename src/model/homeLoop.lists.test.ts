import { describe, expect, it } from 'vitest'
import { homeLoopsOf, patchedHomeLoop, ringOf, trueHomeLoop, whyNoMember, withMember, withoutLostHomeLoops, withoutMember } from './homeLoop'
import type { HomeLoopTrip, LeftMember, LostMember } from './homeLoop'
import { contentOf, subDiagramsOf, trailOf } from './diagrams'
import { ringed, withManyHomeLoops } from './testing/homeLoops'
import type { ArchDocument, HomeLoop, ID, NodeItem, SubDiagram } from './types'
import { LIMITS } from './validate'

/** The shapes that a loop passes between its home and its end: its two lists, `out` and `back`. */

/** The one loop of the document, as every reader is handed it. */
const read = (doc: ArchDocument): HomeLoop => homeLoopsOf(doc)[0]
/** The two lists of a loop; a trip that passes no shape has none. */
const lists = ({ out, back }: HomeLoop) => ({ out, back })
/** What the rule leaves out of the loop of the document, entry by entry. */
function left(doc: ArchDocument): Array<[HomeLoopTrip, number, LostMember]> {
  const told: Array<[HomeLoopTrip, number, LostMember]> = []
  trueHomeLoop(doc.nodes, doc.loops?.h1 as HomeLoop, (...entry) => told.push(entry))
  return told
}
/** The document with what memory may hold in the place of the loop's lists. */
const holding = (out: unknown, back?: unknown): ArchDocument => {
  const doc = ringed()
  doc.loops = { h1: { ...(doc.loops?.h1 as HomeLoop), out, back } as HomeLoop }
  return doc
}

describe('the shapes a loop passes', () => {
  it('six is the most, and the figure stands in one place', () => {
    expect(LIMITS.loopMembers).toBe(6)
  })

  it('a loop that passes none is the very object, with no list of its own', () => {
    const doc = ringed()
    expect(read(doc)).toBe(doc.loops?.h1)
    expect(Object.keys(read(doc))).toEqual(['id', 'home', 'end', 'color'])
    expect(ringOf(read(doc))).toEqual(['a', 'b'])
  })

  it('a loop whose entries all stand is the very object, and its ring is its home, the trip out, its end, the trip back', () => {
    const doc = ringed(['p1', 'p2'], ['p3'])
    expect(read(doc)).toBe(doc.loops?.h1)
    expect(left(doc)).toEqual([])
    expect(ringOf(read(doc))).toEqual(['a', 'p1', 'p2', 'b', 'p3'])
  })

  it('an entry that is no shape of the diagram is left out, and the loop is a copy that keeps the rest in their order', () => {
    const doc = ringed(['p1', 'gone', 'p2'], ['toString'])
    expect(lists(read(doc))).toEqual({ out: ['p1', 'p2'], back: undefined })
    expect(read(doc)).not.toBe(doc.loops?.h1)
    expect(Object.keys(read(doc))).toEqual(['id', 'home', 'end', 'color', 'out'])
    expect(left(doc)).toEqual([['out', 1, 'noShape'], ['back', 0, 'noShape']])
    expect(doc.loops?.h1.out).toEqual(['p1', 'gone', 'p2'])
  })

  it('a zone is left out', () => {
    expect(lists(read(ringed(['z', 'p1'])))).toEqual({ out: ['p1'], back: undefined })
    expect(left(ringed(['z', 'p1']))).toEqual([['out', 0, 'zone']])
  })

  it('a shape on another layer than the home stands, and so do all when the home or the end stands on another layer', () => {
    const across = ringed(['p1'], ['u'])
    expect(left(across)).toEqual([])
    expect(read(across)).toBe(across.loops?.h1)
    for (const moved of ['a', 'b']) {
      const doc = ringed(['p1'], ['p2'])
      doc.nodes[moved] = { ...doc.nodes[moved], layerId: 'l_upper' }
      expect(left(doc)).toEqual([])
      expect(read(doc)).toBe(doc.loops?.h1)
    }
  })

  it('the home and the end are left out', () => {
    expect(left(ringed(['a', 'p1'], ['b']))).toEqual([['out', 0, 'isHome'], ['back', 0, 'isEnd']])
    expect(lists(read(ringed(['a', 'p1'], ['b'])))).toEqual({ out: ['p1'], back: undefined })
  })

  it('a shape that is named twice keeps its first place in the ring', () => {
    const doc = ringed(['p1', 'p2', 'p1'], ['p2', 'p3'])
    expect(lists(read(doc))).toEqual({ out: ['p1', 'p2'], back: ['p3'] })
    expect(left(doc)).toEqual([['out', 2, 'twice'], ['back', 0, 'twice']])
  })

  it('of more than six in both lists together, the first six in the ring\'s order stay', () => {
    const doc = ringed(['p1', 'p2', 'p3', 'p4'], ['p5', 'p6', 'p7', 'p8'])
    expect(lists(read(doc))).toEqual({ out: ['p1', 'p2', 'p3', 'p4'], back: ['p5', 'p6'] })
    expect(left(doc)).toEqual([['back', 2, 'full'], ['back', 3, 'full']])
  })

  it('of one list only its first six entries are read, whatever its length', () => {
    const long = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']
    expect(lists(read(ringed(long)))).toEqual({ out: long.slice(0, 6), back: undefined })
    expect(left(ringed(long))).toEqual([['out', 6, 'full']])
    let asked = 0
    const huge = new Proxy(Array.from({ length: 1_000_000 }, () => 'gone'), { get: (list, key) => (typeof key === 'string' && /^\d+$/.test(key) ? (asked++, list[Number(key)]) : Reflect.get(list, key)) })
    expect(lists(read(holding(huge, huge)))).toEqual({ out: undefined, back: undefined })
    expect(asked).toBe(2 * LIMITS.loopMembers)
  })

  it('a shape may be passed by many loops and be the home or the end of others', () => {
    const doc = ringed(['p1'], ['p2'])
    doc.loops = { ...doc.loops, h2: { ...(doc.loops?.h1 as HomeLoop), id: 'h2', home: 'p1', end: 'p2', out: ['a'], back: ['b'] }, h3: { ...(doc.loops?.h1 as HomeLoop), id: 'h3', home: 'b', end: 'a' } }
    expect(homeLoopsOf(doc)).toEqual(Object.values(doc.loops))
    homeLoopsOf(doc).forEach((loop) => expect(loop).toBe(doc.loops?.[loop.id]))
  })
})

describe('what memory holds in the place of a list or of a shape', () => {
  it.each<[string, unknown]>([
    ['nothing', null],
    ['a text', 'p1'],
    ['a number', 7],
    ['an object with the keys 0 and length', { 0: 'p1', length: 1 }],
    ['an empty list', []],
    ['a list of entries that are no text', [7, null, undefined, {}, ['p1'], true]],
  ])('%s makes no entry and no list, and nothing throws', (_name, held) => {
    const loop = read(holding(held, held))
    expect(Object.keys(loop)).toEqual(['id', 'home', 'end', 'color'])
    expect(ringOf(loop)).toEqual(['a', 'b'])
  })

  it('a list inside a list is no entry, and the text beside it stands', () => {
    expect(lists(read(holding([['p1'], 'p2'])))).toEqual({ out: ['p2'], back: undefined })
  })

  it('a shape that is nothing at all, or that has no layer, makes no entry; a home with no layer leaves none', () => {
    const doc = ringed(['p1', 'p2', 'p3'])
    doc.nodes.p1 = null as unknown as NodeItem
    const { layerId: _none, ...bare } = doc.nodes.p2
    doc.nodes.p2 = bare as NodeItem
    expect(lists(read(doc))).toEqual({ out: ['p3'], back: undefined })
    doc.nodes.a = { ...bare, id: 'a' } as NodeItem
    expect(lists(read(doc))).toEqual({ out: undefined, back: undefined })
    doc.nodes.a = null as unknown as NodeItem
    expect(lists(read(doc))).toEqual({ out: undefined, back: undefined })
  })

  it('a key that says nothing is no list: the loop is handed on as it is held', () => {
    const doc = holding(undefined, undefined)
    expect(read(doc)).toBe(doc.loops?.h1)
  })
})

describe('whether a shape can be put among the shapes a loop passes', () => {
  const why = (doc: ArchDocument, shape: ID) => whyNoMember(doc, read(doc), shape)

  it('a shape of the home\'s layer can, and one that the loop passes already can be put elsewhere', () => {
    const doc = ringed(['p1'])
    expect(why(doc, 'p2')).toBeNull()
    expect(why(doc, 'p1')).toBeNull()
  })

  it('says why not: no shape, a zone, the home, the end; a shape of another layer can', () => {
    const doc = ringed(['p1'])
    expect(why(doc, 'gone')).toEqual({ why: 'noShape' })
    expect(why(doc, 'hasOwnProperty')).toEqual({ why: 'noShape' })
    expect(why(doc, 'z')).toEqual({ why: 'zone' })
    expect(why(doc, 'u')).toBeNull()
    expect(why(doc, 'a')).toEqual({ why: 'isHome' })
    expect(why(doc, 'b')).toEqual({ why: 'isEnd' })
  })

  it('a loop that passes six is full for a seventh, in whichever lists the six stand, and never for one of the six', () => {
    for (const [out, back] of [[['p1', 'p2', 'p3', 'p4', 'p5', 'p6'], []], [[], ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']], [['p1', 'p2', 'p3'], ['p4', 'p5', 'p6']]]) {
      const doc = ringed(out, back)
      expect(why(doc, 'p7')).toEqual({ why: 'full' })
      expect(why(doc, 'p6')).toBeNull()
      // What the shape itself is comes first.
      expect(why(doc, 'z')).toEqual({ why: 'zone' })
    }
    expect(why(ringed(['p1', 'p2', 'p3'], ['p4', 'p5']), 'p7')).toBeNull()
  })
})

describe('a shape put into the ring of a loop', () => {
  const loop = () => read(ringed(['p1', 'p2'], ['p3']))

  it('after the home is the first of the trip out, after the end the first of the trip back', () => {
    expect(lists(withMember(loop(), 'p4', 'a'))).toEqual({ out: ['p4', 'p1', 'p2'], back: ['p3'] })
    expect(lists(withMember(loop(), 'p4', 'b'))).toEqual({ out: ['p1', 'p2'], back: ['p4', 'p3'] })
    expect(lists(withMember(read(ringed()), 'p4', 'b'))).toEqual({ out: undefined, back: ['p4'] })
  })

  it('after a shape of a list is the next of that list', () => {
    expect(lists(withMember(loop(), 'p4', 'p1'))).toEqual({ out: ['p1', 'p4', 'p2'], back: ['p3'] })
    expect(lists(withMember(loop(), 'p4', 'p2'))).toEqual({ out: ['p1', 'p2', 'p4'], back: ['p3'] })
    expect(lists(withMember(loop(), 'p4', 'p3'))).toEqual({ out: ['p1', 'p2'], back: ['p3', 'p4'] })
  })

  it('a shape that the loop passes already is moved there, never held twice, and a list it leaves empty is gone', () => {
    expect(lists(withMember(loop(), 'p1', 'p3'))).toEqual({ out: ['p2'], back: ['p3', 'p1'] })
    expect(lists(withMember(loop(), 'p3', 'a'))).toEqual({ out: ['p3', 'p1', 'p2'], back: undefined })
    expect(Object.keys(withMember(loop(), 'p3', 'a'))).toEqual(['id', 'home', 'end', 'color', 'out'])
  })

  it('hands back the very loop where nothing changes, and changes no loop in place', () => {
    const was = loop()
    expect(withMember(was, 'p4', 'gone')).toBe(was)
    expect(withMember(was, 'p4', 'p4')).toBe(was)
    expect(withMember(was, 'a', 'p1')).toBe(was)
    expect(withMember(was, 'b', 'p1')).toBe(was)
    expect(withMember(was, 'p2', 'p1')).toBe(was)
    expect(withMember(was, 'p1', 'a')).toBe(was)
    expect(withMember(was, 'p4', 'p1')).not.toBe(was)
    expect(lists(was)).toEqual({ out: ['p1', 'p2'], back: ['p3'] })
  })

  it('a seventh is not put, and one of the six can still be moved', () => {
    const full = read(ringed(['p1', 'p2', 'p3'], ['p4', 'p5', 'p6']))
    expect(withMember(full, 'p7', 'a')).toBe(full)
    expect(lists(withMember(full, 'p6', 'a'))).toEqual({ out: ['p6', 'p1', 'p2', 'p3'], back: ['p4', 'p5'] })
  })
})

describe('a shape taken out of the ring of a loop', () => {
  it('leaves the rest in their order, and a list it empties is gone', () => {
    const was = read(ringed(['p1', 'p2'], ['p3']))
    expect(lists(withoutMember(was, 'p1'))).toEqual({ out: ['p2'], back: ['p3'] })
    expect(Object.keys(withoutMember(was, 'p3'))).toEqual(['id', 'home', 'end', 'color', 'out'])
    expect(Object.keys(withoutMember(withoutMember(withoutMember(was, 'p3'), 'p1'), 'p2'))).toEqual(['id', 'home', 'end', 'color'])
    expect(lists(was)).toEqual({ out: ['p1', 'p2'], back: ['p3'] })
  })

  it('the home, the end and a shape of no list are never taken out: the very loop', () => {
    const was = read(ringed(['p1'], ['p2']))
    for (const shape of ['a', 'b', 'p3', 'gone']) expect(withoutMember(was, shape)).toBe(was)
  })
})

describe('a loop that is changed keeps the shapes it passes', () => {
  it('a new colour keeps both lists', () => {
    const doc = ringed(['p1', 'p2'], ['p3'])
    const painted = patchedHomeLoop(doc, 'h1', { color: '#123456' })
    expect(painted).toEqual({ ...read(doc), color: '#123456' })
    expect(Object.keys(painted ?? {})).toEqual(['id', 'home', 'end', 'color', 'out', 'back'])
  })

  it('a patch that changes nothing hands back the very loop with its lists', () => {
    const doc = ringed(['p1'], ['p2'])
    expect(patchedHomeLoop(doc, 'h1', { home: 'a', end: 'b' })).toBe(doc.loops?.h1)
  })

  it('turned round, the two lists change places, each in its order: the ring passes the same shapes at the same places', () => {
    const doc = ringed(['p1', 'p2'], ['p3'])
    const turned = patchedHomeLoop(doc, 'h1', { home: 'b', end: 'a' }) as HomeLoop
    expect(ringOf(read(doc))).toEqual(['a', 'p1', 'p2', 'b', 'p3'])
    expect(ringOf(turned)).toEqual(['b', 'p3', 'a', 'p1', 'p2'])
    expect(lists(turned)).toEqual({ out: ['p3'], back: ['p1', 'p2'] })
    // A trip that passed none hands over no list.
    expect(Object.keys(patchedHomeLoop(ringed(['p1']), 'h1', { home: 'b', end: 'a' }) ?? {})).toEqual(['id', 'home', 'end', 'color', 'back'])
  })

  it('a new end alone keeps the lists, and a shape of a list that becomes the end leaves its list', () => {
    const doc = ringed(['p1', 'p2'], ['p3'])
    expect(lists(patchedHomeLoop(doc, 'h1', { end: 'p4' }) as HomeLoop)).toEqual({ out: ['p1', 'p2'], back: ['p3'] })
    expect(patchedHomeLoop(doc, 'h1', { end: 'p3' })).toEqual({ id: 'h1', home: 'a', end: 'p3', color: read(doc).color, out: ['p1', 'p2'] })
    expect(lists(patchedHomeLoop(doc, 'h1', { home: 'p1' }) as HomeLoop)).toEqual({ out: ['p2'], back: ['p3'] })
  })

  it('a new home or end on another layer keeps every entry, and so does turning round a loop whose two shapes stand on two layers', () => {
    const doc = ringed(['p1'], ['p2'])
    expect(patchedHomeLoop(doc, 'h1', { home: 'u' })).toEqual({ id: 'h1', home: 'u', end: 'b', color: read(doc).color, out: ['p1'], back: ['p2'] })
    expect(patchedHomeLoop(doc, 'h1', { end: 'u' })).toEqual({ id: 'h1', home: 'a', end: 'u', color: read(doc).color, out: ['p1'], back: ['p2'] })
    doc.nodes.b = { ...doc.nodes.b, layerId: 'l_upper' }
    expect(lists(read(doc))).toEqual({ out: ['p1'], back: ['p2'] })
    expect(patchedHomeLoop(doc, 'h1', { home: 'b', end: 'a' })).toEqual({ id: 'h1', home: 'b', end: 'a', color: read(doc).color, out: ['p2'], back: ['p1'] })
  })
})

describe('an edit keeps the lists of a loop true', () => {
  /** The diagram with one of its shapes changed, or without it. */
  const edited = <T extends Pick<ArchDocument, 'nodes'>>(content: T, id: ID, change: Partial<NodeItem> | null): T => {
    const { [id]: was, ...rest } = content.nodes
    return { ...content, nodes: change === null ? rest : { ...rest, [id]: { ...was, ...change } } }
  }

  it('a shape of a list that is deleted leaves the list, and the loop stays with the rest in their order', () => {
    const prev = ringed(['p1', 'p2', 'p3'], ['p4'])
    const next = withoutLostHomeLoops(prev, edited(prev, 'p2', null))
    expect(lists(next.loops?.h1 as HomeLoop)).toEqual({ out: ['p1', 'p3'], back: ['p4'] })
    expect(lists(prev.loops?.h1 as HomeLoop)).toEqual({ out: ['p1', 'p2', 'p3'], back: ['p4'] })
    const bare = withoutLostHomeLoops(next, edited(next, 'p4', null))
    expect(Object.keys(bare.loops?.h1 ?? {})).toEqual(['id', 'home', 'end', 'color', 'out'])
  })

  it('so does one that becomes a zone', () => {
    const prev = ringed(['p1', 'p2'], ['p3'])
    expect(lists(withoutLostHomeLoops(prev, edited(prev, 'p1', { kind: 'zone' })).loops?.h1 as HomeLoop)).toEqual({ out: ['p2'], back: ['p3'] })
  })

  it.each(['p1', 'p3', 'a', 'b'])('a shape of a loop that goes to another layer leaves every list as it is: %s', (moved) => {
    const prev = ringed(['p1', 'p2'], ['p3'])
    const next = edited(prev, moved, { layerId: 'l_upper' })
    expect(withoutLostHomeLoops(prev, next)).toBe(next)
    expect(read(next)).toBe(prev.loops?.h1)
  })

  it.each([
    ['a', 'p1', 'b'],
    ['a', 'b', 'p1'],
    ['p1', 'a', 'b'],
    ['p1', 'b', 'a'],
    ['b', 'a', 'p1'],
    ['b', 'p1', 'a'],
  ])('a loop of three that is carried to another layer shape by shape still passes its shape: %s, %s, %s', (...order) => {
    const start = ringed(['p1'])
    let doc = start
    for (const moved of order) {
      doc = withoutLostHomeLoops(doc, edited(doc, moved, { layerId: 'l_upper' }))
      expect(homeLoopsOf(doc)).toEqual([start.loops?.h1])
      expect(read(doc)).toBe(start.loops?.h1)
    }
  })

  it('whoever asks is told of each shape that an edit took out of a list of a loop that stays: the loop as it was held, the shape, why, and the shape as it stood before; of a loop that went, and of a shape that went to another layer, nothing', () => {
    const prev = ringed(['p1', 'p2'], ['p3'])
    const told: LeftMember[] = []
    const next = withoutLostHomeLoops(prev, edited(edited(prev, 'p2', null), 'p3', { kind: 'zone' }), (entry) => told.push(entry))
    expect(told.map(({ loop, shape, why, was }) => [loop.id, shape, why, was?.id])).toEqual([['h1', 'p2', 'noShape', 'p2'], ['h1', 'p3', 'zone', 'p3']])
    expect(told.map(({ loop, nodes }) => [loop === prev.loops?.h1, nodes === next.nodes])).toEqual([[true, true], [true, true]])
    const none: LeftMember[] = []
    withoutLostHomeLoops(prev, edited(prev, 'a', null), (entry) => none.push(entry))
    withoutLostHomeLoops(prev, edited(prev, 'p1', { layerId: 'l_upper' }), (entry) => none.push(entry))
    expect(none).toEqual([])
  })

  it('a loop whose home or end is deleted goes with its lists', () => {
    const prev = ringed(['p1'], ['p2'])
    expect('loops' in withoutLostHomeLoops(prev, edited(prev, 'a', null))).toBe(false)
    expect('loops' in withoutLostHomeLoops(prev, edited(prev, 'b', null))).toBe(false)
  })

  it('the loops keep their order, and a loop whose entries all stand is the very object', () => {
    const prev = ringed(['p1'], ['p2'])
    const color = read(prev).color
    prev.loops = { ...prev.loops, h2: { id: 'h2', home: 'b', end: 'a', color, out: ['p3'] }, h3: { id: 'h3', home: 'p4', end: 'p1', color } }
    const next = withoutLostHomeLoops(prev, edited(prev, 'p2', null))
    expect(Object.keys(next.loops ?? {})).toEqual(['h1', 'h2', 'h3'])
    expect(lists(next.loops?.h1 as HomeLoop)).toEqual({ out: ['p1'], back: undefined })
    expect(next.loops?.h2).toBe(prev.loops?.h2)
    expect(next.loops?.h3).toBe(prev.loops?.h3)
    // A lost loop and a cut list in one edit.
    const less = withoutLostHomeLoops(prev, edited(prev, 'p1', null))
    expect(Object.keys(less.loops ?? {})).toEqual(['h1', 'h2'])
    expect(lists(less.loops?.h1 as HomeLoop)).toEqual({ out: undefined, back: ['p2'] })
  })

  it('nothing is copied where no entry left', () => {
    const prev = ringed(['p1', 'p2'], ['p3'])
    const moved = edited(prev, 'p1', { position: { x: 40, z: 40 } })
    expect(withoutLostHomeLoops(prev, moved)).toBe(moved)
    const gone = edited(prev, 'p8', null)
    expect(withoutLostHomeLoops(prev, gone)).toBe(gone)
  })

  it('in a closed diagram and in a diagram above the open one too', () => {
    const inside: SubDiagram = { id: 'g', name: 'Inside', ...contentOf(ringed(['p1', 'p2'])) }
    const prev = { ...ringed(), diagrams: { g: inside } }
    const next = withoutLostHomeLoops(prev, { ...prev, diagrams: { g: edited(inside, 'p1', null) } })
    expect(lists(subDiagramsOf(next).g.loops?.h1 as HomeLoop)).toEqual({ out: ['p2'], back: undefined })

    const above = { ...ringed(), openDiagramId: 'g', trail: [{ ...contentOf(ringed(['p1'], ['p2'])), diagramId: null, viaNodeId: 'a' }] }
    const left = withoutLostHomeLoops(above, { ...above, trail: [edited(above.trail[0], 'p2', { kind: 'zone' })] })
    expect(lists(trailOf(left)[0].loops?.h1 as HomeLoop)).toEqual({ out: ['p1'], back: undefined })
  })

  it('what memory holds in a list\'s place and is none is cut in the first edit of its diagram, and nothing throws', () => {
    const prev = ringed()
    const next = { ...prev, loops: { h1: { ...(prev.loops?.h1 as HomeLoop), out: 'p1', back: [null, 'p2'] } as unknown as HomeLoop } }
    expect(withoutLostHomeLoops(prev, next).loops?.h1).toEqual({ ...prev.loops?.h1, back: ['p2'] })
  })
})

describe('an end of a loop that is moved to another shape', () => {
  it('a new home alone keeps the id and the colour with the lists, and a shape of a list that becomes the home leaves its list', () => {
    const doc = ringed(['p1', 'p2'], ['p3'])
    expect(patchedHomeLoop(doc, 'h1', { home: 'p4' })).toEqual({ ...read(doc), home: 'p4' })
    expect(patchedHomeLoop(doc, 'h1', { home: 'p3' })).toEqual({ id: 'h1', home: 'p3', end: 'b', color: read(doc).color, out: ['p1', 'p2'] })
  })

  it('the end named as the new home alone is one shape twice and is refused; a loop the other way round beside it is no bar', () => {
    const doc = ringed(['p1'])
    expect(patchedHomeLoop(doc, 'h1', { home: 'b' })).toBeNull()
    expect(patchedHomeLoop(doc, 'h1', { end: 'a' })).toBeNull()
    doc.loops = { ...doc.loops, h2: { id: 'h2', home: 'p5', end: 'a', color: read(doc).color } }
    expect(patchedHomeLoop(doc, 'h1', { end: 'p5' })).toEqual({ ...read(doc), end: 'p5' })
    expect(patchedHomeLoop(doc, 'h2', { end: 'b' })).toEqual({ id: 'h2', home: 'p5', end: 'b', color: read(doc).color })
  })

  it('at the most loops that a diagram keeps an end of a loop still moves', () => {
    const doc = withManyHomeLoops(ringed(), LIMITS.loops - 1)
    expect(homeLoopsOf(doc)).toHaveLength(LIMITS.loops)
    expect(patchedHomeLoop(doc, 'h1', { end: 'p1' })).toEqual({ ...read(doc), end: 'p1' })
    expect(patchedHomeLoop(doc, 'h1', { home: 'p1' })).toEqual({ ...read(doc), home: 'p1' })
  })
})
