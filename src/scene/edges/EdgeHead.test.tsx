// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nodeFootprint, pointInOutline } from '../../geometry/outline'
import type { MeasuredPath } from '../../geometry/path'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { EdgeHead, leastLengthSeen } from './EdgeHead'
import { layoutEdge } from './layout'
import { FADED_ORDER, laidOrder } from './fade'
import type { EdgeFade } from './fade'
import type { HeadPlacement } from './layout'
import { arrowSize, MIN_HEAD_PX, MIN_LINE_PX, OPEN_HEAD_PX } from './look'
import { worldPerPixel } from './screen'

/**
 * The end of a connector as the scene has it on a frame, with no graphics card behind it: which solid an end is
 * drawn with, where it stands and how large it is on the screen. A bar is a box across the line whose far face
 * lies against the shape; an arrowhead and a dot are what they were.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

const state = (): RootState => store.getState()

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/** The flat view's eye: straight down, a pixel of the screen is `1 / zoom` units of the drawing. */
function zoomTo(zoom: number): void {
  const camera = state().camera
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  frame()
}

const WIDTH = 2.5
const AT = { x: 200, y: 12, z: 0 }
const BAR: HeadPlacement = { kind: 'bar', at: AT, direction: { x: 1, y: 0, z: 0 }, length: WIDTH, width: arrowSize(WIDTH).width, thickness: WIDTH }
const ARROW: HeadPlacement = { kind: 'arrow', at: AT, direction: { x: 1, y: 0, z: 0 }, length: arrowSize(WIDTH).length, width: arrowSize(WIDTH).width, thickness: arrowSize(WIDTH).thickness }
const DOT: HeadPlacement = { kind: 'dot', at: { x: 196, y: 12, z: 0 }, direction: { x: 1, y: 0, z: 0 }, length: 8, width: 8, thickness: 8 }

const PLAIN: EdgeFade = { layers: { source: 'l', target: 'l' }, opacity: 1 }

function mount(head: HeadPlacement, leastSeenPx?: number, fade: EdgeFade = PLAIN, path?: MeasuredPath): void {
  act(() => {
    store = root.render(
      <EdgeHead
        head={head}
        color="#f5f7fb"
        depthBias={-1}
        fade={fade}
        glow={() => 0}
        glowColor={null}
        tint={() => null}
        leastSeenPx={leastSeenPx}
        path={path}
      />,
    )
  })
  frame()
}

function drawn(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const found: Array<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>> = []
  state().scene.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) found.push(object as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>)
  })
  expect(found).toHaveLength(1)
  return found[0]
}

/** The corners of what is drawn, in the drawing's own units. */
function box(): THREE.Box3 {
  const mesh = drawn()
  mesh.updateMatrixWorld(true)
  mesh.geometry.computeBoundingBox()
  return mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld)
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  root = createRoot(document.createElement('canvas'))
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
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
})

afterEach(() => {
  act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('a bar as an end, on the stage', () => {
  it('is a box across the line whose far face lies against the shape', () => {
    mount(BAR)
    expect(drawn().geometry.type).toBe('BoxGeometry')
    const { min, max } = box()
    // Along the line: from the outline back by the line's own width, and not a hair past the outline.
    expect(max.x).toBeCloseTo(200, 6)
    expect(min.x).toBeCloseTo(200 - WIDTH, 6)
    // Across the line, on the layer: an arrowhead's width, half to either side of the line.
    expect(max.z).toBeCloseTo(arrowSize(WIDTH).width / 2, 6)
    expect(min.z).toBeCloseTo(-arrowSize(WIDTH).width / 2, 6)
    // Up and down: the line's own thickness, about the line.
    expect(max.y).toBeCloseTo(12 + WIDTH / 2, 6)
    expect(min.y).toBeCloseTo(12 - WIDTH / 2, 6)
  })

  it('is turned with the end it stands at: across a line that runs north it lies east to west', () => {
    mount({ ...BAR, at: { x: 0, y: 12, z: -80 }, direction: { x: 0, y: 0, z: -1 } })
    const { min, max } = box()
    expect(min.z).toBeCloseTo(-80, 6)
    expect(max.z).toBeCloseTo(-80 + WIDTH, 6)
    expect(max.x - min.x).toBeCloseTo(arrowSize(WIDTH).width, 6)
  })

  it('is its own size while that is five pixels across or more', () => {
    mount(BAR)
    for (const zoom of [1, 0.5, 4]) {
      zoomTo(zoom)
      const { x, y, z } = drawn().scale
      expect([x, y, z], `${zoom}`).toEqual([arrowSize(WIDTH).width, WIDTH, WIDTH])
    }
  })

  it('never spans fewer than five pixels across, is never thinner than a line is drawn, and stays against the shape', () => {
    mount(BAR)
    for (const zoom of [0.2, 0.1, 0.02]) {
      zoomTo(zoom)
      const pixel = 1 / zoom
      const { min, max } = box()
      expect((max.z - min.z) / pixel, `${zoom}`).toBeCloseTo(MIN_HEAD_PX, 6)
      expect((max.x - min.x) / pixel, `${zoom}`).toBeGreaterThanOrEqual(MIN_LINE_PX - 1e-9)
      expect((max.x - min.x) / pixel, `${zoom}`).toBeLessThan(MIN_HEAD_PX / 2)
      // It grows back along its line: the face against the shape stays where the shape is.
      expect(max.x, `${zoom}`).toBeCloseTo(200, 6)
    }
  })

  it('leaves an arrowhead what it was: a cone measured from its tip back, five pixels long at the least', () => {
    mount(ARROW)
    expect(drawn().geometry.type).toBe('ConeGeometry')
    expect(drawn().scale.toArray()).toEqual([ARROW.width, ARROW.length, ARROW.thickness])
    zoomTo(0.1)
    expect(drawn().scale.y / 10).toBeCloseTo(MIN_HEAD_PX, 6)
    expect(drawn().scale.x / drawn().scale.y).toBeCloseTo(ARROW.width / ARROW.length, 9)
  })

  it('leaves a dot what it was: a ball about its own middle', () => {
    mount(DOT)
    expect(drawn().geometry.type).toBe('SphereGeometry')
    expect(drawn().scale.toArray()).toEqual([8, 8, 8])
    const { min, max } = box()
    expect([min.x, max.x].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([192, 200])
  })
})

describe('a head whose connector has stepped back', () => {
  const back: EdgeFade = { ...PLAIN, emphasis: () => 0.25 }

  it('is laid down once in the turn of its depth: after every head that is blended by itself, before every line', () => {
    mount(ARROW, undefined, back)
    expect(drawn().material.stencilWrite).toBe(true)
    expect(drawn().renderOrder).toBe(laidOrder(FADED_ORDER.head, -1, true))
    expect(drawn().renderOrder).toBeGreaterThan(FADED_ORDER.head)
    expect(drawn().renderOrder).toBeLessThan(FADED_ORDER.line)
  })

  it.each<[string, Partial<EdgeFade>]>([
    ['the style of its connector draws it under its full strength', { faintByStyle: true }],
    ['it stands at an end in flight', { presence: () => 0.5 }],
  ])('is blended by itself, at the turn of every see-through head, where %s', (_why, faint) => {
    mount(ARROW, undefined, { ...back, ...faint })
    expect(drawn().material.transparent).toBe(true)
    expect(drawn().material.stencilWrite).toBe(false)
    expect(drawn().renderOrder).toBe(FADED_ORDER.head)
  })
})

describe('an arrowhead whose two strokes a hand draws as pieces of its line', () => {
  const OPEN: HeadPlacement = { ...ARROW, byHand: true }

  it('is not drawn while it is seven pixels long or longer on the screen: its strokes say it', () => {
    mount(OPEN)
    expect(drawn().visible).toBe(false)
    zoomTo((OPEN_HEAD_PX + 0.01) / OPEN.length)
    expect(drawn().visible).toBe(false)
  })

  it('is the solid head of every other line where its strokes would be shorter: the cone from its tip back, five pixels long at the least', () => {
    mount(OPEN)
    zoomTo((OPEN_HEAD_PX - 0.01) / OPEN.length)
    expect(drawn().visible).toBe(true)
    expect(drawn().geometry.type).toBe('ConeGeometry')
    expect(drawn().scale.toArray()).toEqual([OPEN.width, OPEN.length, OPEN.thickness])
    zoomTo(0.1)
    expect(drawn().visible).toBe(true)
    expect(drawn().scale.y / 10).toBeCloseTo(MIN_HEAD_PX, 6)
    zoomTo(1)
    expect(drawn().visible).toBe(false)
  })

  it('leaves the head of a line that is not by hand drawn at every size', () => {
    mount(ARROW)
    expect(drawn().visible).toBe(true)
  })
})

describe('a head that is told how long it must be seen (one in flight, where its line goes out)', () => {
  /** An arrowhead on a riser, pointing down. */
  const UPRIGHT: HeadPlacement = { ...ARROW, at: { x: 0, y: 100, z: 0 }, direction: { x: 0, y: -1, z: 0 }, inFlight: true }
  const TOLD = 9

  /** The eye of the 3D view, looking at the head from `rise` above it and `back` behind it. */
  function lookFrom(rise: number, back: number, zoom: number): void {
    const camera = state().camera
    camera.position.set(0, 100 + rise, back)
    camera.lookAt(0, 100, 0)
    camera.updateMatrixWorld()
    zoomTo(zoom)
  }

  /** How long the head is on the screen, in pixels: its tip and the middle of its base through the camera. */
  function seen(): number {
    const mesh = drawn()
    mesh.updateMatrixWorld(true)
    const { camera, size } = state()
    const tip = new THREE.Vector3(0, 0, 0).applyMatrix4(mesh.matrixWorld).project(camera)
    const base = new THREE.Vector3(0, -1, 0).applyMatrix4(mesh.matrixWorld).project(camera)
    return Math.hypot(((tip.x - base.x) * size.width) / 2, ((tip.y - base.y) * size.height) / 2)
  }

  it('is seen that long though it points partly at the camera: an upright arrowhead from 37 degrees above', () => {
    mount(UPRIGHT, TOLD)
    lookFrom(300, 400, 0.1)
    expect(seen()).toBeCloseTo(TOLD, 6)
    // Longer in the drawing than a head that lies square to the line of sight: by one over the cosine.
    expect(drawn().scale.y / 10).toBeCloseTo(TOLD / 0.8, 6)
    expect(drawn().scale.x / drawn().scale.y).toBeCloseTo(ARROW.width / ARROW.length, 9)
  })

  it('is lengthened three times at the most: one that points at the camera does not become a spear', () => {
    mount(UPRIGHT, TOLD)
    zoomTo(0.1)
    expect(drawn().scale.y / 10).toBeCloseTo(3 * TOLD, 6)
  })

  it('is that long across the line of sight where it lies square to it, and its own size where that is more', () => {
    mount({ ...ARROW, inFlight: true }, TOLD)
    zoomTo(0.1)
    expect(seen()).toBeCloseTo(TOLD, 6)
    zoomTo(4)
    expect(drawn().scale.toArray()).toEqual([ARROW.width, ARROW.length, ARROW.thickness])
  })

  it('leaves a head that is told nothing what it was: five pixels across the line of sight, however it is seen', () => {
    mount(UPRIGHT)
    lookFrom(300, 400, 0.1)
    expect(drawn().scale.y / 10).toBeCloseTo(MIN_HEAD_PX, 6)
    expect(seen()).toBeCloseTo(MIN_HEAD_PX * 0.8, 6)
  })

  it('keeps a dot and a bar by the same number across the line of sight', () => {
    mount({ ...DOT, inFlight: true }, TOLD)
    zoomTo(0.1)
    expect(drawn().scale.toArray().map((v) => v / 10)).toEqual([TOLD, TOLD, TOLD])
    mount({ ...BAR, inFlight: true }, TOLD)
    zoomTo(0.1)
    expect(drawn().scale.x / 10).toBeCloseTo(TOLD, 6)
  })

  it('answers whoever asks with the length that such a head is drawn at: seen that long, three times at the most, without a lens and with one', () => {
    mount(UPRIGHT, TOLD)
    lookFrom(300, 400, 0.1)
    const { camera, size } = state()
    const asked = () => leastLengthSeen(UPRIGHT.at, UPRIGHT.direction, TOLD, worldPerPixel(camera, size.height, UPRIGHT.at), camera, size)
    expect(asked()).toBe(drawn().scale.y)
    lookFrom(300, 0, 0.1)
    expect(asked()).toBe(drawn().scale.y)
    expect(asked()).toBeCloseTo(3 * TOLD * 10, 6)
    // Under a lens a pixel covers more of the drawing the further away the head stands: it is still seen that long.
    const lens = new THREE.PerspectiveCamera(50, size.width / size.height, 1, 10000)
    for (const [rise, back, most] of [[300, 400, false], [900, 1200, false], [300, 20, true]] as const) {
      lens.position.set(0, 100 + rise, back)
      lens.lookAt(0, 100, 0)
      lens.updateMatrixWorld()
      const pixel = worldPerPixel(lens, size.height, UPRIGHT.at)
      const length = leastLengthSeen(UPRIGHT.at, UPRIGHT.direction, TOLD, pixel, lens, size)
      const tip = new THREE.Vector3(0, 100, 0).project(lens)
      const base = new THREE.Vector3(0, 100 + length, 0).project(lens)
      const seen = Math.hypot(((tip.x - base.x) * size.width) / 2, ((tip.y - base.y) * size.height) / 2)
      if (most) expect(length).toBeCloseTo(3 * TOLD * pixel, 6)
      else expect(Math.abs(seen - TOLD)).toBeLessThan(1)
      expect(length).toBeGreaterThanOrEqual(TOLD * pixel)
    }
  })
})

describe('a bar where its line meets the shape at a slant', () => {
  /** A straight connector from a box low on the left to a diamond: it meets both at a slant. */
  function slanted(): ArchDocument {
    const doc = createDocument('slant')
    const layerId = doc.layers[0].id
    doc.nodes.a = createNode({ id: 'a', kind: 'box', layerId, x: -200, z: 80, size: { width: 160, depth: 80 } })
    doc.nodes.b = createNode({ id: 'b', kind: 'diamond', layerId, x: 40, z: 0, size: { width: 150, depth: 110 } })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', routing: 'straight', style: { arrowStart: 'bar', arrowEnd: 'bar' } })
    return doc
  }

  const headsOf = (doc: ArchDocument) => layoutEdge(getRoutes(doc).get('ab')!, doc.edges.ab.style, { sheets: [], label: null }).heads

  /** The corners of the bar as drawn, on the plan. */
  function footprint(): Array<{ x: number; z: number }> {
    const mesh = drawn()
    mesh.updateMatrixWorld(true)
    return [0, -1].flatMap((back) => [-0.5, 0.5].map((side) => new THREE.Vector3(side, back, 0).applyMatrix4(mesh.matrixWorld))).map(({ x, z }) => ({ x, z }))
  }

  /** How many corners of the drawn bar are inside the diamond (one lying on its outline is not: a hair is taken off). */
  function underTheDiamond(doc: ArchDocument): number {
    const { position } = doc.nodes.b
    const outline = nodeFootprint(doc.nodes.b)
    const back = new THREE.Vector3(0, -1, 0).applyQuaternion(drawn().quaternion).multiplyScalar(0.01)
    return footprint().filter((corner) => pointInOutline(outline, { x: corner.x + back.x - position.x, z: corner.z + back.z - position.z })).length
  }

  it('lies along the outline of the shape it touches, so that none of it is under the shape', () => {
    const doc = slanted()
    act(() => useDoc.getState().setDocument(doc))
    const end = headsOf(doc)[1]
    // The line arrives a good way off square to the diamond's side.
    const long = Math.hypot(75, 55)
    const intoTheSide = { x: 55 / long, z: -75 / long }
    expect(end.direction.x * intoTheSide.x + end.direction.z * intoTheSide.z).toBeLessThan(0.9)
    mount(end)
    const forward = new THREE.Vector3(0, 1, 0).applyQuaternion(drawn().quaternion)
    expect(forward.x).toBeCloseTo(intoTheSide.x, 6)
    expect(forward.y).toBeCloseTo(0, 6)
    expect(forward.z).toBeCloseTo(intoTheSide.z, 6)
    expect(underTheDiamond(doc)).toBe(0)
    // Its far face is still where the line ends, and it is as large as it was.
    expect(drawn().position.toArray()).toEqual([end.at.x, end.at.y, end.at.z])
    expect(drawn().scale.toArray()).toEqual([end.width, end.length, end.thickness])
  })

  it('is square to its line where the document does not know the connector, as the layout laid it', () => {
    const doc = slanted()
    // A connector of this name was never drawn: nothing is remembered of where its bar lay.
    const end: HeadPlacement = { ...headsOf(doc)[1], of: { edge: 'never-drawn', end: 'target' } }
    act(() => useDoc.getState().setDocument(doc))
    mount(end)
    const forward = new THREE.Vector3(0, 1, 0).applyQuaternion(drawn().quaternion)
    expect(forward.x).toBeCloseTo(end.direction.x, 6)
    expect(forward.z).toBeCloseTo(end.direction.z, 6)
    // Which is how a part of it comes to lie under the shape.
    expect(underTheDiamond(doc)).toBeGreaterThan(0)
  })

  it('turns as its shape changes, and fades as it lay once its connector is removed', () => {
    const doc = slanted()
    act(() => useDoc.getState().setDocument(doc))
    const end = headsOf(doc)[1]
    mount(end)
    const lay = drawn().quaternion.clone()
    // The diamond becomes a box: the same point is now on another outline, or on none.
    const boxed: ArchDocument = { ...doc, nodes: { ...doc.nodes, b: { ...doc.nodes.b, kind: 'box' } } }
    act(() => useDoc.getState().setDocument(boxed))
    frame()
    expect(drawn().quaternion.angleTo(lay)).toBeGreaterThan(0.1)
    act(() => useDoc.getState().setDocument(doc))
    frame()
    expect(drawn().quaternion.angleTo(lay)).toBeLessThan(1e-6)
    // Removed: the document no longer has it, and it is drawn a moment longer from the route it had.
    const without: ArchDocument = { ...doc, edges: {} }
    act(() => useDoc.getState().setDocument(without))
    frame()
    expect(drawn().quaternion.angleTo(lay)).toBeLessThan(1e-6)
  })

  it('leaves an arrowhead and a dot facing the way their line arrives', () => {
    const doc = slanted()
    act(() => useDoc.getState().setDocument(doc))
    const arrow = layoutEdge(getRoutes(doc).get('ab')!, { ...doc.edges.ab.style, arrowEnd: 'arrow' }, { sheets: [], label: null }).heads[1]
    mount(arrow)
    const forward = new THREE.Vector3(0, 1, 0).applyQuaternion(drawn().quaternion)
    expect(forward.x).toBeCloseTo(arrow.direction.x, 6)
    expect(forward.z).toBeCloseTo(arrow.direction.z, 6)
  })
})

describe('a bar whose end stands in a dent of its shape', () => {
  /** "Ticket to pull request" with a bar at each end of the connector from Pull request to CI pipeline. */
  function dented(): ArchDocument {
    const doc = loadSample('ticket-to-pull-request')!
    const edge = doc.edges.e_pull_request_to_ci
    return { ...doc, edges: { ...doc.edges, [edge.id]: { ...edge, style: { ...edge.style, arrowStart: 'bar', arrowEnd: 'bar' } } } }
  }

  /** How many of 75 places of the drawn bar (15 across, 5 along its line) are inside the shape. */
  function under(doc: ArchDocument, nodeId: string): number {
    const node = doc.nodes[nodeId]
    const outline = nodeFootprint(node)
    const mesh = drawn()
    mesh.updateMatrixWorld(true)
    let inside = 0
    for (let i = 0; i < 15; i++) {
      for (let k = 0; k < 5; k++) {
        const place = new THREE.Vector3((i + 0.5) / 15 - 0.5, -(k + 0.5) / 5, 0).applyMatrix4(mesh.matrixWorld)
        if (pointInOutline(outline, { x: place.x - node.position.x, z: place.z - node.position.z })) inside++
      }
    }
    return inside
  }

  it('lies across the dent, back along its line from the end, and none of it is under the shape', () => {
    const doc = dented()
    const edge = doc.edges.e_pull_request_to_ci
    act(() => useDoc.getState().setDocument(doc))
    const heads = layoutEdge(getRoutes(doc).get(edge.id)!, edge.style, { sheets: [], label: null }).heads
    for (const head of heads) {
      const nodeId = edge[head.of!.end].nodeId
      mount(head)
      const mesh = drawn()
      // Square to its line still, as the plan shows it (level: the line slopes a little between two heights), and
      // as large as it was.
      const forward = new THREE.Vector3(0, 1, 0).applyQuaternion(mesh.quaternion)
      const level = Math.hypot(head.direction.x, head.direction.z)
      expect(forward.x).toBeCloseTo(head.direction.x / level, 6)
      expect(forward.y).toBeCloseTo(0, 6)
      expect(forward.z).toBeCloseTo(head.direction.z / level, 6)
      expect(mesh.scale.toArray()).toEqual([head.width, head.length, head.thickness])
      // Back along the line, by less than half its width; the line's own end is where it was (the layout's).
      const back = new THREE.Vector3(head.at.x, head.at.y, head.at.z).sub(mesh.position)
      expect(back.length()).toBeGreaterThan(1.5)
      expect(back.length()).toBeLessThan(head.width / 2)
      expect(back.normalize().dot(new THREE.Vector3(head.direction.x, head.direction.y, head.direction.z))).toBeCloseTo(1, 6)
      expect(under(doc, nodeId)).toBe(0)
      // At the end of its line, as the layout alone has it, a good part of it is under the artwork.
      mount({ ...head, of: { edge: 'never-drawn', end: head.of!.end } })
      expect(drawn().position.toArray()).toEqual([head.at.x, head.at.y, head.at.z])
      expect(under(doc, nodeId)).toBeGreaterThan(20)
    }
  })
})

describe('an arrowhead behind its own shape', () => {
  /** A till with a line from the north and one from the south, looked at from the south at 35 degrees. */
  function heads(): Array<{ head: HeadPlacement; path: MeasuredPath }> {
    const doc = createDocument('Bakery')
    const layerId = doc.layers[0].id
    const put = (id: string, z: number): void => void (doc.nodes[id] = createNode({ id, kind: 'box', layerId, x: 0, z, size: { width: 160, depth: 90, height: 60 } }))
    put('north', -400)
    put('till', 0)
    put('south', 400)
    for (const from of ['north', 'south']) doc.edges[from] = createEdge({ id: from, source: from, target: 'till', routing: 'straight' })
    act(() => useDoc.getState().setDocument(doc))
    return ['north', 'south'].map((id) => {
      const { heads: laid, path } = layoutEdge(getRoutes(doc).get(id)!, doc.edges[id].style, { sheets: [], label: null })
      return { head: laid[0], path }
    })
  }

  function lookFromSouth(): void {
    const { camera } = state()
    camera.position.set(0, 1000 * Math.tan((35 * Math.PI) / 180), 1000)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld(true)
    frame()
  }

  it('stands back on its line where the shape does not hide it, and one in sight stays at its end', () => {
    const [north, south] = heads()
    mount(north.head, undefined, PLAIN, north.path)
    lookFromSouth()
    const back = north.head.at.z - drawn().position.z
    expect(back).toBeGreaterThan(50)
    expect(back).toBeLessThan(75)
    expect([drawn().position.x, drawn().position.y]).toEqual([expect.closeTo(north.head.at.x, 6), expect.closeTo(north.head.at.y, 6)])
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(drawn().quaternion).z).toBeCloseTo(1, 6)
    mount(south.head, undefined, PLAIN, south.path)
    lookFromSouth()
    expect(drawn().position.toArray()).toEqual([south.head.at.x, south.head.at.y, south.head.at.z])
  })

  it('goes back to its end once the eye is on that side, and stays there where no line is handed, as in the flat view', () => {
    const [north] = heads()
    mount(north.head, undefined, PLAIN, north.path)
    lookFromSouth()
    state().camera.position.z = -1000
    state().camera.lookAt(0, 0, 0)
    state().camera.updateMatrixWorld(true)
    frame()
    expect(drawn().position.z).toBeCloseTo(north.head.at.z, 6)
    mount(north.head)
    lookFromSouth()
    expect(drawn().position.z).toBeCloseTo(north.head.at.z, 6)
  })

  it('stays at its end where the shape hides the whole of its line', () => {
    const doc = createDocument('Bakery')
    const layerId = doc.layers[0].id
    doc.nodes.till = createNode({ id: 'till', kind: 'box', layerId, x: 0, z: 0, size: { width: 160, depth: 90, height: 160 } })
    doc.nodes.oven = createNode({ id: 'oven', kind: 'box', layerId, x: 0, z: -140, size: { width: 60, depth: 60, height: 20 } })
    doc.edges.bread = createEdge({ id: 'bread', source: 'oven', target: 'till', routing: 'straight' })
    act(() => useDoc.getState().setDocument(doc))
    const { heads: laid, path } = layoutEdge(getRoutes(doc).get('bread')!, doc.edges.bread.style, { sheets: [], label: null })
    mount(laid[0], undefined, PLAIN, path)
    lookFromSouth()
    expect(drawn().position.toArray()).toEqual([laid[0].at.x, laid[0].at.y, laid[0].at.z])
  })

  it('is the solid head where the strokes of a hand lie behind the shape', () => {
    const [north] = heads()
    mount({ ...north.head, byHand: true }, undefined, PLAIN, north.path)
    zoomTo(4)
    lookFromSouth()
    expect(drawn().visible).toBe(true)
    mount({ ...north.head, byHand: true })
    lookFromSouth()
    expect(drawn().visible).toBe(false)
  })
})
