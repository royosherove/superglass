// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../../model/defaults'
import { putHomeLoop } from '../../../model/homeLoop'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { InteractionLayer } from '../../InteractionLayer'
import { mountOnStage } from '../../layerCarry/testing'
import type { TestStage } from '../../layerCarry/testing'
import { showDropSpot } from '../../overlay/dropSpot'

/**
 * Where the ring of a home is mounted (two lines of scene/InteractionLayer.tsx): among the editor's visuals, and
 * alone of them in the film of a recording that asked for the tools of the canvas. The layer's other visuals and
 * the controller are left out but the square of a drop, which stands for the marks that stay out of every film.
 */
vi.mock('../../handles/Handles', () => ({ Handles: () => null }))
vi.mock('../controller', () => ({ attachInteraction: () => () => {} }))
vi.mock('./AlignmentGuides', () => ({ AlignmentGuides: () => null }))
vi.mock('./ConnectionDots', () => ({ ConnectionDots: () => null }))
// The ring reads from this file how far it stands outside its shape: these rows count rings and measure none.
vi.mock('./ConnectionPreview', () => ({ ConnectionPreview: () => null, RING_GROW: 0 }))
vi.mock('./EndHint', () => ({ EndHint: () => null }))
vi.mock('./HomeLoopDraft', () => ({ HomeLoopDraft: () => null }))
vi.mock('./PlacementGhost', () => ({ PlacementGhost: () => null }))
vi.mock('./useCameraWatch', () => ({ useCameraWatch: () => {} }))
vi.mock('./useStageCursor', () => ({ useStageCursor: () => {} }))
vi.mock('../../layerCarry/CarryPlate', () => ({ CarryPlate: () => null }))
vi.mock('../../dropInto/DropIntoPlate', () => ({ DropIntoPlate: () => null }))
vi.mock('../../layerRaise/DragCard', () => ({ DragCard: () => null }))

let stage: TestStage
const AT_REST = { exporting: false, filmShowsTools: false, filmShowsHover: false, filmHover: null, pickedHomeLoopId: null }
const marks = (): [rings: number, squares: number] => [stage.named('home-ring').length, stage.named('drop-spot').length]

beforeEach(() => {
  const doc = createDocument('Kitchen')
  const layerId = doc.layers[0].id
  doc.nodes.sink = createNode({ id: 'sink', layerId, kind: 'box', x: 0, z: 0, label: 'Sink' })
  doc.nodes.rack = createNode({ id: 'rack', layerId, kind: 'box', x: 400, z: 0, label: 'Rack' })
  putHomeLoop(doc, { id: 'rinse', home: 'sink', end: 'rack', color: '#ff8a3d' })
  useDoc.getState().setDocument(doc)
  useUI.setState({ ...AT_REST, viewMode: '2d', shownNodeIds: null, focusLayerIds: [], presenting: false })
  stage = mountOnStage(<InteractionLayer />)
  act(() => showDropSpot({ x: 40, z: 20 }))
})

afterEach(() => {
  act(() => showDropSpot(null))
  stage.unmount()
  useUI.setState(AT_REST)
})

describe('the ring of a home on the stage', () => {
  it('stands at work round the home of the loop that the person picked, and in no picture and no clip', () => {
    act(() => useUI.getState().pickHomeLoop('rinse'))
    expect(marks()).toEqual([1, 1])
    act(() => useUI.setState({ exporting: true }))
    expect(marks()).toEqual([0, 0])
    act(() => useUI.setState({ exporting: false }))
    expect(marks()).toEqual([1, 1])
  })

  it('stands in the film of a recording that asked for the tools of the canvas where the film laid the loop: once, and no other mark of the editor with it', () => {
    act(() => useUI.setState({ exporting: true, filmShowsTools: true, filmHover: { nodeId: null, edgeId: null, loopId: 'rinse' } }))
    expect(marks()).toEqual([1, 0])
    act(() => useUI.setState({ filmHover: null }))
    expect(marks()).toEqual([0, 0])
  })

  it('stands in the film of a recording that shows the hover where the film laid the loop as lit: once, and no other mark of the editor with it', () => {
    act(() => useUI.setState({ exporting: true, filmShowsHover: true, filmHover: { nodeId: null, edgeId: null, loopId: null, litLoopId: 'rinse' } }))
    expect(marks()).toEqual([1, 0])
    act(() => useUI.setState({ filmHover: { nodeId: null, edgeId: null, loopId: null } }))
    expect(marks()).toEqual([0, 0])
  })

  it('is not in a film that shows the hover alone for the loop laid as picked, nor in one that shows the tools alone for the loop laid as lit', () => {
    act(() => useUI.setState({ exporting: true, filmShowsHover: true, filmHover: { nodeId: null, edgeId: null, loopId: 'rinse' } }))
    expect(marks()).toEqual([0, 0])
    act(() => useUI.setState({ filmShowsHover: false, filmShowsTools: true, filmHover: { nodeId: null, edgeId: null, loopId: null, litLoopId: 'rinse' } }))
    expect(marks()).toEqual([0, 0])
  })

  it('is in neither film for the loop that the person picked', () => {
    act(() => useUI.getState().pickHomeLoop('rinse'))
    act(() => useUI.setState({ exporting: true, filmShowsTools: true, filmShowsHover: true }))
    expect(marks()).toEqual([0, 0])
  })
})
