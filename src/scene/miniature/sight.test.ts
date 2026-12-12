import { Matrix4, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import type { Camera } from 'three'
import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../../model/types'
import { FOV_DEG, ISO_AZIMUTH, ISO_POLAR } from '../stage/constants'
import { orbitOffset, viewBasis } from '../stage/math'
import { EDGE, GAP } from './measures'
import { placeGrown, placeModel } from './place'
import type { Placed, ScreenBox } from './place'
import { roundOf } from './round'
import { sightOf } from './sight'

const STAGE = { width: 1280, height: 800 }
const ROOM = { ...STAGE, taken: [], handles: false, name: null }
/** Looking straight down. */
const DOWN = 0
/** How far the lens stands from what it looks at where a unit there takes one pixel. */
const ONE_PIXEL_A_UNIT = STAGE.height / 2 / Math.tan((FOV_DEG * Math.PI) / 360)

/** The corners of a box of that size whose top middle is at `top`. */
function boxUnder(top: Vec3, width: number, height: number, depth: number): Vec3[] {
  return [-1, 1].flatMap((x) => [0, -1].flatMap((y) => [-1, 1].map((z) => ({ x: top.x + (x * width) / 2, y: top.y + y * height, z: top.z + (z * depth) / 2 }))))
}

/** The middle of the top of a shape 150 wide, 40 high and 100 deep that stands on the ground. */
const TOP = { x: 0, y: 40, z: 0 }
const SHAPE = boxUnder(TOP, 150, 40, 100)
/** A model 1,100 wide, 150 high and 720 deep, about the middle of its ground. */
const MODEL = boxUnder({ x: 0, y: 150, z: 0 }, 1100, 150, 720)

/** Turns a camera as the 3D view does, that far from the point on the ground it looks at. */
function aimed<C extends Camera>(camera: C, polar: number, distance: number, looksAt: Vec3): C {
  const { right, up, forward } = viewBasis(ISO_AZIMUTH, polar)
  camera.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(right, up, forward.clone().negate()))
  camera.position.set(looksAt.x, looksAt.y, looksAt.z).add(orbitOffset(ISO_AZIMUTH, polar).multiplyScalar(distance))
  camera.updateMatrixWorld(true)
  return camera
}

const GROUND = { x: 0, y: 0, z: 0 }
/** The point on the ground that many units up the screen from the shape: looked at, it leaves the shape low on the stage. */
function beyond(polar: number, units: number): Vec3 {
  const { up } = viewBasis(ISO_AZIMUTH, polar)
  const along = new Vector3(up.x, 0, up.z).normalize().multiplyScalar(units)
  return { x: along.x, y: 0, z: along.z }
}

function lens(polar: number, zoom = 1, looksAt: Vec3 = GROUND): PerspectiveCamera {
  return aimed(new PerspectiveCamera(FOV_DEG, STAGE.width / STAGE.height, 1, 50_000), polar, ONE_PIXEL_A_UNIT / zoom, looksAt)
}

function parallel(polar: number, zoom = 1, looksAt: Vec3 = GROUND, planes = { near: 1, far: 50_000 }): OrthographicCamera {
  const camera = new OrthographicCamera(-STAGE.width / 2, STAGE.width / 2, STAGE.height / 2, -STAGE.height / 2, planes.near, planes.far)
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  return aimed(camera, polar, 2000, looksAt)
}

/** Where the camera draws a point of the world, in pixels of the stage. */
function drawnAt(camera: Camera, point: Vec3): { x: number; y: number } {
  const seen = new Vector3(point.x, point.y, point.z).project(camera)
  return { x: ((seen.x + 1) / 2) * STAGE.width, y: ((1 - seen.y) / 2) * STAGE.height }
}

/** The box round those points as the camera draws them. */
function drawnBox(camera: Camera, points: readonly Vec3[]): ScreenBox {
  const at = points.map((point) => drawnAt(camera, point))
  const left = Math.min(...at.map((one) => one.x))
  const top = Math.min(...at.map((one) => one.y))
  return { x: left, y: top, width: Math.max(...at.map((one) => one.x)) - left, height: Math.max(...at.map((one) => one.y)) - top }
}

/** The corners of the model where the placing stands it. */
const standing = (placed: Placed): Vec3[] => MODEL.map((corner) => ({ x: placed.position.x + corner.x * placed.scale, y: placed.position.y + corner.y * placed.scale, z: placed.position.z + corner.z * placed.scale }))

/** The model over the shape as that camera sees it. */
function placedBy(camera: Camera): Placed {
  const sight = sightOf(camera, TOP, STAGE)
  const placed = sight ? placeModel(TOP, SHAPE, MODEL, sight, ROOM) : null
  if (!placed) throw new Error('The model has no place.')
  return placed
}

/** The most pixels by which an edge of one box is off the same edge of the other. */
function apart(a: ScreenBox, b: ScreenBox): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.x + a.width - b.x - b.width), Math.abs(a.y + a.height - b.y - b.height))
}

describe('how the camera that draws sees a shape’s top', () => {
  it('under a parallel camera a unit takes the same pixels at every depth, and the shape’s top is where the camera draws it', () => {
    const camera = parallel(ISO_POLAR, 2)
    const ahead = camera.getWorldDirection(new Vector3())
    const nearer = { x: TOP.x - ahead.x * 900, y: TOP.y - ahead.y * 900, z: TOP.z - ahead.z * 900 }
    for (const point of [TOP, nearer]) {
      const sight = sightOf(camera, point, STAGE)!
      expect(sight.pixels).toBeCloseTo(2)
      expect(sight.draws(point).x).toBeCloseTo(drawnAt(camera, point).x)
      expect(sight.draws(point).y).toBeCloseTo(drawnAt(camera, point).y)
    }
    expect(sightOf(camera, TOP, STAGE)!.depth - sightOf(camera, nearer, STAGE)!.depth).toBeCloseTo(900)
    expect([sightOf(camera, TOP, STAGE)!.near, sightOf(camera, TOP, STAGE)!.far]).toEqual([1, 50_000])
  })

  it('under the lens a unit takes fewer pixels the farther it is, and a point behind the lens has no sight', () => {
    const camera = lens(ISO_POLAR)
    const ahead = camera.getWorldDirection(new Vector3())
    const along = (units: number): Vec3 => ({ x: ahead.x * units, y: ahead.y * units, z: ahead.z * units })
    expect(sightOf(camera, GROUND, STAGE)!.pixels).toBeCloseTo(1)
    expect(sightOf(camera, along(ONE_PIXEL_A_UNIT), STAGE)!.pixels).toBeCloseTo(0.5)
    expect(sightOf(camera, along(-2 * ONE_PIXEL_A_UNIT), STAGE)).toBeNull()
  })

  it('a corner of a shape that is behind the lens is said below the stage, where the pixels at the shape’s top put it, and not mirrored', () => {
    const camera = lens(ISO_POLAR, 3)
    // 1,000 units towards the viewer along the ground, where the lens stands 423 units from what it looks at.
    const behind = beyond(ISO_POLAR, -1000)
    expect(drawnAt(camera, behind).y).toBeLessThan(STAGE.height / 2)
    expect(sightOf(camera, TOP, STAGE)!.draws(behind).y).toBeGreaterThan(STAGE.height)
  })
})

/** How the lens looks at the shape: straight at it, and so far beyond it that the shape stands at the lower edge of the stage. */
const LENS_VIEWS = [
  { polar: ISO_POLAR, zoom: 1, beyondBy: 0 },
  { polar: ISO_POLAR, zoom: 1, beyondBy: 388 },
  { polar: ISO_POLAR, zoom: 3, beyondBy: 186 },
  { polar: DOWN, zoom: 1, beyondBy: 0 },
  { polar: DOWN, zoom: 1, beyondBy: 293 },
  { polar: DOWN, zoom: 3, beyondBy: 114 },
]
/** The clear pixels between the shape's box and the box of the model over it. */
const gapBetween = (shape: ScreenBox, model: ScreenBox): number => shape.y - (model.y + model.height)

describe('where the small model stands as each camera of the 3D view draws it', () => {
  it('the model’s box stands 28 pixels over the shape’s box at the default view, looking straight down and in the parallel view', () => {
    expect(GAP).toBe(28)
    for (const camera of [lens(ISO_POLAR), lens(DOWN), parallel(ISO_POLAR), parallel(DOWN)]) {
      const shape = drawnBox(camera, SHAPE)
      const model = drawnBox(camera, standing(placedBy(camera)))
      expect(Math.abs(gapBetween(shape, model) - 28)).toBeLessThan(0.1)
      expect(Math.abs(model.x + model.width / 2 - (shape.x + shape.width / 2))).toBeLessThan(0.1)
    }
  })

  it('without perspective every corner of the model, as the camera draws it, lies in the box that the placing answers, to the pixel', () => {
    for (const polar of [ISO_POLAR, DOWN])
      for (const [zoom, looksAt] of [
        [1, GROUND],
        [1, beyond(polar, 250)],
        [3, beyond(polar, 60)],
      ] as const) {
        const camera = parallel(polar, zoom, looksAt)
        const placed = placedBy(camera)
        for (const corner of standing(placed)) {
          const at = drawnAt(camera, corner)
          expect(at.x).toBeGreaterThan(placed.box.x - 0.5)
          expect(at.x).toBeLessThan(placed.box.x + placed.box.width + 0.5)
          expect(at.y).toBeGreaterThan(placed.box.y - 0.5)
          expect(at.y).toBeLessThan(placed.box.y + placed.box.height + 0.5)
        }
        expect(apart(placed.box, drawnBox(camera, standing(placed)))).toBeLessThan(0.5)
        expect(apart(placed.shape, drawnBox(camera, SHAPE))).toBeLessThan(0.5)
      }
  })

  it('under the lens the model and its shape, as the camera draws them, are within 1 pixel of the boxes that the placing answers, in the middle of the stage and at its lower edge', () => {
    for (const { polar, zoom, beyondBy } of LENS_VIEWS) {
      const camera = lens(polar, zoom, beyond(polar, beyondBy))
      const placed = placedBy(camera)
      expect(apart(placed.box, drawnBox(camera, standing(placed)))).toBeLessThan(1)
      expect(apart(placed.shape, drawnBox(camera, SHAPE))).toBeLessThan(1)
    }
  })

  it('at the lower edge of the stage the model as the lens draws it stays 28 pixels clear of its shape as drawn, at the default tilt and looking straight down', () => {
    for (const { polar, zoom, beyondBy } of LENS_VIEWS.filter((view) => view.beyondBy > 0)) {
      const camera = lens(polar, zoom, beyond(polar, beyondBy))
      expect(drawnAt(camera, TOP).y).toBeGreaterThan(600)
      expect(Math.abs(gapBetween(drawnBox(camera, SHAPE), drawnBox(camera, standing(placedBy(camera)))) - 28)).toBeLessThan(0.1)
    }
  })

  it('with and without perspective a model right of its shape, as the camera draws both, stays 28 pixels clear of it', () => {
    // The shape is brought to the top edge of the stage: above it the model has no room.
    for (const camera of [lens(ISO_POLAR, 1, beyond(ISO_POLAR, -560)), parallel(ISO_POLAR, 1, beyond(ISO_POLAR, -560)), lens(DOWN, 1, beyond(DOWN, -330)), parallel(DOWN, 1, beyond(DOWN, -330))]) {
      const placed = placedBy(camera)
      const shape = drawnBox(camera, SHAPE)
      expect(shape.y).toBeLessThan(120)
      const model = drawnBox(camera, standing(placed))
      expect(placed.side).toBe('right')
      expect(Math.abs(model.x - (shape.x + shape.width) - 28)).toBeLessThan(0.1)
      // Level with its shape's middle, or as far under the top of the stage as keeps it inside.
      expect(Math.abs(model.y - Math.max(EDGE, shape.y + shape.height / 2 - model.height / 2))).toBeLessThan(0.1)
    }
  })

  it('with and without perspective a model that turns stays inside the box that the placing answers and 28 pixels clear of its shape, at every angle, small and grown', () => {
    const round = roundOf(MODEL)
    /** The corners of the model, turned by that angle about the axis of its round, where the placing stands it. */
    const turnedStanding = (placed: Placed, angle: number): Vec3[] =>
      MODEL.map((corner) => {
        const [x, z] = [corner.x - round.middle[0], corner.z - round.middle[2]]
        const at = { x: round.middle[0] + x * Math.cos(angle) + z * Math.sin(angle), y: corner.y, z: round.middle[2] - x * Math.sin(angle) + z * Math.cos(angle) }
        return { x: placed.position.x + at.x * placed.scale, y: placed.position.y + at.y * placed.scale, z: placed.position.z + at.z * placed.scale }
      })
    // Above its shape and, at the top edge of the stage, right of it.
    for (const camera of [lens(ISO_POLAR), parallel(ISO_POLAR), lens(DOWN), parallel(DOWN), lens(ISO_POLAR, 1, beyond(ISO_POLAR, -560)), parallel(ISO_POLAR, 1, beyond(ISO_POLAR, -560))]) {
      const sight = sightOf(camera, TOP, STAGE)
      const small = sight ? placeModel(TOP, SHAPE, MODEL, sight, ROOM, round.points) : null
      const grown = sight && small ? placeGrown(small, TOP, SHAPE, MODEL, sight, ROOM, round.points) : null
      if (!small || !grown) throw new Error('The turning model has no place, or none in hand.')
      expect(grown.scale).toBeGreaterThan(small.scale)
      const shape = drawnBox(camera, SHAPE)
      for (const placed of [small, grown])
        for (let degrees = 0; degrees < 360; degrees += 3) {
        const model = drawnBox(camera, turnedStanding(placed, (-degrees * Math.PI) / 180))
        expect(model.x).toBeGreaterThan(placed.box.x - 0.5)
        expect(model.y).toBeGreaterThan(placed.box.y - 0.5)
        expect(model.x + model.width).toBeLessThan(placed.box.x + placed.box.width + 0.5)
        expect(model.y + model.height).toBeLessThan(placed.box.y + placed.box.height + 0.5)
        const clear = Math.max(shape.x - model.x - model.width, model.x - shape.x - shape.width, shape.y - model.y - model.height, model.y - shape.y - shape.height)
          expect(clear).toBeGreaterThan(28 - 0.1)
        }
    }
  })

  it('a parallel camera whose planes do not hold the model gives it no place', () => {
    const place = (planes: { near: number; far: number }) => {
      const sight = sightOf(parallel(ISO_POLAR, 1, GROUND, planes), TOP, STAGE)
      return sight ? placeModel(TOP, SHAPE, MODEL, sight, ROOM) : null
    }
    // The shape's top is about 1,977 units before this camera, and the model reaches some 100 units either way.
    expect(place({ near: 1, far: 50_000 })).not.toBeNull()
    expect(place({ near: 1950, far: 50_000 })).toBeNull()
    expect(place({ near: 1, far: 2000 })).toBeNull()
  })
})
