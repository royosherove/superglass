import { describe, expect, it } from 'vitest'
import { sankeyLaid } from '../geometry/sankeyLaid'
import { withSankeysSettled } from '../geometry/sankeySettle'
import { createDocument } from '../model/defaults'
import { sankeyOf } from '../model/sankey'
import { budget, withSankeyOf } from '../model/testing/sankeys'
import type { ArchDocument, Vec2 } from '../model/types'
import { OpError } from './fields'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MUCH_ARRANGING } from './ops'
import { removedBySankeySentence } from './sankeySaid'
import { refusal } from './testing/refusal'

/**
 * A bar of a Sankey by hand, through the operations: `hand` of `setSankey` says how far a bar stands from where
 * its Sankey lays it and how tall it is, `updateShape` puts one bar at a place or makes bars a height, and
 * what the Sankey lays of a bar goes back. The budget has Salary and Other in its first column, Budget in its
 * second, and Rent, Food, Travel, Savings, Fun and Spending, from the top, in its third.
 */

/** The budget with every bar where its Sankey lays it. */
const settled = (): ArchDocument => withSankeysSettled(undefined, budget())

const change = (doc: ArchDocument, fields: object) => applyOps(doc, [{ op: 'setSankey', sankey: 'sk1', ...fields }])
const update = (doc: ArchDocument, fields: object) => applyOps(doc, [{ op: 'updateShape', ...fields }])
const placeOf = (doc: ArchDocument, bar: string): Vec2 => ({ ...doc.nodes[bar].position })
const by = (place: Vec2, x: number, z: number): Vec2 => ({ x: place.x + x, z: place.z + z })
const handOf = (doc: ArchDocument) => sankeyOf(doc, 'sk1')!.hand

/** The bars of the third column from the top, as they are laid. */
function thirdColumn(doc: ArchDocument): string[] {
  const laid = sankeyLaid(doc, 'sk1')!
  const laidZ = (bar: string): number => laid.hand.get(bar)?.laid.z ?? laid.layout.bars.get(bar)!.z
  return [...laid.layout.bars].filter(([, place]) => place.column === 2).map(([bar]) => bar).sort((one, other) => laidZ(one) - laidZ(other))
}

describe('setSankey says where a bar stands by hand', () => {
  it('lays an entry on a bar by its label: the bar stands that far from its laid place and is that tall', () => {
    const start = settled()
    const { doc, results } = change(start, { hand: { Rent: { x: 40, z: 30, height: 60 } } })
    expect(handOf(doc)).toEqual({ Rent: { x: 40, z: 30, height: 60 } })
    expect(doc.nodes.Rent.position).toEqual(by(placeOf(start, 'Rent'), 40, 30))
    expect(doc.nodes.Rent.size.height).toBe(60)
    expect(doc.nodes.Food.position).toEqual(start.nodes.Food.position)
    expect(results[0].say).toBe('Changed the Sankey sk1: 1 bar set by hand.')
  })

  it('lays an entry whole: what it leaves out, the Sankey says again', () => {
    const tall = change(settled(), { hand: { Rent: { x: 40, height: 60 } } }).doc
    const { doc, results } = change(tall, { hand: { Rent: { z: -30 } } })
    expect(handOf(doc)).toEqual({ Rent: { z: -30 } })
    expect(results[0].say).toBe('Changed the Sankey sk1: 1 bar set by hand.')
  })

  it('puts one bar back with null, with an empty entry and with nought, and every bar with null for all', () => {
    const start = settled()
    const placed = change(start, { hand: { Rent: { x: 40 }, Food: { z: 12 }, Fun: { height: 80 } } }).doc
    const one = change(placed, { hand: { Rent: null, Food: { x: 0 }, Fun: {} } })
    expect(handOf(one.doc)).toBeUndefined()
    expect(one.results[0].say).toBe('Changed the Sankey sk1: 3 bars put back.')
    expect(one.doc.nodes).toEqual(start.nodes)
    const all = change(placed, { hand: null })
    expect(handOf(all.doc)).toBeUndefined()
    expect(all.results[0].say).toBe('Changed the Sankey sk1: 3 bars put back.')
  })

  it('says so where the record holds the entry already', () => {
    const placed = change(settled(), { hand: { Rent: { x: 40 } } }).doc
    expect(change(placed, { hand: { Rent: { x: 40 } } }).results[0].say).toBe('The Sankey sk1 is as it was: it holds all of that already.')
  })

  it('keeps an entry that its layout does not follow, and says which bar that is', () => {
    const start = settled()
    const { doc, results } = change(start, { hand: { Rent: { x: -500 } } })
    expect(handOf(doc)).toEqual({ Rent: { x: -500 } })
    expect(doc.nodes.Rent.position).toEqual(start.nodes.Rent.position)
    expect(results[0].say).toBe('Changed the Sankey sk1: 1 bar set by hand. Set by hand and not followed now: "Rent". A bar stays 24 clear of a bar that it feeds and of one that feeds it.')
  })

  it.each([
    ['a step past the bound', { Rent: { x: 40_001 } }],
    ['a height under the least', { Rent: { height: 1 } }],
    ['a text for a number', { Rent: { z: '30' } }],
    ['a key that the record does not keep', { Rent: { x: 40, y: 3 } }],
    ['that its place is followed, which no operation sets', { Rent: { x: 40, followed: true } }],
    ['that its place is not followed, which no operation sets', { Rent: { x: 40, z: 30, followed: false } }],
    ['a number for an entry', { Rent: 40 }],
  ])('refuses %s with the bounds of the record', (_, hand) => {
    const said = refusal(settled(), { op: 'setSankey', sankey: 'sk1', hand })
    expect(said).toContain('"hand" gives "Rent" ')
    expect(said).toContain('each from -40000 to 40000, and its "height" from 2 to 100000')
  })

  it('refuses what is no object of bars, a name that no bar wears, and a new Sankey', () => {
    expect(refusal(settled(), { op: 'setSankey', sankey: 'sk1', hand: [1] })).toContain('"hand" must be an object like { "Rent": { "x": 90, "z": 70, "height": 60 } }')
    expect(refusal(settled(), { op: 'setSankey', sankey: 'sk1', hand: { Nobody: { x: 4 } } })).toContain('"hand" "Nobody" is no bar of the Sankey sk1.')
    expect(refusal(createDocument('New'), { op: 'setSankey', links: [{ from: 'A', to: 'B', value: 1 }], hand: null })).toContain('"hand" changes a Sankey that stands')
  })

  it('writes a sentence that is read back as one that removed nothing', () => {
    expect(removedBySankeySentence('Changed the Sankey sk1: 1 bar set by hand, 2 bars put back, 3 bars by hand laid again.')).toEqual({ bands: 0, bars: 0, others: 0 })
  })
})

describe('columns and an order give up the places by hand of the bars that they move', () => {
  it('lays a bar that is given another column again, and keeps its height', () => {
    const placed = change(settled(), { hand: { Rent: { x: 40, z: 30, height: 60 }, Food: { x: 12 } } }).doc
    const { doc, results } = change(placed, { columns: { Rent: 3 } })
    expect(handOf(doc)).toEqual({ Rent: { height: 60 }, Food: { x: 12 } })
    expect(results[0].say).toBe('Changed the Sankey sk1: 1 bar given a column, 1 bar by hand laid again.')
  })

  it('lets "hand" of the same operation say the bar that its columns move', () => {
    const { doc, results } = change(settled(), { columns: { Rent: 3 }, hand: { Rent: { z: -30 } } })
    expect(handOf(doc)).toEqual({ Rent: { z: -30 } })
    expect(results[0].say).toBe('Changed the Sankey sk1: 1 bar given a column, 1 bar set by hand.')
  })

  it('lays the bars that an order moves again, and keeps the place of a bar that stays between them', () => {
    const placed = change(settled(), { hand: { Travel: { x: 40, z: 9 }, Food: { x: 12, z: 7 } } }).doc
    expect(thirdColumn(placed)).toEqual(['Rent', 'Food', 'Travel', 'Savings', 'Fun', 'Spending'])
    const { doc, results } = change(placed, { order: ['Travel', 'Rent'] })
    expect(thirdColumn(doc)).toEqual(['Travel', 'Food', 'Rent', 'Savings', 'Fun', 'Spending'])
    expect(handOf(doc)).toEqual({ Food: { x: 12, z: 7 } })
    expect(results[0].say).toBe('Changed the Sankey sk1: 2 bars stand elsewhere in column 2, 1 bar by hand laid again.')
  })
})

describe('updateShape places a bar of a Sankey by hand', () => {
  it('holds one bar at the place that it gives, and says how far that is from its laid place', () => {
    const start = settled()
    const asked = by(placeOf(start, 'Rent'), 40, 30)
    const { doc, results } = update(start, { shape: 'Rent', position: asked })
    expect(handOf(doc)).toEqual({ Rent: { x: 40, z: 30 } })
    expect(doc.nodes.Rent.position).toEqual(asked)
    expect(results[0]).toEqual({ op: 'updateShape', id: 'Rent', say: '"Rent", a bar of the Sankey sk1, stands by hand now: 40 along, 30 across.' })
  })

  it('lays a bar again that is put within half a grid step of its laid place', () => {
    const start = settled()
    const placed = update(start, { shape: 'Rent', position: by(placeOf(start, 'Rent'), 40, 30) }).doc
    const asked = by(placeOf(start, 'Rent'), 3, 0)
    const { doc, results } = update(placed, { shape: 'Rent', position: asked })
    expect(handOf(doc)).toBeUndefined()
    expect(doc.nodes.Rent.position).toEqual(start.nodes.Rent.position)
    expect(results[0].say).toBe(`"Rent", a bar of the Sankey sk1, is not held at (${asked.x}, ${asked.z}): it stands where the Sankey lays it.`)
  })

  it('leaves a bar by hand where it stood where the place that is asked cannot be followed', () => {
    const start = settled()
    const placed = update(start, { shape: 'Rent', position: by(placeOf(start, 'Rent'), 40, 0) }).doc
    const asked = by(placeOf(start, 'Rent'), -500, 0)
    const { doc, results } = update(placed, { shape: 'Rent', position: asked })
    expect(handOf(doc)).toEqual({ Rent: { x: 40 } })
    expect(doc.nodes.Rent.position).toEqual(placed.nodes.Rent.position)
    expect(results[0].say).toBe(`"Rent", a bar of the Sankey sk1, is not held at (${asked.x}, ${asked.z}): it stands by hand as before: 40 along.`)
  })

  it('makes a bar as tall as it says, and several bars at once', () => {
    const one = update(settled(), { shape: 'Rent', size: { height: 60 } })
    expect(handOf(one.doc)).toEqual({ Rent: { height: 60 } })
    expect(one.doc.nodes.Rent.size.height).toBe(60)
    expect(one.results[0].say).toBe('"Rent", a bar of the Sankey sk1, stands by hand now: 60 tall.')
    const two = update(one.doc, { shapes: ['Rent', 'Food'], size: { height: 50 } })
    expect(handOf(two.doc)).toEqual({ Rent: { height: 50 }, Food: { height: 50 } })
    expect(two.results[0].say).toBe('2 bars of a Sankey are 50 tall by hand now.')
  })

  it('says a place and a height of one operation in one sentence', () => {
    const start = settled()
    const { doc, results } = update(start, { shape: 'Rent', position: by(placeOf(start, 'Rent'), 40, 0), size: { height: 60 } })
    expect(handOf(doc)).toEqual({ Rent: { x: 40, height: 60 } })
    expect(results[0].say).toBe('"Rent", a bar of the Sankey sk1, stands by hand now: 40 along, 60 tall.')
  })

  it('lets a width, a depth, a turn and a lift go back, and says so', () => {
    const start = settled()
    const { doc, results } = update(start, { shape: 'Rent', size: { width: 90, depth: 7 }, rotation: 30, lift: 12 })
    expect(doc.nodes.Rent).toEqual(start.nodes.Rent)
    expect(handOf(doc)).toBeUndefined()
    expect(results[0].say).toBe('The width, the depth, the turn and the lift of a bar of a Sankey go back: its Sankey lays them.')
  })

  it('lets a height that the record cannot keep go back, with its bounds', () => {
    const start = settled()
    const { doc, results } = update(start, { shape: 'Rent', size: { height: 1 } })
    expect(doc.nodes.Rent).toEqual(start.nodes.Rent)
    expect(results[0].say).toBe('The height of a bar of a Sankey goes back: its Sankey lays it. A height by hand is 2 to 100000.')
  })

  it('carries a Sankey of which every bar is put one same step away', () => {
    const start = withSankeysSettled(undefined, withSankeyOf(createDocument('Two'), [['A', 'X', 5]]))
    const { doc, results } = applyOps(start, [
      { op: 'updateShape', shape: 'A', position: by(placeOf(start, 'A'), 50, 20) },
      { op: 'updateShape', shape: 'X', position: by(placeOf(start, 'X'), 50, 20) },
    ])
    expect(sankeyOf(doc, 'sk1')).toEqual({ ...sankeyOf(start, 'sk1'), at: { x: 50, z: 20 } })
    expect(doc.nodes.A.position).toEqual(by(placeOf(start, 'A'), 50, 20))
    expect(doc.nodes.X.position).toEqual(by(placeOf(start, 'X'), 50, 20))
    expect(results[1].say).toBe('Every bar of the Sankey sk1 stands one same step away now: the Sankey is carried there, and no bar is placed by hand.')
  })

  it('answers of a shape that is no bar as before, beside a Sankey too', () => {
    const start = applyOps(settled(), [{ op: 'addShape', id: 'plain', label: 'Plain', position: { x: 900, z: 900 } }]).doc
    const { doc, results } = update(start, { shape: 'plain', position: { x: 940, z: 900 }, size: { height: 60 }, rotation: 30 })
    expect(results[0]).toEqual({ op: 'updateShape', id: 'plain' })
    expect(doc.nodes.plain.position).toEqual({ x: 940, z: 900 })
    expect(handOf(doc)).toBeUndefined()
  })
})

describe('a bar of a Sankey in the diagram that a shape opens', () => {
  it('is placed there by setSankey and by updateShape, each naming the diagram', () => {
    const start = applyOps(createDocument('Outer'), [{ op: 'addShape', label: 'Box', id: 'box' }, { op: 'createSubDiagram', shape: 'box' }])
    const inside = start.results[1].id!
    const made = applyOps(start.doc, [{ op: 'setSankey', diagram: inside, links: [{ from: 'A', to: 'X', value: 5 }, { from: 'A', to: 'Y', value: 3 }] }]).doc
    const at = made.diagrams![inside].nodes
    const [x, y] = Object.values(at).filter((bar) => bar.label === 'X' || bar.label === 'Y')
    const { doc, results } = applyOps(made, [
      { op: 'setSankey', diagram: inside, sankey: 'sk1', hand: { X: { x: 40, height: 60 } } },
      { op: 'updateShape', diagram: inside, shape: y.id, position: { x: y.position.x + 30, z: y.position.z + 50 } },
    ])
    expect(sankeyOf(doc.diagrams![inside], 'sk1')!.hand).toEqual({ [x.id]: { x: 40, height: 60 }, [y.id]: { x: 30, z: 50 } })
    expect(doc.diagrams![inside].nodes[x.id].position).toEqual({ x: x.position.x + 40, z: x.position.z })
    expect(doc.diagrams![inside].nodes[y.id].position).toEqual({ x: y.position.x + 30, z: y.position.z + 50 })
    expect(results[1].say).toBe('"Y", a bar of the Sankey sk1, stands by hand now: 30 along, 50 across.')
  })
})

describe('what the record says of a bar goes with the bar', () => {
  /** The budget in which Spending stands by hand, in a column that somebody set. */
  const held = (): ArchDocument => change(settled(), { columns: { Spending: 3 }, hand: { Spending: { x: 40, height: 60 } } }).doc

  it.each([
    ['removeShape', [{ op: 'removeShape', shape: 'Spending' }]],
    [
      'removeLayer of its layer, with a band left on another layer',
      [
        { op: 'addLayer', name: 'Up' },
        { op: 'moveToLayer', shapes: ['Salary', 'Budget'], layer: 'Up' },
        { op: 'removeLayer', layer: 'Layer 1' },
      ],
    ],
    ['removeConnector of its last band', [{ op: 'removeConnector', connector: 'e-Budget-Spending' }]],
    ['updateConnector that makes its last band a plain connector', [{ op: 'updateConnector', connector: 'e-Budget-Spending', value: null }]],
    ['setSankey with replace', [{ op: 'setSankey', sankey: 'sk1', replace: true, links: [{ from: 'Salary', to: 'Budget', value: 80 }, { from: 'Budget', to: 'Rent', value: 30 }] }]],
  ])('%s leaves no place by hand and no column of a bar that is none any more', (_, ops) => {
    const start = held()
    expect(sankeyOf(start, 'sk1')).toMatchObject({ columns: { Spending: 3 }, hand: { Spending: { x: 40, height: 60 } } })
    const { doc } = applyOps(start, ops)
    expect(sankeyOf(doc, 'sk1')).toBeDefined()
    expect(sankeyOf(doc, 'sk1')).not.toHaveProperty('hand')
    expect(sankeyOf(doc, 'sk1')).not.toHaveProperty('columns')
  })

  it('says the column that went with a bar, and nothing of a shape or a connector beside a Sankey', () => {
    const start = applyOps(held(), [
      { op: 'addShape', id: 'plain', label: 'Plain', position: { x: 900, z: 900 } },
      { op: 'addShape', id: 'other', label: 'Other shape', position: { x: 1200, z: 900 } },
      { op: 'connect', id: 'line', from: 'plain', to: 'other' },
    ]).doc
    const said = 'The Sankey sk1 keeps no column for 1 shape that is no bar of it any more.'
    expect(applyOps(start, [{ op: 'removeShape', shape: 'Spending' }]).results[0].say).toBe(said)
    expect(applyOps(start, [{ op: 'removeConnector', connector: 'e-Budget-Spending' }]).results[0]).toEqual({ op: 'removeConnector', id: 'e-Budget-Spending', say: said })
    expect(applyOps(start, [{ op: 'removeConnector', connector: 'line' }]).results[0]).toEqual({ op: 'removeConnector', id: 'line' })
    expect(applyOps(start, [{ op: 'removeShape', shape: 'plain' }]).results[0]).not.toHaveProperty('say')
  })
})

describe('placing a bar is told to the budget of arranging of its batch', () => {
  /** One bar that feeds so many others: a Sankey of that many bands. */
  const fan = (bands: number): ArchDocument => withSankeysSettled(undefined, withSankeyOf(createDocument('Fan'), Array.from({ length: bands }, (_, at) => ['Hub', `L${at}`, 1 + (at % 7)] as const)))
  /** So many placements of one bar, each at another place. */
  const placements = (doc: ArchDocument, count: number): object[] => Array.from({ length: count }, (_, at) => ({ op: 'updateShape', shape: 'L0', position: by(placeOf(doc, 'L0'), 40 + at, 0) }))
  /**
   * How many placements one batch carries out in a diagram of so many shapes and connectors: each walks the
   * connectors once, reads the diagram four times and lays the Sankey of so many bands twice, and the diagram
   * is read and laid once more after it, for the operation that follows; so it is before the first.
   */
  const carried = (things: number, bands: number): number => Math.floor((BATCH_LAYOUT_WORK_AT_MOST - (10 * things + 85 * bands)) / (3 * bands + 5 * 10 * things + 255 * bands))

  it('refuses a batch of 2,000 placements on a Sankey of 2,000 bands at the operation that passes the budget', () => {
    const doc = fan(2000)
    const most = carried(2001 + 2000, 2000)
    expect(most).toBe(139)
    expect(() => applyOps(doc, placements(doc, most))).not.toThrow()
    let said = 'carried out'
    try {
      applyOps(doc, placements(doc, 2000))
    } catch (error) {
      if (!(error instanceof OpError)) throw error
      said = error.message
    }
    expect(said.slice(0, 40)).toMatch(new RegExp(`^ops\\[${most}\\] \\(updateShape\\): `))
    expect(said.endsWith(TOO_MUCH_ARRANGING), said).toBe(true)
  })

  it('carries out 2,000 placements on a Sankey of twenty bars: the bar is held as far out as its layout follows', () => {
    const doc = fan(19)
    const { doc: placed, results } = applyOps(doc, placements(doc, 2000))
    // The middle of a bar by hand stands as far outside the frame of its Sankey as the frame is long, at the most.
    const { at, along } = sankeyOf(doc, 'sk1')!
    const farthest = at.x + 2 * along - placeOf(doc, 'L0').x
    expect(farthest).toBeLessThan(2039)
    expect(handOf(placed)).toEqual({ L0: { x: farthest } })
    expect(results.at(-1)!.say).toBe(`"L0", a bar of the Sankey sk1, is not held at (${placeOf(doc, 'L0').x + 2039}, ${placeOf(doc, 'L0').z}): it stands by hand as before: ${farthest} along.`)
  })

  it('carries out 2,000 moves of a shape that is no bar beside a Sankey of 2,000 bands', () => {
    const doc = applyOps(fan(2000), [{ op: 'addShape', id: 'plain', label: 'Plain', position: { x: 9000, z: 9000 } }]).doc
    const moves = Array.from({ length: 2000 }, (_, at) => ({ op: 'updateShape', shape: 'plain', position: { x: 9000 + at, z: 9000 } }))
    expect(() => applyOps(doc, moves)).not.toThrow()
  })

  it('carries out 2,000 heights of one bar of a Sankey of 2,000 bands, and refuses a batch that makes all its bars another height 600 times', () => {
    const doc = fan(2000)
    expect(() => applyOps(doc, Array.from({ length: 2000 }, (_, at) => ({ op: 'updateShape', shape: 'L0', size: { height: 30 + (at % 50) } })))).not.toThrow()
    expect(() => applyOps(doc, Array.from({ length: 600 }, (_, at) => ({ op: 'updateShape', shapes: 'all', size: { height: 30 + (at % 50) } })))).toThrow(TOO_MUCH_ARRANGING)
  })

  it('refuses a batch of 2,000 operations that each say "hand" on a Sankey of 2,000 bands, and carries out one that places 2,000 bars', () => {
    const doc = fan(2000)
    expect(() => applyOps(doc, Array.from({ length: 2000 }, (_, at) => ({ op: 'setSankey', sankey: 'sk1', hand: { L0: { x: 40 + at } } })))).toThrow(TOO_MUCH_ARRANGING)
    const { doc: placed } = applyOps(doc, [{ op: 'setSankey', sankey: 'sk1', hand: Object.fromEntries(Array.from({ length: 2000 }, (_, at) => [`L${at}`, { x: 40, height: 50 }])) }])
    expect(Object.keys(handOf(placed) ?? {})).toHaveLength(2000)
  })
})
