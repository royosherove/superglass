// @vitest-environment jsdom
import { act } from 'react'
import type { Mesh, ShaderMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The wire of a plain shape in the 3D view under a set that draws lines by hand (src/freehand/on.ts): the real
 * shape components on the stage of ringStage.testkit.tsx. What is checked is which shapes wear a wire, what it
 * is drawn from and painted with, and how often the pen is asked. How it looks is checked against the running
 * app (e2e/hand-drawn-3d.spec.ts).
 */

/** How often the pen was asked for a ring at the foot of a shape, and for an upright. */
const pen = vi.hoisted(() => ({ feet: 0, uprights: 0 }))

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)
vi.mock('../../freehand/outline', async (original) => {
  const real = await original<typeof import('../../freehand/outline')>()
  return {
    ...real,
    freehandRing: (...call: Parameters<typeof real.freehandRing>) => {
      pen.feet++
      return real.freehandRing(...call)
    },
  }
})
vi.mock('../../freehand/edge', async (original) => {
  const real = await original<typeof import('../../freehand/edge')>()
  return {
    ...real,
    freehandEdge: (...call: Parameters<typeof real.freehandEdge>) => {
      pen.uprights++
      return real.freehandEdge(...call)
    },
  }
})

import { lineColor } from '../../freehand/ink'
import { freehandSet } from '../../freehand/on'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LINE_BY_HAND } from './freehandLine'
import { emphasis } from './ringLooks.testkit'
import { closeStage, frame, look, mount, node, openStage, shape } from './ringStage.testkit'
import { WIRE_BY_HAND, WIRE_PIECE, wireByHand } from './wireLine'

/** What the wire of a shape was asked to be drawn with, on the stand-in of a line. */
interface Asked {
  points: readonly number[]
  color: string
  lineWidth: number
  segments: boolean
  worldUnits: boolean
  depthTest?: boolean
  polygonOffset: boolean
  polygonOffsetFactor: number
}
type Wire = Mesh & { material: ShaderMaterial; userData: { asked: Asked } }

/** The wires of a shape: the objects of that name in its group. */
const wiresOf = (id: string): Wire[] => shape(id).getObjectsByProperty('name', WIRE_BY_HAND) as Wire[]
const wireOf = (id: string): Wire => wiresOf(id)[0]
const byHand = (): void => act(() => useDoc.getState().setShapeTheme(freehandSet()!))
const background = (): string => useDoc.getState().doc.settings.background

beforeEach(async () => {
  await openStage()
  pen.feet = 0
  pen.uprights = 0
})
afterEach(closeStage)

describe('the wire of a plain shape in the 3D view under a set that draws lines by hand', () => {
  it('a box, a diamond, a cloud and a can each wear one wire under their line: the pieces of the pen, in the colour and the width of the line', () => {
    mount(['box', 'diamond', 'cloud', 'cylinder'])
    byHand()
    frame()
    for (const id of ['box', 'diamond', 'cloud', 'cylinder']) {
      const { kind, size, style } = node(id)
      expect(wiresOf(id)).toHaveLength(1)
      expect(shape(id).getObjectsByProperty('name', LINE_BY_HAND)).toHaveLength(1)
      const { asked } = wireOf(id).userData
      expect(asked.points).toEqual(wireByHand(id, kind, size, 2))
      expect(asked.points.length % WIRE_PIECE).toBe(0)
      expect([asked.color, asked.lineWidth, asked.segments, asked.worldUnits]).toEqual([lineColor(node(id), background(), true), style.strokeWidth, true, true])
      expect(wireOf(id).raycast(null as never, null as never)).toBeNull()
    }
    expect(node('box').size.height).toBeGreaterThan(0)
    expect(wireOf('box').userData.asked.points).toHaveLength(96 * WIRE_PIECE)
  })

  it('a face in front of an edge hides it: the wire reads the depth of the stage, a hair in front of the faces it lies on', () => {
    mount(['box'])
    byHand()
    frame()
    const { asked } = wireOf('box').userData
    expect(asked.depthTest).toBeUndefined()
    expect([asked.polygonOffset, asked.polygonOffsetFactor < 0]).toEqual([true, true])
  })

  it('a person, a standing figure and a shape of parts wear no wire, and no shape does under another set', () => {
    mount(['box', 'person', 'actor', 'robot'])
    frame()
    expect(['box', 'person', 'actor', 'robot'].flatMap(wiresOf)).toEqual([])
    byHand()
    frame()
    expect(['box', 'person', 'actor', 'robot'].map((id) => wiresOf(id).length)).toEqual([1, 0, 0, 0])
    act(() => useDoc.getState().setShapeTheme('classic'))
    frame()
    expect(wiresOf('box')).toEqual([])
  })

  it('a zone wears no wire under its line, and the pen is not asked for one: not under a solid line on its wall, not under a frame of dashes', () => {
    mount(['zone'])
    byHand()
    frame()
    expect([wiresOf('zone').length, shape('zone').getObjectsByProperty('name', LINE_BY_HAND).length]).toEqual([0, 1])
    act(() => useDoc.getState().updateNodes(['zone'], { style: { dash: 'dashed' } }))
    frame()
    expect([wiresOf('zone').length, shape('zone').getObjectsByProperty('name', LINE_BY_HAND).length]).toEqual([0, 1])
    expect([pen.feet, pen.uprights]).toEqual([0, 0])
  })

  it('the flat view mounts no wire, and the line round the top stays', () => {
    mount(['box', 'cloud'])
    act(() => useUI.setState({ viewMode: '2d' }))
    byHand()
    frame()
    expect(['box', 'cloud'].flatMap(wiresOf)).toEqual([])
    expect(['box', 'cloud'].map((id) => shape(id).getObjectsByProperty('name', LINE_BY_HAND).length)).toEqual([1, 1])
    expect([pen.feet, pen.uprights]).toEqual([0, 0])
    act(() => useUI.setState({ viewMode: '3d' }))
    frame()
    expect(['box', 'cloud'].map((id) => wiresOf(id).length)).toEqual([1, 1])
  })

  it('asks the pen once for the foot and once for each upright, and 0 times more for a turn of the camera, a move, a hover and a selection', () => {
    mount(['box', 'cloud'])
    byHand()
    frame()
    expect([pen.feet, pen.uprights]).toEqual([2, 4])
    const drawn = wireOf('box').userData.asked.points
    for (const elevation of [90, 60, 30, 10]) {
      look(2, elevation)
      frame()
    }
    act(() => useDoc.getState().updateNodes(['box'], { position: { x: 700, z: -300 } }))
    act(() => useUI.setState({ hoveredNodeId: 'box' }))
    frame()
    act(() => useUI.setState({ hoveredNodeId: null, selection: { nodeIds: ['box'], edgeIds: [] } }))
    frame()
    expect([pen.feet, pen.uprights]).toEqual([2, 4])
    expect(wireOf('box').userData.asked.points).toBe(drawn)
    act(() => useDoc.getState().updateNodes(['box'], { size: { height: 90 } }))
    frame()
    expect([pen.feet, pen.uprights]).toEqual([3, 8])
  })

  it('a shape with a line of nought wears no wire, and the pen is not asked for one; a wider line asks the pen 0 times more', () => {
    mount(['box', 'cloud'])
    act(() => useDoc.getState().updateNodes(['box'], { style: { strokeWidth: 0 } }))
    byHand()
    frame()
    expect([wiresOf('box').length, wiresOf('cloud').length, pen.feet, pen.uprights]).toEqual([0, 1, 1, 0])
    act(() => useDoc.getState().updateNodes(['cloud'], { style: { strokeWidth: 5 } }))
    frame()
    expect([wireOf('cloud').userData.asked.lineWidth, pen.feet, pen.uprights]).toEqual([5, 1, 0])
  })

  it('keeps the colour of the line under a hover and a selection: they colour the line round the top alone', () => {
    mount(['box'])
    byHand()
    frame()
    const colour = wireOf('box').userData.asked.color
    act(() => useUI.setState({ hoveredNodeId: 'box' }))
    frame()
    expect(wireOf('box').userData.asked.color).toBe(colour)
    act(() => useUI.setState({ hoveredNodeId: null, selection: { nodeIds: ['box'], edgeIds: [] } }))
    frame()
    expect(wireOf('box').userData.asked.color).toBe(colour)
  })

  it('fades with a shape that steps back, and is whole again when the shape is', () => {
    mount(['box'])
    byHand()
    frame()
    expect([wireOf('box').material.opacity, wireOf('box').material.transparent, wireOf('box').material.depthWrite]).toEqual([1, false, true])
    emphasis.set('box', 0.25)
    frame()
    expect([wireOf('box').material.opacity, wireOf('box').material.transparent, wireOf('box').material.depthWrite]).toEqual([0.25, true, false])
    emphasis.delete('box')
    frame()
    expect(wireOf('box').material.opacity).toBe(1)
  })

  it('goes with its shape: a shape that is taken away leaves no wire on the stage', () => {
    mount(['box', 'cloud'])
    byHand()
    frame()
    act(() => useDoc.getState().removeNodes(['box']))
    mount(['cloud'])
    expect(() => shape('box')).toThrow()
    expect(wiresOf('cloud')).toHaveLength(1)
  })
})
