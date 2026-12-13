// @vitest-environment jsdom
import { advance, createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The layout of the drawn ones, as it is: counted, so that a row can say that the view laid nothing out anew.
vi.mock('../../../geometry/homeLoopLayout', async (original) => {
  const real = await original<typeof import('../../../geometry/homeLoopLayout')>()
  return { ...real, layoutHomeLoops: vi.fn(real.layoutHomeLoops) }
})

import { HOME_LOOP_DRAFT, layoutHomeLoops } from '../../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../../geometry/homeLoopLayout'
import { createNode } from '../../../model/defaults'
import type { NewNodeInput } from '../../../model/defaults'
import { nodeBaseY, nodeTopY } from '../../../model/geometry'
import { homeLoopsOf } from '../../../model/homeLoop'
import type { NodeItem } from '../../../model/types'
import { loadSample } from '../../../samples'
import { useSim } from '../../../sim/simStore'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { archHeights } from '../../../geometry/homeLoopArch'
import { archedHomeLoop, drawnHomeLoop, HOME_LOOP_SHADOW, SHADOW_DASHES } from '../../homeLoops/drawn'
import type { DrawnHomeLoop } from '../../homeLoops/drawn'
import { HomeLoopsView } from '../../homeLoops/HomeLoopsView'
import { outlineOnStage } from '../footprint'
import { useVisuals } from '../visuals'
import { HomeLoopDraft } from './HomeLoopDraft'

/** The ghost of a drag on the stage, with no graphics card behind it: beside the three drawn ones of the testing example. */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore

const scene = () => store.getState().scene
const ghost = () => scene().getObjectByName('home-loop-draft')
/** The ids of the drawn ones, by the table that hangs on their group. */
const table = (): string[] => [...((scene().getObjectByName('home-loops')?.userData.homeLoopsDrawn as Map<string, unknown> | undefined) ?? new Map()).keys()]
const frame = (): void => act(() => advance(performance.now()))

/** What the ghost is made of: its lines (the ring on a shape is one too) and its arrowheads. */
function parts(): { lines: number; heads: number } {
  const all = { lines: 0, heads: 0 }
  ghost()?.traverse((part) => {
    if ((part as { isLineSegments2?: boolean }).isLineSegments2) all.lines++
    else if ((part as THREE.Mesh).isMesh) all.heads++
  })
  return all
}

/** The ghost from the home of the example to a place far south-east of it, as a drag draws it. */
function toAPlace(): { homeId: string; drawn: DrawnHomeLoop } {
  const { doc } = useDoc.getState()
  const homeId = homeLoopsOf(doc)[0].home
  const home = doc.nodes[homeId]
  const at = { x: home.position.x + 500, z: home.position.z + 420 }
  const laid = layoutHomeLoops(doc, { draft: { home: homeId, end: { at } } }).get(HOME_LOOP_DRAFT) as LaidHomeLoop
  return { homeId, drawn: drawnHomeLoop(laid, home, null, '#ffb000', doc.settings.background, 0) }
}

beforeEach(() => {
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
  useDoc.getState().setDocument(loadSample('loops')!)
  useUI.setState({ viewMode: '2d', shownNodeIds: null, focusLayerIds: [], pickedHomeLoopId: null, presenting: false, exporting: false })
  useVisuals.setState({ homeLoopDraft: null })
  act(() => {
    store = root.render(
      <>
        <HomeLoopsView />
        <HomeLoopDraft />
      </>,
    )
  })
})

afterEach(() => {
  act(() => useSim.setState({ playing: false }))
  act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the ghost of a drag from a connection dot', () => {
  it('at rest the scene holds nothing of it; in a drag one line and its two arrowheads, and it is gone at the release', () => {
    expect(ghost()).toBeUndefined()
    const { homeId, drawn } = toAPlace()
    expect(drawn.heads).toHaveLength(2)
    act(() => useVisuals.setState({ homeLoopDraft: { homeId, over: null, drawn } }))
    frame()
    expect(parts()).toEqual({ lines: 1, heads: 2 })
    // What ends a drag takes the field away, and the ghost goes with it.
    act(() => useVisuals.setState({ homeLoopDraft: null }))
    expect(ghost()).toBeUndefined()
  })

  it('over a shape that can be the end the shape wears the ring; over one that cannot, and over none, there is no ring', () => {
    const { homeId, drawn } = toAPlace()
    const endId = homeLoopsOf(useDoc.getState().doc)[0].end
    act(() => useVisuals.setState({ homeLoopDraft: { homeId, over: { endId, why: null }, drawn } }))
    expect(parts()).toEqual({ lines: 2, heads: 2 })
    act(() => useVisuals.setState({ homeLoopDraft: { homeId, over: { endId, why: 'taken' }, drawn } }))
    expect(parts()).toEqual({ lines: 1, heads: 2 })
    // Over the shape it is drawn out of nothing is drawn.
    act(() => useVisuals.setState({ homeLoopDraft: { homeId, over: null, drawn: null } }))
    expect(parts()).toEqual({ lines: 0, heads: 0 })
  })

  it('the ghost is no loop of the table, has no traveller, and no drawn one is laid out anew while it is drawn', () => {
    const drawnOnes = table()
    expect(drawnOnes).toHaveLength(3)
    const { homeId, drawn } = toAPlace()
    const laidOut = vi.mocked(layoutHomeLoops).mock.calls.length
    act(() => useSim.setState({ playing: true }))
    act(() => useVisuals.setState({ homeLoopDraft: { homeId, over: null, drawn } }))
    frame()
    frame()
    expect(table()).toEqual(drawnOnes)
    expect(parts()).toEqual({ lines: 1, heads: 2 })
    expect(layoutHomeLoops).toHaveBeenCalledTimes(laidOut)
    // It takes no pointer: nothing of it answers a ray.
    const hits: THREE.Intersection[] = []
    ghost()?.traverse((part) => (part as THREE.Mesh).raycast?.(new THREE.Raycaster(new THREE.Vector3(0, 500, 0), new THREE.Vector3(0, -1, 0)), hits))
    expect(hits).toEqual([])
  })

  describe('over empty space, with the shape that a release adds', () => {
    type Outline = { isLineSegments2?: boolean; type: string; material: { color: THREE.Color; linewidth: number; worldUnits: boolean }; geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } } }
    const placeholder = () => ghost()?.getObjectByName('home-loop-placeholder')
    /** What the placeholder holds under its group, each thing with the points it runs through: x, y, z of the start of every piece of a closed line. */
    function held(): { line: boolean; points: number[]; material: Outline['material'] }[] {
      const all: ReturnType<typeof held> = []
      placeholder()?.traverse((part) => {
        const one = part as unknown as Outline
        if (part === placeholder()) return
        const numbers = one.isLineSegments2 ? Array.from(one.geometry.attributes.instanceStart.data.array) : []
        all.push({ line: one.isLineSegments2 === true, points: numbers.filter((_, at) => at % 6 < 3), material: one.material })
      })
      return all
    }
    /** A shape to be on the layer of the home, far south-east of it, where the ghost of `toAPlace` ends. */
    function shapeToBe(input: Partial<NewNodeInput> = {}): NodeItem {
      const { doc } = useDoc.getState()
      const home = doc.nodes[homeLoopsOf(doc)[0].home]
      return createNode({ layerId: home.layerId, x: home.position.x + 500, z: home.position.z + 420, ...input })
    }
    /** A drag over empty space as the stage is handed it: the ghost and the shape that a release adds, lit in the colour of the ghost. */
    function pull(shape: NodeItem, { homeId, drawn } = toAPlace()): DrawnHomeLoop {
      act(() => useVisuals.setState({ homeLoopDraft: { homeId, over: null, drawn, overEmpty: true, adds: { shape, color: drawn.color } } }))
      frame()
      return drawn
    }
    const expectSameLine = (points: readonly number[], outline: readonly number[]): void => {
      expect(points).toHaveLength(outline.length)
      points.forEach((value, at) => expect(value).toBeCloseTo(outline[at], 2))
    }

    it.each([
      ['a box', {}],
      ['a diamond that is turned and lifted', { kind: 'diamond', rotation: 30, lift: 12 }],
    ] as const)('the placeholder is the outline of the shape to be at its base and at its top, in the colour of the ghost line, after that line: %s', (_which, input) => {
      const shape = shapeToBe(input)
      const drawn = pull(shape)
      const { doc } = useDoc.getState()
      const [base, top] = held()
      expect(held()).toHaveLength(2)
      expectSameLine(base.points, outlineOnStage(shape, nodeBaseY(doc, shape)))
      expectSameLine(top.points, outlineOnStage(shape, nodeTopY(doc, shape)))
      expect(nodeTopY(doc, shape) - nodeBaseY(doc, shape)).toBe(shape.size.height)
      for (const { material } of held()) {
        expect(material.color.getHexString()).toBe(new THREE.Color(drawn.color).getHexString())
        expect([material.linewidth, material.worldUnits]).toEqual([2, false])
      }
      // The line of the ghost is still the first thing drawn of it, and the placeholder the last.
      expect((ghost()?.children[0] as { isLineSegments2?: boolean } | undefined)?.isLineSegments2).toBe(true)
      expect(ghost()?.children.at(-1)).toBe(placeholder())
      expect(parts()).toEqual({ lines: 3, heads: 2 })
    })

    it('it has no fill and takes no ray: lines alone, and one line where the shape lies flat', () => {
      const shape = shapeToBe()
      pull(shape)
      expect(held().map((part) => part.line)).toEqual([true, true])
      const hits: THREE.Intersection[] = []
      const down = new THREE.Raycaster(new THREE.Vector3(shape.position.x, 500, shape.position.z - shape.size.depth / 2), new THREE.Vector3(0, -1, 0))
      placeholder()?.traverse((part) => (part as THREE.Mesh).raycast?.(down, hits))
      expect(hits).toEqual([])
      pull(shapeToBe({ size: { width: 160, depth: 80, height: 4 } }))
      expect(held().map((part) => part.line)).toEqual([true])
    })

    it('it is the same lines in the 2D and in the 3D view', () => {
      pull(shapeToBe({ kind: 'diamond', rotation: 30, lift: 12 }))
      const flat = held().map((part) => part.points)
      expect(flat).toHaveLength(2)
      act(() => useUI.setState({ viewMode: '3d' }))
      frame()
      expect(held().map((part) => part.points)).toEqual(flat)
    })

    it('at rest and over a shape the scene holds none', () => {
      expect(placeholder()).toBeUndefined()
      const { homeId, drawn } = toAPlace()
      const endId = homeLoopsOf(useDoc.getState().doc)[0].end
      for (const why of [null, 'taken'] as const) {
        act(() => useVisuals.setState({ homeLoopDraft: { homeId, over: { endId, why }, drawn } }))
        expect(placeholder()).toBeUndefined()
      }
      pull(shapeToBe())
      expect(placeholder()).toBeDefined()
      act(() => useVisuals.setState({ homeLoopDraft: null }))
      expect(scene().getObjectByName('home-loop-placeholder')).toBeUndefined()
    })

    it('with a placeholder standing no drawn loop is laid out anew and nothing travels to it', () => {
      const drawnOnes = table()
      const pulled = toAPlace()
      const laidOut = vi.mocked(layoutHomeLoops).mock.calls.length
      act(() => useSim.setState({ playing: true }))
      pull(shapeToBe(), pulled)
      frame()
      frame()
      expect(table()).toEqual(drawnOnes)
      expect(layoutHomeLoops).toHaveBeenCalledTimes(laidOut)
      // The ghost and the two outlines, and nothing more: no traveller is on its way to the shape to be.
      expect(parts()).toEqual({ lines: 3, heads: 2 })
      expect(held()).toHaveLength(2)
    })
  })

  it('a ghost that stands up as an arch has one line more: the thin dashed line on the floor under it, in its own colour', () => {
    const { doc } = useDoc.getState()
    const [loop] = homeLoopsOf(doc)
    const laid = layoutHomeLoops(doc).get(loop.id) as LaidHomeLoop
    const drawn = archedHomeLoop(laid, doc.nodes[loop.home], doc.nodes[loop.end], '#ffb000', doc.settings.background, 0, archHeights(doc, laid))
    expect(drawn.shadow?.pieces.length).toBeGreaterThan(0)
    act(() => useVisuals.setState({ homeLoopDraft: { homeId: loop.home, over: null, drawn } }))
    frame()
    expect(parts()).toEqual({ lines: 2, heads: drawn.heads.length })
    const dashed: { material: { dashSize: number; gapSize: number; linewidth: number; color: THREE.Color; depthTest: boolean }; geometry: { attributes: { instanceStart: { count: number } } } }[] = []
    ghost()?.traverse((part) => {
      const line = part as unknown as (typeof dashed)[number] & { isLineSegments2?: boolean; material: { dashed: boolean } }
      if (line.isLineSegments2 && line.material.dashed) dashed.push(line)
    })
    expect(dashed).toHaveLength(1)
    const [{ material, geometry }] = dashed
    expect(geometry.attributes.instanceStart.count).toBe((drawn.shadow?.pieces.length ?? 0) / 2)
    expect(material.linewidth).toBe(HOME_LOOP_SHADOW.width)
    expect(material.dashSize).toBe(SHADOW_DASHES.dash * HOME_LOOP_SHADOW.width)
    expect(material.gapSize).toBe(SHADOW_DASHES.gap * HOME_LOOP_SHADOW.width)
    expect(material.color.getHexString()).toBe(new THREE.Color(drawn.shadow?.color).getHexString())
    expect(material.depthTest).toBe(false)
  })
})
