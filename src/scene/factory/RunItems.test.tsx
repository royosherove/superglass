// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../../factory'
import type { RestingItem, RunFrame, StationNow } from '../../factory/engine'
import { createDocument, createNode } from '../../model/defaults'
import * as phases from '../../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixtureMoved } from '../../model/phasesFixture'
import type { ID, RunSpan } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { hold } from '../stage/testing/laterPlace'
import * as itemBuffers from './itemBuffers'
import type { ItemHit } from './itemMeshes'
import { RunItems } from './RunItems'

/**
 * The tile that stands for the work inside a shape, under a pointer: the real component in a react-three-fiber
 * scene with no graphics card behind it. The picture and the record are handed in, the meshes say which tile
 * the pointer is on, and a press that is taken is a click at once; what is checked is what a click on that tile
 * does and what its card says the click will do. How the tiles are drawn is `itemBuffers.test.ts`.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const DOOR = 'door'

/** What the stand-ins hand the component: the picture, the record's spans by piece, the tile under the pointer, and what the card was painted with last. */
const stand = vi.hoisted(() => ({
  picture: null as unknown,
  spans: new Map<number, unknown[]>(),
  hit: null as unknown,
  card: null as { title: string; text: string } | null,
}))

vi.mock('../../factory', async (original) => ({
  ...(await original<typeof import('../../factory')>()),
  stagePicture: () => stand.picture,
  runReader: () => ({ caseOf: (piece: number) => ({ items: [], spans: stand.spans.get(piece) ?? [] }) }),
  stageScope: () => '',
}))

vi.mock('./itemMeshes', async () => {
  const { Mesh } = await import('three')
  return {
    createItemMeshes: () => ({
      mesh: new Mesh(),
      atlas: { begin: () => {}, repaint: () => {} },
      buffersFor: () => ({}),
      show: () => {},
      setRing: () => {},
      itemAt: () => null,
      hit: () => stand.hit,
      setShapesOf: () => {},
      placeOf: () => false,
      placeOfHit: () => true,
      boxesOf: () => [],
      dispose: () => {},
    }),
  }
})

vi.mock('./itemBuffers', async (original) => ({
  ...(await original<typeof import('./itemBuffers')>()),
  writeItems: () => ({ sprites: 0, faint: 0, unseen: 0 }),
}))

vi.mock('./plate', async (original) => {
  const { Object3D, Vector2, Vector3 } = await import('three')
  const uniform = <T,>(value: T): { value: T } => ({ value })
  return {
    ...(await original<typeof import('./plate')>()),
    createPlate: () => ({
      mesh: new Object3D(),
      uniforms: { anchor: uniform(new Vector3()), align: uniform(new Vector2()), shiftWorld: uniform(new Vector2()), shiftPixels: uniform(new Vector2()) },
      hide: () => {},
      show: () => {},
      forget: () => {},
      dispose: () => {},
    }),
    loadPlateFonts: () => Promise.resolve(),
  }
})

vi.mock('./platePaint', async (original) => ({
  ...(await original<typeof import('./platePaint')>()),
  paintCallout: (_plate: unknown, words: { title: string; text: string }) => {
    stand.card = { title: words.title, text: words.text }
  },
}))

vi.mock('../interaction', async (original) => {
  const real = await original<typeof import('../interaction')>()
  return {
    ...real,
    interaction: {
      ...real.interaction,
      setWorkProbe: () => {},
      takePress: (_event: unknown, onClick?: () => void) => {
        onClick?.()
        return true
      },
    },
  }
})

const STAGE = { width: 800, height: 600 }

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
const follow = vi.fn()

/** One piece of work in the diagram inside the shape: when it went in, and since when it has stood where it stands in there. */
interface Inside {
  piece: number
  wentIn: number
  since: number
}

/** The picture of a moment at which these pieces are inside that shape, in the order the picture lists them, and the record of each one's stay. */
function inside(pieces: readonly Inside[], shape: ID = DOOR): void {
  const station: StationNow = { waiting: 0, working: pieces.length, held: 0, inside: pieces.length, load: 0, state: 'busy', oldest: 0, finished: 0, last: null, stirred: null }
  const resting: RestingItem[] = pieces.map(({ piece, since }, slot) => ({ item: piece * 10, case: piece, kind: 'task', nodeId: shape, doing: 'working', slot, since, call: false, count: 1, lap: 1, followed: false }))
  const picture: RunFrame = { time: 100, moving: [], resting, stations: new Map([[shape, station]]), links: new Map(), counts: { started: pieces.length, done: 0, failed: 0, dropped: 0, inside: pieces.length, cost: 0, tokens: 0 } }
  stand.picture = picture
  stand.spans.clear()
  for (const { piece, wentIn } of pieces) {
    const stay: RunSpan = { id: piece, item: piece * 10, case: piece, kind: 'work', at: shape, start: wentIn, end: 500 }
    stand.spans.set(piece, [stay])
  }
}

type Handlers = Record<'onPointerDown' | 'onPointerMove', (event: unknown) => void>

/** The handlers of the tiles' mesh, as the scene has them. */
function tiles(): Handlers {
  let found: Handlers | undefined
  store.getState().scene.traverse((object) => {
    const handlers = (object as unknown as { __r3f?: { handlers?: Partial<Handlers> } }).__r3f?.handlers
    if (handlers?.onPointerDown) found = handlers as Handlers
  })
  if (!found) throw new Error('the tiles are not on the stage')
  return found
}

function frame(): void {
  act(() => {
    time += 1 / 60
    store.getState().advance(time)
  })
}

/** A real pointer comes to the tile that stands for the work inside the shape, and its card is drawn. */
function pointAtTheTile(): void {
  const doorway: ItemHit = { item: -1, case: -1, doorway: DOOR }
  stand.hit = doorway
  act(() => tiles().onPointerMove({ stopPropagation: () => {} }))
  frame()
}

function click(): void {
  act(() => tiles().onPointerDown({ stopPropagation: () => {} }))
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

describe('the tile that stands for the work inside a shape', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    time = 0
    stand.card = null
    follow.mockClear()
    const doc = createDocument('inside')
    doc.nodes[DOOR] = createNode({ id: DOOR, x: 0, z: 0, layerId: doc.layers[0].id, label: 'Chief of staff' })
    useDoc.getState().setDocument(doc)
    useUI.setState({ appMode: 'factory', factoryView: 'simulate', selection: { nodeIds: [], edgeIds: [] }, exporting: false })
    useRun.setState({ follow })
    root = createRoot(document.createElement('canvas'))
    void root.configure(CONFIGURATION())
    act(() => {
      store = root.render(<RunItems />)
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    stand.picture = null
    stand.hit = null
    globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
  })

  it('a click takes the one piece of work inside in hand, and selects the shape as a click on the shape would', () => {
    inside([{ piece: 3, wentIn: 40, since: 60 }])
    pointAtTheTile()
    click()
    expect(follow.mock.calls).toEqual([[3]])
    expect(useUI.getState().selection.nodeIds).toEqual([DOOR])
  })

  it('with several inside a click takes the one that went in first, wherever each stands in there now', () => {
    // The picture lists first the one that has stood longest where it stands; the other went into the shape before it.
    inside([
      { piece: 7, wentIn: 40, since: 60 },
      { piece: 4, wentIn: 20, since: 90 },
    ])
    pointAtTheTile()
    click()
    expect(follow.mock.calls).toEqual([[4]])
    expect(useUI.getState().selection.nodeIds).toEqual([DOOR])
  })

  it('its card says what a click does: with one piece inside, and with several', () => {
    inside([{ piece: 3, wentIn: 40, since: 60 }])
    pointAtTheTile()
    expect(stand.card).toEqual({ title: '1 piece of work inside', text: 'It is in the diagram inside Chief of staff. Click to follow it.' })
    inside([
      { piece: 7, wentIn: 40, since: 60 },
      { piece: 4, wentIn: 20, since: 90 },
    ])
    // The card's words are read from the record again after a quarter of a second.
    for (let i = 0; i < 20; i++) frame()
    expect(stand.card).toEqual({ title: '2 pieces of work inside', text: 'They are in the diagram inside Chief of staff. Click to follow the one that went in first.' })
  })

  it('under a phase from which on a shape stands in another place the work is laid out by the shapes as drawn, and no shape is laid anew for a frame', () => {
    const written = vi.spyOn(itemBuffers, 'writeItems')
    const laidAnew = vi.spyOn(phases, 'withShapesAsOf')
    act(() => {
      useDoc.getState().setDocument(phasesFixtureMoved())
      hold(FIXTURE_PHASES.pilot)
    })
    inside([{ piece: 3, wentIn: 40, since: 60 }], FIXTURE_MOVED.shape)
    frame()
    const drawn = written.mock.calls.at(-1)?.[1].doc
    expect(drawn?.nodes[FIXTURE_MOVED.shape].position).toMatchObject(FIXTURE_MOVED.later[0].position)
    written.mockClear()
    laidAnew.mockClear()
    for (let i = 0; i < 10; i++) frame()
    expect(written.mock.calls.length).toBeGreaterThan(0)
    expect(written.mock.calls.every(([, scene]) => scene.doc === drawn)).toBe(true)
    expect(laidAnew).not.toHaveBeenCalled()
    hold(null)
  })
})
