import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { insetFrame, roughTabWidth, spanInside, TAB, tabGrowth, tabLabel, tabSlide } from './tabSlide'
import type { ClipPoint, NdcRect } from './tabSlide'

const WHOLE: NdcRect = { minX: -1, maxX: 1, minY: -1, maxY: 1 }
/** A point of a parallel view: no divide, so it is where it says. */
const at = (x: number, y: number): ClipPoint => ({ x, y, w: 1 })

describe('the part of a line that is in the picture', () => {
  it('all of a line that is inside, none of one that is outside', () => {
    expect(spanInside(at(-0.5, 0), at(0.5, 0.2), WHOLE)).toEqual([0, 1])
    expect(spanInside(at(-3, 0), at(-2, 0), WHOLE)).toBeNull()
    expect(spanInside(at(-3, 2), at(3, 2), WHOLE)).toBeNull()
  })

  it('from where it comes in to where it goes out', () => {
    const span = spanInside(at(-2, 0), at(2, 0), WHOLE)
    expect(span?.[0]).toBeCloseTo(0.25)
    expect(span?.[1]).toBeCloseTo(0.75)
    // a slanting line that cuts a corner off
    const cut = spanInside(at(-2, -1), at(0, 1), WHOLE)
    expect(cut?.[0]).toBeCloseTo(0.5)
    expect(cut?.[1]).toBeCloseTo(1)
  })

  it('through a lens: what is behind the camera is not in the picture', () => {
    // a line that starts behind the camera (w below zero) and ends in the middle of the view
    const span = spanInside({ x: 0, y: 0, w: -1 }, { x: 0, y: 0, w: 3 }, WHOLE)
    expect(span?.[0]).toBeCloseTo(0.25)
    expect(span?.[1]).toBe(1)
    // divided by w: x = 1.5 with w = 3 is the middle of the right half
    expect(spanInside({ x: 1.5, y: 0, w: 3 }, { x: 4.5, y: 0, w: 3 }, WHOLE)).toEqual([0, expect.closeTo(0.5)])
  })

  it('the picture less a margin all round, given in pixels', () => {
    const frame = insetFrame(1000, 500, 10)
    expect(frame.minX).toBeCloseTo(-0.98)
    expect(frame.maxX).toBeCloseTo(0.98)
    expect(frame.minY).toBeCloseTo(-0.96)
    expect(frame.maxY).toBeCloseTo(0.96)
    expect(insetFrame(1000, 500, 0)).toEqual(WHOLE)
  })
})

describe('how big a tab is', () => {
  it('as wide as its name, with a stand-in for a layer without one', () => {
    expect(tabLabel('  Agents ')).toBe('Agents')
    expect(tabLabel('   ')).toBe('Layer')
    expect(roughTabWidth('Agents')).toBe(6 * 7 + 2 * TAB.pad)
  })

  it('grows to hold readable letters when zoomed out and no further, within limits: it faces the camera', () => {
    // at 100 % the text is 14 px tall: no need to grow
    expect(tabGrowth(1)).toBe(1)
    expect(tabGrowth(4)).toBe(1)
    expect(tabGrowth(0.3)).toBeCloseTo(12 / (14 * 0.3))
    expect(tabGrowth(0.01)).toBe(TAB.maxGrowth)
  })

  it.each([0.1, 0.3, 0.43, 0.6, 1])('grows with the size that the drawing says, also where a name is held at the size that can be read: %s pixels for a unit', (pixels) => {
    const sizes = [TAB.fontSize, 20, 28, 40, 60, 200].map((size) => tabGrowth(pixels, size))
    for (let at = 1; at < sizes.length; at++) expect(sizes[at]).toBeGreaterThan(sizes[at - 1] * 1.15)
    expect(sizes[0]).toBe(tabGrowth(pixels))
  })

  it('is as large as the drawing says where that is the larger, and never smaller than what can be read', () => {
    expect(tabGrowth(0.43, 60)).toBe(60 / TAB.fontSize)
    expect(tabGrowth(0.43, 200)).toBe(200 / TAB.fontSize)
    expect(tabGrowth(0.43, 8)).toBe(tabGrowth(0.43))
    expect(tabGrowth(1, 8)).toBe(TAB.minTextPixels / TAB.fontSize)
  })
})

describe('where a tab goes along its edge', () => {
  // An edge 400 units long drawn across the picture, 100 units to one unit of the picture, with the tabs' outer
  // line a little below it; one tab of 50 units.
  const run = (fromX: number, y = 0, extra: Partial<Parameters<typeof tabSlide>[0]> = {}) =>
    tabSlide({
      edge: [at(fromX, y), at(fromX + 4, y)],
      outer: [at(fromX, y - 0.1), at(fromX + 4, y - 0.1)],
      length: 400,
      run: 50,
      frame: WHOLE,
      ...extra,
    })

  it('at the corner while the corner is in the picture', () => {
    expect(run(-0.8)).toBe(0)
    expect(run(-1)).toBeCloseTo(0)
  })

  it('where the edge comes into the picture once the corner has left it', () => {
    expect(run(-2)).toBeCloseTo(100)
    expect(run(-3.5)).toBeCloseTo(250)
    // the further the corner goes, the further the tab slides: no jump
    expect(run(-2.01)).toBeCloseTo(101)
  })

  it('all of the plate shows: it waits for the outer line as well', () => {
    // the edge runs down to the right, so the line below it crosses the left side of the picture later
    const slanted = tabSlide({
      edge: [at(-2, 0.5), at(2, -0.5)],
      outer: [at(-2.2, 0.3), at(1.8, -0.7)],
      length: 400,
      run: 50,
      frame: WHOLE,
    })
    expect(slanted).toBeCloseTo(120)
  })

  it('never off the end of its own edge, and at the corner when none of the edge is in the picture', () => {
    // only the last 20 units of the edge show: the tab stops where it still lies along its own sheet
    expect(run(-4.8)).toBeCloseTo(350)
    expect(run(-6)).toBe(0)
    expect(run(2)).toBe(0)
    expect(run(-2, 3)).toBe(0)
  })

  it('a queue of tabs slides as one, by the length of the whole queue', () => {
    expect(run(-2, 0, { run: 380 })).toBeCloseTo(20)
    expect(run(-2, 0, { run: 500 })).toBe(0)
  })

  it('keeps a margin from the edge of the stage when the frame has one', () => {
    const frame = insetFrame(1000, 500, 10)
    // the corner is on the stage but nearer its edge than the margin: the tab moves in by the difference
    expect(run(-0.99, 0, { frame })).toBeCloseTo(1)
    expect(run(-0.9, 0, { frame })).toBe(0)
  })

  it('through a real lens: the slid tab lies inside the stage, on its edge', () => {
    const camera = new THREE.PerspectiveCamera(35, 1092 / 830, 1, 20000)
    // the usual viewpoint, closed in on the middle of a sheet 2000 by 1200: its south-west corner is out of view
    camera.position.set(700, 1100, 1300)
    camera.lookAt(150, 0, 200)
    camera.updateMatrixWorld(true)
    camera.updateProjectionMatrix()
    const matrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const clip = (x: number, z: number): ClipPoint => {
      const v = new THREE.Vector4(x, 0, z, 1).applyMatrix4(matrix)
      return { x: v.x, y: v.y, w: v.w }
    }
    const frame = insetFrame(1092, 830, 6)
    const [west, east, south, reach, width] = [-1000, 1000, 600, 60, 150]
    const corner = new THREE.Vector3(west, 0, south).project(camera)
    expect(corner.x).toBeLessThan(-1)
    const slide = tabSlide({
      edge: [clip(west, south), clip(east, south)],
      outer: [clip(west, south + reach), clip(east, south + reach)],
      length: east - west,
      run: width,
      frame,
    })
    expect(slide).toBeGreaterThan(0)
    expect(slide).toBeLessThan(east - west - width)
    for (const [x, z] of [
      [west + slide, south],
      [west + slide + width, south],
      [west + slide, south + reach],
      [west + slide + width, south + reach],
    ]) {
      const p = new THREE.Vector3(x, 0, z).project(camera)
      expect(p.x).toBeGreaterThanOrEqual(frame.minX - 1e-6)
      expect(p.x).toBeLessThanOrEqual(frame.maxX + 1e-6)
      expect(p.y).toBeGreaterThanOrEqual(frame.minY - 1e-6)
      expect(p.y).toBeLessThanOrEqual(frame.maxY + 1e-6)
    }
    // and no further along than it has to be: a unit less and a corner of it is off the stage
    const before = new THREE.Vector3(west + slide - 1, 0, south + reach).project(camera)
    expect(before.x).toBeLessThan(frame.minX)
  })
})
