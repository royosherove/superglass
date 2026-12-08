import { describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { BUILT_IN_SCENARIOS } from '../../model/factory'
import type { ArchDocument, Scenario, ScenarioStep } from '../../model/types'
import { scenario } from '../engine/testkit'
import { otherWays, samePlace } from './ways'

const hop = (id: string, edge: string, more: Partial<ScenarioStep['hops'][number]> = {}): ScenarioStep => ({ id, hops: [{ edge, ...more }], say: id })
const note = (id: string): ScenarioStep => ({ id, hops: [], say: id })

/** A document with these scenarios, in this order. */
function docWith(...scenarios: Scenario[]): ArchDocument {
  const doc = createDocument('Ways')
  doc.factory = { scenarios, kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

/** Two stories that share four hops and a caption, and part at the fifth hop. */
const green = scenario({
  id: 'green',
  name: 'CI is green',
  steps: [hop('g1', 'e1'), hop('g2', 'e2'), note('g3'), hop('g4', 'e3'), hop('g5', 'e4'), hop('g6', 'e5'), hop('g7', 'e6')],
})
const red = scenario({
  id: 'red',
  name: 'CI goes red',
  steps: [hop('r1', 'e1'), hop('r2', 'e2'), hop('r3', 'e3'), hop('r4', 'e4'), note('r5'), note('r6'), hop('r7', 'e9'), hop('r8', 'e5')],
})

describe('other ways a story goes', () => {
  it('lists each of two stories that part at a known step under the other, at its own number', () => {
    const doc = docWith(green, red)
    // Green parts at its sixth step (the caption is counted), red at its seventh (two captions are).
    expect(otherWays(doc, green)).toEqual([{ scenario: red, at: 6 }])
    expect(otherWays(doc, red)).toEqual([{ scenario: green, at: 7 }])
  })

  it('finds a story that goes on where this one ends, and one that ends where this one goes on', () => {
    const short = scenario({ id: 'short', steps: [hop('s1', 'e1'), hop('s2', 'e2'), note('s3')] })
    const doc = docWith(green, short)
    expect(otherWays(doc, short)).toEqual([{ scenario: green, at: 4 }])
    expect(otherWays(doc, green)).toEqual([{ scenario: short, at: 4 }])
  })

  it('does not call the same path another way, nor a story that begins somewhere else', () => {
    const same = scenario({ id: 'same', steps: green.steps.filter((step) => step.hops.length > 0).map((step) => ({ ...step, say: 'Other words.' })) })
    const elsewhere = scenario({ id: 'elsewhere', steps: [hop('x1', 'e7'), hop('x2', 'e2')] })
    expect(otherWays(docWith(green, same, elsewhere), green)).toEqual([])
  })

  it('tells a hop from the same hop taken back, in another diagram, or as part of a split', () => {
    const base = scenario({ id: 'base', steps: [hop('b1', 'e1'), hop('b2', 'e2')] })
    const back = scenario({ id: 'back', steps: [hop('k1', 'e1'), hop('k2', 'e2', { back: true })] })
    const inner = scenario({ id: 'inner', steps: [hop('i1', 'e1'), hop('i2', 'e2', { diagram: 'd1' })] })
    const split = scenario({ id: 'split', steps: [hop('p1', 'e1'), { id: 'p2', hops: [{ edge: 'e2' }, { edge: 'e3' }], say: '' }] })
    const named = scenario({ id: 'named', steps: [hop('n1', 'e1', { label: 'Acme' }), hop('n2', 'e2'), hop('n3', 'e8')] })
    const doc = docWith(base, back, inner, split, named)
    expect(otherWays(doc, base).map((way) => [way.scenario.id, way.at])).toEqual([['back', 2], ['inner', 2], ['split', 2], ['named', 3]])
    // A split is the same split whichever of its hops is written first.
    const turned = scenario({ id: 'turned', steps: [hop('t1', 'e1'), { id: 't2', hops: [{ edge: 'e3' }, { edge: 'e2' }], say: '' }] })
    expect(otherWays(docWith(split, turned), split)).toEqual([])
  })

  it('compares the steps whatever the load: a story that sends a stream is told by its lead as any other', () => {
    // A path kept from "A working day" keeps its stream, and so does another way told from it.
    const stream = scenario({ id: 'stream', load: 'stream', steps: red.steps })
    const day = scenario({ id: 'day', load: 'stream', steps: green.steps })
    expect(otherWays(docWith(green, stream), green)).toEqual([{ scenario: stream, at: 6 }])
    expect(otherWays(docWith(green, stream), stream)).toEqual([{ scenario: green, at: 7 }])
    expect(otherWays(docWith(day, stream), day)).toEqual([{ scenario: stream, at: 6 }])
    expect(otherWays(docWith(day, stream), stream)).toEqual([{ scenario: day, at: 7 }])
  })

  it('finds nothing for a scenario with no steps, for the scenario itself, and where there is no other', () => {
    const untold = scenario({ id: 'untold' })
    const doc = docWith(green, untold)
    expect(otherWays(doc, green)).toEqual([])
    expect(otherWays(doc, untold)).toEqual([])
    expect(otherWays(doc, BUILT_IN_SCENARIOS[0])).toEqual([])
    expect(otherWays(createDocument('Empty'), green)).toEqual([])
    // A step whose connector is gone is a caption: it is skipped like one.
    const broken = scenario({ id: 'broken', steps: [hop('k1', 'e1'), { id: 'k2', hops: [], say: 'It was here.' }, hop('k3', 'e2'), hop('k4', 'e7')] })
    expect(otherWays(docWith(green, broken), green)).toEqual([{ scenario: broken, at: 4 }])
  })
})

describe('the same place in another story', () => {
  it('is the step after which as many steps have moved something', () => {
    // Green's step 5 (place 4) is its fourth hop; red's fourth hop is its step 4 (place 3).
    expect(samePlace(green, 4, red)).toBe(3)
    expect(samePlace(red, 3, green)).toBe(4)
    // On a caption the place is that of the hop before it.
    expect(samePlace(green, 2, red)).toBe(1)
    expect(samePlace(red, 5, green)).toBe(4)
    // The first step where they differ goes over to the other's step that differs.
    expect(samePlace(green, 5, red)).toBe(6)
    expect(samePlace(red, 6, green)).toBe(5)
  })

  it('is before the first step when nothing has moved, and the last hop of a shorter story', () => {
    expect(samePlace(green, -1, red)).toBe(-1)
    expect(samePlace(scenario({ steps: [note('n1'), hop('h1', 'e1')] }), 0, red)).toBe(-1)
    const short = scenario({ id: 'short', steps: [hop('s1', 'e1'), hop('s2', 'e2'), note('s3')] })
    expect(samePlace(green, 6, short)).toBe(1)
    expect(samePlace(green, 99, red)).toBe(7)
    expect(samePlace(green, 3, scenario())).toBe(-1)
    expect(samePlace(scenario(), 3, green)).toBe(-1)
    expect(samePlace(green, Number.NaN, red)).toBe(-1)
  })
})
