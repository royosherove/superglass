// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The stage contract is tested where it lives (src/factory); here it hands over the ties the test tells it to.
const stage = vi.hoisted(() => ({
  ties: [] as unknown[],
  fails: false,
  /** Where the signs' seat laid a shape's sign out, by the shape. */
  signs: new Map<string, { x: number; y: number; reach: number; text: { x: number; y: number; width: number; height: number } | null }>(),
}))
vi.mock('./waitSource', () => ({ signPlace: (id: string) => stage.signs.get(id) ?? null }))
vi.mock('../../factory/stage', () => ({
  stageTies: () => {
    if (stage.fails) throw new Error('no contract')
    return stage.ties
  },
}))

import { THRESHOLDS } from '../../factory/findings'
import { INK_LIGHT } from '../../model/colors'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { TONE_COLORS } from '../../model/factory'
import { nodeBaseY } from '../../model/geometry'
import type { ArchDocument, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { EdgeLineObject } from '../edges/lineMaterial'
import { tieLegs } from '../edges/run'
import { TIE_BAR, TIE_DASH, TIE_HEAD, TIE_PX, TIE_SLANT } from '../edges/look'
import { worldPerPixel } from '../edges/screen'
import { ARC_BOW, arcWay, clearOfSign, leavesShape, STUB_NEAR_PX, STUB_PX, stubPlacePx, TIES_ALWAYS, tiesToDraw, tieWays } from './plateLayout'
import { WaitTies } from './WaitTies'

/**
 * The ties of what work waits for that no connector carries (ai-factory-toc.md, T2.4, T2.7, T9.3): the pure
 * rules (which are drawn, the way of an arc, where a stub begins and points) and the real component in a
 * react-three-fiber scene with no graphics card behind it, on a stage contract that stands in. What is checked
 * is the lines that are made and what they are painted with on a frame; how it looks is checked in the app.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const NIGHT = '#0f2440'

/** Three shapes on one layer, 600 apart, and a fourth on a layer of its own under them. */
function diagram(): ArchDocument {
  const doc = createDocument('ties')
  doc.settings.background = NIGHT
  const top = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: top })
  doc.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: top })
  doc.nodes.c = createNode({ id: 'c', x: 0, z: 400, layerId: top })
  const under = createLayer('Computers', 1)
  doc.layers.push(under)
  doc.nodes.d = createNode({ id: 'd', x: 0, z: 0, layerId: under.id })
  return doc
}

const everyone = (): boolean => true
const tie = (id: string, from: string, to: string | null, end: 'bar' | 'dot' | 'away' = 'bar', never = false) => ({ id, from, to, end, away: end === 'away' ? 'On the hidden layer Computers' : null, never })

function middle(way: readonly Vec3[]): Vec3 {
  return way[way.length / 2]
}

describe('which ties give way', () => {
  it('draws what the stage hands over while it is the five and the three that are always drawn', () => {
    const few = ['a', 'b', 'c']
    expect(tiesToDraw(few, THRESHOLDS.ties)).toBe(few)
    const eight = Array.from({ length: THRESHOLDS.ties + TIES_ALWAYS }, (_, i) => `t${i}`)
    expect(tiesToDraw(eight, THRESHOLDS.ties)).toBe(eight)
  })

  it('lets the last go first: the stage hands the strongest chain over first', () => {
    const forty = Array.from({ length: 40 }, (_, i) => `t${i}`)
    const drawn = tiesToDraw(forty, THRESHOLDS.ties)
    expect(drawn).toEqual(['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7'])
    expect(tiesToDraw(forty, 0)).toHaveLength(TIES_ALWAYS)
    expect(tiesToDraw(forty, Number.NaN)).toHaveLength(TIES_ALWAYS)
    expect(tiesToDraw([], THRESHOLDS.ties)).toEqual([])
  })
})

describe('a piece of a tie and a sign', () => {
  const sign = { x: 100, y: 100, reach: 12, text: { x: 116, y: 92, width: 60, height: 16 } }

  it('is clear of the sign when it passes its disc and its text by more than half its own width', () => {
    // Under the disc, through the text, and just touching either: not clear.
    expect(clearOfSign({ x: 100, y: 100 }, { x: 124, y: 100 }, 5, sign)).toBe(false)
    expect(clearOfSign({ x: 120, y: 100 }, { x: 144, y: 100 }, 5, sign)).toBe(false)
    expect(clearOfSign({ x: 80, y: 116 }, { x: 120, y: 116 }, 5, sign)).toBe(false)
    expect(clearOfSign({ x: 130, y: 112 }, { x: 160, y: 112 }, 5, sign)).toBe(false)
    // Past the end of the text, and well under both: clear.
    expect(clearOfSign({ x: 182, y: 100 }, { x: 206, y: 100 }, 5, sign)).toBe(true)
    expect(clearOfSign({ x: 80, y: 130 }, { x: 180, y: 130 }, 5, sign)).toBe(true)
    // A sign with no text beside it: clear as soon as the disc is passed.
    expect(clearOfSign({ x: 118, y: 100 }, { x: 142, y: 100 }, 5, { ...sign, text: null })).toBe(true)
    expect(clearOfSign({ x: 116, y: 100 }, { x: 140, y: 100 }, 5, { ...sign, text: null })).toBe(false)
    // A piece that is a point is its own nearest point.
    expect(clearOfSign({ x: 100, y: 100 }, { x: 100, y: 100 }, 5, { ...sign, text: null })).toBe(false)
  })
})

describe('where a stub begins', () => {
  // A stub of 24 px that sets out to the east from where its way leaves its shape, as it would stand begun
  // `begins` px along and `aside` px to the right of its way (south, on a stage whose y grows downward).
  const east = (begins: number, aside: number) => ({ a: { x: begins, y: aside }, b: { x: begins + STUB_PX, y: aside } })
  const clear = (place: { begins: number; aside: number }, sign: Parameters<typeof clearOfSign>[3]): boolean => {
    const at = east(place.begins, place.aside)
    return clearOfSign(at.a, at.b, 5, sign)
  }

  it('is where its way leaves the shape while no sign is in its way', () => {
    expect(stubPlacePx(east, 5, null)).toEqual({ begins: 0, aside: 0 })
    expect(stubPlacePx(east, 5, { x: -20, y: 30, reach: 9, text: null })).toEqual({ begins: 0, aside: 0 })
  })

  it('is the first step past the disc of the sign, on its way', () => {
    expect(stubPlacePx(east, 5, { x: 5, y: 13, reach: 9, text: null })).toEqual({ begins: 12, aside: 0 })
  })

  it('stays at its shape where the words beside the sign graze its way: it was found 80 px out, past the words', () => {
    // The reference as it was found, flat at 1280 x 720: Swarm's sign on its south-east corner, "733 wait"
    // to the east of it at the height of its middle; the plate of the words reaches a pixel or two onto the stub's row.
    const sign = { x: 5, y: 13, reach: 13.6, text: { x: 20, y: 4, width: 46, height: 18 } }
    // Clear of the words on its own way only from 72 px on: that was 80 px from the middle of the shape.
    expect(clearOfSign({ x: 69, y: 0 }, { x: 93, y: 0 }, 5, sign)).toBe(false)
    expect(clearOfSign({ x: 72, y: 0 }, { x: 96, y: 0 }, 5, sign)).toBe(true)
    // On its own way, a step past the disc: the rim of the words' plate is not the words.
    const place = stubPlacePx(east, 5, sign)
    expect(place).toEqual({ begins: 21, aside: 0 })
    expect(clear(place, { ...sign, text: null })).toBe(true)
  })

  it('goes beside its way, never under the words, where they lie right on it: the nearest place, away from the sign first', () => {
    // The same in 3D: the words stand along the way the stub sets out on.
    const sign = { x: 0, y: 5, reach: 13.6, text: { x: 14, y: -4, width: 46, height: 18 } }
    const place = stubPlacePx(east, 5, sign)
    expect(place).toEqual({ begins: 15, aside: -9 })
    expect(clear(place, { ...sign, text: { x: 16, y: -2, width: 42, height: 14 } })).toBe(true)
    // With something on that side too (a sign that reaches further), the other side.
    const tall = { ...sign, text: { x: 14, y: -40, width: 46, height: 54 } }
    const under = stubPlacePx(east, 5, tall)
    expect(under.aside).toBeGreaterThan(0)
    expect(clear(under, { ...tall, text: { x: 16, y: -38, width: 42, height: 50 } })).toBe(true)
    for (const one of [place, under]) {
      expect(Math.abs(one.begins)).toBeLessThanOrEqual(STUB_NEAR_PX)
      expect(Math.abs(one.aside)).toBeLessThanOrEqual(STUB_NEAR_PX)
    }
  })

  it('stays where its way leaves the shape, under the sign, where nothing near is clear or the stub cannot be seen', () => {
    expect(stubPlacePx(east, 5, { x: 12, y: 0, reach: 60, text: null })).toEqual({ begins: 0, aside: 0 })
    expect(stubPlacePx(() => null, 5, { x: 5, y: 13, reach: 9, text: null })).toEqual({ begins: 0, aside: 0 })
  })
})

describe('the way of an arc', () => {
  const from = { x: 0, y: 0, z: 0 }
  const to = { x: 300, y: 0, z: 400 }

  it('runs from the one point to the other in pieces that follow on', () => {
    const way = arcWay(from, to, true)
    expect(way.length % 2).toBe(0)
    expect(way[0]).toEqual(from)
    expect(way[way.length - 1]).toEqual(to)
    for (let i = 1; i + 1 < way.length; i += 2) expect(way[i]).toEqual(way[i + 1])
  })

  it('is bowed sideways on the sheet by a tenth of its length in the flat view', () => {
    const at = middle(arcWay(from, to, true))
    expect(at.y).toBe(0)
    // 500 long: the middle stands 50 off the straight way, at right angles to it.
    const off = { x: at.x - 150, z: at.z - 200 }
    expect(Math.hypot(off.x, off.z)).toBeCloseTo(500 * ARC_BOW.flat, 9)
    expect(off.x * 300 + off.z * 400).toBeCloseTo(0, 9)
    // The way back bows to the other side: two shapes that wait for each other have two arcs, not one.
    const back = middle(arcWay(to, from, true))
    expect(back.x - 150).toBeCloseTo(-off.x, 9)
    expect(back.z - 200).toBeCloseTo(-off.z, 9)
  })

  it('is bowed upward by a sixth of its length in 3D, across layers too', () => {
    const at = middle(arcWay(from, to, false))
    expect(at.x).toBeCloseTo(150, 9)
    expect(at.z).toBeCloseTo(200, 9)
    expect(at.y).toBeCloseTo(500 * ARC_BOW.up, 9)
    const down = middle(arcWay({ x: 0, y: 200, z: 0 }, { x: 300, y: 0, z: 0 }, false))
    expect(down.y).toBeCloseTo(100 + Math.hypot(300, 200) * ARC_BOW.up, 9)
  })

  it('is no way at all between two points that are one', () => {
    expect(arcWay(from, { ...from }, true)).toEqual([])
    expect(arcWay(from, { ...from }, false)).toEqual([])
  })
})

describe('the ways of the stage\'s ties', () => {
  it('is an arc between the outlines of two shapes that are on the stage, ending in the bar or the dot', () => {
    const doc = diagram()
    const [arc] = tieWays([tie('t', 'a', 'b', 'dot')], doc, true, everyone)
    expect(arc.kind).toBe('arc')
    expect(arc.end).toBe('dot')
    expect(arc.nodes).toEqual(['a', 'b'])
    const first = arc.way[0]
    const last = arc.way[arc.way.length - 1]
    // From the east side of the one to the west side of the other, a little above their sheet.
    expect(first.x).toBeCloseTo(doc.nodes.a.size.width / 2, 9)
    expect(first.z).toBeCloseTo(0, 9)
    expect(last.x).toBeCloseTo(600 - doc.nodes.b.size.width / 2, 9)
    expect(first.y).toBeGreaterThan(nodeBaseY(doc, doc.nodes.a))
    expect(tieWays([tie('t', 'a', 'b')], doc, true, everyone)[0].end).toBe('bar')
  })

  it('leaves a shape where the straight way to the other crosses its outline, turned with the shape', () => {
    const doc = diagram()
    const { a } = doc.nodes
    const south = leavesShape(doc, a, { x: 0, y: 0, z: 400 })
    expect(south.x).toBeCloseTo(0, 9)
    expect(south.z).toBeCloseTo(a.size.depth / 2, 9)
    const corner = leavesShape(doc, a, { x: a.size.width * 10, y: 0, z: a.size.depth * 10 })
    expect(corner.x).toBeCloseTo(a.size.width / 2, 9)
    expect(corner.z).toBeCloseTo(a.size.depth / 2, 9)
    // Straight above or below its middle there is no side to leave by.
    expect(leavesShape(doc, a, { x: 0, y: -300, z: 0 })).toMatchObject({ x: 0, z: 0 })
  })

  it('is a stub at the shape that waits when the other end is not on the stage, toward where it lies', () => {
    const doc = diagram()
    // Away, on a layer that is hidden: straight under the shape.
    doc.layers[1].visible = false
    const [stub] = tieWays([tie('t', 'a', 'd', 'away')], doc, false, everyone)
    expect(stub.kind).toBe('stub')
    expect(stub.end).toBeNull()
    expect(stub.nodes).toEqual(['a'])
    expect(stub.way).toHaveLength(2)
    expect(stub.way[1].x).toBeCloseTo(stub.way[0].x, 9)
    expect(stub.way[1].z).toBeCloseTo(stub.way[0].z, 9)
    expect(stub.way[1].y).not.toBeCloseTo(stub.way[0].y, 3)
    // The same when the stage does not say "away" and the layer is simply not shown.
    expect(tieWays([tie('t', 'a', 'd')], doc, false, everyone)[0].kind).toBe('stub')
    // Taken off by "show only": toward where it stands on the sheet, from the side that faces it.
    const [aside] = tieWays([tie('t', 'a', 'b')], doc, true, (id) => id !== 'b')
    expect(aside.kind).toBe('stub')
    expect(aside.way[0].x).toBeCloseTo(doc.nodes.a.size.width / 2, 9)
    expect(aside.way[1].x).toBeGreaterThan(aside.way[0].x)
    // Nobody says where: toward the east.
    const [east] = tieWays([tie('t', 'a', null, 'away')], doc, true, everyone)
    expect(east.way[1].x).toBeGreaterThan(east.way[0].x)
    expect(east.way[1].z).toBeCloseTo(east.way[0].z, 9)
  })

  it('sets a stub out along the connector that leads to the other end, where the diagram has one', () => {
    const doc = diagram()
    doc.layers[1].visible = false
    // The connector leaves the shape by its south side and runs west before it goes down to the hidden layer.
    const port = { x: 0, y: 2, z: doc.nodes.a.size.depth / 2 }
    const route = [port, { ...port }, { x: -200, y: 2, z: port.z }, { x: -200, y: -300, z: port.z }]
    const asked: string[] = []
    const [stub] = tieWays([tie('t', 'a', 'd', 'away')], doc, false, everyone, (from, to) => {
      asked.push(`${from}>${to}`)
      return route
    })
    expect(asked).toEqual(['a>d'])
    expect(stub.kind).toBe('stub')
    // From where the connector leaves the shape, the way its first piece runs: not straight down through the shape.
    expect(stub.way[0]).toEqual(port)
    expect(stub.way[1]).toEqual({ x: -200, y: 2, z: port.z })
    // A connector that has no length says nothing: the stub points at where the other end lies.
    const [straight] = tieWays([tie('t', 'a', 'd', 'away')], doc, false, everyone, () => [port, { ...port }])
    expect(straight.way[1].y).not.toBeCloseTo(straight.way[0].y, 3)
  })

  it('draws nothing at a shape that is not on the stage, or that is not in the diagram', () => {
    const doc = diagram()
    expect(tieWays([tie('t', 'a', 'b')], doc, true, (id) => id !== 'a')).toEqual([])
    expect(tieWays([tie('t', 'gone', 'b')], doc, true, everyone)).toEqual([])
    doc.layers[0].visible = false
    expect(tieWays([tie('t', 'a', 'b')], doc, true, everyone)).toEqual([])
  })

  it('carries the tone of a wait that never ends, and the layers it fades with', () => {
    const doc = diagram()
    const [arc] = tieWays([tie('t', 'a', 'd', 'bar', true)], doc, false, everyone)
    expect(arc.never).toBe(true)
    expect(arc.layers).toEqual({ source: doc.nodes.a.layerId, target: doc.nodes.d.layerId })
  })
})

/* ------------------------------------------------------------------ the component */

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

function state(): RootState {
  return store.getState()
}

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

function lines(): { ties: EdgeLineObject[]; marks: EdgeLineObject[] } {
  const ties: EdgeLineObject[] = []
  const marks: EdgeLineObject[] = []
  state().scene.traverse((object) => {
    if (!(object as { isLineSegments2?: boolean }).isLineSegments2) return
    if (object.name === 'tie') ties.push(object as unknown as EdgeLineObject)
    else if (object.name === 'tie-end') marks.push(object as unknown as EdgeLineObject)
  })
  return { ties, marks }
}

/** How long a stub is seen on the stage, in pixels: from the start of its first piece to the end of its last. */
function seenLong(stub: EdgeLineObject): number {
  const { camera, size } = state()
  stub.updateWorldMatrix(true, false)
  const starts = stub.geometry.getAttribute('instanceStart')
  const ends = stub.geometry.getAttribute('instanceEnd')
  const last = ends.count - 1
  const at = (x: number, y: number, z: number): { x: number; y: number } => {
    const point = new THREE.Vector3(x, y, z).applyMatrix4(stub.matrixWorld).project(camera)
    return { x: (point.x * 0.5 + 0.5) * size.width, y: (0.5 - point.y * 0.5) * size.height }
  }
  const a = at(starts.getX(0), starts.getY(0), starts.getZ(0))
  const b = at(ends.getX(last), ends.getY(last), ends.getZ(last))
  return Math.hypot(b.x - a.x, b.y - a.y)
}

function onScreen(color: THREE.Color | string): number[] {
  const { r, g, b } = new THREE.Color(color).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace)
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]
}

function mount(): void {
  act(() => useDoc.getState().setDocument(diagram()))
  act(() => {
    store = root.render(<WaitTies />)
  })
  state().scene.background = new THREE.Color(NIGHT)
  // The frame that reads the stage's ties makes the lines; the next one draws them.
  frame()
  frame()
}

function CONFIGURATION(): Parameters<ReconcilerRoot<HTMLCanvasElement>['configure']>[0] {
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
  return { gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } }
}

describe('the ties no connector carries, on the stage', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    time = 0
    stage.ties = []
    stage.fails = false
    stage.signs.clear()
    useUI.getState().setViewMode('2d')
    const canvas = document.createElement('canvas')
    root = createRoot(canvas)
    void root.configure(CONFIGURATION())
  })

  afterEach(() => {
    act(() => root.unmount())
    globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
  })

  it('draws nothing while the stage has none: no run, the signs turned off, a picture without the run', () => {
    mount()
    expect(lines().ties).toHaveLength(0)
    stage.fails = true
    frame()
    frame()
    expect(lines().ties).toHaveLength(0)
  })

  it('draws an arc as a tie is drawn: in ink, 10 px wide, in chevrons toward what holds the work up, over the shapes', () => {
    stage.ties = [tie('t', 'a', 'b')]
    mount()
    const { ties, marks } = lines()
    expect(ties).toHaveLength(1)
    const [arc] = ties
    const pixel = worldPerPixel(state().camera, state().size.height, { x: 0, y: 0, z: 0 })
    expect(arc.visible).toBe(true)
    expect(onScreen(arc.material.color)).toEqual(onScreen(INK_LIGHT))
    expect(arc.material.linewidth).toBeCloseTo(TIE_PX * pixel, 9)
    expect(arc.material.uniforms.edgeChevron.value).toBe(TIE_SLANT)
    // It tests no depth, hides nothing and is not pointed at.
    expect(arc.material.depthTest).toBe(false)
    expect(arc.material.depthWrite).toBe(false)
    expect(arc.raycast(null as never, [])).toBeNull()
    // The bar across its end at what holds the work up.
    expect(marks[0].visible).toBe(true)
    expect(marks[0].material.linewidth).toBeCloseTo(TIE_BAR.across * TIE_PX * pixel, 9)
    expect(marks[0].material.depthTest).toBe(false)
  })

  it('draws a stub 24 px long on the screen at every zoom, with no bar: it ends in a chevron', () => {
    stage.ties = [tie('t', 'a', null, 'away')]
    mount()
    const { ties, marks } = lines()
    expect(ties).toHaveLength(1)
    const [stub] = ties
    expect(marks[0].visible).toBe(false)
    for (const zoom of [0.15, 1, 3]) {
      const camera = state().camera
      camera.zoom = zoom
      camera.updateProjectionMatrix()
      frame()
      const pixel = worldPerPixel(camera, state().size.height, { x: 0, y: 0, z: 0 })
      // One piece of a unit, sized to its length on the screen, from the east side of the shape.
      expect(stub.scale.x / pixel).toBeCloseTo(STUB_PX, 9)
      expect(stub.position.x).toBeCloseTo(useDoc.getState().doc.nodes.a.size.width / 2, 9)
      // Its dashes are measured in the world: the line's own distances run from 0 to its length this frame, and
      // the dashes are not scaled (a scale would stretch the reach past its ends too). It is two pieces that
      // follow on: its body, and its head (the last chevron with the reach of its arms: 9 px and 4 px on a tie of 10).
      const far = stub.geometry.getAttribute('instanceDistanceEnd')
      expect(far.count).toBe(2)
      expect(stub.geometry.getAttribute('instanceDistanceStart').getX(0)).toBe(0)
      expect(far.getX(0) / pixel).toBeCloseTo(STUB_PX - TIE_PX * (TIE_DASH + TIE_SLANT / 2), 4)
      expect(stub.geometry.getAttribute('instanceDistanceStart').getX(1)).toBeCloseTo(far.getX(0), 9)
      expect(far.getX(1) / pixel).toBeCloseTo(STUB_PX, 4)
      expect(seenLong(stub)).toBeCloseTo(STUB_PX, 6)
      expect(stub.material.dashScale).toBe(1)
      // At rest a whole chevron ends the stub: its dash begins a dash before the end.
      const { dashSize, gapSize, dashOffset } = stub.material
      const begins = (((STUB_PX * pixel - dashSize + dashOffset) % (dashSize + gapSize)) + (dashSize + gapSize)) % (dashSize + gapSize)
      expect(Math.min(begins, dashSize + gapSize - begins)).toBeCloseTo(0, 6)
    }
  })

  it('ends a stub in a whole chevron at any travel, and draws nothing of it past its two ends, while the chevrons behind it travel', () => {
    stage.ties = [tie('t', 'a', null, 'away')]
    mount()
    const [stub] = lines().ties
    const pixel = worldPerPixel(state().camera, state().size.height, { x: 0, y: 0, z: 0 })
    const rest = stub.material.dashOffset
    for (const travel of [0, 0.62, 0.99, 7.3]) {
      stage.ties = [{ ...tie('t', 'a', null, 'away'), travel }]
      frame()
      // The line ends where the stub ends: no reach of half a width past either end, where the pattern would run on.
      expect(stub.material.uniforms.edgeSquare.value).toBe(1)
      const { dashSize, gapSize, dashOffset } = stub.material
      expect(dashSize / pixel).toBeCloseTo(TIE_PX * 0.9, 6)
      const whole = dashSize + gapSize
      const off = (value: number): number => {
        const part = ((value % whole) + whole) % whole
        return Math.min(part, whole - part)
      }
      // The chevrons of its body travel toward its end as the run says: a dash further on for each dash of travel
      // (T2.2: "The dashes travel toward what holds the work up, one dash a second").
      expect(off(dashOffset - rest + (travel - Math.floor(travel)) * whole) / pixel).toBeCloseTo(0, 4)
      // Its head is the last chevron, held: the piece from the reach of its arms to the stub's end, whose own
      // distances are written so that the dash begins a dash before the end whatever the travel. Its tip is the stub's.
      const from = stub.geometry.getAttribute('instanceDistanceStart').getX(1)
      const to = stub.geometry.getAttribute('instanceDistanceEnd').getX(1)
      const reach = (TIE_SLANT * stub.material.linewidth) / 2
      expect((to - from) / pixel).toBeCloseTo(TIE_PX * (TIE_DASH + TIE_SLANT / 2), 4)
      expect(off(from + reach + dashOffset) / pixel).toBeCloseTo(0, 4)
      // And the head is where the stub ends, as it is drawn: from 11 px to 24 px of it.
      const ends = stub.geometry.getAttribute('instanceEnd')
      const starts = stub.geometry.getAttribute('instanceStart')
      expect((ends.getX(1) * stub.scale.x) / pixel).toBeCloseTo(STUB_PX, 4)
      expect((starts.getX(1) * stub.scale.x) / pixel).toBeCloseTo(STUB_PX - TIE_PX * (TIE_DASH + TIE_SLANT / 2), 4)
      expect(ends.getX(0)).toBeCloseTo(starts.getX(1), 9)
    }
  })

  it('says where an arc and a stub run on the stage (the signs keep off them), and nothing once they are gone', () => {
    stage.ties = [tie('arc', 'a', 'b'), tie('stub', 'c', null, 'away')]
    mount()
    frame()
    const legs = tieLegs()
    const arc = legs.filter((leg) => leg.edge === 'arc')
    const stub = legs.filter((leg) => leg.edge === 'stub')
    // An arc is bowed: several legs that follow on, the last at its bar.
    expect(arc.length).toBeGreaterThan(3)
    for (let i = 1; i < arc.length; i++) expect([arc[i].ax, arc[i].ay]).toEqual([arc[i - 1].bx, arc[i - 1].by])
    expect(arc.map((leg) => leg.last)).toEqual(arc.map((_, i) => i === arc.length - 1))
    // The room of its mark is the box that holds the bar (19 px across) and the arrowhead before it (16 px along
    // the way together), as the arc runs into its shape: at a slant here, so the box is larger than either.
    const room = arc[arc.length - 1].mark
    const along = TIE_PX * (TIE_HEAD.along + TIE_BAR.along)
    const across = TIE_PX * TIE_BAR.across
    for (const side of [room?.width ?? 0, room?.height ?? 0]) {
      expect(side).toBeGreaterThanOrEqual(along - 1e-6)
      expect(side).toBeLessThanOrEqual(Math.hypot(along, across) + 1e-6)
    }
    // A stub is one leg of 24 px that ends in its own chevron: no mark.
    expect(stub).toHaveLength(1)
    expect(Math.hypot(stub[0].bx - stub[0].ax, stub[0].by - stub[0].ay)).toBeCloseTo(STUB_PX, 6)
    expect(stub[0].last).toBe(true)
    expect(stub[0].mark).toBeNull()
    expect(stub[0].half).toBeCloseTo(TIE_PX / 2, 6)
    // The stage hands none over: none runs anywhere.
    stage.ties = []
    frame()
    frame()
    expect(tieLegs()).toHaveLength(0)
  })

  it('is 24 px long as it is seen, also along a way that is not level with the screen: a camera at a slant, at every zoom', () => {
    stage.ties = [tie('t', 'a', null, 'away')]
    mount()
    const [stub] = lines().ties
    // 3D: the camera looks down at a slant from the south-east, so the stub's way (east) runs partly away from it.
    const camera = state().camera
    camera.position.set(400, 300, 400)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    for (const zoom of [0.4, 1, 2.5]) {
      camera.zoom = zoom
      camera.updateProjectionMatrix()
      frame()
      expect(seenLong(stub)).toBeCloseTo(STUB_PX, 2)
    }
    // Seen nearly end-on it stays short: it is not made a spear to be 24 px.
    camera.position.set(500, 6, 0)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    camera.zoom = 1
    camera.updateProjectionMatrix()
    frame()
    expect(seenLong(stub)).toBeLessThan(STUB_PX)
    expect(stub.scale.x / worldPerPixel(camera, state().size.height, { x: 0, y: 0, z: 0 })).toBeLessThanOrEqual(STUB_PX * 3 + 1e-6)
  })

  it('begins a stub at its shape, clear of its sign and of the words beside it: they give way to nothing, and the stub goes no further than its own length', () => {
    stage.ties = [tie('t', 'a', null, 'away')]
    mount()
    const [stub] = lines().ties
    const camera = state().camera
    const { width, height } = state().size
    const onStage = (at: THREE.Vector3): { x: number; y: number } => {
      const p = at.clone().project(camera)
      return { x: (p.x * 0.5 + 0.5) * width, y: (0.5 - p.y * 0.5) * height }
    }
    const pixel = worldPerPixel(camera, height, { x: 0, y: 0, z: 0 })
    // With no sign laid out it begins where the way does.
    const first = stub.position.clone()
    // The way it runs: where its last piece ends, one unit from its start.
    const far = stub.geometry.getAttribute('instanceEnd')
    const runs = new THREE.Vector3(far.getX(far.count - 1), far.getY(far.count - 1), far.getZ(far.count - 1))
    // The sign stands on the corner the stub leaves by: its disc of 12 px round the stub's own start.
    const at = onStage(first)
    stage.signs.set('a', { x: at.x, y: at.y, reach: 12, text: null })
    frame()
    const moved = stub.position.clone().sub(first)
    expect(moved.clone().normalize().dot(runs)).toBeCloseTo(1, 6)
    const begins = onStage(stub.position)
    const off = Math.hypot(begins.x - at.x, begins.y - at.y)
    // Clear of the disc by half its own width, and no further than a step past that.
    expect(off).toBeGreaterThan(12 + 5)
    expect(off).toBeLessThanOrEqual(12 + 5 + 3)
    expect(stub.scale.x / pixel).toBeCloseTo(STUB_PX, 9)
    // With the text beside the sign in its way it does not go on past the words into the open (it was found 80 px
    // from its shape there, where it read as nobody's), and not under them, where it would not be seen.
    const along = { x: (onStage(first.clone().add(runs)).x - at.x), y: (onStage(first.clone().add(runs)).y - at.y) }
    const east = Math.abs(along.x) > Math.abs(along.y)
    stage.signs.set('a', { x: at.x, y: at.y, reach: 12, text: east ? { x: at.x + (along.x > 0 ? 14 : -74), y: at.y - 8, width: 60, height: 16 } : { x: at.x - 8, y: at.y + (along.y > 0 ? 14 : -74), width: 16, height: 60 } })
    const words = stage.signs.get('a')!
    frame()
    // Beside its way, clear of the disc and of the words, and no further from where the way leaves the shape than it is long.
    const past = onStage(stub.position)
    const tip = onStage(stub.position.clone().add(runs.clone().multiplyScalar(STUB_PX * pixel)))
    expect(clearOfSign(past, tip, 5, { ...words, text: words.text && { x: words.text.x + 2, y: words.text.y + 2, width: words.text.width - 4, height: words.text.height - 4 } })).toBe(true)
    expect(Math.hypot(past.x - at.x, past.y - at.y)).toBeLessThanOrEqual(Math.hypot(STUB_NEAR_PX, STUB_NEAR_PX))
    expect(Math.hypot(past.x - at.x, past.y - at.y)).toBeLessThan(14 + 60)
    // The sign gone (the signs turned off, the sign given way): the stub is back at the start of its way.
    stage.signs.clear()
    frame()
    expect(stub.position.distanceTo(first)).toBeCloseTo(0, 9)
  })

  it('follows the stage: a tie that comes is made, one that goes is taken away, a wait that never ends is in its tone', () => {
    stage.ties = [tie('t', 'a', 'b')]
    mount()
    expect(lines().ties).toHaveLength(1)
    stage.ties = [tie('t', 'a', 'b'), tie('u', 'c', 'b', 'dot', true)]
    frame()
    frame()
    expect(lines().ties).toHaveLength(2)
    const never = lines().ties.find((line) => onScreen(line.material.color).join() === onScreen(TONE_COLORS.bad).join())
    expect(never).toBeDefined()
    stage.ties = []
    frame()
    frame()
    expect(lines().ties).toHaveLength(0)
  })

  it('is not in the very drawing in which the stage stops handing a tie over: a picture without the run is one drawing', () => {
    stage.ties = [tie('t', 'a', 'b'), tie('s', 'a', 'd', 'away')]
    mount()
    const before = lines()
    expect(before.ties).toHaveLength(2)
    expect(before.ties.every((line) => line.visible)).toBe(true)
    expect(before.marks.filter((mark) => mark.visible)).toHaveLength(1)
    // `hideRun` empties the stage's list, and the picture is drawn at once: the lines are still there, since
    // React takes them away a moment later, and each has asked the stage for itself and is not drawn.
    stage.ties = []
    act(() => {
      time += 1 / 60
      state().advance(time)
      const now = lines()
      expect(now.ties).toHaveLength(2)
      expect(now.ties.some((line) => line.visible)).toBe(false)
      expect(now.marks.some((mark) => mark.visible)).toBe(false)
    })
    // Both again; then the stub alone goes: the arc is drawn on in that drawing, the stub is not.
    stage.ties = [tie('t', 'a', 'b'), tie('s', 'a', 'd', 'away')]
    frame()
    frame()
    expect(lines().ties.filter((line) => line.visible)).toHaveLength(2)
    stage.ties = [tie('t', 'a', 'b')]
    act(() => {
      time += 1 / 60
      state().advance(time)
      expect(lines().ties).toHaveLength(2)
      expect(lines().ties.filter((line) => line.visible)).toHaveLength(1)
      expect(lines().marks.filter((mark) => mark.visible)).toHaveLength(1)
    })
    // A tie that falls past the eight that are drawn is not drawn either, whatever React still holds.
    stage.ties = [...Array.from({ length: THRESHOLDS.ties + TIES_ALWAYS }, (_, i) => tie(`x${i}`, 'c', 'b')), tie('t', 'a', 'b')]
    act(() => {
      time += 1 / 60
      state().advance(time)
      expect(lines().ties.some((line) => line.visible)).toBe(false)
    })
  })

  it('travels when the runtime writes how far on a tie of the stage, and stands still until it does', () => {
    stage.ties = [tie('t', 'a', 'b')]
    mount()
    const [arc] = lines().ties
    expect(arc.material.dashOffset).toBeCloseTo(0, 9)
    stage.ties = [{ ...tie('t', 'a', 'b'), travel: 0.5 }]
    frame()
    expect(arc.material.dashOffset).toBeCloseTo(-0.5 * (arc.material.dashSize + arc.material.gapSize), 9)
  })

  it('draws the first eight of forty: the weakest chains give way', () => {
    stage.ties = Array.from({ length: 40 }, (_, i) => tie(`t${i}`, i % 2 === 0 ? 'a' : 'c', 'b'))
    mount()
    expect(lines().ties).toHaveLength(THRESHOLDS.ties + TIES_ALWAYS)
  })

  it('is bowed upward in 3D and sideways in the flat view', () => {
    stage.ties = [tie('t', 'a', 'b')]
    mount()
    const highest = (line: EdgeLineObject): number => {
      const starts = line.geometry.getAttribute('instanceStart')
      let top = -Infinity
      for (let i = 0; i < starts.count; i++) top = Math.max(top, starts.getY(i))
      return top
    }
    const flat = highest(lines().ties[0])
    act(() => useUI.getState().setViewMode('3d'))
    frame()
    frame()
    expect(highest(lines().ties[0])).toBeGreaterThan(flat + 50)
  })
})
