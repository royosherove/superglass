// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode } from 'react'
import { Box3, DoubleSide, FrontSide } from 'three'
import type { BufferGeometry, Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A zone with corner brackets as its frame, on the stage of the rings' tests (ringStage.testkit.tsx): the real
 * shape components on the real stores. What is checked is what its parts are painted with, where the outline of a
 * marked zone runs, what a press hits, and that the pen of a set that draws lines by hand leaves it exact.
 */

/** How often the pen was asked for an outline. */
const pen = vi.hoisted(() => ({ asked: 0 }))

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
// The stand-ins of the rings' tests, and a line that keeps where it runs: the outline of a marked zone is read by its points.
vi.mock('@react-three/drei', async () => ({
  ...(await import('./ringLooks.testkit')).drei,
  Line: ({ points, renderOrder }: { points: Vector3[]; renderOrder?: number }): ReactNode => (
    <mesh name="line" renderOrder={renderOrder} userData={{ points }} raycast={() => null}>
      <meshBasicMaterial transparent depthTest={false} depthWrite={false} />
    </mesh>
  ),
}))
vi.mock('../../freehand/outline', async (original) => {
  const real = await original<typeof import('../../freehand/outline')>()
  return {
    ...real,
    freehandOutline: (...call: Parameters<typeof real.freehandOutline>) => {
      pen.asked++
      return real.freehandOutline(...call)
    },
  }
})

import { freehandSet } from '../../freehand/on'
import { nodeParts } from '../../geometry/shapes3d'
import type { BodyPart } from '../../geometry/shapes3d'
import { NO_ZONE_WALLS, ZONE_WALL, zoneDashPaint, zoneDashTop } from '../../geometry/zoneWall'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { BRACKETS, zoneFrame } from '../../model/zoneWords'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { chooseZoneWalls, resetZoneWalls, zoneWallsInUse } from '../../ui/settings/zoneWallChoices'
import { LINE_BY_HAND } from './freehandLine'
import { closeStage, frame, mount, node, openStage, shape } from './ringStage.testkit'

const TEAL = '#1f8a8a'
const SIZE = { width: 440, depth: 300 }

/** Four zones of one size and colour: one with brackets, one that says brackets and a dash, a solid one and a dashed one. */
function diagram(): ArchDocument {
  const doc = createDocument('Yards')
  const layerId = doc.layers[0].id
  const add = (id: string, x: number, style: Parameters<typeof createNode>[0]['style']) => {
    doc.nodes[id] = createNode({ id, kind: 'zone', layerId, x, z: 0, label: id, size: SIZE, style: { fill: TEAL, ...style } })
  }
  add('cornered', 0, { frame: BRACKETS })
  add('both', 1000, { frame: BRACKETS, dash: 'dotted' })
  add('walled', 2000, {})
  add('dashed', 3000, { dash: 'dashed' })
  return doc
}

beforeEach(async () => {
  await openStage()
  useDoc.getState().setDocument(diagram())
  pen.asked = 0
})
afterEach(() => {
  act(() => resetZoneWalls())
  closeStage()
})

const round = (value: number) => Math.round(value * 1000) / 1000
const PARTS: readonly BodyPart[] = ['fill', 'rim', 'trim']

interface Painted {
  part: BodyPart
  material: string
  color: string
  opacity: number
  depthWrite: boolean
  side: number
  order: number
}

/** The body of a zone as it is painted now, each mesh told by the part of the parts that the zone is built from at a line of `width`. */
function painted(id: string, width = node(id).style.strokeWidth): Painted[] {
  const { kind, size, style } = node(id)
  const built = nodeParts(kind, size, width, zoneWallsInUse(), zoneFrame(kind, style))
  const found: Painted[] = []
  for (const mesh of shape(id).children as Mesh[]) {
    const part = mesh.isMesh && mesh.visible ? PARTS.find((name) => built[name] === mesh.geometry) : undefined
    if (!part) continue
    const material = mesh.material as Material & Partial<Pick<MeshStandardMaterial, 'color'>>
    found.push({ part, material: material.type, color: `#${material.color?.getHexString()}`, opacity: round(material.opacity), depthWrite: material.depthWrite, side: material.side, order: round(mesh.renderOrder) })
  }
  return found
}

/** The meshes of a zone that are drawn and are no line of the pen and no outline of a mark. */
const drawn = (id: string) => (shape(id).children as Mesh[]).filter((mesh) => mesh.isMesh && mesh.visible && mesh.name === '')
/** The points that the outline of a marked zone runs through. */
const outlinePoints = (id: string) => (shape(id).getObjectsByProperty('name', 'line') as Object3D[]).flatMap((line) => line.userData.points as Vector3[])
/** The invisible solid that a press on a zone hits, as the box it stands in. */
function gripBox(id: string): Box3 {
  const grip = shape(id).children.find((child) => (child as Mesh).isMesh && !child.visible) as Mesh | undefined
  if (!grip) throw new Error(`No solid to press on ${id}`)
  grip.geometry.computeBoundingBox()
  return new Box3().copy(grip.geometry.boundingBox ?? new Box3())
}
const lineOf = (id: string) => shape(id).getObjectByName(LINE_BY_HAND) as Mesh<BufferGeometry, MeshBasicMaterial> | undefined
const byHand = (): void => {
  act(() => useDoc.getState().setShapeTheme(freehandSet()!))
  frame()
}

describe('a zone with corner brackets on the stage', () => {
  it('its floor as the floor of a walled zone and, where the wall would be, its brackets flat in the paint of the dashes at the strength of a line, from both sides, at the order of the wall; no part writes depth', () => {
    mount(['cornered', 'walled', 'dashed'])
    const [floor, kerbs, ...more] = painted('cornered')
    expect(more).toEqual([])
    expect(floor).toEqual(painted('walled')[0])
    const paint = zoneDashPaint(TEAL, node('cornered').style.opacity, useDoc.getState().doc.settings.background)
    expect(kerbs).toEqual({ part: 'trim', material: 'MeshBasicMaterial', color: paint.color.toLowerCase(), opacity: ZONE_WALL.line, depthWrite: false, side: DoubleSide, order: ZONE_WALL.order })
    expect(kerbs).toEqual(painted('dashed')[1])
    expect(floor.side).toBe(FrontSide)
    expect(drawn('cornered')).toHaveLength(2)
  })

  it('a zone that says brackets and a dash draws brackets: the same parts as the zone that says brackets alone', () => {
    mount(['cornered', 'both'])
    expect(painted('both')).toEqual(painted('cornered'))
    expect(drawn('both').map((mesh) => mesh.geometry)).toEqual(drawn('cornered').map((mesh) => mesh.geometry))
  })

  it('selected and pointed at, the outline goes round the whole outline at the top of the kerb', () => {
    mount(['cornered', 'dashed'])
    const top = zoneDashTop(node('cornered').size)
    expect(top).toBe(node('cornered').size.height + 4)
    act(() => useUI.setState({ selection: { nodeIds: ['cornered', 'dashed'], edgeIds: [] } }))
    frame()
    const round = outlinePoints('cornered')
    expect([...new Set(round.map((point) => point.y))]).toEqual([top])
    // As many points as round the dashed zone of the same size, which is outlined whole: no bracket cuts the outline of a mark.
    expect(round.map(({ x, z }) => [x, z])).toEqual(outlinePoints('dashed').map(({ x, z }) => [x, z]))
    act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, hoveredNodeId: 'cornered' }))
    frame()
    expect([...new Set(outlinePoints('cornered').map((point) => point.y))]).toEqual([top])
  })

  it('a press hits the whole band, as on a walled zone of the same size', () => {
    mount(['cornered', 'walled'])
    expect(gripBox('cornered')).toEqual(gripBox('walled'))
  })

  it('with walls not shown its brackets are flat strips in the place of the line, on the slab', () => {
    mount(['cornered'])
    act(() => chooseZoneWalls('shown', 'never'))
    frame()
    expect(zoneWallsInUse()).toBe(NO_ZONE_WALLS)
    expect(painted('cornered').map(({ part }) => part)).toEqual(['fill', 'rim'])
  })

  it('under a set that draws lines by hand the pen draws no line round it and its brackets stay exact, while a solid and a dashed zone are drawn by the pen as before', () => {
    mount(['cornered', 'both', 'walled', 'dashed'])
    const before = { cornered: painted('cornered'), both: painted('both') }
    byHand()
    expect([lineOf('cornered'), lineOf('both')]).toEqual([undefined, undefined])
    expect(painted('cornered')).toEqual(before.cornered)
    expect(painted('both')).toEqual(before.both)
    expect([lineOf('walled') !== undefined, lineOf('dashed') !== undefined]).toEqual([true, true])
    expect(pen.asked).toBe(2)
  })
})
