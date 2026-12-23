import { describe, expect, it } from 'vitest'
import { sankeyOf, withSankey } from '../model/sankey'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, Vec2 } from '../model/types'
import { withSankeysSettled } from './sankeySettle'

/**
 * A Sankey that an edit carried whole: every bar stands one same step from where it stood. The step goes into
 * the corner of the record, and what the record says by hand stays as the edit left it. Where the caller laid
 * the Sankeys itself since, a Sankey is carried from where it was last laid.
 */

const settled = (): ArchDocument => withSankeysSettled(undefined, budget())

/** The drawing with every bar that step on, and with what an edit wrote into the record by hand. */
function movedWhole(start: ArchDocument, step: Vec2, hand: Record<string, { x?: number; z?: number; height?: number }> | undefined): ArchDocument {
  const nodes = Object.fromEntries(Object.entries(start.nodes).map(([id, bar]) => [id, { ...bar, position: { x: bar.position.x + step.x, z: bar.position.z + step.z } }]))
  const { hand: _before, ...record } = sankeyOf(start, 'sk1')!
  return withSankey({ ...start, nodes }, hand ? { ...record, hand } : record)
}

const stepsOf = (start: ArchDocument, doc: ArchDocument): Vec2[] => Object.keys(start.nodes).map((bar) => ({ x: doc.nodes[bar].position.x - start.nodes[bar].position.x, z: doc.nodes[bar].position.z - start.nodes[bar].position.z }))

describe('a Sankey that an edit carried whole', () => {
  it('moves the corner by the step and leaves what the record says by hand as the edit left it', () => {
    const before = settled()
    const start = withSankeysSettled(before, withSankey(before, { ...sankeyOf(before, 'sk1')!, hand: { Rent: { x: 40 } } }))
    const step = { x: 0, z: 200 }
    const doc = withSankeysSettled(start, movedWhole(start, step, { Rent: { x: 40 }, Food: { height: 60 } }))
    expect(sankeyOf(doc, 'sk1')).toEqual({ ...sankeyOf(start, 'sk1'), at: step, hand: { Rent: { x: 40 }, Food: { height: 60 } } })
    expect(doc.nodes.Food.size.height).toBe(60)
    const steps = stepsOf(start, doc)
    expect(steps.every(({ x, z }) => x === 0 && Math.abs(z - 200) < 0.006), JSON.stringify(steps)).toBe(true)
  })

  it('takes a Sankey as carried from where the caller last laid it: bars that the record put a step away are not carried too', () => {
    const start = settled()
    const record = sankeyOf(start, 'sk1')!
    const step = { x: 300, z: 0 }
    // A place by hand is said from the even stack, and Budget stood 6 from its place there, where the pull laid it.
    const byHand = { ...record, hand: Object.fromEntries(Object.keys(start.nodes).map((bar) => [bar, { x: step.x, ...(bar === 'Budget' && { z: -6 }) }])) }
    const laid = withSankeysSettled(undefined, withSankey(start, byHand))
    expect(stepsOf(start, laid)).toEqual(Object.keys(start.nodes).map(() => step))
    const again = (): ArchDocument => ({ ...laid, nodes: { ...laid.nodes } })
    const doc = withSankeysSettled(start, again(), false, new Map([[null, laid]]))
    expect(sankeyOf(doc, 'sk1')).toEqual(byHand)
    expect(stepsOf(start, doc)).toEqual(Object.keys(start.nodes).map(() => step))
    // Held against the drawing before the records changed, the same bars read as moved whole.
    expect(sankeyOf(withSankeysSettled(start, again()), 'sk1')!.at).toEqual(step)
  })

  it('leaves the record of a Sankey that was not carried as the edit wrote it', () => {
    const start = settled()
    const { hand: _none, ...record } = sankeyOf(start, 'sk1')!
    const doc = withSankeysSettled(start, withSankey(start, { ...record, hand: { Rent: { x: 40 } } }))
    expect(sankeyOf(doc, 'sk1')).toEqual({ ...record, hand: { Rent: { x: 40 } } })
    expect(doc.nodes.Rent.position.x).toBe(start.nodes.Rent.position.x + 40)
  })
})
