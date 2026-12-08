// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OUTCOME_SIGNS } from '../../factory/words/lineSigns'
import { hasGlyph } from '../../glyphs'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { LOOP_LOGIC_KINDS, LOOP_LOGICS } from '../../model/loopLogic'
import type { LoopLogic } from '../../model/loopLogic'
import type { ArchDocument, EdgeItem, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { stageFrame } from '../factory/frame'
import type { PlateUniforms } from '../factory/plate'
import { LINE_SIGN_ORDER } from '../factory/signRules'
import type { EdgeFade } from './fade'
import { LoopSign } from './LoopSign'
import { loopSignAt } from './loopSignPlace'

/**
 * The sign a loop wears for the logic it says: the real component in a react-three-fiber scene with no graphics
 * card behind it, on a drawing of one shape with a loop and a second shape. What is checked is whether the plate
 * is there, where it stands, and what a test and a checker read from it (the mesh's name, its order, `userData`);
 * how it looks is checked in the app.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const STAGE = { width: 800, height: 600 }
const BACKGROUND = '#101216'

/** A context that takes every call. */
function standIn(): CanvasRenderingContext2D {
  return new Proxy({}, { get: () => () => {}, set: () => true }) as unknown as CanvasRenderingContext2D
}

function drawing(): ArchDocument {
  const doc = createDocument('Loop sign')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', x: 0, z: 0, label: 'Tests' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 400, z: 0, label: 'Merge' })
  doc.edges.loop = createEdge({ id: 'loop', source: 'a', target: 'a' })
  doc.edges.line = createEdge({ id: 'line', source: 'a', target: 'b' })
  return doc
}

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

const state = (): RootState => store.getState()

/** One frame: every `useFrame`. */
function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

interface Worn {
  mesh: THREE.Mesh
  uniforms: PlateUniforms
}

/** The sign of a connector, where one is in the scene and shown. */
function signOf(id: string): Worn | null {
  const mesh = state().scene.getObjectByName(`loop-sign:${id}`) as THREE.Mesh | undefined
  if (!mesh || !mesh.visible) return null
  return { mesh, uniforms: (mesh.material as THREE.ShaderMaterial).uniforms as unknown as PlateUniforms }
}

const fade = (opacity = 1): EdgeFade => {
  const layer = useDoc.getState().doc.layers[0].id
  return { layers: { source: layer, target: layer }, opacity }
}

/** Draws the sign of a connector of the drawing as its line is routed, saying this logic (or nothing). */
function show(id: 'loop' | 'line', logic?: LoopLogic, opacity = 1): Vec3[] {
  const doc = useDoc.getState().doc
  const edge: EdgeItem = logic ? { ...doc.edges[id], logic } : doc.edges[id]
  const line = getRoutes(doc).get(id)!.samples
  act(() => {
    store = root.render(<LoopSign edge={edge} line={line} background={BACKGROUND} fade={fade(opacity)} />)
  })
  frame()
  return line
}

function configuration(): Parameters<ReconcilerRoot<HTMLCanvasElement>['configure']>[0] {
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

/** Looks at the drawing through a lens from this far away, as the 3D view does. */
function lookThroughALens(distance: number): void {
  const lens = new THREE.PerspectiveCamera(50, STAGE.width / STAGE.height, 1, 100000)
  lens.position.set(0, distance * 0.6, distance * 0.8)
  lens.lookAt(0, 0, 0)
  lens.updateMatrixWorld()
  act(() => state().set({ camera: lens }))
}

describe('the sign a loop wears for its logic', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    time = 0
    const context = standIn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as never)
    ;(globalThis as { Path2D?: unknown }).Path2D ??= class {}
    stageFrame.width = STAGE.width
    stageFrame.height = STAGE.height
    stageFrame.pixelRatio.value = 1
    useDoc.getState().setDocument(drawing())
    root = createRoot(document.createElement('canvas'))
    void root.configure(configuration())
    act(() => {
      store = root.render(null)
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    vi.restoreAllMocks()
    globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
  })

  it('the drawing of each kind is in the app’s own set, and is no outcome’s', () => {
    const outcomes = new Set(Object.values(OUTCOME_SIGNS))
    for (const kind of LOOP_LOGIC_KINDS) {
      expect(hasGlyph(LOOP_LOGICS[kind].drawing), kind).toBe(true)
      expect(outcomes.has(LOOP_LOGICS[kind].drawing), kind).toBe(false)
    }
  })

  for (const logic of LOOP_LOGIC_KINDS) {
    it(`a loop that says "${logic}" wears it in the flat view: a ring at the loop's outer corner, over every line and under the names`, () => {
      const line = show('loop', logic)
      const sign = signOf('loop')!
      expect(sign.mesh.renderOrder).toBe(LINE_SIGN_ORDER)
      expect(sign.mesh.userData).toEqual({ logic, form: 'drawing', size: 22 })
      const at = loopSignAt(line, { x: 0, z: 0 })!
      expect(sign.uniforms.anchor.value.toArray()).toEqual([at.x, at.y, at.z])
      // The ring on its paper, as many pixels across as an outcome's ring is on a stage this tall.
      expect(sign.uniforms.size.value.toArray()).toEqual([26, 26])
      expect(sign.uniforms.opacity.value).toBe(1)
    })
  }

  it('wears it in 3D at the same point of its line, as large from near by and never larger', () => {
    lookThroughALens(600)
    const line = show('loop', 'while')
    const sign = signOf('loop')!
    const at = loopSignAt(line, { x: 0, z: 0 })!
    expect(sign.uniforms.anchor.value.toArray()).toEqual([at.x, at.y, at.z])
    expect(sign.mesh.userData).toEqual({ logic: 'while', form: 'drawing', size: 22 })
  })

  it('seen from far away, flat and in 3D, it is smaller with the drawing, then a plain dot, and never gone', () => {
    show('loop', 'recursive')
    const camera = state().camera as THREE.OrthographicCamera
    camera.zoom = 0.5
    camera.updateProjectionMatrix()
    frame()
    expect(signOf('loop')!.mesh.userData).toEqual({ logic: 'recursive', form: 'drawing', size: 11 })
    expect(signOf('loop')!.uniforms.size.value.toArray()).toEqual([13, 13])
    camera.zoom = 0.02
    camera.updateProjectionMatrix()
    frame()
    expect(signOf('loop')!.mesh.userData).toEqual({ logic: 'recursive', form: 'dot', size: 4 })
    lookThroughALens(60000)
    frame()
    expect(signOf('loop')!.mesh.userData).toEqual({ logic: 'recursive', form: 'dot', size: 4 })
  })

  it('a loop with nothing said wears no sign', () => {
    show('loop')
    expect(state().scene.getObjectByName('loop-sign:loop')).toBeUndefined()
  })

  it('a line between two shapes wears none, whatever it holds', () => {
    show('line', 'while')
    expect(state().scene.getObjectByName('loop-sign:line')).toBeUndefined()
  })

  it('is as faint as its connector, and not drawn where the connector is not', () => {
    show('loop', 'while', 0.4)
    expect(signOf('loop')!.uniforms.opacity.value).toBeCloseTo(0.4)
    show('loop', 'while', 0)
    expect(signOf('loop')).toBeNull()
  })

  it('goes when the loop says nothing any more', () => {
    show('loop', 'while')
    expect(signOf('loop')).not.toBeNull()
    show('loop')
    expect(state().scene.getObjectByName('loop-sign:loop')).toBeUndefined()
  })
})
