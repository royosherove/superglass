// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPlate } from '../factory/plate'
import { paintBreakMark, showGrown } from './breakPaint'
import { MARK_RISE, MARK_SIZE, markSize, STOPPED_SIZE } from './breakRules'

/**
 * The picture of a breakpoint's mark, on a canvas that only writes down what is drawn:
 * an eight-sided sign with two upright bars on a stem, painted once for a look and a resolution. How it looks
 * is seen in the app.
 */

interface Drawn {
  /** The corners of each closed path, in the picture's own pixels. */
  paths: Array<Array<[number, number]>>
  /** Every filled rectangle: x, y, width, height. */
  rects: Array<[number, number, number, number]>
  cleared: number
}

let drawn: Drawn

beforeEach(() => {
  drawn = { paths: [], rects: [], cleared: 0 }
  let path: Array<[number, number]> = []
  const context = {
    fillStyle: '',
    setTransform() {},
    clearRect: () => void drawn.cleared++,
    beginPath: () => void (path = []),
    moveTo: (x: number, y: number) => void path.push([x, y]),
    lineTo: (x: number, y: number) => void path.push([x, y]),
    closePath: () => void drawn.paths.push(path),
    fill() {},
    fillRect: (x: number, y: number, width: number, height: number) => void drawn.rects.push([x, y, width, height]),
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
})

const plate = () => createPlate({ order: 90, depthTest: false })

describe('the picture of a breakpoint’s mark', () => {
  it('is an eight-sided sign 20 px across, its middle 16 px above the foot of the picture', () => {
    const mark = plate()
    paintBreakMark(mark, { stopped: false, resolution: 2 })
    const { width, height, across, margin } = markSize(false)
    expect(across).toBe(MARK_SIZE)
    expect(mark.uniforms.size.value.toArray()).toEqual([width, height])
    // The foot of the plate, the middle of its lower edge, is put on the shape's corner.
    expect(mark.uniforms.align.value.toArray()).toEqual([0.5, 0])
    const sign = drawn.paths[drawn.paths.length - 1]
    expect(sign).toHaveLength(8)
    const xs = sign.map(([x]) => x)
    const ys = sign.map(([, y]) => y)
    // Flat sides top and bottom, left and right: 20 px from side to side both ways.
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(MARK_SIZE)
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(MARK_SIZE)
    expect(height - (Math.max(...ys) + Math.min(...ys)) / 2).toBeCloseTo(MARK_RISE)
    expect((Math.max(...xs) + Math.min(...xs)) / 2).toBeCloseTo(width / 2)
    expect(margin).toBeGreaterThan(0)
  })

  it('has two upright bars side by side inside the sign, and one stem from the sign down to the foot of the picture', () => {
    const mark = plate()
    paintBreakMark(mark, { stopped: false, resolution: 2 })
    const { width } = markSize(false)
    const [stem, left, right] = drawn.rects
    expect(drawn.rects).toHaveLength(3)
    expect(stem[1] + stem[3]).toBeCloseTo(markSize(false).height)
    expect(stem[0] + stem[2] / 2).toBeCloseTo(width / 2)
    for (const bar of [left, right]) expect(bar[3]).toBeGreaterThan(2 * bar[2])
    // The same bars, one each side of the middle.
    expect(left[2]).toBeCloseTo(right[2])
    expect(left[0] + left[2]).toBeLessThan(width / 2)
    expect(right[0]).toBeGreaterThan(width / 2)
  })

  it('is shown whole, in the one form a sign has, and larger about its foot for the beat of a stop', () => {
    for (const stopped of [false, true]) {
      const mark = plate()
      paintBreakMark(mark, { stopped, resolution: 2 })
      const whole = mark.uniforms.uvScale.value.clone()
      const { width, height } = markSize(stopped)
      expect(mark.uniforms.size.value.toArray()).toEqual([width, height])
      showGrown(mark, stopped, 1.2)
      expect(mark.uniforms.size.value.x).toBeCloseTo(width * 1.2)
      expect(mark.uniforms.size.value.y).toBeCloseTo(height * 1.2)
      // The whole picture still, and its foot where it was: the middle of the plate's lower edge.
      expect(mark.uniforms.uvScale.value.toArray()).toEqual(whole.toArray())
      expect(mark.uniforms.align.value.toArray()).toEqual([0.5, 0])
    }
  })

  it('at a stop is 26 px across with a rim round it: two more signs under the red one', () => {
    const mark = plate()
    paintBreakMark(mark, { stopped: true, resolution: 2 })
    expect(markSize(true).across).toBe(STOPPED_SIZE)
    expect(markSize(true).width).toBeGreaterThan(markSize(false).width + 6)
    expect(drawn.paths).toHaveLength(3)
    const widths = drawn.paths.map((path) => Math.max(...path.map(([x]) => x)) - Math.min(...path.map(([x]) => x)))
    // The hairline, the white rim, the sign: each smaller than the one under it.
    expect(widths[0]).toBeGreaterThan(widths[1])
    expect(widths[1]).toBeGreaterThan(widths[2])
    expect(widths[2]).toBeCloseTo(STOPPED_SIZE)
  })

  it('is painted once for a look and a resolution, and again for another resolution', () => {
    const mark = plate()
    paintBreakMark(mark, { stopped: false, resolution: 2 })
    paintBreakMark(mark, { stopped: false, resolution: 2 })
    expect(drawn.cleared).toBe(1)
    paintBreakMark(mark, { stopped: false, resolution: 4 })
    expect(drawn.cleared).toBe(2)
    // A plate that was told to forget what it shows (the graphics came back) is painted again.
    mark.forget()
    paintBreakMark(mark, { stopped: false, resolution: 4 })
    expect(drawn.cleared).toBe(3)
  })
})
