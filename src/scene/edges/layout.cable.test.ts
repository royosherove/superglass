import { describe, expect, it } from 'vitest'
import { CABLE, cableOf } from '../../geometry/bundles'
import { getRoutes } from '../../geometry/routing'
import type { ArchDocument, Vec3 } from '../../model/types'
import { cableDrawing, cableRows } from '../../testing/cableDrawing'
import { layoutEdge } from './layout'

/*
 * The strands of a cable as a hand draws them on the stage: on the trunk they are one hand's lines, side by side.
 */

/** A place on the trunk of a cable: how far along the trunk from the first area, and how far across it. */
interface OnTrunk {
  along: number
  across: number
}

/** A strand as the stage draws it on its trunk: its lane, and each pass of the pen as places counted from the lane's own line. */
interface DrawnStrand {
  id: string
  lane: number
  passes: OnTrunk[][]
}

/**
 * How far inside the trunk a place is looked at: at the two samples where a strand comes onto its trunk and
 * leaves it the pen pushes across the middle of the two stretches that meet there, a hair off the trunk's own side.
 */
const INSIDE = 1

/** The place on a line, as seen from above, that lies `above` along it. */
function placeAt(samples: readonly Vec3[], above: number): { x: number; z: number } {
  let left = above
  for (let i = 1; i < samples.length; i++) {
    const [p, q] = [samples[i - 1], samples[i]]
    const piece = Math.hypot(q.x - p.x, q.z - p.z)
    if (piece >= left - 1e-9 && piece > 0) return { x: p.x + ((q.x - p.x) * left) / piece, z: p.z + ((q.z - p.z) * left) / piece }
    left -= piece
  }
  return samples[samples.length - 1]
}

/** The strands of the one cable of a drawing, as the stage draws them by hand, on their trunk. */
function drawnOnTrunk(doc: ArchDocument): DrawnStrand[] {
  const strands: DrawnStrand[] = []
  for (const route of getRoutes(doc).values()) {
    const cable = cableOf(route)
    if (!cable) continue
    const [start, end] = [placeAt(route.samples, cable.turned ? cable.to : cable.from), placeAt(route.samples, cable.turned ? cable.from : cable.to)]
    const length = Math.hypot(end.x - start.x, end.z - start.z)
    const [wayX, wayZ] = [(end.x - start.x) / length, (end.z - start.z) / length]
    const style = doc.edges[route.id].style
    const { segments } = layoutEdge(route, style, { sheets: [], label: null, byHand: 2 })
    // A solid line is gone over twice: the pairs of the second pass follow those of the first.
    const half = style.dash === 'solid' ? segments.length / 2 : segments.length
    const passes = [segments.slice(0, half), segments.slice(half)].filter((pairs) => pairs.length > 0)
    strands.push({
      id: route.id,
      lane: cable.lane,
      passes: passes.map((pairs) =>
        pairs
          .map((p) => ({ along: (p.x - start.x) * wayX + (p.z - start.z) * wayZ, across: (p.z - start.z) * wayX - (p.x - start.x) * wayZ }))
          .filter((place) => place.along > INSIDE && place.along < length - INSIDE)
          .sort((p, q) => p.along - q.along),
      ),
    })
  }
  return strands.sort((p, q) => p.lane - q.lane)
}

/** How far across the trunk a drawn line lies at a place along it. */
function acrossAt(line: readonly OnTrunk[], along: number): number {
  const found = line.findIndex((place) => place.along >= along)
  const after = found === -1 ? line.length - 1 : Math.max(1, found)
  const [p, q] = [line[after - 1], line[after]]
  return q.along === p.along ? p.across : p.across + ((q.across - p.across) * (along - p.along)) / (q.along - p.along)
}

const turnedRound = (doc: ArchDocument): void => {
  for (const edge of Object.values(doc.edges)) doc.edges[edge.id] = { ...edge, source: edge.target, target: edge.source }
}

const DRAWINGS: ReadonlyArray<readonly [what: string, doc: () => ArchDocument, strands: number]> = [
  ['the made-up drawing', () => cableDrawing(true), 3],
  ['the made-up drawing with every connector turned round', () => {
    const doc = cableDrawing(true)
    turnedRound(doc)
    return doc
  }, 3],
  ['a cable of twelve', () => cableRows(12, 2000), 12],
  ['a request and its reply in one cable', () => cableRows(4, 600, (doc) => void (doc.edges.c1 = { ...doc.edges.c1, source: doc.edges.c1.target, target: doc.edges.c1.source })), 4],
  ['dashed strands', () => cableRows(3, 600, (doc) => Object.values(doc.edges).forEach((edge) => void (edge.style.dash = 'dashed'))), 3],
  ['a strand with a rise', () => cableRows(4, 600, (doc) => void (doc.edges.c0.source.rise = 0.5)), 4],
]

describe('the strands of a cable by hand on the stage', () => {
  it.each(DRAWINGS)('never cross on the trunk, whichever pass of one is held against whichever of its neighbour: %s', (_, doc, count) => {
    const strands = drawnOnTrunk(doc())
    expect(strands).toHaveLength(count)
    let least = Infinity
    for (let lane = 1; lane < strands.length; lane++) {
      for (const here of strands[lane].passes) {
        for (const before of strands[lane - 1].passes) {
          expect(here.length).toBeGreaterThan(4)
          // Each is counted from its own lane: the neighbour's lane lies `gap` before this one.
          for (const place of here) least = Math.min(least, place.across - acrossAt(before, place.along) + CABLE.lane)
        }
      }
    }
    // On a trunk the two passes of one hand stand off each other by half a unit at the most.
    expect(least).toBeGreaterThan(CABLE.lane - 0.5 - 1e-6)
  })

  it.each(DRAWINGS)('lie one lane apart all along the trunk, pass by pass: %s', (_, doc) => {
    const strands = drawnOnTrunk(doc())
    const [first, ...others] = strands
    let pushed = 0
    for (const strand of others) {
      expect(strand.passes).toHaveLength(first.passes.length)
      strand.passes.forEach((pass, at) => {
        for (const place of pass) expect(Math.abs(place.across - acrossAt(first.passes[at], place.along))).toBeLessThan(1e-6)
        pushed = Math.max(pushed, ...pass.map((place) => Math.abs(place.across)))
      })
    }
    // The pen does push on the trunk: the row holds something.
    expect(pushed).toBeGreaterThan(0.3)
  })

  it('leave a gap of a unit between neighbours of the usual width: the two passes of a strand and its width fill no more of the lane', () => {
    const doc = cableDrawing(true)
    for (const strand of drawnOnTrunk(doc)) {
      const [first, second] = strand.passes
      const spread = Math.max(...second.map((place) => Math.abs(place.across - acrossAt(first, place.along))))
      expect(spread).toBeGreaterThan(0.05)
      expect(spread + doc.edges[strand.id].style.width).toBeLessThanOrEqual(CABLE.lane - 1 + 1e-6)
    }
  })

  it('draws a strand beside its trunk, and every connector in no cable, as the pen draws the connector alone', () => {
    const doc = cableDrawing(true)
    const off = getRoutes(cableDrawing(false))
    for (const [id, route] of getRoutes(doc)) {
      const style = doc.edges[id].style
      const drawn = layoutEdge(route, style, { sheets: [], label: null, byHand: 2 }).segments
      const cable = cableOf(route)
      if (!cable) {
        expect(drawn).toEqual(layoutEdge(off.get(id)!, style, { sheets: [], label: null, byHand: 2 }).segments)
        continue
      }
      // What the pen draws of the same line for a connector of that id in no cable.
      const alone = layoutEdge({ ...route }, style, { sheets: [], label: null, byHand: 2 }).segments
      expect(alone).not.toEqual(drawn)
      const before = placeAt(route.samples, cable.from - 50)
      const eastward = route.samples[0].x < before.x
      const beside = (p: Vec3): boolean => (eastward ? p.x < before.x : p.x > before.x)
      expect(drawn.filter(beside).length).toBeGreaterThan(4)
      expect(drawn.filter(beside)).toEqual(alone.filter(beside))
    }
  })
})
