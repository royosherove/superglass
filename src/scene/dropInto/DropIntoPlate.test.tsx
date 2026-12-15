// @vitest-environment jsdom
import { act } from 'react'
import type * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { nodeTopY } from '../../model/geometry'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { InteractionLayer } from '../InteractionLayer'
import { mountOnStage } from '../layerCarry/testing'
import type { TestStage } from '../layerCarry/testing'
import { DropIntoPlate } from './DropIntoPlate'
import { useDropInto } from './offer'
import type { DropOffer } from './offer'
import { DROP_GROW_MS, DROP_LIT_MS, DROP_SETTLE_MS, FRAME_PX } from './place'

/**
 * The frame, the mark and the words of an offer, drawn by the real component on a stage with no graphics card
 * behind it, from the offer's store alone (no gesture is needed to show them). The stage is 800 by 600 and shows
 * one unit as one px; "CI pipeline" is 120 wide and 80 deep.
 */
const SIZE = { width: 120, depth: 80, height: 40 }

const lessMotion = vi.hoisted(() => ({ asked: false }))
vi.mock('../stage/sheets/pulse', async (original) => ({ ...(await original<typeof import('../stage/sheets/pulse')>()), prefersReducedMotion: () => lessMotion.asked }))

let stage: TestStage

function load(): void {
  const doc = createDocument('Plate')
  doc.nodes.b = createNode({ id: 'b', layerId: doc.layers[0].id, x: 40, z: 60, size: SIZE, label: 'CI pipeline' })
  useDoc.getState().setDocument(doc)
}

function offered(over: Partial<DropOffer> = {}): void {
  const doc = useDoc.getState().doc
  const offer: DropOffer = { targetId: 'b', ids: ['a'], says: 'Put in the diagram inside CI pipeline', more: [], refused: false, makes: false, bar: 'Let go.', wordsAt: { x: 40, y: nodeTopY(doc, doc.nodes.b), z: 60 }, ...over }
  act(() => useDropInto.setState({ offer }))
  stage.frame()
}

const pass = (ms: number): void => {
  act(() => void vi.advanceTimersByTime(ms))
  stage.frame()
}

const frame = (): THREE.Object3D | undefined => stage.named('drop-into-frame')[0]
/** How far outside the shape the frame's box stands on each side, in px, as it is drawn now. */
const outside = (): [number, number] => [(frame()!.scale.x * SIZE.width - SIZE.width) / 2, (frame()!.scale.z * SIZE.depth - SIZE.depth) / 2]
const words = (): string[] => [...stage.box.querySelectorAll('[data-testid="drop-into-says"], [data-testid="drop-into-more"]')].map((line) => line.textContent ?? '')

/** The words' box as a browser would lay it out: this page lays nothing out, and words with no size never stand on the stage. */
const WORDS = { width: 300, height: 40 }

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(WORDS.width)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(WORDS.height)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  lessMotion.asked = false
  load()
  useUI.setState({ exporting: false })
  useDropInto.setState({ offer: null, landed: null })
  stage = mountOnStage(<DropIntoPlate />)
})

afterEach(() => {
  stage.unmount()
  useDropInto.setState({ offer: null, landed: null })
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the frame round the shape held over', () => {
  it('is not there at rest', () => {
    expect(stage.named('drop-into')).toEqual([])
    expect(words()).toEqual([])
  })

  it('grows from the shape\'s outline to stand 8 px outside it on every side, in 150 ms, round the shape where it stands', () => {
    offered()
    expect(outside()[0]).toBeLessThan(FRAME_PX)
    pass(DROP_GROW_MS / 2)
    expect(outside()[0]).toBeGreaterThan(0)
    expect(outside()[0]).toBeLessThan(FRAME_PX)
    pass(DROP_GROW_MS)
    expect(outside()).toEqual([FRAME_PX, FRAME_PX])
    const doc = useDoc.getState().doc
    expect(frame()!.parent!.position.toArray()).toEqual([40, nodeTopY(doc, doc.nodes.b), 60])
    expect(frame()!.visible).toBe(true)
  })

  it('asks for frames while it grows and for none once it has grown', () => {
    offered()
    const growing = stage.framesAsked()
    pass(DROP_GROW_MS / 2)
    expect(stage.framesAsked()).toBeGreaterThan(growing)
    pass(DROP_GROW_MS)
    const grown = stage.framesAsked()
    stage.frame()
    stage.frame()
    expect(stage.framesAsked()).toBe(grown)
  })

  it('wears the mark of a diagram at its north-east corner, with a plus only where a diagram will be made', () => {
    offered()
    pass(DROP_GROW_MS)
    const mark = stage.named('drop-into-mark')[0]
    expect(mark.position.toArray()).toEqual([SIZE.width / 2 + FRAME_PX, 0, -SIZE.depth / 2 - FRAME_PX])
    expect(stage.named('drop-into-plus')).toEqual([])
    offered({ makes: true })
    expect(stage.named('drop-into-plus')).toHaveLength(1)
  })

  it('is found by no pointer', () => {
    offered()
    const meshes: THREE.Mesh[] = []
    stage.named('drop-into')[0].traverse((o) => void ((o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh)))
    expect(meshes.length).toBeGreaterThan(2)
    for (const mesh of meshes) expect(mesh.raycast({} as THREE.Raycaster, [])).toBeNull()
  })

  it('where less motion is asked it is whole at once', () => {
    lessMotion.asked = true
    offered()
    expect(outside()).toEqual([FRAME_PX, FRAME_PX])
  })
})

describe('the words over it', () => {
  it('say what letting go will do, and under it each thing that is true, a line each', () => {
    offered({ says: 'Make a diagram inside CI pipeline with Pull request', more: ['Its connector to CI pipeline is removed (nothing inside to join yet)', '2 connectors that leave CI pipeline wait.'] })
    expect(words()).toEqual(['Make a diagram inside CI pipeline with Pull request', 'Its connector to CI pipeline is removed (nothing inside to join yet)', '2 connectors that leave CI pipeline wait.'])
  })

  it('stand over the frame, centred on it and 8 px clear of the mark at its corner, and the frame is not drawn before they stand', () => {
    offered()
    const says = stage.box.querySelector<HTMLElement>('[data-testid="drop-into-says"]')!
    // The shape's body is seen from x 380 to 500 and from y 260 to 300 on this stage; the frame stands 8 px outside it,
    // and the mark with its plus 24.18 px over the frame's top (13 px a half-side, 1.86 half-sides).
    const [, left, top] = /translate3d\(([\d.]+)px, ([\d.]+)px/.exec(says.parentElement!.parentElement!.style.transform)!
    expect(Number(left)).toBe(440 - WORDS.width / 2)
    expect(Number(top)).toBeCloseTo(260 - FRAME_PX - 24.18 - 8 - WORDS.height, 5)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(0)
    act(() => useDropInto.setState({ offer: null }))
    offered()
    pass(DROP_GROW_MS)
    expect(frame()!.parent!.visible).toBe(false)
  })

  it('a refusal shows its sentence alone, and no frame and no mark', () => {
    offered({ refused: true, says: 'CI pipeline is locked: unlock it to put shapes inside it.' })
    expect(words()).toEqual(['CI pipeline is locked: unlock it to put shapes inside it.'])
    expect(stage.named('drop-into-frame')).toEqual([])
    expect(stage.named('drop-into-mark')).toEqual([])
  })

  it('a shape too small to aim at shows nothing on the stage: the bar alone speaks', () => {
    offered({ refused: true, says: '' })
    expect(words()).toEqual([])
    expect(stage.named('drop-into-frame')).toEqual([])
  })
})

describe('after a drop that went inside', () => {
  const dropped = (): void => {
    offered()
    pass(DROP_GROW_MS)
    act(() => useDropInto.setState({ offer: null, landed: { targetId: 'b', makes: false } }))
    stage.frame()
  }

  it('the frame closes onto the shape in 150 ms, the mark stays lit 600 ms, then both are gone and nothing is left in the store', () => {
    dropped()
    expect(words()).toEqual([])
    expect(outside()).toEqual([FRAME_PX, FRAME_PX])
    pass(DROP_SETTLE_MS / 2)
    expect(outside()[0]).toBeGreaterThan(0)
    expect(outside()[0]).toBeLessThan(FRAME_PX)
    pass(DROP_SETTLE_MS)
    expect(frame()!.visible).toBe(false)
    expect(stage.named('drop-into-mark')).toHaveLength(1)
    const settled = stage.framesAsked()
    stage.frame()
    expect(stage.framesAsked()).toBe(settled)
    pass(DROP_LIT_MS)
    expect(stage.named('drop-into')).toEqual([])
    expect(useDropInto.getState()).toEqual({ offer: null, landed: null })
  })

  it('where less motion is asked the frame is gone at once and the mark is lit the same time', () => {
    lessMotion.asked = true
    dropped()
    expect(frame()!.visible).toBe(false)
    expect(stage.named('drop-into-mark')).toHaveLength(1)
    pass(DROP_LIT_MS)
    expect(stage.named('drop-into')).toEqual([])
  })

  it('an Undo within it takes it down', () => {
    act(() => useDoc.getState().apply((doc) => void (doc.nodes.b.label = 'CI')))
    dropped()
    act(() => useDoc.getState().undo())
    expect(useDropInto.getState().landed).toBeNull()
    expect(stage.named('drop-into')).toEqual([])
  })
})

/**
 * Where the plate is mounted (the one line of scene/InteractionLayer.tsx): among the editor's visuals. The
 * layer's other visuals and the controller are left out: this is about the mount alone.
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
vi.mock('../layerCarry/CarryPlate', () => ({ CarryPlate: () => null }))
vi.mock('../layerRaise/DragCard', () => ({ DragCard: () => null }))

describe('the offer on the stage of the editor', () => {
  it('is in no picture and no clip: gone while the stage is captured, and back after', () => {
    stage.unmount()
    stage = mountOnStage(<InteractionLayer />)
    offered()
    expect(stage.named('drop-into')).toHaveLength(1)
    act(() => useUI.setState({ exporting: true }))
    expect(stage.named('drop-into')).toEqual([])
    expect(words()).toEqual([])
    act(() => useUI.setState({ exporting: false }))
    expect(stage.named('drop-into')).toHaveLength(1)
  })

  it('answers scripts and the browser tests: window.__app.dropInto.offer()', () => {
    const handle: { dropInto?: { offer(): DropOffer | null } } = {}
    ;(globalThis as { __app?: unknown }).__app = handle
    stage.unmount()
    stage = mountOnStage(<DropIntoPlate />)
    offered()
    expect(handle.dropInto?.offer()?.targetId).toBe('b')
    delete (globalThis as { __app?: unknown }).__app
  })
})
