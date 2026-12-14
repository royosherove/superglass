import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { footprintCorners } from '../../model/geometry'
import type { Vec3 } from '../../model/types'
import { TAB_REACH } from '../stage/bounds'
import { layerSheet } from '../stage/sheets/sheetBox'
import { heightOverTheTop, layerPoints } from './fromTheTop'
import type { View } from './fromTheTop'

/** From how high a layer that comes back glides in: the least height that takes it over the top edge of the stage. */

const minus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x })
const unit = (a: Vec3): Vec3 => {
  const length = Math.hypot(a.x, a.y, a.z)
  return { x: a.x / length, y: a.y / length, z: a.z / length }
}

/** A lens at `eye` that looks at the middle of the ground, on a stage 800 by 600 pixels whose height it fills over 40 degrees; `up` is what it holds upright. */
function lens(eye: Vec3, up: Vec3 = { x: 0, y: 1, z: 0 }): View {
  const ahead = unit(minus({ x: 0, y: 0, z: 0 }, eye))
  const right = unit(cross(ahead, up))
  const above = cross(right, ahead)
  const reach = 300 / Math.tan((20 * Math.PI) / 180)
  const draws: View['draws'] = (point) => {
    const from = minus(point, eye)
    const depth = dot(from, ahead)
    return depth > 0 ? { x: 400 + (dot(from, right) / depth) * reach, y: 300 - (dot(from, above) / depth) * reach } : null
  }
  return { width: 800, height: 600, draws }
}

/** A flat view: a height moves nothing on the page. */
const flat: View = { width: 800, height: 600, draws: (point) => ({ x: 400 + point.x, y: 300 + point.z }) }

/** The corners of a sheet 400 wide and 300 deep about the middle of the ground. */
const sheet: Vec3[] = [-200, 200].flatMap((x) => [-150, 150].map((z) => ({ x, y: 0, z })))
const raised = (by: number): Vec3[] => sheet.map((corner) => ({ ...corner, y: corner.y + by }))

describe('the height from which a layer comes down from the top of the stage', () => {
  it('is the least at which the view draws every corner over the top edge: a little lower one of them is still under it', () => {
    const view = lens({ x: 0, y: 700, z: 900 })
    const height = heightOverTheTop(sheet, [view])
    expect(height).not.toBeNull()
    for (const corner of raised(height ?? 0)) expect(view.draws(corner)?.y).toBeLessThan(0)
    expect(raised((height ?? 0) * 0.95).some((corner) => (view.draws(corner)?.y ?? 0) >= 0)).toBe(true)
  })

  it('is nought for corners that the view draws over the top edge where they stand', () => {
    expect(heightOverTheTop(raised(5000), [lens({ x: 0, y: 700, z: 900 })])).toBe(0)
  })

  it('is the greater one of two views: the view as it is and the view as it will stand both begin with the layer out of sight', () => {
    const near = lens({ x: 0, y: 350, z: 450 })
    const far = lens({ x: 0, y: 1400, z: 1800 })
    const each = [heightOverTheTop(sheet, [near]) ?? 0, heightOverTheTop(sheet, [far]) ?? 0]
    expect(each[0]).not.toBe(each[1])
    expect(heightOverTheTop(sheet, [near, far])).toBe(Math.max(...each))
  })

  it('is none in a flat view, where a height does not show on the page', () => {
    expect(heightOverTheTop(sheet, [flat])).toBeNull()
    expect(heightOverTheTop(sheet, [lens({ x: 0, y: 700, z: 900 }), flat])).toBeNull()
  })

  it('is none looking straight down through a lens: the near corners pass behind the lens and never cross the top edge', () => {
    expect(heightOverTheTop(sheet, [lens({ x: 0, y: 1200, z: 0 }, { x: 0, y: 0, z: -1 })])).toBeNull()
  })

  it('asks nothing of a point that a close view shows at no height: it lies below the stage and passes behind the lens', () => {
    const close = lens({ x: 0, y: 400, z: 300 })
    const behindTheFoot: Vec3 = { x: 0, y: 0, z: 500 }
    expect(close.draws(behindTheFoot)?.y).toBeGreaterThan(600)
    expect(heightOverTheTop([behindTheFoot], [close])).toBe(0)
    expect(heightOverTheTop([...sheet, behindTheFoot], [close])).toBe(heightOverTheTop(sheet, [close]))
    expect(heightOverTheTop(sheet, [close])).toBeGreaterThan(0)
  })

  it('counts a point that the view does not show where it stands and shows on its way up: it is over the top edge at first too', () => {
    const close = lens({ x: 0, y: 400, z: 300 })
    const belowTheStage: Vec3 = { x: 0, y: 0, z: 200 }
    expect(close.draws(belowTheStage)?.y).toBeGreaterThan(600)
    const height = heightOverTheTop([belowTheStage], [close]) ?? 0
    expect(height).toBeGreaterThan(0)
    expect(close.draws({ ...belowTheStage, y: height })?.y).toBeLessThan(0)
  })

  it('is none with no view to ask, and nought with nothing that comes back', () => {
    expect(heightOverTheTop(sheet, [])).toBeNull()
    expect(heightOverTheTop([], [flat])).toBe(0)
  })
})

describe('the points of the layers that come back', () => {
  it('are those of each layer\'s sheet at its height, from corner to corner as far as its name reaches, and the corners of the base of each shape', () => {
    const doc = createDocument('Points')
    doc.layers = [createLayer('Data', 0, 'base'), createLayer('Services', 1, 'mid')]
    doc.groundLayerId = 'base'
    doc.settings.layerSpacing = 240
    doc.nodes = { low: createNode({ id: 'low', layerId: 'base' }), up: createNode({ id: 'up', layerId: 'mid' }) }
    const rect = layerSheet(doc, 'mid')
    const points = layerPoints(doc, { layers: ['mid'], shapes: ['up'] })
    for (const x of [rect.minX, rect.maxX]) for (const z of [rect.minZ - TAB_REACH, rect.maxZ + TAB_REACH]) expect(points).toContainEqual({ x, y: 240, z })
    for (const corner of footprintCorners(doc.nodes.up)) expect(points).toContainEqual({ x: corner.x, y: 240, z: corner.z })
    for (const point of points) expect([point.y, point.x >= rect.minX, point.x <= rect.maxX]).toEqual([240, true, true])
    expect(layerPoints(doc, { layers: [], shapes: [] })).toEqual([])
  })
})
