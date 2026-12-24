// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { EdgesView } from '../EdgesView'
import { EdgeMesh } from './EdgeMesh'
import type { HalfView } from './layout'

/**
 * Which connector is drawn as the mark of a selection, at work, in the film of a recording that asked to show
 * the tools of the canvas, in every other capture and in front of a room. The real view on a stage with no
 * graphics card behind it: a connector asks for its look once each time it is rendered, and the look is where
 * the colour and the weight of a selection are decided (look.ts), so what is held is what each connector asked
 * its look with, and how often.
 */
const asked = vi.hoisted(() => ({ with: new Map<string, { selected: boolean; hovered: boolean }>(), times: new Map<string, number>() }))
vi.mock('./look', async (original) => {
  const real = await original<typeof import('./look')>()
  const edgeLook: typeof real.edgeLook = (edge, background, state) => {
    asked.times.set(edge.id, (asked.times.get(edge.id) ?? 0) + 1)
    asked.with.set(edge.id, { selected: state.selected, hovered: state.hovered })
    return real.edgeLook(edge, background, state)
  }
  return { ...real, edgeLook }
})

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>

/** A row of shapes, each joined to the next: `count` connectors, `hose-0` first. */
function row(count: number): ArchDocument {
  const made = createDocument('hoses')
  const layerId = made.layers[0].id
  for (let at = 0; at <= count; at++) made.nodes[`tank-${at}`] = createNode({ id: `tank-${at}`, x: at * 320, z: 0, layerId })
  for (let at = 0; at < count; at++) made.edges[`hose-${at}`] = createEdge({ id: `hose-${at}`, source: `tank-${at}`, target: `tank-${at + 1}` })
  return made
}

const AT_WORK = { exporting: false, presenting: false, filmShowsTools: false, filmSelection: null, hoveredEdgeId: null }
const set = (state: Partial<ReturnType<typeof useUI.getState>>) => act(() => useUI.setState(state))
const person = (...edgeIds: string[]) => act(() => useUI.getState().select({ nodeIds: [], edgeIds }))
/** The film that asked to show the tools of the canvas draws a picture for which it laid these connectors. */
const film = (...edgeIds: string[]) => set({ exporting: true, filmShowsTools: true, filmSelection: { nodeIds: [], edgeIds } })
/** The connectors that are drawn as the mark of a selection, and those drawn as under the pointer. */
const marks = () => ({
  selected: [...asked.with].filter(([, look]) => look.selected).map(([id]) => id),
  underPointer: [...asked.with].filter(([, look]) => look.hovered).map(([id]) => id),
})

function show(doc: ArchDocument): void {
  act(() => useDoc.getState().setDocument(doc))
  act(() => void root.render(<EdgesView />))
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  asked.with.clear()
  asked.times.clear()
  useUI.getState().clearSelection()
  useUI.setState({ ...AT_WORK, appMode: 'basic' })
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
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true })
})

afterEach(() => {
  act(() => root.unmount())
  useUI.getState().clearSelection()
  useUI.setState(AT_WORK)
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the connector that is drawn as the mark of a selection', () => {
  beforeEach(() => show(row(3)))

  it('at work is the one that the person holds selected', () => {
    person('hose-1')
    expect(marks().selected).toEqual(['hose-1'])
  })

  it('in the film that asked is the one that the film laid, though the person holds none', () => {
    film('hose-2')
    expect(marks().selected).toEqual(['hose-2'])
  })

  it('in the film that asked is never the one that the person holds selected', () => {
    person('hose-0')
    film('hose-2')
    expect(marks().selected).toEqual(['hose-2'])
    film()
    expect(marks().selected).toEqual([])
  })

  it.each([
    ['a capture that did not ask, though a connector lies laid', { exporting: true, filmShowsTools: false, filmSelection: { nodeIds: [], edgeIds: ['hose-2'] } }],
    ['a capture that did not ask', { exporting: true }],
    ['front of a room', { presenting: true }],
  ])('is none in %s, though the person holds one', (_, bare) => {
    person('hose-1')
    set(bare)
    expect(marks().selected).toEqual([])
  })

  it.each([
    ['a capture that did not ask', { exporting: true }],
    ['the film that asked', { exporting: true, filmShowsTools: true, filmSelection: { nodeIds: [], edgeIds: ['hose-1'] } }],
  ])('no connector is drawn as under the pointer in %s: a recording holds none', (_, capture) => {
    set({ hoveredEdgeId: 'hose-1' })
    expect(marks().underPointer).toEqual(['hose-1'])
    set(capture)
    expect(marks().underPointer).toEqual([])
  })
})

describe('a connector of which one end is shown', () => {
  const HALF: HalfView = { shown: 'source', flat: true, spread: 240, sheet: 0 }

  it('is never the mark of a selection, in the film that laid it either', () => {
    const doc = row(1)
    act(() => useDoc.getState().setDocument(doc))
    const layerId = doc.layers[0].id
    film('hose-0')
    act(
      () =>
        void root.render(
          <EdgeMesh edge={doc.edges['hose-0']} route={getRoutes(doc).get('hose-0')!} background={doc.settings.background} sheets={[]} sourceLayerId={layerId} targetLayerId={layerId} flat interactive={false} plain factory={false} order={0} half={HALF} />,
        ),
    )
    expect(asked.with.get('hose-0')).toEqual({ selected: false, hovered: false })
  })
})

describe('among 200 connectors', () => {
  it('a change of what the film laid, from one connector to another, renders those 2 again and no other', () => {
    show(row(200))
    film('hose-7')
    expect(marks().selected).toEqual(['hose-7'])
    asked.times.clear()
    film('hose-120')
    expect(marks().selected).toEqual(['hose-120'])
    expect([...asked.times].sort()).toEqual([
      ['hose-120', 1],
      ['hose-7', 1],
    ])
  })
})
