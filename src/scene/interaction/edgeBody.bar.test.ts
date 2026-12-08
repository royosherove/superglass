import { describe, expect, it } from 'vitest'
import { createEdge } from '../../model/defaults'
import type { EdgeStyle, Vec3 } from '../../model/types'
import { arrowSize } from '../edges/look'
import { ON_LINE_PX, onDrawnConnector } from './edgeBody'
import type { DrawnConnector } from './edgeBody'
import type { Approach } from './pick'

/**
 * A bar as an end, under the pointer: a connector is as wide as its bar where the bar is, which is the last of
 * the line by the line's own width, and as wide as its line everywhere else.
 */

/** A connector 400 long from west to east, 2 wide. */
function connector(style: Partial<EdgeStyle> = {}): DrawnConnector {
  const edge = createEdge({ id: 'e', source: 'a', target: 'b' })
  return {
    edge: { label: '', style: { ...edge.style, width: 2, arrowStart: 'none', arrowEnd: 'none', ...style } },
    source: { x: 0, y: 5, z: 0 },
    target: { x: 400, y: 5, z: 0 },
  }
}

const at = (x: number): Vec3 => ({ x, y: 5, z: 0 })
const near = (point: Vec3, distance: number, atEnd = false): Approach => ({ t: 100, distance, point, atEnd })

describe('a bar as an end, under the pointer', () => {
  const half = arrowSize(2).width / 2

  it('is as wide as an arrowhead where the bar is: the last of the line, as long as the line is thick', () => {
    const barred = connector({ arrowEnd: 'bar' })
    // One world unit to the pixel. Out on the bar's wing, beside the last two units of the line.
    expect(half).toBeGreaterThan(4)
    expect(onDrawnConnector(barred, near(at(399), half), 1)).toBe(true)
    expect(onDrawnConnector(barred, near(at(398.5), half + ON_LINE_PX), 1)).toBe(true)
    expect(onDrawnConnector(barred, near(at(399), half + ON_LINE_PX + 0.5), 1)).toBe(false)
    // Three units from the end the bar is behind: there the connector is its line.
    expect(onDrawnConnector(barred, near(at(397), half), 1)).toBe(false)
    expect(onDrawnConnector(barred, near(at(397), 1 + ON_LINE_PX), 1)).toBe(true)
    expect(onDrawnConnector(barred, near(at(200), half), 1)).toBe(false)
    // And nothing of it at the other end, which has no bar.
    expect(onDrawnConnector(barred, near(at(1), half), 1)).toBe(false)
  })

  it('is so at the start as at the end, and a heavier line has a longer and a wider bar', () => {
    const barred = connector({ arrowStart: 'bar', arrowEnd: 'bar', width: 6 })
    const wide = arrowSize(6).width / 2
    expect(onDrawnConnector(barred, near(at(5), wide), 1)).toBe(true)
    expect(onDrawnConnector(barred, near(at(395), wide), 1)).toBe(true)
    expect(onDrawnConnector(barred, near(at(7), wide), 1)).toBe(false)
    expect(onDrawnConnector(barred, near(at(393), wide), 1)).toBe(false)
  })

  it('ends where the line ends, bar or no bar: beyond the shape\'s outline there is nothing of it', () => {
    const barred = connector({ arrowEnd: 'bar' })
    expect(onDrawnConnector(barred, near(at(400), 2, true), 1)).toBe(false)
  })

  it('leaves an arrowhead and a dot what they were', () => {
    expect(onDrawnConnector(connector({ arrowEnd: 'arrow' }), near(at(395), 6), 1)).toBe(true)
    expect(onDrawnConnector(connector({ arrowEnd: 'arrow' }), near(at(300), 6), 1)).toBe(false)
    expect(onDrawnConnector(connector({ arrowStart: 'dot' }), near(at(2), 5), 1)).toBe(true)
    expect(onDrawnConnector(connector({ arrowStart: 'dot' }), near(at(9), 5), 1)).toBe(false)
  })
})
