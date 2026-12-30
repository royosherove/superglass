import { describe, expect, it } from 'vitest'
import { labelBox } from '../../geometry/connectorText'
import { measurePath, pointAtDistance, tangentAtDistance } from '../../geometry/path'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { getRoutes } from '../../geometry/routing'
import { diagramAsDocument, subDiagramsOf } from '../../model/diagrams'
import { connectorTextSize } from '../../model/textSize'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { layoutEdge, overLine } from './layout'
import type { EdgeGeometryStyle, LabelBox, LayoutOptions } from './layout'

/*
 * The line of a connector in the flat view, which looks straight down: it is cut where it lies under the plate of
 * its words on the page, at whatever height it runs there. A connector between two layers climbs, so the piece on
 * the upper layer runs higher than its words stand.
 */

/** A route along the given drawn path, labelled at its middle or at the place that is given. */
function routeAlong(samples: Vec3[], labelAt?: Vec3): RoutedEdge {
  const path = measurePath(samples)
  return {
    id: 'e-climb',
    points: samples,
    samples,
    length: path.length,
    pointAt: (t) => pointAtDistance(path, t * path.length),
    tangentAt: (t) => tangentAtDistance(path, t * path.length),
    labelAt: labelAt ?? pointAtDistance(path, path.length / 2),
    sourceSide: 'e',
    targetSide: 'w',
  }
}

/** 100 along x, 200 up, 100 along x: the words stand halfway up. */
const CLIMBING = routeAlong([
  { x: 0, y: 0, z: 0 },
  { x: 100, y: 0, z: 0 },
  { x: 100, y: 200, z: 0 },
  { x: 200, y: 200, z: 0 },
])
const LEVEL = routeAlong([
  { x: 0, y: 12, z: 0 },
  { x: 200, y: 12, z: 0 },
])
const PLAIN: EdgeGeometryStyle = { width: 2, dash: 'solid', arrowStart: 'none', arrowEnd: 'none' }
const LABEL: LabelBox = { halfWidth: 30, halfHeight: 8 }
const FLAT: LayoutOptions = { sheets: [], label: LABEL, flat: true }
const IN_3D: LayoutOptions = { sheets: [], label: LABEL }

describe('the line of a connector under the plate of its words', () => {
  it('stops at both sides of the plate in the flat view where the line climbs under it', () => {
    expect(layoutEdge(CLIMBING, PLAIN, FLAT).segments).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 70, y: 0, z: 0 },
      { x: 130, y: 200, z: 0 },
      { x: 200, y: 200, z: 0 },
    ])
  })

  it('leaves the gap on the climb itself in the 3D view, as tall as the words', () => {
    expect(layoutEdge(CLIMBING, PLAIN, IN_3D).segments).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 100, y: 0, z: 0 },
      { x: 100, y: 0, z: 0 },
      { x: 100, y: 92, z: 0 },
      { x: 100, y: 108, z: 0 },
      { x: 100, y: 200, z: 0 },
      { x: 100, y: 200, z: 0 },
      { x: 200, y: 200, z: 0 },
    ])
  })

  it('leaves the same gap in both views on a level, straight line', () => {
    expect(layoutEdge(LEVEL, PLAIN, FLAT)).toEqual(layoutEdge(LEVEL, PLAIN, IN_3D))
  })

  it('is cut at every place where it comes back under the plate, and runs on between them', () => {
    // Out to the right, back to the left 4 further down the page: the way back lies under the plate too.
    const back = routeAlong([{ x: 0, y: 0, z: 0 }, { x: 200, y: 0, z: 0 }, { x: 200, y: 0, z: 4 }, { x: 0, y: 0, z: 4 }], { x: 100, y: 0, z: 0 })
    expect(layoutEdge(back, PLAIN, FLAT).segments.map((p) => [p.x, p.z])).toEqual([[0, 0], [70, 0], [130, 0], [200, 0], [200, 0], [200, 4], [200, 4], [130, 4], [70, 4], [0, 4]])
  })

  it('is whole where no words are drawn, and gone where all of it lies under the plate', () => {
    expect(layoutEdge(CLIMBING, PLAIN, { ...FLAT, label: null }).drawnLength).toBe(400)
    const riser = routeAlong([{ x: 0, y: 0, z: 0 }, { x: 0, y: 200, z: 0 }])
    expect(layoutEdge(riser, PLAIN, FLAT).segments).toEqual([])
  })

  it('keeps the cut while the line draws itself', () => {
    expect(layoutEdge(CLIMBING, PLAIN, { ...FLAT, reveal: 0.9 }).segments).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 70, y: 0, z: 0 },
      { x: 130, y: 200, z: 0 },
      { x: 160, y: 200, z: 0 },
    ])
  })

  it('stands under a plate that is laid over the highest place of the line, heads and all', () => {
    const climbing = layoutEdge(CLIMBING, { ...PLAIN, arrowEnd: 'arrow' }, FLAT)
    expect(overLine(climbing)).toBeGreaterThan(200 + climbing.halfThickness)
    const level = layoutEdge(LEVEL, PLAIN, FLAT)
    expect(overLine(level)).toBe(level.labelAt.y + level.halfThickness + 1)
  })

  it('stands no higher than what is drawn of a line of which one end is shown', () => {
    const near = routeAlong([{ x: 0, y: 0, z: 0 }, { x: 300, y: 0, z: 0 }, { x: 300, y: 900, z: 0 }], { x: 60, y: 0, z: 0 })
    const half = layoutEdge(near, PLAIN, { ...FLAT, half: { shown: 'source', flat: true, spread: 240, sheet: 0 } })
    expect(half.labelShown).toBe(true)
    expect(half.reach.length).toBeGreaterThan(1)
    expect(overLine(half)).toBe(Math.max(...half.reach.map((p) => p.y)) + half.halfThickness + 1)
    expect(overLine(half)).toBeLessThan(900)
  })
})

/** How much of the drawn line lies inside the plate on the page, at any height. */
function underPlate(segments: readonly Vec3[], at: Vec3, { halfWidth, halfHeight }: LabelBox): number {
  let sum = 0
  for (let i = 0; i + 1 < segments.length; i += 2) {
    const [a, b] = [segments[i], segments[i + 1]]
    const step = Math.hypot(b.x - a.x, b.z - a.z) / 40
    for (let k = 0; k < 40; k++) {
      const t = (k + 0.5) / 40
      const inside = Math.abs(a.x + (b.x - a.x) * t - at.x) < halfWidth - 1 && Math.abs(a.z + (b.z - a.z) * t - at.z) < halfHeight - 1
      if (inside) sum += step
    }
  }
  return sum
}

/** Every diagram of an example, the diagrams inside its shapes too. */
function diagramsOf(example: ArchDocument): ArchDocument[] {
  return [example, ...Object.keys(subDiagramsOf(example)).map((id) => diagramAsDocument(example, id)!)]
}

/** The connectors of the examples whose words stand between two layers, and those of them whose own line runs under the words. */
function wordsBetweenLayers(options: Partial<LayoutOptions>): { all: string[]; struck: string[] } {
  const all: string[] = []
  const struck: string[] = []
  for (const { id } of SAMPLES) {
    for (const doc of diagramsOf(loadSample(id)!)) {
      const routes = getRoutes(doc)
      const layerOf = (node: ID) => doc.nodes[node].layerId
      for (const edge of Object.values(doc.edges)) {
        const route = routes.get(edge.id)
        const box = route && labelBox(edge.label, route.labelAt, connectorTextSize(edge, doc.settings))
        if (!route || !box || layerOf(edge.source.nodeId) === layerOf(edge.target.nodeId)) continue
        const label = { halfWidth: (box.maxX - box.minX) / 2, halfHeight: (box.maxZ - box.minZ) / 2 }
        const { segments, labelAt } = layoutEdge(route, edge.style, { sheets: [], label, ...options })
        all.push(`${id}: ${edge.id}`)
        if (underPlate(segments, labelAt, label) >= 4) struck.push(`${id}: ${edge.id}`)
      }
    }
  }
  return { all, struck }
}

describe('the examples in the flat view', () => {
  it('draw no connector between layers through its own words', () => {
    const { all, struck } = wordsBetweenLayers({ flat: true })
    expect(all.length).toBeGreaterThan(20)
    expect(struck).toEqual([])
  })
})
