// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { slideLightNow } from '../factory/slideLight'
import { stationLook } from '../factory/stage'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, CameraPose, Vec3 } from '../model/types'
import { bridge } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { registerAllCommands } from './defs'
import { resetApp } from './defs/testkit'
import type { FakeCamera } from './defs/testkit'
import { beginSlides, endSlides, registerSlides, slidesNow } from './slides'
import type { Slides } from './slides'

/*
 * What stands out on a slide of Basic is laid when the camera has arrived on the saved view in hand, and taken
 * off again (./slides.ts). The stores are the app's own; the camera writes down where it was sent, and the stage
 * is a stand-in of 1280 by 720 that draws a flat view as the last pose asks: one pixel for each unit at zoom 1.
 *
 * The drawing: the well, the mill, the kiln and the shed in a row, 300 apart, each joined to the next; the mill
 * and the kiln stand in the yard.
 */

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

const STAGE = { width: 1280, height: 720, left: 40, top: 30 }

/** The stand-in stage: which camera it draws by, how often it was asked where it lies (once a reading), and the frames asked of it. */
const stage = vi.hoisted(() => ({ camera: null as { calls: Array<[string, ...unknown[]]> } | null, readings: 0, corners: 0, frames: 0 }))

vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  stageOnPage: () => {
    stage.readings++
    return { width: STAGE.width, height: STAGE.height, toPage: (x: number, y: number) => ({ x: STAGE.left + x, y: STAGE.top + y }) }
  },
  worldToScreen: (point: Vec3) => {
    stage.corners++
    const sent = stage.camera?.calls.filter(([name]) => name === 'setPose').at(-1)
    if (!sent) return null
    const { target, zoom } = sent[1] as CameraPose
    return { x: STAGE.left + STAGE.width / 2 + (point.x - target[0]) * zoom, y: STAGE.top + STAGE.height / 2 + (point.z - target[2]) * zoom, behind: false }
  },
}))

const SCREEN_ANSWERED = Promise.resolve()
const SIZE = { width: 100, depth: 60, height: 20 }

function yardDrawing(): ArchDocument {
  const doc = createDocument('The yard')
  doc.layers = [createLayer('Ground', 0, 'ground')]
  doc.groundLayerId = 'ground'
  const nodes = [
    createNode({ id: 'yard', layerId: 'ground', kind: 'zone', x: 450, z: 0, label: 'Yard', size: { width: 500, depth: 300 } }),
    ...['well', 'mill', 'kiln', 'shed'].map((id, at) => createNode({ id, layerId: 'ground', kind: 'box', x: at * 300, z: 0, label: id, size: SIZE })),
  ]
  for (const node of nodes) doc.nodes[node.id] = node
  for (const [source, target] of [['well', 'mill'], ['mill', 'kiln'], ['kiln', 'shed']]) {
    const edge = createEdge({ id: `${source}-${target}`, source, target })
    doc.edges[edge.id] = edge
  }
  return doc
}

const flat = (x: number, zoom: number): CameraPose => ({ position: [x, 500, 0], target: [x, 0, 0], projection: 'orthographic', zoom })
/** Three slides: the whole row; the yard, whose frame leaves the well and the shed outside; the shed, whose frame cuts the kiln and the yard. */
const ALL = flat(450, 1)
const YARD = flat(450, 2)
const SHED = flat(900, 2)

let camera: FakeCamera

const trips = () => camera.calls.filter(([name]) => name === 'setPose').length
const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 60))
/** Waits until the stage has been read so many times in all: it is read once at each arrival of the camera. */
const arrivedAt = (readings: number) => vi.waitFor(() => expect(stage.readings).toBe(readings), { timeout: 3000 })
const save = (name: string, pose: CameraPose) => useDoc.getState().saveView(name, pose)
const standsOut = () => {
  const light = slideLightNow()
  return light && { nodes: [...light.nodes].sort(), edges: [...light.edges].sort() }
}
const OF_YARD = { nodes: ['kiln', 'mill', 'yard'], edges: ['mill-kiln'] }
const OF_SHED = { nodes: ['shed'], edges: [] }

/** Presents the three slides and waits for the camera on the first. */
async function present(): Promise<void> {
  save('All of it', ALL)
  save('The yard', YARD)
  save('The shed', SHED)
  useUI.setState({ presenting: true })
  Object.assign(stage, { readings: 0, corners: 0, frames: 0 })
  beginSlides(SCREEN_ANSWERED)
  // The first trip is made once the stage has stood still at its size for some frames.
  await vi.waitFor(() => expect(trips()).toBe(1), { timeout: 3000 })
  await settled()
}

async function next(): Promise<void> {
  slidesNow().next()
  await settled()
}

beforeAll(() => registerAllCommands())

beforeEach(() => {
  camera = resetApp(yardDrawing())
  stage.camera = camera
  // A scene with a canvas stands: its size and a frame are all that is asked of the scene itself.
  const scene = { gl: {}, size: { width: STAGE.width, height: STAGE.height }, invalidate: () => void stage.frames++ }
  bridge.store = { getState: () => scene, subscribe: () => () => undefined } as unknown as typeof bridge.store
  useUI.setState({ appMode: 'basic', roomLight: true })
})
afterEach(async () => {
  endSlides()
  useUI.setState({ presenting: false, appMode: 'factory', roomLight: true })
  await settled()
  bridge.store = null
})

it('reads nothing where no scene with a canvas stands', async () => {
  bridge.store = null
  await present()
  await next()
  expect(stage.readings).toBe(0)
  expect(standsOut()).toBeNull()
})

describe('what stands out on a slide of Basic', () => {
  it('is nothing on a view that shows every shape whole, and the shapes that the next view shows whole when the camera has arrived there', async () => {
    await present()
    expect(standsOut()).toBeNull()
    expect(stage.readings).toBe(1)
    const frames = stage.frames
    await next()
    expect(standsOut()).toEqual(OF_YARD)
    expect(stage.frames).toBeGreaterThan(frames)
  })

  it('is read once at an arrival, and not again by 500 looks at the stage', async () => {
    await present()
    await next()
    expect(stage.readings).toBe(2)
    const { corners } = stage
    for (let look = 0; look < 100; look++) for (const id of ['well', 'mill', 'kiln', 'shed', 'yard']) stationLook(id)
    expect(stage.readings).toBe(2)
    expect(stage.corners).toBe(corners)
    expect(stationLook('well').emphasis).toBe(0.7)
    expect(stationLook('mill').emphasis).toBe(1)
  })

  it('is nothing while the camera is on its way, and the set of the slide it arrives on', async () => {
    await present()
    await arrivedAt(1)
    await next()
    await arrivedAt(2)
    let arrive = () => {}
    camera.setPose = (...asked) => {
      camera.calls.push(['setPose', ...asked])
      return new Promise<void>((resolve) => {
        arrive = resolve
      })
    }
    await next()
    expect(slidesNow().name).toBe('The shed')
    expect(standsOut()).toBeNull()
    expect(stage.readings).toBe(2)
    arrive()
    await arrivedAt(3)
    expect(standsOut()).toEqual(OF_SHED)
  })

  it('is read at once for a view that is saved before the room: the camera stands on it', async () => {
    await present()
    await next()
    const before = trips()
    save('Mine', SHED)
    expect(slidesNow().name).toBe('Mine')
    expect(standsOut()).toEqual(OF_YARD)
    expect(stage.readings).toBe(3)
    await settled()
    expect(trips()).toBe(before)
  })

  it('is nothing with the tick off, and the set of the slide in hand again with it on, with no new trip and no new reading', async () => {
    await present()
    await next()
    const before = { trips: trips(), readings: stage.readings }
    // A stage at rest draws the change: each turn of the tick asks the scene for a frame.
    const frames = stage.frames
    useUI.getState().setRoomLight(false)
    expect(standsOut()).toBeNull()
    expect(stage.frames).toBe(frames + 1)
    useUI.getState().setRoomLight(true)
    expect(standsOut()).toEqual(OF_YARD)
    expect(stage.frames).toBe(frames + 2)
    await settled()
    expect({ trips: trips(), readings: stage.readings }).toEqual(before)
  })

  it('is nothing once presenting has ended', async () => {
    await present()
    await next()
    endSlides()
    useUI.setState({ presenting: true })
    expect(standsOut()).toBeNull()
  })

  it('is nothing once another drawing is on the stage', async () => {
    await present()
    await next()
    useDoc.getState().setDocument(yardDrawing())
    expect(standsOut()).toBeNull()
  })

  it('is nothing when the view in hand is gone, until the camera has arrived on its neighbour', async () => {
    await present()
    await next()
    await next()
    expect(standsOut()).toEqual(OF_SHED)
    const { doc } = useDoc.getState()
    useDoc.getState().removeView(doc.views[2].id)
    expect(standsOut()).toBeNull()
    await settled()
    expect(slidesNow().name).toBe('The yard')
    expect(standsOut()).toEqual(OF_YARD)
  })

  it('is nothing in a walk of phases: its slides are not saved views', async () => {
    let walks = true
    const phase: Slides = { word: 'phase', count: 2, at: 1, canGoBack: false, empty: false, canGoOn: true, next: () => true, back: () => undefined, first: () => undefined, to: () => true }
    registerSlides(() => walks, { begin: () => undefined, now: () => phase })
    useUI.setState({ presenting: true })
    beginSlides(SCREEN_ANSWERED)
    save('Saved on the walk', YARD)
    await settled()
    expect(standsOut()).toBeNull()
    walks = false
  })
})
