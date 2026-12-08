// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The scene's own "draw a frame": counted here, so that a test can say when the signs asked for one.
vi.mock('../bridge', async (original) => ({ ...(await original<typeof import('../bridge')>()), invalidate: vi.fn() }))
// The door a press on the stage is taken by: the test says what was taken, and lets the press go where it went down.
vi.mock('../interaction', () => ({ interaction: { takePress: vi.fn(() => true) } }))

import type { WaitSign } from '../../factory/stage'
import type { WaitCard } from '../../factory/waits'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { nodeStandingTopY, rotateLocal } from '../../model/geometry'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import { noteTieLegs } from '../edges/run'
import type { TieLeg } from '../edges/run'
import { interaction } from '../interaction'
import { setStageElement } from '../interaction/stage'
import { useVisuals } from '../interaction/visuals'
import { stageFrame } from './frame'
import type { PlateUniforms } from './plate'
import { CALLOUT_TAIL } from './plateLayout'
import { setTextBoxes } from './stageText'
import { SIGN_TEXT_HEIGHT, signPlateSide, signTextLines } from './waitPaint'
import { BEAT_EASE_MS, CARD_DWELL, FULLEST, PACE_PIXELS, signFace, waitSpot, waitSpotOn } from './waitRules'
import { WaitSigns } from './WaitSigns'
import { pointedSign, readWaitsFrom, signGaveWay, signOutOfFrame, signPlace, signsShown, waitCardBox } from './waitSource'

/**
 * The signs of what work waits for on the stage (ai-factory-toc.md, T2.2 to T2.7): the real component in a
 * react-three-fiber scene with no graphics card behind it, on signs the test hands in (`readWaitsFrom`: the
 * stage contract is tested where it lives). What is checked is which plates are drawn, where they are laid out
 * and what the graphics card is told of the beat, and when the card of a wait shows; how a sign looks is
 * checked in the app.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

function sign(over: Partial<WaitSign> = {}): WaitSign {
  return { sign: 'waits', cause: 'full', line: true, text: null, count: 1, keeps: false, never: false, tone: 'plain', pace: false, beat: 1, past: false, ...over }
}

/** Two shapes far apart on one layer, and a third beside the first. */
function diagram(): ArchDocument {
  const doc = createDocument('signs')
  const layer = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', x: -200, z: 0, layerId: layer })
  doc.nodes.b = createNode({ id: 'b', x: 200, z: 0, layerId: layer })
  doc.nodes.c = createNode({ id: 'c', x: 0, z: 200, layerId: layer })
  return doc
}

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
let drawing = 0
let clock = 1000
let signs: Record<ID, WaitSign> = {}
let cards: Array<{ node: ID } | { edge: ID } | { item: number }> = []
let card: WaitCard | null = null
let rest: number | null = null

function state(): RootState {
  return store.getState()
}

/** One frame: every `useFrame`, then the layout the first thing of a drawing does, with that drawing's camera. */
function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
  const first = state().scene.getObjectByName('waits:first') as THREE.Mesh | undefined
  drawing++
  const renderer = { info: { render: { frame: drawing } } } as unknown as WebGLRenderer
  if (first?.visible) (first.onBeforeRender as unknown as (renderer: WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void)(renderer, state().scene, state().camera)
}

interface Drawn {
  name: string
  size: { x: number; y: number }
  opacity: number
  /** Where the point of the plate that is pinned stands on the stage, in pixels from its top left corner. */
  at: { x: number; y: number }
}

/** The plates of the signs that are drawn: shown, and laid out as more than nothing. */
function drawn(): Drawn[] {
  const out: Drawn[] = []
  const { scene, camera } = state()
  scene.traverse((object) => {
    if (!/^wait/.test(object.name) || !object.visible) return
    const uniforms = ((object as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms as unknown as PlateUniforms | undefined
    if (!uniforms || !(uniforms.opacity.value > 0.01)) return
    const seen = uniforms.anchor.value.clone().applyMatrix4(object.matrixWorld).project(camera)
    out.push({
      name: object.name,
      size: { x: uniforms.size.value.x, y: uniforms.size.value.y },
      opacity: uniforms.opacity.value,
      at: { x: (seen.x * 0.5 + 0.5) * 800 + uniforms.shiftPixels.value.x, y: (0.5 - seen.y * 0.5) * 600 - uniforms.shiftPixels.value.y },
    })
  })
  return out
}

function plate(name: string): Drawn | undefined {
  return drawn().find((entry) => entry.name === name)
}

/** Where a point of the diagram is seen, in pixels of the stage. */
function seenAt(x: number, y: number, z: number): { x: number; y: number } {
  const point = new THREE.Vector3(x, y, z).project(state().camera)
  return { x: (point.x * 0.5 + 0.5) * 800, y: (0.5 - point.y * 0.5) * 600 }
}

function mount(): void {
  act(() => useDoc.getState().setDocument(diagram()))
  act(() => {
    store = root.render(<WaitSigns />)
  })
  frame()
  frame()
}

function CONFIGURATION(): Parameters<ReconcilerRoot<HTMLCanvasElement>['configure']>[0] {
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: document.createElement('canvas'),
    shadowMap: { enabled: false, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  return { gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } }
}

describe('the signs of what work waits for, on the stage', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    time = 0
    clock = 1000
    signs = {}
    cards = []
    card = null
    rest = null
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
    // This page paints nothing (it has no 2D canvas) and has no fonts to load: the plates ask, and are told at once.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load: () => Promise.resolve([]) } })
    stageFrame.width = 800
    stageFrame.height = 600
    stageFrame.pixelRatio.value = 1
    useUI.getState().setViewMode('2d')
    useUI.getState().setWaits(true)
    useUI.getState().setTool('select')
    useUI.getState().setHovered({ nodeId: null, edgeId: null })
    useUI.getState().setWaitCard(null)
    useUI.getState().setExporting(false)
    useVisuals.setState({ stagePressed: false, marquee: null, connection: null, onWork: false })
    readWaitsFrom({
      sign: (id) => signs[id],
      tied: (edge) => edge === 'tied',
      card: (at) => {
        cards.push(at)
        return card
      },
      restFrom: () => rest,
    })
    const canvas = document.createElement('canvas')
    root = createRoot(canvas)
    void root.configure(CONFIGURATION())
  })

  afterEach(() => {
    act(() => root.unmount())
    readWaitsFrom(null)
    setTextBoxes('plates', [])
    setStageElement(null)
    useUI.getState().setExporting(false)
    vi.restoreAllMocks()
    globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
  })

  it('draws nothing while no look carries a sign', () => {
    mount()
    expect(drawn()).toHaveLength(0)
    expect(signsShown()).toBeNull()
  })

  it('draws one sign a shape, at the size of its kind, with its text when it has one', () => {
    signs = {
      a: sign({ sign: 'holds', cause: 'closed', text: 'closed · 403 wait', count: 403 }),
      b: sign({ sign: 'holds', cause: 'full', text: 'full · 186 wait', count: 186 }),
      c: sign({ sign: 'waits', cause: 'answer', line: false, keeps: true, text: null }),
    }
    mount()
    const names = drawn().map((entry) => entry.name).sort()
    // Three discs, two texts, and the one still ring of the one that holds most work up.
    expect(names).toEqual(['wait-ring:a', 'wait-text:a', 'wait-text:b', 'wait:a', 'wait:b', 'wait:c'])
    // "Holds work up" is 20 px in its plate of 36, "waits" 16 in 32; the one that would beat stands at its fullest.
    expect(plate('wait:b')?.size.x).toBe(36)
    expect(plate('wait:c')?.size.x).toBe(32)
    expect(plate('wait:a')?.size.x).toBeCloseTo(36 * FULLEST.grows, 9)
    for (const entry of drawn()) expect(entry.opacity).toBe(entry.name.startsWith('wait-ring') ? FULLEST.ring?.strength : 1)
  })

  it('stands on the south corner of its shape away from the way in, on whole pixels', () => {
    signs = { b: sign({ sign: 'holds', cause: 'full', count: 9 }) }
    mount()
    const { doc } = useDoc.getState()
    const node = doc.nodes.b
    // Nothing arrives at the shape: its door is in the middle of its west side, and the south-east corner is free.
    const spot = waitSpot(node, null)
    expect(spot.side).toBe('east')
    const turned = rotateLocal(node, spot.x, spot.z)
    const corner = seenAt(node.position.x + turned.x, nodeStandingTopY(doc, node), node.position.z + turned.z)
    const at = plate('wait:b')?.at
    expect(at).toBeDefined()
    if (!at) return
    expect(Math.abs(at.x - corner.x)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(at.y - corner.y)).toBeLessThanOrEqual(0.5)
    expect(at.x).toBeCloseTo(Math.round(at.x), 6)
    expect(at.y).toBeCloseTo(Math.round(at.y), 6)
    // And it says where it stands, for what begins at a sign: its middle, its reach, no text here.
    const place = signPlace('b')
    expect(place?.x).toBeCloseTo(at.x, 6)
    expect(place?.y).toBeCloseTo(at.y, 6)
    expect(place?.reach).toBeCloseTo(11.5 * FULLEST.grows, 9)
    expect(place?.text).toBeNull()
    expect(signPlace('a')).toBeNull()
  })

  it('its words stand at their own shape: where a neighbour`s picture lies under them they take a place that covers none of it; a zone is ground', () => {
    signs = { b: sign({ sign: 'holds', cause: 'full', count: 9, text: 'full · holds up 9' }) }
    mount()
    const { doc } = useDoc.getState()
    const node = doc.nodes.b
    const spot = waitSpot(node, null)
    const before = signPlace('b')
    if (!before?.text) throw new Error('the sign has no words')
    // East of the sign, away from its shape.
    expect(before.text.x).toBeGreaterThan(before.x)
    // A neighbour comes to stand where the words are: 80 wide, from 5 past the sign's corner.
    const beside = (kind: 'box' | 'zone'): ArchDocument => {
      const next = structuredClone(useDoc.getState().doc)
      next.nodes.d = createNode({ id: 'd', kind, x: node.position.x + spot.x + 45, z: node.position.z + spot.z, layerId: node.layerId, size: { width: 80, depth: 60 } })
      return next
    }
    act(() => useDoc.getState().setDocument(beside('box')))
    frame()
    const place = signPlace('b')
    if (!place?.text) throw new Error('the sign has lost its words')
    // The sign keeps its place; its words stand on its other side, over its own shape and off the neighbour.
    expect(place.x).toBe(before.x)
    expect(place.y).toBe(before.y)
    expect(place.text.x + place.text.width).toBeLessThan(place.x)
    // A zone there is ground under the shapes: the words stay on their side.
    act(() => useDoc.getState().setDocument(beside('zone')))
    frame()
    expect(signPlace('b')?.text?.x).toBe(before.text.x)
  })

  it('its words stand off a plate that Story lays, as the last drawing laid it, and come back when the plate goes', () => {
    signs = { b: sign({ sign: 'holds', cause: 'closed', count: 1, text: 'closed · holds up 1' }) }
    mount()
    const before = signPlace('b')
    if (!before?.text) throw new Error('the sign has no words')
    expect(before.text.x).toBeGreaterThan(before.x)
    // Story's tag comes to lie over the words.
    setTextBoxes('plates', [{ x: before.text.x - 4, y: before.text.y - 10, width: 160, height: 28 }])
    frame()
    const place = signPlace('b')
    if (!place?.text) throw new Error('the sign has lost its words')
    expect(place.x).toBe(before.x)
    expect(place.y).toBe(before.y)
    expect(place.text.x + place.text.width).toBeLessThan(place.x)
    setTextBoxes('plates', [])
    frame()
    expect(signPlace('b')?.text?.x).toBe(before.text.x)
  })

  it('its words stand off the mark of a breakpoint, as the last drawing laid it, and come back when the breakpoint is cleared', () => {
    signs = { b: sign({ sign: 'holds', cause: 'closed', count: 1, text: 'closed · holds up 1' }) }
    mount()
    const before = signPlace('b')
    if (!before?.text) throw new Error('the sign has no words')
    expect(before.text.x).toBeGreaterThan(before.x)
    try {
      // The mark of a neighbour's breakpoint, 20 px across with its stem, comes to stand where the words begin.
      setTextBoxes('breaks', [{ x: before.text.x - 4, y: before.text.y - 10, width: 20, height: 26 }])
      frame()
      const place = signPlace('b')
      if (!place?.text) throw new Error('the sign has lost its words')
      // The sign keeps its place; its words stand on its other side, off the mark.
      expect(place.x).toBe(before.x)
      expect(place.y).toBe(before.y)
      expect(place.text.x + place.text.width).toBeLessThan(place.x)
      setTextBoxes('breaks', [])
      frame()
      expect(signPlace('b')?.text?.x).toBe(before.text.x)
    } finally {
      setTextBoxes('breaks', [])
    }
  })

  it('its words stand off the line of the lens under a shape, as the last drawing laid it, and come back when the line goes; a picture is laid out without the lines', () => {
    signs = { b: sign({ sign: 'holds', cause: 'closed', count: 1, text: 'closed · holds up 1' }) }
    mount()
    const before = signPlace('b')
    if (!before?.text) throw new Error('the sign has no words')
    expect(before.text.x).toBeGreaterThan(before.x)
    try {
      // Under the lens Waiting the line under a neighbour ("1 waiting") comes to lie where the words stand.
      setTextBoxes('badges', [{ x: before.text.x - 4, y: before.text.y - 2, width: 68, height: 16 }])
      frame()
      const place = signPlace('b')
      if (!place?.text) throw new Error('the sign has lost its words')
      // The sign keeps its place; its words stand on its other side, off the line.
      expect(place.x).toBe(before.x)
      expect(place.y).toBe(before.y)
      expect(place.text.x + place.text.width).toBeLessThan(place.x)
      // A picture frames itself, and the last drawing of the stage says nothing of where its lines are: the words on their side.
      act(() => useUI.getState().setExporting(true))
      frame()
      expect(signPlace('b')?.text?.x).toBeGreaterThan(before.x)
      act(() => useUI.getState().setExporting(false))
      frame()
      expect(signPlace('b')?.text?.x).toBeLessThan(before.x)
      // The lens goes, and its lines with it: the words are back where they stood.
      setTextBoxes('badges', [])
      frame()
      expect(signPlace('b')?.text?.x).toBe(before.text.x)
    } finally {
      setTextBoxes('badges', [])
    }
  })

  describe('off the ties', () => {
    /** The line of a tie, as the module that draws the ties says its legs (`noteTieLegs`). */
    const line = {}
    afterEach(() => noteTieLegs(line, null))

    /** Where the two south corners of shape b are seen: the one its sign stands at, and the other. */
    function corners(): { own: { x: number; y: number }; other: { x: number; y: number } } {
      const { doc } = useDoc.getState()
      const node = doc.nodes.b
      const top = nodeStandingTopY(doc, node)
      const spot = waitSpot(node, null)
      const own = rotateLocal(node, spot.x, spot.z)
      const across = waitSpotOn(node, 'west')
      const other = rotateLocal(node, across.x, across.z)
      return { own: seenAt(node.position.x + own.x, top, node.position.z + own.z), other: seenAt(node.position.x + other.x, top, node.position.z + other.z) }
    }

    /** A tie that sets out by a point of the stage, toward the south-east. */
    function tieBy(at: { x: number; y: number }, over: Partial<TieLeg> = {}): TieLeg {
      return { edge: 'tied', ax: at.x - 4, ay: at.y - 8, bx: at.x + 60, by: at.y + 50, half: 5, last: false, mark: null, ...over }
    }

    function farFrom(at: { x: number; y: number }, leg: TieLeg): number {
      const dx = leg.bx - leg.ax
      const dy = leg.by - leg.ay
      const along = Math.max(0, Math.min(1, ((at.x - leg.ax) * dx + (at.y - leg.ay) * dy) / (dx * dx + dy * dy)))
      return Math.hypot(at.x - (leg.ax + dx * along), at.y - (leg.ay + dy * along))
    }

    it('where a tie runs by its own corner the sign stands by its shape`s other south corner, with its words on that side, and comes back when the tie goes', () => {
      signs = { b: sign({ sign: 'holds', cause: 'full', count: 9, text: 'full · holds up 9' }) }
      mount()
      const { own, other } = corners()
      const before = signPlace('b')
      expect(before?.x).toBe(Math.round(own.x))
      expect(before?.y).toBe(Math.round(own.y))
      expect(before?.text?.x).toBeGreaterThan(own.x)
      const leg = tieBy(own)
      noteTieLegs(line, [leg])
      frame()
      const place = signPlace('b')
      expect(place?.x).toBe(Math.round(other.x))
      expect(place?.y).toBe(Math.round(other.y))
      if (!place?.text) throw new Error('the sign has lost its words')
      // Clear of the tie as wide as it is drawn, and its words stand away from the shape on that side.
      expect(farFrom(place, leg)).toBeGreaterThanOrEqual(place.reach + leg.half + 1)
      expect(place.text.x + place.text.width).toBeLessThan(place.x)
      // The plate is drawn there.
      expect(plate('wait:b')?.at.x).toBeCloseTo(place.x, 6)
      expect(plate('wait:b')?.at.y).toBeCloseTo(place.y, 6)
      noteTieLegs(line, null)
      frame()
      expect(signPlace('b')?.x).toBe(Math.round(own.x))
      expect(signPlace('b')?.text?.x).toBeGreaterThan(own.x)
    })

    it('its words are laid with the legs: a tie that touches the words` own place alone moves the words, not the sign', () => {
      signs = { b: sign({ sign: 'holds', cause: 'full', count: 9, text: 'full · holds up 9' }) }
      mount()
      const { own } = corners()
      const before = signPlace('b')
      if (!before?.text) throw new Error('the sign has no words')
      expect(before.text.x).toBeGreaterThan(own.x)
      // An upright tie past the words (this page paints none: their plate is a pixel), as wide as it is drawn
      // on them and clear of the disc.
      const under = before.text.x + before.text.width + 5.5
      const leg: TieLeg = { edge: 'tied', ax: under, ay: before.text.y - 100, bx: under, by: before.text.y + 300, half: 5, last: false, mark: null }
      expect(farFrom(before, leg)).toBeGreaterThan(before.reach + leg.half + 1)
      noteTieLegs(line, [leg])
      frame()
      const place = signPlace('b')
      if (!place?.text) throw new Error('the sign has lost its words')
      // The sign keeps its corner; its words stand on its other side, clear of the tie as wide as it is drawn.
      expect(place.x).toBe(before.x)
      expect(place.y).toBe(before.y)
      expect(place.text.x + place.text.width).toBeLessThan(place.x)
      expect(under - (place.text.x + place.text.width)).toBeGreaterThanOrEqual(leg.half + 1)
      // And the plate of the words is drawn there: its lower left corner.
      expect(plate('wait-text:b')?.at.x).toBeCloseTo(place.text.x, 6)
      noteTieLegs(line, null)
      frame()
      expect(signPlace('b')?.text?.x).toBe(before.text.x)
    })

    it('a sign that comes in the drawing in which a tie is first named is drawn from the next, where it stays; one that stood stays; a capture waits for nothing', () => {
      // A connector that carries a tie (the source says so of the one named "tied"), of which no leg is said yet.
      const doc = diagram()
      doc.edges.tied = createEdge({ id: 'tied', source: 'a', target: 'b' })
      signs = { a: sign({ sign: 'holds', cause: 'closed', count: 3 }) }
      act(() => useDoc.getState().setDocument(doc))
      act(() => {
        store = root.render(<WaitSigns />)
      })
      // The first frame: the sign comes, the tie is named and has said no leg: nothing is drawn, and a frame is asked for.
      vi.mocked(invalidate).mockClear()
      frame()
      expect(plate('wait:a')).toBeUndefined()
      expect(signPlace('a')).toBeNull()
      expect(invalidate).toHaveBeenCalled()
      // The next: the tie says where it runs (by the corner of b), and the sign that stood by now is drawn.
      const leg = tieBy(corners().own)
      noteTieLegs(line, [leg])
      frame()
      const stood = signPlace('a')
      expect(stood).not.toBeNull()
      expect(plate('wait:a')).toBeDefined()
      // A second sign comes while that tie is drawn: every tie that is named has its legs, so it is drawn at once,
      // off the tie from its first drawing.
      signs = { ...signs, b: sign({ sign: 'waits', cause: 'closed', count: 1 }) }
      frame()
      const { own, other } = corners()
      expect(signPlace('b')?.x).toBe(Math.round(other.x))
      expect(farFrom(own, leg)).toBeLessThan(20)
      // A third comes in a drawing in which the tie has said nothing (its line is made anew): it waits one
      // drawing, the two that stood stay drawn where they were, and it comes whatever the tie says then.
      noteTieLegs(line, null)
      signs = { ...signs, c: sign({ sign: 'waits', cause: 'full', count: 1 }) }
      frame()
      expect(plate('wait:c')).toBeUndefined()
      expect(plate('wait:a')).toBeDefined()
      expect(signPlace('a')).toEqual(stood)
      expect(plate('wait:b')).toBeDefined()
      frame()
      expect(plate('wait:c')).toBeDefined()
      // In a capture nothing waits: each of its frames is drawn as the runtime has it.
      signs = { a: signs.a }
      frame()
      act(() => useUI.getState().setExporting(true))
      signs = { ...signs, c: sign({ sign: 'waits', cause: 'full', count: 1 }) }
      frame()
      expect(plate('wait:c')).toBeDefined()
    })

    it('the room of the mark at a tie`s end is kept clear: a sign whose corner lies in it stands beside it', () => {
      signs = { b: sign({ sign: 'holds', cause: 'full', count: 9 }) }
      mount()
      const { own } = corners()
      // A tie that ends 30 px east of the corner, clear of the sign itself, with a mark that reaches the corner.
      const mark = { x: own.x - 4, y: own.y - 24, width: 48, height: 48 }
      noteTieLegs(line, [{ edge: 'tied', ax: own.x + 200, ay: own.y, bx: own.x + 30, by: own.y, half: 5, last: true, mark }])
      frame()
      const place = signPlace('b')
      if (!place) throw new Error('the sign is not laid out')
      expect(place.x !== Math.round(own.x) || place.y !== Math.round(own.y)).toBe(true)
      const nearX = Math.max(mark.x, Math.min(place.x, mark.x + mark.width))
      const nearY = Math.max(mark.y, Math.min(place.y, mark.y + mark.height))
      expect(Math.hypot(place.x - nearX, place.y - nearY)).toBeGreaterThanOrEqual(place.reach + 1 - 1e-6)
    })

    it('no sign moves for a stub: a stub begins clear of the sign by itself', () => {
      signs = { b: sign({ sign: 'holds', cause: 'full', count: 9 }) }
      mount()
      const { own } = corners()
      noteTieLegs(line, [tieBy(own, { last: true })])
      frame()
      expect(signPlace('b')?.x).toBe(Math.round(own.x))
      expect(signPlace('b')?.y).toBe(Math.round(own.y))
    })

    it('in a picture that is framed its own way the legs are read through that change of frame', () => {
      signs = { b: sign({ sign: 'holds', cause: 'full', count: 9 }) }
      mount()
      const leg = tieBy(corners().own)
      noteTieLegs(line, [leg])
      act(() => useUI.getState().setExporting(true))
      // Every `useFrame` (the ties say their legs there, in the stage's frame), then the exporter zooms the
      // camera's frame out to a half, and the drawing is laid out with that camera.
      act(() => {
        time += 1 / 60
        state().advance(time)
      })
      const { camera, scene } = state()
      const kept = camera.projectionMatrix.clone()
      const e = camera.projectionMatrix.elements
      for (let column = 0; column < 4; column++) {
        e[column * 4] *= 0.5
        e[column * 4 + 1] *= 0.5
      }
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      const first = scene.getObjectByName('waits:first') as THREE.Mesh
      drawing++
      ;(first.onBeforeRender as unknown as (renderer: WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void)({ info: { render: { frame: drawing } } } as unknown as WebGLRenderer, scene, camera)
      // In the picture the corners are seen elsewhere, and the tie runs by the sign's own corner there as on
      // the stage: it stands by the other. (Read against the legs as they were said, it would have stayed.)
      const { own, other } = corners()
      const place = signPlace('b')
      expect(farFrom(own, leg)).toBeGreaterThan(100)
      expect(place?.x).toBe(Math.round(other.x))
      expect(place?.y).toBe(Math.round(other.y))
      camera.projectionMatrix.copy(kept)
      camera.projectionMatrixInverse.copy(kept).invert()
    })
  })

  it('the one that sets the pace is 24 px with its room, and it is the one that stands at its fullest', () => {
    signs = {
      a: sign({ sign: 'holds', cause: 'full', count: 900 }),
      b: sign({ sign: 'holds', cause: 'closed', count: 3, pace: true }),
    }
    mount()
    const side = signPlateSide(signFace(signs.b))
    expect(side).toBe(PACE_PIXELS + 16)
    expect(plate('wait:b')?.size.x).toBeCloseTo(side * FULLEST.grows, 9)
    expect(plate('wait:a')?.size.x).toBe(36)
    expect(drawn().filter((entry) => entry.name.startsWith('wait-ring')).map((entry) => entry.name)).toEqual(['wait-ring:b'])
    // The ring is outside the second rim.
    expect(plate('wait-ring:b')?.size.x).toBeCloseTo(PACE_PIXELS * (FULLEST.ring?.across ?? 0) + 6, 9)
  })

  it('beats by the runtime`s clock while the scenario plays: the plate`s size and the ring`s are numbers, nothing is painted', () => {
    signs = { a: sign({ sign: 'holds', cause: 'closed', count: 5, beat: 0.5 }), b: sign({ sign: 'holds', cause: 'full', count: 900 }) }
    mount()
    // Half way through a beat: its own size again, the ring on its way out. The other, with more work, stands still.
    expect(plate('wait:a')?.size.x).toBe(36)
    expect(plate('wait:b')?.size.x).toBe(36)
    const ring = plate('wait-ring:a')
    expect(ring).toBeDefined()
    expect(ring?.size.x).toBeGreaterThan(20 * 1.2)
    expect(ring?.size.x).toBeLessThan(20 * 1.5)
    signs = { ...signs, a: { ...signs.a, beat: 0.125 } }
    frame()
    expect(plate('wait:a')?.size.x).toBeCloseTo(36 * 1.2, 6)
    expect(drawn().some((entry) => entry.name === 'wait-ring:b')).toBe(false)
  })

  it('at rest plays three beats by the wall clock from the moment the runtime names, then stands at its fullest', () => {
    signs = { a: sign({ sign: 'holds', cause: 'closed', count: 5 }) }
    rest = 1000
    mount()
    const sizes: number[] = []
    for (let ms = 0; ms <= 5200; ms += 100) {
      clock = 1000 + ms
      frame()
      sizes.push(plate('wait:a')?.size.x ?? 0)
    }
    // Back at its own size three times, 1.6 s apart; at its fullest at the head of each beat and from the end on.
    const small = sizes.map((size, index) => (size < 36.5 ? index * 100 : -1)).filter((ms) => ms >= 0)
    expect(small.filter((ms) => ms < 1600).length).toBeGreaterThan(0)
    expect(small.filter((ms) => ms >= 1600 && ms < 3200).length).toBeGreaterThan(0)
    expect(small.filter((ms) => ms >= 3200 && ms < 4800).length).toBeGreaterThan(0)
    expect(small.filter((ms) => ms >= 4800)).toEqual([])
    for (const at of [0, 16, 32, 48, 50, 52]) expect(sizes[at], `at ${at * 100} ms`).toBeCloseTo(36 * 1.2, 6)
  })

  it('draws nothing with the signs turned off, and all of it again when they are turned on', () => {
    signs = { a: sign({ sign: 'holds', cause: 'closed', text: 'closed · 3 wait', count: 3 }), b: sign({ text: '33 wait', count: 33 }) }
    mount()
    expect(drawn().length).toBe(5)
    act(() => useUI.getState().setWaits(false))
    frame()
    expect(drawn()).toHaveLength(0)
    act(() => useUI.getState().setWaits(true))
    frame()
    expect(drawn().length).toBe(5)
  })

  it('draws no sign at a shape that is not on the stage, and none while one diagram opens into another', () => {
    signs = { a: sign({ sign: 'holds', cause: 'closed', count: 3 }), b: sign({ count: 33 }), c: sign({ count: 2 }) }
    mount()
    const discs = (): string[] =>
      drawn()
        .filter((entry) => entry.name.startsWith('wait:'))
        .map((entry) => entry.name)
        .sort()
    expect(discs()).toEqual(['wait:a', 'wait:b', 'wait:c'])
    // A story that builds the factory up part by part: a shape that has not arrived with its step is left out
    // by "show only", and its sign with it; the look still carries the sign.
    act(() => useUI.getState().showOnly(['a', 'c'], 'story'))
    frame()
    expect(discs()).toEqual(['wait:a', 'wait:c'])
    expect(signPlace('b')).toBeNull()
    act(() => useUI.getState().showOnly(null))
    frame()
    expect(discs()).toEqual(['wait:a', 'wait:b', 'wait:c'])
    // One diagram opens into another: nothing of the run's signs while it does.
    act(() => useUI.getState().setDiagramTransition('entering'))
    frame()
    expect(drawn()).toHaveLength(0)
    act(() => useUI.getState().setDiagramTransition(null))
    frame()
    expect(discs()).toEqual(['wait:a', 'wait:b', 'wait:c'])
    // A hidden layer: nothing is drawn at its shapes.
    const layer = useDoc.getState().doc.layers[0].id
    act(() => useDoc.getState().updateLayer(layer, { visible: false }))
    frame()
    expect(drawn()).toHaveLength(0)
    expect(signsShown()).toBeNull()
  })

  it('past twenty-four "waits" signs on screen the rest give way, and it says how many are shown', () => {
    const doc = diagram()
    const layer = doc.layers[0].id
    signs = {}
    // Thirty shapes in a grid, 60 apart: each wears a "waits" sign.
    for (let i = 0; i < 30; i++) {
      const id = `w${i}`
      doc.nodes[id] = createNode({ id, x: -300 + (i % 10) * 60, z: -200 + Math.floor(i / 10) * 60, layerId: layer, size: { width: 30, depth: 30, height: 10 } })
      signs[id] = sign({ count: i + 1 })
    }
    signs.a = sign({ sign: 'holds', cause: 'closed', count: 465 })
    act(() => useDoc.getState().setDocument(doc))
    act(() => {
      store = root.render(<WaitSigns />)
    })
    frame()
    frame()
    const discs = drawn().filter((entry) => entry.name.startsWith('wait:'))
    expect(discs.filter((entry) => entry.name !== 'wait:a')).toHaveLength(24)
    expect(discs.some((entry) => entry.name === 'wait:a')).toBe(true)
    // Of the "waits" signs alone: the one that holds work up never gives way and is counted on neither side.
    expect(signsShown()).toEqual({ shown: 24, of: 30 })
    // Which gave way is said too: the rows of work at those shapes keep their count of the rest.
    const gave = Object.keys(signs).filter((id) => signGaveWay(id))
    expect(gave).toHaveLength(6)
    for (const id of gave) expect(drawn().some((entry) => entry.name === `wait:${id}`)).toBe(false)
    expect(signGaveWay('a')).toBe(false)
    expect(Object.keys(signs).some((id) => signOutOfFrame(id))).toBe(false)
  })

  it('says which signs stood outside the frame of the last drawing, and asks for one frame more when that changes', () => {
    const doc = diagram()
    // Far to the east of what the camera sees (800 x 600 round the middle).
    doc.nodes.far = createNode({ id: 'far', x: 1000, z: 0, layerId: doc.layers[0].id })
    signs = { a: sign({ sign: 'holds', cause: 'closed', text: 'closed · holds up 403', count: 403 }), far: sign({ text: '83 wait', count: 83 }) }
    act(() => useDoc.getState().setDocument(doc))
    act(() => {
      store = root.render(<WaitSigns />)
    })
    vi.mocked(invalidate).mockClear()
    frame()
    expect(signPlace('a')).not.toBeNull()
    expect(signPlace('far')).toBeNull()
    expect(signOutOfFrame('far')).toBe(true)
    expect(signOutOfFrame('a')).toBe(false)
    expect(signGaveWay('far')).toBe(false)
    // The rows of work of that frame were written before this was known: one frame more.
    expect(invalidate).toHaveBeenCalled()
    vi.mocked(invalidate).mockClear()
    frame()
    frame()
    expect(invalidate).not.toHaveBeenCalled()
    // A capture is framed its own way and draws its own frames: it asks for none.
    act(() => useUI.getState().setExporting(true))
    signs = { a: signs.a }
    vi.mocked(invalidate).mockClear()
    frame()
    expect(signOutOfFrame('far')).toBe(false)
    expect(invalidate).not.toHaveBeenCalled()
    act(() => useUI.getState().setExporting(false))
    // With the signs turned off nothing is left out of anything.
    signs = { far: sign({ text: '83 wait', count: 83 }) }
    frame()
    expect(signOutOfFrame('far')).toBe(true)
    act(() => useUI.getState().setWaits(false))
    frame()
    expect(signOutOfFrame('far')).toBe(false)
    expect(signGaveWay('far')).toBe(false)
  })

  it('a line break in a sign`s text is a second line under the first, each a row of the text high', () => {
    expect(signTextLines('closed · holds up 403')).toEqual(['closed · holds up 403'])
    expect(signTextLines('closed · holds up 403\nsets the pace')).toEqual(['closed · holds up 403', 'sets the pace'])
    expect(signTextLines('closed · holds up 403\n')).toEqual(['closed · holds up 403'])
    expect(signTextLines('')).toEqual([''])
    expect(SIGN_TEXT_HEIGHT).toBe(18)
  })

  it('paused in the middle of a beat the sign goes to its fullest over a fifth of a second, and back the same way at a start; in a capture at once', () => {
    signs = { a: sign({ sign: 'holds', cause: 'closed', count: 5, beat: 0.79 }) }
    mount()
    expect(plate('wait:a')?.size.x).toBe(36)
    // The playback is paused: from this frame on the runtime's beat is 1. Nothing jumps in that frame.
    signs = { a: { ...signs.a, beat: 1 } }
    vi.mocked(invalidate).mockClear()
    frame()
    expect(plate('wait:a')?.size.x).toBe(36)
    // It asks for its own frames meanwhile: nothing else draws on a stage at rest.
    expect(invalidate).toHaveBeenCalled()
    const sizes: number[] = [36]
    for (let ms = 20; ms <= BEAT_EASE_MS; ms += 20) {
      clock += 20
      frame()
      sizes.push(plate('wait:a')?.size.x ?? 0)
    }
    for (let i = 1; i < sizes.length; i++) {
      expect(sizes[i]).toBeGreaterThanOrEqual(sizes[i - 1])
      // A fifth of the plate in all (7.2 px): no frame of 20 ms takes more than a sixth of that.
      expect(sizes[i] - sizes[i - 1]).toBeLessThan(1.2)
    }
    expect(sizes[Math.floor(sizes.length / 2)]).toBeGreaterThan(36.5)
    expect(sizes.at(-1)).toBeCloseTo(36 * FULLEST.grows, 6)
    // There it stands, with its one still ring, and asks for nothing more.
    vi.mocked(invalidate).mockClear()
    clock += 1000
    frame()
    frame()
    expect(plate('wait:a')?.size.x).toBeCloseTo(36 * FULLEST.grows, 6)
    expect(plate('wait-ring:a')?.opacity).toBeCloseTo(FULLEST.ring?.strength ?? 0, 6)
    expect(invalidate).not.toHaveBeenCalled()
    // The scenario plays on from where its beat stood: back to its own size the same way, not in one frame.
    signs = { a: { ...signs.a, beat: 0.8 } }
    frame()
    expect(plate('wait:a')?.size.x).toBeCloseTo(36 * FULLEST.grows, 6)
    clock += BEAT_EASE_MS / 2
    frame()
    expect(plate('wait:a')?.size.x).toBeCloseTo(36 * (1 + (FULLEST.grows - 1) / 2), 6)
    clock += BEAT_EASE_MS / 2
    frame()
    expect(plate('wait:a')?.size.x).toBe(36)
    // A capture has no wall clock between its frames: each is drawn as the runtime has it (a single picture
    // has the sign at its fullest, also while the scenario plays) ...
    act(() => useUI.getState().setExporting(true))
    signs = { a: { ...signs.a, beat: 1 } }
    frame()
    expect(plate('wait:a')?.size.x).toBeCloseTo(36 * FULLEST.grows, 6)
    // ... and leaves no trace: after it the stage goes on from what it last showed, with no swell of its own.
    act(() => useUI.getState().setExporting(false))
    signs = { a: { ...signs.a, beat: 0.82 } }
    frame()
    expect(plate('wait:a')?.size.x).toBe(36)
  })

  describe('the card', () => {
    const words: WaitCard = { title: 'Reviewers holds up 403', lines: ['Closed until Mon 09:00.', '403 pull requests wait in line.'] }

    it('shows once the pointer has rested on a shape that carries a sign, and says what it shows for', () => {
      signs = { a: sign({ sign: 'holds', cause: 'closed', count: 403 }) }
      card = words
      mount()
      act(() => useUI.getState().setHovered({ nodeId: 'a' }))
      frame()
      // The pointer only passes: no card, nothing asked, nothing lit.
      expect(useUI.getState().waitCard).toBeNull()
      expect(cards).toHaveLength(0)
      clock += CARD_DWELL * 1000 - 20
      frame()
      expect(useUI.getState().waitCard).toBeNull()
      clock += 40
      frame()
      expect(useUI.getState().waitCard).toEqual({ node: 'a' })
      expect(cards).toEqual([{ node: 'a' }])
      expect(plate('wait-card')).toBeDefined()
      // The pointer leaves: the card goes, and what was lit for it.
      act(() => useUI.getState().setHovered({ nodeId: null }))
      frame()
      expect(useUI.getState().waitCard).toBeNull()
      expect(plate('wait-card')).toBeUndefined()
    })

    it('a title that does not fit one row of the plate takes a second and keeps its words', () => {
      const title = 'Inside: CI pipeline waits for the other parts, 11 min so far'
      signs = { a: sign({ sign: 'holds', cause: 'closed', count: 403 }) }
      card = { title, lines: ['For the other parts: 2 of 3 here.'] }
      mount()
      // The card's own plate is painted on a canvas that stands in: six pixels a letter, and every word it prints noted.
      const mesh = state().scene.getObjectByName('wait-card') as THREE.Mesh
      const canvas = ((mesh.material as THREE.ShaderMaterial).uniforms as unknown as PlateUniforms).map.value.image as HTMLCanvasElement
      const printed: string[] = []
      const own: Record<string, unknown> = {
        measureText: (text: string) => ({ width: text.length * 6 }),
        fillText: (text: string) => printed.push(text),
      }
      const standIn = new Proxy(own, { get: (target, name: string) => (name in target ? target[name] : () => {}), set: () => true }) as unknown as CanvasRenderingContext2D
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(function (this: HTMLCanvasElement) {
        return this === canvas ? standIn : null
      } as typeof HTMLCanvasElement.prototype.getContext)
      act(() => useUI.getState().setHovered({ nodeId: 'a' }))
      frame()
      clock += 1000
      frame()
      expect(useUI.getState().waitCard).toEqual({ node: 'a' })
      // 60 letters are 360 px and a plate's words have 220: two rows of the title, whole, then the line.
      expect(printed).toHaveLength(3)
      expect(`${printed[0]} ${printed[1]}`).toBe(title)
      expect(printed.some((row) => row.includes('…'))).toBe(false)
      // Two rows of 16 px for the title and one of 15 px for the line, between 7 px of padding, in the plate's quad.
      const quad = plate('wait-card')?.size.y ?? 0
      expect(quad - 2 * CALLOUT_TAIL).toBe(16 * 2 + 15 + 14)
    })

    it('asks for a frame when the card shows and when it goes: what is lit follows the card at the next frame', () => {
      signs = { a: sign({ sign: 'holds', cause: 'closed', count: 403 }) }
      card = words
      mount()
      act(() => useUI.getState().setHovered({ nodeId: 'a' }))
      frame()
      clock += 1000
      vi.mocked(invalidate).mockClear()
      frame()
      expect(useUI.getState().waitCard).toEqual({ node: 'a' })
      expect(invalidate).toHaveBeenCalled()
      // While it shows and nothing changes, the card asks for no frame of its own: a stage at rest stays at rest.
      vi.mocked(invalidate).mockClear()
      clock += 5000
      frame()
      frame()
      expect(invalidate).not.toHaveBeenCalled()
      act(() => useUI.getState().setHovered({ nodeId: null }))
      vi.mocked(invalidate).mockClear()
      frame()
      expect(useUI.getState().waitCard).toBeNull()
      expect(invalidate).toHaveBeenCalled()
    })

    it('shows for a sign that stands off its shape when the pointer rests on the sign itself, and goes when it leaves', () => {
      // A shape smaller than its sign: the sign stands off its corner, so the shape is not under it.
      const doc = diagram()
      doc.nodes.small = createNode({ id: 'small', x: 100, z: 100, layerId: doc.layers[0].id, size: { width: 12, depth: 12, height: 4 } })
      signs = { small: sign({ sign: 'holds', cause: 'machine', text: 'no machine · holds up 730', count: 730 }) }
      card = words
      act(() => useDoc.getState().setDocument(doc))
      act(() => {
        store = root.render(<WaitSigns />)
      })
      frame()
      frame()
      const place = signPlace('small')
      expect(place).not.toBeNull()
      if (!place) return
      const middle = seenAt(100, 0, 100)
      expect(Math.max(Math.abs(place.x - middle.x), Math.abs(place.y - middle.y))).toBeGreaterThan(6)
      // The stage is the page here, at its top left corner; the pointer moves onto the middle of the disc.
      const stage = document.createElement('div')
      document.body.appendChild(stage)
      setStageElement(stage)
      const point = (x: number, y: number, on: Element = stage): void => {
        act(() => {
          on.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y, bubbles: true }))
        })
      }
      vi.mocked(invalidate).mockClear()
      point(place.x, place.y)
      // Nothing else says that the pointer came onto a sign: it asks for the frame itself.
      expect(invalidate).toHaveBeenCalled()
      frame()
      expect(useUI.getState().waitCard).toBeNull()
      clock += CARD_DWELL * 1000 + 20
      frame()
      expect(useUI.getState().waitCard).toEqual({ node: 'small' })
      expect(cards).toEqual([{ node: 'small' }])
      expect(plate('wait-card')).toBeDefined()
      // Its words answer too: a sign is its disc and the text beside it.
      expect(place.text).not.toBeNull()
      if (!place.text) return
      point(place.text.x + place.text.width - 4, place.text.y + place.text.height / 2)
      frame()
      expect(useUI.getState().waitCard).toEqual({ node: 'small' })
      // Off the sign: the card goes, and what was lit for it.
      vi.mocked(invalidate).mockClear()
      point(place.x + 60, place.y + 60)
      expect(invalidate).toHaveBeenCalled()
      frame()
      expect(useUI.getState().waitCard).toBeNull()
      expect(plate('wait-card')).toBeUndefined()
      // Back on it, but over a panel that floats on the stage: the pointer is not on the stage, so nothing shows.
      const panel = document.createElement('div')
      document.body.appendChild(panel)
      point(place.x, place.y, panel)
      frame()
      clock += 1000
      frame()
      expect(useUI.getState().waitCard).toBeNull()
      // On the sign during a press, and with another tool in hand: no card, as on a shape.
      point(place.x, place.y)
      act(() => useVisuals.setState({ stagePressed: true }))
      frame()
      clock += 1000
      frame()
      expect(useUI.getState().waitCard).toBeNull()
      act(() => useVisuals.setState({ stagePressed: false }))
      act(() => useUI.getState().setTool('connect'))
      frame()
      clock += 1000
      frame()
      expect(useUI.getState().waitCard).toBeNull()
      act(() => useUI.getState().setTool('select'))
      frame()
      clock += 1000
      frame()
      expect(useUI.getState().waitCard).toEqual({ node: 'small' })
      // Over a shape that carries a sign of its own: the disc is drawn over it, so the disc answers first ...
      signs = { ...signs, a: sign({ sign: 'holds', cause: 'closed', count: 403 }) }
      act(() => useUI.getState().setHovered({ nodeId: 'a' }))
      frame()
      clock += 1000
      frame()
      expect(useUI.getState().waitCard).toEqual({ node: 'small' })
      expect(pointedSign()).toEqual({ id: 'small', part: 'disc' })
      // ... and on the words beside it the shape under them says its own (T2.5). The middle of the words' box
      // is clear of the disc (this page paints no words, so the box has no size and its far end is no place).
      const beside = { x: place.text.x + place.text.width / 2, y: place.text.y + place.text.height / 2 }
      expect(Math.hypot(beside.x - place.x, beside.y - place.y)).toBeGreaterThan(place.reach)
      point(beside.x, beside.y)
      frame()
      clock += 1000
      frame()
      expect(useUI.getState().waitCard).toEqual({ node: 'a' })
      expect(pointedSign()).toEqual({ id: 'small', part: 'words' })
      // Over a piece of work that the disc hides (the Swarm at the zoom the reference opens at): the sign's card,
      // with what is lit for it; on the words beside the disc the work's own card speaks, as beside every sign.
      act(() => useUI.getState().setHovered({ nodeId: null }))
      act(() => useVisuals.setState({ onWork: true }))
      point(place.x, place.y)
      frame()
      clock += 1000
      frame()
      expect(useUI.getState().waitCard).toEqual({ node: 'small' })
      expect(plate('wait-card')).toBeDefined()
      point(beside.x, beside.y)
      frame()
      clock += 1000
      frame()
      expect(useUI.getState().waitCard).toBeNull()
      act(() => useVisuals.setState({ onWork: false }))
      stage.remove()
      panel.remove()
    })

    it('a press on the disc of a sign that stands off its shape is the sign`s: let go where it went down, it selects the sign`s shape', () => {
      const doc = diagram()
      doc.nodes.small = createNode({ id: 'small', x: 100, z: 100, layerId: doc.layers[0].id, size: { width: 12, depth: 12, height: 4 } })
      signs = { small: sign({ sign: 'holds', cause: 'machine', text: 'no machine · holds up 730', count: 730 }) }
      act(() => useDoc.getState().setDocument(doc))
      act(() => {
        store = root.render(<WaitSigns />)
      })
      frame()
      frame()
      const place = signPlace('small')
      expect(place?.text).toBeTruthy()
      if (!place || !place.text) return
      const stage = document.createElement('div')
      document.body.appendChild(stage)
      setStageElement(stage)
      const panel = document.createElement('div')
      document.body.appendChild(panel)
      const press = (x: number, y: number, on: Element = stage): void => {
        act(() => {
          on.dispatchEvent(new MouseEvent('pointerdown', { clientX: x, clientY: y, bubbles: true }))
        })
      }
      const taken = vi.mocked(interaction.takePress)
      taken.mockClear()
      act(() => useUI.getState().select({ nodeIds: ['b'], edgeIds: [] }))
      // The disc lies over a neighbour, which is what the stage has under the pointer: the press is the sign's.
      act(() => useUI.getState().setHovered({ nodeId: 'a' }))
      press(place.x, place.y)
      expect(taken).toHaveBeenCalledTimes(1)
      expect((taken.mock.calls[0][0] as Event).type).toBe('pointerdown')
      // Nothing is selected by the press itself; let go where it went down, the sign's shape is.
      expect(useUI.getState().selection.nodeIds).toEqual(['b'])
      act(() => taken.mock.calls[0][1]?.({} as never))
      expect(useUI.getState().selection).toEqual({ nodeIds: ['small'], edgeIds: [] })
      // Over a piece of work or over nothing no shape is under the pointer: the sign's again.
      taken.mockClear()
      act(() => useUI.getState().setHovered({ nodeId: null }))
      press(place.x + 3, place.y - 2)
      expect(taken).toHaveBeenCalledTimes(1)
      // On its own shape the shape is enough (T2.5): the press is the shape's, which selects it and can be dragged.
      taken.mockClear()
      act(() => useUI.getState().setHovered({ nodeId: 'small' }))
      press(place.x, place.y)
      expect(taken).not.toHaveBeenCalled()
      // Not on the words, not off the sign, not on a panel that floats over the stage, not with another tool in hand.
      act(() => useUI.getState().setHovered({ nodeId: 'a' }))
      const beside = { x: place.text.x + place.text.width / 2, y: place.text.y + place.text.height / 2 }
      expect(Math.hypot(beside.x - place.x, beside.y - place.y)).toBeGreaterThan(place.reach)
      press(beside.x, beside.y)
      press(place.x + 60, place.y + 60)
      press(place.x, place.y, panel)
      act(() => useUI.getState().setTool('connect'))
      press(place.x, place.y)
      act(() => useUI.getState().setTool('select'))
      expect(taken).not.toHaveBeenCalled()
      // A shape that is gone by the time the press is let go selects nothing.
      press(place.x, place.y)
      expect(taken).toHaveBeenCalledTimes(1)
      act(() => useUI.getState().select({ nodeIds: [], edgeIds: [] }))
      act(() => useDoc.getState().setDocument(diagram()))
      act(() => taken.mock.calls[0][1]?.({} as never))
      expect(useUI.getState().selection.nodeIds).toEqual([])
      stage.remove()
      panel.remove()
    })

    it('is asked for a connector that carries a tie, and for no other', () => {
      card = words
      mount()
      act(() => useUI.getState().setHovered({ edgeId: 'plain' }))
      frame()
      clock += 1000
      frame()
      expect(cards).toHaveLength(0)
      expect(useUI.getState().waitCard).toBeNull()
      act(() => useUI.getState().setHovered({ edgeId: 'tied' }))
      frame()
      clock += 1000
      frame()
      expect(cards).toEqual([{ edge: 'tied' }])
      // The connector is not in this drawing, so the card has nowhere to stand: nothing is lit for it.
      expect(useUI.getState().waitCard).toBeNull()
    })

    it('is never asked for a shape with no sign, during a gesture or with the Connect tool in hand', () => {
      signs = { a: sign({ sign: 'holds', cause: 'closed', count: 403 }) }
      card = words
      mount()
      act(() => useUI.getState().setHovered({ nodeId: 'b' }))
      frame()
      clock += 1000
      frame()
      expect(cards).toHaveLength(0)
      act(() => useUI.getState().setHovered({ nodeId: 'a' }))
      act(() => useVisuals.setState({ stagePressed: true }))
      frame()
      clock += 1000
      frame()
      expect(useUI.getState().waitCard).toBeNull()
      act(() => useVisuals.setState({ stagePressed: false }))
      act(() => useUI.getState().setTool('connect'))
      frame()
      clock += 1000
      frame()
      expect(useUI.getState().waitCard).toBeNull()
      expect(cards).toHaveLength(0)
      // The tool put down: the dwell begins anew, and then the card shows.
      act(() => useUI.getState().setTool('select'))
      frame()
      expect(useUI.getState().waitCard).toBeNull()
      clock += 1000
      frame()
      expect(useUI.getState().waitCard).toEqual({ node: 'a' })
    })

    it('shows no card, and lights nothing, where the runtime has none to say', () => {
      signs = { a: sign({ sign: 'holds', cause: 'closed', count: 403 }) }
      card = null
      mount()
      act(() => useUI.getState().setHovered({ nodeId: 'a' }))
      frame()
      clock += 1000
      frame()
      expect(cards).toEqual([{ node: 'a' }])
      expect(useUI.getState().waitCard).toBeNull()
      expect(plate('wait-card')).toBeUndefined()
    })

    it('says where it stands on the stage for as long as it shows, and that it stands nowhere once it has gone: what the page lays beside it keeps off it', () => {
      signs = { a: sign({ sign: 'holds', cause: 'closed', count: 403 }) }
      card = words
      mount()
      expect(waitCardBox()).toBeNull()
      act(() => useUI.getState().setHovered({ nodeId: 'a' }))
      frame()
      clock += 1000
      frame()
      // The plate's quad holds the room of a tail on every side: the box is the card's own, round the plate's middle.
      const quad = plate('wait-card') as Drawn
      const width = quad.size.x - 2 * CALLOUT_TAIL
      const height = quad.size.y - 2 * CALLOUT_TAIL
      const box = waitCardBox()
      expect(box).toMatchObject({ width, height })
      expect(Math.abs((box?.x ?? 0) + width / 2 - quad.at.x)).toBeLessThanOrEqual(0.5)
      expect(Math.abs((box?.y ?? 0) + height / 2 - quad.at.y)).toBeLessThanOrEqual(0.5)
      // The pointer leaves: the card goes, and its box with it.
      act(() => useUI.getState().setHovered({ nodeId: null }))
      frame()
      expect(waitCardBox()).toBeNull()
    })

    it('a press takes the card away, and what was lit for it', () => {
      signs = { a: sign({ sign: 'holds', cause: 'closed', count: 403 }) }
      card = words
      mount()
      act(() => useUI.getState().setHovered({ nodeId: 'a' }))
      frame()
      clock += 1000
      frame()
      expect(useUI.getState().waitCard).toEqual({ node: 'a' })
      act(() => useVisuals.setState({ stagePressed: true }))
      frame()
      expect(useUI.getState().waitCard).toBeNull()
    })
  })
})
