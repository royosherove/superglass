// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { Object3D, WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../factory'
import { dragOfShapes, getRoutes, MOVED_ROUTE_NEARNESS, ROUTES_IN_PARTS } from '../geometry/routing'
import { makeDoc } from '../geometry/testing/drawing'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { leavingId } from './edges/leavesInside'
import { DIMMED_OPACITY, GHOST_IN_3D, MIN_LINE_PX } from './edges/look'
import { CUT_MS } from './layerDive'
import { worldPerPixel } from './edges/screen'
import { bridge } from './bridge'
import { EdgesView } from './EdgesView'
import { useRim } from './inside/rimState'
import { shapesMoved } from './shapesMoved'

/** How often each connector was rendered: a connector asks for its look once each time it is. */
const rendered = vi.hoisted(() => new Map<string, number>())
vi.mock('./edges/look', async (original) => {
  const real = await original<typeof import('./edges/look')>()
  const edgeLook: typeof real.edgeLook = (edge, ...rest) => {
    rendered.set(edge.id, (rendered.get(edge.id) ?? 0) + 1)
    return real.edgeLook(edge, ...rest)
  }
  return { ...real, edgeLook }
})

/**
 * What a run and a lens ask of the connectors is read as they are drawn, not through React, so a change of
 * lens touches no scene property that would ask for a frame by itself (docs/design/ai-factory-spec.md 2.7,
 * 6.2): `EdgesView` asks. The real component on a stage with no graphics card behind it and a drawing with no
 * connectors: what is checked is that a frame is asked for, and when. And it is the view that tells every
 * connector which interface is open: with a drawing of one call, how wide its line is zoomed out in each.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
/** How many frames were asked for since the stage was last looked at. */
let asked = 0

/** How many frames `act` made the view ask for. */
function asksFor(change: () => void): number {
  asked = 0
  act(change)
  return asked
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().newDocument('edges')
  useUI.setState({ appMode: 'factory', factoryView: 'build', lens: { build: 'none', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' } })
  useRun.setState({ lensGroups: null })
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
  act(() => {
    store = root.render(null)
  })
  // Every frame the view asks for is counted, and asked for as before.
  const invalidate = store.getState().invalidate
  store.setState({
    invalidate: (...args: Parameters<typeof invalidate>) => {
      asked++
      invalidate(...args)
    },
  })
  act(() => {
    root.render(<EdgesView />)
  })
})

afterEach(() => {
  act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the connectors ask for a frame', () => {
  it('when the lens of the open view changes, each time', () => {
    expect(asksFor(() => useUI.getState().setLens('memory'))).toBeGreaterThan(0)
    expect(asksFor(() => useUI.getState().setLens('people'))).toBeGreaterThan(0)
    expect(asksFor(() => useUI.getState().setLens('none'))).toBeGreaterThan(0)
  })

  it('when the groups of the lens that are lit alone change', () => {
    act(() => useUI.getState().setLens('memory'))
    expect(asksFor(() => useRun.setState({ lensGroups: ['reads'] }))).toBeGreaterThan(0)
    expect(asksFor(() => useRun.setState({ lensGroups: ['reads', 'writes'] }))).toBeGreaterThan(0)
    expect(asksFor(() => useRun.setState({ lensGroups: null }))).toBeGreaterThan(0)
  })

  it('when the interface changes, as before', () => {
    expect(asksFor(() => useUI.getState().setAppMode('basic'))).toBeGreaterThan(0)
    expect(asksFor(() => useUI.getState().setAppMode('factory'))).toBeGreaterThan(0)
  })

  it('and not for what changes nothing a connector reads: the same lens again, the lens of a view that is not open', () => {
    act(() => useUI.getState().setLens('memory'))
    expect(asksFor(() => useUI.getState().setLens('memory'))).toBe(0)
    expect(asksFor(() => useUI.setState({ lens: { ...useUI.getState().lens, observe: 'cost' } }))).toBe(0)
    // The view that opens has another lens: that is a change of what the connectors read.
    expect(asksFor(() => useUI.setState({ factoryView: 'observe' }))).toBeGreaterThan(0)
  })
})

describe('the connectors are told which interface is open', () => {
  /** How wide the one line of the drawing is on the screen, in pixels, with the stage zoomed to a quarter. */
  function widthOnScreen(): number {
    const { camera, scene, size, advance } = store.getState()
    camera.zoom = 0.25
    camera.updateProjectionMatrix()
    act(() => advance(1))
    const lines: Array<{ material: { linewidth: number } }> = []
    scene.traverse((object) => {
      if ((object as { isLineSegments2?: boolean }).isLineSegments2) lines.push(object as unknown as { material: { linewidth: number } })
    })
    expect(lines).toHaveLength(1)
    return lines[0].material.linewidth / worldPerPixel(camera, size.height, { x: 0, y: 0, z: 0 })
  }

  it('in AI factory a call stays thinner than the least width of a hand-off; in Basic it is held to the one least width', () => {
    const doc = createDocument('a call')
    doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: doc.layers[0].id })
    doc.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: doc.layers[0].id })
    // A call: thinner than a hand-off (docs/design/ai-factory-core.md 2.4).
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', style: { width: 1.75 } })
    act(() => useDoc.getState().setDocument(doc))
    expect(widthOnScreen()).toBeCloseTo(MIN_LINE_PX * 0.7, 9)
    act(() => useUI.getState().setAppMode('basic'))
    expect(widthOnScreen()).toBeCloseTo(MIN_LINE_PX, 9)
    act(() => useUI.getState().setAppMode('factory'))
    expect(widthOnScreen()).toBeCloseTo(MIN_LINE_PX * 0.7, 9)
  })
})

describe('a connector to a layer that is not shown', () => {
  /** Two layers; `ac` lies on the lower one, `ab` and `cb` climb to the upper. */
  function twoLayers(): ArchDocument {
    const doc = createDocument('two layers')
    const low = doc.layers[0].id
    doc.layers.push(createLayer('Upper', 1, 'upper'))
    doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: low })
    doc.nodes.c = createNode({ id: 'c', x: 600, z: 0, layerId: low })
    doc.nodes.b = createNode({ id: 'b', x: 300, z: 300, layerId: 'upper' })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    doc.edges.ac = createEdge({ id: 'ac', source: 'a', target: 'c' })
    doc.edges.cb = createEdge({ id: 'cb', source: 'c', target: 'b' })
    return doc
  }

  interface Drawn {
    id: string
    /** Its line fades along its length: one end of it is shown. */
    fades: boolean
    /** It has a target for the pointer. */
    pointable: boolean
    /** Its turn where two connectors cross (the depth slot its `order` gives it). */
    turn: number
  }

  /** The connectors as the scene has them, in the order they are drawn. */
  function connectors(): Drawn[] {
    const found: Drawn[] = []
    store.getState().scene.traverse((group) => {
      if (!group.name.startsWith('edge:')) return
      const drawn: Drawn = { id: group.name.slice(5), fades: false, pointable: false, turn: NaN }
      group.traverse((object) => {
        const line = object as unknown as { isLineSegments2?: boolean; material: { defines: Record<string, unknown>; polygonOffsetUnits: number } }
        if (line.isLineSegments2) {
          drawn.fades = 'EDGE_RAMP' in line.material.defines
          drawn.turn = line.material.polygonOffsetUnits
        }
        const handlers = (object as unknown as { __r3f?: { handlers?: { onPointerDown?: unknown } } }).__r3f?.handlers
        if (handlers?.onPointerDown) drawn.pointable = true
      })
      found.push(drawn)
    })
    return found
  }

  function show(doc: ArchDocument): void {
    act(() => useDoc.getState().setDocument(doc))
  }

  function setVisible(layerId: string, visible: boolean): void {
    act(() => useDoc.getState().updateLayer(layerId, { visible }))
  }

  const WHOLE = [
    { id: 'ab', fades: false, pointable: true, turn: -2 },
    { id: 'ac', fades: false, pointable: true, turn: -4 },
    { id: 'cb', fades: false, pointable: true, turn: -6 },
  ]

  it('with every layer shown nothing fades: the connectors of before, in their order, each with its turn and its target', () => {
    show(twoLayers())
    expect(connectors()).toEqual(WHOLE)
  })

  it('still leaves the shape that is seen: drawn after the whole connectors, fading, each with a target for the pointer', () => {
    show(twoLayers())
    setVisible('upper', false)
    expect(connectors()).toEqual([
      { id: 'ac', fades: false, pointable: true, turn: -2 },
      { id: 'ab', fades: true, pointable: true, turn: -4 },
      { id: 'cb', fades: true, pointable: true, turn: -6 },
    ])
    // The eye again: whole, as they were.
    setVisible('upper', true)
    expect(connectors()).toEqual(WHOLE)
  })

  it('is seen from the other side too: with the lower layer hidden the same two fade toward it', () => {
    const doc = twoLayers()
    show(doc)
    setVisible(doc.layers[0].id, false)
    expect(connectors()).toEqual([
      { id: 'ab', fades: true, pointable: true, turn: -2 },
      { id: 'cb', fades: true, pointable: true, turn: -4 },
    ])
  })

  it('draws nothing of a connector with both ends hidden', () => {
    const doc = twoLayers()
    show(doc)
    setVisible(doc.layers[0].id, false)
    setVisible('upper', false)
    expect(connectors()).toEqual([])
  })

  it('has no target while a picture is made, as no connector has', () => {
    show(twoLayers())
    setVisible('upper', false)
    act(() => useUI.setState({ exporting: true }))
    expect(connectors().map((one) => one.pointable)).toEqual([false, false, false])
    act(() => useUI.setState({ exporting: false }))
  })

  it('answers nothing while someone presents: no target, where a whole connector keeps its own', () => {
    show(twoLayers())
    setVisible('upper', false)
    act(() => useUI.setState({ presenting: true }))
    expect(connectors().map((one) => one.pointable)).toEqual([true, false, false])
    act(() => useUI.setState({ presenting: false }))
    expect(connectors().map((one) => one.pointable)).toEqual([true, true, true])
  })

  describe('under “Show this layer and those beneath”', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
    afterEach(() => {
      act(() => useUI.setState({ layerCutId: null, layerCutHeldId: null }))
      vi.useRealTimers()
    })

    it('fades the connectors into the layers that look takes away, where they stand among the others, each with its target', () => {
      const doc = twoLayers()
      show(doc)
      act(() => useUI.setState({ layerCutId: doc.layers[0].id }))
      expect(connectors()).toEqual([
        { id: 'ab', fades: true, pointable: true, turn: -2 },
        { id: 'ac', fades: false, pointable: true, turn: -4 },
        { id: 'cb', fades: true, pointable: true, turn: -6 },
      ])
    })

    it('keeps them fading for as long as the layers take to come back, then they are whole', () => {
      const doc = twoLayers()
      show(doc)
      act(() => useUI.setState({ layerCutHeldId: doc.layers[0].id }))
      act(() => useUI.setState({ layerCutHeldId: null }))
      expect(connectors().map((one) => one.fades)).toEqual([true, false, true])
      act(() => vi.advanceTimersByTime(CUT_MS - 1))
      expect(connectors().map((one) => one.fades)).toEqual([true, false, true])
      act(() => vi.advanceTimersByTime(1))
      expect(connectors()).toEqual(WHOLE)
    })
  })

  describe('with a layer hidden here', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
    afterEach(() => {
      act(() => useUI.getState().setLayersAside([]))
      vi.useRealTimers()
    })

    const hideHere = (...layerIds: string[]) => act(() => useUI.getState().setLayersAside(layerIds))
    /** `ab` and `cb` go out in the air, `ac` is as it was: each where it stands among the others, with its target. */
    const TWO_FADE = [
      { id: 'ab', fades: true, pointable: true, turn: -2 },
      { id: 'ac', fades: false, pointable: true, turn: -4 },
      { id: 'cb', fades: true, pointable: true, turn: -6 },
    ]

    it('fades upward the connectors that leave the shapes beneath the hidden layer', () => {
      show(twoLayers())
      hideHere('upper')
      expect(connectors()).toEqual(TWO_FADE)
    })

    it('fades downward the connectors that leave the shapes above the hidden layer', () => {
      const doc = twoLayers()
      show(doc)
      hideHere(doc.layers[0].id)
      expect(connectors()).toEqual(TWO_FADE)
    })

    it('fades no connector whose two layers are both away: hidden here, or one hidden here and one with a closed eye', () => {
      const doc = twoLayers()
      show(doc)
      hideHere(doc.layers[0].id, 'upper')
      expect(connectors().map((one) => one.fades)).toEqual([false, false, false])
      hideHere(doc.layers[0].id)
      setVisible('upper', false)
      expect(connectors().map((one) => [one.id, one.fades])).toEqual([['ac', false]])
    })

    it('keeps them fading for as long as the layer takes to come back, then they are whole', () => {
      show(twoLayers())
      hideHere('upper')
      hideHere()
      expect(connectors()).toEqual(TWO_FADE)
      act(() => vi.advanceTimersByTime(CUT_MS - 1))
      expect(connectors()).toEqual(TWO_FADE)
      act(() => vi.advanceTimersByTime(1))
      expect(connectors()).toEqual(WHOLE)
    })
  })

  describe('and a connector of the diagram above that leaves the open diagram fades the same way', () => {
    /**
     * "Store" holds a diagram: Guardrail to Evaluator (`xy`). From "Route" outside, `in` comes in at Guardrail and
     * `back` goes out of Evaluator, each as a person said it.
     */
    function withInside(): ArchDocument {
      const doc = createDocument('a diagram inside')
      const layerId = doc.layers[0].id
      doc.nodes.route = createNode({ id: 'route', x: -600, z: 0, layerId, label: 'Route' })
      doc.nodes.store = createNode({ id: 'store', x: 0, z: 0, layerId, label: 'Store' })
      const inside = newSubDiagram('Inside Store', 'g')
      inside.nodes.x = createNode({ id: 'x', layerId: inside.groundLayerId, x: 0, z: 0, label: 'Guardrail' })
      inside.nodes.y = createNode({ id: 'y', layerId: inside.groundLayerId, x: 240, z: 0, label: 'Evaluator' })
      inside.edges.xy = createEdge({ id: 'xy', source: 'x', target: 'y' })
      doc.diagrams = { g: inside }
      doc.nodes.store.explodesTo = 'g'
      doc.edges.in = createEdge({ id: 'in', source: 'route', target: 'store' })
      doc.edges.in.target.inside = 'x'
      doc.edges.back = createEdge({ id: 'back', source: 'store', target: 'route' })
      doc.edges.back.source.inside = 'y'
      return doc
    }

    /** The diagram inside "Store", open. */
    function goInside(): void {
      show(withInside())
      act(() => void useDoc.getState().enterDiagram('store'))
    }

    const INSIDE = { id: 'xy', fades: false, pointable: true, turn: -2 }
    const LEAVING = [
      { id: leavingId('in.target'), fades: true, pointable: false, turn: -4 },
      { id: leavingId('back.source'), fades: true, pointable: false, turn: -6 },
    ]

    it('one for each rim arrow that has a shape: after every connector of the diagram, fading, with no target for the pointer', () => {
      goInside()
      expect(connectors()).toEqual([INSIDE, ...LEAVING])
    })

    it('is not in the top diagram: its connectors are the ones of before', () => {
      show(withInside())
      expect(connectors()).toEqual([
        { id: 'in', fades: false, pointable: true, turn: -2 },
        { id: 'back', fades: false, pointable: true, turn: -4 },
      ])
    })

    it('is not drawn while a picture is made: a picture of an inside is the picture it was', () => {
      goInside()
      act(() => useUI.setState({ exporting: true }))
      expect(connectors()).toEqual([{ ...INSIDE, pointable: false }])
      act(() => useUI.setState({ exporting: false }))
      expect(connectors()).toEqual([INSIDE, ...LEAVING])
    })

    it('is drawn while someone presents', () => {
      goInside()
      act(() => useUI.setState({ presenting: true }))
      expect(connectors()).toEqual([INSIDE, ...LEAVING])
      act(() => useUI.setState({ presenting: false }))
    })

    it('is drawn in Basic as it is in AI factory', () => {
      goInside()
      act(() => useUI.getState().setAppMode('basic'))
      expect(connectors()).toEqual([INSIDE, ...LEAVING])
      act(() => useUI.getState().setAppMode('factory'))
      expect(connectors()).toEqual([INSIDE, ...LEAVING])
    })

    it('is as faint as a connector that is out of focus, line and arrowheads, until the pointer is on its arrow or has its end in hand', () => {
      goInside()
      /** How strongly each thing of a connector's group is drawn, in a frame: a line that fades along its length by its opacity, every other faded part by the constant it is blended with (edges/fade.ts). */
      const strengths = (id: string): number[] => {
        act(() => store.getState().advance(1))
        const found: number[] = []
        store.getState().scene.traverse((group) => {
          if (group.name !== `edge:${id}`) return
          group.traverse((object) => {
            const part = object as unknown as { isMesh?: boolean; visible: boolean; material?: { opacity: number; blending: number; blendAlpha: number } }
            if (!part.isMesh || !part.visible || !part.material) return
            const strength = part.material.blending === THREE.CustomBlending ? part.material.blendAlpha : part.material.opacity
            found.push(Math.round(strength * 100) / 100)
          })
        })
        return found
      }
      const arrow = leavingId('in.target')
      expect(strengths('xy').every((strength) => strength === 1)).toBe(true)
      expect(strengths(arrow).length).toBeGreaterThan(1)
      expect(strengths(arrow).every((strength) => strength <= DIMMED_OPACITY)).toBe(true)
      act(() => useRim.setState({ hovered: 'in.target' }))
      expect(Math.max(...strengths(arrow))).toBe(1)
      expect(strengths(leavingId('back.source')).every((strength) => strength <= DIMMED_OPACITY)).toBe(true)
      act(() => useRim.setState({ hovered: null }))
      expect(strengths(arrow).every((strength) => strength <= DIMMED_OPACITY)).toBe(true)
    })

    it('is a little stronger in 3D, where a sheet lies under it, and still far fainter than a connector of the diagram', () => {
      goInside()
      /** The strongest thing of a connector's group in a frame, as the case above reads each. */
      const strongest = (id: string): number => {
        act(() => store.getState().advance(1))
        let most = 0
        store.getState().scene.traverse((group) => {
          if (group.name !== `edge:${id}`) return
          group.traverse((object) => {
            const part = object as unknown as { isMesh?: boolean; visible: boolean; material?: { opacity: number; blending: number; blendAlpha: number } }
            if (!part.isMesh || !part.visible || !part.material) return
            most = Math.max(most, part.material.blending === THREE.CustomBlending ? part.material.blendAlpha : part.material.opacity)
          })
        })
        return Math.round(most * 100) / 100
      }
      const arrow = leavingId('in.target')
      expect(strongest(arrow)).toBe(DIMMED_OPACITY)
      act(() => useUI.getState().setViewMode('3d'))
      expect(strongest(arrow)).toBe(GHOST_IN_3D)
      expect(GHOST_IN_3D).toBeLessThan(0.5)
      expect(strongest('xy')).toBe(1)
      act(() => useUI.getState().setViewMode('2d'))
      expect(strongest(arrow)).toBe(DIMMED_OPACITY)
    })

    it('is no connector of a document: the connector above selected and under the pointer marks nothing of it', () => {
      goInside()
      /** The colour each fading line is painted in. */
      const colours = () => {
        const found: number[] = []
        store.getState().scene.traverse((group) => {
          if (!group.name.startsWith(`edge:${leavingId('')}`)) return
          group.traverse((object) => {
            const line = object as unknown as { isLineSegments2?: boolean; material: { color: { getHex: () => number } } }
            if (line.isLineSegments2) found.push(line.material.color.getHex())
          })
        })
        return found
      }
      const before = colours()
      expect(before).toHaveLength(2)
      act(() => useUI.setState({ hoveredEdgeId: 'in', selection: { ...useUI.getState().selection, edgeIds: ['in', 'back'] } }))
      expect(colours()).toEqual(before)
      act(() => useUI.setState({ hoveredEdgeId: null }))
    })
  })
})


describe('connectors that a held drag moves with their two shapes', () => {
  const ids = Array.from({ length: 40 }, (_, i) => `g${i}`)
  /** Forty shapes in a grid, each joined to the next by a connector of two bend points. */
  const grid = (ids = Array.from({ length: 40 }, (_, i) => `g${i}`)): ArchDocument =>
    makeDoc(
      ids.map((id, i) => ({ id, x: (i % 10) * 400, z: Math.floor(i / 10) * 300 })),
      ids.slice(1).map((id, i) => {
        const at = { x: (i % 10) * 400, z: Math.floor(i / 10) * 300 }
        return { id: `c${i}`, source: ids[i], target: id, waypoints: (i + 1) % 10 === 0 ? [] : [{ x: at.x + 150, z: at.z - 90 }, { x: at.x + 250, z: at.z - 90 }] }
      }),
    )
  const group = (id: string): Object3D => store.getState().scene.getObjectByName(`edge:${id}`)!
  /** The object of a connector's line: another object once the line is made anew. */
  const lines = (): Object3D[] => {
    const found: Object3D[] = []
    store.getState().scene.traverse((object) => void ((object as { isLineSegments2?: boolean }).isLineSegments2 && found.push(object)))
    return found
  }
  let time = 0
  const frame = () => act(() => store.getState().advance((time += 1 / 60)))

  /**
   * A held drag of these shapes, three steps with a frame after each. Says which connectors were rendered at any
   * step, whether a line was made anew, and which connectors stand further than the router's nearness from
   * where the router has them: the route each line was made from, moved by as far as its group stands.
   */
  function drag(moving: readonly string[]) {
    const start = useDoc.getState().doc
    const made = getRoutes(start)
    const linesAtStart = lines()
    const seen = { rendered: new Set<string>(), linesKept: true, away: [] as string[] }
    act(() => useDoc.getState().begin())
    for (const by of [-12.5, -30, -47.5]) {
      rendered.clear()
      act(() =>
        shapesMoved.step((draft) => {
          for (const id of moving) draft.nodes[id].position = { x: start.nodes[id].position.x + by, z: start.nodes[id].position.z + by / 2 }
          for (const edge of Object.values(start.edges)) {
            if (!edge.waypoints?.length || !moving.includes(edge.source.nodeId) || !moving.includes(edge.target.nodeId)) continue
            draft.edges[edge.id].waypoints = edge.waypoints.map((w) => ({ x: w.x + by, z: w.z + by / 2 }))
          }
        }),
      )
      frame()
      for (const id of rendered.keys()) seen.rendered.add(id)
      const now = getRoutes(useDoc.getState().doc)
      const kept = lines()
      seen.linesKept &&= kept.length === linesAtStart.length && kept.every((line, i) => line === linesAtStart[i] || rendered.has(line.parent?.name.slice(5) ?? ''))
      for (const [id, route] of now) {
        if (rendered.has(id) || seen.rendered.has(id)) continue
        const { x, z } = group(id).position
        const from = made.get(id)!.points
        if (route.points.some((p, i) => Math.abs(from[i].x + x - p.x) > MOVED_ROUTE_NEARNESS || Math.abs(from[i].z + z - p.z) > MOVED_ROUTE_NEARNESS)) seen.away.push(id)
      }
    }
    return { ...seen, rendered: [...seen.rendered].sort() }
  }
  const end = () => {
    rendered.clear()
    act(() => {
      shapesMoved.end()
      useDoc.getState().commit()
    })
    frame()
  }

  beforeEach(() => {
    act(() => useDoc.getState().setDocument(grid()))
    frame()
  })

  it('renders no connector and makes no line anew at a step of a drag of all shapes: each line stands where the router has its route; when the drag ends each is made anew, where it stood', () => {
    expect(drag(ids)).toEqual({ rendered: [], linesKept: true, away: [] })
    expect(group('c3').position.x).toBe(-47.5)
    end()
    expect(rendered.size).toBe(39)
    expect(group('c3').position.x).toBe(0)
  })

  it('after a drag of many shapes the end renders no connector; each part renders its own connectors alone and makes their lines anew; after the last each line stands where the router has its route', () => {
    const many = Array.from({ length: ROUTES_IN_PARTS.over + 22 }, (_, i) => `g${i}`)
    const connectors = many.slice(1).map((_, i) => `c${i}`)
    act(() => useDoc.getState().setDocument(grid(many)))
    frame()
    const frames: Array<() => void> = []
    vi.stubGlobal('requestAnimationFrame', (then: () => void) => frames.push(then))
    bridge.store = store
    expect(drag(many)).toEqual({ rendered: [], linesKept: true, away: [] })
    const held = lines()
    end()
    expect(rendered.size).toBe(0)
    expect(lines()).toEqual(held)
    expect(group('c3').position.x).toBe(-47.5)

    const { each } = ROUTES_IN_PARTS
    for (let from = 0; from < connectors.length; from += each) {
      rendered.clear()
      act(() => frames.shift()!())
      frame()
      const part = connectors.slice(from, from + each)
      expect([...rendered.keys()]).toEqual(part)
      // A connector of the part stands where its new line was made; one of a later part where the last step left it.
      for (const id of part) expect(group(id).position.x).toBe(0)
      const later = connectors[from + each]
      if (later) expect(group(later).position.x).toBe(-47.5)
    }
    expect(frames).toHaveLength(0)
    const { doc } = useDoc.getState()
    expect(dragOfShapes.moved(doc).size).toBe(0)
    expect(dragOfShapes.drawn(doc)).toBe(getRoutes(doc))
    vi.unstubAllGlobals()
    bridge.store = null
  })

  it('renders only the connectors with one end at rest in a drag of a half of the shapes', () => {
    // The two upper rows of the grid, away from the rest: one connector goes from them to the rest.
    expect(drag(ids.slice(0, 20))).toEqual({ rendered: ['c19'], linesKept: true, away: [] })
  })
})
