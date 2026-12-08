// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { INK_LIGHT } from '../../model/colors'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { resetLiveChanges } from '../liveChanges'
import type { EdgeLineObject } from './lineMaterial'
import { TIE_NEAR_BIAS, TIE_ORDER } from './EdgeLine'
import { TIE_BAR, TIE_HEAD, TIE_SLANT } from './look'
import { linesGlow } from './run'

/**
 * A whole connector with the tie of what work waits for (ai-factory-toc.md T2.2, T9.3): the real component in
 * a react-three-fiber scene with no graphics card behind it, on a stage contract that stands in. `EdgeMesh` is
 * where it is decided that a connector has a tie to draw: the line is made when the run first gives it one, runs
 * the whole way from one shape to the other, and is never there in Basic or on a connector that is leaving.
 */

/** What the stage contract answers for the connector, and whether a run is on the stage. */
const stage = vi.hoisted(() => ({
  look: { tint: null, emphasis: 1, glow: 0 } as Record<string, unknown>,
  onStage: true,
}))

vi.mock('../../factory', async (original) => ({
  ...(await original<typeof import('../../factory')>()),
  connectorLook: () => stage.look,
  stagePicture: () => (stage.onStage ? {} : null),
}))

vi.mock('@react-three/drei', async (original) => ({
  ...(await original<typeof import('@react-three/drei')>()),
  Text: () => null,
}))

import { EdgeMesh } from './EdgeMesh'
import type { HalfView } from './layout'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const NIGHT = '#0f2440'

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
let doc: ArchDocument

function state(): RootState {
  return store.getState()
}

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

interface Given {
  departing?: boolean
  haloReady?: boolean
  /** One end of the connector is shown: the stage hands this. */
  half?: HalfView
}

function connector(given: Given = {}) {
  const layer = doc.layers[0].id
  const route = getRoutes(doc).get('ab')
  if (!route) throw new Error('the connector has no route')
  return (
    <EdgeMesh
      key={given.departing ? 'gone:ab' : 'ab'}
      edge={doc.edges.ab}
      route={route}
      background={doc.settings.background}
      sheets={[]}
      sourceLayerId={layer}
      targetLayerId={layer}
      flat
      interactive={false}
      plain={false}
      factory
      order={0}
      departing={given.departing ?? false}
      haloReady={given.haloReady ?? false}
      half={given.half}
    />
  )
}

function mount(given: Given = {}): void {
  doc = createDocument('tie')
  doc.settings.background = NIGHT
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: doc.layers[0].id })
  doc.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: doc.layers[0].id })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label: '' })
  act(() => useDoc.getState().setDocument(doc))
  // A connector that has been in the diagram for a while: it is not arriving.
  resetLiveChanges()
  act(() => {
    store = root.render(connector(given))
  })
  state().scene.background = new THREE.Color(NIGHT)
  frame()
  frame()
}

function lines(): { tie: EdgeLineObject | null; mark: EdgeLineObject | null; others: EdgeLineObject[] } {
  const all: EdgeLineObject[] = []
  state().scene.traverse((object) => {
    if ((object as { isLineSegments2?: boolean }).isLineSegments2) all.push(object as unknown as EdgeLineObject)
  })
  return {
    tie: all.find((object) => object.name === 'tie') ?? null,
    mark: all.find((object) => object.name === 'tie-end') ?? null,
    others: all.filter((object) => object.name !== 'tie' && object.name !== 'tie-end' && object.name !== 'tie-head'),
  }
}

function onScreen(color: THREE.Color | string): number[] {
  const { r, g, b } = new THREE.Color(color).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace)
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]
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
  stage.look = { tint: null, emphasis: 1, glow: 0 }
  stage.onStage = true
  useUI.getState().clearSelection()
  const canvas = document.createElement('canvas')
  root = createRoot(canvas)
  void root.configure(CONFIGURATION())
})

afterEach(() => {
  act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('a connector and the tie of what work waits for', () => {
  it('has one line and no tie while the run gives it none: every connector in Basic and with no run', () => {
    mount()
    expect(lines().tie).toBeNull()
    expect(lines().mark).toBeNull()
    expect(lines().others).toHaveLength(1)
  })

  it('makes the tie when the run first gives it one, along its whole way, and draws it from then on', () => {
    mount()
    stage.look = { tint: null, emphasis: 1, glow: 0, tie: { toward: 'to', travel: 0.5, end: 'bar', never: false } }
    // The frame that reads the tie makes the line; the next one draws it.
    frame()
    frame()
    const { tie, mark, others } = lines()
    expect(others).toHaveLength(1)
    expect(tie).not.toBeNull()
    expect(tie!.visible).toBe(true)
    expect(onScreen(tie!.material.color)).toEqual(onScreen(INK_LIGHT))
    expect(tie!.material.uniforms.edgeChevron.value).toBe(TIE_SLANT)
    // From the outline of one shape to the outline of the other, up to the arrowhead the tie ends in against its
    // bar: further than the line, which stops at its own arrowhead.
    const reach = (object: EdgeLineObject): { from: number; to: number } => {
      const starts = object.geometry.getAttribute('instanceStart')
      const ends = object.geometry.getAttribute('instanceEnd')
      let from = Infinity
      let to = -Infinity
      for (let i = 0; i < starts.count; i++) {
        from = Math.min(from, starts.getX(i), ends.getX(i))
        to = Math.max(to, starts.getX(i), ends.getX(i))
      }
      return { from, to }
    }
    const route = getRoutes(doc).get('ab')!
    const first = route.samples[0]
    const last = route.samples[route.samples.length - 1]
    expect(reach(tie!).from).toBeCloseTo(Math.min(first.x, last.x), 6)
    const ended = (TIE_HEAD.along + TIE_BAR.along) * tie!.material.linewidth
    expect(reach(tie!).to).toBeCloseTo(Math.max(first.x, last.x) - ended, 4)
    expect(reach(tie!).to + ended).toBeGreaterThan(reach(others[0]).to)
    // The bar stands where the connector ends, at its target.
    expect(mark!.visible).toBe(true)
    expect(mark!.position.x + mark!.scale.x).toBeCloseTo(last.x, 6)
  })

  it('lays the tie nearer than its line while the line glows, and under it again when the glow is over', () => {
    mount()
    stage.look = { tint: null, emphasis: 1, glow: 0, tie: { toward: 'to', travel: 0, end: 'bar', never: false } }
    frame()
    frame()
    const { tie, others } = lines()
    const line = others[others.length - 1]
    // Nothing glows: under the line, which runs through its chevrons, as it always did.
    expect(linesGlow()).toBe(false)
    expect(tie!.renderOrder).toBe(TIE_ORDER)
    expect(tie!.material.polygonOffsetUnits).toBeGreaterThan(line.material.polygonOffsetUnits)
    // Work travels the connector: its line glows, heavier, and the chevrons are over it on that very frame.
    stage.look = { ...stage.look, glow: 1 }
    frame()
    expect(linesGlow()).toBe(true)
    expect(tie!.material.polygonOffsetUnits).toBe(TIE_NEAR_BIAS)
    expect(tie!.material.polygonOffsetUnits).toBeLessThan(line.material.polygonOffsetUnits)
    expect(tie!.renderOrder).toBeGreaterThan(TIE_ORDER)
    // The run is gone and with it the glow, at once: as ever. And a connector that is taken away glows no more.
    stage.look = { ...stage.look, glow: 0 }
    stage.onStage = false
    frame()
    expect(linesGlow()).toBe(false)
    expect(tie!.renderOrder).toBe(TIE_ORDER)
    stage.onStage = true
    stage.look = { ...stage.look, glow: 1 }
    frame()
    expect(linesGlow()).toBe(true)
    act(() => root.unmount())
    expect(linesGlow()).toBe(false)
    const canvas = document.createElement('canvas')
    root = createRoot(canvas)
    void root.configure(CONFIGURATION())
  })

  it('keeps the line made while the run is on the stage, not drawn, and takes it away when the run is gone', () => {
    mount()
    stage.look = { tint: null, emphasis: 1, glow: 0, tie: { toward: 'from', travel: 0, end: null, never: false } }
    frame()
    frame()
    expect(lines().tie!.visible).toBe(true)
    expect(lines().mark!.visible).toBe(false)
    // The chain moved on: nothing waits along this connector now.
    stage.look = { tint: null, emphasis: 1, glow: 0 }
    frame()
    frame()
    expect(lines().tie).not.toBeNull()
    expect(lines().tie!.visible).toBe(false)
    // The run left the stage.
    stage.onStage = false
    frame()
    frame()
    expect(lines().tie).toBeNull()
    expect(lines().others).toHaveLength(1)
  })

  it('does not step back with its connector, and keeps its ink where a lens colours the connector', () => {
    mount()
    stage.look = { tint: '#3d6dff', emphasis: 0.25, glow: 0, tie: { toward: 'to', travel: 0, end: 'bar', never: false } }
    frame()
    frame()
    const { tie, others } = lines()
    expect(onScreen(others[0].material.color)).toEqual(onScreen('#3d6dff'))
    expect(others[0].material.blendAlpha).toBeCloseTo(0.25, 9)
    expect(tie!.visible).toBe(true)
    expect(tie!.material.blending).toBe(THREE.NormalBlending)
    expect(onScreen(tie!.material.color)).toEqual(onScreen(INK_LIGHT))
  })

  it('has its line from the first frame of a capture, drawn or not', () => {
    mount({ haloReady: true })
    expect(lines().tie).not.toBeNull()
    expect(lines().tie!.visible).toBe(false)
  })

  it('is not drawn on a connector of which one end is shown, in a capture either', () => {
    stage.look = { tint: null, emphasis: 1, glow: 0, tie: { toward: 'to', travel: 0, end: 'bar', never: false } }
    mount({ half: { shown: 'source', flat: true, spread: 240, sheet: 0 }, haloReady: true })
    frame()
    expect(lines().tie).toBeNull()
    expect(lines().others).toHaveLength(1)
  })

  it('is not drawn on a connector that is leaving', () => {
    stage.look = { tint: null, emphasis: 1, glow: 0, tie: { toward: 'to', travel: 0, end: 'bar', never: false } }
    mount({ departing: true })
    frame()
    expect(lines().tie).toBeNull()
  })
})
