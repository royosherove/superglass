import { OrthographicCamera } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { createNode } from '../../model/defaults'
import { footprintBounds, footprintCorners } from '../../model/geometry'
import { bodyShare, endsHideText, gizmoStand, hitRank, insideReach, resizeRoom, standCorner } from './crowding'
import { CORNER_SIZE, END_REACH, END_SIZE, GIZMO_OUTSET, HIT_PAD, PRIORITY, SIDE_SIZE, WAYPOINT_SIZE } from './metrics'

describe('which resize handles fit a shape at its size on screen', () => {
  it('a comfortable size has all eight', () => {
    expect(resizeRoom(344, 149)).toEqual({ corners: true, northSouth: true, eastWest: true })
    expect(resizeRoom(40, 40)).toEqual({ corners: true, northSouth: true, eastWest: true })
  })

  it('the handles in the middle of the sides go first, the short sides before the long ones', () => {
    // The first-run diagram in the 3D view: about 47 by 30 pixels.
    expect(resizeRoom(47, 30)).toEqual({ corners: true, northSouth: true, eastWest: false })
    expect(resizeRoom(30, 47)).toEqual({ corners: true, northSouth: false, eastWest: true })
    // A little flatter: the north and south handles would crowd each other across 24 pixels.
    expect(resizeRoom(51, 24)).toEqual({ corners: true, northSouth: false, eastWest: false })
    expect(resizeRoom(39, 39)).toEqual({ corners: true, northSouth: false, eastWest: false })
  })

  it('a shape that is tiny on screen is just a shape: no handles on it at all', () => {
    expect(resizeRoom(38, 16)).toEqual({ corners: false, northSouth: false, eastWest: false })
    expect(resizeRoom(23, 200)).toEqual({ corners: false, northSouth: false, eastWest: false })
    expect(resizeRoom(0, 0)).toEqual({ corners: false, northSouth: false, eastWest: false })
  })
})

describe('pressing on a selected shape moves it', () => {
  it('over the shape a handle reaches no further than what is drawn of it, plus a pixel', () => {
    expect(insideReach(CORNER_SIZE / 2)).toBe(CORNER_SIZE / 2 + 1)
    expect(insideReach(CORNER_SIZE / 2)).toBeLessThan(CORNER_SIZE / 2 + HIT_PAD)
    expect(insideReach(SIDE_SIZE / 2)).toBeLessThan(SIDE_SIZE / 2 + HIT_PAD)
  })

  it('at every size on screen at least four fifths of the face belongs to the shape', () => {
    let worst = 1
    let worstAt = ''
    for (let width = 2; width <= 400; width += 1) {
      for (let depth = 2; depth <= 400; depth += 3) {
        const share = bodyShare(width, depth)
        if (share < worst) {
          worst = share
          worstAt = `${width} x ${depth}`
        }
      }
    }
    expect(worst, `worst at ${worstAt}`).toBeGreaterThanOrEqual(0.8)
    // The sizes the review measured at 13% to 22% for the shape, and one with no handles at all.
    expect(bodyShare(47, 30)).toBeGreaterThan(0.85)
    expect(bodyShare(51, 24)).toBeGreaterThan(0.9)
    expect(bodyShare(38, 16)).toBe(1)
    expect(bodyShare(344, 149)).toBeGreaterThan(0.99)
    expect(bodyShare(0, 10)).toBe(0)
  })
})

describe('where the 3D controls of a shape stand', () => {
  it('outside the south-west corner of the shape, a fixed number of pixels west and south of it', () => {
    const box = createNode({ layerId: 'l', kind: 'box', x: 100, z: 50, size: { width: 160, depth: 80 } })
    const stand = gizmoStand(footprintBounds(box))
    expect(stand.corner).toEqual({ x: 20, z: 90 })
    expect(stand.outset).toEqual({ x: -GIZMO_OUTSET, z: GIZMO_OUTSET })
  })

  it('from wherever the camera looks, outside the corner that is furthest left on screen', () => {
    const box = createNode({ layerId: 'l', kind: 'box', x: 100, z: 50, size: { width: 160, depth: 80 } })
    const bounds = footprintBounds(box)
    // The direction that runs to the right on screen, for a camera looking from each quarter.
    const views = [
      { from: 'south-east', right: { x: 0.82, z: -0.57 }, corner: { x: 20, z: 90 }, name: 'ws' },
      { from: 'south-west', right: { x: 0.57, z: 0.82 }, corner: { x: 20, z: 10 }, name: 'wn' },
      { from: 'north-west', right: { x: -0.82, z: 0.57 }, corner: { x: 180, z: 10 }, name: 'en' },
      { from: 'north-east', right: { x: -0.57, z: -0.82 }, corner: { x: 180, z: 90 }, name: 'es' },
    ]
    for (const view of views) {
      const stand = gizmoStand(bounds, view.right)
      expect(stand.corner, view.from).toEqual(view.corner)
      expect(standCorner(view.right), view.from).toBe(view.name)
      // No corner of the shape is further left on screen than the one the controls stand at…
      const across = (p: { x: number; z: number }) => p.x * view.right.x + p.z * view.right.z
      for (const c of footprintCorners(box)) expect(across(c)).toBeGreaterThanOrEqual(across(stand.corner) - 1e-9)
      // …and the controls stand further out still, away from the shape both ways.
      expect(across(stand.outset)).toBeLessThan(0)
      expect(Math.sign(stand.outset.x)).toBe(Math.sign(stand.corner.x - box.position.x))
      expect(Math.sign(stand.outset.z)).toBe(Math.sign(stand.corner.z - box.position.z))
      expect(Math.abs(stand.outset.x)).toBe(GIZMO_OUTSET)
      expect(Math.abs(stand.outset.z)).toBe(GIZMO_OUTSET)
    }
    // Looking along an axis two corners are as far left as each other: one of them, always the same one.
    expect(gizmoStand(bounds, { x: 1, z: 0 }).corner).toEqual({ x: 20, z: 90 })
    expect(gizmoStand(bounds, { x: 0, z: 1 }).corner).toEqual({ x: 20, z: 10 })
  })

  it('never on the shape, however it is turned: the X and Z arrows run beside it, not across it', () => {
    for (const rotation of [0, 30, 45, 90, 135, 200, 315]) {
      const box = createNode({ layerId: 'l', kind: 'box', x: 100, z: 50, size: { width: 160, depth: 80 }, rotation })
      const { corner } = gizmoStand(footprintBounds(box))
      for (const c of footprintCorners(box)) {
        // Nothing of the shape is west of the stand (the X arrow starts there) or south of it (the Z arrow does).
        expect(c.x).toBeGreaterThanOrEqual(corner.x - 1e-9)
        expect(c.z).toBeLessThanOrEqual(corner.z + 1e-9)
      }
    }
  })
})

describe('which of two handles under the pointer is taken', () => {
  it('of two of the same rank the nearer middle wins, whichever reaches further', () => {
    // A bend point 8 px from an end's ring: the ring reaches 13.5 px, the dot 9. A press 3.5 px from the dot's
    // middle is 4.5 px from the ring's: it is on the dot, and takes the bend point.
    const ringReach = END_SIZE / 2 + END_REACH + HIT_PAD
    const dotReach = WAYPOINT_SIZE / 2 + HIT_PAD
    expect(ringReach).toBe(13.5)
    expect(dotReach).toBe(9)
    expect(hitRank(PRIORITY.point, 3.5)).toBeLessThan(hitRank(PRIORITY.point, 4.5))
    // Measured against each handle's own reach, as it was, the ring took that press.
    expect(4.5 / ringReach).toBeLessThan(3.5 / dotReach)
    // And the other way round: nearer the ring's middle, the ring.
    expect(hitRank(PRIORITY.point, 2)).toBeLessThan(hitRank(PRIORITY.point, 6))
  })

  it('rank still comes first: a point handle far from the pointer beats a faint dot right under it', () => {
    expect(hitRank(PRIORITY.point, 60)).toBeLessThan(hitRank(PRIORITY.ghost, 0))
    expect(hitRank(PRIORITY.point, 1000)).toBeLessThan(hitRank(PRIORITY.corner, 0))
    expect(hitRank(PRIORITY.arrow, 0)).toBe(PRIORITY.arrow)
  })
})

describe('the end handles of a connector too short on the screen to show its text between them', () => {
  // An eye that looks straight down with one pixel for a unit: a line along x at z = 0, its text on its middle.
  const camera = new OrthographicCamera(-400, 400, 300, -300, 0.1, 2000)
  camera.position.set(0, 500, 0)
  camera.lookAt(0, 0, 0)
  const view = { camera, viewportHeight: 600 }
  const line = (length: number) => ({ source: { x: 0, y: 0, z: 0 }, target: { x: length, y: 0, z: 0 }, text: { x: length / 2, y: 0, z: 0 } })

  it('give way where the two ends are nearer than the two handles are wide together and the text reaches an end', () => {
    const { source, target, text } = line(20)
    expect(endsHideText(view, source, target, text, () => true)).toBe(true)
    // The text is asked from as far as a handle grabs over a text: what is drawn of it (6 px) and one more.
    const within = vi.fn(() => false)
    expect(endsHideText(view, source, target, text, within)).toBe(false)
    expect(within).toHaveBeenCalledWith(source, insideReach(END_SIZE / 2))
    expect(within).toHaveBeenCalledWith(target, 7)
    // One end under the text is enough: both handles go, so that the text is seen whole.
    expect(endsHideText(view, source, target, text, (end) => end === target)).toBe(true)
  })

  it('stay on a line as long as the two handles together, whatever its text: the text is not even asked', () => {
    const within = vi.fn(() => true)
    for (const length of [2 * END_SIZE, 60, 114]) {
      const { source, target, text } = line(length)
      expect(endsHideText(view, source, target, text, within)).toBe(false)
    }
    expect(within).not.toHaveBeenCalled()
    const { source, target, text } = line(2 * END_SIZE - 0.5)
    expect(endsHideText(view, source, target, text, within)).toBe(true)
  })

  it('measure the line as it is seen: nearer, the same line is long enough', () => {
    const { source, target, text } = line(20)
    camera.zoom = 2
    camera.updateProjectionMatrix()
    expect(endsHideText(view, source, target, text, () => true)).toBe(false)
    camera.zoom = 1
    camera.updateProjectionMatrix()
    expect(endsHideText(view, source, target, text, () => true)).toBe(true)
  })
})
