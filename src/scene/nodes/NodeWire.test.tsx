// @vitest-environment jsdom
import { act } from 'react'
import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import type { InterleavedBuffer, InterleavedBufferAttribute, Mesh, ShaderMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The wire of a plain shape in the 3D view under a set that draws lines by hand (src/freehand/on.ts): the real
 * shape components on the stage of ringStage.testkit.tsx. What is checked is which shapes wear a wire, what it
 * is drawn from and painted with, and how often the pen is asked. How it looks is checked against the running
 * app (e2e/hand-drawn-3d.spec.ts).
 */

/** How often the pen was asked for a ring at the foot of a shape, and for an edge that stands: an upright of a corner or a side line of a round shape. */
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
import { bodyOutlines } from '../../geometry/shapes3d'
import type { Vec2 } from '../../model/types'
import { freehandSet } from '../../freehand/on'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LINE_BY_HAND } from './freehandLine'
import { emphasis } from './ringLooks.testkit'
import { bareFrame, closeStage, frame, look, mount, node, openStage, shape, state } from './ringStage.testkit'
import { flankPlaces } from './wireFlanks'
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

const DEGREE = Math.PI / 180

/** The stage from an eye that has gone so many degrees round a shape from the south, so high above the ground, through a lens or by a parallel camera. */
function lookFrom(id: string, heading: number, lens = false, elevation = 35): void {
  const { x, z } = node(id).position
  const camera = lens ? new PerspectiveCamera(40, 4 / 3, 1, 20_000) : new OrthographicCamera(-400, 400, 300, -300, 0.1, 20_000)
  const level = 2400 * Math.cos(elevation * DEGREE)
  camera.position.set(x + level * Math.sin(heading * DEGREE), 2400 * Math.sin(elevation * DEGREE), z + level * Math.cos(heading * DEGREE))
  camera.lookAt(x, 0, z)
  camera.updateMatrixWorld(true)
  act(() => state().set({ camera }))
}
/** The sight of that eye on the ground of the stage. */
const sightFrom = (heading: number): Vec2 => ({ x: -Math.sin(heading * DEGREE), z: -Math.cos(heading * DEGREE) })

/** The numbers that the line of a wire is drawn from. */
const numbersOf = (id: string): InterleavedBuffer => (wireOf(id).geometry.getAttribute('instanceStart') as InterleavedBufferAttribute).data
/** The ring that the side lines of a shape stand on. */
const ringOf = (id: string): Vec2[] => bodyOutlines(node(id).kind, node(id).size.width, node(id).size.depth)[0]

/** Where the two side lines of a shape stand in the numbers of its line, in the shape's own frame: where each was moved to from its home. */
function standing(id: string): Vec2[] {
  const { pieces, flanks } = wireByHand(id, node(id).kind, node(id).size, 2)!
  const { array } = numbersOf(id)
  return flanks!.home.map((home, side) => {
    const at = pieces.length - flanks!.each * (2 - side)
    return { x: array[at] - pieces[at] + home.x, z: array[at + 2] - pieces[at + 2] + home.z }
  })
}
/** The same places on the stage. */
function standingOnStage(id: string): Vec2[] {
  shape(id).updateWorldMatrix(true, false)
  return standing(id).map((place) => shape(id).localToWorld(new Vector3(place.x, 0, place.z))).map(({ x, z }) => ({ x, z }))
}
/** Whether two lists of places are the same places, to so many units. */
function near(places: readonly Vec2[], others: readonly Vec2[], within = 0.01): boolean {
  return places.length === others.length && places.every((place, at) => Math.hypot(place.x - others[at].x, place.z - others[at].z) <= within)
}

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
      expect(asked.points).toEqual(wireByHand(id, kind, size, 2)!.pieces)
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

  it('asks the pen once for the foot, once for each upright and once for each side line of a round shape, and 0 times more for a turn of the camera through 8 headings, a move, a hover and a selection', () => {
    mount(['box', 'cloud'])
    byHand()
    frame()
    expect([pen.feet, pen.uprights]).toEqual([2, 6])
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
    for (const heading of [0, 45, 90, 135, 180, 225, 270, 315]) {
      lookFrom('cloud', heading, heading % 90 === 0)
      frame()
    }
    expect([pen.feet, pen.uprights]).toEqual([2, 6])
    expect(wireOf('box').userData.asked.points).toBe(drawn)
    act(() => useDoc.getState().updateNodes(['box'], { size: { height: 90 } }))
    frame()
    expect([pen.feet, pen.uprights]).toEqual([3, 10])
  })

  it('a shape with a line of nought wears no wire, and the pen is not asked for one; a wider line asks the pen 0 times more', () => {
    mount(['box', 'cloud'])
    act(() => useDoc.getState().updateNodes(['box'], { style: { strokeWidth: 0 } }))
    byHand()
    frame()
    expect([wiresOf('box').length, wiresOf('cloud').length, pen.feet, pen.uprights]).toEqual([0, 1, 1, 2])
    act(() => useDoc.getState().updateNodes(['cloud'], { style: { strokeWidth: 5 } }))
    frame()
    expect([wireOf('cloud').userData.asked.lineWidth, pen.feet, pen.uprights]).toEqual([5, 1, 2])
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

  it('a faint wire is blended and no more: it asks the canvas to soften its edges while it is whole alone, and while it is faint its pieces end where the next begins', () => {
    mount(['box'])
    byHand()
    frame()
    const painted = (): [softened: boolean, squareJoints: number] => [wireOf('box').material.alphaToCoverage, wireOf('box').material.uniforms.edgeSquare.value]
    expect(painted()).toEqual([true, 0])
    emphasis.set('box', 0.25)
    frame()
    expect(painted()).toEqual([false, 1])
    emphasis.delete('box')
    frame()
    expect(painted()).toEqual([true, 0])
    // The painter alone says it: the line is not asked for it as it is mounted.
    expect(wireOf('box').userData.asked).not.toHaveProperty('alphaToCoverage')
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

describe('the two side lines of a round shape go round it with the eye', () => {
  it('a frame in which neither the camera nor the shape moved writes 0 numbers; a turn writes the ground numbers of the two lines alone, into the buffer that stands', () => {
    mount(['cylinder', 'box'])
    byHand()
    lookFrom('cylinder', 0)
    frame()
    const numbers = numbersOf('cylinder')
    const [version, ofBox] = [numbers.version, numbersOf('box').version]
    const before = Array.from(numbers.array)
    expect(near(standing('cylinder'), flankPlaces(ringOf('cylinder'), sightFrom(0)))).toBe(true)
    frame()
    bareFrame()
    expect(numbers.version).toBe(version)

    lookFrom('cylinder', 70)
    frame()
    expect(numbersOf('cylinder')).toBe(numbers)
    expect(numbers.version).toBe(version + 1)
    const after = Array.from(numbers.array)
    const lines = wireByHand('cylinder', 'cylinder', node('cylinder').size, 2)!.flanks!.each * 2
    expect(lines).toBe(24 * WIRE_PIECE)
    expect(after.slice(0, -lines)).toEqual(before.slice(0, -lines))
    const changed = after.slice(-lines).map((number, at) => number !== before.slice(-lines)[at])
    expect(changed.every((is, at) => is === (at % 3 !== 1))).toBe(true)
    expect(near(standing('cylinder'), flankPlaces(ringOf('cylinder'), sightFrom(70)))).toBe(true)

    frame()
    bareFrame()
    expect([numbers.version, numbersOf('box').version]).toEqual([version + 1, ofBox])
  })

  it('at each of 8 headings, through a lens and by a parallel camera, the two lines stand where that eye sees the edge', () => {
    mount(['cylinder', 'cloud'])
    byHand()
    for (const heading of [0, 45, 90, 135, 180, 225, 270, 315]) {
      for (const id of ['cylinder', 'cloud']) {
        lookFrom(id, heading, heading % 90 === 0)
        frame()
        expect([heading, near(standing(id), flankPlaces(ringOf(id), sightFrom(heading)))]).toEqual([heading, true])
      }
    }
  })

  it('after a resize the wire is new and its two lines stand at the sight of the camera, not at their home', () => {
    mount(['cylinder'])
    byHand()
    lookFrom('cylinder', 120)
    frame()
    const numbers = numbersOf('cylinder')
    act(() => useDoc.getState().updateNodes(['cylinder'], { size: { width: 210, height: 90 } }))
    frame()
    expect(numbersOf('cylinder')).not.toBe(numbers)
    expect(near(standing('cylinder'), flankPlaces(ringOf('cylinder'), sightFrom(120)))).toBe(true)
    expect(near(standing('cylinder'), flankPlaces(ringOf('cylinder'), sightFrom(0)), 1)).toBe(false)
  })

  it('a can as wide as deep that is turned by a quarter and by 37 degrees keeps its two lines at the same places of the stage', () => {
    mount(['cylinder'])
    act(() => useDoc.getState().updateNodes(['cylinder'], { size: { width: 120, depth: 120 } }))
    byHand()
    lookFrom('cylinder', 20)
    frame()
    const places = standingOnStage('cylinder')
    for (const rotation of [90, 37]) {
      act(() => useDoc.getState().updateNodes(['cylinder'], { rotation }))
      frame()
      // The ring of a can is cut into 64 pieces: turned, a place lies on another piece of it, a hair off.
      expect([rotation, near(standingOnStage('cylinder'), places, 0.5)]).toEqual([rotation, true])
    }
  })

  it('an ellipse turned by a quarter has in its own frame the places of a sight turned back by a quarter: on the stage its lines stand at its two narrow ends', () => {
    act(() => {
      useDoc.getState().addNode({ id: 'oval', kind: 'ellipse', layerId: node('box').layerId, x: -500, z: 0, size: { width: 210, depth: 120, height: 60 } })
    })
    mount(['oval'])
    byHand()
    lookFrom('oval', 0)
    frame()
    expect(near(standing('oval'), flankPlaces(ringOf('oval'), sightFrom(0)))).toBe(true)
    act(() => useDoc.getState().updateNodes(['oval'], { rotation: 90 }))
    frame()
    const { x, z } = node('oval').position
    const [east, west] = standingOnStage('oval')
    expect(near([east, west], [{ x: x + 60, z }, { x: x - 60, z }], 0.5)).toBe(true)
    const turnedBack = [sightFrom(90), sightFrom(270)].map((sight) => flankPlaces(ringOf('oval'), sight))
    expect(turnedBack.filter((places) => near(standing('oval'), places))).toHaveLength(1)
  })
})
