// @vitest-environment jsdom
import { act, Profiler } from 'react'
import type { Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layerElevation } from '../../../model/layers'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { InteractionLayer } from '../../InteractionLayer'
import { mountOnStage } from '../../layerCarry/testing'
import type { TestStage } from '../../layerCarry/testing'
import { showDropSpot, useDropSpot } from '../../overlay/dropSpot'
import { DropSpot } from './DropSpot'

/** The square that marks where held files will stand, on a stage with no graphics card behind it. */

let stage: TestStage
/** How often the square, and its neighbour on the stage, were rendered. */
const rendered = { square: 0, neighbour: 0 }

const square = (): Object3D | undefined => stage.named('drop-spot')[0]
const show = (at: { x: number; z: number } | null) => act(() => showDropSpot(at))

beforeEach(() => {
  useDoc.getState().newDocument('Shop')
  const upper = useDoc.getState().addLayer()
  useUI.setState({ activeLayerId: upper })
  useDropSpot.setState({ at: null })
  rendered.square = 0
  rendered.neighbour = 0
  stage = mountOnStage(
    <>
      <Profiler id="neighbour" onRender={() => (rendered.neighbour += 1)}>
        <group name="neighbour" />
      </Profiler>
      <Profiler id="square" onRender={() => (rendered.square += 1)}>
        <DropSpot />
      </Profiler>
    </>,
  )
})

afterEach(() => stage.unmount())

describe('the square where held files will stand', () => {
  it('is not on the stage while no files are held', () => {
    expect(square()).toBeUndefined()
  })

  it('lies at the place, on the active layer', () => {
    show({ x: 40, z: 20 })
    const { doc } = useDoc.getState()
    const elevation = layerElevation(doc, useUI.getState().activeLayerId)
    expect(elevation).toBeGreaterThan(0)
    expect(square()?.position.toArray()).toEqual([40, elevation, 20])
  })

  it('goes when the place does', () => {
    show({ x: 40, z: 20 })
    show(null)
    expect(square()).toBeUndefined()
  })

  it('is nothing a pointer can take: no part of it answers a ray', () => {
    show({ x: 40, z: 20 })
    const parts: Object3D[] = []
    square()?.traverse((part) => void parts.push(part))
    const drawn = parts.filter((part) => 'geometry' in part)
    expect(drawn.length).toBeGreaterThan(0)
    for (const part of drawn) {
      const hits: unknown[] = []
      part.raycast(undefined as never, hits as never)
      expect(hits).toEqual([])
    }
  })

  it('moves ten times and its neighbour on the stage is rendered no further', () => {
    show({ x: 0, z: 0 })
    const before = { ...rendered }
    for (let move = 1; move <= 10; move++) show({ x: move * 20, z: 0 })
    expect(square()?.position.x).toBe(200)
    expect(rendered.square - before.square).toBe(10)
    expect(rendered.neighbour).toBe(before.neighbour)
  })
})

/**
 * Where the square is mounted (the one line of scene/InteractionLayer.tsx): among the editor's visuals. The
 * layer's other visuals and the controller are left out: this is about the mount alone.
 */
vi.mock('../../handles/Handles', () => ({ Handles: () => null }))
vi.mock('../controller', () => ({ attachInteraction: () => () => {} }))
vi.mock('./AlignmentGuides', () => ({ AlignmentGuides: () => null }))
vi.mock('./ConnectionDots', () => ({ ConnectionDots: () => null }))
vi.mock('./ConnectionPreview', () => ({ ConnectionPreview: () => null }))
vi.mock('./EndHint', () => ({ EndHint: () => null }))
vi.mock('./PlacementGhost', () => ({ PlacementGhost: () => null }))
vi.mock('./useCameraWatch', () => ({ useCameraWatch: () => {} }))
vi.mock('./useStageCursor', () => ({ useStageCursor: () => {} }))
vi.mock('../../layerCarry/CarryPlate', () => ({ CarryPlate: () => null }))
vi.mock('../../dropInto/DropIntoPlate', () => ({ DropIntoPlate: () => null }))
vi.mock('../../layerRaise/DragCard', () => ({ DragCard: () => null }))

describe('the square on the stage of the editor', () => {
  it('is in no picture and no export: gone while the stage is captured, and back after', () => {
    stage.unmount()
    stage = mountOnStage(<InteractionLayer />)
    show({ x: 40, z: 20 })
    expect(stage.named('drop-spot')).toHaveLength(1)
    act(() => useUI.setState({ exporting: true }))
    expect(stage.named('drop-spot')).toEqual([])
    act(() => useUI.setState({ exporting: false }))
    expect(stage.named('drop-spot')).toHaveLength(1)
  })
})
