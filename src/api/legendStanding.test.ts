import { describe, expect, it } from 'vitest'
import { drawing, wire } from '../model/testing/drawing'
import type { ArchDocument } from '../model/types'
import { legendsStanding } from './legendStanding'
import { applyOps } from './ops'

/** Three sheds joined by two ropes, one of them dotted: a drawing of two styles of line. */
const yard = (): ArchDocument => drawing(['kiln', 'loft', 'quay'], [wire('rope-1', 'kiln', 'loft'), wire('rope-2', 'loft', 'quay', '', undefined, { dash: 'dotted' })])
const withLegend = (): ArchDocument => applyOps(yard(), [{ op: 'addLegend' }]).doc

describe('the legends that stand in a diagram', () => {
  it('are none in a drawing that holds no legend', () => {
    expect(legendsStanding(yard())).toEqual({ rows: [], zones: [], shapes: [], changed: 0, highest: 0 })
  })

  it('are the one that the operation laid: its zone, then every sample and text, none of them changed', () => {
    const laid = withLegend()
    const found = legendsStanding(laid)
    expect(found.zones.map((zone) => zone.id)).toEqual(['legend-1'])
    expect(found.zones[0]).toBe(laid.nodes['legend-1'])
    expect([...found.shapes].sort()).toEqual(['legend-1', 'legend-1-sample-1', 'legend-1-sample-2', 'legend-1-text-1', 'legend-1-text-2'])
    expect(found.rows).toEqual([found.shapes.filter((id) => id !== 'legend-1')])
    expect(found).toMatchObject({ changed: 0, highest: 1 })
  })

  it('are none where a person deleted the zone: what stood in it is part of no legend', () => {
    const { doc: left } = applyOps(withLegend(), [{ op: 'removeShape', shape: 'legend-1' }])
    const rows = Object.keys(left.nodes).filter((id) => id.startsWith('legend-1-'))
    expect(legendsStanding(left)).toEqual({ rows: [], zones: [], shapes: [], changed: 0, highest: 0 })
    // The row holds only where the samples and the texts outlived their zone.
    expect(rows.length).toBe(4)
  })
})
