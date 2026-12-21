// @vitest-environment jsdom
import { act } from 'react'
import type { BufferGeometry, Mesh, MeshStandardMaterial, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A zone whose fill runs from one colour into another, on the stage: the real shape components on the stage of
 * ringStage.testkit.tsx. What is checked is which body the zone is handed, how its floor, its wall, its line and
 * its dashes are painted, and how often the run is asked. How it looks is checked against the running app.
 * The floor that runs is drawn at a half opacity at the least; its wall, its line and its dashes are as faint as the zone.
 */

/** How often the run of a shape was asked. */
const asked = vi.hoisted(() => ({ run: 0 }))

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)
vi.mock('../../model/fillRun', async (original) => {
  const real = await original<typeof import('../../model/fillRun')>()
  return {
    ...real,
    shapeFillRun: (...call: Parameters<typeof real.shapeFillRun>) => {
      asked.run++
      return real.shapeFillRun(...call)
    },
  }
})

import { freehandSet } from '../../freehand/on'
import { nodeParts } from '../../geometry/shapes3d'
import type { NodeParts } from '../../geometry/shapes3d'
import { NO_ZONE_WALLS, ZONE_WALLS_USUAL } from '../../geometry/zoneWall'
import { withFillRun, withoutFillRun } from '../../model/fillRun'
import type { FillRunSaid, RunInSeat } from '../../model/fillRun'
import type { Color, NodeStyle } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { closeStage, frame, mount, node, openStage, shape } from './ringStage.testkit'

type Painted = Mesh<BufferGeometry, MeshStandardMaterial>

/** A floor from a pale straw into a deep plum. */
const STRAW: Color = '#fbf3c7'
const PLUM: Color = '#5b2a6e'
const TO_THE_RIGHT: FillRunSaid = { from: STRAW, to: PLUM, direction: 'right' }
/** The run that the stage hands the body of a zone that runs to the right from straw into plum. */
const RUN: RunInSeat = { direction: 'right', x1: 0, y1: 0.5, x2: 1, y2: 0.5, stops: [{ offset: 0, color: STRAW }, { offset: 1, color: PLUM }] }
/** The style of the zone with the run laid: its fill is the colour at the middle of the run. */
const running = (): NodeStyle => withFillRun(node('zone').style, TO_THE_RIGHT)

/** The body that the stage asks for the zone as it stands: walled, with its line and its dash, with or without the run. */
const body = (run?: RunInSeat): NodeParts => nodeParts('zone', node('zone').size, node('zone').style.strokeWidth, ZONE_WALLS_USUAL, node('zone').style.dash, run)

function meshes(): Painted[] {
  return shape('zone').children.filter((object: Object3D): object is Painted => (object as Painted).isMesh === true && (object as Painted).geometry !== undefined)
}
/** The parts of the zone that paint by the colours of their corners. */
const byCorners = (): Painted[] => meshes().filter((mesh) => mesh.geometry.hasAttribute('color') && mesh.material.vertexColors)
/** The mesh of the zone that draws this geometry. */
function meshOf(geometry: BufferGeometry | null): Painted {
  const found = meshes().find((mesh) => mesh.geometry === geometry)
  if (!found) throw new Error('No mesh of the zone draws that geometry')
  return found
}
const objects = (): number => {
  let count = 0
  shape('zone').traverse(() => void count++)
  return count
}
/** How a part is painted: its colour, how faint it is, whether it hides what is behind it, and when it is drawn. */
const paintOf = (mesh: Painted) => ({
  kind: mesh.material.type,
  colour: `#${mesh.material.color.getHexString()}`,
  opacity: mesh.material.opacity,
  seeThrough: mesh.material.transparent,
  writesDepth: mesh.material.depthWrite,
  order: mesh.renderOrder,
  shadow: mesh.castShadow,
})
/** The opacity that the floor of a zone whose fill runs is never drawn under. */
const HALF = 0.5
/** How faint the wall and the line of the zone are painted. */
const faint = (...parts: Painted[]): number[] => parts.map((part) => part.material.opacity)
/** Writes the zone with no frame drawn after it. */
const write = (patch: Parameters<ReturnType<typeof useDoc.getState>['updateNode']>[1]): void => act(() => useDoc.getState().updateNode('zone', patch))
const change = (patch: Parameters<typeof write>[0]): void => {
  write(patch)
  frame()
}

beforeEach(async () => {
  await openStage()
  asked.run = 0
})
afterEach(closeStage)

describe('a zone whose fill runs, on the stage', () => {
  it('is one floor painted by its corners and not one object more; its wall and its line are painted and ordered as on the same zone in the one colour', () => {
    mount(['zone'])
    // The same zone in the colour at the middle of the run, with no word of a run.
    change({ style: { fill: running().fill } })
    const count = objects()
    const plain = body()
    const [floor, wall, line] = [meshOf(plain.fill), meshOf(plain.trim), meshOf(plain.rim)]
    const before = { floor: paintOf(floor), wall: paintOf(wall), line: paintOf(line), order: meshes().indexOf(floor) }
    expect(before.wall.colour).toBe(node('zone').style.fill)
    change({ style: running() })
    const [runs, ...others] = byCorners()
    expect(others).toEqual([])
    expect(runs).toBe(floor)
    expect(runs.geometry).toBe(body(RUN).fill)
    expect(objects()).toBe(count)
    expect(meshes().indexOf(runs)).toBe(before.order)
    // The corners bear the colours themselves, so the material's own colour is white; the floor of a zone as the app makes it is drawn at a half: nothing else of its paint moves.
    expect(paintOf(runs)).toEqual({ ...before.floor, colour: '#ffffff', opacity: HALF })
    expect(meshOf(body(RUN).trim)).toBe(wall)
    expect(meshOf(body(RUN).rim)).toBe(line)
    expect(paintOf(wall)).toEqual(before.wall)
    expect(paintOf(line)).toEqual(before.line)
    for (const mesh of meshes()) expect(mesh.castShadow).toBe(false)
  })

  it('is drawn at a half opacity and writes no depth before a frame is drawn, when it begins to run while it stands, and is as faint as the zone again when it ceases; its wall and its line are as faint as the zone throughout', () => {
    mount(['zone'])
    const plain = body()
    const [floor, wall, line] = [meshOf(plain.fill), meshOf(plain.trim), meshOf(plain.rim)]
    const before = paintOf(floor)
    const edges = faint(wall, line)
    const oneColour = floor.material
    expect(before.opacity).toBeCloseTo(node('zone').style.opacity)
    expect(before.opacity).toBeLessThan(HALF)
    expect([before.seeThrough, before.writesDepth]).toEqual([true, false])
    write({ style: running() })
    const [runs] = byCorners()
    expect(runs.material).not.toBe(oneColour)
    expect(paintOf(runs)).toEqual({ ...before, colour: '#ffffff', opacity: HALF })
    expect(faint(wall, line)).toEqual(edges)
    frame()
    expect(paintOf(runs)).toEqual({ ...before, colour: '#ffffff', opacity: HALF })
    expect(faint(wall, line)).toEqual(edges)
    const ran = runs.material
    write({ style: withoutFillRun(node('zone')) })
    expect(byCorners()).toEqual([])
    const again = meshOf(body().fill)
    expect(again.material).not.toBe(ran)
    expect(paintOf(again)).toEqual({ ...before, colour: STRAW })
    expect(faint(wall, line)).toEqual(edges)
  })

  it.each([
    [0.3, HALF],
    [0.5, HALF],
    [0.8, 0.8],
  ])('of a zone that says an opacity of %s is drawn at %s, with its wall and its line painted as on the same zone in the one colour', (said, drawn) => {
    mount(['zone'])
    change({ style: { fill: running().fill, opacity: said } })
    const plain = body()
    const [floor, wall, line] = [meshOf(plain.fill), meshOf(plain.trim), meshOf(plain.rim)]
    expect(floor.material.opacity).toBeCloseTo(said)
    const edges = [paintOf(wall), paintOf(line)]
    change({ style: { ...running(), opacity: said } })
    const [runs] = byCorners()
    expect(runs.material.opacity).toBeCloseTo(drawn)
    expect([runs.material.transparent, runs.material.depthWrite]).toEqual([true, false])
    expect([paintOf(wall), paintOf(line)]).toEqual(edges)
  })

  it('keeps its dashes in the colour of the same zone in the one colour', () => {
    mount(['zone'])
    change({ style: { fill: running().fill, dash: 'dashed' } })
    const dashes = meshOf(body().trim)
    const before = paintOf(dashes)
    change({ style: { ...running(), dash: 'dashed' } })
    expect(byCorners().map((mesh) => mesh.geometry)).toEqual([body(RUN).fill])
    expect(meshOf(body(RUN).trim)).toBe(dashes)
    expect(paintOf(dashes)).toEqual(before)
  })

  it('runs on its floor under the set whose lines are drawn by hand, with its wall and, where it says a dash, as the floor alone', () => {
    mount(['zone'])
    act(() => useDoc.getState().setShapeTheme(freehandSet()!))
    frame()
    change({ style: running() })
    // Under a line by hand the body is asked with no line.
    expect(byCorners().map((mesh) => mesh.geometry)).toEqual([nodeParts('zone', node('zone').size, 0, ZONE_WALLS_USUAL, undefined, RUN).fill])
    // A dash is drawn by the pen there: the floor alone is asked, with no wall.
    change({ style: { ...running(), dash: 'dashed' } })
    const [floor, ...others] = byCorners()
    expect(others).toEqual([])
    expect(floor.geometry).toBe(nodeParts('zone', node('zone').size, 0, NO_ZONE_WALLS, undefined, RUN).fill)
    expect([floor.material.transparent, floor.material.depthWrite]).toEqual([true, false])
  })

  it('asks for the run once for a zone as it is: not again for a frame, a hover, a selection, a move or a new name', () => {
    mount(['zone'])
    expect(asked.run).toBe(1)
    change({ style: running() })
    const after = asked.run
    expect(after).toBe(2)
    frame()
    frame()
    act(() => useUI.setState({ hoveredNodeId: 'zone' }))
    frame()
    act(() => useUI.setState({ hoveredNodeId: null, selection: { nodeIds: ['zone'], edgeIds: [] } }))
    frame()
    change({ position: { x: 320, z: 512 } })
    change({ label: 'Paddock' })
    expect(asked.run).toBe(after)
    expect(byCorners()).toHaveLength(1)
  })
})
