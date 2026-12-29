// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../../model/defaults'
import { nodeTopY } from '../../../model/geometry'
import { putHomeLoop } from '../../../model/homeLoop'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { tintOn } from '../../edges/tint'
import { useVisuals } from '../visuals'
import { RING_GROW } from './ConnectionPreview'
import { HomeRings } from './HomeRing'
import { HOME_RING } from './homeRings'

/** The rings of the homes as the scene holds them, with no graphics card behind it: Client (160 by 80 at the middle) with a loop to Route, and Route with a loop on to Store. */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

type RingDrawn = THREE.Object3D & { material: { dashed: boolean; linewidth: number; dashSize: number; gapSize: number; color: THREE.Color; depthTest: boolean }; geometry: THREE.BufferGeometry }

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore

function rings(): RingDrawn[] {
  const found: RingDrawn[] = []
  store.getState().scene.traverse((one) => {
    if (one.name === 'home-ring') found.push(one as RingDrawn)
  })
  return found
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const canvas = document.createElement('canvas')
  root = createRoot(canvas)
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: canvas,
    shadowMap: { enabled: false, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 } })
  const doc = createDocument('Rings')
  const layerId = doc.layers[0].id
  doc.nodes.client = createNode({ id: 'client', layerId, kind: 'box', x: 0, z: 0, label: 'Client' })
  doc.nodes.route = createNode({ id: 'route', layerId, kind: 'box', x: 400, z: 0, label: 'Route' })
  doc.nodes.store = createNode({ id: 'store', layerId, kind: 'box', x: 400, z: 400, label: 'Store' })
  putHomeLoop(doc, { id: 'toRoute', home: 'client', end: 'route', color: '#ff8a3d' })
  putHomeLoop(doc, { id: 'onward', home: 'route', end: 'store', color: '#41e0ff' })
  useDoc.getState().setDocument(doc)
  useUI.setState({ viewMode: '2d', shownNodeIds: null, focusLayerIds: [], pickedHomeLoopId: null, presenting: false })
  useVisuals.setState({ litHomeLoopId: null, homeLoopDraft: null })
  act(() => {
    store = root.render(<HomeRings />)
  })
})

afterEach(() => {
  act(() => root.unmount())
  useUI.setState({ pickedHomeLoopId: null, presenting: false, exporting: false, filmShowsTools: false, filmShowsHover: false, filmHover: null })
  useVisuals.setState({ litHomeLoopId: null, homeLoopDraft: null })
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the dashed ring round the home of a loop', () => {
  it('at rest the scene holds none', () => {
    expect(rings()).toEqual([])
  })

  it('round the home of the loop under the pointer: dashed, two pixels wide, a little outside the outline at the height of its top, in the colour of the loop, over the diagram', () => {
    act(() => useVisuals.setState({ litHomeLoopId: 'toRoute' }))
    const [ring, ...more] = rings()
    expect(more).toEqual([])
    const { doc } = useDoc.getState()
    expect(ring.material).toMatchObject({ dashed: true, linewidth: HOME_RING.width, dashSize: HOME_RING.dash, gapSize: HOME_RING.gap, depthTest: false })
    expect(`#${ring.material.color.getHexString()}`).toBe(tintOn('#ff8a3d', doc.settings.background))
    ring.geometry.computeBoundingBox()
    const { min, max } = ring.geometry.boundingBox as THREE.Box3
    const { width, depth } = doc.nodes.client.size
    expect([min.x, max.x, min.z, max.z].map(Math.round)).toEqual([-width / 2 - RING_GROW, width / 2 + RING_GROW, -depth / 2 - RING_GROW, depth / 2 + RING_GROW])
    expect([min.y, max.y]).toEqual([nodeTopY(doc, doc.nodes.client), nodeTopY(doc, doc.nodes.client)])
    // It takes no pointer.
    const hits: THREE.Intersection[] = []
    ring.raycast(new THREE.Raycaster(new THREE.Vector3(0, 500, -45), new THREE.Vector3(0, -1, 0)), hits)
    expect(hits).toEqual([])
  })

  it('the picked loop keeps the ring of its home for as long as it is picked; a second loop under the pointer brings a second ring; in front of a room there is none', () => {
    act(() => useUI.getState().pickHomeLoop('toRoute'))
    expect(rings()).toHaveLength(1)
    act(() => useVisuals.setState({ litHomeLoopId: 'toRoute' }))
    expect(rings()).toHaveLength(1)
    act(() => useVisuals.setState({ litHomeLoopId: 'onward' }))
    expect(rings()).toHaveLength(2)
    act(() => useVisuals.setState({ litHomeLoopId: null }))
    expect(rings()).toHaveLength(1)
    act(() => useUI.setState({ presenting: true }))
    expect(rings()).toEqual([])
    act(() => useUI.setState({ presenting: false, pickedHomeLoopId: null }))
    expect(rings()).toEqual([])
  })

  it('in the film of a recording that asked for the tools of the canvas stands round the home of the loop that the film laid, and of no loop that the person picked or lights', () => {
    act(() => useUI.getState().pickHomeLoop('toRoute'))
    act(() => useVisuals.setState({ litHomeLoopId: 'toRoute' }))
    act(() => useUI.setState({ exporting: true, filmShowsTools: true, filmHover: { nodeId: null, edgeId: null, loopId: 'onward' } }))
    const [ring, ...more] = rings()
    expect(more).toEqual([])
    const { doc } = useDoc.getState()
    expect(`#${ring.material.color.getHexString()}`).toBe(tintOn('#41e0ff', doc.settings.background))
    ring.geometry.computeBoundingBox()
    const { min, max } = ring.geometry.boundingBox as THREE.Box3
    expect([Math.round((min.x + max.x) / 2), Math.round((min.z + max.z) / 2)]).toEqual([doc.nodes.route.position.x, doc.nodes.route.position.z])
    // Nothing laid: no ring, whatever the person picked and lights.
    act(() => useUI.setState({ filmHover: null }))
    expect(rings()).toEqual([])
  })

  it.each([
    ['a loop that the drawing does not hold', 'never-drawn'],
    ['the id of a shape', 'client'],
    ['a word that every object has', 'constructor'],
  ])('in that film there is none, and nothing is thrown, where the film laid %s', (_, loopId) => {
    act(() => useUI.setState({ exporting: true, filmShowsTools: true, filmHover: { nodeId: null, edgeId: null, loopId } }))
    expect(rings()).toEqual([])
  })

  it('in that film stands round the home of the loop that the film laid as lit, once and in the colour of that loop; a picked one beside it brings a second, and the same loop laid as both has one', () => {
    act(() => useVisuals.setState({ litHomeLoopId: 'toRoute' }))
    const lays = (loopId: string | null, litLoopId: string) => act(() => useUI.setState({ exporting: true, filmShowsTools: true, filmShowsHover: true, filmHover: { nodeId: null, edgeId: null, loopId, litLoopId } }))
    lays(null, 'onward')
    const [ring, ...more] = rings()
    expect(more).toEqual([])
    const { doc } = useDoc.getState()
    expect(`#${ring.material.color.getHexString()}`).toBe(tintOn('#41e0ff', doc.settings.background))
    ring.geometry.computeBoundingBox()
    const { min, max } = ring.geometry.boundingBox as THREE.Box3
    expect([Math.round((min.x + max.x) / 2), Math.round((min.z + max.z) / 2)]).toEqual([doc.nodes.route.position.x, doc.nodes.route.position.z])
    lays('toRoute', 'onward')
    expect(rings()).toHaveLength(2)
    lays('onward', 'onward')
    expect(rings()).toHaveLength(1)
  })

  it.each([
    ['a loop that the drawing does not hold', 'never-drawn', false],
    ['a word that every object has', 'constructor', false],
    ['a loop of the drawing while a stage is presented', 'onward', true],
  ])('in that film there is none, and nothing is thrown, where the film laid as lit %s', (_, litLoopId, presenting) => {
    act(() => useUI.setState({ exporting: true, filmShowsHover: true, presenting, filmHover: { nodeId: null, edgeId: null, loopId: null, litLoopId } }))
    expect(rings()).toEqual([])
    act(() => useUI.setState({ presenting: false }))
  })

  it('in a capture that did not ask there is none, though a loop is picked and one lies laid', () => {
    act(() => useUI.getState().pickHomeLoop('toRoute'))
    act(() => useUI.setState({ exporting: true, filmHover: { nodeId: null, edgeId: null, loopId: 'onward' } }))
    expect(rings()).toEqual([])
  })
})
