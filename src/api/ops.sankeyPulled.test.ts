import { describe, expect, it } from 'vitest'
import { hundredth, sankeyLaid } from '../geometry/sankeyLaid'
import { withSankeysSettled } from '../geometry/sankeySettle'
import { TANK_ROWS } from '../geometry/testing/sankeysAsked'
import { createDocument } from '../model/defaults'
import { sankeyOf } from '../model/sankey'
import { withSankeyOf } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

/**
 * A bar of a pulled Sankey that an operation places: it stands where the operation says, and its place by hand
 * is said from where the even stack of its column lays it, which the pull does not move.
 */

/** Two small sources feed one long bar: opened, they stand beside the part of it that they feed. */
const tank = (): ArchDocument => withSankeysSettled(undefined, withSankeyOf(createDocument('Tank'), TANK_ROWS))
/** Where the even stack lays the middle of a bar across the flow, as the drawing says a place. */
const evenly = (doc: ArchDocument, bar: string): number => hundredth(sankeyOf(doc, 'sk1')!.at.z + sankeyLaid(doc, 'sk1')!.layout.evenly!.get(bar)!)

describe('a bar of a pulled Sankey that an operation places', () => {
  it('begins pulled: Spring stands far from its place in the even stack', () => {
    const start = tank()
    expect(Math.abs(start.nodes.Spring.position.z - evenly(start, 'Spring'))).toBeGreaterThan(50)
  })

  it('stands at the place that updateShape gives, and the sentence says how far that is from its place in the even stack', () => {
    const start = tank()
    const asked = { x: start.nodes.Spring.position.x + 30, z: hundredth(evenly(start, 'Spring') + 40) }
    const { doc, results } = applyOps(start, [{ op: 'updateShape', shape: 'Spring', position: asked }])
    expect(doc.nodes.Spring.position).toEqual(asked)
    expect(sankeyOf(doc, 'sk1')!.hand).toEqual({ Spring: { x: 30, z: 40 } })
    expect(results[0]).toEqual({ op: 'updateShape', id: 'Spring', say: '"Spring", a bar of the Sankey sk1, stands by hand now: 30 along, 40 across.' })
  })

  it('stands as far from its place in the even stack as "hand" of setSankey says', () => {
    const start = tank()
    const { doc } = applyOps(start, [{ op: 'setSankey', sankey: 'sk1', hand: { Spring: { z: 40 } } }])
    expect(doc.nodes.Spring.position).toEqual({ x: start.nodes.Spring.position.x, z: hundredth(evenly(start, 'Spring') + 40) })
    expect(sankeyLaid(doc, 'sk1')!.hand.get('Spring')).toMatchObject({ followed: true })
  })
})
