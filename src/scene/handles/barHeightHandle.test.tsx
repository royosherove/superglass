// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNode } from '../../model/defaults'
import { budget } from '../../model/testing/sankeys'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { Handles } from './Handles'
import { IDLE, useHandleState } from './handleStore'
import { heightText } from './readoutText'
import { visibleHandles } from './registry'

/**
 * Which handles a picked bar of a Sankey wears: the budget of the model's tests, laid out by the store, with a
 * plain box beside it. The real handles in a react-three-fiber scene with no graphics card behind it, under a
 * camera that looks down at a slant, so that an upright is seen as one.
 */
vi.mock('./hover', async (original) => ({ ...(await original<typeof import('./hover')>()), refreshHoverSoon: vi.fn() }))
/** The plates that the handles draw, by what each says: a plate itself needs a page to stand on. */
const plates = vi.hoisted(() => ({ said: [] as string[] }))
vi.mock('./Readout', () => ({
  Readout: ({ text }: { text: string }) => {
    plates.said.push(text)
    return null
  },
}))

extend(THREE as unknown as Parameters<typeof extend>[0])

const BOX = 'box'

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

/** The drawing with these shapes picked, their handles drawn and at rest. */
function pick(ids: readonly ID[], viewMode: '2d' | '3d'): void {
  const file = budget()
  file.nodes[BOX] = createNode({ id: BOX, layerId: file.layers[0].id, kind: 'box', x: 0, z: 700, label: 'Box' })
  useDoc.getState().setDocument(file)
  useUI.setState({ viewMode, selection: { nodeIds: [...ids], edgeIds: [] } })
  act(() => {
    store = root.render(<Handles />)
  })
  bridge.store = store
  const { camera } = state()
  const { x, z } = doc().nodes[ids[ids.length - 1]].position
  camera.position.set(x + 400, 500, z + 600)
  camera.lookAt(x, 0, z)
  camera.updateMatrixWorld()
  plates.said.length = 0
  frame()
  frame()
}

/** The handles on the stage by their ids, each family once: `resize` for the handles of the frame. */
const worn = (): string[] => [...new Set(visibleHandles().map(({ entry }) => entry.id.split(':')[0]))].sort()

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  useUI.setState({ tool: 'select', editing: null, gesture: null, exporting: false, diagramTransition: null, gizmo: true })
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
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
})

afterEach(() => {
  act(() => root.unmount())
  bridge.store = null
  useUI.setState({ viewMode: '2d', selection: { nodeIds: [], edgeIds: [] } })
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('a picked bar of a Sankey', () => {
  it('wears the handle of its height in the 3D view, as a box does, and its plate says how tall the bar is under a pointer that rests on it', () => {
    pick(['Rent'], '3d')
    expect(worn()).toContain('height')
    act(() => useHandleState.setState({ hovered: 'height' }))
    frame()
    expect(plates.said.filter((text) => text.startsWith(`${heightText(doc().nodes.Rent.size.height)}. `))).not.toEqual([])
    pick([BOX], '3d')
    expect(worn()).toContain('height')
  })

  it('wears no handle of the frame and no knob beside it: its Sankey lays how long and how thick it is, and it is not turned', () => {
    pick(['Rent'], '3d')
    expect(worn()).not.toContain('resize')
    expect(worn()).not.toContain('rotate')
    pick([BOX], '3d')
    expect(worn()).toEqual(expect.arrayContaining(['resize', 'rotate']))
  })

  it('wears no handle of its height in the 2D view, where no shape does', () => {
    pick(['Rent'], '2d')
    expect(worn()).not.toContain('height')
    pick([BOX], '2d')
    expect(worn()).not.toContain('height')
  })

  it('shares one handle of the height with the other bars and shapes that are picked with it', () => {
    pick(['Rent', 'Food', BOX], '3d')
    expect(worn().filter((id) => id === 'height')).toHaveLength(1)
    pick(['Rent', 'Food'], '3d')
    expect(worn()).toContain('height')
  })
})
