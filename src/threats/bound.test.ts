import { describe, expect, it } from 'vitest'
import { contentOf } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { NOT_READ, NotRead, readOrNot, STEPS_BOUND, STEPS_TO_LOOK, stepsOf } from './bound'
import { checkThreatModel } from './check'
import { readingOf, readingsOf } from './crossings'
import { chains, GRIDS, knot, lanes, onePlace } from './largeDrawings'
import { threatModelTold } from './told'

/*
 * The bound of the reading: what a drawing costs is held by the count of its steps, in rows that run everywhere.
 */

/** The steps are counted before they are taken: a reading stops within the steps of its last flow. */
const STOPS_BY = STEPS_BOUND * 1.01

/** A knot that is read alone, and takes more than half the steps of the bound. */
const half = (): ArchDocument => knot(600)

const NOT_READ_DRAWINGS: readonly (readonly [string, () => ArchDocument])[] = [
  ['a knot of 1,217 boundaries that overlap, where no flow crosses one', () => knot(1_217)],
  ['a knot of 2,417 boundaries that overlap, where no flow crosses one', () => knot(2_417)],
  ['500 boundaries on one place that 20,000 flows cross', () => chains(10, 0, 400, 20_000)],
  ['640 boundaries of one outline round twenty shapes, with 40,000 flows between the shapes', () => onePlace(640, 20, 40_000)],
]

/** 1,000 boundaries in twenty chains of fifty, 18,000 shapes, 40,000 flows that each cross fifty boundaries. */
const large = (): ArchDocument => chains(20, 30_000, 9_000, 40_000)

/** 19,690 shapes in eighteen boundaries of one outline, with 40,000 flows between the shapes; with `sizes`, a boundary of every pair of sizes far from them. */
const manySizes = (sizes = true): ArchDocument => onePlace(18, 19_690, 40_000, sizes)

describe('the reading of trust boundaries has a bound', () => {
  it.each(NOT_READ_DRAWINGS)('%s is not read: the reading stops at the bound', (_, drawing) => {
    const steps = stepsOf()
    expect(() => readingOf(drawing(), steps)).toThrow(NotRead)
    expect(steps.taken).toBeGreaterThan(STEPS_BOUND)
    expect(steps.taken).toBeLessThan(STOPS_BY)
  })

  it('a large drawing with no knot is read whole, under the bound', () => {
    const steps = stepsOf()
    const { flows } = readingOf(large(), steps)
    expect(flows).toHaveLength(40_000)
    expect(flows.filter((flow) => flow.crosses.length !== 50)).toEqual([])
    expect(steps.taken).toBeLessThan(STEPS_BOUND)
  })

  it.each([0, 18])('counts each square of a grid that it looks into, and a shape looks once: shapes in %i boundaries, far from boundaries of every pair of seventeen sizes', (round) => {
    const taken = (flows: number, sizes: boolean): number => {
      const steps = stepsOf()
      readingOf(onePlace(round, 2_000, flows, sizes), steps)
      return steps.taken
    }
    // A shape is asked where a flow ends at it. The boundaries round the shapes are kept in one of the grids.
    const asked = (sizes: boolean): number => taken(2_000, sizes) - taken(0, sizes)
    const more = asked(true) - asked(false)
    expect(more).toBeGreaterThanOrEqual(2_000 * (GRIDS - 1) * STEPS_TO_LOOK)
    expect(more).toBeLessThanOrEqual(2_000 * GRIDS * STEPS_TO_LOOK * 1.01)
  })

  it.each([
    [1_000, 100_000, 2, 4],
    [200, 5_000, 20, 40],
    [200, 100_000, 1, 4],
  ])('%i lanes of %i by %i side by side, with 19,000 shapes on them and 40,000 flows, are read in under a tenth of the bound: a shape asks the lanes of its own narrow square', (count, long, wide, apart) => {
    const steps = stepsOf()
    const { flows } = readingOf(lanes(count, long, wide, apart, 19_000, 40_000), steps)
    expect(flows.filter((flow) => flow.crosses.length === 2)).toHaveLength(40_000)
    expect(steps.taken).toBeLessThan(STEPS_BOUND / 10)
  })

  it('a drawing beside boundaries of every size is read whole, in under a fifth of the bound', () => {
    const steps = stepsOf()
    expect(readingOf(manySizes(), steps).flows).toHaveLength(40_000)
    expect(steps.taken).toBeLessThan(STEPS_BOUND / 5)
  })

  it('asks once what holds a shape, however many flows end at it', () => {
    const stepsWith = (flows: number): number => {
      const steps = stepsOf()
      readingOf(knot(300, flows), steps)
      return steps.taken
    }
    expect(stepsWith(600)).toBeLessThan(1.1 * stepsWith(300))
  })

  it('counts the main diagram and every diagram inside a shape as one reading', () => {
    const [main, inner] = [half(), half()]
    expect(readingsOf(main)).toHaveLength(1)
    main.nodes.s0.explodesTo = 'inside'
    main.diagrams = { inside: { ...contentOf(inner), id: 'inside', name: 'Inside' } }
    const steps = stepsOf()
    expect(() => readingsOf(main, steps)).toThrow(NotRead)
    expect(steps.taken).toBeLessThan(STOPS_BY)
  })

  it('says a drawing that is not read in one sentence, with no list beside it', () => {
    expect(() => checkThreatModel(knot(1_217))).toThrow(NotRead)
    expect(threatModelTold(knot(1_217))).toEqual({ notRead: NOT_READ, text: `${NOT_READ}\n` })
    expect(NOT_READ).toMatch(/^Not read[^\n]{1,112}$/)
  })

  it('gives the bound anew to what is asked of a reading that was read whole', () => {
    const steps = stepsOf(10)
    steps.take(8)
    steps.again()
    steps.take(10)
    expect(() => steps.take(1)).toThrow(NotRead)
    expect(steps.taken).toBe(19)
  })

  it('reads every example in under two thousand steps', () => {
    const taken = SAMPLES.map(({ id }) => {
      const steps = stepsOf()
      readingsOf(structuredClone(loadSample(id)!), steps)
      return steps.taken
    })
    expect(taken.length).toBeGreaterThan(40)
    expect(Math.max(...taken)).toBeLessThan(2_000)
  })

  it('hands on a fault that is not the bound', () => {
    expect(readOrNot(() => 7)).toEqual({ read: 7 })
    expect(() =>
      readOrNot(() => {
        throw new TypeError('another fault')
      }),
    ).toThrow(TypeError)
  })

  /** As in the rows of large drawings: four times what a machine at rest takes. The counts above hold the bound. */
  const ROOM_MS = 1_000

  itByTheClock.each([...NOT_READ_DRAWINGS, ['a large drawing with no knot', large] as const, ['a drawing beside boundaries of every size', manySizes] as const])('%s is answered within a second', (_, drawing) => {
    const doc = drawing()
    expect(quickestOf(3, () => readOrNot(() => checkThreatModel(doc)))).toBeLessThan(ROOM_MS)
  })

  itByTheClock('boundaries of every size beside a drawing make its reading under three times as long', () => {
    const timeOf = (doc: ArchDocument): number => quickestOf(3, () => readingOf(doc), steadyMs)
    expect(timeOf(manySizes())).toBeLessThan(3 * timeOf(manySizes(false)))
  })
})
