import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { CameraPose } from '../../model/types'
import { FLAT_TAN, FULL_TAN, ISO_AZIMUTH, ISO_POLAR, MAX_POLAR } from './constants'
import {
  depthRange,
  distanceForScale,
  easeInOut,
  easeOut,
  fitRoom,
  frameCorners,
  isTopDown,
  mixViews,
  nearestTurn,
  orbitOffset,
  perspectiveForTan,
  poseToView,
  rayToHeight,
  scaleForDistance,
  scaleNoCloser,
  tanHalfFov,
  viewBasis,
  viewHolds,
  viewToPose,
  wrapAngle,
  zoomParallel,
  zoomTowards,
} from './math'
import type { View } from './math'

const DEG = Math.PI / 180
const VIEWPORT = { width: 1200, height: 900 }

function view(patch: Partial<View> = {}): View {
  return { target: new THREE.Vector3(), azimuth: 0, polar: 0, scale: 1, perspective: 0, flat: 1, ...patch }
}

/** Where a world point lands in a viewport, in pixels from its centre (x right, y up), for a view. */
function project(point: THREE.Vector3, v: View, tanHalf: number | null) {
  const { right, up, forward } = viewBasis(v.azimuth, v.polar)
  if (tanHalf === null) {
    const rel = point.clone().sub(v.target)
    return { x: rel.dot(right) * v.scale, y: rel.dot(up) * v.scale }
  }
  const distance = distanceForScale(v.scale, VIEWPORT.height, tanHalf)
  const eye = v.target.clone().addScaledVector(forward, -distance)
  const rel = point.clone().sub(eye)
  const depth = rel.dot(forward)
  const k = VIEWPORT.height / (2 * tanHalf * depth)
  return { x: rel.dot(right) * k, y: rel.dot(up) * k }
}

function box(min: [number, number, number], max: [number, number, number]): THREE.Vector3[] {
  const out: THREE.Vector3[] = []
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) out.push(new THREE.Vector3(x, y, z))
  return out
}

describe('view axes', () => {
  it('straight down at azimuth 0 reads north-up, east-right, like the 2D diagram', () => {
    const { right, up, forward } = viewBasis(0, 0)
    expect(right.toArray()).toEqual([1, 0, -0])
    expect(up.x).toBeCloseTo(0)
    expect(up.y).toBeCloseTo(0)
    expect(up.z).toBeCloseTo(-1)
    expect(forward.y).toBeCloseTo(-1)
  })

  it('front looks toward −Z with X to the right; side looks toward −X', () => {
    const front = viewBasis(0, Math.PI / 2)
    expect(front.forward.z).toBeCloseTo(-1)
    expect(front.right.x).toBeCloseTo(1)
    expect(front.up.y).toBeCloseTo(1)
    const side = viewBasis(Math.PI / 2, Math.PI / 2)
    expect(side.forward.x).toBeCloseTo(-1)
    expect(side.up.y).toBeCloseTo(1)
  })

  it('is orthonormal and right-handed at any angle', () => {
    for (const [a, p] of [[0.3, 0.2], [ISO_AZIMUTH, ISO_POLAR], [-2.1, 1.9], [4, MAX_POLAR]]) {
      const { right, up, forward } = viewBasis(a, p)
      expect(right.length()).toBeCloseTo(1)
      expect(up.length()).toBeCloseTo(1)
      expect(forward.length()).toBeCloseTo(1)
      expect(right.dot(up)).toBeCloseTo(0)
      expect(right.dot(forward)).toBeCloseTo(0)
      // right × up points back at the viewer
      expect(new THREE.Vector3().crossVectors(right, up).add(forward).length()).toBeCloseTo(0)
      expect(orbitOffset(a, p).add(forward).length()).toBeCloseTo(0)
    }
  })

  it('the iso camera sits over the south-east, above the diagram', () => {
    const offset = orbitOffset(ISO_AZIMUTH, ISO_POLAR)
    expect(offset.x).toBeGreaterThan(0)
    expect(offset.y).toBeGreaterThan(0)
    expect(offset.z).toBeGreaterThan(0)
  })
})

describe('angles', () => {
  it('wraps into (−π, π]', () => {
    expect(wrapAngle(0)).toBe(0)
    expect(wrapAngle(Math.PI)).toBeCloseTo(Math.PI)
    expect(wrapAngle(-Math.PI)).toBeCloseTo(Math.PI)
    expect(wrapAngle(3 * Math.PI + 0.1)).toBeCloseTo(-Math.PI + 0.1)
    expect(wrapAngle(-7)).toBeCloseTo(-7 + 2 * Math.PI)
  })

  it('takes the short way round', () => {
    expect(nearestTurn(350 * DEG, 0)).toBeCloseTo(360 * DEG)
    expect(nearestTurn(10 * DEG, 350 * DEG)).toBeCloseTo(-10 * DEG)
    expect(nearestTurn(725 * DEG, 35 * DEG)).toBeCloseTo(755 * DEG)
  })

  it('knows the 2D view when it sees it', () => {
    expect(isTopDown(0, 0)).toBe(true)
    expect(isTopDown(2 * Math.PI, 1e-6)).toBe(true)
    expect(isTopDown(0.2, 0)).toBe(false)
    expect(isTopDown(0, 0.2)).toBe(false)
  })
})

describe('lens', () => {
  it('runs from a sliver to the full field of view', () => {
    expect(tanHalfFov(0)).toBe(FLAT_TAN)
    expect(tanHalfFov(1)).toBeCloseTo(FULL_TAN)
    expect(tanHalfFov(2)).toBeCloseTo(FULL_TAN)
    expect(perspectiveForTan(tanHalfFov(0.37))).toBeCloseTo(0.37)
  })

  it('keeps the scale at the target whatever the lens', () => {
    for (const p of [0, 0.25, 1]) {
      const tan = tanHalfFov(p)
      const distance = distanceForScale(0.8, 900, tan)
      expect(scaleForDistance(distance, 900, tan)).toBeCloseTo(0.8)
      // one world unit at the target covers 0.8 px
      expect(900 / (2 * distance * tan)).toBeCloseTo(0.8)
    }
  })
})

describe('blending views', () => {
  it('starts at one and ends at the other', () => {
    const a = view({ target: new THREE.Vector3(1, 2, 3), scale: 0.5, polar: 0, flat: 1 })
    const b = view({ target: new THREE.Vector3(5, 6, 7), scale: 2, polar: 1, azimuth: 0.6, perspective: 1, flat: 0 })
    expect(mixViews(a, b, 0)).toEqual(a)
    expect(mixViews(a, b, 1).target.toArray()).toEqual([5, 6, 7])
    expect(mixViews(a, b, 1).scale).toBeCloseTo(2)
  })

  it('blends zoom geometrically: half way between 50 % and 200 % is 100 %', () => {
    expect(mixViews(view({ scale: 0.5 }), view({ scale: 2 }), 0.5).scale).toBeCloseTo(1)
  })

  it('eases from 0 to 1', () => {
    for (const ease of [easeInOut, easeOut]) {
      expect(ease(0)).toBe(0)
      expect(ease(1)).toBe(1)
      expect(ease(0.5)).toBeGreaterThan(0.4)
    }
    expect(easeInOut(0.5)).toBeCloseTo(0.5)
    expect(easeOut(0.5)).toBeGreaterThan(0.8)
  })
})

describe('poses', () => {
  it('round-trips a tilted perspective view', () => {
    const v = view({ target: new THREE.Vector3(120, 40, -60), azimuth: 0.7, polar: 1.1, scale: 0.75, perspective: 1, flat: 0 })
    const pose = viewToPose(v, 'perspective', 900)
    expect(pose.projection).toBe('perspective')
    expect(pose.zoom).toBe(1)
    const back = poseToView(pose, 900)
    expect(back.target.toArray()).toEqual([120, 40, -60])
    expect(back.azimuth).toBeCloseTo(0.7)
    expect(back.polar).toBeCloseTo(1.1)
    expect(back.scale).toBeCloseTo(0.75)
  })

  it('round-trips the 2D view exactly, with the camera straight above the target', () => {
    const v = view({ target: new THREE.Vector3(33, 0, -8), scale: 1.25 })
    const pose = viewToPose(v, 'orthographic', 900)
    expect(pose.position[0]).toBe(33)
    expect(pose.position[2]).toBe(-8)
    expect(pose.position[1]).toBeGreaterThan(0)
    expect(pose.zoom).toBe(1.25)
    const back = poseToView(pose, 900)
    expect(back.azimuth).toBe(0)
    expect(back.polar).toBe(0)
    expect(back.scale).toBe(1.25)
  })

  it('gives the position for the full lens even half way through a projection change', () => {
    const half = viewToPose(view({ scale: 1, perspective: 0.5, polar: 1 }), 'perspective', 900)
    const full = viewToPose(view({ scale: 1, perspective: 1, polar: 1 }), 'perspective', 900)
    expect(half.position).toEqual(full.position)
  })

  it('an orthographic pose is governed by its zoom, a perspective one by its distance', () => {
    const base = { position: [0, 1000, 0], target: [0, 0, 0] } as const
    expect(poseToView({ ...base, position: [0, 1000, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 3 }, 900).scale).toBe(3)
    expect(poseToView({ ...base, position: [0, 1000, 0], target: [0, 0, 0], projection: 'perspective', zoom: 3 }, 900).scale).toBeCloseTo(
      scaleForDistance(1000, 900, FULL_TAN),
    )
  })

  it('survives broken poses and keeps the camera above the lowest allowed angle', () => {
    const broken = { position: [Number.NaN, 0, 0], target: [0, 0, 0], projection: 'perspective', zoom: 1 } as unknown as CameraPose
    const v = poseToView(broken, 900)
    expect(Number.isFinite(v.scale)).toBe(true)
    expect(Number.isFinite(v.polar)).toBe(true)
    const below = poseToView({ position: [0, -500, 10], target: [0, 0, 0], projection: 'perspective', zoom: 1 }, 900)
    expect(below.polar).toBeCloseTo(MAX_POLAR)
  })
})

describe('framing', () => {
  const corners = box([-400, 0, -150], [500, 120, 250])

  it('2D: centres the content and leaves the padding free', () => {
    const { target, scale } = frameCorners(corners, 0, 0, VIEWPORT, 0.1, null)
    expect(target.x).toBeCloseTo(50)
    expect(target.z).toBeCloseTo(50)
    // 900 wide × 1.2 fills the 1200 px width; 400 deep × 1.2 would allow more: width decides
    expect(scale).toBeCloseTo(1200 / (900 * 1.2))
    const points = corners.map((c) => project(c, view({ target, scale }), null))
    expect(Math.max(...points.map((p) => Math.abs(p.x)))).toBeCloseTo(1200 / 2 / 1.2)
    expect(Math.max(...points.map((p) => Math.abs(p.y)))).toBeLessThan(900 / 2 / 1.2)
  })

  it('parallel, from an angle: every corner inside the padded frame, one of them touching it', () => {
    const { target, scale } = frameCorners(corners, ISO_AZIMUTH, ISO_POLAR, VIEWPORT, 0.12, null)
    const points = corners.map((c) => project(c, view({ target, scale, azimuth: ISO_AZIMUTH, polar: ISO_POLAR }), null))
    const fx = Math.max(...points.map((p) => Math.abs(p.x))) / (1200 / 2 / 1.24)
    const fy = Math.max(...points.map((p) => Math.abs(p.y))) / (900 / 2 / 1.24)
    expect(Math.max(fx, fy)).toBeCloseTo(1)
    expect(Math.min(fx, fy)).toBeLessThanOrEqual(1.0001)
  })

  it('lens: every corner inside the padded frame, touching it, and the outline centred', () => {
    for (const [azimuth, polar] of [[ISO_AZIMUTH, ISO_POLAR], [0, 0], [0, Math.PI / 2], [2.4, 1.3]]) {
      const { target, scale } = frameCorners(corners, azimuth, polar, VIEWPORT, 0.12, FULL_TAN)
      const points = corners.map((c) => project(c, view({ target, scale, azimuth, polar }), FULL_TAN))
      const xs = points.map((p) => p.x / (1200 / 2 / 1.24))
      const ys = points.map((p) => p.y / (900 / 2 / 1.24))
      expect(Math.max(...xs.map(Math.abs), ...ys.map(Math.abs))).toBeCloseTo(1, 3)
      expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(0, 2)
      expect(Math.min(...ys) + Math.max(...ys)).toBeCloseTo(0, 2)
    }
  })

  it('keeps a strip free at the top and at the bottom for the bars that float over the stage', () => {
    // 400 deep at 6 % would fill 900 / 1.12 = 804 px; with 100 px kept free at each end only 700 are left
    const tall = box([-100, 0, -200], [100, 0, 200])
    const tight = frameCorners(tall, 0, 0, VIEWPORT, 0.06, null)
    expect(tight.scale).toBeCloseTo(900 / (400 * 1.12))
    const kept = frameCorners(tall, 0, 0, VIEWPORT, 0.06, null, 100)
    expect(kept.scale).toBeCloseTo(700 / 400)
    expect(kept.target.z).toBeCloseTo(0)
    // content that is limited by its width is not made smaller for the bars: it is nowhere near them
    const wide = box([-400, 0, -50], [400, 0, 50])
    expect(frameCorners(wide, 0, 0, VIEWPORT, 0.06, null, 100).scale).toBeCloseTo(frameCorners(wide, 0, 0, VIEWPORT, 0.06, null).scale)
    // a reserve smaller than the padding changes nothing
    expect(frameCorners(tall, 0, 0, VIEWPORT, 0.06, null, 20).scale).toBeCloseTo(tight.scale)
  })

  it('lens: the strip is kept free too, and the outline stays centred', () => {
    const { target, scale } = frameCorners(corners, 0, 0.2, { width: 600, height: 900 }, 0.03, FULL_TAN, 150)
    const wide = { width: 600, height: 900 }
    const { right, up, forward } = viewBasis(0, 0.2)
    const eye = target.clone().addScaledVector(forward, -distanceForScale(scale, wide.height, FULL_TAN))
    const ys = corners.map((c) => {
      const rel = c.clone().sub(eye)
      return (rel.dot(up) * wide.height) / (2 * FULL_TAN * rel.dot(forward))
    })
    const xs = corners.map((c) => {
      const rel = c.clone().sub(eye)
      return (rel.dot(right) * wide.height) / (2 * FULL_TAN * rel.dot(forward))
    })
    expect(Math.max(...ys.map(Math.abs))).toBeLessThanOrEqual(900 / 2 - 150 + 0.5)
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(600 / 2 / 1.06 + 0.5)
    expect(Math.min(...ys) + Math.max(...ys)).toBeCloseTo(0, 1)
  })

  it('never gives the bars more than half the height of a very short stage', () => {
    const short = { width: 1200, height: 120 }
    const { scale } = frameCorners(box([-100, 0, -200], [100, 0, 200]), 0, 0, short, 0, null, 500)
    expect(scale).toBeCloseTo(60 / 400)
  })

  it('does not blow up on a single point', () => {
    const { target, scale } = frameCorners([new THREE.Vector3(7, 0, 9)], 0.4, 0.9, VIEWPORT, 0.12, FULL_TAN)
    expect(target.distanceTo(new THREE.Vector3(7, 0, 9))).toBeLessThan(1e-6)
    expect(scale).toBeGreaterThan(0)
    expect(frameCorners([], 0, 0, VIEWPORT, 0.12, null).scale).toBe(1)
  })
})

describe('what a view already has in frame', () => {
  // a shape 160 × 80, 28 tall
  const shape = (x: number, z: number) => box([x - 80, 0, z - 40], [x + 80, 28, z + 40])

  it('2D: a shape anywhere inside the stage is in frame; one that sticks out of an edge is not', () => {
    // 1200 × 900 at 50 %: the stage shows 2400 × 1800 world units around the target
    const v = view({ scale: 0.5 })
    expect(viewHolds(shape(0, 0), v, VIEWPORT, null)).toBe(true)
    expect(viewHolds(shape(-1100, -850), v, VIEWPORT, null)).toBe(true)
    expect(viewHolds(shape(1100, 850), v, VIEWPORT, null)).toBe(true)
    // 10 units past the right edge, the top edge (north is up) and the bottom edge
    expect(viewHolds(shape(1130, 0), v, VIEWPORT, null)).toBe(false)
    expect(viewHolds(shape(0, -870), v, VIEWPORT, null)).toBe(false)
    expect(viewHolds(shape(0, 870), v, VIEWPORT, null)).toBe(false)
    // and it is measured from where the view looks
    expect(viewHolds(shape(1130, 0), view({ scale: 0.5, target: new THREE.Vector3(100, 0, 0) }), VIEWPORT, null)).toBe(true)
  })

  it('keeps clear of the bars along the bottom edge only', () => {
    const v = view({ scale: 0.5 })
    // 56 px at 50 % is 112 units: a shape whose lower edge is 60 units from the bottom is under the bars
    expect(viewHolds(shape(0, 800), v, VIEWPORT, null)).toBe(true)
    expect(viewHolds(shape(0, 800), v, VIEWPORT, null, 56)).toBe(false)
    // the same distance from the top edge is fine: nothing floats there
    expect(viewHolds(shape(0, -800), v, VIEWPORT, null, 56)).toBe(true)
  })

  it('lens: agrees with where the points are drawn, from any angle', () => {
    for (const [azimuth, polar] of [[ISO_AZIMUTH, ISO_POLAR], [0, 0], [2.4, 1.1]]) {
      const v = view({ azimuth, polar, scale: 0.4 })
      for (const [x, z] of [[0, 0], [600, 300], [-900, -500], [1400, 0], [0, 1200], [-1800, 900], [2500, -2500]]) {
        const points = shape(x, z)
        const drawn = points.map((point) => project(point, v, FULL_TAN))
        const inside = drawn.every((at) => Math.abs(at.x) <= 600 && Math.abs(at.y) <= 450)
        expect(viewHolds(points, v, VIEWPORT, FULL_TAN)).toBe(inside)
      }
    }
  })

  it('lens: what is behind the camera is not in the picture', () => {
    // looking north from the south, level: a point far to the south is behind the eye
    const v = view({ azimuth: 0, polar: Math.PI / 2, scale: 1 })
    const distance = distanceForScale(1, VIEWPORT.height, FULL_TAN)
    expect(viewHolds([new THREE.Vector3(0, 0, distance + 50)], v, VIEWPORT, FULL_TAN)).toBe(false)
    expect(viewHolds([new THREE.Vector3(0, 0, 0)], v, VIEWPORT, FULL_TAN)).toBe(true)
  })
})

describe('following without zooming in', () => {
  it('parallel: the fitted scale, or the scale the view has when that is smaller', () => {
    const from = view({ scale: 0.5 })
    expect(scaleNoCloser({ target: new THREE.Vector3(300, 0, 0), scale: 0.3 }, from, 900, null)).toBe(0.3)
    expect(scaleNoCloser({ target: new THREE.Vector3(300, 0, 0), scale: 0.8 }, from, 900, null)).toBe(0.5)
  })

  it('lens: the eye never ends up further along the line of sight than it is', () => {
    const from = view({ azimuth: ISO_AZIMUTH, polar: ISO_POLAR, scale: 0.5, target: new THREE.Vector3(0, 300, 0) })
    const { forward } = viewBasis(ISO_AZIMUTH, ISO_POLAR)
    const eye = (target: THREE.Vector3, scale: number) => target.clone().addScaledVector(forward, -distanceForScale(scale, 900, FULL_TAN))
    const depth = (at: THREE.Vector3) => at.dot(forward)
    // a framing that would close in: held back to the depth the eye is at
    const closer = { target: new THREE.Vector3(200, 0, -100), scale: 0.9 }
    const held = scaleNoCloser(closer, from, 900, FULL_TAN)
    expect(held).toBeLessThan(0.9)
    expect(depth(eye(closer.target, held))).toBeCloseTo(depth(eye(from.target, from.scale)), 6)
    // a framing that backs off is taken as it is, although its scale at a nearer target may be the larger number
    const further = { target: new THREE.Vector3(0, 300, 0).addScaledVector(forward, -400), scale: 0.55 }
    expect(depth(eye(further.target, 0.55))).toBeLessThan(depth(eye(from.target, from.scale)))
    expect(scaleNoCloser(further, from, 900, FULL_TAN)).toBeCloseTo(0.55, 9)
  })
})

describe('depth range', () => {
  it('measures along the line of sight from the eye', () => {
    const range = depthRange(box([-10, 0, -10], [10, 20, 10]), new THREE.Vector3(0, 100, 0), new THREE.Vector3(0, -1, 0))
    expect(range.min).toBeCloseTo(80)
    expect(range.max).toBeCloseTo(100)
  })
})

describe('zooming about the pointer', () => {
  it('parallel: the point under the pointer stays under it', () => {
    const v = view({ target: new THREE.Vector3(40, 0, -30), azimuth: 0.5, polar: 0.9, scale: 0.8 })
    const basis = viewBasis(v.azimuth, v.polar)
    const pointer = { x: 310, y: -170 }
    // the world point under the pointer, on the plane through the target facing the camera
    const world = v.target.clone().addScaledVector(basis.right, pointer.x / v.scale).addScaledVector(basis.up, pointer.y / v.scale)
    const target = zoomParallel(v.target, basis, v.scale, 1.6, pointer.x, pointer.y)
    const after = project(world, view({ ...v, target, scale: v.scale * 1.6 }), null)
    expect(after.x).toBeCloseTo(pointer.x)
    expect(after.y).toBeCloseTo(pointer.y)
  })

  it('lens: the anchor stays put on screen and the camera gets `factor` times closer to it', () => {
    const v = view({ target: new THREE.Vector3(0, 0, 0), azimuth: ISO_AZIMUTH, polar: ISO_POLAR, scale: 1, perspective: 1 })
    const anchor = new THREE.Vector3(260, 0, -140)
    const before = project(anchor, v, FULL_TAN)
    const target = zoomTowards(v.target, anchor, 2)
    const after = project(anchor, view({ ...v, target, scale: 2 }), FULL_TAN)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
    // the target stays on the ground plane, because the anchor is on it
    expect(target.y).toBeCloseTo(0)
    expect(target.distanceTo(anchor)).toBeCloseTo(v.target.distanceTo(anchor) / 2)
  })
})

describe('ray to a height', () => {
  it('finds the plane in front and ignores it behind or when parallel', () => {
    const origin = new THREE.Vector3(0, 100, 0)
    expect(rayToHeight(origin, new THREE.Vector3(0, -1, 0), 0)).toBeCloseTo(100)
    expect(rayToHeight(origin, new THREE.Vector3(0, 1, 0), 0)).toBeNull()
    expect(rayToHeight(origin, new THREE.Vector3(1, 0, 0), 0)).toBeNull()
  })
})

describe('the room a framing may fill', () => {
  const stage = { width: 932, height: 614 }

  it('is the viewport less the reserve at the top and at the foot, where nothing floats over it', () => {
    expect(fitRoom(stage, null, 56)).toEqual({ x: 0, y: 56, width: 932, height: 502 })
    expect(fitRoom(stage, null)).toEqual({ x: 0, y: 0, width: 932, height: 614 })
  })

  it('is the free part, with the reserve where that is more than the part leaves out: the two are not added', () => {
    expect(fitRoom(stage, { x: 352, y: 0, width: 580, height: 564 }, 56)).toEqual({ x: 352, y: 56, width: 580, height: 502 })
    expect(fitRoom(stage, { x: 0, y: 100, width: 932, height: 400 }, 56)).toEqual({ x: 0, y: 100, width: 932, height: 400 })
  })

  it('keeps no more than a quarter of a short stage at either end', () => {
    expect(fitRoom({ width: 400, height: 120 }, null, 56)).toEqual({ x: 0, y: 30, width: 400, height: 60 })
  })
})
