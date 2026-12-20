import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../../model/types'
import { loadSample } from '../../samples'
import { exampleWithFramesAway, exampleWithFramesLarger } from '../testing/sankeyLarger'
import { buildFlatDiagram } from './build'
import { planPages } from './pages'
import { readableParts } from './parts'
import { pathBox } from './path'
import type { FlatBand, FlatDiagram } from './types'

/*
 * A Sankey on the pages of a drawing that is shown in parts: a band is in the part that draws the bar it
 * leaves, whole where that part holds it whole and else cut at the frame of the part, and the words of a bar
 * are where the part draws the bar.
 */

/** The examples of the tab Sankey. */
const EXAMPLES = ['household-budget', 'energy-balance', 'shop-funnel', 'agent-run-tokens']

/** The room of a page, and a scale under which the examples are too small to be read on one. */
const ROOM = { width: 12.4, height: 6.15 }
const MIN_SCALE = 0.05

/** How far a corner of a cut outline may stand from the frame that cut it. */
const NEAR = 1e-6

const bandsOf = (flat: FlatDiagram): FlatBand[] => flat.layers.flatMap((layer) => layer.bands ?? [])
const shapesOf = (flat: FlatDiagram): Set<string> => new Set(flat.layers.flatMap((layer) => layer.shapes.map((shape) => shape.id)))

/** The parts that the pages of a deck show of a drawing: its pages but the overview. */
const partsOf = (flat: FlatDiagram): FlatDiagram[] => planPages(flat, 'Sankey', ROOM, 72).flatMap((page) => (page.overview ? [] : [page.flat]))

describe('the parts of a drawing with a Sankey', () => {
  it.each(['household-budget', 'energy-balance'])('%s: every band is in one part, which draws the bar it leaves, and the words of a bar are with its bar', (id) => {
    const flat = buildFlatDiagram(loadSample(id) as ArchDocument, { bands: true })
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) {
      const drawn = shapesOf(part)
      for (const band of bandsOf(part)) expect(drawn.has(band.sourceId)).toBe(true)
      for (const words of part.layers.flatMap((layer) => layer.barWords ?? [])) expect(drawn.has(words.barId)).toBe(true)
    }
    expect(parts.flatMap(bandsOf).map((band) => band.id).toSorted()).toEqual(bandsOf(flat).map((band) => band.id).toSorted())
  })

  it.each(EXAMPLES)('%s with its frame eight times as large: no band is lost, and a band that leaves its part is cut at the frame of the part', (id) => {
    const flat = buildFlatDiagram(exampleWithFramesLarger(id, 8), { bands: true })
    const whole = new Map(bandsOf(flat).map((band) => [band.id, band]))
    const parts = partsOf(flat)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.flatMap(bandsOf).map((band) => band.id).toSorted()).toEqual([...whole.keys()].toSorted())
    let cut = 0
    for (const part of parts) {
      const drawn = shapesOf(part)
      const { x, y, width, height } = part.bounds
      for (const band of bandsOf(part)) {
        expect(drawn.has(band.sourceId)).toBe(true)
        for (const outline of [band.path, ...(band.edge?.paths ?? [])]) {
          const box = pathBox(outline)
          expect(box).not.toBeNull()
          if (!box) continue
          expect(box.minX).toBeGreaterThanOrEqual(x - NEAR)
          expect(box.minY).toBeGreaterThanOrEqual(y - NEAR)
          expect(box.maxX).toBeLessThanOrEqual(x + width + NEAR)
          expect(box.maxY).toBeLessThanOrEqual(y + height + NEAR)
          expect((box.maxX - box.minX) * (box.maxY - box.minY)).toBeGreaterThan(0)
        }
        const all = whole.get(band.id) as FlatBand
        if (band === all) continue
        cut++
        // What is cut of a band is its outline alone: it turns its colour along the line of the whole band.
        expect({ ...band, path: all.path, ...(all.edge && { edge: all.edge }) }).toEqual(all)
      }
    }
    expect(cut).toBeGreaterThan(0)
  })

  it('draws nothing of a band of which nothing lies in the part of the bar it leaves', () => {
    const flat = buildFlatDiagram(exampleWithFramesAway('household-budget', 20_000), { bands: true })
    expect(bandsOf(flat).length).toBe(12)
    expect(partsOf(flat).flatMap(bandsOf)).toEqual([])
  })
})
