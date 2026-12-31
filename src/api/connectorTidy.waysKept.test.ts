import { describe, expect, it, vi } from 'vitest'
import { MADE_DRAWINGS } from '../geometry/testing/madeDrawings'
import { madeDrawing, moved } from '../geometry/testing/routesHeld'
import { searching } from '../geometry/testing/waysCounted'
import type { ArchDocument } from '../model/types'
import { planTidy, TIDY_WEIGHTS } from './connectorTidy'
import type { TidyPlan } from './connectorTidy'
import { crowded } from './testing/yard'

/**
 * A press of the tidy keeps the ways that the router found for each connector: every round takes them from the
 * rounds before, and the plan and the work that it tells are those of a press that has each way searched again.
 *
 * The rows count searches and read no clock.
 */

vi.mock('../geometry/path', async (real) => (await import('../geometry/testing/waysCounted')).counted(await real()))
vi.mock('../geometry/routing', async (real) => (await import('../geometry/testing/waysCounted')).forgetful(await real()))

interface Press {
  plan: TidyPlan
  told: number[]
  searches: number
}

/** The connectors of a press here: the first of the drawing. */
const PRESSED = 6

/** One press for the first connectors. `forgets`: each way is searched again at every asking. */
function press(doc: ArchDocument, whole: boolean, forgets: boolean, workAtMost?: number): Press {
  const told: number[] = []
  const { given: plan, searches } = searching(() => planTidy(doc, Object.keys(doc.edges).slice(0, PRESSED), whole, TIDY_WEIGHTS, (units) => told.push(units), workAtMost), forgets)
  return { plan, told, searches }
}

const DRAWINGS: ReadonlyArray<[string, () => ArchDocument]> = [
  ...MADE_DRAWINGS.map(({ name }): [string, () => ArchDocument] => [name, () => madeDrawing(name)]),
  ['a crowded yard', () => crowded(12, 24)],
]

describe('the ways that a press of the tidy keeps', () => {
  it.each(DRAWINGS)('leave the plan and the work told what they are, with fewer searches: %s', (_, make) => {
    for (const whole of [true, false]) {
      const kept = press(make(), whole, false)
      const searched = press(make(), whole, true)
      expect(kept.plan).toEqual(searched.plan)
      expect(kept.told).toEqual(searched.told)
      expect(kept.searches).toBeLessThan(searched.searches)
    }
  })

  it('leave the place where a bound of work ends the plan', () => {
    const make = (): ArchDocument => crowded(12, 24)
    const work = press(make(), true, false).told.reduce((sum, units) => sum + units, 0)
    for (const share of [0.2, 0.5, 0.8]) {
      const kept = press(make(), true, false, work * share)
      const searched = press(make(), true, true, work * share)
      expect(kept.plan).toEqual(searched.plan)
      expect(kept.told).toEqual(searched.told)
    }
  })

  it('go with the press: after a shape moved, the next one plans what the drawing gives when nothing was pressed before', () => {
    const doc = crowded(12, 24)
    const first = press(doc, true, false).plan
    const [pressed] = Object.values(doc.edges)
    const after = moved(doc, pressed.target.nodeId, { x: 900, z: 700 })
    const next = press(after, true, false).plan
    expect(next).toEqual(press(structuredClone(after), true, false).plan)
    expect(next.edges, 'the move changes the plan').not.toEqual(first.edges)
  })
})
