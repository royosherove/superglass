// @vitest-environment jsdom
import { act } from 'react'
import { Vector3 } from 'three'
import type { BufferGeometry, Mesh, MeshStandardMaterial, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A plain shape whose fill runs from one colour into another, on the stage: the real shape components on the
 * stage of ringStage.testkit.tsx. What is checked is which body a shape is handed and how its fill is painted,
 * and how often the run, the pen and the ground of a fill are asked. How it looks is checked against the
 * running app.
 */

/** How often the run of a shape was asked, the pen for an outline, and the ground for the lines of a fill. */
const asked = vi.hoisted(() => ({ run: 0, pen: 0, fill: 0 }))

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
vi.mock('../../freehand/outline', async (original) => {
  const real = await original<typeof import('../../freehand/outline')>()
  return {
    ...real,
    freehandOutline: (...call: Parameters<typeof real.freehandOutline>) => {
      asked.pen++
      return real.freehandOutline(...call)
    },
  }
})
vi.mock('../../freehand/fillLines', async (original) => {
  const real = await original<typeof import('../../freehand/fillLines')>()
  return {
    ...real,
    freehandFill: (...call: Parameters<typeof real.freehandFill>) => {
      asked.fill++
      return real.freehandFill(...call)
    },
  }
})

import { freehandSet } from '../../freehand/on'
import { nodeParts } from '../../geometry/shapes3d'
import { nodeRotationY } from '../../model/geometry'
import { withFillRun } from '../../model/fillRun'
import type { FillRunSaid, RunInSeat } from '../../model/fillRun'
import type { Color, NodeStyle } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LINE_BY_HAND } from './freehandLine'
import { closeStage, frame, mount, node, openStage, shape } from './ringStage.testkit'

type Painted = Mesh<BufferGeometry, MeshStandardMaterial>

/** A fill from a pale mint into a deep pine. */
const MINT: Color = '#e9fff4'
const PINE: Color = '#14543a'
const TO_THE_RIGHT: FillRunSaid = { from: MINT, to: PINE, direction: 'right' }

/** The parts of a shape's body that paint by the colours of their corners: a body's parts are children of the shape's group. */
function byCorners(id: string): Painted[] {
  return shape(id).children.filter((object: Object3D): object is Painted => {
    const mesh = object as Painted
    return mesh.isMesh === true && mesh.geometry.hasAttribute('color') && mesh.material.vertexColors
  })
}

/** The mesh of a shape that draws this geometry. */
function meshOf(id: string, geometry: BufferGeometry): Painted {
  let found: Painted | undefined
  shape(id).traverse((object: Object3D) => {
    if ((object as Painted).geometry === geometry) found = object as Painted
  })
  if (!found) throw new Error(`No mesh of ${id} draws that geometry`)
  return found
}

const objectsOf = (id: string): number => {
  let count = 0
  shape(id).traverse(() => void count++)
  return count
}
const colourOf = (mesh: Painted): string => `#${mesh.material.color.getHexString()}`
const change = (id: string, patch: Parameters<ReturnType<typeof useDoc.getState>['updateNode']>[1]): void => {
  act(() => useDoc.getState().updateNode(id, patch))
  frame()
}
/** Lays a run on a shape as a file says it: both colours, the direction and the middle as the fill. */
const lay = (id: string, said: FillRunSaid = TO_THE_RIGHT): NodeStyle => {
  const style = withFillRun(node(id).style, said)
  change(id, { style })
  return style
}
/** The run that the stage hands the body of a box that runs to the right from mint into pine. */
const RUN: RunInSeat = { direction: 'right', x1: 0, y1: 0.5, x2: 1, y2: 0.5, stops: [{ offset: 0, color: MINT }, { offset: 1, color: PINE }] }
const byHand = (): void => act(() => useDoc.getState().setShapeTheme(freehandSet()!))

beforeEach(async () => {
  await openStage()
  asked.run = 0
  asked.pen = 0
  asked.fill = 0
})
afterEach(closeStage)

describe('a plain shape whose fill runs, on the stage', () => {
  it('is one fill mesh painted by its corners and not one object more; a shape beside it is painted as before', () => {
    mount(['box', 'diamond'])
    const objects = objectsOf('box')
    const plain = meshOf('box', nodeParts('box', node('box').size, 2).fill)
    expect(plain.material.vertexColors).toBe(false)
    expect(colourOf(plain)).toBe(node('box').style.fill)
    lay('box')
    const [runs, ...others] = byCorners('box')
    expect(others).toEqual([])
    expect(runs.geometry).toBe(nodeParts('box', node('box').size, 2, undefined, undefined, RUN).fill)
    // The corners bear the colours themselves, so the material's own colour is white; its light and its kind stay.
    expect(colourOf(runs)).toBe('#ffffff')
    expect(runs.material.type).toBe(plain.material.type)
    expect([runs.material.roughness, runs.material.metalness, runs.material.emissiveIntensity]).toEqual([plain.material.roughness, plain.material.metalness, 0])
    expect(objectsOf('box')).toBe(objects)
    expect(byCorners('diamond')).toEqual([])
    const beside = meshOf('diamond', nodeParts('diamond', node('diamond').size, node('diamond').style.strokeWidth).fill)
    expect(beside.material.vertexColors).toBe(false)
    expect(colourOf(beside)).toBe(node('diamond').style.fill)
  })

  it('runs under the set whose lines are drawn by hand, with its whole rounded edge, and asks the pen and the ground no more for it', () => {
    mount(['box'])
    byHand()
    frame()
    const before = { pen: asked.pen, fill: asked.fill }
    lay('box')
    const [runs, ...others] = byCorners('box')
    expect(others).toEqual([])
    // Under a line by hand the body is asked with no line: the edge is of the fill from its foot.
    expect(runs.geometry).toBe(nodeParts('box', node('box').size, 0, undefined, undefined, RUN).fill)
    expect(shape('box').children.filter((child) => child.name === LINE_BY_HAND)).toHaveLength(1)
    expect({ pen: asked.pen, fill: asked.fill }).toEqual(before)
  })

  it('asks for the run once for a shape as it is: not again for a frame, a hover, a selection, a move or a new name', () => {
    mount(['box'])
    expect(asked.run).toBe(1)
    lay('box')
    const after = asked.run
    expect(after).toBe(2)
    frame()
    frame()
    act(() => useUI.setState({ hoveredNodeId: 'box' }))
    frame()
    act(() => useUI.setState({ hoveredNodeId: null, selection: { nodeIds: ['box'], edgeIds: [] } }))
    frame()
    change('box', { position: { x: 30, z: 12 } })
    change('box', { label: 'Inbox' })
    expect(asked.run).toBe(after)
    expect(byCorners('box')).toHaveLength(1)
  })

  it('is the plain body in one colour while its fill is not the middle of the run, and runs again when the middle is back', () => {
    mount(['box'])
    const { fill: middle } = lay('box')
    const ran = byCorners('box')[0]
    const [ranGeometry, ranMaterial] = [ran.geometry, ran.material]
    change('box', { style: { fill: '#c9364a' } })
    expect(byCorners('box')).toEqual([])
    const plain = meshOf('box', nodeParts('box', node('box').size, 2).fill)
    expect(plain.material.vertexColors).toBe(false)
    expect(colourOf(plain)).toBe('#c9364a')
    // A material is told once how it paints: the one that painted by corners is not the one that paints one colour.
    const plainMaterial = plain.material
    expect(plainMaterial).not.toBe(ranMaterial)
    change('box', { style: { fill: middle } })
    const again = byCorners('box')
    expect(again).toHaveLength(1)
    expect(again[0].geometry).toBe(ranGeometry)
    expect(again[0].material).not.toBe(plainMaterial)
    expect(colourOf(again[0])).toBe('#ffffff')
  })

  it('turns its run with the shape: the body is the one of the shape unturned, in a group that is turned', () => {
    mount(['box'])
    lay('box')
    const unturned = byCorners('box')[0].geometry
    change('box', { rotation: 90 })
    const runs = byCorners('box')[0]
    expect(runs.geometry).toBe(unturned)
    const group = shape('box')
    expect(group.rotation.y).toBe(nodeRotationY(node('box')))
    group.updateMatrixWorld(true)
    // The first colour stands at the least x of the body: after a quarter turn that side is no longer the west one.
    const { width } = node('box').size
    const start = runs.localToWorld(new Vector3(-width / 2, 0, 0))
    expect(Math.abs(start.x - group.position.x)).toBeLessThan(1e-6)
    expect(Math.abs(Math.abs(start.z - group.position.z) - width / 2)).toBeLessThan(1e-6)
  })

  it.each(['cylinder', 'cloud', 'person', 'zone'])('keeps a %s that bears the words in its one colour', (id) => {
    mount([id])
    const objects = objectsOf(id)
    lay(id)
    expect(node(id).style.fillFrom).toBe(MINT)
    expect(byCorners(id)).toEqual([])
    expect(objectsOf(id)).toBe(objects)
  })

  it('does not ask for the run of a shape whose style has no fill: such a shape stops where it stopped before, at the colour of its line', () => {
    mount(['diamond'])
    const asks = asked.run
    const { fill: _gone, ...bare } = { ...node('diamond').style, fillFrom: MINT, fillTo: PINE }
    const without = (): void => act(() => useDoc.setState((state) => ({ doc: { ...state.doc, nodes: { ...state.doc.nodes, diamond: { ...state.doc.nodes.diamond, style: bare as NodeStyle } } } })))
    expect(without).toThrow(TypeError)
    expect(asked.run).toBe(asks)
  })
})
