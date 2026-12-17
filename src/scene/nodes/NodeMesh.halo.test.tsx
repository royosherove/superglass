// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode, Ref } from 'react'
import type { Mesh } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Where a whole shape wears a standing halo: the real shape in a scene with no graphics card behind it. What the
 * band is painted with is held by the rows of the band itself (src/scene/look).
 */

vi.mock('../../factory/stage', () => ({
  stationLook: () => ({ pulse: 0, emphasis: 1, now: null, badge: null, tint: null, mark: null }),
}))

vi.mock('../../sim/pulse', () => ({
  nodePulse: () => 0,
  nodeWorking: () => undefined,
  workingBeat: () => 1,
  flowIsAnimating: () => false,
}))

// The scene's text and lines need a graphics card and a font file: stand-ins with the same handles.
vi.mock('@react-three/drei', () => ({
  Text: ({ ref, children }: { ref?: Ref<Mesh>; children?: ReactNode }) => (
    <mesh ref={ref} name="text" userData={{ text: children }}>
      <meshBasicMaterial transparent />
    </mesh>
  ),
  Billboard: ({ children, position }: { children?: ReactNode; position?: [number, number, number] }) => <group position={position}>{children}</group>,
  Line: () => (
    <mesh name="line" raycast={() => null}>
      <meshBasicMaterial transparent depthTest={false} depthWrite={false} />
    </mesh>
  ),
}))

import { createDocument, createNode } from '../../model/defaults'
import type { NodeStyle, ShapeKind } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bareStage } from '../look/haloTestkit'
import type { BareStage } from '../look/haloTestkit'
import { SHAPE_HALO_NAME } from '../look/names'
import { NodeMesh } from './NodeMesh'

const NIGHT = '#0f2440'

let stage: BareStage

function mount(kind: ShapeKind, style: Partial<NodeStyle>): void {
  const doc = createDocument('Test')
  doc.settings.background = NIGHT
  doc.nodes.one = createNode({ id: 'one', kind, layerId: doc.layers[0].id, x: 0, label: 'One', style })
  useUI.setState({ appMode: 'basic', viewMode: '3d', hoveredNodeId: null, selection: { nodeIds: [], edgeIds: [] }, focusLayerIds: [], exporting: false, editing: null })
  act(() => useDoc.getState().setDocument(doc))
  stage = bareStage(NIGHT)
  stage.render(<NodeMesh id="one" />)
}

afterEach(() => stage.end())

describe('the standing halo of a whole shape', () => {
  it('is not there for a style with no glow, and a shape with no glow has no frame callback more than one that glows less one', () => {
    mount('box', {})
    expect(stage.named(SHAPE_HALO_NAME)).toHaveLength(0)
    const without = stage.state().internal.subscribers.length
    stage.end()
    mount('box', { glow: 0.8 })
    expect(stage.state().internal.subscribers.length).toBe(without + 1)
  })

  it('is one band inside the group of its shape, drawn', () => {
    mount('box', { glow: 0.8 })
    const bands = stage.named(SHAPE_HALO_NAME)
    expect(bands).toHaveLength(1)
    expect(bands[0].parent?.name).toBe('node:one')
    expect(bands[0].visible).toBe(true)
  })

  it('lies at the height of the top of its shape', () => {
    mount('box', { glow: 0.8 })
    const [band] = stage.named<Mesh>(SHAPE_HALO_NAME)
    const { height } = useDoc.getState().doc.nodes.one.size
    expect(height).toBeGreaterThan(1)
    expect(band.geometry.getAttribute('position').array[1]).toBe(height)
  })

  it('is not worn by a text shape', () => {
    mount('text', { glow: 0.8 })
    expect(stage.named(SHAPE_HALO_NAME)).toHaveLength(0)
  })

  it('is taken away with the glow', () => {
    mount('box', { glow: 0.8 })
    const { doc } = useDoc.getState()
    const { glow: _was, ...style } = doc.nodes.one.style
    act(() => useDoc.getState().setDocument({ ...doc, nodes: { one: { ...doc.nodes.one, style } } }))
    stage.frame()
    expect(stage.named(SHAPE_HALO_NAME)).toHaveLength(0)
  })
})
