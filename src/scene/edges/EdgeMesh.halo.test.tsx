// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeStyle } from '../../model/types'
import { act } from 'react'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { CONNECTOR_HALO, HALOS_MOST } from '../../look/glow'
import { CONNECTOR_HALO_NAME } from '../look/names'
import { bareStage } from '../look/haloTestkit'
import type { BareStage } from '../look/haloTestkit'
import type { HalfView } from './layout'
import type { EdgeLineObject } from './lineMaterial'

/**
 * Where a whole connector wears a standing halo: the real component in a scene with no graphics card behind it.
 * What the halo is painted with is held by the rows of the halo itself (src/scene/look).
 */

vi.mock('../../factory', async (original) => ({
  ...(await original<typeof import('../../factory')>()),
  connectorLook: () => ({ tint: null, emphasis: 1, glow: 0 }),
  stagePicture: () => null,
}))

vi.mock('@react-three/drei', async (original) => ({
  ...(await original<typeof import('@react-three/drei')>()),
  // The text of a label needs a graphics card: its room on the line is what these rows read.
  Text: () => null,
}))

import { EdgeMesh } from './EdgeMesh'

const NIGHT = '#0f2440'

let stage: BareStage
let doc: ArchDocument

function mount(style: Partial<EdgeStyle>, half?: HalfView): void {
  doc = createDocument('mesh')
  doc.settings.background = NIGHT
  const layer = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: layer })
  doc.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: layer })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label: 'reads', style })
  act(() => useDoc.getState().setDocument(doc))
  const route = getRoutes(doc).get('ab')
  if (!route) throw new Error('the connector has no route')
  stage = bareStage(NIGHT)
  stage.render(
    <EdgeMesh edge={doc.edges.ab} route={route} background={NIGHT} sheets={[]} sourceLayerId={layer} targetLayerId={layer} flat interactive={false} plain={false} factory={false} order={0} half={half} />,
  )
}

/** The pieces of a fat line, each as [x of its start, x of its end]. */
function pieces(line: EdgeLineObject): Array<[number, number]> {
  const { array } = (line.geometry.getAttribute('instanceStart') as unknown as { data: { array: ArrayLike<number> } }).data
  const found: Array<[number, number]> = []
  for (let i = 0; i + 5 < array.length; i += 6) found.push([Math.min(array[i], array[i + 3]), Math.max(array[i], array[i + 3])])
  return found
}

function covers(line: EdgeLineObject, x: number): boolean {
  return pieces(line).some(([from, to]) => from <= x && x <= to)
}

afterEach(() => stage.end())

describe('the standing halo of a whole connector', () => {
  it('is not there for a style with no glow: the connector is its one line, as ever', () => {
    mount({})
    expect(stage.named(CONNECTOR_HALO_NAME)).toHaveLength(0)
    expect(stage.lines()).toHaveLength(1)
  })

  it('is not there while as many selected shapes as the bound allows glow before it, and is back when they are let go', () => {
    mount({ glow: 0.8 })
    const others = Array.from({ length: HALOS_MOST }, (_, at) => createNode({ id: `other${at}`, x: 0, z: 400 * (at + 1), layerId: doc.layers[0].id, style: { glow: 0.8 } }))
    act(() => useDoc.getState().setDocument({ ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(others.map((node) => [node.id, node])) } }))
    stage.frame()
    expect(stage.named(CONNECTOR_HALO_NAME)).toHaveLength(CONNECTOR_HALO.bands.length)
    act(() => useUI.setState({ selection: { nodeIds: others.map((node) => node.id), edgeIds: [] } }))
    stage.frame()
    expect(stage.named(CONNECTOR_HALO_NAME)).toHaveLength(0)
    act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] } }))
    stage.frame()
    expect(stage.named(CONNECTOR_HALO_NAME)).toHaveLength(CONNECTOR_HALO.bands.length)
  })

  it('is its bands and the one line for a style that says glow', () => {
    mount({ glow: 0.8 })
    const bands = stage.named<EdgeLineObject & import('three').Object3D>(CONNECTOR_HALO_NAME)
    expect(bands).toHaveLength(CONNECTOR_HALO.bands.length)
    expect(bands.every((band) => band.visible)).toBe(true)
    expect(stage.lines()).toHaveLength(CONNECTOR_HALO.bands.length + 1)
  })

  it('runs along the whole way with no gap at the text, where the line has one', () => {
    mount({ glow: 0.8 })
    const bands = stage.named<EdgeLineObject & import('three').Object3D>(CONNECTOR_HALO_NAME)
    const line = stage.lines<EdgeLineObject & import('three').Object3D>().find((object) => object.name !== CONNECTOR_HALO_NAME)
    if (!line) throw new Error('the connector has no line')
    const ends = pieces(bands[0]).flat()
    const middle = (Math.min(...ends) + Math.max(...ends)) / 2
    expect(covers(line, middle)).toBe(false)
    for (const band of bands) expect(covers(band, middle)).toBe(true)
  })

  it('goes where the connector goes: it stands in the group of its connector', () => {
    mount({ glow: 0.8 })
    for (const band of stage.named(CONNECTOR_HALO_NAME)) expect(band.parent?.name).toBe('edge:ab')
  })

  it('is not worn by a connector of which one end is shown: its line fades along its length', () => {
    mount({ glow: 0.8 }, { shown: 'source', flat: true, spread: 240, sheet: 0 })
    expect(stage.named(CONNECTOR_HALO_NAME)).toHaveLength(0)
  })

  it('brings one frame callback, and a connector with no glow has none more than before', () => {
    mount({})
    const without = stage.state().internal.subscribers.length
    stage.end()
    mount({ glow: 0.8 })
    expect(stage.state().internal.subscribers.length).toBe(without + 1)
  })

  it('is taken away with the glow', () => {
    mount({ glow: 0.8 })
    const route = getRoutes(doc).get('ab')
    if (!route) throw new Error('the connector has no route')
    const layer = doc.layers[0].id
    const plain = createEdge({ id: 'ab', source: 'a', target: 'b', label: 'reads' })
    stage.render(<EdgeMesh edge={plain} route={route} background={NIGHT} sheets={[]} sourceLayerId={layer} targetLayerId={layer} flat interactive={false} plain={false} factory={false} order={0} />)
    expect(stage.named(CONNECTOR_HALO_NAME)).toHaveLength(0)
  })
})
