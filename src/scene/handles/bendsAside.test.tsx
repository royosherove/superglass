// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore, ThreeEvent } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { thereIn } from '../../model/phases'
import { FIXTURE_PHASES, phasesFixtureMoved } from '../../model/phasesFixture'
import type { ID, Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { drawnRoutes } from './carried'
import { startBendMove, startEndDrag, startLinePull } from './edgeDrags'
import { EdgeHandles } from './EdgeHandles'
import { IDLE, useHandleState } from './handleStore'

/**
 * The handles of a selected connector of which an end stands elsewhere while a later phase is shown. "Review"
 * stands one step south of its row from "Pilot" on (`phasesFixtureMoved`), and its connector to the manual
 * deploy, which "Today" and "Pilot" both draw, is bent by hand at two places north of the row.
 *
 * The real handles in a react-three-fiber scene with no graphics card behind it, under a camera that looks
 * straight down with one pixel per world unit. A ray is cast where a pointer would be and the handle that
 * answers first is pressed: the drag it would start (stood in for here) says which handle took the press.
 */
vi.mock('./edgeDrags', () => ({
  HANDLING_SAYS: { givenBack: 'Let go to remove it' },
  removeBend: vi.fn(),
  startBendMove: vi.fn(),
  startEndDrag: vi.fn(),
  startLinePull: vi.fn(),
}))

extend(THREE as unknown as Parameters<typeof extend>[0])

const LINE = 'e_review_manual_deploy'
const BENDS: Vec2[] = [{ x: 180, z: 0 }, { x: 300, z: 0 }]

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

const state = (): RootState => store.getState()
const doc = () => useDoc.getState().doc

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/** A press on a phase, as the window makes it, and the stage drawn after it. */
function show(phase: ID): void {
  act(() => {
    const { shapes, gone } = thereIn(doc(), phase, null)
    useUI.getState().holdPhase({ phase, shapes, gone })
  })
  frame()
  frame()
}

/** The handle that takes a press where a pointer is over the place (x, z) of the sheet, or null when none does. */
function taker({ x, z }: Vec2): string | null {
  const { raycaster, camera, scene } = state()
  raycaster.camera = camera
  raycaster.ray.origin.set(x, 400, z)
  raycaster.ray.direction.set(0, -1, 0)
  const handlersOf = (object: THREE.Object3D) =>
    (object as THREE.Object3D & { __r3f?: { handlers: { onPointerDown?: (e: ThreeEvent<PointerEvent>) => void } } }).__r3f?.handlers
  const first = raycaster.intersectObjects(scene.children, true).find((hit) => handlersOf(hit.object)?.onPointerDown)
  if (!first) return null
  for (const drag of [startEndDrag, startBendMove, startLinePull]) vi.mocked(drag).mockClear()
  handlersOf(first.object)?.onPointerDown?.({ stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>)
  const end = vi.mocked(startEndDrag).mock.calls[0]
  if (end) return `end:${end[2]}`
  const bend = vi.mocked(startBendMove).mock.calls[0]
  if (bend) return `waypoint:${bend[2]}`
  return vi.mocked(startLinePull).mock.calls.length > 0 ? 'mid' : 'another'
}

/** The line as the stage draws it: its two ends and the middle of each of its pieces. */
function drawn(): { ends: Vec2[]; middles: Vec2[] } {
  const points = drawnRoutes(doc()).get(LINE)!.points
  return { ends: [points[0], points[points.length - 1]], middles: points.slice(1).map((to, at) => ({ x: (points[at].x + to.x) / 2, z: (points[at].z + to.z) / 2 })) }
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  const file = phasesFixtureMoved()
  file.edges[LINE].waypoints = BENDS.map((point) => ({ ...point }))
  useDoc.getState().setDocument(file)
  useUI.setState({ viewMode: '2d', selection: { nodeIds: [], edgeIds: [LINE] } })
  useHandleState.setState({ ...IDLE })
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
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 1600, height: 1200, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
  act(() => {
    store = root.render(<EdgeHandles edgeId={LINE} />)
  })
  bridge.store = store
  frame()
  frame()
})

afterEach(() => {
  act(() => {
    useUI.getState().holdPhase(null)
    root.unmount()
  })
  bridge.store = null
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the handles of a bent connector of which an end stands elsewhere from a later phase on', () => {
  it('are its two ends, a dot on each bend point and a faint dot on a leg while the phase shown draws both ends where the file has them', () => {
    for (const phase of [null, FIXTURE_PHASES.today]) {
      if (phase) show(phase)
      expect(BENDS.map(taker)).toEqual(['waypoint:0', 'waypoint:1'])
      expect(drawn().ends.map(taker)).toEqual(['end:source', 'end:target'])
      expect(taker({ x: 240, z: 0 })).toBe('mid')
    }
  })

  it('are its two ends alone, on the line as it is drawn, while the phase shown draws an end elsewhere: no dot where a bend point of the file lies and no faint dot', () => {
    for (const phase of [FIXTURE_PHASES.pilot, FIXTURE_PHASES.scale]) {
      show(phase)
      expect(drawnRoutes(doc()).get(LINE)!.points.every((point) => point.z > 60)).toBe(true)
      expect(BENDS.map(taker)).toEqual([null, null])
      expect(drawn().ends.map(taker)).toEqual(['end:source', 'end:target'])
      const others = drawn().middles.map(taker).filter((handle) => handle !== null && !handle.startsWith('end:'))
      expect(others).toEqual([])
    }
    show(FIXTURE_PHASES.today)
    expect(BENDS.map(taker)).toEqual(['waypoint:0', 'waypoint:1'])
  })

  it('let a bend point in hand go at the press on a phase that sets it aside, and keep it in hand at a press that does not', () => {
    act(() => useHandleState.setState({ inHand: { edgeId: LINE, index: 0 } }))
    show(FIXTURE_PHASES.today)
    expect(useHandleState.getState().inHand).toEqual({ edgeId: LINE, index: 0 })
    show(FIXTURE_PHASES.pilot)
    expect(useHandleState.getState().inHand).toBeNull()
  })
})
