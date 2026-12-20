import { describe, expect, it } from 'vitest'
import { BUDGET, CONNECTORS_BOUND, costOf, overTheBound, ROUTE_STEPS_BOUND, SHAPES_BOUND, WEIGHTS } from './stillBound'

const things = <Thing>(count: number, thing: (index: number) => Thing): Record<string, Thing> => Object.fromEntries(Array.from({ length: count }, (_, index) => [`t_${index}`, thing(index)]))
/** So many shapes; the first has a label of so many letters, the others none. */
const shapes = (count: number, letters = 0) => things(count, (index) => ({ label: 'a'.repeat(index === 0 ? letters : 0) }))
/** So many connectors, each with as many bend points as `bendPoints` says of its place; a connector without any holds no list of them. */
const connectors = (count: number, bendPoints: (index: number) => number = () => 0) => things(count, (index) => (bendPoints(index) === 0 ? {} : { waypoints: Array.from({ length: bendPoints(index) }, () => ({ x: 0, z: 0 })) }))
/** So many bend points in all, laid over so many connectors as evenly as they go. */
const spread = (bendPoints: number, over: number) => (index: number) => Math.floor(bendPoints / over) + (index < bendPoints % over ? 1 : 0)
/** How many things of one weight find room in the budget beside what is taken. */
const room = (taken: number, each: number) => Math.floor((BUDGET - taken) / each)

const BENT_ONCE = WEIGHTS.connector + WEIGHTS.bentConnector + WEIGHTS.bendPoint

/** A mix that fills the budget, and the same with so many more of what it leans on. */
type Mix = (more: number) => { diagram: Parameters<typeof overTheBound>[0]; loops: number }

const MIXES: [string, Mix][] = [
  ['plain shapes and connectors at their two counts', (more) => ({ diagram: { nodes: shapes(SHAPES_BOUND, room(costOf({ nodes: shapes(SHAPES_BOUND), edges: connectors(CONNECTORS_BOUND) }, 0), WEIGHTS.tenLetters) * 10 + more * 10), edges: connectors(CONNECTORS_BOUND) }, loops: 0 })],
  ['bend points on a hundred connectors', (more) => ({ diagram: { nodes: shapes(100), edges: connectors(100, spread(room(100 * (WEIGHTS.shape + WEIGHTS.connector + WEIGHTS.bentConnector), WEIGHTS.bendPoint) + more, 100)) }, loops: 0 })],
  ['loops between two hundred shapes', (more) => ({ diagram: { nodes: shapes(200), edges: {} }, loops: room(200 * WEIGHTS.shape, WEIGHTS.loop) + more })],
  ['one long label on a hundred shapes', (more) => ({ diagram: { nodes: shapes(100, (room(100 * WEIGHTS.shape, WEIGHTS.tenLetters) + more) * 10), edges: {} }, loops: 0 })],
  ['shapes, connectors bent once, loops and a long label together', (more) => ({ diagram: { nodes: shapes(300, 380_000), edges: connectors(300 + more + room(300 * WEIGHTS.shape + 300 * BENT_ONCE + 100 * WEIGHTS.loop + 38_000 * WEIGHTS.tenLetters, BENT_ONCE), () => 1) }, loops: 100 })],
]

describe('the bound of the still stage', () => {
  it('shows a drawing of forty shapes whose forty connectors are bent three times each', () => {
    expect(overTheBound({ nodes: shapes(40), edges: connectors(40, () => 3) }, 0)).toBe(false)
  })

  it.each(MIXES)('lets %s through where they fill the budget, and says too long at one more', (_name, mix) => {
    const [fills, past] = [mix(0), mix(1)]
    expect([costOf(fills.diagram, fills.loops) <= BUDGET, overTheBound(fills.diagram, fills.loops)]).toEqual([true, false])
    expect([costOf(past.diagram, past.loops) > BUDGET, overTheBound(past.diagram, past.loops)]).toEqual([true, true])
    expect([Object.keys(past.diagram.nodes).length <= SHAPES_BOUND, Object.keys(past.diagram.edges).length <= CONNECTORS_BOUND]).toEqual([true, true])
  })

  it('refuses one shape more and one connector more than the two counts, however little they cost', () => {
    expect([costOf({ nodes: shapes(SHAPES_BOUND + 1), edges: {} }, 0) < BUDGET, overTheBound({ nodes: shapes(SHAPES_BOUND + 1), edges: {} }, 0)]).toEqual([true, true])
    expect([costOf({ nodes: {}, edges: connectors(CONNECTORS_BOUND + 1) }, 0) < BUDGET, overTheBound({ nodes: {}, edges: connectors(CONNECTORS_BOUND + 1) }, 0)]).toEqual([true, true])
  })

  it('reckons the cost from the one table: one of each thing costs the sum of the weights', () => {
    const one = { nodes: { shape: { label: 'a'.repeat(10) } }, edges: { plain: {}, bent: { waypoints: [{ x: 0, z: 0 }] } } }
    expect(costOf(one, 1)).toBe(WEIGHTS.shape + 2 * WEIGHTS.connector + WEIGHTS.bentConnector + WEIGHTS.bendPoint + WEIGHTS.loop + WEIGHTS.tenLetters)
  })

  it('counts the letters of a label by the full ten, on a shape and on a connector: a name under ten letters is in the weight of its thing', () => {
    expect(costOf({ nodes: { shape: { label: 'a'.repeat(9) } }, edges: { connector: { label: 'a'.repeat(9) } } }, 0)).toBe(WEIGHTS.shape + WEIGHTS.connector)
    expect(costOf({ nodes: { shape: { label: 'a'.repeat(29) } }, edges: { connector: { label: 'a'.repeat(10) } } }, 0)).toBe(WEIGHTS.shape + WEIGHTS.connector + 3 * WEIGHTS.tenLetters)
  })

  it('stands at the numbers of 20 December 2026 or easier: the budget, the two counts and the bound of the routes only go up, a weight only goes down', () => {
    expect([BUDGET >= 143_000, SHAPES_BOUND >= 750, CONNECTORS_BOUND >= 1000, ROUTE_STEPS_BOUND >= 20_000_000]).toEqual([true, true, true, true])
    const heaviest: typeof WEIGHTS = { shape: 84, connector: 80, bentConnector: 110, bendPoint: 10, loop: 180, tenLetters: 1 }
    expect(Object.entries(WEIGHTS).filter(([thing, weight]) => !(weight >= 1 && weight <= heaviest[thing as keyof typeof WEIGHTS] && Number.isInteger(weight)))).toEqual([])
    expect(Object.keys(WEIGHTS).sort()).toEqual(Object.keys(heaviest).sort())
  })
})
