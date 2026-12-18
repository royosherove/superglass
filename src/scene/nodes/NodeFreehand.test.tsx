// @vitest-environment jsdom
import { act } from 'react'
import type { BufferGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A plain shape under a set that draws lines by hand (src/freehand/on.ts): the real shape components on the
 * stage of ringStage.testkit.tsx, with the set as the build ships it. What is checked is what a shape is drawn
 * from and painted with, and how often the pen is asked. How it looks is checked against the running app.
 */

/** How often the pen was asked for an outline. */
const pen = vi.hoisted(() => ({ asked: 0 }))
/** What `nodePulse(id)` answers, by shape; 0 for a shape that is not named. */
const pulses = vi.hoisted(() => new Map<string, number>())

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => ({ ...(await import('./ringLooks.testkit')).pulse, nodePulse: (id: string) => pulses.get(id) ?? 0 }))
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

import { freehandSet } from '../../freehand/on'
import { nodeParts, outlineHeight } from '../../geometry/shapes3d'
import { lineColor } from '../../freehand/ink'
import { hoverColor, selectionColor } from '../../model/colors'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { PULSE_RIM_GLOW } from './constants'
import { LINE_BY_HAND, LINE_LIFT } from './freehandLine'
import { emphasis } from './ringLooks.testkit'
import { closeStage, frame, mount, node, openStage, shape } from './ringStage.testkit'

/** The line by hand of a shape, where it wears one. */
const lineOf = (id: string) => shape(id).getObjectByName(LINE_BY_HAND) as Mesh<BufferGeometry, MeshStandardMaterial | MeshBasicMaterial> | undefined
/** The pieces of a shape's body that are lit as a solid is: its fill, then its border where it has one. */
const bodyOf = (id: string) => shape(id).children.filter((child) => child.name === '' && ((child as Mesh).material as MeshStandardMaterial | undefined)?.type === 'MeshStandardMaterial')
const colourOf = (id: string): string => `#${lineOf(id)!.material.color.getHexString()}`
const background = (): string => useDoc.getState().doc.settings.background
const byHand = (): void => act(() => useDoc.getState().setShapeTheme(freehandSet()!))

beforeEach(async () => {
  await openStage()
  pulses.clear()
  pen.asked = 0
})
afterEach(closeStage)

describe('a plain shape under a set that draws lines by hand', () => {
  it('wears the line of the pen in the place of its border: a body with no border of its own, and as many objects as before', () => {
    mount(['box', 'diamond', 'cloud'])
    const before = ['box', 'diamond', 'cloud'].map((id) => bodyOf(id).length)
    expect(before).toEqual([2, 2, 2])
    byHand()
    frame()
    for (const id of ['box', 'diamond', 'cloud']) {
      expect(lineOf(id)).toBeDefined()
      expect(bodyOf(id)).toHaveLength(1)
      expect(colourOf(id)).toBe(lineColor(node(id), background(), true))
      expect(lineOf(id)!.raycast(null as never, null as never)).toBeNull()
    }
    expect(pen.asked).toBe(3)
  })

  it('leaves a picture shape and a pipe as they were: they wear no line by hand', () => {
    act(() => void useDoc.getState().addNode({ id: 'pipe', kind: 'pipe', layerId: node('box').layerId, x: 2400 }))
    mount(['robot', 'pipe'])
    const before = bodyOf('pipe').length
    byHand()
    frame()
    for (const id of ['robot', 'pipe']) expect(lineOf(id)).toBeUndefined()
    expect(bodyOf('pipe')).toHaveLength(before)
    expect(pen.asked).toBe(0)
  })

  it('mounts nothing new under any other set, and takes the line away when the set is left', () => {
    mount(['box'])
    expect(lineOf('box')).toBeUndefined()
    byHand()
    frame()
    expect(lineOf('box')).toBeDefined()
    act(() => useDoc.getState().undo())
    frame()
    expect(lineOf('box')).toBeUndefined()
    expect(bodyOf('box')).toHaveLength(2)
  })

  it('asks the pen 0 times for a move, a hover and a selection, and once for a resize', () => {
    mount(['box'])
    byHand()
    frame()
    expect(pen.asked).toBe(1)
    const made = lineOf('box')!.geometry
    act(() => useDoc.getState().updateNode('box', { position: { x: 40, z: -30 } }))
    frame()
    act(() => useUI.setState({ hoveredNodeId: 'box' }))
    frame()
    act(() => useUI.setState({ hoveredNodeId: null, selection: { nodeIds: ['box'], edgeIds: [] } }))
    frame()
    expect(pen.asked).toBe(1)
    expect(lineOf('box')!.geometry).toBe(made)
    act(() => useDoc.getState().updateNode('box', { size: { ...node('box').size, width: node('box').size.width + 40 } }))
    frame()
    expect(pen.asked).toBe(2)
    expect(lineOf('box')!.geometry).not.toBe(made)
  })

  it('takes the colour of a hover and of a selection, flat, and keeps its width: the same geometry', () => {
    mount(['box'])
    byHand()
    frame()
    const made = lineOf('box')!.geometry
    expect(lineOf('box')!.material.type).toBe('MeshStandardMaterial')
    act(() => useUI.setState({ hoveredNodeId: 'box' }))
    frame()
    expect(lineOf('box')!.material.type).toBe('MeshBasicMaterial')
    expect(colourOf('box')).toBe(hoverColor(background()))
    act(() => useUI.setState({ hoveredNodeId: null, selection: { nodeIds: ['box'], edgeIds: [] } }))
    frame()
    expect(colourOf('box')).toBe(selectionColor(background()))
    expect(lineOf('box')!.geometry).toBe(made)
    // The body under it is asked for no border and no mark at any of these moments.
    expect(bodyOf('box')).toHaveLength(1)
  })

  it('fades with a shape that steps back, and in the colour of a mark stays as strong as a mark', () => {
    mount(['box'])
    byHand()
    emphasis.set('box', 0.25)
    frame()
    expect(lineOf('box')!.material.opacity).toBe(0.25)
    expect(lineOf('box')!.material.transparent).toBe(true)
    act(() => useUI.setState({ hoveredNodeId: 'box' }))
    frame()
    expect(lineOf('box')!.material.opacity).toBe(1)
  })

  it('is lit by a pulse as a border is, and goes dark with it', () => {
    mount(['box'])
    byHand()
    pulses.set('box', 1)
    frame()
    expect((lineOf('box')!.material as MeshStandardMaterial).emissiveIntensity).toBe(PULSE_RIM_GLOW)
    pulses.clear()
    frame()
    expect((lineOf('box')!.material as MeshStandardMaterial).emissiveIntensity).toBe(0)
  })

  it('draws no line for a width of nought, and no border either', () => {
    act(() => useDoc.getState().updateNode('box', { style: { strokeWidth: 0 } }))
    mount(['box'])
    byHand()
    frame()
    expect(lineOf('box')).toBeUndefined()
    expect(bodyOf('box')).toHaveLength(1)
  })

  it('lets its line go with its shape', () => {
    mount(['box'])
    byHand()
    frame()
    let gone = 0
    lineOf('box')!.geometry.addEventListener('dispose', () => gone++)
    mount([])
    expect(gone).toBe(1)
  })
})

describe('a can, a person, a standing figure and an image under a set that draws lines by hand', () => {
  /** The heights at which the line of a shape lies. */
  const heightsOf = (id: string): number[] => [...new Set(Array.from(lineOf(id)!.geometry.getAttribute('position').array).filter((_, at) => at % 3 === 1))]

  it('a can wears the line on its top edge; its bands and its lid ring keep the colour of the line, and the band of its border is painted and lit as its fill', () => {
    mount(['cylinder'])
    byHand()
    frame()
    const { size, style } = node('cylinder')
    const parts = nodeParts('cylinder', size, style.strokeWidth)
    const materialOf = (geometry: BufferGeometry | null) => ((shape('cylinder').children as Mesh[]).find((mesh) => mesh.geometry === geometry)!.material as MeshStandardMaterial)
    const ink = lineColor(node('cylinder'), background(), true)
    expect([parts.fill, parts.rim, parts.trim].map((part) => `#${materialOf(part).color.getHexString()}`)).toEqual([style.fill.toLowerCase(), style.fill.toLowerCase(), ink])
    expect(colourOf('cylinder')).toBe(ink)
    expect(heightsOf('cylinder')).toEqual([Math.fround(size.height + LINE_LIFT)])
    expect(pen.asked).toBe(1)
    pulses.set('cylinder', 1)
    frame()
    expect(materialOf(parts.rim).emissiveIntensity).toBe(materialOf(parts.fill).emissiveIntensity)
    expect(materialOf(parts.fill).emissiveIntensity).toBeGreaterThan(0)
    expect((lineOf('cylinder')!.material as MeshStandardMaterial).emissiveIntensity).toBe(PULSE_RIM_GLOW)
  })

  it('a person wears one line round its head and its shoulders, a standing figure one on its plate: each on a body with no border of its own', () => {
    mount(['person', 'actor'])
    expect(['person', 'actor'].map((id) => bodyOf(id).length)).toEqual([2, 2])
    byHand()
    frame()
    expect(['person', 'actor'].map((id) => bodyOf(id).length)).toEqual([1, 1])
    expect(heightsOf('person')).toEqual([Math.fround(node('person').size.height + LINE_LIFT)])
    expect(heightsOf('actor')).toEqual([Math.fround(outlineHeight('actor', node('actor').size) + LINE_LIFT)])
    expect(pen.asked).toBe(2)
  })

  it('an image wears a line where it was given one, and none at its usual width of nought', () => {
    const layerId = node('box').layerId
    act(() => {
      useDoc.getState().addNode({ id: 'framed', kind: 'image', layerId, x: 2400, style: { strokeWidth: 2 } })
      useDoc.getState().addNode({ id: 'bare', kind: 'image', layerId, x: 2800 })
    })
    expect(node('bare').style.strokeWidth).toBe(0)
    mount(['framed', 'bare'])
    byHand()
    frame()
    expect(lineOf('framed')).toBeDefined()
    expect(heightsOf('framed')).toEqual([Math.fround(node('framed').size.height + LINE_LIFT)])
    expect(lineOf('bare')).toBeUndefined()
    expect(pen.asked).toBe(1)
  })
})
