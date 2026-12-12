// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The scene's own "draw a frame": counted here, so that a row can say when the flags asked for one.
vi.mock('../bridge', async (original) => ({ ...(await original<typeof import('../bridge')>()), invalidate: vi.fn() }))
// Whether less motion is asked is the system's to say: here the row says it.
const motion = vi.hoisted(() => ({ less: false }))
vi.mock('../stage/sheets/pulse', async (original) => ({ ...(await original<typeof import('../stage/sheets/pulse')>()), prefersReducedMotion: () => motion.less }))

import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { programBegins } from '../../remote/byProgram'
import { useDoc } from '../../store/docStore'
import { clearFlags, flagsOf, noteOutsideChange, useFlags } from '../../store/flags'
import { useUI } from '../../store/uiStore'
import { listenWhileFlagged } from '../../ui/flags/listen'
import { invalidate } from '../bridge'
import { BEAT_GROWS, HOLD_MS, STOP_BEAT_MS } from '../breakpoints/breakRules'
import { stageFrame } from '../factory/frame'
import type { Box } from '../factory/plateLayout'
import { setTextBoxes } from '../factory/stageText'
import type { TextOwner } from '../factory/stageText'
import { noteGraphicsRestored } from '../stageSurface'
import { ChangeFlags } from './ChangeFlags'
import { FLAGS_NAME } from './flagMesh'
import type { FlagDrawn } from './flagMesh'
import { CHANGE_FLAG_ORDER, flagFeet, flagFoot, flagRoom, MOST_FLAGS } from './flagStands'

/**
 * The flags on the shapes that somebody else changed: the real part of the scene in a react-three-fiber scene
 * with no graphics card behind it. What is held is which flags are drawn, that all of them are one object,
 * where each is pinned, when one comes and goes and which drawings they ask for; how a flag looks is seen in
 * the app.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const OUTSIDE = { by: 'mcp' }

/** `count` boxes of 160 by 80 in a row on one layer. */
function diagram(count = 3): ArchDocument {
  const doc = createDocument('flags')
  for (let at = 0; at < count; at++) {
    const node = createNode({ id: `n${at}`, kind: 'box', label: `Shape ${at}`, x: at * 300, z: 0, layerId: doc.layers[0].id })
    node.size.width = 160
    node.size.depth = 80
    doc.nodes[node.id] = node
  }
  return doc
}

/** The drawing with these shapes renamed. */
function renamed(doc: ArchDocument, ids: readonly string[]): ArchDocument {
  return { ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(ids.map((id) => [id, { ...doc.nodes[id], label: `${doc.nodes[id].label} again` }])) } }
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

/** Somebody else renames these shapes: the change is told through the one door, and the newer drawing goes onto the stage, as the link to the workspace lays it. */
function changedOutside(ids: readonly string[]): void {
  const before = doc()
  const now = renamed(before, ids)
  act(() => {
    noteOutsideChange(before, now, OUTSIDE)
    useDoc.setState({ doc: now })
  })
  frame()
}

/** The one object of the flags, where it is in the scene. */
const flags = (): THREE.Mesh | undefined => state().scene.getObjectByName(FLAGS_NAME) as THREE.Mesh | undefined
/** How many flags the one object draws. */
const count = (): number => (flags()?.geometry as THREE.InstancedBufferGeometry | undefined)?.instanceCount ?? 0
/** What the one object says of the last drawing. */
const said = (): FlagDrawn[] => (flags()?.userData.flags as FlagDrawn[] | undefined) ?? []
/** Where the flag at a place of the list is pinned, and how many times its size it is drawn. */
function stands(at: number): number[] {
  const attribute = flags()!.geometry.getAttribute('stands')
  return [attribute.getX(at), attribute.getY(at), attribute.getZ(at), attribute.getW(at)]
}

/** Where a point of the diagram is seen, in pixels of the stage. */
function seenAt(point: THREE.Vector3): { x: number; y: number } {
  const p = point.clone().project(state().camera)
  return { x: (p.x * 0.5 + 0.5) * 800, y: (0.5 - p.y * 0.5) * 600 }
}

/** The books of the stage that a row writes in: empty before every row. */
const BOOKS: readonly TextOwner[] = ['names', 'breaks', 'starts']

/** Something stands on the stage, said in a book of the stage as its owner says it, and the next drawing is made. */
function standsThere(owner: TextOwner, boxes: readonly Box[]): void {
  act(() => setTextBoxes(owner, boxes))
  frame()
}

/** Whether two rooms of the page meet. */
const meet = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** A box of the window, as an element answers it. */
const rect = (left: number, top: number, width: number, height: number): DOMRect => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) })

/** The count of changes is up in the page, at this box of the window. */
function countStands(left: number, top: number, width: number, height: number): void {
  const count = document.createElement('div')
  count.className = 'flag-count'
  vi.spyOn(count, 'getBoundingClientRect').mockReturnValue(rect(left, top, width, height))
  document.body.append(count)
}

function mount(): void {
  act(() => {
    store = root.render(<ChangeFlags />)
  })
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

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  clock = 1000
  paintings = 0
  motion.less = false
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  // A 2D canvas that only counts: jsdom has none to paint on.
  const context = { setTransform() {}, clearRect: () => void paintings++, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {} }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  stageFrame.width = 800
  stageFrame.height = 600
  stageFrame.pixelRatio.value = 1
  for (const owner of BOOKS) setTextBoxes(owner, [])
  document.body.replaceChildren()
  useFlags.setState({ runs: {} })
  useUI.setState({ exporting: false, presenting: false, diagramTransition: null, shownNodeIds: null, focusLayerIds: [], ghostLayerIds: [] })
  useUI.getState().setViewMode('2d')
  useUI.getState().select({ nodeIds: [], edgeIds: [] })
  useDoc.getState().setDocument(diagram())
  // The page's own rule of how a flag goes, unturned: it listens while anything is flagged.
  listenWhileFlagged()
  root = createRoot(document.createElement('canvas'))
  void root.configure(CONFIGURATION())
  mount()
  vi.mocked(invalidate).mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  act(() => useFlags.setState({ runs: {} }))
  vi.restoreAllMocks()
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('for scripts and the browser tests', () => {
  it('lays a handle on the page as it mounts: the one door for a change of somebody else, as it is', () => {
    const page = globalThis as { __app?: { changeFlags?: { noteOutsideChange: typeof noteOutsideChange } } }
    page.__app = {}
    act(() => root.unmount())
    root = createRoot(document.createElement('canvas'))
    void root.configure(CONFIGURATION())
    mount()
    expect(page.__app.changeFlags).toEqual({ noteOutsideChange })
    delete page.__app
  })
})

describe('a drawing that nobody else changed', () => {
  it('has nothing of the flags in the scene, paints no picture and asks no drawing', () => {
    frame()
    expect(state().scene.children).toHaveLength(0)
    expect(paintings).toBe(0)
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('wears no flag for what the person changes on the page, through the store of the document', () => {
    act(() => useDoc.getState().updateNode('n1', { label: 'Mine' }))
    frame()
    expect(doc().nodes.n1.label).toBe('Mine')
    expect(flags()).toBeUndefined()
    expect(state().scene.children).toHaveLength(0)
  })
})

describe('the flag on a shape that somebody else changed', () => {
  it('comes with the change: one object in the scene, one flag, of that shape, and a drawing is asked', () => {
    changedOutside(['n1'])
    expect(flags()).toBeDefined()
    expect(count()).toBe(1)
    expect(said().map((flag) => flag.shape)).toEqual(['n1'])
    expect(invalidate).toHaveBeenCalled()
  })

  it('is pinned to the foot of its shape, a quarter along its north edge, and says the room it takes on the page', () => {
    changedOutside(['n1'])
    const foot = flagFoot(doc(), doc().nodes.n1)
    expect(stands(0).slice(0, 3)).toEqual(foot.toArray())
    expect([foot.x, foot.z]).toEqual([300 - 40, -40])
    const [flag] = said()
    expect(flag.box).toEqual(flagRoom(seenAt(foot)))
    expect([flag.box!.width, flag.box!.height]).toEqual([40, 48])
  })

  it('follows its shape: the place is asked in every drawing in which a flag stands', () => {
    changedOutside(['n1'])
    act(() => useDoc.setState({ doc: { ...doc(), nodes: { ...doc().nodes, n1: { ...doc().nodes.n1, position: { x: 700, z: 250 } } } } }))
    frame()
    expect(stands(0).slice(0, 3)).toEqual(flagFoot(doc(), doc().nodes.n1).toArray())
    expect(stands(0)[0]).toBe(700 - 40)
  })

  it('is one object for every flag: three changed shapes are three flags of the one mesh', () => {
    changedOutside(['n0', 'n1', 'n2'])
    const found: string[] = []
    state().scene.traverse((object) => void found.push(object.type))
    expect(found.filter((type) => type === 'Mesh')).toHaveLength(1)
    expect(count()).toBe(3)
    expect(said().map((flag) => flag.shape)).toEqual(flagsOf(doc().id).map((flag) => flag.changed.id))
  })

  it('is drawn sixty times at the most: of seventy changed shapes the first sixty, and the sixty-first once the person takes one', () => {
    act(() => useDoc.getState().setDocument(diagram(70)))
    changedOutside(Object.keys(doc().nodes))
    const order = flagsOf(doc().id).map((flag) => flag.changed.id)
    expect(order).toHaveLength(70)
    expect(count()).toBe(MOST_FLAGS)
    expect(said().map((flag) => flag.shape)).toEqual(order.slice(0, MOST_FLAGS))
    act(() => useUI.getState().select({ nodeIds: [order[0]], edgeIds: [] }))
    frame()
    expect(count()).toBe(MOST_FLAGS)
    expect(said().map((flag) => flag.shape)).toEqual(order.slice(1, MOST_FLAGS + 1))
  })

  it('is drawn over the start and end flags, whatever stands in front of its shape, and takes no press', () => {
    changedOutside(['n1'])
    const mesh = flags()!
    expect(mesh.renderOrder).toBe(CHANGE_FLAG_ORDER)
    expect((mesh.material as THREE.ShaderMaterial).depthTest).toBe(false)
    const raycaster = new THREE.Raycaster(new THREE.Vector3(260, 500, -40), new THREE.Vector3(0, -1, 0))
    expect(raycaster.intersectObject(mesh)).toEqual([])
  })
})

/** A box that lies on the first place of the flag of the shape n0 (its room there is 352 to 392 across, 214 to 262 down) and on no other of its places. */
const ON_FIRST: Box = { x: 350, y: 230, width: 60, height: 14 }

describe('the place a flag takes on the stage', () => {
  it('is its first place, and the one object says so, where nothing stands in the way', () => {
    changedOutside(['n0'])
    expect(said()[0].place).toBe('north')
    expect(stands(0).slice(0, 3)).toEqual(flagFoot(doc(), doc().nodes.n0).toArray())
  })

  it.each([
    ['a readable name', 'names'],
    ['the sign of a breakpoint', 'breaks'],
    ['a start or an end flag', 'starts'],
  ] as const)('is the next one where %s stands on the first: the flag is pinned to the south-east corner and its room meets it nowhere', (_what, book) => {
    changedOutside(['n0'])
    standsThere(book, [ON_FIRST])
    const [flag] = said()
    expect(flag.place).toBe('south-east')
    expect(stands(0).slice(0, 3)).toEqual(flagFeet(doc(), doc().nodes.n0)[1].toArray())
    expect(flag.box).toEqual(flagRoom(seenAt(flagFeet(doc(), doc().nodes.n0)[1])))
    expect(meet(flag.box!, ON_FIRST)).toBe(false)
  })

  it('keeps clear of the count of changes, read from the page once a drawing and laid onto the stage from the corner of the canvas', () => {
    vi.spyOn(state().gl.domElement, 'getBoundingClientRect').mockReturnValue(rect(100, 50, 800, 600))
    countStands(ON_FIRST.x + 100, ON_FIRST.y + 50, ON_FIRST.width, ON_FIRST.height)
    const asked = vi.spyOn(document, 'querySelector')
    changedOutside(['n0', 'n1'])
    expect(said().map((flag) => flag.place)).toEqual(['south-east', 'north'])
    expect(meet(said()[0].box!, ON_FIRST)).toBe(false)
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('reads nothing of the page in a drawing with no flag', () => {
    countStands(0, 0, 100, 20)
    const asked = vi.spyOn(document, 'querySelector')
    frame()
    expect(asked).not.toHaveBeenCalled()
  })

  it('gives way to a flag that is placed before it: of two shapes whose first places meet, the second takes its next place', () => {
    act(() => useDoc.setState({ doc: { ...doc(), nodes: { ...doc().nodes, n1: { ...doc().nodes.n1, position: { x: 20, z: 0 } } } } }))
    changedOutside(['n0', 'n1'])
    const [first, second] = said()
    expect([first.place, second.place]).toEqual(['north', 'south-east'])
    expect(meet(first.box!, second.box!)).toBe(false)
  })

  it('is asked anew at every drawing: the same drawing twice has the same places, and a flag is back at its first place as soon as that is free', () => {
    changedOutside(['n0'])
    standsThere('names', [ON_FIRST])
    frame()
    expect(said()[0].place).toBe('south-east')
    standsThere('names', [])
    expect(said()[0].place).toBe('north')
  })

  it('is kept while the view moves, whatever comes to stand there, and one drawing is asked when the view has come to rest', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      changedOutside(['n0'])
      clock += STOP_BEAT_MS
      frame()
      state().camera.position.x += 1
      state().camera.updateMatrixWorld()
      standsThere('names', [{ x: 0, y: 0, width: 800, height: 280 }])
      expect(said()[0].place).toBe('north')
      vi.mocked(invalidate).mockClear()
      vi.advanceTimersByTime(HOLD_MS)
      expect(invalidate).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(invalidate).toHaveBeenCalledTimes(1)
      clock += HOLD_MS + 1
      frame()
      expect(said()[0].place).toBe('south-east')
      vi.mocked(invalidate).mockClear()
      vi.advanceTimersByTime(HOLD_MS * 2)
      expect(invalidate).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not beat again as it takes another place', () => {
    changedOutside(['n0'])
    clock += STOP_BEAT_MS
    frame()
    act(() => setTextBoxes('names', [ON_FIRST]))
    vi.mocked(invalidate).mockClear()
    frame()
    expect(said()[0].place).toBe('south-east')
    expect(stands(0)[3]).toBe(1)
    expect(invalidate).not.toHaveBeenCalled()
  })
})

describe('a flag goes by the rule of the page', () => {
  it('when the person selects its shape: the next drawing has no flag, and a drawing is asked', () => {
    changedOutside(['n1', 'n2'])
    vi.mocked(invalidate).mockClear()
    act(() => useUI.getState().select({ nodeIds: ['n1'], edgeIds: [] }))
    frame()
    expect(said().map((flag) => flag.shape)).toEqual(['n2'])
    expect(invalidate).toHaveBeenCalled()
  })

  it('and stays on a shape that a program selects', () => {
    changedOutside(['n1'])
    const over = programBegins()
    act(() => useUI.getState().select({ nodeIds: ['n1'], edgeIds: [] }))
    over()
    frame()
    expect(said().map((flag) => flag.shape)).toEqual(['n1'])
  })

  it('when the flags are cleared: nothing of the flags is left in the scene, and a drawing is asked', () => {
    changedOutside(['n0', 'n1', 'n2'])
    vi.mocked(invalidate).mockClear()
    act(() => void clearFlags(doc().id))
    frame()
    expect(state().scene.children).toHaveLength(0)
    expect(invalidate).toHaveBeenCalled()
  })

  it('when its shape is removed', () => {
    changedOutside(['n1', 'n2'])
    act(() => useDoc.getState().removeNodes(['n1']))
    frame()
    expect(said().map((flag) => flag.shape)).toEqual(['n2'])
  })
})

describe('where a flag is not drawn', () => {
  it('is in no picture and no film: the object leaves the scene while one is made, and comes back', () => {
    changedOutside(['n1'])
    act(() => useUI.setState({ exporting: true }))
    frame()
    expect(flags()).toBeUndefined()
    act(() => useUI.setState({ exporting: false }))
    frame()
    expect(count()).toBe(1)
  })

  it('is on no shape of another drawing: each drawing has flags of its own', () => {
    changedOutside(['n1'])
    act(() => useDoc.getState().setDocument(diagram()))
    frame()
    expect(state().scene.children).toHaveLength(0)
  })
})

describe('the beat of a flag as it comes', () => {
  it('grows once about its foot by the wall clock, then stands and asks no further drawing', () => {
    changedOutside(['n1'])
    expect(stands(0)[3]).toBe(1)
    clock += STOP_BEAT_MS / 2
    vi.mocked(invalidate).mockClear()
    frame()
    expect(stands(0)[3]).toBeCloseTo(1 + BEAT_GROWS, 5)
    expect(invalidate).toHaveBeenCalled()
    clock += STOP_BEAT_MS
    vi.mocked(invalidate).mockClear()
    frame()
    expect(stands(0)[3]).toBe(1)
    expect(invalidate).not.toHaveBeenCalled()
    frame()
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('is none where less motion is asked: the flag stands at once, in one drawing', () => {
    motion.less = true
    const before = doc()
    const now = renamed(before, ['n1'])
    act(() => {
      noteOutsideChange(before, now, OUTSIDE)
      useDoc.setState({ doc: now })
    })
    vi.mocked(invalidate).mockClear()
    frame()
    expect(count()).toBe(1)
    expect(stands(0)[3]).toBe(1)
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('beats for a flag that comes later, and not again for one that stands', () => {
    changedOutside(['n1'])
    clock += STOP_BEAT_MS * 2
    frame()
    changedOutside(['n2'])
    clock += STOP_BEAT_MS / 2
    frame()
    const grown = Object.fromEntries(said().map((flag, at) => [flag.shape, stands(at)[3]]))
    expect(grown.n1).toBe(1)
    expect(grown.n2).toBeCloseTo(1 + BEAT_GROWS, 5)
  })
})

describe('the picture of the flags', () => {
  it('is painted once for every flag, and again when the graphics have come back', () => {
    changedOutside(['n0', 'n1', 'n2'])
    frame()
    expect(paintings).toBe(1)
    act(() => noteGraphicsRestored())
    frame()
    expect(paintings).toBe(2)
  })
})
