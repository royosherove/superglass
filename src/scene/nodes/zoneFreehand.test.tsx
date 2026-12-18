// @vitest-environment jsdom
import { act } from 'react'
import type { BufferGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A zone under a set that draws lines by hand (src/freehand/on.ts): the real shape components on the stage of
 * ringStage.testkit.tsx, with the set as the build ships it. What is checked is where the line of the pen lies,
 * what it is painted with and when it is drawn, and that the floor and the wall of the zone are as they were.
 */

/** How often the pen was asked for an outline. */
const pen = vi.hoisted(() => ({ asked: 0 }))

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)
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

import { lineColor } from '../../freehand/ink'
import { freehandSet } from '../../freehand/on'
import { nodeParts } from '../../geometry/shapes3d'
import type { BodyPart } from '../../geometry/shapes3d'
import { NO_ZONE_WALLS, ZONE_WALL, zoneDashPaint, zoneWallTop } from '../../geometry/zoneWall'
import { hoverColor, selectionColor } from '../../model/colors'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { chooseZoneWalls, resetZoneWalls, zoneWallsInUse } from '../../ui/settings/zoneWallChoices'
import { LINE_BY_HAND, LINE_LIFT, outlineByHand, zoneDashesByHand } from './freehandLine'
import { closeStage, frame, mount, node, openStage, shape } from './ringStage.testkit'

/** A zone of 460 by 300 with a zone in it, a zone with no line and a zone that says a dash. */
function diagram(): ArchDocument {
  const doc = createDocument('Zones')
  const layerId = doc.layers[0].id
  const add = (input: Parameters<typeof createNode>[0]) => {
    const made = createNode(input)
    doc.nodes[made.id] = made
  }
  add({ id: 'runtime', kind: 'zone', layerId, x: 0, z: 0, label: 'Runtime', size: { width: 460, depth: 300 } })
  add({ id: 'yard', kind: 'zone', layerId, x: 120, z: -20, label: 'Files', size: { width: 200, depth: 120 } })
  add({ id: 'bare', kind: 'zone', layerId, x: 2000, label: 'No line', style: { strokeWidth: 0 } })
  add({ id: 'frame', kind: 'zone', layerId, x: 3000, label: 'Dashed', style: { fill: '#e5383b', opacity: 0.05, dash: 'dashed' } })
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

type Line = Mesh<BufferGeometry, MeshStandardMaterial | MeshBasicMaterial>
const lineOf = (id: string) => shape(id).getObjectByName(LINE_BY_HAND) as Line | undefined
const byHand = (): void => {
  act(() => useDoc.getState().setShapeTheme(freehandSet()!))
  frame()
}
const round = (value: number) => Math.round(value * 1000) / 1000
/** The heights at which the line of a zone lies. */
const heightsOf = (id: string): number[] => [...new Set(Array.from(lineOf(id)!.geometry.getAttribute('position').array).filter((_, at) => at % 3 === 1))]
/** How the line of a zone is painted now. */
const paintOf = (id: string) => {
  const { material, renderOrder } = lineOf(id)!
  return { material: material.type, color: `#${material.color.getHexString()}`, opacity: round(material.opacity), transparent: material.transparent, depthWrite: material.depthWrite, order: round(renderOrder) }
}

/** The parts of a zone's body that are drawn, each with its paint: the line's own width is `width`. */
function body(id: string, width: number): Array<[BodyPart, string, number, boolean, number]> {
  const { kind, size, style } = node(id)
  const built = nodeParts(kind, size, width, zoneWallsInUse(), style.dash)
  const found: Array<[BodyPart, string, number, boolean, number]> = []
  for (const mesh of shape(id).children as Mesh[]) {
    const part = (['fill', 'rim', 'trim'] as const).find((name) => built[name] === mesh.geometry)
    const material = mesh.material as MeshStandardMaterial
    if (part) found.push([part, `#${material.color.getHexString()}`, round(material.opacity), material.depthWrite, round(mesh.renderOrder)])
  }
  return found
}

describe('a zone under a set that draws lines by hand', () => {
  it('wears the line of the pen on the top of its wall, and its floor and its wall are as they were, with no exact line', () => {
    mount(['runtime'])
    const before = body('runtime', 2)
    expect(before.map(([part]) => part)).toEqual(['fill', 'rim', 'trim'])
    expect(lineOf('runtime')).toBeUndefined()
    byHand()
    expect(body('runtime', 0)).toEqual(before.filter(([part]) => part !== 'rim'))
    expect(heightsOf('runtime')).toEqual([Math.fround(zoneWallTop(node('runtime').size) + LINE_LIFT)])
    expect(zoneWallTop(node('runtime').size)).toBe(16)
    expect(pen.asked).toBe(1)
    expect(lineOf('runtime')!.raycast(null as never, null as never)).toBeNull()
  })

  it('has the line in the ink of the canvas, as strong as its exact line, never writing depth, drawn after every wall', () => {
    mount(['runtime'])
    byHand()
    const ink = lineColor(node('runtime'), useDoc.getState().doc.settings.background, true)
    expect(paintOf('runtime')).toEqual({ material: 'MeshStandardMaterial', color: ink, opacity: ZONE_WALL.line, transparent: true, depthWrite: false, order: ZONE_WALL.orderLine })
    expect(body('runtime', 0).every(([, , , depthWrite, order]) => !depthWrite && order < ZONE_WALL.orderLine)).toBe(true)
  })

  it('in a zone is drawn a step after the line of the zone round it, and after the wall of both', () => {
    mount(['runtime', 'yard'])
    byHand()
    expect([paintOf('runtime').order, paintOf('yard').order]).toEqual([-0.5, -0.49])
    expect(body('yard', 0).map(([part, , , , order]) => [part, order])).toEqual([
      ['fill', -0.99],
      ['trim', -0.99],
    ])
  })

  it('with walls not shown has the line on its floor, whole, in its turn', () => {
    act(() => chooseZoneWalls('shown', 'never'))
    mount(['runtime'])
    byHand()
    expect(heightsOf('runtime')).toEqual([Math.fround(node('runtime').size.height + LINE_LIFT)])
    expect(paintOf('runtime')).toMatchObject({ opacity: 1, transparent: false, depthWrite: true, order: 0 })
    expect(body('runtime', 0).map(([part]) => part)).toEqual(['fill'])
  })

  it('with larger walls has the line on the top of the larger wall', () => {
    act(() => chooseZoneWalls('size', 'extraLarge'))
    mount(['runtime'])
    byHand()
    expect(heightsOf('runtime')).toEqual([Math.fround(zoneWallTop(node('runtime').size, zoneWallsInUse()) + LINE_LIFT)])
    expect(zoneWallTop(node('runtime').size, zoneWallsInUse())).toBeGreaterThan(16)
  })

  it('selected and pointed at takes the colour of the mark, flat, at the strength of the line, and the pen is not asked again', () => {
    mount(['runtime'])
    byHand()
    const background = useDoc.getState().doc.settings.background
    const drawn = lineOf('runtime')!.geometry
    act(() => useUI.setState({ selection: { nodeIds: ['runtime'], edgeIds: [] } }))
    frame()
    expect(paintOf('runtime')).toEqual({ material: 'MeshBasicMaterial', color: selectionColor(background).toLowerCase(), opacity: ZONE_WALL.line, transparent: true, depthWrite: false, order: ZONE_WALL.orderLine })
    act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, hoveredNodeId: 'runtime' }))
    frame()
    expect(paintOf('runtime')).toMatchObject({ material: 'MeshBasicMaterial', color: hoverColor(background).toLowerCase(), opacity: ZONE_WALL.line, depthWrite: false })
    expect(lineOf('runtime')!.geometry).toBe(drawn)
    expect(pen.asked).toBe(1)
  })

  it('that says a dash wears ONE pass of the pen in dashes on its floor, flat in the paint of its exact dashes: its floor as it was, no kerb and no wall', () => {
    mount(['frame'])
    const before = body('frame', 2)
    expect(before.map(([part]) => part)).toEqual(['fill', 'trim'])
    const [, dashColour, dashStrength] = before[1]
    byHand()
    const floor = nodeParts('zone', node('frame').size, 0, NO_ZONE_WALLS)
    const drawn = (shape('frame').children as Mesh[]).filter((mesh) => mesh.isMesh && mesh.name === '' && mesh.visible)
    expect(drawn.map((mesh) => mesh.geometry)).toEqual([floor.fill])
    const fill = drawn[0].material as MeshStandardMaterial
    expect([`#${fill.color.getHexString()}`, round(fill.opacity), fill.depthWrite, round(drawn[0].renderOrder)]).toEqual(before[0].slice(1))
    expect(heightsOf('frame')).toEqual([Math.fround(node('frame').size.height + LINE_LIFT)])
    expect(paintOf('frame')).toEqual({ material: 'MeshBasicMaterial', color: dashColour, opacity: dashStrength, transparent: true, depthWrite: false, order: ZONE_WALL.orderLine })
    expect(zoneDashPaint(node('frame').style.fill, node('frame').style.opacity, useDoc.getState().doc.settings.background)).toMatchObject({ color: dashColour, strength: dashStrength })
    // One pass, in more pieces than a whole line has strokes: the gaps are cut out of it.
    expect(pen.asked).toBe(1)
    const { width, depth } = node('frame').size
    const whole = outlineByHand('frame', 'zone', node('frame').size, 6, 1)!
    const line = lineOf('frame')!.geometry
    expect(line.getIndex()!.count).toBeLessThan(whole.indices.length)
    expect(Array.from(line.getAttribute('position').array)).toEqual(Array.from(outlineByHand('frame', 'zone', { width, depth, height: node('frame').size.height }, 6, 1, zoneDashesByHand(node('frame').size, 2, zoneWallsInUse(), 'dashed'))!.positions))
  })

  it('that says a dash, with walls not shown, wears its dashes as wide as its own line, in the colour of a line by hand, whole', () => {
    act(() => chooseZoneWalls('shown', 'never'))
    mount(['frame'])
    byHand()
    const ink = lineColor(node('frame'), useDoc.getState().doc.settings.background, true)
    expect(paintOf('frame')).toEqual({ material: 'MeshStandardMaterial', color: ink, opacity: 1, transparent: false, depthWrite: true, order: 0 })
    expect(Array.from(lineOf('frame')!.geometry.getAttribute('position').array)).toEqual(Array.from(outlineByHand('frame', 'zone', node('frame').size, 2, 1, zoneDashesByHand(node('frame').size, 2, NO_ZONE_WALLS, 'dashed'))!.positions))
  })

  it('with a line of nought wears no line by hand, and its body is as it was', () => {
    mount(['bare'])
    const before = body('bare', 0)
    byHand()
    expect(lineOf('bare')).toBeUndefined()
    expect(body('bare', 0)).toEqual(before)
    expect(pen.asked).toBe(0)
  })
})
