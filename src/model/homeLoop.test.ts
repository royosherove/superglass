import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { readFactory } from '../factory/engine'
import { sourcesOf } from '../testing/imports'
import { createDocument, createEdge, createNode } from './defaults'
import { contentOf } from './diagrams'
import { HOME_LOOP_COLORS, homeLoopsOf, nextHomeLoopColor, putHomeLoop, tallyHomeLoops, whyNoHomeLoop } from './homeLoop'
import type { ArchDocument, HomeLoop } from './types'

/** Three shapes in a row, a to b to c by connectors, and no loop. */
function row(): ArchDocument {
  const doc = createDocument('Row')
  for (const [id, x] of [['a', 0], ['b', 300], ['c', 600]] as const) doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x, z: 0, label: id })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c' })
  return doc
}

const loop = (id: string, home: string, end: string, color = HOME_LOOP_COLORS[0]): HomeLoop => ({ id, home, end, color })

describe('the loops of a diagram', () => {
  it('are none where the diagram says none, and come in the order they were made', () => {
    const doc = row()
    expect(homeLoopsOf(doc)).toEqual([])
    expect(homeLoopsOf({ ...doc, loops: undefined })).toEqual([])
    putHomeLoop(doc, loop('h2', 'a', 'c'))
    putHomeLoop(doc, loop('h1', 'a', 'b'))
    expect(homeLoopsOf(doc).map((one) => one.id)).toEqual(['h2', 'h1'])
  })

  it('leave out a loop whose home or end is no shape of the diagram', () => {
    const doc = row()
    putHomeLoop(doc, loop('h1', 'a', 'b'))
    putHomeLoop(doc, loop('h2', 'a', 'gone'))
    putHomeLoop(doc, loop('h3', 'gone', 'c'))
    expect(homeLoopsOf(doc).map((one) => one.id)).toEqual(['h1'])
  })

  it('leave out what memory holds in a loop\'s place and is none: nothing at all, a home that is no text', () => {
    const doc = row()
    doc.nodes.undefined = { ...doc.nodes.a, id: 'undefined' }
    putHomeLoop(doc, loop('h1', 'a', 'b'))
    const none = { h0: null, ...doc.loops, h2: { id: 'h2', end: 'b', color: HOME_LOOP_COLORS[0] } } as unknown as ArchDocument['loops']
    expect(homeLoopsOf({ ...doc, loops: none }).map((one) => one.id)).toEqual(['h1'])
  })

  it('go with the content of their diagram, also when it has none', () => {
    const doc = row()
    putHomeLoop(doc, loop('h1', 'a', 'b'))
    const { loops: _none, ...bare } = row()
    // Laid over a diagram with a loop, the content of one without takes the loop away.
    expect(homeLoopsOf({ ...doc, ...contentOf(bare) })).toEqual([])
    expect(homeLoopsOf({ ...bare, ...contentOf(doc) })).toEqual([loop('h1', 'a', 'b')])
  })

  it('make the same run graph as the drawing without them', () => {
    const without = row()
    const withLoops = row()
    putHomeLoop(withLoops, loop('h1', 'c', 'a'))
    putHomeLoop(withLoops, loop('h2', 'a', 'c'))
    expect(readFactory(withLoops)).toEqual(readFactory(without))
    expect(Object.keys(withLoops.edges)).toEqual(Object.keys(without.edges))
  })
})

describe('the rules of a loop', () => {
  const doc = row()
  putHomeLoop(doc, loop('h1', 'a', 'b'))

  it('its home and its end are shapes of the diagram', () => {
    expect(whyNoHomeLoop(doc, 'gone', 'b')).toEqual({ why: 'noHome' })
    expect(whyNoHomeLoop(doc, 'a', 'gone')).toEqual({ why: 'noEnd' })
    expect(whyNoHomeLoop(doc, 'toString', 'b')).toEqual({ why: 'noHome' })
  })

  it('they are two shapes', () => {
    expect(whyNoHomeLoop(doc, 'a', 'a')).toEqual({ why: 'same' })
  })

  it('one loop runs from a home to an end; the loop back the other way is another loop', () => {
    expect(whyNoHomeLoop(doc, 'a', 'b')).toEqual({ why: 'taken', by: 'h1' })
    expect(whyNoHomeLoop(doc, 'b', 'a')).toBeNull()
    expect(whyNoHomeLoop(doc, 'a', 'c')).toBeNull()
  })
})

describe('the colour of a new loop', () => {
  it('is the first of the six that no loop at the shape wears, whichever end of the loop the shape is', () => {
    const doc = row()
    expect(nextHomeLoopColor(doc, 'a')).toBe(HOME_LOOP_COLORS[0])
    putHomeLoop(doc, loop('h1', 'a', 'b', HOME_LOOP_COLORS[0]))
    putHomeLoop(doc, loop('h2', 'c', 'a', HOME_LOOP_COLORS[2].toUpperCase()))
    expect(nextHomeLoopColor(doc, 'a')).toBe(HOME_LOOP_COLORS[1])
    expect(nextHomeLoopColor(doc, 'b')).toBe(HOME_LOOP_COLORS[1])
    expect(nextHomeLoopColor(doc, 'c')).toBe(HOME_LOOP_COLORS[0])
  })

  it('goes round again once all six are worn', () => {
    const doc = row()
    HOME_LOOP_COLORS.forEach((color, at) => putHomeLoop(doc, loop(`h${at}`, at % 2 === 0 ? 'a' : 'b', at % 2 === 0 ? 'b' : 'a', color)))
    putHomeLoop(doc, loop('h6', 'a', 'c', HOME_LOOP_COLORS[0]))
    expect(nextHomeLoopColor(doc, 'a')).toBe(HOME_LOOP_COLORS[7 % HOME_LOOP_COLORS.length])
  })
})

describe('a tally of the loops of a diagram', () => {
  it('answers for a loop it is told of as the diagram does once the loop is in it', () => {
    const doc = row()
    const tally = tallyHomeLoops(doc)
    expect(tally.whyNot('a', 'b')).toBeNull()
    const added = loop('h1', 'a', 'b')
    tally.add(added)
    putHomeLoop(doc, added)
    expect(tally.whyNot('a', 'b')).toEqual({ why: 'taken', by: 'h1' })
    expect(tally.whyNot('a', 'b')).toEqual(whyNoHomeLoop(doc, 'a', 'b'))
    for (const shape of ['a', 'b', 'c']) expect(tally.nextColor(shape)).toBe(nextHomeLoopColor(doc, shape))
  })

  it('of two loops of one pair in memory names the first, and counts a loop from a shape to itself once', () => {
    const doc = row()
    putHomeLoop(doc, loop('h1', 'a', 'b'))
    putHomeLoop(doc, loop('h2', 'a', 'b'))
    expect(whyNoHomeLoop(doc, 'a', 'b')).toEqual({ why: 'taken', by: 'h1' })
    const itself = row()
    for (let at = 0; at < 7; at++) putHomeLoop(itself, loop(`h${at}`, 'c', 'c', HOME_LOOP_COLORS[at % HOME_LOOP_COLORS.length]))
    expect(nextHomeLoopColor(itself, 'c')).toBe(HOME_LOOP_COLORS[7 % HOME_LOOP_COLORS.length])
  })
})

describe('the key of the file', () => {
  it('is read as a property only in src/model and in the fixtures of tests: everything else asks model/homeLoop.ts', () => {
    const reads = /\.loops\b|\[['"]loops['"]\]/
    const outside = ['src', 'server', 'cli', 'mcp', 'e2e'].flatMap(sourcesOf).filter((file) => !file.startsWith('src/model/') && !file.includes('/testing/'))
    expect(outside.length).toBeGreaterThan(1000)
    expect(outside.filter((file) => reads.test(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')))).toEqual([])
  })
})
