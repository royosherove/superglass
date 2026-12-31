import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createNode } from '../../model/defaults'
import { footprintBounds, footprintCorners } from '../../model/geometry'
import type { Vec3 } from '../../model/types'
import { DOT_OFFSET_PX, DOT_RADIUS_PX } from '../interaction/dots'
import { sayNamesOnPlates } from '../names'
import { gizmoStand } from './crowding'
import {
  heightHandleAt,
  heightCorner,
  heightDraws,
  heightOfSeveralAt,
  heightReach,
  knobSaysSide,
  liftSaysSide,
  looksDownTheUpright,
  NAME_GAP,
  plateRise,
  plateSide,
  plateSideAt,
  SEVERAL_GAP,
  underOneHandle,
} from './heightStand'
import { ARROW_HEAD, AXIS_TO, HEIGHT_NEAR, HEIGHT_OUTSET, HEIGHT_REACH, HEIGHT_SIZE, KNOB_EAST, KNOB_NORTH, KNOB_SIZE, PLATE_ASIDE, PLATE_LINE, PLATE_WRAP } from './metrics'
import { worldPerPixel } from './screenSpace'

vi.mock('../bridge', () => ({ bridge: { root: { size: { width: 1280, height: 720 } } }, invalidate: () => {} }))

const box = (rotation = 0) => createNode({ layerId: 'l', kind: 'box', x: 100, z: 50, size: { width: 160, depth: 80 }, rotation })

const SHAPE = box()
const BOUNDS = footprintBounds(SHAPE)
const TOP = SHAPE.size.height
const STAGE = { width: 1280, height: 720 }

/** A camera `far` from the middle of the shape, `azimuth` degrees round it from the south and `elevation` up. */
function cameraFrom(azimuth: number, elevation: number, far: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(40, STAGE.width / STAGE.height, 1, 20000)
  const a = (azimuth * Math.PI) / 180
  const e = (elevation * Math.PI) / 180
  camera.position.set(100 + far * Math.cos(e) * Math.sin(a), TOP / 2 + far * Math.sin(e), 50 + far * Math.cos(e) * Math.cos(a))
  camera.lookAt(100, TOP / 2, 50)
  camera.updateMatrixWorld()
  return camera
}
/** The direction on the layer plane that runs to the right on screen, as crowding.ts reads it from the camera's turn. */
function rightOf(camera: THREE.Camera): { x: number; z: number } {
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
  return { x: right.x, z: right.z }
}
function onStage(camera: THREE.Camera, p: Vec3): { x: number; y: number } {
  const v = new THREE.Vector3(p.x, p.y, p.z).project(camera)
  return { x: ((v.x + 1) / 2) * STAGE.width, y: ((1 - v.y) / 2) * STAGE.height }
}
/** The corners of a shape's top face as a camera draws them. */
const topCorners = (camera: THREE.Camera, shape = SHAPE) => footprintCorners(shape).map((c) => onStage(camera, { x: c.x, y: TOP, z: c.z }))
/** The handle of a shape for a camera, as everything that draws it or keeps clear of it asks for it. */
const handleFor = (camera: THREE.Camera, shape = SHAPE, right = rightOf(camera)) =>
  heightHandleAt(shape, TOP, { camera, viewportHeight: STAGE.height }, right)

/** A camera in each quarter, with the corner of the shape that is drawn furthest right from there (as crowding.test.ts has them). */
const QUARTERS = [
  { from: 'south-east', azimuth: 35, corner: { x: 180, z: 10 } },
  { from: 'south-west', azimuth: 305, corner: { x: 180, z: 90 } },
  { from: 'north-west', azimuth: 215, corner: { x: 20, z: 90 } },
  { from: 'north-east', azimuth: 125, corner: { x: 20, z: 10 } },
]

describe("where the height's handle stands", () => {
  it('outside the north-east corner as the 3D view opens: its outset straight to the right of it on screen, level with the top face', () => {
    const camera = cameraFrom(35, 35, 900)
    const at = handleFor(camera)!
    const corner = onStage(camera, { x: 180, y: TOP, z: 10 })
    const foot = onStage(camera, at.foot)
    expect(at.foot.y).toBe(TOP)
    expect(foot.x - corner.x).toBeCloseTo(HEIGHT_OUTSET, 3)
    expect(foot.y).toBeCloseTo(corner.y, 3)
  })

  it("from wherever the camera looks, at the corner opposite the move controls': the one furthest right on screen", () => {
    for (const view of QUARTERS) {
      const camera = cameraFrom(view.azimuth, 35, 900)
      const arrows = gizmoStand(BOUNDS, rightOf(camera))
      const corner = onStage(camera, { x: view.corner.x, y: TOP, z: view.corner.z })
      const foot = onStage(camera, handleFor(camera)!.foot)
      // Straight to the right of that corner as it is drawn, which no corner of the shape is further right than…
      expect(foot.x - corner.x, view.from).toBeCloseTo(HEIGHT_OUTSET, 3)
      expect(foot.y, view.from).toBeCloseTo(corner.y, 3)
      for (const c of topCorners(camera)) expect(c.x, view.from).toBeLessThanOrEqual(corner.x + 1e-9)
      // …and that is the corner at the other end from the arrows', in x and in z.
      expect(view.corner.x, view.from).not.toBe(arrows.corner.x)
      expect(view.corner.z, view.from).not.toBe(arrows.corner.z)
    }
  })

  it('looking along an axis too, where two corners are as far right as each other: level with the one opposite the arrows', () => {
    const ALONG = [
      { azimuth: 0, right: { x: 1, z: 0 } },
      { azimuth: 270, right: { x: 0, z: 1 } },
      { azimuth: 180, right: { x: -1, z: 0 } },
      { azimuth: 90, right: { x: 0, z: -1 } },
    ]
    for (const { azimuth, right } of ALONG) {
      const arrows = gizmoStand(BOUNDS, right)
      const { foot } = handleFor(cameraFrom(azimuth, 30, 900), SHAPE, right)!
      // Its outset runs along the axis the view looks across, so across it the foot is where its corner is.
      const [level, arrowsLevel, sides] = right.x !== 0 ? [foot.z, arrows.corner.z, [BOUNDS.minZ, BOUNDS.maxZ]] : [foot.x, arrows.corner.x, [BOUNDS.minX, BOUNDS.maxX]]
      expect(sides, `from ${azimuth} degrees`).toContain(level)
      expect(level, `from ${azimuth} degrees`).not.toBe(arrowsLevel)
    }
    // From the south the corner is the far one on the right, the north-east one.
    expect(handleFor(cameraFrom(0, 30, 900), SHAPE, { x: 1, z: 0 })!.foot.z).toBe(10)
  })

  it('seen along a side from near, its outset right of the near corner, which perspective draws further right: still level with its own', () => {
    const camera = cameraFrom(0, 30, 260)
    const far = onStage(camera, { x: 180, y: TOP, z: 10 })
    const near = onStage(camera, { x: 180, y: TOP, z: 90 })
    expect(near.x).toBeGreaterThan(far.x + 20)
    const foot = onStage(camera, handleFor(camera)!.foot)
    expect(foot.x - near.x).toBeCloseTo(HEIGHT_OUTSET, 3)
    expect(foot.y).toBeCloseTo(far.y, 3)
  })

  it('never on the shape: its outset or more to the right of every corner of the top face, from every side, far and near', () => {
    for (const far of [9000, 900, 400, 260]) {
      for (const elevation of [6, 20, 45]) {
        for (let azimuth = 0; azimuth < 360; azimuth += 15) {
          const camera = cameraFrom(azimuth, elevation, far)
          const at = handleFor(camera)
          const where = `from ${azimuth} degrees, ${elevation} up, ${far} away`
          expect(at, where).not.toBeNull()
          const rightmost = Math.max(...topCorners(camera).map((c) => c.x))
          expect(onStage(camera, at!.foot).x - rightmost, where).toBeGreaterThan((at!.roomy ? HEIGHT_OUTSET : HEIGHT_NEAR) - 0.001)
        }
      }
    }
  })

  it('never on the shape, however it is turned', () => {
    const camera = cameraFrom(35, 35, 900)
    for (const rotation of [0, 30, 45, 90, 135, 200, 315]) {
      const turned = box(rotation)
      const at = handleFor(camera, turned)!
      const rightmost = Math.max(...topCorners(camera, turned).map((c) => c.x))
      expect(onStage(camera, at.foot).x - rightmost, `turned ${rotation} degrees`).toBeGreaterThan((at.roomy ? HEIGHT_OUTSET : HEIGHT_NEAR) - 0.001)
    }
  })

  it('at its full outset on a shape with room on screen for its corner handles', () => {
    const camera = cameraFrom(30, 35, 600)
    const at = handleFor(camera)!
    expect(at.roomy).toBe(true)
    expect(onStage(camera, at.foot).x - onStage(camera, { x: 180, y: TOP, z: 10 }).x).toBeCloseTo(HEIGHT_OUTSET, 3)
  })

  it('and nearer, at the same corner, with the word that it has no room, on a shape too small on screen for them', () => {
    const camera = cameraFrom(30, 35, 9000)
    const at = handleFor(camera)!
    const corner = onStage(camera, { x: 180, y: TOP, z: 10 })
    const foot = onStage(camera, at.foot)
    expect(at.roomy).toBe(false)
    expect(foot.x - corner.x).toBeCloseTo(HEIGHT_NEAR, 3)
    expect(foot.y).toBeCloseTo(corner.y, 3)
    expect(HEIGHT_NEAR).toBeLessThan(HEIGHT_OUTSET)
  })

  it('and nowhere where the camera looks along the upright', () => {
    expect(handleFor(cameraFrom(0, 89, 600))).toBeNull()
  })

  it('keeps what is drawn of it 5 px off the rotate knob at rest', () => {
    // The knob's middle is never further from its corner on screen than its two offsets together, and nearest
    // the capsule when it stands straight to the right of the corner, level with the capsule's foot. The
    // capsule's lower end is a half disc whose middle is half its width above its foot. Reckoned flat; a
    // camera's perspective takes up to 0.7 px of it (5.3 px at the least, measured in the app from 1,728 sides).
    const knobOut = Math.hypot(KNOB_EAST, KNOB_NORTH)
    const between = Math.hypot(HEIGHT_OUTSET - knobOut, HEIGHT_SIZE / 2) - KNOB_SIZE / 2 - HEIGHT_SIZE / 2
    expect(between).toBeGreaterThanOrEqual(5)
  })

  it('keeps what is drawn of it 5 px off a connection dot where it has come in: seen along a side, the corner and that dot are one place', () => {
    // The dot stands DOT_OFFSET_PX outside the middle of the side, level with the top face, as the capsule's foot is.
    const between = Math.hypot(HEIGHT_NEAR - DOT_OFFSET_PX, HEIGHT_SIZE / 2) - DOT_RADIUS_PX - HEIGHT_SIZE / 2
    expect(between - 1).toBeGreaterThanOrEqual(5)
  })

  it('a view looks down the upright from straight above and from nearly so, as the Top view does, and from no slant', () => {
    expect(looksDownTheUpright(cameraFrom(0, 89.9, 600))).toBe(true)
    expect(looksDownTheUpright(cameraFrom(140, 80, 600))).toBe(true)
    expect(looksDownTheUpright(cameraFrom(0, 70, 600))).toBe(false)
    expect(looksDownTheUpright(cameraFrom(30, 35, 600))).toBe(false)
    expect(looksDownTheUpright(cameraFrom(0, 0, 600))).toBe(false)
  })
})

describe('which shapes follow one handle for their heights', () => {
  const shape = (id: string, kind: 'box' | 'text' | 'zone') => createNode({ id, layerId: 'l', kind, x: 0, z: 0 })

  it('those that have a height, and first the one selected last: the handle stands at it', () => {
    const [a, b, c] = [shape('a', 'box'), shape('b', 'zone'), shape('c', 'box')]
    expect(underOneHandle([a, b, c]).map((node) => node.id)).toEqual(['c', 'a', 'b'])
    expect(underOneHandle([c, a]).map((node) => node.id)).toEqual(['a', 'c'])
  })

  it('never free text, which lies flat: the handle stands at the last shape before it', () => {
    const [a, b, t] = [shape('a', 'box'), shape('b', 'box'), shape('t', 'text')]
    expect(underOneHandle([a, b, t]).map((node) => node.id)).toEqual(['b', 'a'])
    expect(underOneHandle([t, a]).map((node) => node.id)).toEqual(['a'])
    expect(underOneHandle([t])).toEqual([])
  })
})

describe('where the plates of the handles beside it stand, so that neither lies on it', () => {
  const PLATE = PLATE_ASIDE + PLATE_WRAP

  it("the lift arrow's sentence stands left of the arrow wherever a plate has room there", () => {
    expect(liftSaysSide(PLATE, 0)).toBe('aboveLeft')
    expect(liftSaysSide(400, 400)).toBe('aboveLeft')
  })

  it('else right of the arrow, where a plate ends before the handle it names', () => {
    expect(liftSaysSide(PLATE - 1, PLATE)).toBe('above')
    // A text has no such handle: nothing on the right to lie on.
    expect(liftSaysSide(20, Infinity)).toBe('above')
  })

  it('and nowhere where neither side holds a plate', () => {
    expect(liftSaysSide(PLATE - 1, PLATE - 1)).toBeNull()
    expect(liftSaysSide(120, 0)).toBeNull()
  })

  it("the rotate knob's angle stands beside the knob while no capsule stands there", () => {
    const knob = { x: 440, y: 272 }
    expect(knobSaysSide(knob, null)).toBe('beside')
    // The capsule at another corner of the shape: far to the right, to the left, or well below.
    expect(knobSaysSide(knob, { x: 640, y: 270 })).toBe('beside')
    expect(knobSaysSide(knob, { x: 300, y: 270 })).toBe('beside')
    expect(knobSaysSide(knob, { x: 470, y: 360 })).toBe('beside')
  })

  it('and up and to the left of the knob where the capsule stands beside it, as the 3D view opens', () => {
    // As measured on "Client" of the sample "tiny" at 1280 x 720: the knob's middle and the capsule's foot.
    expect(knobSaysSide({ x: 440.2, y: 271.5 }, { x: 460.7, y: 269.8 })).toBe('aboveLeft')
    // At the two ends of where the capsule stands when the two share a corner.
    const reach = HEIGHT_OUTSET + KNOB_EAST + KNOB_NORTH
    expect(knobSaysSide({ x: 440, y: 272 }, { x: 440 + reach, y: 272 })).toBe('aboveLeft')
    expect(knobSaysSide({ x: 440, y: 272 }, { x: 440 + reach + 1, y: 272 })).toBe('beside')
  })
})

describe('on which side of the handle its plate stands', () => {
  it('up and to the right, away from the shape, and up and to the left only where a plate has no room on the right', () => {
    const plate = PLATE_ASIDE + PLATE_WRAP
    expect(plateSide(200, 900)).toBe('above')
    expect(plateSide(900 - plate, 900)).toBe('above')
    expect(plateSide(900 - plate + 1, 900)).toBe('aboveLeft')
    expect(plateSide(880, 900)).toBe('aboveLeft')
  })

  it('on the right it begins a line under the capsule\'s middle, beside it; on the left at the middle, clear of the rotate knob', () => {
    expect(plateRise('above')).toBe(HEIGHT_SIZE - PLATE_LINE)
    expect(plateRise('aboveLeft')).toBe(HEIGHT_SIZE)
    // The knob reaches this far above the level of the corner it stands at: a plate on the left ends above it.
    expect(plateRise('aboveLeft') + 12).toBeGreaterThan(KNOB_NORTH + KNOB_SIZE / 2 + 2)
  })

  it('what keeps clear of the handle keeps clear of the plate where it stands: a line more where it stands on the left', () => {
    expect(heightReach('above')).toBe(HEIGHT_REACH)
    expect(heightReach('aboveLeft')).toBe(HEIGHT_REACH + PLATE_LINE)
  })

  it('says the room the capsule and its plate take at their most: a box each, from the foot up', () => {
    const capsule = { left: 500 - HEIGHT_SIZE / 2, right: 500 + HEIGHT_SIZE / 2, top: 300 - 2 * HEIGHT_SIZE, bottom: 300 }
    expect(heightDraws({ x: 500, y: 300 }, 'above')).toEqual([
      capsule,
      { left: 500 + PLATE_ASIDE, right: 500 + PLATE_ASIDE + PLATE_WRAP, top: 300 - HEIGHT_REACH, bottom: 300 },
    ])
    expect(heightDraws({ x: 500, y: 300 }, 'aboveLeft')).toEqual([
      capsule,
      { left: 500 - PLATE_ASIDE - PLATE_WRAP, right: 500 - PLATE_ASIDE, top: 300 - HEIGHT_REACH - PLATE_LINE, bottom: 300 },
    ])
  })

  it('names the corner of the top face it stands outside of in every view: also straight down, where it is not offered', () => {
    const node = createNode({ id: 'a', layerId: 'l', kind: 'box', x: 100, z: 40 })
    const bounds = footprintBounds(node)
    // As the 3D view opens the screen's right runs east and north: the far corner is the north-east one.
    expect(heightCorner(node, 34, { x: 0.7, z: -0.7 })).toEqual({ x: bounds.maxX, y: 34, z: bounds.minZ })
    // Straight down, north at the top of the screen: the corner furthest right, and of those the one furthest up.
    expect(heightCorner(node, 34, { x: 1, z: 0 })).toEqual({ x: bounds.maxX, y: 34, z: bounds.minZ })
    expect(heightCorner(node, 34, { x: -0.7, z: 0.7 })).toEqual({ x: bounds.minX, y: 34, z: bounds.maxZ })
  })
})

describe('where the one handle of the heights of several selected shapes stands', () => {
  /** Two things of a pottery on one floor: the wheel was selected last and bears the handle, the kiln stands east of it. */
  const WHEEL = createNode({ id: 'wheel', layerId: 'l', kind: 'box', x: 100, z: 50, size: { width: 160, depth: 80 } })
  const KILN = createNode({ id: 'kiln', layerId: 'l', kind: 'box', x: 420, z: 50, size: { width: 160, depth: 80 } })
  /** Where their move arrows stand: the middle of the box round both. */
  const MIDDLE = { x: 260, y: TOP / 2, z: 50 }
  type Box = { left: number; right: number; top: number; bottom: number }

  /** Picture `i` of sixty of one whole round of a camera that looks at the middle of the two from a slant, `times` as far away. */
  function roundAt(i: number, times = 1): THREE.PerspectiveCamera {
    const camera = new THREE.PerspectiveCamera(40, STAGE.width / STAGE.height, 1, 20000)
    const a = (i * 6 * Math.PI) / 180
    camera.position.set(MIDDLE.x + 780 * times * Math.sin(a), MIDDLE.y + 450 * times, MIDDLE.z + 780 * times * Math.cos(a))
    camera.lookAt(MIDDLE.x, MIDDLE.y, MIDDLE.z)
    camera.updateMatrixWorld()
    return camera
  }
  const ROUND = Array.from({ length: 60 }, (_, i) => roundAt(i))
  const viewOf = (camera: THREE.Camera) => ({ camera, viewportHeight: STAGE.height })
  const around = (points: Array<{ x: number; y: number }>): Box => ({
    left: Math.min(...points.map((p) => p.x)),
    right: Math.max(...points.map((p) => p.x)),
    top: Math.min(...points.map((p) => p.y)),
    bottom: Math.max(...points.map((p) => p.y)),
  })
  /** The clear strip between two boxes of the stage, below nought where they lie on each other. */
  const between = (a: Box, b: Box): number => Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom)
  /** The box of the three move arrows as a camera draws them, from the middle to their heads. */
  function arrowsOn(camera: THREE.Camera): Box {
    const reach = (AXIS_TO + ARROW_HEAD) * worldPerPixel(camera, STAGE.height, MIDDLE)
    const ends = [MIDDLE, { ...MIDDLE, x: MIDDLE.x + reach }, { ...MIDDLE, y: MIDDLE.y + reach }, { ...MIDDLE, z: MIDDLE.z + reach }]
    return around(ends.map((end) => onStage(camera, end)))
  }
  /** The box of a capsule as a camera draws it, and the box of the capsule with its post down to the floor. */
  function capsuleOn(camera: THREE.Camera, foot: Vec3): Box {
    return heightDraws(onStage(camera, foot), 'above')[0]
  }
  function handleOn(camera: THREE.Camera, foot: Vec3): Box {
    const capsule = capsuleOn(camera, foot)
    return around([{ x: capsule.left, y: capsule.top }, { x: capsule.right, y: capsule.bottom }, onStage(camera, { ...foot, y: 0 })])
  }
  /** The box of a whole shape as a camera draws it. */
  const faceOf = (camera: THREE.Camera, shape: typeof WHEEL): Box =>
    around(footprintCorners(shape).flatMap((c) => [0, TOP].map((y) => onStage(camera, { x: c.x, y, z: c.z }))))
  const ofOne = (camera: THREE.Camera) => heightHandleAt(WHEEL, TOP, viewOf(camera), rightOf(camera))!
  const atItsLeft = (camera: THREE.Camera) => heightHandleAt(WHEEL, TOP, viewOf(camera), { x: -rightOf(camera).x, z: -rightOf(camera).z })!
  const ofSeveral = (camera: THREE.Camera) => heightOfSeveralAt(WHEEL, 0, TOP, MIDDLE, viewOf(camera), rightOf(camera))!
  const count = (holds: (camera: THREE.Camera) => boolean): number => ROUND.filter(holds).length

  it('keeps its gap from the move arrows in every one of sixty pictures of a round of the camera, where the place of the handle of one shape came nearer in 19', () => {
    expect(count((camera) => between(handleOn(camera, ofOne(camera).foot), arrowsOn(camera)) < SEVERAL_GAP)).toBe(19)
    expect(count((camera) => between(handleOn(camera, ofSeveral(camera).foot), arrowsOn(camera)) < SEVERAL_GAP - 0.5)).toBe(0)
  })

  it('stands exactly where the handle of one shape stands, at the right of its bearer, in every picture in which that place keeps the gap', () => {
    const clear = ROUND.filter((camera) => between(handleOn(camera, ofOne(camera).foot), arrowsOn(camera)) >= SEVERAL_GAP + 0.5)
    expect(clear.length).toBe(41)
    expect(clear.filter((camera) => ofSeveral(camera).left).length).toBe(0)
    for (const camera of clear) expect(ofSeveral(camera)).toEqual({ ...ofOne(camera), left: false })
  })

  it('stands outside the corner of its bearer that is drawn furthest left, as far out to the left, in the pictures in which it steps over', () => {
    const over = ROUND.filter((camera) => ofSeveral(camera).left)
    expect(over.length).toBe(19)
    for (const camera of over) {
      const foot = onStage(camera, ofSeveral(camera).foot)
      const corners = topCorners(camera, WHEEL)
      expect(Math.min(...corners.map((c) => c.x)) - foot.x).toBeGreaterThan(HEIGHT_OUTSET - 0.5)
      expect(Math.min(...corners.map((c) => c.x)) - foot.x).toBeLessThan(HEIGHT_OUTSET + 12)
    }
  })

  it('goes from one side of its bearer to the other four times in that round', () => {
    const sides = ROUND.map((camera) => ofSeveral(camera).left)
    expect(sides.filter((left, i) => left !== sides[(i + 1) % sides.length]).length).toBe(4)
  })

  it('lies on the other selected shape as the camera draws it in no more pictures than the place of the handle of one shape did', () => {
    const before = count((camera) => between(capsuleOn(camera, ofOne(camera).foot), faceOf(camera, KILN)) < 0)
    const now = count((camera) => between(capsuleOn(camera, ofSeveral(camera).foot), faceOf(camera, KILN)) < 0)
    expect([before, now]).toEqual([0, 0])
  })

  it('has its plate on its left where it stands on the left of its bearer, and neither its capsule nor its plate lies on the bearer', () => {
    const over = ROUND.filter((camera) => ofSeveral(camera).left)
    for (const camera of over) {
      const at = ofSeveral(camera)
      const foot = onStage(camera, at.foot)
      expect(plateSideAt(at, foot.x, STAGE.width)).toBe('aboveLeft')
      const bearer = faceOf(camera, WHEEL)
      expect(heightDraws(foot, 'aboveLeft').filter((box) => between(box, bearer) < 0)).toEqual([])
    }
    expect(plateSideAt({ left: false }, 300, STAGE.width)).toBe(plateSide(300, STAGE.width))
    expect(plateSideAt({}, 1200, STAGE.width)).toBe(plateSide(1200, STAGE.width))
  })

  it('where neither side keeps the gap, the shapes small on screen, it stands at the side that is drawn further from the middle of the arrows', () => {
    const near = (camera: THREE.Camera, foot: Vec3) => between(handleOn(camera, foot), arrowsOn(camera)) < SEVERAL_GAP - 0.5
    const tight = Array.from({ length: 60 }, (_, i) => roundAt(i, 9)).filter((camera) => near(camera, ofOne(camera).foot) && near(camera, atItsLeft(camera).foot))
    expect(tight.length).toBe(13)
    for (const camera of tight) {
      const middle = onStage(camera, MIDDLE)
      const away = (foot: Vec3) => Math.hypot(onStage(camera, foot).x - middle.x, onStage(camera, foot).y - middle.y)
      const at = ofSeveral(camera)
      expect(at.left).toBe(away(atItsLeft(camera).foot) > away(ofOne(camera).foot))
      expect(at.foot).toEqual(at.left ? atItsLeft(camera).foot : ofOne(camera).foot)
    }
  })

  it('is not offered where the camera looks along the upright, as the handle of one shape', () => {
    const camera = cameraFrom(35, 89.9, 900)
    expect(heightOfSeveralAt(WHEEL, 0, TOP, MIDDLE, viewOf(camera), rightOf(camera))).toBeNull()
  })
})

describe('the readable name of the shape at the corner of the height’s handle', () => {
  let takeBack = (): void => {}
  afterEach(() => takeBack())
  /** Stands the name of the shape on a plate there, in pixels of the stage. */
  const nameAt = (box: { x: number; y: number; width: number; height: number }): void => {
    takeBack()
    takeBack = sayNamesOnPlates((id) => (id === SHAPE.id ? { place: 'right', box, size: 12 } : null))
  }
  const camera = cameraFrom(35, 40, 900)
  const foot = () => onStage(camera, handleFor(camera)!.foot)
  /** How far the capsule is from the plate, across or down, whichever is wider. */
  const gap = (box: { x: number; y: number; width: number; height: number }): number => {
    const { x, y } = foot()
    return Math.max(box.x - (x + HEIGHT_SIZE / 2), x - HEIGHT_SIZE / 2 - (box.x + box.width), box.y - y, y - 2 * HEIGHT_SIZE - (box.y + box.height))
  }

  it('the handle stands where it stood while the name is clear of it, and for a shape with no plate', () => {
    const stood = foot()
    nameAt({ x: stood.x + 40, y: stood.y - 8, width: 60, height: 16 })
    expect(foot()).toEqual(stood)
    nameAt({ x: stood.x - 30, y: stood.y + NAME_GAP + 1, width: 60, height: 16 })
    expect(foot()).toEqual(stood)
  })

  it('it stands on past the end of a name that lies on it, as high on the screen as it stood', () => {
    const stood = foot()
    const name = { x: stood.x - 60, y: stood.y - 30, width: 62, height: 34 }
    nameAt(name)
    expect(foot().x).toBeGreaterThan(stood.x)
    expect(Math.abs(foot().y - stood.y)).toBeLessThan(2)
    expect(gap(name)).toBeCloseTo(NAME_GAP, 0)
    // It stays where it stood beside a name that ends at the edge of the stage.
    nameAt({ ...name, width: 1280 - name.x - 2 })
    expect(foot()).toEqual(stood)
  })
})
