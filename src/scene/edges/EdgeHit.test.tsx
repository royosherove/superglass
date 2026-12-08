// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Vec3 } from '../../model/types'
const hover = vi.hoisted(() => ({ refreshHoverSoon: vi.fn() }))
vi.mock('../handles/hover', async (original) => ({ ...(await original<typeof import('../handles/hover')>()), ...hover }))

import { interaction } from '../interaction'
import { EdgeHit } from './EdgeHit'
import type { EdgeHitHandlers } from './EdgeHit'

/**
 * The target that makes a connector easy to point at: the real component on a stage with no graphics card
 * behind it, seen from straight above at one unit a pixel, asked with rays of its own. What is checked is which
 * target answers a ray, and whom the pointer is handed to.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore

/** A level line 200 units long, `beside` units to one side of the first. */
function lineAt(beside: number): Vec3[] {
  return [
    { x: -100, y: 0, z: beside },
    { x: 100, y: 0, z: beside },
  ]
}

type Target = THREE.Object3D & { __r3f: { handlers: { onPointerDown?: unknown; onPointerEnter?: () => void; onDoubleClick?: unknown } } }

/** The targets on the stage, in the order they were mounted. */
function targets(): Target[] {
  const found: Target[] = []
  store.getState().scene.traverse((object) => {
    if ((object as Partial<Target>).__r3f?.handlers?.onPointerDown) found.push(object as Target)
  })
  return found
}

/** Which targets answer a ray that comes straight down `beside` pixels off the first line: their places in `targets()`. */
function answering(beside: number): number[] {
  const { camera } = store.getState()
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 400, beside), new THREE.Vector3(0, -1, 0))
  ray.camera = camera
  return targets().flatMap((target, place) => {
    const hits: THREE.Intersection[] = []
    target.raycast(ray, hits)
    return hits.length > 0 ? [place] : []
  })
}

function show(stage: React.ReactNode): void {
  act(() => {
    store = root.render(stage)
  })
}

beforeEach(() => {
  hover.refreshHoverSoon.mockClear()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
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
  vi.restoreAllMocks()
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the target of a connector', () => {
  it('answers seven pixels either side of its line', () => {
    show(<EdgeHit id="whole" samples={lineAt(0)} width={2} plate={null} />)
    expect(answering(6.5)).toEqual([0])
    expect(answering(-6.5)).toEqual([0])
    expect(answering(7.5)).toEqual([])
  })

  it('hands the pointer to the interaction module, as a connector', () => {
    const enter = vi.spyOn(interaction, 'edgePointerEnter').mockImplementation(() => {})
    const leave = vi.spyOn(interaction, 'edgePointerLeave').mockImplementation(() => {})
    show(<EdgeHit id="whole" samples={lineAt(0)} width={2} plate={null} />)
    const [target] = targets()
    target.__r3f.handlers.onPointerEnter?.()
    expect(enter).toHaveBeenCalledWith('whole')
    expect(target.__r3f.handlers.onDoubleClick).toBeTypeOf('function')
    // The scene reports no leave for a target that goes away under the pointer: the target says it.
    show(null)
    expect(leave).toHaveBeenCalledWith('whole')
  })
})

describe('a target of the second rank', () => {
  const second = (id: string, beside: number, handlers?: EdgeHitHandlers) => (
    <EdgeHit key={id} id={id} samples={lineAt(beside)} width={2} plate={null} handlers={handlers} second />
  )

  it('answers four pixels either side of its line, not seven', () => {
    show(second('half', 0))
    expect(answering(3.5)).toEqual([0])
    expect(answering(-3.5)).toEqual([0])
    expect(answering(4.5)).toEqual([])
  })

  it('does not answer where a whole connector is within reach of the ray, however much nearer its own line is', () => {
    show(
      <>
        <EdgeHit id="whole" samples={lineAt(0)} width={2} plate={null} />
        {second('half', 6)}
      </>,
    )
    // Half a pixel off the second line, five and a half off the whole connector's: within the seven of that one.
    expect(answering(5.5)).toEqual([0])
    // On the far side of the second line the whole connector is out of reach: the second answers.
    expect(answering(8.5)).toEqual([1])
  })

  it('leaves a trunk it shares with a whole connector to that connector', () => {
    show(
      <>
        {second('half', 0)}
        <EdgeHit id="whole" samples={lineAt(0)} width={2} plate={null} />
      </>,
    )
    expect(answering(0)).toEqual([1])
    expect(answering(3)).toEqual([1])
  })

  it('is one of several: the nearest answers', () => {
    show(
      <>
        {second('one', 0)}
        {second('other', 6)}
      </>,
    )
    expect(answering(2)).toEqual([0])
    expect(answering(4.5)).toEqual([1])
  })

  it('asks the scene to look again under a pointer at rest when it comes and when it goes, as a connector’s own target never does', () => {
    show(<EdgeHit id="whole" samples={lineAt(0)} width={2} plate={null} />)
    show(null)
    expect(hover.refreshHoverSoon).not.toHaveBeenCalled()
    show(second('half', 0))
    expect(hover.refreshHoverSoon).toHaveBeenCalledTimes(1)
    show(null)
    expect(hover.refreshHoverSoon).toHaveBeenCalledTimes(2)
  })

  it('hands the pointer to the handlers it is given, and says leave to them when it goes away', () => {
    const handlers = { down: vi.fn(), enter: vi.fn(), leave: vi.fn() }
    const module = vi.spyOn(interaction, 'edgePointerEnter').mockImplementation(() => {})
    show(second('half', 0, handlers))
    const [target] = targets()
    target.__r3f.handlers.onPointerEnter?.()
    expect(handlers.enter).toHaveBeenCalledTimes(1)
    expect(module).not.toHaveBeenCalled()
    // No double click was handed: the scene is given none to call.
    expect(target.__r3f.handlers.onDoubleClick).toBeUndefined()
    show(null)
    expect(handlers.leave).toHaveBeenCalledTimes(1)
  })
})
