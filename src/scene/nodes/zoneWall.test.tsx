// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode } from 'react'
import { Box3, DoubleSide, FrontSide, Raycaster, Vector3 } from 'three'
import type { Material, Mesh, MeshStandardMaterial, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A zone is a low walled enclosure: what each of its three parts is painted
 * with and in which order it is drawn, on the stage of the rings' tests (ringStage.testkit.tsx): the real shape
 * components in a react-three-fiber scene with no graphics card behind it, on the real stores. And THE GUARD:
 * a rounded box is painted as it was before the zones got walls.
 */

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
// The stand-ins of the rings' tests, and a line that keeps where it runs: the outline of a selected zone is read by its height.
vi.mock('@react-three/drei', async () => ({
  ...(await import('./ringLooks.testkit')).drei,
  Line: ({ points, renderOrder }: { points: Vector3[]; renderOrder?: number }): ReactNode => (
    <mesh name="line" renderOrder={renderOrder} userData={{ points }} raycast={() => null}>
      <meshBasicMaterial transparent depthTest={false} depthWrite={false} />
    </mesh>
  ),
}))

import { nodeParts } from '../../geometry/shapes3d'
import type { BodyPart } from '../../geometry/shapes3d'
import { ZONE_WALL, zoneWallThick, zoneWallTop } from '../../geometry/zoneWall'
import { hoverColor, resolveStroke, selectionColor } from '../../model/colors'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { chooseZoneWalls, resetZoneWalls } from '../../ui/settings/zoneWallChoices'
import { frontmostHover } from '../interaction/pick'
import type { Ray3 } from '../interaction/pick'
import { DIMMED_OPACITY, HOVER_STROKE, SELECTED_EXTRA_STROKE, SELECTED_MIN_STROKE, ZONE_GRIP_INSIDE, ZONE_GRIP_OUTSIDE } from './constants'
import { closeStage, frame, mount, node, openStage, shape, state } from './ringStage.testkit'

const GREEN = '#2fc55e'

/** A rounded box with a line (the guard's), and the zones of the cases. */
function diagram(): ArchDocument {
  const doc = createDocument('Test')
  const layerId = doc.layers[0].id
  const add = (input: Parameters<typeof createNode>[0]) => {
    const made = createNode(input)
    doc.nodes[made.id] = made
  }
  add({ id: 'card', kind: 'roundedBox', layerId, x: -600, label: 'Pipeline', style: { strokeWidth: 2 } })
  // A runtime of 460 x 300 round a shape that stands 10 behind its south wall, and a zone in it.
  add({ id: 'runtime', kind: 'zone', layerId, x: 0, z: 0, label: 'Lead agent runtime', size: { width: 460, depth: 300 }, style: { fill: GREEN } })
  add({ id: 'agent', kind: 'box', layerId, x: -100, z: 104, label: 'Lead agent', size: { width: 80, depth: 40 } })
  add({ id: 'yard', kind: 'zone', layerId, x: 120, z: -20, label: 'Acme’s files', size: { width: 200, depth: 120 } })
  add({ id: 'strong', kind: 'zone', layerId, x: 1000, label: 'Strong wash', style: { opacity: 0.5 } })
  add({ id: 'bare', kind: 'zone', layerId, x: 2000, label: 'No line', style: { strokeWidth: 0 } })
  add({ id: 'frame', kind: 'zone', layerId, x: 3000, label: 'Dashed', style: { fill: '#e5383b', opacity: 0.05, dash: 'dashed' } })
  doc.layers.push(createLayer('Another layer', 1, 'l_other'))
  return doc
}

beforeEach(async () => {
  await openStage()
  useDoc.getState().setDocument(diagram())
})
afterEach(closeStage)

const PARTS: readonly BodyPart[] = ['fill', 'rim', 'trim']

/** Which part of its shape's body a mesh draws, whichever width the shape's line has at the moment; null for a mesh that is no part of the body. */
function partOf(id: string, mesh: Mesh): BodyPart | null {
  const { kind, size, style } = node(id)
  const widths = [style.strokeWidth, Math.max(style.strokeWidth + SELECTED_EXTRA_STROKE, SELECTED_MIN_STROKE), Math.max(style.strokeWidth, HOVER_STROKE)]
  for (const width of widths) {
    const built = nodeParts(kind, size, width, undefined, style.dash)
    const part = PARTS.find((name) => built[name] === mesh.geometry)
    if (part) return part
  }
  return null
}

interface Painted {
  part: BodyPart
  material: string
  color: string
  opacity: number
  transparent: boolean
  depthWrite: boolean
  side: number
  order: number
}

/** The body of a shape as it is painted now: its parts in the order they are mounted. */
function painted(id: string): Painted[] {
  const found: Painted[] = []
  for (const child of shape(id).children as Object3D[]) {
    const mesh = child as Mesh
    if (!mesh.isMesh || !mesh.visible) continue
    const part = partOf(id, mesh)
    if (!part) continue
    const material = mesh.material as Material & Partial<Pick<MeshStandardMaterial, 'color'>>
    found.push({
      part,
      material: material.type,
      color: `#${material.color?.getHexString()}`,
      opacity: Math.round(material.opacity * 1000) / 1000,
      transparent: material.transparent,
      depthWrite: material.depthWrite,
      side: material.side,
      order: mesh.renderOrder,
    })
  }
  return found
}

function select(ids: string[]): void {
  act(() => useUI.setState({ selection: { nodeIds: ids, edgeIds: [] } }))
  frame()
}

function pointAt(id: string | null): void {
  act(() => useUI.setState({ hoveredNodeId: id }))
  frame()
}

describe('the guard: a rounded box is painted as it was before the zones got walls', () => {
  it('at rest, selected and pointed at: each part’s material, colour, strength, depth write, side and order', () => {
    mount(['card'])
    const rest = painted('card')
    select(['card'])
    const selected = painted('card')
    select([])
    pointAt('card')
    expect({ rest, selected, pointedAt: painted('card') }).toMatchInlineSnapshot(`
      {
        "pointedAt": [
          {
            "color": "#ffffff",
            "depthWrite": true,
            "material": "MeshStandardMaterial",
            "opacity": 1,
            "order": 0,
            "part": "fill",
            "side": 0,
            "transparent": false,
          },
          {
            "color": "#ffd98a",
            "depthWrite": true,
            "material": "MeshBasicMaterial",
            "opacity": 1,
            "order": 0,
            "part": "rim",
            "side": 0,
            "transparent": false,
          },
        ],
        "rest": [
          {
            "color": "#ffffff",
            "depthWrite": true,
            "material": "MeshStandardMaterial",
            "opacity": 1,
            "order": 0,
            "part": "fill",
            "side": 0,
            "transparent": false,
          },
          {
            "color": "#949494",
            "depthWrite": true,
            "material": "MeshStandardMaterial",
            "opacity": 1,
            "order": 0,
            "part": "rim",
            "side": 0,
            "transparent": false,
          },
        ],
        "selected": [
          {
            "color": "#ffffff",
            "depthWrite": true,
            "material": "MeshStandardMaterial",
            "opacity": 1,
            "order": 0,
            "part": "fill",
            "side": 0,
            "transparent": false,
          },
          {
            "color": "#ffb627",
            "depthWrite": true,
            "material": "MeshBasicMaterial",
            "opacity": 1,
            "order": 0,
            "part": "rim",
            "side": 0,
            "transparent": false,
          },
        ],
      }
    `)
  })
})

/** The three parts of a zone at rest: its floor, the line on its wall's top, its wall. */
function atRest(id: string, rank = 0, dim = 1): Painted[] {
  const zone = node(id)
  const background = useDoc.getState().doc.settings.background
  const hex = (color: string) => color.toLowerCase()
  return [
    { part: 'fill', material: 'MeshStandardMaterial', color: hex(zone.style.fill), opacity: round(zone.style.opacity * dim), transparent: true, depthWrite: false, side: FrontSide, order: ZONE_WALL.order + rank * ZONE_WALL.orderStep },
    { part: 'rim', material: 'MeshStandardMaterial', color: hex(resolveStroke(zone, background)), opacity: round(ZONE_WALL.line * dim), transparent: true, depthWrite: false, side: FrontSide, order: ZONE_WALL.orderLine + rank * ZONE_WALL.orderStep },
    { part: 'trim', material: 'MeshStandardMaterial', color: hex(zone.style.fill), opacity: round(ZONE_WALL.face * dim), transparent: true, depthWrite: false, side: DoubleSide, order: ZONE_WALL.order + rank * ZONE_WALL.orderStep },
  ]
}

const round = (value: number) => Math.round(value * 1000) / 1000

describe('a zone is painted as a walled enclosure', () => {
  it('at rest: the floor as it was, the wall in the zone’s own colour at the face’s strength and from both sides, the line in the edge’s colour; no part writes depth; floor and wall at -1, the line at -0.5', () => {
    mount(['runtime'])
    expect(painted('runtime')).toEqual(atRest('runtime'))
    expect(painted('runtime').map((part) => [part.part, part.opacity, part.order])).toEqual([
      ['fill', 0.16, -1],
      ['rim', 0.9, -0.5],
      ['trim', 0.38, -1],
    ])
  })

  it('the wall is drawn from both sides in one draw, not two', () => {
    mount(['runtime'])
    const wall = shape('runtime').children.find((child) => partOf('runtime', child as Mesh) === 'trim') as Mesh
    expect((wall.material as Material).forceSinglePass).toBe(true)
    const floor = shape('runtime').children.find((child) => partOf('runtime', child as Mesh) === 'fill') as Mesh
    expect((floor.material as Material).forceSinglePass).toBe(false)
  })

  it('dimmed, on a layer out of focus: every part as much fainter as the floor, and still none writes depth', () => {
    mount(['runtime'])
    act(() => useUI.setState({ focusLayerIds: ['l_other'] }))
    frame()
    expect(painted('runtime')).toEqual(atRest('runtime', 0, DIMMED_OPACITY))
  })

  it('SELECTED: the line is flat in the selection’s colour at the line’s strength; no part writes depth and the orders are as at rest', () => {
    mount(['runtime'])
    select(['runtime'])
    const [floor, line, wall] = atRest('runtime')
    expect(painted('runtime')).toEqual([floor, { ...line, material: 'MeshBasicMaterial', color: selectionColor(useDoc.getState().doc.settings.background).toLowerCase() }, wall])
    expect(painted('runtime').map((part) => part.depthWrite)).toEqual([false, false, false])
  })

  it('POINTED AT: the line is flat in the hover’s colour at the line’s strength; no part writes depth and the orders are as at rest', () => {
    mount(['runtime'])
    pointAt('runtime')
    const [floor, line, wall] = atRest('runtime')
    expect(painted('runtime')).toEqual([floor, { ...line, material: 'MeshBasicMaterial', color: hoverColor(useDoc.getState().doc.settings.background).toLowerCase() }, wall])
    expect(painted('runtime').map((part) => part.depthWrite)).toEqual([false, false, false])
  })

  it('a zone in a zone is drawn a step after the zone round it, floor, wall and line', () => {
    mount(['runtime', 'yard'])
    expect(painted('runtime')).toEqual(atRest('runtime', 0))
    expect(painted('yard')).toEqual(atRest('yard', 1))
    expect(painted('yard').map((part) => round(part.order))).toEqual([-0.99, -0.49, -0.99])
  })

  it('a zone that says a dash: its floor as it was and, where the wall would be, its dashes flat in the zone’s own colour at the line’s strength, from both sides; no part writes depth', () => {
    mount(['frame'])
    const [floor] = atRest('frame')
    expect(painted('frame')).toEqual([floor, { ...floor, part: 'trim', material: 'MeshBasicMaterial', opacity: ZONE_WALL.line, side: DoubleSide }])
  })

  it('a wash of 0.5 makes the wall stronger by as much: 0.72, and still see-through', () => {
    mount(['strong'])
    const [floor, line, wall] = painted('strong')
    expect([floor.opacity, line.opacity, wall.opacity]).toEqual([0.5, 0.9, 0.72])
    expect([floor.depthWrite, line.depthWrite, wall.depthWrite]).toEqual([false, false, false])
  })

  it('on a layer out of focus the wall keeps the strength of the zone’s own wash, fainter by as much as the floor', () => {
    mount(['strong'])
    act(() => useUI.setState({ focusLayerIds: ['l_other'] }))
    frame()
    const [floor, line, wall] = painted('strong')
    expect([floor.opacity, line.opacity, wall.opacity]).toEqual([0.5, 0.9, 0.72].map((strength) => round(strength * DIMMED_OPACITY)))
  })

  it('with a line of 0 there is no line: the floor and the wall alone', () => {
    mount(['bare'])
    expect(painted('bare').map((part) => part.part)).toEqual(['fill', 'trim'])
    expect(painted('bare')[1]).toEqual(atRest('bare')[2])
  })
})

/** The box a mesh's geometry stands in, in the shape's own frame. */
function boxOf(mesh: Mesh): Box3 {
  mesh.geometry.computeBoundingBox()
  return new Box3().copy(mesh.geometry.boundingBox ?? new Box3())
}

/** The invisible solid a press on a zone hits. */
function gripOf(id: string): Mesh {
  const grip = shape(id).children.find((child) => (child as Mesh).isMesh && !child.visible) as Mesh | undefined
  if (!grip) throw new Error(`No solid to press on ${id}`)
  return grip
}

/** A ray from a low camera south of the runtime onto its south wall's outer face, at this x. */
function lowRay(x: number): Ray3 {
  const { position, size } = node('runtime')
  const origin = new Vector3(x, 60, position.z + size.depth / 2 + 400)
  // Aimed at the middle of the wall's outer face.
  const direction = new Vector3(x, ZONE_WALL.height / 2, position.z + size.depth / 2).sub(origin).normalize()
  return { origin: { x: origin.x, y: origin.y, z: origin.z }, direction: { x: direction.x, y: direction.y, z: direction.z } }
}

/** A ray from a camera that stands UNDER the runtime's foot (a zone on a layer above the eye), rising onto its south wall's outer face at this x. */
function risingRay(x: number): Ray3 {
  const { position, size } = node('runtime')
  const origin = new Vector3(x, -20, position.z + size.depth / 2 + 400)
  const direction = new Vector3(x, 5, position.z + size.depth / 2).sub(origin).normalize()
  return { origin: { x: origin.x, y: origin.y, z: origin.z }, direction: { x: direction.x, y: direction.y, z: direction.z } }
}

/**
 * A ray from a camera 45 degrees over the sheet, south of the runtime, through the place of the runtime's floor
 * that lies `inside` its south edge (a place beyond the north edge is on the far wall), at this x.
 */
function rayOntoFloor(x: number, inside: number): Ray3 {
  const { position, size } = node('runtime')
  const z = position.z + size.depth / 2 - inside
  return { origin: { x, y: 300, z: z + 300 }, direction: { x: 0, y: -Math.SQRT1_2, z: -Math.SQRT1_2 } }
}

/**
 * A press along this ray: which of these shapes the scene says the ray meets, nearest first (the nearest takes
 * the press: the stage hands a press to what the ray meets first), and which of them the pointer's own rule puts
 * in front (what lights up under a resting pointer).
 */
function pressed(ray: Ray3, ids: readonly string[]): { met: string[]; front: string | null } {
  state().scene.updateMatrixWorld(true)
  const caster = new Raycaster(new Vector3(ray.origin.x, ray.origin.y, ray.origin.z), new Vector3(ray.direction.x, ray.direction.y, ray.direction.z))
  const nearest = (id: string) => Math.min(...caster.intersectObject(shape(id), true).map((hit) => hit.distance))
  const met = ids.filter((id) => Number.isFinite(nearest(id))).sort((a, b) => nearest(a) - nearest(b))
  return { met, front: frontmostHover({ doc: useDoc.getState().doc, inert: () => false, ray, nodeIds: met, edgeIds: [], routeOf: () => undefined }).nodeId }
}

describe('a zone is picked as a wall', () => {
  it('what a press hits is the band along the border as a solid: as far inside the outline as the wall is wide, 5 outside, from the foot to the wall’s top', () => {
    mount(['runtime'])
    const { size } = node('runtime')
    const box = boxOf(gripOf('runtime'))
    expect([box.min.x, box.min.y, box.min.z]).toEqual([-size.width / 2 - ZONE_GRIP_OUTSIDE, 0, -size.depth / 2 - ZONE_GRIP_OUTSIDE])
    expect([box.max.x, box.max.y, box.max.z]).toEqual([size.width / 2 + ZONE_GRIP_OUTSIDE, zoneWallTop(size), size.depth / 2 + ZONE_GRIP_OUTSIDE])
    state().scene.updateMatrixWorld(true)
    const down = (x: number, z: number) => new Raycaster(new Vector3(x, 500, z), new Vector3(0, -1, 0)).intersectObject(gripOf('runtime'), true).length > 0
    // From above: the band takes the press, the ground within stays free for what stands in the zone.
    expect(zoneWallThick(size)).toBeGreaterThan(ZONE_GRIP_INSIDE)
    expect(down(0, size.depth / 2 - zoneWallThick(size) + 1)).toBe(true)
    expect(down(0, size.depth / 2 + ZONE_GRIP_OUTSIDE - 1)).toBe(true)
    expect(down(0, size.depth / 2 - zoneWallThick(size) - 1)).toBe(false)
    expect(down(0, 0)).toBe(false)
  })

  it('a press on the wall’s face from a low camera reaches the zone where no shape stands within 40 behind it', () => {
    mount(['runtime', 'agent', 'yard'])
    expect(pressed(lowRay(100), ['runtime', 'agent', 'yard'])).toEqual({ met: ['runtime'], front: 'runtime' })
  })

  it('where the zone’s own floor is seen through the near wall’s top the press is the floor’s; on the wall’s outer face and its foot it is the zone’s', () => {
    mount(['runtime'])
    const takesTheZone = (inside: number) => pressed(rayOntoFloor(100, inside), ['runtime']).met.length > 0
    // The usual wall is 16 wide and 16 high: from 45 degrees its outer face covers the floor's first 16, its top the next 16.
    expect([4, 10, 15].map(takesTheZone)).toEqual([true, true, true])
    expect([17, 24, 30, 40].map(takesTheZone)).toEqual([false, false, false, false])
  })

  it('the far wall’s top and inner face take the zone: no floor of the zone is seen through them', () => {
    mount(['runtime'])
    const beyondTheNorthEdge = (by: number) => node('runtime').size.depth + by
    // The ray comes down outside the zone, north of it: on its way it met the far wall's inner face (2) or its top (10).
    expect([2, 10].map((by) => pressed(rayOntoFloor(100, beyondTheNorthEdge(by)), ['runtime']).met)).toEqual([['runtime'], ['runtime']])
  })

  it('a press through the near wall onto a shape 10 behind it takes the shape, as on main: what is seen through a zone is what is aimed at', () => {
    mount(['runtime', 'agent', 'yard'])
    const { position, size } = node('agent')
    const behindTheWall = node('runtime').size.depth / 2 - ZONE_WALL.thick - (position.z + size.depth / 2)
    expect(behindTheWall).toBe(10)
    expect(pressed(lowRay(-100), ['runtime', 'agent', 'yard'])).toEqual({ met: ['agent', 'runtime'], front: 'agent' })
  })

  it('the wall’s solid answers a ray where the ray comes down to the zone’s ground, not at the wall’s face: what is seen through the wall is nearer', () => {
    mount(['runtime'])
    state().scene.updateMatrixWorld(true)
    const ray = lowRay(100)
    const origin = new Vector3(ray.origin.x, ray.origin.y, ray.origin.z)
    const direction = new Vector3(ray.direction.x, ray.direction.y, ray.direction.z)
    const [hit] = new Raycaster(origin, direction).intersectObject(gripOf('runtime'), true)
    // The ray meets the outer face 5 outside the outline; it is answered at the ground, further on.
    expect(hit.point.z).toBeCloseTo(node('runtime').size.depth / 2 + ZONE_GRIP_OUTSIDE, 3)
    expect(hit.distance).toBeCloseTo(-ray.origin.y / ray.direction.y, 6)
    expect(hit.distance).toBeGreaterThan(origin.distanceTo(hit.point))
    // From straight above the band is answered at the ground too: under everything that stands on the zone.
    const [above] = new Raycaster(new Vector3(0, 500, node('runtime').size.depth / 2 - 4), new Vector3(0, -1, 0)).intersectObject(gripOf('runtime'), true)
    expect(above.distance).toBe(500)
  })

  it('from a camera under the zone’s foot too, a press through the near wall onto a shape 10 behind it takes the shape', () => {
    mount(['runtime', 'agent', 'yard'])
    const ray = risingRay(-100)
    expect(ray.direction.y).toBeGreaterThan(0)
    expect(pressed(ray, ['runtime', 'agent', 'yard']).met).toEqual(['agent', 'runtime'])
  })

  it('a rising ray is answered where it leaves the space over the zone, behind everything that stands in it; with no shape on its way the press is the zone’s', () => {
    mount(['runtime', 'agent', 'yard'])
    state().scene.updateMatrixWorld(true)
    const ray = risingRay(100)
    const origin = new Vector3(ray.origin.x, ray.origin.y, ray.origin.z)
    const [hit] = new Raycaster(origin, new Vector3(ray.direction.x, ray.direction.y, ray.direction.z)).intersectObject(gripOf('runtime'), true)
    const { position, size } = node('runtime')
    const farSide = position.z - size.depth / 2 - ZONE_GRIP_OUTSIDE
    expect(hit.distance).toBeCloseTo((farSide - ray.origin.z) / ray.direction.z, 6)
    expect(pressed(ray, ['runtime', 'agent']).met).toEqual(['runtime'])
    // The yard, a zone in the zone, stands on that ray's way since the walls are 16 high: its wall is met first.
    expect(pressed(ray, ['runtime', 'agent', 'yard']).met).toEqual(['yard', 'runtime'])
  })

  it('a zone turned by 30 degrees answers a rising ray where the ray leaves its turned footprint', () => {
    useDoc.getState().updateNode('runtime', { rotation: 30 })
    mount(['runtime'])
    state().scene.updateMatrixWorld(true)
    const origin = new Vector3(0, -20, 600)
    const direction = new Vector3(0, 0.05, -1).normalize()
    const [hit] = new Raycaster(origin, direction).intersectObject(gripOf('runtime'), true)
    // Along the turned zone's depth the ray runs at 30 degrees: it leaves through the far long side.
    const farSide = (node('runtime').size.depth / 2 + ZONE_GRIP_OUTSIDE) / Math.cos(Math.PI / 6)
    expect(hit.distance * -direction.z).toBeCloseTo(600 + farSide, 6)
  })
})

describe('a zone is selected as a wall', () => {
  /** The heights the outline of a marked shape runs at, in the shape's own frame. */
  const outlineHeights = (id: string) => {
    const lines = shape(id).getObjectsByProperty('name', 'line') as Object3D[]
    return [...new Set(lines.flatMap((line) => (line.userData.points as Vector3[]).map((point) => point.y)))]
  }

  it('the outline of a selected zone runs on the wall’s top, not at the floor', () => {
    mount(['runtime'])
    select(['runtime'])
    expect(outlineHeights('runtime')).toEqual([zoneWallTop(node('runtime').size)])
    expect(zoneWallTop(node('runtime').size)).toBe(16)
  })

  it('and so does the outline of a zone that is pointed at; a box keeps its outline on its own top', () => {
    mount(['runtime', 'agent'])
    pointAt('runtime')
    expect(outlineHeights('runtime')).toEqual([16])
    pointAt('agent')
    expect(outlineHeights('agent')).toEqual([node('agent').size.height])
  })

  it('the wall is as thick selected as at rest: only the line on its top widens', () => {
    mount(['runtime'])
    const wallAtRest = shape('runtime').children.find((child) => partOf('runtime', child as Mesh) === 'trim') as Mesh
    const atRestBox = boxOf(wallAtRest)
    select(['runtime'])
    const wall = shape('runtime').children.find((child) => partOf('runtime', child as Mesh) === 'trim') as Mesh
    expect(boxOf(wall)).toEqual(atRestBox)
  })

  describe('with a person’s own size of the walls (Settings, "Zone walls")', () => {
    afterEach(() => act(() => resetZoneWalls()))

    /** The meshes of a mounted shape that are drawn. */
    const drawn = (id: string) => (shape(id).children as Mesh[]).filter((child) => child.isMesh && child.visible)
    const tallest = (id: string) => Math.max(...drawn(id).map((mesh) => boxOf(mesh).max.y))
    const choose = (...choice: Parameters<typeof chooseZoneWalls>): void => {
      act(() => chooseZoneWalls(...choice))
      frame()
    }

    it('at the least and the most size a press belongs to the wall where the wall is drawn, and to the floor where the floor is seen: a box begun just inside the wall is a box', () => {
      mount(['runtime'])
      const takesTheZone = (inside: number) => pressed(rayOntoFloor(100, inside), ['runtime']).met.length > 0
      // Small: the wall is 4 wide and high, and the grip its own 12: the floor begins 12 inside.
      choose('size', 'small')
      expect([2, 6, 11].map(takesTheZone)).toEqual([true, true, true])
      expect([13, 16, 20, 30].map(takesTheZone)).toEqual([false, false, false, false])
      // Extra large: 24 wide and high. Its outer face covers the floor's first 24 from 45 degrees; past it the floor is seen.
      choose('size', 'extraLarge')
      expect([4, 16, 23].map(takesTheZone)).toEqual([true, true, true])
      expect([25, 30, 40, 50].map(takesTheZone)).toEqual([false, false, false, false])
    })

    it('the stage follows a choice at once: the wall, the solid a press hits and the outline of a selected zone stand 8 high at Medium and 24 at Extra large', () => {
      mount(['runtime'])
      select(['runtime'])
      expect([tallest('runtime'), boxOf(gripOf('runtime')).max.y, outlineHeights('runtime')]).toEqual([16, 16, [16]])
      choose('size', 'medium')
      expect([tallest('runtime'), boxOf(gripOf('runtime')).max.y, outlineHeights('runtime')]).toEqual([8, 8, [8]])
      choose('size', 'extraLarge')
      expect([tallest('runtime'), boxOf(gripOf('runtime')).max.y, outlineHeights('runtime')]).toEqual([24, 24, [24]])
    })

    it('never shown, a zone is the flat frame it was: its floor and a solid line on it, no wall, drawn with every other shape; a press and the outline are at the slab’s top', () => {
      mount(['runtime'])
      choose('shown', 'never')
      const { size, style } = node('runtime')
      expect(drawn('runtime').map((mesh) => [mesh.renderOrder, (mesh.material as Material).opacity])).toEqual([
        [0, style.opacity],
        [0, 1],
      ])
      select(['runtime'])
      expect([tallest('runtime'), boxOf(gripOf('runtime')).max.y, outlineHeights('runtime')]).toEqual([size.height, size.height, [size.height]])
    })

    it('a box is the same box whatever the walls', () => {
      mount(['agent'])
      const before = drawn('agent').map((mesh) => mesh.geometry)
      choose('size', 'small')
      expect(drawn('agent').map((mesh) => mesh.geometry)).toEqual(before)
    })
  })
})
