import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../../model/defaults'
import type { ArchDocument, NodeItem } from '../../../model/types'
import { DOT_GRAB_PX, DOT_GRAB_PX_COARSE, DOT_OFFSET_PX } from '../dots'
import { useVisuals } from '../visuals'
import { placeDot } from './dotPlacement'
import { pickNode } from '../pick'
import { askDot, askDotAtRest, dotOnAnotherShape, onWayToDot } from './dotTake'
import type { DotView } from './dotTake'
import { DOT_TIGHT_PX } from './dotText'
import { flatCamera, STAGE } from './testing'

/** The flat view of the tests (straight down, one pixel a unit), for a pointer that reaches `grabPx`. */
function flatView(grabPx: number): DotView {
  return { camera: flatCamera(), viewport: STAGE, grabPx }
}

/** A box 160 x 80 around the origin: its north dot is drawn at (0, -54), 14 px outside the middle of that side. */
function scene(): { doc: ArchDocument; box: NodeItem } {
  const doc = createDocument('t')
  const box = createNode({ id: 'box', layerId: doc.layers[0].id, kind: 'box', x: 0, z: 0 })
  doc.nodes[box.id] = box
  return { doc, box }
}

const down = (x: number, z: number) => ({ origin: { x, y: 5000, z }, direction: { x: 0, y: -1, z: 0 } })

describe('whether a dot takes a ray', () => {
  afterEach(() => useVisuals.setState({ onWork: false, onRimArrow: false }))

  it('is asked of the dot where it is drawn: its centre is the one the drawing has', () => {
    const { doc, box } = scene()
    const view = flatView(DOT_GRAB_PX)
    const drawn = new THREE.Vector3()
    placeDot(doc, box, 'n', view.camera, view.viewport, drawn)
    expect(drawn.z).toBeCloseTo(-40 - DOT_OFFSET_PX, 6)
    const asked = askDot(doc, box, 'n', down(0, -54), view)
    expect(asked?.centre.distanceTo(drawn)).toBeCloseTo(0, 6)
    expect(asked).toMatchObject({ takes: true, reach: 10 })
    expect(asked?.distance).toBeCloseTo(0, 6)
  })

  it('takes it within the reach of a mouse (10 px) and not beyond; a finger reaches 16', () => {
    const { doc, box } = scene()
    expect(DOT_GRAB_PX).toBe(10)
    expect(DOT_GRAB_PX_COARSE).toBe(16)
    expect(askDot(doc, box, 'n', down(6, -62), flatView(DOT_GRAB_PX))?.distance).toBeCloseTo(10, 6)
    expect(askDot(doc, box, 'n', down(8, -62), flatView(DOT_GRAB_PX))).toBeNull()
    expect(askDot(doc, box, 'n', down(0, -69), flatView(DOT_GRAB_PX))).toBeNull()
    expect(askDot(doc, box, 'n', down(0, -69), flatView(DOT_GRAB_PX_COARSE))).toMatchObject({ takes: true })
    expect(askDot(doc, box, 'n', down(0, -71), flatView(DOT_GRAB_PX_COARSE))).toBeNull()
  })

  it('reads a ray whose direction is not of length one as the same ray', () => {
    const { doc, box } = scene()
    const long = { origin: { x: 3, y: 5000, z: -58 }, direction: { x: 0, y: -4000, z: 0 } }
    expect(askDot(doc, box, 'n', long, flatView(DOT_GRAB_PX))?.distance).toBeCloseTo(5, 6)
  })

  it('gives way on a piece of work of a run: within reach, and it takes nothing', () => {
    const { doc, box } = scene()
    useVisuals.setState({ onWork: true })
    expect(askDot(doc, box, 'n', down(0, -54), flatView(DOT_GRAB_PX))).toMatchObject({ takes: false })
  })

  it('takes nothing on the plate of a name: the press is the named shape\'s', () => {
    const { doc, box } = scene()
    const view = { ...flatView(DOT_GRAB_PX), onName: () => true }
    expect(askDotAtRest(doc, box, 'n', down(0, -54), view)).toMatchObject({ takes: false })
    expect(askDotAtRest(doc, box, 'n', down(0, -54), flatView(DOT_GRAB_PX))).toMatchObject({ takes: true })
  })

  it('gives way on an arrow that reaches an open diagram from outside: within reach, and it takes nothing', () => {
    const { doc, box } = scene()
    useVisuals.setState({ onRimArrow: true })
    expect(askDot(doc, box, 'n', down(0, -54), flatView(DOT_GRAB_PX))).toMatchObject({ takes: false })
  })

  it('the way to a dot runs from the middle of the shape to the dot, as wide as the dot reaches', () => {
    const { doc, box } = scene()
    const view = flatView(DOT_GRAB_PX)
    // The north dot is drawn at (0, -54): 5 px outside the box on the line to it, and 9 px beside that line.
    expect(onWayToDot(doc, box, 'n', down(0, -45), view)).toBe(true)
    expect(onWayToDot(doc, box, 'n', down(9, -45), view)).toBe(true)
    expect(onWayToDot(doc, box, 'n', down(12, -45), view)).toBe(false)
    // It ends where the dot's own reach ends: 9 px beyond the dot, not 12.
    expect(onWayToDot(doc, box, 'n', down(0, -63), view)).toBe(true)
    expect(onWayToDot(doc, box, 'n', down(0, -66), view)).toBe(false)
    // That place is not on the way to the east dot, at (94, 0).
    expect(onWayToDot(doc, box, 'e', down(0, -45), view)).toBe(false)
    // A finger's way is as wide as a finger reaches.
    expect(onWayToDot(doc, box, 'n', down(14, -45), flatView(DOT_GRAB_PX_COARSE))).toBe(true)
  })

  it('no way leads to a dot that takes nothing', () => {
    const { doc, box } = scene()
    useVisuals.setState({ onWork: true })
    expect(onWayToDot(doc, box, 'n', down(0, -45), flatView(DOT_GRAB_PX))).toBe(false)
  })
})

describe('whether a dot takes a press at rest', () => {
  /** The box with a neighbour to its east, whose west side is at `westSide`: the east dot is drawn at (94, 0), 5 px wide. */
  function crowded(westSide: number): { doc: ArchDocument; box: NodeItem; near: NodeItem } {
    const { doc, box } = scene()
    const near = createNode({ id: 'near', layerId: doc.layers[0].id, kind: 'box', x: westSide + 80, z: 0 })
    doc.nodes[near.id] = near
    return { doc, box, near }
  }
  /** The neighbour's face begins 7 px east of the dot's middle: what is drawn of the dot stands clear, and its reach lies on the face. */
  const BESIDE = 101
  /** The neighbour's face begins 3 px east of the dot's middle: the rim of the dot's disc is seen on it. */
  const ON_RIM = 97
  /** The neighbour's face begins 2 px west of the dot's middle: the dot's middle is seen on it. */
  const UNDER = 92
  /** Where the east dot of the box is drawn in the flat view of the tests, one pixel a unit. */
  const EAST = new THREE.Vector3(94, 0, 0)

  it('gives way on the face of another shape that its wider reach lies on: the press is that shape\'s', () => {
    const { doc, box } = crowded(BESIDE)
    const view = flatView(DOT_GRAB_PX)
    // The neighbour's face begins at 101: 8 and 10 px from the dot's middle the pointer is within its reach and on that face.
    expect(askDotAtRest(doc, box, 'e', down(102, 0), view)).toMatchObject({ takes: false, reach: 10 })
    expect(askDotAtRest(doc, box, 'e', down(104, 0), view)).toMatchObject({ takes: false })
    expect(askDotAtRest(doc, box, 'e', down(102, -5), view)).toMatchObject({ takes: false })
    // A finger reaches further, and no further onto the neighbour.
    expect(askDotAtRest(doc, box, 'e', down(108, 0), flatView(DOT_GRAB_PX_COARSE))).toMatchObject({ takes: false })
  })

  it('offered, it takes a press anywhere on its drawn disc, and beside it as far as it reaches on no shape\'s face', () => {
    const { doc, box } = crowded(BESIDE)
    const view = flatView(DOT_GRAB_PX)
    expect(dotOnAnotherShape(doc, box, EAST, 1, view.camera)).toBe(false)
    // Its middle, and its rim (4.5 px) towards the neighbour, away from it and to both sides.
    for (const [x, z] of [[94, 0], [98.5, 0], [89.5, 0], [94, -4.5], [94, 4.5], [97.1, 3.1]]) {
      expect(askDotAtRest(doc, box, 'e', down(x, z), view)).toMatchObject({ takes: true })
    }
    // The last pixel of the gap before the neighbour's face.
    expect(askDotAtRest(doc, box, 'e', down(100.5, 0), view)).toMatchObject({ takes: true })
    // The gap between the two shapes is nobody's face: 8 px west of the dot's middle, and 12 for a finger.
    expect(askDotAtRest(doc, box, 'e', down(86, 0), view)).toMatchObject({ takes: true })
    expect(askDotAtRest(doc, box, 'e', down(82, 0), flatView(DOT_GRAB_PX_COARSE))).toMatchObject({ takes: true })
    // Out of reach it is no dot at all, as ever.
    expect(askDotAtRest(doc, box, 'e', down(105, 0), view)).toBeNull()
  })

  it('is not offered where the rim of its drawn disc is seen on the face of another shape, though its middle stands clear', () => {
    const { doc, box } = crowded(ON_RIM)
    const view = flatView(DOT_GRAB_PX)
    expect(dotOnAnotherShape(doc, box, EAST, 1, view.camera)).toBe(true)
    // Its middle and the gap west of it are on no face, and the dot takes nothing there: it is not drawn.
    expect(askDotAtRest(doc, box, 'e', down(94, 0), view)).toMatchObject({ takes: false, reach: 10 })
    expect(askDotAtRest(doc, box, 'e', down(90, 0), view)).toMatchObject({ takes: false })
    expect(askDotAtRest(doc, box, 'e', down(98, 0), view)).toMatchObject({ takes: false })
    expect(askDotAtRest(doc, box, 'e', down(90, 0), flatView(DOT_GRAB_PX_COARSE))).toMatchObject({ takes: false })
  })

  it('is not offered where the edge of another shape\'s face runs through its middle: no fraction of a pixel decides', () => {
    for (const westSide of [94.4, 94.01, 95]) {
      const { doc, box } = crowded(westSide)
      const view = flatView(DOT_GRAB_PX)
      expect(dotOnAnotherShape(doc, box, EAST, 1, view.camera)).toBe(true)
      expect(askDotAtRest(doc, box, 'e', down(94, 0), view)).toMatchObject({ takes: false })
      expect(askDotAtRest(doc, box, 'e', down(93, 0), view)).toMatchObject({ takes: false })
    }
  })

  it('is asked of what is drawn of it and the pixel a pointer stands in (5.5 px): a face a pixel beyond that leaves it offered, one within it does not', () => {
    const view = flatView(DOT_GRAB_PX)
    const clear = crowded(94 + DOT_TIGHT_PX + 1)
    expect(dotOnAnotherShape(clear.doc, clear.box, EAST, 1, view.camera)).toBe(false)
    expect(askDotAtRest(clear.doc, clear.box, 'e', down(94, 0), view)).toMatchObject({ takes: true })
    expect(askDotAtRest(clear.doc, clear.box, 'e', down(98.5, 0), view)).toMatchObject({ takes: true })
    const short = crowded(94 + DOT_TIGHT_PX - 0.5)
    expect(dotOnAnotherShape(short.doc, short.box, EAST, 1, view.camera)).toBe(true)
    expect(askDotAtRest(short.doc, short.box, 'e', down(94, 0), view)).toMatchObject({ takes: false })
    // A corner of the neighbour that reaches onto the disc from the side counts as its side does.
    const corner = crowded(ON_RIM)
    corner.near.position = { ...corner.near.position, z: 40 + 3 }
    expect(dotOnAnotherShape(corner.doc, corner.box, EAST, 1, view.camera)).toBe(true)
    corner.near.position = { ...corner.near.position, z: 40 + 5 }
    expect(dotOnAnotherShape(corner.doc, corner.box, EAST, 1, view.camera)).toBe(false)
  })

  it('is not offered where its middle is seen on the face of another shape: it takes nothing, on its own disc and in the gap alike', () => {
    const { doc, box } = crowded(UNDER)
    const view = flatView(DOT_GRAB_PX)
    expect(dotOnAnotherShape(doc, box, EAST, 1, view.camera)).toBe(true)
    // The dot's own middle, the neighbour's face beside it, and the gap west of the face.
    expect(askDotAtRest(doc, box, 'e', down(94, 0), view)).toMatchObject({ takes: false, reach: 10 })
    expect(askDotAtRest(doc, box, 'e', down(98, 0), view)).toMatchObject({ takes: false })
    expect(askDotAtRest(doc, box, 'e', down(88, 0), view)).toMatchObject({ takes: false })
    expect(askDotAtRest(doc, box, 'e', down(88, 0), flatView(DOT_GRAB_PX_COARSE))).toMatchObject({ takes: false })
  })

  it('leaves the shape its other dots: the side that stands clear is connected from as ever', () => {
    const { doc, box } = crowded(UNDER)
    const view = flatView(DOT_GRAB_PX)
    for (const [side, x, z] of [['n', 0, -54], ['s', 0, 54], ['w', -94, 0]] as const) {
      expect(askDotAtRest(doc, box, side, down(x, z), view)).toMatchObject({ takes: true })
    }
  })

  it('is offered again the moment the whole of it stands clear: the neighbour moved away, or the view nearer', () => {
    const { doc, box, near } = crowded(UNDER)
    const view = flatView(DOT_GRAB_PX)
    // Twice as near, the dot stands 14 px outside its side as ever, which is 7 units: at (87, 0), in the gap, and
    // what is drawn of it ends 2.75 units further, short of the neighbour's face at 92.
    const nearer = flatView(DOT_GRAB_PX)
    ;(nearer.camera as THREE.OrthographicCamera).zoom = 2
    ;(nearer.camera as THREE.OrthographicCamera).updateProjectionMatrix()
    expect(askDotAtRest(doc, box, 'e', down(87, 0), nearer)).toMatchObject({ takes: true })
    expect(askDotAtRest(doc, box, 'e', down(94, 0), view)).toMatchObject({ takes: false })
    // Its middle clear and its rim not yet: still not offered.
    near.position = { ...near.position, x: near.position.x + 3 }
    expect(dotOnAnotherShape(doc, box, EAST, 1, view.camera)).toBe(true)
    near.position = { ...near.position, x: near.position.x + 5 }
    expect(dotOnAnotherShape(doc, box, EAST, 1, view.camera)).toBe(false)
    expect(askDotAtRest(doc, box, 'e', down(94, 0), view)).toMatchObject({ takes: true })
  })

  it('is asked as the camera sees it: in the 3D view a dot in a gap of the plan may be seen on the side of the shape behind', () => {
    const { doc, box } = scene()
    const behind = createNode({ id: 'behind', layerId: doc.layers[0].id, kind: 'box', x: 0, z: -40 - 30 - 40 })
    doc.nodes[behind.id] = behind
    const tilted = new THREE.PerspectiveCamera(40, STAGE.width / STAGE.height, 1, 5000)
    tilted.position.set(0, 600, 600)
    tilted.lookAt(0, 0, 0)
    tilted.updateMatrixWorld()
    const centre = new THREE.Vector3()
    const scale = placeDot(doc, box, 'n', tilted, STAGE, centre)
    // On the plan the dot stands in the gap of 30 between the two shapes.
    expect(centre.z).toBeLessThan(-40)
    expect(centre.z).toBeGreaterThan(-70)
    expect(pickNode(doc, { origin: { x: centre.x, y: 5000, z: centre.z }, direction: { x: 0, y: -1, z: 0 } }, () => true)).toBeNull()
    expect(dotOnAnotherShape(doc, box, centre, scale, tilted)).toBe(true)
    expect(dotOnAnotherShape(doc, box, centre, 1, flatCamera())).toBe(false)
  })

  it('asks the shapes beside the dot alone and misses none: wherever a shape stands in the 3D view, the answer is that of every line asked of it', () => {
    const { doc, box } = scene()
    const other = createNode({ id: 'other', layerId: doc.layers[0].id, kind: 'box', x: 0, z: 0 })
    doc.nodes[other.id] = other
    const tilted = new THREE.PerspectiveCamera(40, STAGE.width / STAGE.height, 1, 5000)
    tilted.position.set(0, 600, 600)
    tilted.lookAt(0, 0, 0)
    tilted.updateMatrixWorld()
    const centre = new THREE.Vector3()
    const scale = placeDot(doc, box, 'n', tilted, STAGE, centre)
    const through = (point: THREE.Vector3) => ({ origin: tilted.position, direction: point.clone().sub(tilted.position).normalize() })
    const sights = [through(centre)]
    for (let i = 0; i < 24; i++) {
      const turn = (2 * Math.PI * i) / 24
      const onRim = new THREE.Vector3(Math.cos(turn), Math.sin(turn), 0).applyQuaternion(tilted.quaternion)
      sights.push(through(onRim.multiplyScalar(DOT_TIGHT_PX * scale).add(centre)))
    }
    const seen = { on: 0, clear: 0 }
    for (let x = -130; x <= 130; x += 13) {
      for (let z = -400; z <= -60; z += 5) {
        other.position = { ...other.position, x, z }
        const on = sights.some((sight) => pickNode(doc, sight, (shape) => shape.id === other.id) !== null)
        expect(dotOnAnotherShape(doc, box, centre, scale, tilted), `the other shape at ${x}, ${z}`).toBe(on)
        seen[on ? 'on' : 'clear']++
      }
    }
    expect(seen.on).toBeGreaterThan(100)
    expect(seen.clear).toBeGreaterThan(100)
  })

  it('keeps its reach over a zone the shape stands in: a zone is a backdrop', () => {
    const { doc, box } = scene()
    const zone = createNode({ id: 'zone', layerId: doc.layers[0].id, kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 400 } })
    doc.nodes[zone.id] = zone
    expect(pickNode(doc, down(6, -62), () => true)?.id).toBe('zone')
    expect(pickNode(doc, down(0, -54), () => true)?.id).toBe('zone')
    expect(askDotAtRest(doc, box, 'n', down(6, -62), flatView(DOT_GRAB_PX))).toMatchObject({ takes: true })
  })

  it('leaves a carried end to the rule of the landing: the dot holds it there as before', () => {
    const view = flatView(DOT_GRAB_PX)
    const beside = crowded(BESIDE)
    expect(askDot(beside.doc, beside.box, 'e', down(102, 0), view)).toMatchObject({ takes: true })
    const onRim = crowded(ON_RIM)
    expect(askDot(onRim.doc, onRim.box, 'e', down(98, 0), view)).toMatchObject({ takes: true })
    expect(askDot(onRim.doc, onRim.box, 'e', down(94, 0), view)).toMatchObject({ takes: true })
    const under = crowded(UNDER)
    expect(askDot(under.doc, under.box, 'e', down(94, 0), view)).toMatchObject({ takes: true })
  })

  it('leaves the line of a loop beside it to the loop: on what is drawn of the dot the press is the dot\'s, beside that the loop\'s', () => {
    const { doc, box } = scene()
    const onLoop: DotView = { ...flatView(DOT_GRAB_PX), onLoopLine: () => true }
    // The north dot is drawn at (0, -54): its middle, and its disc with the pixel a pointer stands in (5.5 px).
    expect(askDotAtRest(doc, box, 'n', down(0, -54), onLoop)).toMatchObject({ takes: true })
    expect(askDotAtRest(doc, box, 'n', down(5, -54), onLoop)).toMatchObject({ takes: true })
    // Six pixels beside its middle, and at the end of its reach: a click there picks the loop and adds no shape.
    expect(askDotAtRest(doc, box, 'n', down(6, -54), onLoop)).toMatchObject({ takes: false, reach: 10 })
    expect(askDotAtRest(doc, box, 'n', down(-10, -54), onLoop)).toMatchObject({ takes: false })
    // With no loop there the dot has the same press, as far as it reaches.
    const noLoop: DotView = { ...flatView(DOT_GRAB_PX), onLoopLine: () => false }
    expect(askDotAtRest(doc, box, 'n', down(6, -54), noLoop)).toMatchObject({ takes: true })
    expect(askDotAtRest(doc, box, 'n', down(-10, -54), noLoop)).toMatchObject({ takes: true })
    // A finger reaches 16 px: the same rule over its wider reach.
    expect(askDotAtRest(doc, box, 'n', down(14, -54), { ...onLoop, grabPx: DOT_GRAB_PX_COARSE })).toMatchObject({ takes: false })
    expect(askDotAtRest(doc, box, 'n', down(14, -54), { ...noLoop, grabPx: DOT_GRAB_PX_COARSE })).toMatchObject({ takes: true })
    expect(askDotAtRest(doc, box, 'n', down(5, -54), { ...onLoop, grabPx: DOT_GRAB_PX_COARSE })).toMatchObject({ takes: true })
  })

  it('asks for a loop only where the answer decides: not on what is drawn of the dot, and not out of its reach', () => {
    const { doc, box } = scene()
    let asked = 0
    const counting: DotView = { ...flatView(DOT_GRAB_PX), onLoopLine: () => (asked++, false) }
    askDotAtRest(doc, box, 'n', down(0, -54), counting)
    askDotAtRest(doc, box, 'n', down(5, -54), counting)
    askDotAtRest(doc, box, 'n', down(11, -54), counting)
    expect(asked).toBe(0)
    askDotAtRest(doc, box, 'n', down(6, -54), counting)
    expect(asked).toBe(1)
    // A carried end is ruled by the landing: its dots ask for no loop.
    askDot(doc, box, 'n', down(6, -54), counting)
    expect(asked).toBe(1)
  })

  it('is the same test wherever no other shape is under the pointer or under the dot', () => {
    const { doc, box } = scene()
    const view = flatView(DOT_GRAB_PX)
    for (const ray of [down(0, -54), down(6, -62), down(8, -62)]) {
      expect(askDotAtRest(doc, box, 'n', ray, view)).toEqual(askDot(doc, box, 'n', ray, view))
    }
    useVisuals.setState({ onWork: true })
    expect(askDotAtRest(doc, box, 'n', down(0, -54), view)).toMatchObject({ takes: false })
    useVisuals.setState({ onWork: false })
  })
})
