// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { registerShapeTheme } from '../../art'
import { measurePath, pointAtDistance, roundCorners, tangentAtDistance } from '../../geometry/path'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { getRoutes, ROUTE_METRICS } from '../../geometry/routing'
import { FILLS_ITS_SQUARE, fromTheOutline, insideThePicture, rowOfThree, WIDE_AND_LOW } from '../../geometry/testing/onThePicture'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../model/types'
import { useDrawnRoutes } from '../handles/carried'
import { layoutEdge } from './layout'
import type { HeadPlacement } from './layout'
import { arrowSize } from './look'

/** The arrowhead at the end of a connector: its tip on the outline that its shape is drawn with, and nothing of it under the shape. */

/** A set of this file's own, laid twice under one id: a picture that came later takes the place of the first. */
const SET = { id: 'x-headrows', name: 'Head rows', description: '' }

/** The head that the layout gives the end of `long`, for a line that wide. */
function headOf(route: RoutedEdge, width: number): HeadPlacement {
  const { heads } = layoutEdge(route, { width, dash: 'solid', arrowStart: 'none', arrowEnd: 'arrow' }, { sheets: [], label: null })
  expect(heads).toHaveLength(1)
  return heads[0]
}

/** The tip of a head that lies flat, the middle of its base and the two corners of its base. */
function cornersOf({ at, direction, length, width }: HeadPlacement): Vec3[] {
  const base = { x: at.x - direction.x * length, y: at.y, z: at.z - direction.z * length }
  const across = { x: (-direction.z * width) / 2, z: (direction.x * width) / 2 }
  return [at, base, { ...base, x: base.x + across.x, z: base.z + across.z }, { ...base, x: base.x - across.x, z: base.z - across.z }]
}

function expectHeadOnOutline(head: HeadPlacement, shape: NodeItem): void {
  expect(fromTheOutline(shape, head.at)).toBeLessThan(1e-6)
  expect(Math.max(...cornersOf(head).map((corner) => insideThePicture(shape, corner)))).toBeLessThan(1e-6)
}

const lastLeg = ({ points }: RoutedEdge): number => Math.hypot(points[points.length - 1].x - points[points.length - 2].x, points[points.length - 1].z - points[points.length - 2].z)

describe('the head of a connector that ends on a picture', () => {
  it('is drawn again from the route of now when another picture comes, with no change of the document', () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    registerShapeTheme(SET, { gate: FILLS_ITS_SQUARE, kiln: WIDE_AND_LOW })
    const doc: ArchDocument = rowOfThree(SET.id)
    const seen: Array<ReadonlyMap<ID, RoutedEdge>> = []
    function Reader() {
      seen.push(useDrawnRoutes(doc))
      return null
    }
    const root = createRoot(document.createElement('div'))
    act(() => root.render(createElement(Reader)))
    expect(seen).toHaveLength(1)
    expectHeadOnOutline(headOf(seen[0].get('long')!, 2.5), doc.nodes.third)

    act(() => void registerShapeTheme(SET, { kiln: FILLS_ITS_SQUARE }))
    expect(seen).toHaveLength(2)
    expect(seen[1]).not.toBe(seen[0])
    expect(seen[1]).toBe(getRoutes(doc))
    // The head that was laid for the low picture lies whole under the one that fills the square.
    expect(Math.min(...cornersOf(headOf(seen[0].get('long')!, 2.5)).map((corner) => insideThePicture(doc.nodes.third, corner)))).toBeGreaterThan(3)
    expectHeadOnOutline(headOf(seen[1].get('long')!, 2.5), doc.nodes.third)

    // A set that brings no picture of this drawing: the same routes.
    act(() => void registerShapeTheme({ id: 'x-headrows-other', name: 'Other', description: '' }, { gate: WIDE_AND_LOW }))
    expect(seen[seen.length - 1]).toBe(seen[1])
    act(() => root.unmount())
  })
})

describe('the head of a connector whose last leg is shorter than the head', () => {
  /** A route laid from numbers: up from the first box, a run 14 units over the row, down onto the third, its corners rounded as the router rounds them. */
  function overTheRow(): RoutedEdge {
    const points = [
      { x: 440, y: 9, z: 192 },
      { x: 440, y: 9, z: 178 },
      { x: 880, y: 9, z: 178 },
      { x: 880, y: 9, z: 192 },
    ]
    const samples = roundCorners(points, ROUTE_METRICS.cornerRadius)
    const path = measurePath(samples)
    return {
      id: 'long',
      points,
      samples,
      length: path.length,
      pointAt: (t) => pointAtDistance(path, t * path.length),
      tangentAt: (t) => tangentAtDistance(path, t * path.length),
      labelAt: pointAtDistance(path, path.length / 2),
      sourceSide: 'n',
      targetSide: 'n',
    }
  }

  it.each([2.5, 6])('lies with its tip on the outline and nothing of it inside the shape, for a line %s wide', (width) => {
    const route = overTheRow()
    expect(lastLeg(route)).toBe(14)
    expect(arrowSize(width).length).toBeGreaterThan(14)
    expectHeadOnOutline(headOf(route, width), rowOfThree(null).nodes.third)
  })
})
