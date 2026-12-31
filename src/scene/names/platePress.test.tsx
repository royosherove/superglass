// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore, ThreeEvent } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MONO_ADVANCE } from '../../look/mono'
import { createDocument, createNode } from '../../model/defaults'
import { thereIn } from '../../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixtureMoved } from '../../model/phasesFixture'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useVisuals } from '../interaction/visuals'
import { namesUnderHandles, sayNamesUnderPoint } from './index'
import type { NameWords } from './namePaint'
import { nameBlock } from './nameRules'
import type { Pt } from './nameRules'
import { NAME_AHEAD, onPlate, pointedByItsName, useNamePointer } from './platePress'

/**
 * The pointer on the plate that a name is read on: which part of a plate takes it, and what the group of the plates
 * answers the scene's own ray with. The plates themselves are laid out by `ShapeNames.tsx`; here each is a box that the
 * test says. That a press on a drawn plate is a press on its shape is held in the browser (e2e/press-on-plate.spec.ts).
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

describe('the part of a plate that takes the pointer', () => {
  const size = 10
  const letters = (count: number): number => count * MONO_ADVANCE * size
  // Two lines in the monospace font, whose width needs no canvas: ten letters over four.
  const words = { lines: ['Bread oven', 'warm'], size, bold: false, italic: false, mono: true, type: undefined, align: 'center', tab: null } satisfies Partial<NameWords>
  const block = nameBlock([letters(10), letters(4)], size)
  const box = { x: 100, y: 50, ...block }
  const at = (x: number, y: number): boolean => onPlate({ x: 100 + x, y: 50 + y }, box, words)

  it('is its words, line by line, and not the soft rim round them, through which what is behind is seen', () => {
    expect(at(letters(9), 6)).toBe(true)
    expect(at(letters(3), 18)).toBe(true)
    expect(at(0, 6)).toBe(true)
    expect(at(-2, 6)).toBe(false)
    expect(at(letters(3), block.height + 2)).toBe(false)
  })

  it('is not the room beside a short line: what is seen there keeps the pointer', () => {
    expect(at(letters(8), 18)).toBe(false)
  })

  it('is the tab under a title too', () => {
    const tab = { left: -20, top: -10, right: block.width + 20, bottom: block.height + 5, round: [0, 0, 0, 0] as [number, number, number, number], paint: '#223344' }
    expect(onPlate({ x: 85, y: 45 }, box, { ...words, tab })).toBe(true)
    expect(onPlate({ x: 85, y: 45 }, box, words)).toBe(false)
  })
})

describe('the plates before the ray of the pointer', () => {
  let root: ReconcilerRoot<HTMLCanvasElement>
  let store: RootStore
  let hears: ReturnType<typeof useNamePointer>
  let takeBack = (): void => {}
  /** Where the plate of a shape is, in pixels of the stage. */
  let plates: Record<ID, { x: number; y: number }>
  /** The shape whose name stands there only while it is pointed at. */
  let came: ID | null
  const ui = () => useUI.getState()

  function Plates() {
    hears = useNamePointer()
    return (
      <group name="shape-names" {...hears}>
        <group name="name:oven" />
        <group name="name:counter" />
        <group name={`name:${FIXTURE_MOVED.shape}`} />
      </group>
    )
  }

  /** What the scene's ray meets at a point of the stage of 800 by 600. */
  function met({ x, y }: Pt): THREE.Intersection[] {
    const { scene, camera } = store.getState()
    camera.updateMatrixWorld()
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(new THREE.Vector2((x / 800) * 2 - 1, -(y / 600) * 2 + 1), camera)
    return raycaster.intersectObject(scene.getObjectByName('shape-names')!, true)
  }
  const event = (hit: THREE.Intersection, type: string): ThreeEvent<PointerEvent> & ThreeEvent<MouseEvent> =>
    ({ ...hit, nativeEvent: new MouseEvent(type, { button: 0 }), stopPropagation: vi.fn() }) as unknown as ThreeEvent<PointerEvent> & ThreeEvent<MouseEvent>
  const move = (at: Pt): void => hears.onPointerMove(event(met(at)[0], 'pointermove'))

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    const doc = createDocument('bakery')
    for (const [id, x] of [
      ['oven', 0],
      ['counter', 300],
    ] as const)
      doc.nodes[id] = createNode({ id, kind: 'box', x, z: 40, layerId: doc.layers[0].id })
    useDoc.getState().setDocument(doc)
    useUI.setState({ tool: 'select', viewMode: '3d', selection: { nodeIds: [], edgeIds: [] }, hoveredNodeId: null, hoveredEdgeId: null, focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, exporting: false, gesture: null, diagramTransition: null, presenting: false })
    useVisuals.setState({ onWork: false })
    plates = { oven: { x: 200, y: 100 }, counter: { x: 500, y: 100 } }
    came = null
    takeBack = sayNamesUnderPoint((at, answers) => Object.keys(plates).find((id) => Math.abs(plates[id].x - at.x) <= 30 && Math.abs(plates[id].y - at.y) <= 8 && answers(id, id === came)) ?? null)
    const canvas = document.createElement('canvas')
    root = createRoot(canvas)
    const gl = {
      render: () => {},
      setSize: () => {},
      setPixelRatio: () => {},
      getPixelRatio: () => 1,
      dispose: () => {},
      domElement: canvas,
      shadowMap: { enabled: false, type: 1, needsUpdate: false },
      xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
    } as unknown as WebGLRenderer
    void root.configure({ gl, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, camera: { position: [300, 400, 500] } })
    act(() => {
      store = root.render(<Plates />)
    })
  })

  afterEach(() => {
    takeBack()
    act(() => root.unmount())
  })

  it('answer before every body and every line, and behind the handles, with the plate of the shape', () => {
    const [hit, ...more] = met({ x: 210, y: 104 })
    expect(more).toEqual([])
    expect(hit.object.name).toBe('name:oven')
    expect(hit.distance).toBe(NAME_AHEAD)
    expect(NAME_AHEAD).toBeLessThan(0)
    // A drag from there goes along the ground of the shape.
    expect(hit.point.toArray()).toEqual([0, 0, 40])
  })

  it('go by where a shape is drawn while a phase holds the stage in which it stands elsewhere', () => {
    const doc = phasesFixtureMoved()
    useDoc.getState().setDocument(doc)
    plates = { [FIXTURE_MOVED.shape]: { x: 200, y: 100 } }
    const { shapes, gone } = thereIn(doc, FIXTURE_PHASES.pilot, null)
    act(() => ui().holdPhase({ phase: FIXTURE_PHASES.pilot, shapes, gone }))
    const { x, z } = met({ x: 200, y: 100 })[0].point
    act(() => ui().holdPhase(null))
    expect({ x, z }).toEqual(FIXTURE_MOVED.later[0].position)
  })

  it('keep the pointer where a name was pressed for as long as it rests there, whatever has come up over it since', () => {
    const { camera } = store.getState()
    const at = { x: 210, y: 104 }
    const rayAt = ({ x, y }: Pt): THREE.Ray => {
      const raycaster = new THREE.Raycaster()
      raycaster.setFromCamera(new THREE.Vector2((x / 800) * 2 - 1, -(y / 600) * 2 + 1), camera)
      return raycaster.ray
    }
    /** Whether a handle that came up at that point of the stage steps aside. */
    const keeps = (point: Pt): boolean => namesUnderHandles().keepsPress(rayAt(point), camera)
    expect(keeps(at)).toBe(false)
    // The Hand tool takes no shape in hand: what is asked here is the pointer's place alone.
    act(() => useUI.setState({ tool: 'hand' }))
    hears.onPointerDown(event(met(at)[0], 'pointerdown'))
    expect(keeps(at)).toBe(true)
    expect(keeps({ x: 211, y: 105 })).toBe(true)
    // The name of the first click has the second, also where it has stepped off and another stands there now.
    plates = { counter: { x: 210, y: 104 } }
    expect(met(at)[0].object.name).toBe('name:oven')
    // Once the pointer has gone on, coming back is a new press.
    expect(keeps({ x: 216, y: 104 })).toBe(false)
    expect(keeps(at)).toBe(false)
    expect(met(at)[0].object.name).toBe('name:counter')
  })

  it('leave the pointer to another shape behind a name that came or moved because its shape is pointed at or selected', () => {
    const { camera } = store.getState()
    camera.updateMatrixWorld()
    const seen = new THREE.Vector3(300, 0, 40).project(camera)
    const middle = { x: ((seen.x + 1) / 2) * 800, y: ((1 - seen.y) / 2) * 600 }
    plates = { oven: middle }
    came = 'oven'
    expect(met(middle)).toEqual([])
    came = null
    expect(met(middle)[0].object.name).toBe('name:oven')
    came = 'oven'
    // With no other shape behind it, the name has the pointer.
    plates = { oven: { x: 60, y: 60 } }
    expect(met(plates.oven)[0].object.name).toBe('name:oven')
  })

  it('answer nothing beside a plate, where work of a run is, and for a shape that is out of reach', () => {
    expect(met({ x: 350, y: 100 })).toEqual([])
    useVisuals.setState({ onWork: true })
    expect(met({ x: 200, y: 100 })).toEqual([])
    useVisuals.setState({ onWork: false })
    useUI.setState({ shownNodeIds: ['counter'] })
    expect(met({ x: 200, y: 100 })).toEqual([])
    expect(met({ x: 500, y: 100 })).toHaveLength(1)
  })

  it('make their shape the one pointed at, from one plate onto the next too, until the pointer leaves', () => {
    move({ x: 200, y: 100 })
    expect([ui().hoveredNodeId, pointedByItsName()]).toEqual(['oven', 'oven'])
    move({ x: 500, y: 100 })
    expect([ui().hoveredNodeId, pointedByItsName()]).toEqual(['counter', 'counter'])
    hears.onPointerOut()
    expect([ui().hoveredNodeId, pointedByItsName()]).toEqual([null, null])
  })

  it('stop a press and a click there, so that nothing behind the plate hears of them', () => {
    for (const door of ['onPointerDown', 'onClick'] as const) {
      const pressed = event(met({ x: 200, y: 100 })[0], 'pointerdown')
      hears[door](pressed)
      expect(pressed.stopPropagation).toHaveBeenCalled()
    }
  })

  it('keep the pointer where the name has stepped away from under it, and no longer once the pointer, the camera or the shape went elsewhere', () => {
    const at = { x: 200, y: 100 }
    /** The pointer comes onto the name, which steps away as its shape is taken in hand. */
    const steppedAway = (): void => {
      plates.oven = { ...at }
      met(at)
      plates.oven = { x: 200, y: 160 }
      expect(met(at)[0]?.object.name).toBe('name:oven')
    }
    steppedAway()
    expect(met({ x: 260, y: 100 })).toEqual([])
    expect(met(at)).toEqual([])
    steppedAway()
    store.getState().camera.position.x += 5
    expect(met(at)).toEqual([])
    steppedAway()
    useDoc.getState().updateNode('oven', { label: 'Stove' })
    expect(met(at)).toEqual([])
  })
})
