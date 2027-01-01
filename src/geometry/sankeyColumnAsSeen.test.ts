import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, ID, Vec2 } from '../model/types'
import { serializeDocument } from '../model/validate'
import { agentRunTokens } from '../samples/sankey/tokens'
import { energyBalance } from '../samples/sankey/energy'
import { householdBudget } from '../samples/sankey/budget'
import { shopFunnel } from '../samples/sankey/funnel'
import { sankeyLaid } from './sankeyLaid'
import { withBarsInHand, withSankeysSettled } from './sankeySettle'
import { at, evenly, letGoAt, notAsLaid, said } from './testing/kilnSankey'
import { moved, opened } from './testing/sankeys'
import { throughFile } from './testing/sankeysByHand'

/**
 * The order of a column is the order in which its bars are seen. A bar that a hand drags changes it where its
 * middle passes the middle of a neighbour as both are drawn, and nowhere else; the neighbours keep their order.
 */

/** A week of a bakery: what leaves the oven stands pulled toward the oven, Crumbs past the slot of Rolls over it. */
const BAKERY: readonly Link[] = [
  ['Flour', 'Kneading', 60],
  ['Butter', 'Kneading', 40],
  ['Kneading', 'Oven', 55],
  ['Kneading', 'Freezer', 25],
  ['Kneading', 'Scraps', 20],
  ['Oven', 'Bread', 35],
  ['Oven', 'Rolls', 12],
  ['Oven', 'Crumbs', 8],
]
const SOLD = ['Bread', 'Rolls', 'Crumbs']

function bakery(): ArchDocument {
  const doc = withSankeyOf(createDocument('Bakery'), BAKERY)
  return opened({ ...doc, sankeys: { sk1: { ...doc.sankeys!.sk1, columns: { Freezer: 2, Scraps: 2 } } } })
}

/** What the oven gives, from the top as it is drawn. */
const asDrawn = (doc: ArchDocument): ID[] => [...SOLD].sort((one, other) => at(doc, one).z - at(doc, other).z)
/** What the oven gives, from the top as its column is stacked. */
const asStacked = (doc: ArchDocument): ID[] => [...SOLD].sort((one, other) => evenly(doc, one) - evenly(doc, other))
const dragged = (doc: ArchDocument, bar: ID, { x, z }: Vec2): ArchDocument => letGoAt(doc, bar, { x: at(doc, bar).x + x, z: at(doc, bar).z + z })

/** The steps of a drag: near and far along the flow, and across it less than the way to the middle of a neighbour. */
const ASIDE = [30, -30, 70, -70].flatMap((x) => [0, 20, -20].map((z): Vec2 => ({ x, z })))

describe('a bar whose neighbour is drawn past its slot', () => {
  it('stands over that neighbour as both are drawn, and its slot under the middle of it', () => {
    const doc = bakery()
    expect(asDrawn(doc)).toEqual(SOLD)
    expect(evenly(doc, 'Rolls')).toBeGreaterThan(at(doc, 'Crumbs').z)
  })

  it.each(ASIDE)('dragged by $x along the flow and $z across it stays where it is put, and no bar of its column changes its place in the order', (step) => {
    const doc = bakery()
    const after = dragged(doc, 'Rolls', step)
    expect(at(after, 'Rolls')).toEqual({ x: at(doc, 'Rolls').x + step.x, z: at(doc, 'Rolls').z + step.z })
    expect([asDrawn(after), asStacked(after)]).toEqual([SOLD, SOLD])
    expect(notAsLaid(after)).toEqual([])
  })

  it.each(ASIDE)('dragged by $x and $z is read from the file as it was let go, and keeps its place in the order when an amount changes', (step) => {
    const after = dragged(bakery(), 'Rolls', step)
    const read = throughFile(after)
    expect(serializeDocument(opened(read))).toBe(serializeDocument(after))
    const more = withSankeysSettled(after, { ...after, edges: { ...after.edges, 'e-Oven-Bread': { ...after.edges['e-Oven-Bread'], value: 30 } } })
    expect(more.nodes.Bread.size.depth).not.toBe(after.nodes.Bread.size.depth)
    expect(asStacked(more)).toEqual(SOLD)
  })

  it('leaves its neighbours where they stand while the hand holds it', () => {
    const doc = bakery()
    const { layout } = sankeyLaid(doc, 'sk1')!
    const held = withBarsInHand(doc, moved(doc, ['Rolls'], { x: -70, z: 30 }))
    for (const id of ['Bread', 'Crumbs']) expect([id, sankeyLaid(held, 'sk1')!.layout.bars.get(id)]).toEqual([id, layout.bars.get(id)])
  })
})

describe('a bar in the lane of its column', () => {
  it('changes places with a neighbour once its middle is past the middle of that neighbour as it is drawn, and not before', () => {
    const doc = bakery()
    const way = at(doc, 'Rolls').z - at(doc, 'Crumbs').z
    const past = dragged(doc, 'Crumbs', { x: 0, z: way - 2 })
    expect(said(past)).toBeUndefined()
    expect([asDrawn(past), asStacked(past)]).toEqual([
      ['Bread', 'Crumbs', 'Rolls'],
      ['Bread', 'Crumbs', 'Rolls'],
    ])
    expect(asStacked(dragged(doc, 'Crumbs', { x: 0, z: way + 2 }))).toEqual(SOLD)
  })

  it('passes no bar that stands by hand aside of the column, clear of its line: that bar keeps its place in the order and stays where it is drawn', () => {
    const doc = dragged(bakery(), 'Crumbs', { x: 60, z: 0 })
    const crumbs = at(doc, 'Crumbs')
    const after = dragged(doc, 'Rolls', { x: 0, z: crumbs.z - at(doc, 'Rolls').z + 2 })
    expect(asStacked(after)).toEqual(SOLD)
    expect(at(after, 'Crumbs')).toEqual(crumbs)
  })
})

/** The eight directions of a drag, near and far. */
const AROUND = [30, 70].flatMap((far) => [-1, 0, 1].flatMap((x) => [-1, 0, 1].filter((z) => x || z).map((z): Vec2 => ({ x: x * far, z: z * far }))))

describe('every bar of a shipped Sankey, dragged near and far in eight directions', () => {
  it.each([
    ['household budget', householdBudget],
    ['energy balance', energyBalance],
    ['shop funnel', shopFunnel],
    ['agent run tokens', agentRunTokens],
  ])('%s: each neighbour lies on the side of the bar on which it is seen at the drop, and the neighbours keep their order', (_name, build) => {
    const doc = withSankeysSettled(undefined, build())
    const [sankey] = Object.keys(doc.sankeys!)
    const { bars, layout } = sankeyLaid(doc, sankey)!
    const crossed: string[] = []
    for (const { id: bar } of bars) {
      const column = bars.map(({ id }) => id).filter((id) => id !== bar && layout.bars.get(id)!.column === layout.bars.get(bar)!.column)
      for (const step of AROUND) {
        const put = at(doc, bar).z + step.z
        const after = dragged(doc, bar, step)
        const inOrder = (of: ArchDocument): ID[] => [...column].sort((one, other) => at(of, one).z - at(of, other).z)
        const sides = column.every((id) => put < at(doc, id).z === at(after, bar).z < at(after, id).z)
        if (!sides || inOrder(doc).join() !== inOrder(after).join()) crossed.push(`${bar} ${step.x},${step.z}`)
        if (serializeDocument(opened(throughFile(after))) !== serializeDocument(after)) crossed.push(`${bar} ${step.x},${step.z} read again`)
      }
    }
    expect(crossed).toEqual([])
  })
})
