// @vitest-environment jsdom
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dragCardSays, letGoHidesSays } from '../../commands/defs/layerRaise'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { InteractionLayer } from '../InteractionLayer'
import { mountOnStage } from '../layerCarry/testing'
import type { TestStage } from '../layerCarry/testing'
import { TAB } from '../stage/sheets/tabSlide'

/**
 * The card at the hand while a layer is dragged by its name, on the stage of the editor as scene/InteractionLayer.tsx
 * mounts it. The drag itself is stood in for: it says where its pointer is, and the stage says that a layer is
 * dragged. The stage is 800 by 600 at the corner of the page, seen straight on: a point of the page is the same
 * point of the stage.
 */
const drag = vi.hoisted(() => ({ pointer: null as { x: number; y: number } | null, atTheTop: false }))
vi.mock('./drag', () => ({ layerDragPointer: () => drag.pointer, layerDragAtTheTop: () => drag.atTheTop }))
vi.mock('../bridge', async (original) => ({
  ...(await original<typeof import('../bridge')>()),
  stageOnPage: () => ({ width: 800, height: 600, toPage: (x: number, y: number) => ({ x, y }) }),
  pointerRay: (x: number, y: number) => new THREE.Ray(new THREE.Vector3(x - 400, 300 - y, 5), new THREE.Vector3(0, 0, -1)),
}))
vi.mock('../handles/Handles', () => ({ Handles: () => null }))
// What says which layers go at the top reads the commands, and those the stage's own hands.
vi.mock('../interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
vi.mock('../interaction/controller', () => ({ attachInteraction: () => () => {} }))
vi.mock('../interaction/view/AlignmentGuides', () => ({ AlignmentGuides: () => null }))
vi.mock('../interaction/view/ConnectionDots', () => ({ ConnectionDots: () => null }))
vi.mock('../interaction/view/ConnectionPreview', () => ({ ConnectionPreview: () => null }))
vi.mock('../interaction/view/EndHint', () => ({ EndHint: () => null }))
vi.mock('../interaction/view/PlacementGhost', () => ({ PlacementGhost: () => null }))
vi.mock('../interaction/view/useCameraWatch', () => ({ useCameraWatch: () => {} }))
vi.mock('../interaction/view/useStageCursor', () => ({ useStageCursor: () => {} }))

let stage: TestStage
let mid: string
let top: string

/** The plate with these words, or undefined: the box it is drawn in is moved over the stage. */
const plate = (words: string) => [...stage.box.querySelectorAll<HTMLElement>('div')].find((div) => div.children.length === 0 && div.textContent === words)
const cards = () => stage.named('layer-drag-card')
const beginDrag = (layerId: string, pointer: { x: number; y: number }) =>
  act(() => {
    // As the drag does: the layer in hand, then the gesture of the stage, then where its pointer is.
    useUI.getState().setActiveLayer(layerId)
    useUI.getState().setGesture('layerRaise')
    drag.pointer = pointer
  })
const endDrag = () =>
  act(() => {
    drag.pointer = null
    drag.atTheTop = false
    useUI.getState().setGesture(null)
  })
/** The drag says whether its name is held at the top of the stage, and a frame is drawn: the card hears it there and says it once it is drawn again. */
const atTheTopIs = (atTheTop: boolean) =>
  act(async () => {
    drag.atTheTop = atTheTop
    stage.frame()
  })
/** Where the box of the plate was moved to, in px of the stage. */
const movedTo = (words: string) => plate(words)?.parentElement?.style.transform.match(/-?[\d.]+(?=px)/g)?.slice(0, 2).map(Number)

beforeEach(() => {
  useDoc.getState().newDocument('card')
  mid = useDoc.getState().addLayer({ name: 'Mid' })
  top = useDoc.getState().addLayer({ relativeTo: mid, where: 'above', name: 'Top' })
  useUI.setState({ exporting: false, gesture: null, asideLayerIds: [] })
  drag.pointer = null
  stage = mountOnStage(<InteractionLayer />)
})

afterEach(() => {
  endDrag()
  stage.unmount()
  useUI.setState({ exporting: false })
})

describe('the card at the hand while a layer is dragged by its name', () => {
  it('is not there while no name is dragged', () => {
    expect(cards()).toEqual([])
  })

  it('comes as the drag begins, with the words of the one function, over the name beside the pointer', () => {
    beginDrag(mid, { x: 300, y: 300 })
    stage.frame()
    const words = dragCardSays(useDoc.getState().doc, mid)
    expect(words).toBe('“Mid”')
    expect(cards()).toHaveLength(1)
    expect(movedTo(words)).toEqual([300, 300 - TAB.height])
  })

  it('follows the pointer in the frame of its move, across the page too', () => {
    beginDrag(mid, { x: 300, y: 300 })
    stage.frame()
    drag.pointer = { x: 420, y: 180 }
    stage.frame()
    expect(movedTo('“Mid”')).toEqual([420, 180 - TAB.height])
  })

  it('says how far the layer is raised as the room is laid, and which layer a layer rests on', () => {
    beginDrag(mid, { x: 300, y: 300 })
    act(() => useDoc.getState().setLayerGap(mid, 119.6))
    expect(plate('“Mid” raised 120')).toBeDefined()
    endDrag()
    beginDrag(top, { x: 300, y: 200 })
    expect(plate('“Top” rests on “Mid”')).toBeDefined()
  })

  it('says what a letting go hides while the name is held at the top of the stage, with how many layers above go with it, and the height again under it', async () => {
    beginDrag(mid, { x: 300, y: 30 })
    act(() => useDoc.getState().setLayerGap(mid, 119.6))
    const [hides, raised] = [letGoHidesSays(useDoc.getState().doc, mid, 1), '“Mid” raised 120']
    expect(hides).toBe('Let go to hide “Mid” and the layer above it')
    await atTheTopIs(true)
    await vi.waitFor(() => expect([plate(hides) !== undefined, plate(raised)]).toEqual([true, undefined]))
    await atTheTopIs(false)
    await vi.waitFor(() => expect([plate(hides), plate(raised) !== undefined]).toEqual([undefined, true]))
  })

  it('at the top counts only the layers above that are on the stage', async () => {
    beginDrag(mid, { x: 300, y: 30 })
    act(() => useUI.getState().setLayersAside([top]))
    await atTheTopIs(true)
    await vi.waitFor(() => expect(plate('Let go to hide “Mid”')).toBeDefined())
  })

  it('takes no press', () => {
    beginDrag(mid, { x: 300, y: 300 })
    expect(plate('“Mid”')?.style.pointerEvents).toBe('none')
  })

  it('is gone as the drag ends', () => {
    beginDrag(mid, { x: 300, y: 300 })
    endDrag()
    expect([cards(), plate('“Mid”')]).toEqual([[], undefined])
  })

  it('is in no picture and no clip: gone while the stage is captured', () => {
    beginDrag(mid, { x: 300, y: 300 })
    act(() => useUI.setState({ exporting: true }))
    expect([cards(), plate('“Mid”')]).toEqual([[], undefined])
  })
})
