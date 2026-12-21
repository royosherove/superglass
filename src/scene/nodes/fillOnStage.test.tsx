// @vitest-environment jsdom
import { act } from 'react'
import type { BufferGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The fill lines of a plain shape under a set that draws lines by hand: the real shape components on the stage
 * of ringStage.testkit.tsx, with the set as the build ships it. What is checked is that the lines are pieces of
 * the one ribbon of the shape's line, and how often the pen and the ground of the fill are asked. How it looks
 * is checked against the running app.
 */

/** How often the pen was asked for an outline, and the ground for the lines of a fill. */
const asked = vi.hoisted(() => ({ pen: 0, fill: 0 }))

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)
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
import { hoverColor, selectionColor } from '../../model/colors'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LINE_BY_HAND } from './freehandLine'
import { closeStage, frame, mount, node, openStage, shape } from './ringStage.testkit'

type Line = Mesh<BufferGeometry, MeshStandardMaterial | MeshBasicMaterial>
/** The line by hand of a shape, where it wears one. */
const lineOf = (id: string) => shape(id).getObjectByName(LINE_BY_HAND) as Line | undefined
/** How many pieces the one ribbon of a shape holds. */
const piecesOf = (id: string): number => lineOf(id)!.geometry.index!.count / 6
/** The pieces of the line round a box at two passes: its fill lines are what the ribbon holds beyond them. */
const OUTLINE = 48
const byHand = (): void => act(() => useDoc.getState().setShapeTheme(freehandSet()!))
const change = (id: string, patch: Parameters<ReturnType<typeof useDoc.getState>['updateNode']>[1]): void => {
  act(() => useDoc.getState().updateNode(id, patch))
  frame()
}

beforeEach(async () => {
  await openStage()
  asked.pen = 0
  asked.fill = 0
})
afterEach(closeStage)

describe('the fill lines of a plain shape on the stage', () => {
  it('are pieces of the one ribbon of its line: a filled shape has as many objects as one whose fill stands alone', () => {
    mount(['box', 'diamond', 'cloud', 'cylinder'])
    byHand()
    frame()
    const filled = ['box', 'diamond', 'cloud', 'cylinder'].map((id) => shape(id).children.length)
    expect(piecesOf('box')).toBeGreaterThan(OUTLINE + 6 * 8)
    for (const id of ['box', 'diamond', 'cloud', 'cylinder']) expect(shape(id).children.filter((child) => child.name === LINE_BY_HAND)).toHaveLength(1)
    expect(asked).toEqual({ pen: 4, fill: 4 })
    // A line that is not told from the fill: the fill stands alone, and the shape is the same objects.
    for (const id of ['box', 'diamond', 'cloud', 'cylinder']) change(id, { style: { stroke: node(id).style.fill } })
    expect(['box', 'diamond', 'cloud', 'cylinder'].map((id) => shape(id).children.length)).toEqual(filled)
    expect(piecesOf('box')).toBe(OUTLINE)
    expect(asked.fill).toBe(4)
  })

  it('asks the pen and the ground 0 times for a move, a hover, a selection and a colour that leaves the line told from the fill', () => {
    mount(['box'])
    byHand()
    frame()
    expect(asked).toEqual({ pen: 1, fill: 1 })
    const made = lineOf('box')!.geometry
    change('box', { position: { x: 40, z: -30 } })
    act(() => useUI.setState({ hoveredNodeId: 'box' }))
    frame()
    act(() => useUI.setState({ hoveredNodeId: null, selection: { nodeIds: ['box'], edgeIds: [] } }))
    frame()
    act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] } }))
    change('box', { style: { fill: '#ffe9b1' } })
    change('box', { style: { stroke: '#7a4b00' } })
    expect(asked).toEqual({ pen: 1, fill: 1 })
    expect(lineOf('box')!.geometry).toBe(made)
    expect(`#${lineOf('box')!.material.color.getHexString()}`).toBe('#7a4b00')
  })

  it('asks them once for a resize, for a new name, for a new width of the line, and for a colour that takes the line under 1.3 to 1 against the fill or back', () => {
    mount(['box'])
    byHand()
    frame()
    const before = piecesOf('box')
    change('box', { size: { ...node('box').size, width: node('box').size.width + 40 } })
    expect(asked).toEqual({ pen: 2, fill: 2 })
    expect(piecesOf('box')).toBeGreaterThan(before)
    change('box', { label: 'A queue of the orders of the day' })
    expect(asked).toEqual({ pen: 3, fill: 3 })
    change('box', { style: { strokeWidth: 3 } })
    expect(asked).toEqual({ pen: 4, fill: 4 })
    change('box', { style: { stroke: node('box').style.fill } })
    expect(asked).toEqual({ pen: 5, fill: 4 })
    expect(piecesOf('box')).toBe(OUTLINE)
    change('box', { style: { stroke: 'auto' } })
    expect(asked).toEqual({ pen: 6, fill: 5 })
    expect(piecesOf('box')).toBeGreaterThan(OUTLINE)
  })

  it('hovered and selected, the one ribbon is flat in the colour of the mark with its fill lines: the same geometry', () => {
    mount(['box'])
    byHand()
    frame()
    const made = lineOf('box')!.geometry
    const background = useDoc.getState().doc.settings.background
    act(() => useUI.setState({ hoveredNodeId: 'box' }))
    frame()
    expect([lineOf('box')!.material.type, `#${lineOf('box')!.material.color.getHexString()}`]).toEqual(['MeshBasicMaterial', hoverColor(background)])
    act(() => useUI.setState({ hoveredNodeId: null, selection: { nodeIds: ['box'], edgeIds: [] } }))
    frame()
    expect([lineOf('box')!.material.type, `#${lineOf('box')!.material.color.getHexString()}`]).toEqual(['MeshBasicMaterial', selectionColor(background)])
    expect(lineOf('box')!.geometry).toBe(made)
    expect(piecesOf('box')).toBeGreaterThan(OUTLINE)
    expect(asked).toEqual({ pen: 1, fill: 1 })
  })

  it('a zone, a person, a standing figure and a picture shape keep their solid fill: the ground is not asked for them', () => {
    mount(['zone', 'person', 'actor', 'robot'])
    byHand()
    frame()
    expect(asked.fill).toBe(0)
    expect(lineOf('person')).toBeDefined()
  })

  it('under any other set nothing is made, and one Undo of the set takes the fill lines away with the line', () => {
    mount(['box', 'cloud'])
    expect(asked).toEqual({ pen: 0, fill: 0 })
    expect(lineOf('box')).toBeUndefined()
    byHand()
    frame()
    expect(piecesOf('box')).toBeGreaterThan(OUTLINE)
    act(() => useDoc.getState().undo())
    frame()
    expect([lineOf('box'), lineOf('cloud')]).toEqual([undefined, undefined])
    expect(asked).toEqual({ pen: 2, fill: 2 })
  })
})
