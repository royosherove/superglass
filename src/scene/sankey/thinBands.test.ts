import { describe, expect, it } from 'vitest'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { settledInto } from '../../geometry/testing/sankeys'
import { nodeBaseY } from '../../model/geometry'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { bandsDrawn } from './bandArrays'
import { quarry } from './testing/quarry'
import { uneven } from './testing/thin'
import { THIN_DOTS, thinArrays, thinBands, thinCount, type ThinBand } from './thinBands'

const THICK = SANKEY_PICTURE.thinBand

const lineOf = (lines: readonly ThinBand[], id: ID): ThinBand => lines.find((line) => line.id === id)!

/** The points of the mesh, three numbers each. */
const pointsOf = (lines: readonly ThinBand[]): number[][] => {
  const { points } = thinArrays(lines)
  return Array.from({ length: points.length / 3 }, (_, at) => [...points.subarray(at * 3, at * 3 + 3)])
}

/** A bar of the layout across the flow, in the drawing: where it begins and where it ends. */
function barAcross(doc: ArchDocument, id: ID): { top: number; end: number } {
  const laid = sankeyLaid(doc, 'sk1')!
  const bar = laid.layout.bars.get(id)!
  return { top: laid.sankey.at.z + bar.z - bar.length / 2, end: laid.sankey.at.z + bar.z + bar.length / 2 }
}

describe('which bands are thin', () => {
  it('a band above nought that is thinner than 1 is a hairline, a band of nought is dotted, in the order made', () => {
    const lines = thinBands(uneven(), 'sk1')
    expect(lines.map((line) => [line.id, line.kind])).toEqual([
      ['e-Small-Hub', 'hairline'],
      ['e-None-Hub', 'nought'],
      ['e-Hub-Drip', 'hairline'],
    ])
  })

  it('the budget has none, and the very same none each time', () => {
    const doc = budget()
    expect(thinBands(settledInto(doc), 'sk1')).toEqual([])
    expect(thinBands(doc, 'sk9')).toBe(thinBands(doc, 'sk8'))
    expect(thinArrays([]).points).toHaveLength(0)
  })

  it('asked again while the Sankey is drawn as it was, the very same lines come back', () => {
    const doc = uneven()
    expect(thinBands({ ...doc, name: 'Another name' }, 'sk1')).toBe(thinBands(doc, 'sk1'))
  })

  it('a band whose bar is on a layer that is not shown is no line', () => {
    const doc = uneven()
    expect(thinBands({ ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: false })) }, 'sk1')).toEqual([])
  })

  it('the count for the status line: the hairlines are the thin bands of the layout, and the bands of nought beside them', () => {
    const doc = uneven()
    expect(thinCount(thinBands(doc, 'sk1'))).toEqual({ hairlines: 2, noughts: 1 })
    expect(sankeyLaid(doc, 'sk1')!.layout.thin).toBe(2)
    expect(thinCount([])).toEqual({ hairlines: 0, noughts: 0 })
  })
})

describe('a hairline never widens its slot', () => {
  it('the layout keeps the width of the band and the length of its bars; the line alone is 1 thick', () => {
    const doc = uneven()
    const laid = sankeyLaid(doc, 'sk1')!
    const width = laid.layout.bands.get('e-Small-Hub')!.width
    expect(width).toBeGreaterThan(0)
    expect(width).toBeLessThan(0.01)
    expect(bandsDrawn(doc, 'sk1').find((band) => band.id === 'e-Small-Hub')!.width).toBe(width)
    expect(laid.layout.bars.get('Small')!.length).toBe(SANKEY_PICTURE.leastBar)
    expect(doc.nodes.Hub.size.depth).toBeCloseTo(1_000_003 * laid.layout.scale!, 1)

    const [minus, plus] = pointsOf([lineOf(thinBands(doc, 'sk1'), 'e-Small-Hub')])
    expect(plus[2] - minus[2]).toBeCloseTo(THICK, 5)
    expect(plus[0]).toBeCloseTo(minus[0], 5)
  })

  it('a hairline is one strip from bar to bar, 3 above the base of each', () => {
    const doc = uneven()
    const line = lineOf(thinBands(doc, 'sk1'), 'e-Small-Hub')
    const place = sankeyLaid(doc, 'sk1')!.layout.bands.get('e-Small-Hub')!
    expect(line.from.x).toBeCloseTo(place.from.x, 5)
    expect(line.to.x).toBeCloseTo(place.to.x, 5)
    expect(line.from.y).toBe(nodeBaseY(doc, doc.nodes.Small) + SANKEY_PICTURE.bandAbove)
    const points = pointsOf([line])
    const { corners } = thinArrays([line])
    // Two points a cut, two triangles a piece: one piece fewer than cuts.
    expect(corners).toHaveLength((points.length / 2 - 1) * 6)
    expect(points[0][0]).toBeCloseTo(place.from.x, 5)
    expect(points[points.length - 1][0]).toBeCloseTo(place.to.x, 5)
  })
})

describe('the bare part of a bar stays bare', () => {
  it('a thin line lies inside what the bands of its side fill, never on the bare part', () => {
    const doc = uneven()
    const laid = sankeyLaid(doc, 'sk1')!
    const hub = barAcross(doc, 'Hub')
    const leaves = ['e-Hub-Out', 'e-Hub-Drip'].map((id) => laid.layout.bands.get(id)!)
    const filled = Math.max(...leaves.map((band) => laid.sankey.at.z + band.from.z + band.width / 2))
    // Less than half the bar is filled on the side that leaves: the rest is bare.
    expect(filled).toBeLessThan(hub.end - 100)
    const drip = lineOf(thinBands(doc, 'sk1'), 'e-Hub-Drip')
    expect(drip.from.z + THICK / 2).toBeLessThanOrEqual(filled + 1e-9)
    expect(drip.from.z + THICK / 2).toBeGreaterThan(filled - THICK)
  })

  it('no thin line reaches past an end of its two bars', () => {
    const doc = uneven()
    const laid = sankeyLaid(doc, 'sk1')!
    for (const line of thinBands(doc, 'sk1')) {
      const band = laid.bands.find((one) => one.id === line.id)!
      const from = barAcross(doc, band.source.nodeId)
      const to = barAcross(doc, band.target.nodeId)
      expect(line.from.z - THICK / 2).toBeGreaterThanOrEqual(from.top - 1e-9)
      expect(line.from.z + THICK / 2).toBeLessThanOrEqual(from.end + 1e-9)
      expect(line.to.z - THICK / 2).toBeGreaterThanOrEqual(to.top - 1e-9)
      expect(line.to.z + THICK / 2).toBeLessThanOrEqual(to.end + 1e-9)
    }
  })
})

describe('a band of nought is a row of dots', () => {
  const straight = (length: number): ThinBand => ({ id: 'e', kind: 'nought', from: { x: 0, y: 3, z: 10 }, to: { x: length, y: 3, z: 10 } })

  it('each dot is 1 thick and as long as the table says, with as much between two', () => {
    const points = pointsOf([straight(600)])
    const dots = 600 / (THIN_DOTS.long + THIN_DOTS.apart)
    expect(points).toHaveLength(dots * 4)
    const [startMinus, startPlus, endMinus] = points
    expect(startPlus[2] - startMinus[2]).toBeCloseTo(THICK, 5)
    expect(endMinus[0] - startMinus[0]).toBeCloseTo(THIN_DOTS.long, 1)
    expect(points[4][0] - endMinus[0]).toBeCloseTo(THIN_DOTS.apart, 1)
    expect(thinArrays([straight(600)]).corners).toHaveLength(dots * 6)
  })

  it('a long band has no more dots than the most, and a short one has one', () => {
    expect(pointsOf([straight(6000)])).toHaveLength(THIN_DOTS.most * 4)
    expect(pointsOf([straight(2)])).toHaveLength(4)
  })

  it('the corners of a second line name its own points', () => {
    const { points, corners } = thinArrays([straight(12), straight(12)])
    expect(points).toHaveLength(2 * 2 * 4 * 3)
    expect([...corners.subarray(12, 18)]).toEqual([8, 9, 10, 9, 11, 10])
  })
})

describe('the thin bands of a Sankey without those that a view says are not on the stage', () => {
  it('are the lines of the others as they lay, the very same lines to who asks with the set and to who asks with none', () => {
    const doc = quarry()
    const all = thinBands(doc, 'sk1')
    const off = new Set(['e-Yard-Spill', 'e-Quarry-Kiln'])
    const left = thinBands(doc, 'sk1', off)
    expect(all.map((line) => line.id)).toEqual(['e-Kiln-Dust', 'e-Yard-Spill'])
    expect(left).toEqual([all[0]])
    expect(thinBands(doc, 'sk1')).toBe(all)
    expect(thinBands(doc, 'sk1', off)).toBe(left)
    expect(thinBands(doc, 'sk1', new Set(['e-Kiln-Dust', 'e-Yard-Spill']))).toEqual([])
  })
})
