// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { planSend } from '../../commands/layerSend'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { InteractionLayer } from '../InteractionLayer'
import { useLayerCarry } from './carry'
import { mountOnStage } from './testing'
import type { TestStage } from './testing'

/**
 * Where the carry's plate is mounted (the one line of scene/InteractionLayer.tsx): among the editor's visuals,
 * so that it is on the stage while a carry is in hand and in no picture and no clip. The layer's other visuals
 * and the controller are left out: this is about the mount alone.
 */
vi.mock('../handles/Handles', () => ({ Handles: () => null }))
vi.mock('../interaction/controller', () => ({ attachInteraction: () => () => {} }))
vi.mock('../interaction/view/AlignmentGuides', () => ({ AlignmentGuides: () => null }))
vi.mock('../interaction/view/ConnectionDots', () => ({ ConnectionDots: () => null }))
vi.mock('../interaction/view/ConnectionPreview', () => ({ ConnectionPreview: () => null }))
vi.mock('../interaction/view/EndHint', () => ({ EndHint: () => null }))
vi.mock('../interaction/view/PlacementGhost', () => ({ PlacementGhost: () => null }))
vi.mock('../interaction/view/useCameraWatch', () => ({ useCameraWatch: () => {} }))
vi.mock('../interaction/view/useStageCursor', () => ({ useStageCursor: () => {} }))
vi.mock('../layerRaise/DragCard', () => ({ DragCard: () => null }))

let stage: TestStage

beforeEach(() => {
  useDoc.getState().newDocument('mount')
  const { doc } = useDoc.getState()
  const id = useDoc.getState().addNode({ layerId: doc.layers[0].id })
  const plan = planSend(useDoc.getState().doc, [id], 1, [id])
  if (!plan) throw new Error('no shape may move')
  useUI.setState({ exporting: false })
  useLayerCarry.setState({ carry: { nodeId: id, plan, wordsAt: { x: 0, y: 240, z: 0 } } })
  stage = mountOnStage(<InteractionLayer />)
})

afterEach(() => {
  stage.unmount()
  useLayerCarry.setState({ carry: null })
  useUI.setState({ exporting: false })
})

describe('the plate of a carry on the stage of the editor', () => {
  it('is there while a carry is in hand', () => {
    expect(stage.named('layer-carry')).toHaveLength(1)
  })

  it('is in no picture and no clip: gone while the stage is captured, and back after', () => {
    act(() => useUI.setState({ exporting: true }))
    expect(stage.named('layer-carry')).toEqual([])
    expect(stage.box.querySelector('[data-testid="layer-carry-says"]')).toBeNull()
    act(() => useUI.setState({ exporting: false }))
    expect(stage.named('layer-carry')).toHaveLength(1)
  })
})
