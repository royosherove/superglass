import { describe, expect, it } from 'vitest'
import { WORK_MARK_TELLS, WORK_NAME_OUTLINE_PX, WORK_RING_PX } from './constants'
import { circuitLeft, groundLeft, nameOutlined, workMark } from './onShape'
import type { Printed, StagePoint, WorkMark } from './onShape'
import { RING_INNER_PX } from './ring'

/**
 * The one rule of what a shape with work in hand wears (onShape.ts): half
 * of the ring's circuit, or the shape's own ground, and with a ground that is small the outline round the shape's
 * own name. The cases are generated: a shape at every size the stage can show
 * it, from as it opens to the least zoom, with its own name under it and its neighbours' names round it, which
 * keep their size on the stage while the shape shrinks.
 */

interface Sides {
  left: number
  top: number
  right: number
  bottom: number
}

const inOne = (boxes: readonly Sides[]): Printed => (x, y) => boxes.some((box) => x > box.left && y > box.top && x < box.right && y < box.bottom)
const rect = (left: number, top: number, width: number, height: number): StagePoint[] => [
  { x: left, y: top },
  { x: left + width, y: top },
  { x: left + width, y: top + height },
  { x: left, y: top + height },
]
/** Where the band is asked about: as `markOnShape` asks. */
const OUT = RING_INNER_PX + WORK_RING_PX.foot / 2
const circuit = (shape: StagePoint[], printed: Printed): number => circuitLeft(shape, shape.length, OUT, printed)
const ground = (shape: StagePoint[], printed: Printed): number => groundLeft(shape, shape.length, printed)
const markOf = (shape: StagePoint[], names: readonly Sides[]) => workMark(circuit(shape, inOne(names)), () => ground(shape, inOne(names)))

/** A stream of numbers from 0 to 1 that is the same at every run. */
function numbers(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

/** A name of the stage: 16 px high and as wide as its words, whatever the zoom. */
const name = (left: number, top: number, width: number): Sides => ({ left: left - 2, top: top - 2, right: left + width + 2, bottom: top + 16 + 2 })

describe('the share of a ring that is left to see', () => {
  it('is all of it where nothing is printed, and none of it under a card', () => {
    const shape = rect(100, 100, 120, 80)
    expect(circuit(shape, () => false)).toBe(1)
    expect(circuit(shape, () => true)).toBe(0)
    expect(ground(shape, () => false)).toBe(1)
    expect(ground(shape, () => true)).toBe(0)
  })

  it('is the same whichever way the outline runs on the stage: seen from below it runs the other way', () => {
    const shape = rect(100, 100, 120, 80)
    const under = inOne([{ left: 0, top: 180, right: 400, bottom: 400 }])
    expect(circuit(shape, under)).toBeCloseTo(circuit(shape.slice().reverse(), under), 9)
    // The band runs outside the shape: a box that ends at the shape's lower edge takes none of the shape's ground and the band's whole lower run.
    expect(ground(shape, under)).toBe(1)
    expect(circuit(shape, under)).toBeLessThan(0.75)
    expect(circuit(shape, under)).toBeGreaterThan(0.6)
  })

  it('is all of it for an outline that is no outline on the stage: a shape on one pixel wears its ring', () => {
    expect(circuit(rect(10, 10, 0, 0), () => true)).toBe(1)
    expect(circuit([{ x: 1, y: 1 }, { x: 5, y: 1 }], () => true)).toBe(1)
  })
})

describe('the mark of a shape with work in hand: half of its ring, or its own ground', () => {
  it('is the ring down to half of its circuit, then the ground where no name stands, then the ground whole', () => {
    expect(workMark(1, () => 1)).toBe('ring')
    expect(workMark(WORK_MARK_TELLS, () => 0)).toBe('ring')
    expect(workMark(WORK_MARK_TELLS - 0.01, () => 1)).toBe('ground')
    expect(workMark(0, () => WORK_MARK_TELLS)).toBe('ground')
    expect(workMark(0, () => WORK_MARK_TELLS - 0.01)).toBe('groundWhole')
  })

  it('asks about the ground only where the ring does not tell', () => {
    let asked = 0
    workMark(0.8, () => {
      asked++
      return 1
    })
    expect(asked).toBe(0)
  })

  it('the look’s own case: "Reconcile" at 12 per cent, 15 by 10 px under its neighbour’s name, wears its ground whole', () => {
    const shape = rect(487.6, 226.2, 14.8, 9.8)
    const names: Sides[] = [
      { left: 471, top: 237, right: 518, bottom: 257 },
      { left: 474, top: 215, right: 527, bottom: 248 },
    ]
    expect(circuit(shape, inOne(names))).toBe(0)
    expect(markOf(shape, names)).toBe('groundWhole')
  })

  it('at every zoom, under every lay of names: a shape wears half of its ring, or its ground; and its ground whole only where names leave less than half of that', () => {
    const next = numbers(722)
    const marks = { ring: 0, ground: 0, groundWhole: 0 }
    // A shape 160 by 100 units, from 1.2 px a unit (larger than any example opens at) down to 0.02 (the least zoom: 3 by 2 px).
    for (let zoom = 1.2; zoom >= 0.02; zoom *= 0.9) {
      for (let lay = 0; lay < 40; lay++) {
        const width = 160 * zoom
        const height = 100 * zoom
        const shape = rect(600 - width / 2, 300 - height / 2, width, height)
        // Its own name stands 3 px under it, in the middle; up to four neighbours' names stand where their shapes put them.
        const names = [name(600 - 35, 300 + height / 2 + 3, 70)]
        for (let k = Math.floor(next() * 5); k > 0; k--) {
          const reach = 30 + 260 * zoom
          names.push(name(600 + (next() - 0.5) * 2 * reach - 40, 300 + (next() - 0.5) * 2 * reach - 8, 40 + next() * 60))
        }
        const left = circuit(shape, inOne(names))
        const mark = markOf(shape, names)
        marks[mark]++
        const said = `zoom ${zoom.toFixed(3)}, lay ${lay}`
        if (mark === 'ring') expect(left, said).toBeGreaterThanOrEqual(WORK_MARK_TELLS)
        else {
          expect(left, said).toBeLessThan(WORK_MARK_TELLS)
          expect(ground(shape, inOne(names)) < WORK_MARK_TELLS, said).toBe(mark === 'groundWhole')
        }
      }
    }
    // The cases hold all three: the ring as the example opens, the ground far out.
    expect(marks.ring).toBeGreaterThan(100)
    expect(marks.ground).toBeGreaterThan(100)
    expect(marks.groundWhole).toBeGreaterThan(20)
  })

  it('with its own name alone a shape keeps its ring at every zoom down to where the name is wider than the ring: the wash is for far out', () => {
    const marksAt = (zoom: number) => {
      const width = 160 * zoom
      const height = 100 * zoom
      return markOf(rect(600 - width / 2, 300 - height / 2, width, height), [name(600 - 35, 300 + height / 2 + 3, 70)])
    }
    for (const zoom of [1, 0.6, 0.36, 0.2, 0.15, 0.12]) expect(marksAt(zoom), String(zoom)).toBe('ring')
  })
})

const SMALL = WORK_NAME_OUTLINE_PX.small
const never = () => false
const whole = () => 1

describe('the outline round the name of a shape with work in hand', () => {
  it('is worn where the mark is the shape’s own ground and that ground is less than 24 px across', () => {
    expect(nameOutlined('ground', SMALL - 0.01, whole, never)).toBe(true)
    expect(nameOutlined('groundWhole', 15, whole, never)).toBe(true)
    // The ring tells by itself, however small the shape.
    expect(nameOutlined('ring', 5, whole, never)).toBe(false)
    // At 24 px the mark on the shape tells by itself.
    expect(nameOutlined('ground', SMALL, whole, never)).toBe(false)
    expect(nameOutlined('ground', Number.NaN, whole, never)).toBe(false)
  })

  it('gives way to the other names: it is worn down to half of it, and not where another name stands inside it', () => {
    expect(nameOutlined('ground', 10, () => WORK_MARK_TELLS, never)).toBe(true)
    expect(nameOutlined('ground', 10, () => WORK_MARK_TELLS - 0.01, never)).toBe(false)
    expect(nameOutlined('ground', 10, whole, () => true)).toBe(false)
  })

  it('asks about the other names only where the ground is that small', () => {
    const asked = () => {
      throw new Error('asked')
    }
    expect(nameOutlined('ring', 10, asked, asked)).toBe(false)
    expect(nameOutlined('ground', SMALL + 1, asked, asked)).toBe(false)
  })

  it('at every size of the ground, for every mark and every share that is left: worn exactly where all four hold', () => {
    let cases = 0
    let worn = 0
    for (const mark of ['ring', 'ground', 'groundWhole'] as WorkMark[]) {
      for (let across = 0.5; across <= 60; across += 0.5) {
        for (let left = 0; left <= 1.0001; left += 0.125) {
          for (const inside of [false, true]) {
            cases++
            const wears = nameOutlined(mark, across, () => left, () => inside)
            expect(wears, `${mark}, ${across} px, ${left} left, ${inside ? 'a name inside' : 'no name inside'}`).toBe(mark !== 'ring' && across < SMALL && left >= WORK_MARK_TELLS && !inside)
            if (wears) worn++
          }
        }
      }
    }
    expect(cases).toBe(3 * 120 * 9 * 2)
    expect(worn).toBe(2 * 47 * 5)
  })
})
