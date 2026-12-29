// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The scene's own "draw a frame": counted here, so that a test can say when the marker asked for one.
vi.mock('../bridge', async (original) => ({ ...(await original<typeof import('../bridge')>()), invalidate: vi.fn() }))
// The finder's module brings the list of commands and the card with it: what it says of a going is the test's to say.
const going = vi.hoisted(() => ({ ringed: null as string | null }))
vi.mock('../../ui/find/go', () => ({ ringedForTheRoom: () => going.ringed }))

import { HOP_MS, HOP_PX, HOPS, TIP_GAP } from '../../hereMarker/place'
import type { Box } from '../../hereMarker/place'
import { selectWhereTheyStand } from '../../commands/context'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { nodeStandingTopY } from '../../model/geometry'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import type { FilmCardLaid } from '../../store/filmCardLaid'
import { wearOnStage } from '../../store/shapeOnStage'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { barPlacedAnew } from '../../ui/chrome/barPlaced'
import { chooseMarker, resetMarker } from '../../ui/settings/markerChoices'
import { invalidate } from '../bridge'
import { MARK_ORDER } from '../breakpoints/breakRules'
import { resetDive, restoreDive, snapshotDive } from '../layerDive'
import { stageFrame } from '../factory/frame'
import type { PlateUniforms } from '../factory/plate'
import { setTextBoxes, textBoxesOf } from '../factory/stageText'
import { ORDER } from '../handles/metrics'
import { hold, moved } from '../stage/testing/laterPlace'
import { STANDS_BACK } from './bearing'
import { HERE_ORDER, HereMarker } from './HereMarker'
import { pointOut } from './pointOut'

/**
 * The marker on what is selected, on the stage: the real component in a react-three-fiber scene with no
 * graphics card behind it. What is checked is whether it is drawn, on which item, where it says it stands,
 * what it says to the stage's book of texts and which frames it asks for; how it looks is seen in the app.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const STAGE = { width: 800, height: 600 }

/** Three boxes of 160 by 80 in a row on one layer, a connector from the first to the second, and a fourth box on a layer that is hidden. */
function diagram(): ArchDocument {
  const doc = createDocument('marker')
  const layer = doc.layers[0].id
  for (const [id, x] of [['a', -300], ['b', 0], ['c', 300]] as const) {
    const node = createNode({ id, kind: 'box', x, z: 0, layerId: layer })
    node.size.width = 160
    node.size.depth = 80
    doc.nodes[id] = node
  }
  const hidden = createLayer('Hidden', 1, 'hidden')
  hidden.visible = false
  doc.layers.push(hidden)
  doc.nodes.d = createNode({ id: 'd', kind: 'box', x: 0, z: 200, layerId: 'hidden' })
  doc.edges.e = createEdge({ id: 'e', source: 'a', target: 'b' })
  return doc
}

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
let clock = 1000
/** How many times the picture was painted: a painting begins by clearing its canvas. */
let paintings = 0

const state = (): RootState => store.getState()
const doc = (): ArchDocument => useDoc.getState().doc

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

function mount(): void {
  act(() => {
    store = root.render(<HereMarker />)
  })
  frame()
}

const select = (nodeIds: string[], edgeIds: string[] = []): void => {
  act(() => useUI.setState({ selection: { nodeIds, edgeIds } }))
  frame()
}

interface Stands {
  box: Box
  tip: { x: number; y: number }
  side: string
  count: number
  uniforms: PlateUniforms
}

/** The marker as the scene has it, for whoever looks; null while it is not drawn. */
function marker(): Stands | null {
  const mesh = state().scene.getObjectByName('here-marker') as THREE.Mesh | undefined
  if (!mesh?.visible) return null
  const { box, tip, side, count } = mesh.userData as Omit<Stands, 'uniforms'>
  return { box, tip, side, count, uniforms: (mesh.material as THREE.ShaderMaterial).uniforms as unknown as PlateUniforms }
}

const stands = (): Stands => {
  const now = marker()
  if (!now) throw new Error('no marker is drawn')
  return now
}

/** Where the middle of a shape's upper edge is on the screen: the camera of these tests looks straight down, a pixel a unit (to a twentieth of a pixel down the screen: it stands 500 over the diagram). */
const upperEdge = (id: string): { x: number; y: number } => {
  const node = doc().nodes[id]
  return { x: STAGE.width / 2 + node.position.x, y: STAGE.height / 2 + node.position.z - node.size.depth / 2 }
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
  return { gl: renderer, frameloop: 'never', dpr: 1, size: { ...STAGE, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } }
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  clock = 1000
  paintings = 0
  going.ringed = null
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  // A 2D canvas that only counts: jsdom has none to paint on.
  const context = { setTransform() {}, clearRect: () => void paintings++, translate() {}, save() {}, restore() {}, clip() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, fill() {}, stroke() {}, fillText() {}, fillStyle: '', strokeStyle: '', lineWidth: 0, lineJoin: '', font: '', textAlign: '', textBaseline: '' }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  stageFrame.width = STAGE.width
  stageFrame.height = STAGE.height
  stageFrame.pixelRatio.value = 1
  resetMarker()
  pointOut(null)
  useUI.setState({ appMode: 'basic', exporting: false, filmShowsHover: false, filmCard: null, presenting: false, diagramTransition: null, shownNodeIds: null, focusLayerIds: [], ghostLayerIds: [], selection: { nodeIds: [], edgeIds: [] }, gesture: null, editing: null })
  useUI.getState().setViewMode('2d')
  useDoc.getState().setDocument(diagram())
  setTextBoxes('breaks', [])
  root = createRoot(document.createElement('canvas'))
  void root.configure(CONFIGURATION())
  vi.mocked(invalidate).mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the marker on what is selected, on the stage', () => {
  it('is not drawn while nothing is selected, and says no box', () => {
    mount()
    expect(marker()).toBeNull()
    expect(textBoxesOf('here')).toEqual([])
  })

  it('stands over the selected shape: 32 x 42 px, its tip pointing down, 8 px over the middle of the shape\'s upper edge', () => {
    mount()
    select(['b'])
    const { box, tip, side, count } = stands()
    const edge = upperEdge('b')
    expect(tip.x).toBeCloseTo(edge.x, 6)
    expect(tip.y).toBeCloseTo(edge.y - TIP_GAP, 0)
    expect(side).toBe('down')
    expect(count).toBe(1)
    expect(box.width).toBe(32)
    expect(box.height).toBe(42)
    expect(box.x).toBeCloseTo(tip.x - 16, 6)
    expect(box.y).toBeCloseTo(tip.y - 42, 6)
  })

  it('is pinned to the middle of its shape\'s top in the diagram, its tip handed over in pixels from where that point is seen', () => {
    mount()
    select(['b'])
    const { uniforms } = stands()
    expect(uniforms.pinned.value).toBe(1)
    expect(uniforms.anchor.value.toArray()).toEqual([0, nodeStandingTopY(doc(), doc().nodes.b), 0])
    clock += 60_000
    frame()
    expect(stands().uniforms.shiftPixels.value.x).toBeCloseTo(0, 6)
    expect(stands().uniforms.shiftPixels.value.y).toBeCloseTo(doc().nodes.b.size.depth / 2 + TIP_GAP, 6)
  })

  it('says its standing box to the stage\'s book, and none once the selection is empty', () => {
    mount()
    select(['b'])
    expect(textBoxesOf('here')).toEqual([stands().box])
    select([])
    expect(marker()).toBeNull()
    expect(textBoxesOf('here')).toEqual([])
  })

  it('is drawn over the selection\'s outline and the breakpoints\' marks and under the selection\'s handles, and takes no pointer', () => {
    mount()
    const mesh = state().scene.getObjectByName('here-marker') as THREE.Mesh
    expect(mesh.renderOrder).toBe(HERE_ORDER)
    expect(HERE_ORDER).toBeGreaterThan(900)
    expect(HERE_ORDER).toBeGreaterThan(MARK_ORDER)
    expect(HERE_ORDER).toBeLessThan(ORDER.line)
    expect((mesh.material as THREE.ShaderMaterial).depthTest).toBe(false)
    const hits: THREE.Intersection[] = []
    mesh.raycast(new THREE.Raycaster(), hits)
    expect(hits).toEqual([])
  })

  it('stands on the shape selected last of several, with their count, connectors too', () => {
    mount()
    select(['a', 'c', 'b'], ['e'])
    expect(stands().tip.x).toBeCloseTo(upperEdge('b').x, 6)
    expect(stands().count).toBe(4)
    expect(textBoxesOf('here')).toHaveLength(1)
  })

  it('stands 8 px over the middle of a selected connector\'s line', () => {
    mount()
    select([], ['e'])
    const { tip, count, side } = stands()
    const from = doc().nodes.a.position.x + 80
    const to = doc().nodes.b.position.x - 80
    expect(tip.x).toBeCloseTo(STAGE.width / 2 + (from + to) / 2, 0)
    expect(tip.y).toBeCloseTo(STAGE.height / 2 - TIP_GAP, 0)
    expect([count, side]).toEqual([1, 'down'])
  })
})

describe('where no marker is drawn', () => {
  it('is none, and no box is said, where "Shown" is "Never"', () => {
    chooseMarker('shown', 'never')
    mount()
    select(['b'])
    expect(marker()).toBeNull()
    expect(textBoxesOf('here')).toEqual([])
  })

  it('comes and goes at once with the choice, which asks the stage for a frame', () => {
    mount()
    select(['b'])
    vi.mocked(invalidate).mockClear()
    act(() => chooseMarker('shown', 'never'))
    expect(invalidate).toHaveBeenCalled()
    frame()
    expect(marker()).toBeNull()
    act(() => chooseMarker('shown', 'always'))
    frame()
    expect(marker()).not.toBeNull()
  })

  it('is none, and no box is said, on what the store selected where the marker appears after going to an item; a going draws it and says its box', () => {
    chooseMarker('appears', 'going')
    mount()
    select(['b'])
    expect(marker()).toBeNull()
    expect(textBoxesOf('here')).toEqual([])
    act(() => selectWhereTheyStand(['b']))
    frame()
    expect(textBoxesOf('here')).toEqual([stands().box])
    select(['c'])
    expect(marker()).toBeNull()
    expect(textBoxesOf('here')).toEqual([])
  })

  it('comes and goes at once with the choice of when it appears, which asks the stage for a frame', () => {
    mount()
    select(['b'])
    vi.mocked(invalidate).mockClear()
    act(() => chooseMarker('appears', 'going'))
    expect(invalidate).toHaveBeenCalled()
    frame()
    expect(marker()).toBeNull()
    act(() => chooseMarker('appears', 'selecting'))
    frame()
    expect(marker()).not.toBeNull()
  })

  it('is none in a picture or a film that is taken, and back after it', () => {
    mount()
    select(['b'])
    act(() => useUI.setState({ exporting: true }))
    frame()
    expect(marker()).toBeNull()
    expect(textBoxesOf('here')).toEqual([])
    act(() => useUI.setState({ exporting: false }))
    frame()
    expect(marker()).not.toBeNull()
  })

  it('is none while a diagram bursts open', () => {
    mount()
    select(['b'])
    act(() => useUI.setState({ diagramTransition: {} as never }))
    frame()
    expect(marker()).toBeNull()
  })

  it('is none for a shape on a hidden layer, selected in the side panel', () => {
    mount()
    select(['d'])
    expect(marker()).toBeNull()
    expect(textBoxesOf('here')).toEqual([])
  })

  it('is none for a shape that is out of the window', () => {
    act(() => {
      const moved = diagram()
      moved.nodes.b.position.x = 2000
      useDoc.getState().setDocument(moved)
    })
    mount()
    select(['b'])
    expect(marker()).toBeNull()
  })
})

describe('the item a going shows, and the one another part of the app points out', () => {
  it('bears the marker before the selection, which stays as it was, and gives it back at the going\'s end', () => {
    mount()
    select(['a'])
    going.ringed = 'c'
    frame()
    expect(stands().tip.x).toBeCloseTo(upperEdge('c').x, 6)
    expect(useUI.getState().selection.nodeIds).toEqual(['a'])
    going.ringed = null
    frame()
    expect(stands().tip.x).toBeCloseTo(upperEdge('a').x, 6)
  })

  it('asks for a frame at the next key or press after a going: nothing else would draw the marker back on what is selected', () => {
    mount()
    select(['a'])
    going.ringed = 'c'
    frame()
    clock += 60_000
    frame()
    vi.mocked(invalidate).mockClear()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }))
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('asks for no frame at a key while the marker stands on what is selected', () => {
    mount()
    select(['a'])
    clock += 60_000
    frame()
    vi.mocked(invalidate).mockClear()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }))
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('bears it before both where it is pointed out through the door, with no count, and hops once', () => {
    mount()
    select(['a', 'b'])
    going.ringed = 'c'
    act(() => pointOut('b'))
    frame()
    expect(stands().tip.x).toBeCloseTo(upperEdge('b').x, 6)
    expect(stands().count).toBe(1)
    clock += HOP_MS / 2
    frame()
    expect(stands().uniforms.shiftPixels.value.y).toBeCloseTo(40 + TIP_GAP + HOP_PX, 6)
    clock += HOP_MS / 2
    vi.mocked(invalidate).mockClear()
    frame()
    expect(stands().uniforms.shiftPixels.value.y).toBeCloseTo(40 + TIP_GAP, 6)
    expect(invalidate).not.toHaveBeenCalled()
    act(() => pointOut(null))
    frame()
    expect(stands().tip.x).toBeCloseTo(upperEdge('c').x, 6)
  })
})

describe('the marker in a film of a recording that shows its hover', () => {
  const card: FilmCardLaid = { item: { node: 'a' }, came: 500, stands: 'corner', pointer: { x: 0.5, y: 0.5 }, neighbour: 'c', viewMayBeOut: true, arrow: null, theme: 'dark', seen: false }
  const film = (neighbour: ID | null, more: object = {}): void => {
    act(() => useUI.setState({ exporting: true, filmShowsHover: true, filmCard: { ...card, neighbour }, ...more }))
    frame()
  }

  it('stands over the neighbour that was pointed at in the card, asks for a frame as it comes and goes, and is away again with the next entry', () => {
    mount()
    select(['a', 'b'])
    film(null)
    expect(marker()).toBeNull()
    vi.mocked(invalidate).mockClear()
    film('c')
    expect(invalidate).toHaveBeenCalled()
    expect([stands().tip.x, stands().count]).toEqual([expect.closeTo(upperEdge('c').x, 6), 1])
    vi.mocked(invalidate).mockClear()
    film(null)
    expect(invalidate).toHaveBeenCalled()
    expect([marker(), textBoxesOf('here')]).toEqual([null, []])
  })

  it('is the usual one, whole and at rest, whatever the person at the page chose, and theirs is back after the film', () => {
    mount()
    act(() => {
      chooseMarker('size', 'large')
      chooseMarker('pulses', 'showing')
      chooseMarker('shown', 'never')
      useUI.setState({ gesture: 'connect' })
    })
    film('c')
    const at = (): number => stands().uniforms.shiftPixels.value.y
    const before = at()
    clock += HOP_MS / 2
    vi.mocked(invalidate).mockClear()
    frame()
    expect([at(), before]).toEqual([expect.closeTo(40 + TIP_GAP, 6), expect.closeTo(40 + TIP_GAP, 6)])
    expect([stands().box.width, stands().box.height, stands().uniforms.opacity.value]).toEqual([32, 42, 1])
    expect(invalidate).not.toHaveBeenCalled()
    film('c', { exporting: false, filmShowsHover: false, filmCard: null })
    expect(marker()).toBeNull()
  })

  it('stands over a neighbour whose layer the way of the camera has faded, as it stood for the person who pointed; over one that is not drawn at all, never', () => {
    mount()
    const layer = useDoc.getState().doc.nodes.c.layerId
    const whole = snapshotDive()
    const over = (more: Partial<typeof whole>): number | null => {
      restoreDive({ ...whole, ...more })
      film('c')
      return marker() && stands().tip.x
    }
    try {
      expect(over({ fade: new Map([[layer, 0]]) })).toBeCloseTo(upperEdge('c').x, 6)
      expect(over({ shown: new Map([[layer, 0]]) })).toBeNull()
    } finally {
      resetDive()
    }
  })

  it('stands off the name of its shape where the picture is wider than the stage and says the name in its own pixels', () => {
    mount()
    const strip = 100
    const name: Box = { x: upperEdge('c').x - 30, y: upperEdge('c').y - 24, width: 60, height: 16 }
    const group = new THREE.Group()
    group.name = 'shape-names'
    const plate = new THREE.Object3D()
    plate.name = 'name:c'
    plate.userData.box = { ...name, x: name.x + strip }
    group.add(plate)
    state().scene.add(group)
    setTextBoxes('names', [plate.userData.box as Box])
    stageFrame.width = STAGE.width + 2 * strip
    film('c')
    setTextBoxes('names', [])
    expect([stands().tip.x, stands().tip.y]).toEqual([expect.closeTo(upperEdge('c').x, 0), expect.closeTo(name.y - TIP_GAP, 0)])
  })
})

describe('the hop of the marker that comes to an item', () => {
  /** How far over its place the picture is drawn now. */
  const lifted = (): number => stands().uniforms.shiftPixels.value.y - (40 + TIP_GAP)

  it('rises 8 px three times in 2.4 s, asking for the next frame all the while, then stands and asks for none', () => {
    mount()
    select(['b'])
    const tops: number[] = []
    for (let hop = 0; hop < 3; hop++) {
      clock += HOP_MS / 2
      vi.mocked(invalidate).mockClear()
      frame()
      tops.push(lifted())
      expect(invalidate).toHaveBeenCalled()
      clock += HOP_MS / 2
      frame()
    }
    expect(tops.map((top) => Math.round(top * 1000) / 1000)).toEqual([HOP_PX, HOP_PX, HOP_PX])
    expect(lifted()).toBeCloseTo(0, 6)
    vi.mocked(invalidate).mockClear()
    frame()
    frame()
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('says one box to the book through all of it: nothing is laid out again while it hops', () => {
    mount()
    select(['b'])
    const box = textBoxesOf('here')
    for (let step = 0; step < 30; step++) {
      clock += 80
      frame()
      expect(textBoxesOf('here')).toBe(box)
    }
  })

  it('hops again when it comes to another item, and not for a frame on the same one', () => {
    mount()
    select(['b'])
    clock += 60_000
    frame()
    expect(lifted()).toBeCloseTo(0, 6)
    select(['c'])
    clock += HOP_MS / 2
    frame()
    expect(stands().uniforms.shiftPixels.value.y).toBeCloseTo(40 + TIP_GAP + HOP_PX, 6)
  })

  it('does not happen with "Pulses" kept off, nor where less motion is asked', () => {
    chooseMarker('pulses', 'off')
    mount()
    select(['b'])
    clock += HOP_MS / 2
    vi.mocked(invalidate).mockClear()
    frame()
    expect(lifted()).toBeCloseTo(0, 6)
    expect(invalidate).not.toHaveBeenCalled()
    act(() => chooseMarker('pulses', 'arriving'))
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
    select(['c'])
    clock += HOP_MS / 2
    frame()
    expect(stands().uniforms.shiftPixels.value.y).toBeCloseTo(40 + TIP_GAP, 6)
  })

  describe('with "Pulses" kept at "Always"', () => {
    const LESS_MOTION = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
    /** A frame this long after the marker came: whether it asked for the next one. */
    const asksAfter = (came: number, elapsed: number): boolean => {
      clock = came + elapsed
      vi.mocked(invalidate).mockClear()
      frame()
      return vi.mocked(invalidate).mock.calls.length > 0
    }

    beforeEach(() => chooseMarker('pulses', 'showing'))

    it('still rises ten seconds and more than a minute after the marker came, asking for the next frame; a whole number of hops after, it is on its place and asks on', () => {
      mount()
      select(['b'])
      const came = clock
      expect(asksAfter(came, 10_000)).toBe(true)
      expect(lifted()).toBeCloseTo(HOP_PX, 6)
      expect(asksAfter(came, 60_200)).toBe(true)
      expect(lifted()).toBeGreaterThan(1)
      expect(asksAfter(came, 60_000)).toBe(true)
      expect(lifted()).toBeCloseTo(0, 6)
    })

    it('begins a hop anew on another item', () => {
      mount()
      select(['b'])
      clock += 10_000
      frame()
      select(['c'])
      expect(lifted()).toBeCloseTo(0, 6)
      clock += HOP_MS / 2
      frame()
      expect(lifted()).toBeCloseTo(HOP_PX, 6)
    })

    it('says one box to the book through all of it', () => {
      mount()
      select(['b'])
      const box = textBoxesOf('here')
      for (let step = 0; step < 30; step++) {
        clock += 2080
        frame()
        expect(textBoxesOf('here')).toBe(box)
      }
    })

    it('stands and asks for no frame where less motion is asked', () => {
      vi.stubGlobal('matchMedia', LESS_MOTION)
      mount()
      select(['b'])
      const came = clock
      for (const elapsed of [HOP_MS / 2, 10_000]) {
        expect(asksAfter(came, elapsed)).toBe(false)
        expect(lifted()).toBeCloseTo(0, 6)
      }
    })

    it('stands still and asks for no frame while a hand works on its item, and hops again in the frame that the release asks for', () => {
      mount()
      select(['b'])
      const came = clock
      act(() => useUI.setState({ gesture: 'connect' }))
      expect(asksAfter(came, 10_000)).toBe(false)
      expect(lifted()).toBeCloseTo(0, 6)
      act(() => useUI.setState({ gesture: null }))
      expect(invalidate).toHaveBeenCalled()
      frame()
      expect(lifted()).toBeCloseTo(HOP_PX, 6)
    })
  })
})

/** The hops are over: the marker stands. */
const stand = (): void => {
  clock += HOPS * HOP_MS
  frame()
}

describe('the marker and the bar over a selection, which stands over the marker and moves the names', () => {
  it('asks for one more drawing when the bar is placed anew, once the pass that placed it has ended, and for none while no marker stands', async () => {
    mount()
    select(['b'])
    stand()
    vi.mocked(invalidate).mockClear()
    barPlacedAnew()
    expect(invalidate).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(invalidate).toHaveBeenCalledTimes(1)
    select([])
    vi.mocked(invalidate).mockClear()
    barPlacedAnew()
    await Promise.resolve()
    expect(invalidate).not.toHaveBeenCalled()
  })
})

describe('what the marker lies on', () => {
  afterEach(() => {
    setTextBoxes('names', [])
    setTextBoxes('badges', [])
  })

  const through = (): unknown => state().scene.getObjectByName('here-marker')?.userData.through

  it('is whole while it hops and seen through once it stands, where it lies on another shape\'s name', () => {
    mount()
    select(['b'])
    const { box } = stands()
    setTextBoxes('names', [{ x: box.x + 10, y: box.y + 10, width: 60, height: 16 }])
    frame()
    expect(through()).toBe(false)
    const painted = paintings
    stand()
    expect(through()).toBe(true)
    expect(paintings).toBe(painted + 1)
  })

  it('is seen through after its first hops and hops on, with "Pulses" kept at "Always"', () => {
    chooseMarker('pulses', 'showing')
    mount()
    select(['b'])
    const { box } = stands()
    setTextBoxes('names', [{ x: box.x + 10, y: box.y + 10, width: 60, height: 16 }])
    frame()
    expect(through()).toBe(false)
    clock += HOPS * HOP_MS + HOP_MS / 2
    vi.mocked(invalidate).mockClear()
    frame()
    expect(through()).toBe(true)
    expect(invalidate).toHaveBeenCalled()
  })

  it('is seen through where it lies on another shape', () => {
    mount()
    const moved = structuredClone(doc())
    moved.nodes.c.position.x = 0
    moved.nodes.c.position.z = -100
    act(() => useDoc.getState().setDocument(moved))
    select(['b'])
    stand()
    expect(through()).toBe(true)
  })

  it('is seen through where it lies on a line under a shape', () => {
    mount()
    select(['b'])
    const { box } = stands()
    setTextBoxes('badges', [{ x: box.x - 20, y: box.y + 20, width: 72, height: 12 }])
    stand()
    expect(through()).toBe(true)
  })

  it('stays whole where no neighbour is under it', () => {
    mount()
    select(['b'])
    const { box } = stands()
    setTextBoxes('names', [{ x: box.x + box.width + 4, y: box.y, width: 60, height: 16 }])
    stand()
    expect(through()).toBe(false)
  })
})

describe('the marker and its own shape\'s name, which is laid out in the drawing after the marker is placed', () => {
  afterEach(() => setTextBoxes('hand', []))

  /** The readable name of `id` as scene/names leaves it for whoever looks: its plate in the group, its box in the stage's book. */
  function named(id: string, box: Box): void {
    const { scene } = state()
    let group = scene.getObjectByName('shape-names')
    if (!group) {
      group = new THREE.Group()
      group.name = 'shape-names'
      scene.add(group)
    }
    let plate = group.getObjectByName(`name:${id}`)
    if (!plate) {
      plate = new THREE.Object3D()
      plate.name = `name:${id}`
      group.add(plate)
    }
    plate.userData.box = box
    setTextBoxes('hand', [box])
  }

  /** The drawing itself reaches the marker's plate, after the names. */
  const drawn = (): void => {
    vi.mocked(invalidate).mockClear()
    const plate = state().scene.getObjectByName('here-marker') as THREE.Mesh
    ;(plate.onBeforeRender as unknown as () => void)()
  }

  const overB = (higher: number): Box => ({ x: upperEdge('b').x - 30, y: upperEdge('b').y - 19 - higher, width: 60, height: 16 })

  it('is placed again by one more drawing once its name stands over the shape: its tip 8 px over the name, then no drawing more', () => {
    mount()
    select(['b'])
    stand()
    named('b', overB(0))
    drawn()
    expect(invalidate).toHaveBeenCalledTimes(1)
    frame()
    expect(stands().tip.y).toBeCloseTo(overB(0).y - TIP_GAP, 0)
    expect(stands().box.y + stands().box.height).toBeLessThanOrEqual(overB(0).y)
    drawn()
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('keeps off its name where the name\'s plate is drawn, though the second layout of a drawing moved it from the place the book was told', () => {
    mount()
    select(['b'])
    stand()
    named('b', overB(0))
    setTextBoxes('hand', [overB(60)])
    const { scene } = state()
    const plate = scene.getObjectByName('name:b')
    Object.assign(plate ?? {}, { material: { uniforms: { opacity: { value: 1 } } } })
    // The shape's own object, with something hanging on it, as scene/nodes draws it.
    const shape = new THREE.Group()
    shape.name = 'node:b'
    shape.add(new THREE.Object3D())
    scene.add(shape)
    frame()
    expect(stands().tip.y).toBeCloseTo(overB(0).y - TIP_GAP, 0)
  })

  it('leaves a name that moves at every drawing after eight drawings in a row: the stage comes to rest', () => {
    mount()
    select(['b'])
    stand()
    const asked: boolean[] = []
    for (let step = 1; step <= 11; step++) {
      named('b', overB(step))
      drawn()
      asked.push(vi.mocked(invalidate).mock.calls.length > 0)
      frame()
    }
    expect(asked).toEqual([...Array<boolean>(8).fill(true), false, false, false])
  })
})

describe('a hand at work on the item', () => {
  it('draws the marker at a third while a connector is drawn from it, a handle is pulled or a name is typed, and whole at the release', () => {
    mount()
    select(['b'])
    expect(stands().uniforms.opacity.value).toBe(1)
    for (const gesture of ['connect', 'resize', 'rotate'] as const) {
      act(() => useUI.setState({ gesture }))
      frame()
      expect(stands().uniforms.opacity.value).toBe(STANDS_BACK)
    }
    act(() => useUI.setState({ gesture: null }))
    frame()
    expect(stands().uniforms.opacity.value).toBe(1)
  })

  it('rides, whole, with a shape that is moved', () => {
    mount()
    select(['b'])
    act(() => {
      useUI.setState({ gesture: 'move' })
      const moved = { ...doc(), nodes: { ...doc().nodes, b: { ...doc().nodes.b, position: { ...doc().nodes.b.position, x: 120, z: 60 } } } }
      useDoc.setState({ doc: moved })
    })
    frame()
    expect(stands().uniforms.opacity.value).toBe(1)
    expect(stands().tip.x).toBeCloseTo(STAGE.width / 2 + 120, 6)
    expect(stands().tip.y).toBeCloseTo(STAGE.height / 2 + 60 - 40 - TIP_GAP, 0)
  })
})

describe('every kept field of the choice', () => {
  it('is honoured: each size, each form and a colour of one\'s own are painted, once each', () => {
    mount()
    select(['b'])
    expect(paintings).toBe(1)
    for (const [size, width, height] of [['small', 28, 36], ['large', 40, 52]] as const) {
      act(() => chooseMarker('size', size))
      frame()
      expect([stands().box.width, stands().box.height]).toEqual([width, height])
    }
    act(() => chooseMarker('shape', 'pin'))
    frame()
    act(() => chooseMarker('shape', 'arrow'))
    frame()
    act(() => chooseMarker('colour', '#cc79a7'))
    frame()
    frame()
    expect(paintings).toBe(6)
  })
})

describe('the marker at the stage\'s top edge', () => {
  it('stands under its shape and points up where it has no room above', () => {
    act(() => {
      const moved = diagram()
      moved.nodes.b.position.z = -250
      useDoc.getState().setDocument(moved)
    })
    mount()
    select(['b'])
    const { side, tip, box } = stands()
    expect(side).toBe('up')
    expect(tip.y).toBeCloseTo(STAGE.height / 2 - 250 + 40 + TIP_GAP, 0)
    expect(box.y).toBeCloseTo(tip.y, 6)
  })
})

describe('the marker while a phase is shown from which on a shape is drawn otherwise', () => {
  const { today: FIRST, pilot: LATER } = FIXTURE_PHASES
  /** A shape of the first phase, an empty place north of its row, and a footprint that is not its own. */
  const BEARER = 'n_review'
  const NORTH = { x: 96, z: -132 }
  const WIDER = { width: 212, depth: 136 }
  /** A shape of every phase that stands two steps west of the bearer in the file. */
  const NEIGHBOUR = 'n_build'
  /** A shape that is not there before the later phase. */
  const COMES_LATER = 'n_reviewer_agent'

  afterEach(() => {
    act(() => {
      wearOnStage(new Map())
      hold(null)
    })
  })

  /** The drawing of three phases with the bearer at that footprint: said of a phase on, or in the file itself. */
  function sized(from: ID | null): ArchDocument {
    const drawing = phasesFixture()
    if (from === null) Object.assign(drawing.nodes[BEARER].size, WIDER)
    else drawing.nodes[BEARER].later = [{ from, size: { ...WIDER } }]
    return drawing
  }

  /** Opens that drawing with that phase shown and that shape selected, and draws it until the marker stands. */
  function open(drawing: ArchDocument, phase: ID | null, shape: ID = BEARER): void {
    select([])
    act(() => {
      useDoc.getState().setDocument(drawing)
      hold(phase)
    })
    select([shape])
    stand()
  }

  /** What the marker says of its place then; null where none is drawn. */
  function said(drawing: ArchDocument, phase: ID | null, shape: ID = BEARER): Pick<Stands, 'box' | 'tip' | 'side'> | null {
    open(drawing, phase, shape)
    const now = marker()
    return now && { box: now.box, tip: now.tip, side: now.side }
  }

  const through = (): unknown => state().scene.getObjectByName('here-marker')?.userData.through

  it.each([
    ['stands in another place', (from: ID | null) => moved(BEARER, NORTH, from)],
    ['has another size', sized],
  ])('says the box, the tip and the side of a drawing whose file has the shape so, where the shape %s from the phase shown on', (_, differing) => {
    mount()
    const drawn = said(differing(LATER), LATER)
    expect(drawn).not.toBeNull()
    expect(drawn).toEqual(said(differing(null), LATER))
    expect(drawn).not.toEqual(said(phasesFixture(), LATER))
  })

  it.each([
    ['no phase', null],
    ['the first phase', FIRST],
  ])('with %s shown it says, to the number, what it says on the drawing without the entry', (_, phase) => {
    mount()
    const plain = said(phasesFixture(), phase)
    expect(plain).not.toBeNull()
    expect(said(moved(BEARER, NORTH, LATER), phase)).toEqual(plain)
    expect(said(sized(LATER), phase)).toEqual(plain)
  })

  it('stands where it stood while a story gives its shape another name, state and fill colour', () => {
    mount()
    const plain = said(phasesFixture(), null)
    act(() => wearOnStage(new Map([[BEARER, { label: 'Second reading', state: 'waiting', style: { fill: '#2f6f8f' } }]])))
    frame()
    expect(marker()).toMatchObject(plain!)
    expect(said(phasesFixture(), null)).toEqual(plain)
  })

  it('is seen through where the phase shown draws a neighbour under it, and whole over the place where only the file has that neighbour', () => {
    mount()
    const { box } = said(phasesFixture(), LATER)!
    expect(through()).toBe(false)
    const under = { x: box.x + box.width / 2 - STAGE.width / 2, z: box.y + box.height / 2 - STAGE.height / 2 }
    open(moved(NEIGHBOUR, under, LATER), LATER)
    expect(through()).toBe(true)
    // The other way about: the file has the neighbour under the marker, and from the later phase on it stands back in its row.
    const back = phasesFixture().nodes[NEIGHBOUR].position
    const fileHasItUnder = moved(NEIGHBOUR, under, null)
    fileHasItUnder.nodes[NEIGHBOUR].later = [{ from: LATER, position: { x: back.x, z: back.z } }]
    open(fileHasItUnder, LATER)
    expect(through()).toBe(false)
    open(fileHasItUnder, FIRST)
    expect(through()).toBe(true)
  })

  it('is none on a shape that is not there in the phase shown, and stands on it from its phase on', () => {
    mount()
    expect(said(phasesFixture(), FIRST, COMES_LATER)).toBeNull()
    expect(textBoxesOf('here')).toEqual([])
    expect(said(phasesFixture(), LATER, COMES_LATER)).not.toBeNull()
  })

  it('goes with its shape at a press on a phase and does not hop anew', () => {
    mount()
    open(moved(BEARER, NORTH, LATER), FIRST)
    const before = stands().tip
    act(() => hold(LATER))
    frame()
    const { tip, uniforms } = stands()
    const home = phasesFixture().nodes[BEARER]
    expect(tip.x - before.x).toBeCloseTo(NORTH.x - home.position.x, 0)
    expect(tip.y - before.y).toBeCloseTo(NORTH.z - home.position.z, 0)
    // No hop lifts the picture off its place. The book asked for one drawing, for the box that moved; a hop would ask on, drawing after drawing.
    expect(uniforms.shiftPixels.value.y).toBeCloseTo(home.size.depth / 2 + TIP_GAP, 0)
    vi.mocked(invalidate).mockClear()
    frame()
    frame()
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('asks for no more drawings and paints no more while a later phase stays than while no phase is shown', () => {
    mount()
    /** How many drawings the marker asked for, and how often it painted, in three drawings in which nothing changed. */
    const stirredAt = (phase: ID | null): { asked: number; painted: number } => {
      open(moved(BEARER, NORTH, LATER), phase)
      frame()
      vi.mocked(invalidate).mockClear()
      const painted = paintings
      for (let drawing = 0; drawing < 3; drawing++) frame()
      return { asked: vi.mocked(invalidate).mock.calls.length, painted: paintings - painted }
    }
    expect(stirredAt(LATER)).toEqual(stirredAt(null))
    expect(stirredAt(LATER)).toEqual({ asked: 0, painted: 0 })
  })
})
