import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { bandsOf, barsOf, sankeysOf } from '../model/sankey'
import type { ArchDocument, DiagramContent } from '../model/types'
import { READ_AS_WRITTEN, readAgain } from '../testing/readAgain'
import { applyOps } from './ops'

/**
 * The bands of a Sankey that go into or out of the diagram inside a shape stay bands of a Sankey that looks as
 * theirs did: its unit, its style, its colours, how far it steps down and what it says of its bars. What an
 * operation leaves is held each time to what the drawing's file gives back.
 */

const LOOK = { unit: 'kg', style: 'paper', theme: 'pastel', fall: 30 }
const LINKS = [{ from: 'Orchard', to: 'Press', value: 9 }, { from: 'Press', to: 'Juice', value: 7 }, { from: 'Press', to: 'Peel', value: 2 }]

/** A mill: the shape Shed, and a Sankey with a column and a place by hand of its own. */
const mill = (): ArchDocument =>
  applyOps(createDocument('Mill'), [
    { op: 'addShape', id: 'shed', label: 'Shed', position: { x: -900, z: 0 } },
    { op: 'setSankey', id: 'flows', links: LINKS, ...LOOK },
    { op: 'setSankey', sankey: 'flows', columns: { Peel: 3 }, hand: { Juice: { height: 44 } } },
  ]).doc

const byLabel = (content: DiagramContent, label: string): string => Object.values(content.nodes).find((node) => node.label === label)!.id
const inside = (doc: ArchDocument, shape: string): DiagramContent => doc.diagrams![doc.nodes[shape].explodesTo!]
const whole = ['Orchard', 'Press', 'Juice', 'Peel']

describe('a Sankey whose bars all go inside', () => {
  it('is that Sankey in the diagram inside after a wrap, and the diagram around holds none', () => {
    const doc = mill()
    const was = sankeysOf(doc)[0]
    const wrapped = applyOps(doc, [{ op: 'wrapShapes', shapes: whole, id: 'w', label: 'Mill floor' }]).doc
    expect(sankeysOf(inside(wrapped, 'w'))).toEqual([was])
    expect(bandsOf(inside(wrapped, 'w'), 'flows')).toHaveLength(3)
    expect(wrapped.sankeys).toBeUndefined()
    expect(readAgain(wrapped)).toMatchObject(READ_AS_WRITTEN)
  })

  it('comes back as it was with the Unwrap', () => {
    const doc = mill()
    const back = applyOps(doc, [{ op: 'wrapShapes', shapes: whole, id: 'w' }, { op: 'unwrapShape', shape: 'w' }]).doc
    expect(back.diagrams).toBeUndefined()
    expect(sankeysOf(back)[0]).toMatchObject({ ...LOOK, id: 'flows', columns: { [byLabel(back, 'Peel')]: 3 }, hand: { [byLabel(back, 'Juice')]: { height: 44 } } })
    expect(bandsOf(back, 'flows')).toHaveLength(3)
    expect(readAgain(back)).toMatchObject(READ_AS_WRITTEN)
  })

  it('goes with its bars into the diagram inside a shape that is there', () => {
    const { doc } = applyOps(mill(), [{ op: 'moveInto', shapes: whole, into: 'shed' }])
    expect(sankeysOf(inside(doc, 'shed'))[0]).toMatchObject({ ...LOOK, id: 'flows' })
    expect(doc.sankeys).toBeUndefined()
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })

  it('has an id of its own where the diagram that it goes to has a Sankey of that id, and what it says of its bars goes under their new ids', () => {
    const both = applyOps(mill(), [{ op: 'moveInto', shapes: whole, into: 'shed' }, { op: 'setSankey', id: 'heat', links: LINKS, style: 'outline' }, { op: 'setSankey', sankey: 'heat', columns: { Peel: 2 } }]).doc
    // An operation deals no id twice; two drawings that were put together can say one in two diagrams.
    const start = JSON.parse(JSON.stringify(both).replaceAll('"heat"', '"flows"')) as ArchDocument
    const { doc } = applyOps(start, [{ op: 'moveInto', shapes: whole, into: 'shed' }])
    const held = sankeysOf(inside(doc, 'shed'))
    expect(held.map(({ id, style }) => [id, style])).toEqual([['flows', 'paper'], ['sk1', 'outline']])
    expect(Object.keys(held[1].columns!)).toEqual(barsOf(inside(doc, 'shed'), 'sk1').filter((bar) => bar.label === 'Peel').map((bar) => bar.id))
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })
})

describe('a Sankey of which some bars go inside', () => {
  const some = ['Press', 'Juice', 'Peel']

  it('is a Sankey of the same look in both diagrams, each with what it says of its own bars', () => {
    const { doc } = applyOps(mill(), [{ op: 'wrapShapes', shapes: some, id: 'w' }])
    const [outer, inner] = [sankeysOf(doc)[0], sankeysOf(inside(doc, 'w'))[0]]
    expect(outer).toMatchObject(LOOK)
    expect(inner).toMatchObject(LOOK)
    expect(outer.columns).toBeUndefined()
    expect(Object.values(inner.columns!)).toEqual([3])
    expect([bandsOf(doc, 'flows').length, bandsOf(inside(doc, 'w'), 'flows').length]).toEqual([1, 2])
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })

  it('loses what it said of a bar whose band crosses the edge, and both answers count it', () => {
    const start = applyOps(mill(), [{ op: 'addShape', id: 'tap', label: 'Tap', position: { x: 0, z: 3000 } }]).doc
    const wrapped = applyOps(start, [{ op: 'wrapShapes', shapes: ['Juice', 'Peel', 'Tap'], id: 'w' }])
    expect(wrapped.results[0].say).toContain('2 columns or places by hand of bars are gone: a shape that is no bar of the Sankey any more keeps none.')
    const { doc, results } = applyOps(wrapped.doc, [{ op: 'unwrapShape', shape: 'w' }])
    expect(results[0].say).not.toContain('gone')
    expect(sankeysOf(doc)[0].columns).toBeUndefined()
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })

  it('is one Sankey again after the Unwrap', () => {
    const doc = applyOps(mill(), [{ op: 'wrapShapes', shapes: some, id: 'w' }, { op: 'unwrapShape', shape: 'w' }]).doc
    expect(sankeysOf(doc)).toHaveLength(1)
    expect(sankeysOf(doc)[0]).toMatchObject({ ...LOOK, columns: { [byLabel(doc, 'Peel')]: 3 }, hand: { [byLabel(doc, 'Juice')]: { height: 44 } } })
    expect(bandsOf(doc, 'flows')).toHaveLength(3)
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })
})

describe('a Sankey of two lines that do not touch', () => {
  const lines = (): ArchDocument =>
    applyOps(createDocument('Energy'), [
      { op: 'setSankey', id: 'flows', links: [{ from: 'Coal', to: 'Plant', value: 9 }, { from: 'Sun', to: 'Roof', value: 4 }, { from: 'Roof', to: 'House', value: 4 }], ...LOOK },
      { op: 'setSankey', sankey: 'flows', columns: { House: 3 }, hand: { Roof: { height: 44 } } },
    ]).doc

  it('is two after one line was wrapped and is unwrapped, and the answer says so: nothing is lost of either', () => {
    const wrapped = applyOps(lines(), [{ op: 'wrapShapes', shapes: ['Sun', 'Roof', 'House'], id: 'w' }]).doc
    expect(bandsOf(wrapped, 'flows')).toHaveLength(1)
    const { doc, results } = applyOps(wrapped, [{ op: 'unwrapShape', shape: 'w' }])
    expect(results[0].say).toContain('The Sankey that came with them is sk1 here, beside flows: no two of them are one Sankey.')
    expect(results[0].say).not.toMatch(/gone|plain/)
    expect(sankeysOf(doc)).toHaveLength(2)
    expect(sankeysOf(doc)[1]).toMatchObject({ ...LOOK, id: 'sk1', columns: { [byLabel(doc, 'House')]: 3 }, hand: { [byLabel(doc, 'Roof')]: { height: 44 } } })
    expect([bandsOf(doc, 'flows').length, bandsOf(doc, 'sk1').length]).toEqual([1, 2])
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })
})

it('a band that would join two Sankeys is a plain connector at once, and the answer counts it', () => {
  const two = applyOps(mill(), [{ op: 'setSankey', id: 'heat', links: [{ from: 'Boiler', to: 'Pipe', value: 5 }] }]).doc
  const { doc, results } = applyOps(two, [{ op: 'wrapShapes', shapes: ['Press', 'Pipe'], id: 'w' }])
  expect(results[0].say).toContain('1 band of a Sankey is a plain connector now: a shape is a bar of one Sankey, and a diagram keeps 200 at the most.')
  expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
})
