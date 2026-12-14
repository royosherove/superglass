import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'
import { createDocument, createNode } from './defaults'
import { group, pressPicks } from './group'
import type { ArchDocument, ID } from './types'

/** Six shapes on one layer: a, b and c are one group, d and e another, f is in none. */
function drawing(): ArchDocument {
  const doc = createDocument('Test')
  const layerId = doc.layers[0].id
  for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) doc.nodes[id] = createNode({ id, layerId, x: 0, z: 0 })
  group(doc, ['a', 'b', 'c'], 'u1')
  group(doc, ['d', 'e'], 'u2')
  return doc
}

describe('what a press on a shape selects', () => {
  it('a shape in no group: itself, whatever is selected', () => {
    const doc = drawing()
    for (const picked of [[], ['f'], ['a', 'b', 'c'], ['a', 'f'], ['d']]) expect(pressPicks(doc, picked, 'f')).toEqual(['f'])
  })

  it('a shape of a group while nothing is selected: the whole group, the pressed shape last', () => {
    const doc = drawing()
    expect(pressPicks(doc, [], 'b')).toEqual(['a', 'c', 'b'])
    expect(pressPicks(doc, [], 'c')).toEqual(['a', 'b', 'c'])
    expect(pressPicks(doc, [], 'd')).toEqual(['e', 'd'])
  })

  it('a shape of a group while a loose shape or a shape of another group is selected: the whole group', () => {
    const doc = drawing()
    expect(pressPicks(doc, ['f'], 'b')).toEqual(['a', 'c', 'b'])
    expect(pressPicks(doc, ['d'], 'b')).toEqual(['a', 'c', 'b'])
    expect(pressPicks(doc, ['d', 'e'], 'a')).toEqual(['b', 'c', 'a'])
  })

  it('a shape of a group that is selected whole and alone: that one shape', () => {
    const doc = drawing()
    expect(pressPicks(doc, ['a', 'c', 'b'], 'b')).toEqual(['b'])
    expect(pressPicks(doc, ['c', 'b', 'a'], 'a')).toEqual(['a'])
  })

  it('then another shape of that group, while the first is selected alone: that other shape', () => {
    const doc = drawing()
    expect(pressPicks(doc, ['b'], 'c')).toEqual(['c'])
    expect(pressPicks(doc, ['b', 'c'], 'a')).toEqual(['a'])
  })

  it('a shape of a group while the group and a loose shape are selected: the group', () => {
    const doc = drawing()
    expect(pressPicks(doc, ['a', 'b', 'c', 'f'], 'a')).toEqual(['b', 'c', 'a'])
    expect(pressPicks(doc, ['f', 'b'], 'b')).toEqual(['a', 'c', 'b'])
  })

  it('leaves out the shapes of the group that cannot be selected now, and never the pressed shape', () => {
    const doc = drawing()
    const notC = (id: ID) => id !== 'c'
    expect(pressPicks(doc, [], 'a', notC)).toEqual(['b', 'a'])
    expect(pressPicks(doc, ['f'], 'c', notC)).toEqual(['a', 'b', 'c'])
    expect(pressPicks(doc, [], 'a', () => false)).toEqual(['a'])
    // What a press selected of such a group still opens on a click again.
    expect(pressPicks(doc, ['b', 'a'], 'a', notC)).toEqual(['a'])
  })

  it('gives the same list for the same input, and changes nothing that it is handed', () => {
    const doc = drawing()
    const kept = structuredClone(doc)
    const picked = ['f', 'd']
    expect(pressPicks(doc, picked, 'c')).toEqual(pressPicks(doc, picked, 'c'))
    expect(picked).toEqual(['f', 'd'])
    expect(doc).toEqual(kept)
  })
})

describe('who asks what a press selects', () => {
  it('what a press selects is asked by the press, the tap and the right click, and nowhere else outside the model', () => {
    const asks = /\bpressPicks\(/
    const outside = ['src', 'server', 'cli', 'mcp', 'e2e'].flatMap(sourcesOf).filter((file) => !file.startsWith('src/model/'))
    expect(outside.length).toBeGreaterThan(1000)
    expect(outside.filter((file) => asks.test(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')))).toEqual([
      'src/scene/interaction/controller.ts',
      'src/scene/interaction/gestures/move.ts',
      'src/scene/overlay/menuTarget.ts',
    ])
  })
})
