import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'
import { createDocument, createLayer, createNode } from './defaults'
import { contentOf, newSubDiagram } from './diagrams'
import { blocksOf, dropLooseWords, group, groupCopies, groupWordByShape, groupWordsOf, groupsOf, isOneGroup, matesOf, pressPicks, settleGroups, ungroup, whyNoGroup, withMates } from './group'
import type { ArchDocument, DiagramContent, ID, NodeItem } from './types'

/** A shape on a layer that wears this word, or none. */
function shape(id: ID, layerId: ID, word?: ID): NodeItem {
  const made = createNode({ id, layerId, kind: 'box' })
  return word === undefined ? made : { ...made, groupId: word }
}

/** A document with the layers `low` and `high` and these shapes, each written as [id, layer, word?]. */
function drawing(...shapes: Array<[id: ID, layer: 'low' | 'high', word?: ID]>): ArchDocument {
  const doc = createDocument('Groups')
  doc.layers = [createLayer('Low', 0, 'low'), createLayer('High', 1, 'high')]
  doc.groundLayerId = 'low'
  doc.nodes = Object.fromEntries(shapes.map(([id, layer, word]) => [id, shape(id, layer, word)]))
  return doc
}

/** The word that each shape of a diagram wears; null for none. */
const words = (content: Pick<DiagramContent, 'nodes'>): Record<ID, ID | null> =>
  Object.fromEntries(Object.values(content.nodes).map((node) => [node.id, node.groupId ?? null]))

/** Three shapes of one group on the low layer, a loose shape beside them and a second group of two on the high layer. */
const mixed = (): ArchDocument => drawing(['a', 'low', 'u1'], ['b', 'low', 'u1'], ['c', 'low', 'u1'], ['d', 'low'], ['e', 'high', 'u2'], ['f', 'high', 'u2'])

describe('what a group is', () => {
  it('the shapes of one layer that wear the same word, two or more, are a group', () => {
    const doc = drawing(['a', 'low', 'u1'], ['b', 'low'], ['c', 'low', 'u1'])
    expect(groupsOf(doc)).toEqual([['a', 'c']])
    expect(matesOf(doc, 'c')).toEqual(['a', 'c'])
    expect(matesOf(doc, 'b')).toEqual([])
  })

  it('the same word on two layers is two groups where each layer has two shapes', () => {
    const doc = drawing(['a', 'low', 'u1'], ['b', 'high', 'u1'], ['c', 'low', 'u1'], ['d', 'high', 'u1'])
    expect(groupsOf(doc)).toEqual([
      ['a', 'c'],
      ['b', 'd'],
    ])
    expect(matesOf(doc, 'd')).toEqual(['b', 'd'])
  })

  it('two shapes on one layer and a third on another are one group, and the third is in none, with no pass run', () => {
    const doc = drawing(['a', 'low', 'u1'], ['b', 'low', 'u1'], ['c', 'high', 'u1'])
    expect(groupsOf(doc)).toEqual([['a', 'b']])
    expect(matesOf(doc, 'c')).toEqual([])
    expect(words(doc).c).toBe('u1')
  })

  it('a shape that alone wears its word is in no group', () => {
    const doc = drawing(['a', 'low', 'u1'], ['b', 'low', 'u2'])
    expect(groupsOf(doc)).toEqual([])
    expect(matesOf(doc, 'a')).toEqual([])
  })

  it('the same word in two diagrams is a group in each that has two, and none across them', () => {
    const doc = drawing(['a', 'low', 'u1'], ['b', 'low', 'u1'], ['c', 'low', 'u9'])
    const inside = { ...newSubDiagram('Inside', 'g'), ...contentOf(drawing(['p', 'low', 'u1'], ['q', 'low', 'u1'], ['r', 'low', 'u9'])) }
    expect(groupsOf(doc)).toEqual([['a', 'b']])
    expect(groupsOf(inside)).toEqual([['p', 'q']])
    expect(matesOf(inside, 'a')).toEqual([])
    expect(matesOf(doc, 'c')).toEqual([])
  })

  it('a word that every object has a property for is a word like any other', () => {
    const doc = drawing(['a', 'low', 'constructor'], ['b', 'low', 'constructor'], ['c', 'low', '__proto__'], ['d', 'low', '__proto__'], ['e', 'low', 'toString'])
    expect(groupsOf(doc)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ])
  })

  it('an id that is no shape of the diagram is passed over by every door', () => {
    const doc = mixed()
    expect(matesOf(doc, 'gone')).toEqual([])
    expect(matesOf(doc, 'toString')).toEqual([])
    expect(isOneGroup(doc, ['a', 'b', 'c', 'gone'])).toBe(true)
    expect(withMates(doc, ['gone', 'a'])).toEqual(['a', 'b', 'c'])
    expect(pressPicks(doc, ['gone'], 'a')).toEqual(['b', 'c', 'a'])
    expect(pressPicks(doc, [], 'gone')).toEqual([])
    expect(whyNoGroup(doc, ['a', 'gone'])).toBe('few')
    expect(group(doc, ['d', 'gone'], 'u3')).toEqual([])
    expect(ungroup(doc, ['gone', 'constructor'])).toEqual([])
    expect(words(doc)).toEqual(words(mixed()))
  })
})

describe('whether shapes are one group', () => {
  it('they are where they are every shape of exactly one group and no other shape', () => {
    const doc = mixed()
    expect(isOneGroup(doc, ['c', 'a', 'b'])).toBe(true)
    expect(isOneGroup(doc, ['e', 'f'])).toBe(true)
    expect(isOneGroup(doc, ['a', 'b'])).toBe(false)
    expect(isOneGroup(doc, ['a', 'b', 'c', 'd'])).toBe(false)
    expect(isOneGroup(doc, ['a', 'b', 'c', 'e', 'f'])).toBe(false)
    expect(isOneGroup(doc, ['d'])).toBe(false)
    expect(isOneGroup(doc, [])).toBe(false)
  })
})

describe('shapes with their mates', () => {
  it('are the shapes and every shape of the groups they are in, each once', () => {
    const doc = mixed()
    expect(withMates(doc, ['b'])).toEqual(['b', 'a', 'c'])
    expect(withMates(doc, ['d'])).toEqual(['d'])
    expect(withMates(doc, ['d', 'f', 'e'])).toEqual(['d', 'f', 'e'])
    expect(withMates(doc, ['c', 'e', 'c'])).toEqual(['c', 'a', 'b', 'e', 'f'])
  })

  it('of the mates only those that can be picked now come along, and a named shape is not asked', () => {
    const doc = mixed()
    const can = (id: ID) => id !== 'a' && id !== 'b'
    expect(withMates(doc, ['b'], can)).toEqual(['b', 'c'])
    expect(withMates(doc, ['a', 'e'], can)).toEqual(['a', 'c', 'e', 'f'])
  })
})

describe('what a press picks', () => {
  it('with nothing picked, the whole group', () => {
    expect(pressPicks(mixed(), [], 'b')).toEqual(['a', 'c', 'b'])
  })

  it('with the whole group picked, the pressed shape alone', () => {
    expect(pressPicks(mixed(), ['a', 'b', 'c'], 'b')).toEqual(['b'])
  })

  it('with one shape of the group picked alone, the pressed mate alone', () => {
    expect(pressPicks(mixed(), ['b'], 'c')).toEqual(['c'])
  })

  it('with the group and a shape outside it picked, the group', () => {
    expect(pressPicks(mixed(), ['a', 'b', 'c', 'd'], 'b')).toEqual(['a', 'c', 'b'])
    expect(pressPicks(mixed(), ['d'], 'b')).toEqual(['a', 'c', 'b'])
    expect(pressPicks(mixed(), ['e', 'f'], 'b')).toEqual(['a', 'c', 'b'])
  })

  it('a shape in no group, itself', () => {
    expect(pressPicks(mixed(), [], 'd')).toEqual(['d'])
    expect(pressPicks(mixed(), ['a', 'b', 'c'], 'd')).toEqual(['d'])
  })

  it('only the mates that can be picked now, and always the pressed shape', () => {
    const can = (id: ID) => id === 'c'
    expect(pressPicks(mixed(), [], 'b', can)).toEqual(['c', 'b'])
    expect(pressPicks(mixed(), ['d'], 'a', () => false)).toEqual(['a'])
  })
})

describe('why shapes cannot be made a group', () => {
  it("'few' under two shapes", () => {
    expect(whyNoGroup(mixed(), [])).toBe('few')
    expect(whyNoGroup(mixed(), ['a'])).toBe('few')
    expect(whyNoGroup(mixed(), ['d', 'd'])).toBe('few')
  })

  it("'layers' where they stand on two layers or more", () => {
    expect(whyNoGroup(mixed(), ['d', 'e'])).toBe('layers')
    expect(whyNoGroup(mixed(), ['a', 'b', 'c', 'e', 'f'])).toBe('layers')
  })

  it("'already' where they are one whole group and nothing else", () => {
    expect(whyNoGroup(mixed(), ['a', 'b', 'c'])).toBe('already')
  })

  it('null where a group can be made: loose shapes, part of a group, a group and a loose shape', () => {
    expect(whyNoGroup(drawing(['a', 'low'], ['b', 'low']), ['a', 'b'])).toBeNull()
    expect(whyNoGroup(mixed(), ['a', 'b'])).toBeNull()
    expect(whyNoGroup(mixed(), ['a', 'd'])).toBeNull()
    expect(whyNoGroup(mixed(), ['a', 'b', 'c', 'd'])).toBeNull()
  })
})

describe('making and ending a group', () => {
  it('the named shapes wear the word, in place, and are answered', () => {
    const doc = drawing(['a', 'low'], ['b', 'low'], ['c', 'low'])
    expect(group(doc, ['a', 'c'], 'u7')).toEqual(['a', 'c'])
    expect(words(doc)).toEqual({ a: 'u7', b: null, c: 'u7' })
    expect(groupsOf(doc)).toEqual([['a', 'c']])
  })

  it('a named shape of another group brings its whole group along', () => {
    const doc = mixed()
    expect(group(doc, ['d', 'b'], 'u7')).toEqual(['d', 'b', 'a', 'c'])
    expect(words(doc)).toEqual({ a: 'u7', b: 'u7', c: 'u7', d: 'u7', e: 'u2', f: 'u2' })
  })

  it('nothing is written and nothing answered where a reason stands against it', () => {
    const doc = mixed()
    expect(group(doc, ['d'], 'u7')).toEqual([])
    expect(group(doc, ['d', 'e'], 'u7')).toEqual([])
    expect(group(doc, ['a', 'b', 'c'], 'u7')).toEqual([])
    expect(words(doc)).toEqual(words(mixed()))
  })

  it('every group that a named shape is in loses its word, in place, and the freed shapes are answered', () => {
    const doc = mixed()
    expect(ungroup(doc, ['b', 'd'])).toEqual(['a', 'b', 'c'])
    expect(words(doc)).toEqual({ a: null, b: null, c: null, d: null, e: 'u2', f: 'u2' })
    expect(Object.hasOwn(doc.nodes.a, 'groupId')).toBe(false)
    expect(ungroup(doc, ['a', 'f'])).toEqual(['e', 'f'])
    expect(groupsOf(doc)).toEqual([])
  })

  it('a shape that alone wears a word is in no group, and ending its group frees nothing', () => {
    const doc = drawing(['a', 'low', 'u1'], ['b', 'high', 'u1'])
    expect(ungroup(doc, ['a', 'b'])).toEqual([])
    expect(words(doc)).toEqual({ a: 'u1', b: 'u1' })
  })
})

describe('naming many shapes of one group', () => {
  /** Numbers from 0 up to 1 that are the same in every run. */
  function seeded(seed: number): () => number {
    let state = seed
    return () => {
      state = (state + 0x6d2b79f5) | 0
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
    }
  }

  /**
   * The named shapes and their mates as the rule says them, read one shape at a time by `matesOf`: each named
   * shape, and after it the shapes of its group that are named or that `can` takes, each once.
   */
  function oneAtATime(content: Pick<DiagramContent, 'nodes'>, ids: readonly ID[], can: (id: ID) => boolean = () => true): ID[] {
    const named = [...new Set(ids)].filter((id) => Object.hasOwn(content.nodes, id))
    const out = new Set<ID>()
    for (const id of named) {
      out.add(id)
      for (const mate of matesOf(content, id)) if (named.includes(mate) || can(mate)) out.add(mate)
    }
    return [...out]
  }

  /** The shapes of every group that a named shape is in, read one shape at a time by `matesOf`, each once. */
  const freedOneAtATime = (content: Pick<DiagramContent, 'nodes'>, ids: readonly ID[]): ID[] => [...new Set([...new Set(ids)].flatMap((id) => matesOf(content, id)))]

  it('every door answers the shapes, and in the order, that reading one named shape at a time answers: 300 drawings by chance', () => {
    const chance = seeded(2026)
    const upTo = (most: number): number => Math.floor(chance() * most)
    let namedWhole = 0
    for (let round = 0; round < 300; round++) {
      const count = 2 + upTo(14)
      const doc = drawing(
        ...Array.from({ length: count }, (_, i): [ID, 'low' | 'high', ID?] => {
          const layer = chance() < 0.6 ? 'low' : 'high'
          return chance() < 0.3 ? [`n${i}`, layer] : [`n${i}`, layer, `w${upTo(4)}`]
        }),
      )
      const list = Array.from({ length: upTo(2 * count) }, () => (chance() < 0.1 ? 'nobody' : `n${upTo(count)}`))
      const off = new Set(Array.from({ length: 3 }, () => `n${upTo(count)}`))
      const can = (id: ID): boolean => !off.has(id)
      if (groupsOf(doc).some((mates) => mates.every((id) => list.includes(id)))) namedWhole++

      expect(withMates(doc, list)).toEqual(oneAtATime(doc, list))
      expect(withMates(doc, list, can)).toEqual(oneAtATime(doc, list, can))

      const freed = freedOneAtATime(doc, list)
      const ended = structuredClone(doc)
      expect(ungroup(ended, list)).toEqual(freed)
      expect(words(ended)).toEqual({ ...words(doc), ...Object.fromEntries(freed.map((id) => [id, null])) })

      const all = whyNoGroup(doc, list) === null ? oneAtATime(doc, list) : []
      const made = structuredClone(doc)
      expect(group(made, list, 'made')).toEqual(all)
      expect(words(made)).toEqual({ ...words(doc), ...Object.fromEntries(all.map((id) => [id, 'made'])) })
    }
    // In many of the drawings every shape of a group is named.
    expect(namedWhole).toBeGreaterThan(50)
  })
})

describe('the words that a drawing wears', () => {
  it('are every word of a shape, each once, a lone one too', () => {
    expect(groupWordsOf(mixed())).toEqual(['u1', 'u2'])
    expect(groupWordsOf(drawing(['a', 'low', 'u5'], ['b', 'low']))).toEqual(['u5'])
    expect(groupWordsOf(drawing(['a', 'low']))).toEqual([])
  })
})

describe('the word of the group that a shape stands in', () => {
  it('says the word for every shape of a group, and nothing for a shape in none', () => {
    expect([...groupWordByShape(mixed())]).toEqual([['a', 'u1'], ['b', 'u1'], ['c', 'u1'], ['e', 'u2'], ['f', 'u2']])
  })

  it('says nothing for a shape that wears a word alone on its layer', () => {
    expect([...groupWordByShape(drawing(['a', 'low', 'u1'], ['b', 'low', 'u1'], ['c', 'high', 'u1'], ['d', 'low', 'u2']))]).toEqual([['a', 'u1'], ['b', 'u1']])
  })

  it('says the same word for the shapes of two layers that wear it, two or more on each', () => {
    expect([...groupWordByShape(drawing(['a', 'low', 'u1'], ['b', 'high', 'u1'], ['c', 'low', 'u1'], ['d', 'high', 'u1']))].sort()).toEqual([['a', 'u1'], ['b', 'u1'], ['c', 'u1'], ['d', 'u1']])
  })

  it('reads a word that names a property of every object as any other word', () => {
    expect([...groupWordByShape(drawing(['a', 'low', 'constructor'], ['b', 'low', 'constructor']))]).toEqual([['a', 'constructor'], ['b', 'constructor']])
  })
})

describe('the words of copies', () => {
  /** Copies of these shapes, word and all, as a copy by its text is. */
  const copiesOf = (originals: readonly NodeItem[]): NodeItem[] => originals.map((node) => ({ ...structuredClone(node), id: `copy_${node.id}` }))
  /** Hands out w1, w2, … */
  const maker = () => {
    let made = 0
    return () => `w${++made}`
  }

  it('copies that come together out of one group wear one new word, and a copy of a loose shape wears none', () => {
    const originals = Object.values(mixed().nodes).filter((node) => 'abcd'.includes(node.id))
    const copies = copiesOf(originals)
    groupCopies(originals, copies, maker())
    expect(copies.map((copy) => copy.groupId)).toEqual(['w1', 'w1', 'w1', undefined])
    expect(originals.map((node) => node.groupId)).toEqual(['u1', 'u1', 'u1', undefined])
  })

  it('a lone copy of a shape of a group wears no word, and no word is made', () => {
    const originals = [mixed().nodes.b]
    const copies = copiesOf(originals)
    const word = maker()
    groupCopies(originals, copies, word)
    expect(Object.hasOwn(copies[0], 'groupId')).toBe(false)
    expect(word()).toBe('w1')
  })

  it('two groups copied are two new words', () => {
    const originals = Object.values(mixed().nodes)
    const copies = copiesOf(originals)
    groupCopies(originals, copies, maker())
    expect(copies.map((copy) => copy.groupId)).toEqual(['w1', 'w1', 'w1', undefined, 'w2', 'w2'])
  })

  it('the same word on two layers of what is copied is two new words, wherever the copies stand', () => {
    const originals = Object.values(drawing(['a', 'low', 'u1'], ['b', 'low', 'u1'], ['c', 'high', 'u1'], ['d', 'high', 'u1'], ['e', 'high', 'u1']).nodes)
    const copies = copiesOf(originals).map((copy) => ({ ...copy, layerId: 'low' }))
    groupCopies(originals, copies, maker())
    expect(copies.map((copy) => copy.groupId)).toEqual(['w1', 'w1', 'w2', 'w2', 'w2'])
  })
})

describe('the pass that takes off the words that make no group', () => {
  /** The document with one shape changed. */
  const withShape = (doc: ArchDocument, id: ID, patch: Partial<NodeItem>): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], ...patch } } })
  /** The document without one shape. */
  function without(doc: ArchDocument, id: ID): ArchDocument {
    const { [id]: _gone, ...nodes } = doc.nodes
    return { ...doc, nodes }
  }

  it('two shapes on one layer and one on another: the word of the third goes, and the two stay a group', () => {
    const prev = drawing()
    const next = drawing(['a', 'low', 'u1'], ['b', 'low', 'u1'], ['c', 'high', 'u1'])
    const settled = settleGroups(prev, next)
    expect(words(settled)).toEqual({ a: 'u1', b: 'u1', c: null })
    expect(Object.hasOwn(settled.nodes.c, 'groupId')).toBe(false)
    expect(settled.nodes.a).toBe(next.nodes.a)
    expect(words(next).c).toBe('u1')
  })

  it('a shape of a group sent alone to another layer is out, and its word goes', () => {
    const prev = mixed()
    const settled = settleGroups(prev, withShape(prev, 'c', { layerId: 'high' }))
    expect(words(settled)).toEqual({ a: 'u1', b: 'u1', c: null, d: null, e: 'u2', f: 'u2' })
  })

  it('of a group of two, one deleted: the word of the other goes', () => {
    const prev = mixed()
    expect(words(settleGroups(prev, without(prev, 'e')))).toEqual({ a: 'u1', b: 'u1', c: 'u1', d: null, f: null })
  })

  it('tells whoever asks each shape that it takes the word off', () => {
    const prev = mixed()
    const left: ID[] = []
    settleGroups(prev, without(withShape(prev, 'c', { layerId: 'high' }), 'e'), (shape) => left.push(shape.id))
    expect(left.sort()).toEqual(['c', 'f'])
  })

  it('tells of both shapes of a group of two that ends, and of no shape of a group that stays or moved whole', () => {
    const prev = mixed()
    const left: ID[] = []
    const whole = withShape(withShape(withShape(prev, 'a', { layerId: 'high' }), 'b', { layerId: 'high' }), 'c', { layerId: 'high' })
    settleGroups(prev, withShape(whole, 'e', { layerId: 'low' }), (shape) => left.push(shape.id))
    expect(left.sort()).toEqual(['e', 'f'])
  })

  it('tells nothing of a shape that wore its word alone before the edit', () => {
    const prev = drawing(['a', 'low', 'u1'], ['b', 'low', 'u1'], ['c', 'high', 'u1'])
    const left: ID[] = []
    const settled = settleGroups(prev, withShape(prev, 'b', { layerId: 'high', position: { x: 300, z: 0 } }), (shape) => left.push(shape.id))
    expect(groupsOf(settled)).toEqual([['b', 'c']])
    expect(words(settled)).toEqual({ a: null, b: 'u1', c: 'u1' })
    expect(left).toEqual(['a'])
    const loose = drawing(['a', 'low', 'u1'], ['d', 'low'])
    settleGroups(loose, withShape(loose, 'd', { locked: true }), (shape) => left.push(shape.id))
    expect(left).toEqual(['a'])
  })

  it('a whole group sent to another layer arrives a group', () => {
    const prev = drawing(['a', 'low', 'u1'], ['b', 'low', 'u1'], ['c', 'high'])
    const next = withShape(withShape(prev, 'a', { layerId: 'high' }), 'b', { layerId: 'high' })
    expect(settleGroups(prev, next)).toBe(next)
    expect(groupsOf(next)).toEqual([['a', 'b']])
  })

  it('is the very document where nothing is to drop', () => {
    const prev = mixed()
    expect(settleGroups(prev, prev)).toBe(prev)
    const moved = withShape(prev, 'a', { position: { x: 40, z: 40 } })
    expect(settleGroups(prev, moved)).toBe(moved)
    const renamed = { ...prev, name: 'Another name' }
    expect(settleGroups(prev, renamed)).toBe(renamed)
    const bare = drawing(['a', 'low'], ['b', 'low'])
    const gone = without(bare, 'a')
    expect(settleGroups(bare, gone)).toBe(gone)
  })

  it('reads the shapes of a diagram only where they are not the very ones of the document before', () => {
    const prev = drawing(['a', 'low', 'u1'])
    const renamed = { ...prev, name: 'Another name' }
    expect(settleGroups(prev, renamed)).toBe(renamed)
    expect(words(renamed)).toEqual({ a: 'u1' })
  })

  it('settles the diagram inside a shape, the diagram above the open one and the open one', () => {
    const inner = (id: ID) => ({ ...newSubDiagram(id, id), ...contentOf(drawing(['p', 'low', 'u1'], ['q', 'low', 'u1'])) })
    const prev: ArchDocument = { ...drawing(['a', 'low', 'u1'], ['b', 'low', 'u1']), openDiagramId: 'g_open', diagrams: { g_closed: inner('g_closed'), g_open: inner('g_open') } }
    const frame = { ...contentOf(drawing(['m', 'low', 'u1'], ['n', 'low', 'u1'])), diagramId: null, viaNodeId: 'm' }
    prev.trail = [frame]
    const closed = prev.diagrams!.g_closed
    const { p: _p, ...oneLeft } = closed.nodes
    const { m: _m, ...above } = frame.nodes
    const next: ArchDocument = { ...without(prev, 'a'), diagrams: { ...prev.diagrams, g_closed: { ...closed, nodes: oneLeft } }, trail: [{ ...frame, nodes: above }] }
    const settled = settleGroups(prev, next)
    expect(words(settled)).toEqual({ b: null })
    expect(words(settled.diagrams!.g_closed)).toEqual({ q: null })
    expect(words(settled.trail![0])).toEqual({ n: null })
    // The entry of the open diagram is out of date until it is closed, and is passed over.
    expect(settled.diagrams!.g_open).toBe(prev.diagrams!.g_open)
    expect(words(next)).toEqual({ b: 'u1' })
  })

  it('the reader of a file has the words taken off in place and hears how many', () => {
    const doc: ArchDocument = { ...drawing(['a', 'low', 'u1'], ['b', 'low', 'u1'], ['c', 'high', 'u1'], ['d', 'low', 'u2']) }
    doc.diagrams = { g: { ...newSubDiagram('Inside', 'g'), ...contentOf(drawing(['p', 'low', 'u1'], ['q', 'high', 'u1'], ['r', 'low'])) } }
    const { a, c } = doc.nodes
    expect(dropLooseWords(doc)).toBe(4)
    expect(words(doc)).toEqual({ a: 'u1', b: 'u1', c: null, d: null })
    // A shape that keeps its word is the very object; one that loses it is a new object, and no property was taken off the old.
    expect(doc.nodes.a).toBe(a)
    expect(doc.nodes.c).not.toBe(c)
    expect(c.groupId).toBe('u1')
    expect(words(doc.diagrams.g)).toEqual({ p: null, q: null, r: null })
    expect(dropLooseWords(doc)).toBe(0)
  })
})

describe('the word of a group in the sources', () => {
  /**
   * The files that are no test and may type the word, each with the one thing it does there. Everything else
   * asks model/group.ts.
   */
  const TYPES_THE_WORD: Record<string, string> = {
    'src/model/copyNote.ts': 'says of every field of a shape whether a change of it is a change of the copy it is in: of this one, no',
    'src/model/group.ts': 'reads and writes the word: the one place',
    'src/model/types.ts': 'declares the field of a shape',
    'src/model/validate.ts': 'reads the word of a file into its shape, and names the key so that the writer orders it',
  }

  it('is typed by no file of the app but the one that reads it, the type of a shape and the reader of a file', () => {
    const types = /\bgroupId\b/
    const sources = ['src', 'server', 'cli', 'mcp', 'e2e'].flatMap(sourcesOf).filter((file) => !/\.test\.tsx?$|\.spec\.ts$|\/testing\//.test(file))
    expect(sources.length).toBeGreaterThan(1000)
    expect(sources.filter((file) => types.test(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8'))).sort()).toEqual(Object.keys(TYPES_THE_WORD).sort())
  })

  it('the reader of a file types it on three lines: the key of the writer, and the two that read it into a shape', () => {
    const lines = readFileSync(new URL('./validate.ts', import.meta.url), 'utf8')
      .split('\n')
      .filter((line) => /\bgroupId\b/.test(line))
    expect(lines.map((line) => line.trim().replace(/\(\[.*$/, ''))).toEqual(["const groupId = r.optional('groupId', anId)", 'if (groupId !== undefined) node.groupId = groupId', 'const NODE_KEYS = keysOf<NodeItem>()'])
  })
})

describe('the blocks that named shapes make', () => {
  it('a group of which every shape is named is one block, every other named shape is a block of its own, in the order named', () => {
    const doc = mixed()
    expect(blocksOf(doc, ['a', 'b', 'c', 'd']), 'a group and a loose shape').toEqual([['a', 'b', 'c'], ['d']])
    expect(blocksOf(doc, ['d', 'c', 'a', 'b']), 'the loose shape named first').toEqual([['d'], ['c', 'a', 'b']])
    expect(blocksOf(doc, ['e', 'a', 'f', 'b', 'c']), 'two groups').toEqual([['e', 'f'], ['a', 'b', 'c']])
    expect(blocksOf(doc, ['a', 'b', 'c']), 'one whole group').toEqual([['a', 'b', 'c']])
    expect(blocksOf(doc, ['a', 'b', 'c', 'e']), 'a group and one shape of another group').toEqual([['a', 'b', 'c'], ['e']])
  })

  it('some shapes of a group are each a block of their own while another of its shapes can be selected', () => {
    const doc = drawing(['a', 'low', 'u1'], ['b', 'low', 'u1'], ['c', 'low', 'u1'], ['d', 'low', 'u1'])
    expect(blocksOf(doc, ['a', 'b', 'c'])).toEqual([['a'], ['b'], ['c']])
  })

  it('a group is whole without its shapes that cannot be selected, and a named shape is not asked', () => {
    const notC = (id: ID) => id !== 'c'
    expect(blocksOf(mixed(), ['a', 'b'], notC)).toEqual([['a', 'b']])
    expect(blocksOf(mixed(), ['a', 'b'])).toEqual([['a'], ['b']])
    expect(blocksOf(mixed(), ['a', 'b', 'c'], notC)).toEqual([['a', 'b', 'c']])
    expect(blocksOf(mixed(), ['a', 'd'], (id) => id === 'a'), 'the one shape of a group that can be selected is a block of one').toEqual([['a'], ['d']])
  })

  it('passes over an id that is no shape and counts an id that is named twice once', () => {
    expect(blocksOf(mixed(), ['gone', 'd', 'a', 'd', '__proto__', 'b', 'c', 'a'])).toEqual([['d'], ['a', 'b', 'c']])
  })

  it('only a group of which every shape that can be selected is named makes a block of two shapes or more', () => {
    const doc = mixed()
    const several = (ids: ID[], can?: (id: ID) => boolean) => blocksOf(doc, ids, can).filter((block) => block.length > 1)
    expect(several(['a', 'b', 'd', 'e'])).toEqual([])
    expect(several(['d'])).toEqual([])
    expect(several(['e', 'f', 'a'])).toEqual([['e', 'f']])
    expect(several(['a', 'c'], (id) => id !== 'b')).toEqual([['a', 'c']])
  })
})
