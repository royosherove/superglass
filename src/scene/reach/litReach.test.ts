import { describe, expect, it } from 'vitest'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { wire } from '../../model/testing/drawing'
import type { EdgeItem, ID, Vec3 } from '../../model/types'
import type { Reached } from '../../threats/reach'
import { BAR, barAcross, litReach, lookOfStep, STRENGTHS } from './litReach'

const edges: Record<ID, EdgeItem> = Object.fromEntries(
  [wire('first', 'start', 'near'), wire('second', 'near', 'far'), wire('third', 'far', 'further'), wire('fourth', 'further', 'last'), wire('stops', 'near', 'gate'), wire('back', 'gate', 'start')].map((edge) => [edge.id, edge]),
)
const at = (x: number, y = 0, z = 0): Vec3 => ({ x, y, z })
const east = [at(0), at(100)]
const route = (points: Vec3[] = east, samples: Vec3[] = []): RoutedEdge => ({ points, samples }) as RoutedEdge
const routes = new Map(Object.keys(edges).map((id) => [id, route()]))
const all = (): boolean => true
const met = (shape: ID, step: number, ...by: ID[]): Reached => ({ shape, step, by })
const reached = [met('near', 1, 'first'), met('far', 2, 'second'), met('further', 3, 'third'), met('last', 4, 'fourth')]

describe('the flows of a reach, lit', () => {
  it('have three strengths by step: the first the widest and fullest, the second quieter, the third and every later one the quietest', () => {
    const lit = litReach({ reached, stopped: [] }, edges, routes, all)
    expect(Object.fromEntries(lit.map((flow) => [flow.id, flow.look]))).toEqual({ first: STRENGTHS[0], second: STRENGTHS[1], third: STRENGTHS[2], fourth: STRENGTHS[2] })
    expect(STRENGTHS).toHaveLength(3)
    for (const [nearer, further] of [STRENGTHS.slice(0, 2), STRENGTHS.slice(1)]) {
      expect(nearer.px).toBeGreaterThan(further.px)
      expect(nearer.strength).toBeGreaterThan(further.strength)
    }
    expect(STRENGTHS[0].strength).toBe(1)
    // The quietest is still wider than a connector's own line and more than half as strong.
    expect(STRENGTHS[2].px).toBeGreaterThanOrEqual(2)
    expect(STRENGTHS[2].strength).toBeGreaterThan(0.5)
    expect(lookOfStep(1)).toBe(STRENGTHS[0])
    expect(lookOfStep(40)).toBe(STRENGTHS[2])
  })

  it('are drawn the furthest first and the first step last, over the rest', () => {
    const lit = litReach({ reached: [...reached].reverse(), stopped: [met('gate', 2, 'stops')] }, edges, routes, all)
    expect(lit.map((flow) => flow.step)).toEqual([4, 3, 2, 2, 1])
  })

  it('follow the route as it is drawn: its curve where it has one', () => {
    const curve = [at(0), at(50, 0, 30), at(100)]
    const lit = litReach({ reached: [met('near', 1, 'first')], stopped: [] }, edges, new Map([['first', route(east, curve)]]), all)
    expect(lit).toEqual([{ id: 'first', step: 1, look: STRENGTHS[0], points: curve }])
  })

  it('light every flow that brings the reach to a shape in the same number of steps', () => {
    const lit = litReach({ reached: [met('near', 1, 'first', 'second')], stopped: [] }, edges, routes, all)
    expect(lit.map((flow) => [flow.id, flow.step])).toEqual([
      ['first', 1],
      ['second', 1],
    ])
  })

  it('leave out a flow that the stage does not draw, one without a route, and one that is no longer in the drawing', () => {
    const some = { reached: [met('near', 1, 'first'), met('far', 2, 'second'), met('gone', 2, 'gone')], stopped: [] }
    expect(litReach(some, edges, routes, (edge) => edge.id !== 'second').map((flow) => flow.id)).toEqual(['first'])
    expect(litReach(some, edges, new Map([['second', route()]]), all).map((flow) => flow.id)).toEqual(['second'])
    expect(litReach(some, edges, new Map([['first', route([at(0)])]]), all)).toEqual([])
  })
})

describe('the bar where a check stopped the reach', () => {
  it('lies across the flow a little way before its end at the check: the end it leads to, or the end it comes from where the reach was asked against the flows', () => {
    const [along] = litReach({ reached: [], stopped: [met('gate', 1, 'stops')] }, edges, routes, all)
    expect(along.bar).toEqual([at(100 - BAR.back, 0, -BAR.half), at(100 - BAR.back, 0, BAR.half)])
    const [against] = litReach({ reached: [], stopped: [met('gate', 1, 'back')] }, edges, routes, all)
    expect(against.bar).toEqual([at(BAR.back, 0, BAR.half), at(BAR.back, 0, -BAR.half)])
  })

  it('is on no flow that brought the reach to a shape that is no check', () => {
    const lit = litReach({ reached, stopped: [met('gate', 2, 'stops')] }, edges, routes, all)
    expect(lit.filter((flow) => flow.bar).map((flow) => flow.id)).toEqual(['stops'])
  })

  it('is at a right angle to the way the flow arrives, level, as long whatever the way, and clear of the end', () => {
    const arrivals: [string, Vec3[]][] = [
      ['from the west', [at(0), at(100)]],
      ['from the north', [at(40, 0, -200), at(40, 0, 0)]],
      ['aslant', [at(0), at(30, 0, 40)]],
      ['falling aslant from a storey above', [at(0, 300, 0), at(60, 0, 80)]],
      ['round a corner', [at(0), at(100), at(100, 0, 70)]],
      ['along a curve whose last points lie on one another', [at(0), at(50), at(100), at(100)]],
    ]
    for (const [what, points] of arrivals) {
      const [a, b] = barAcross(points, true)!
      const end = points.at(-1)!
      const middle = at((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
      expect(a.y, what).toBe(b.y)
      expect(Math.hypot(end.x - middle.x, end.y - middle.y, end.z - middle.z), what).toBeCloseTo(BAR.back, 9)
      expect(Math.hypot(b.x - a.x, b.z - a.z), what).toBeCloseTo(2 * BAR.half, 9)
      expect((b.x - a.x) * (end.x - middle.x) + (b.z - a.z) * (end.z - middle.z), what).toBeCloseTo(0, 9)
    }
  })

  it('is level along the plan where the flow arrives straight down, lies at the far end of a line shorter than its way back, and is none where the line has no length', () => {
    expect(barAcross([at(0, 300, 0), at(0, 0, 0)], true)).toEqual([at(-BAR.half, BAR.back), at(BAR.half, BAR.back)])
    expect(barAcross([at(0), at(5)], true)).toEqual([at(0, 0, -BAR.half), at(0, 0, BAR.half)])
    expect(barAcross([at(5), at(5)], true)).toBeUndefined()
    expect(litReach({ reached: [], stopped: [met('gate', 1, 'stops')] }, edges, new Map([['stops', route([at(5), at(5)])]]), all)).toEqual([{ id: 'stops', step: 1, look: STRENGTHS[0], points: [at(5), at(5)] }])
  })

  it('is longer than the widest flow is wide on a screen at a tenth of the size, and stronger than the quietest flow', () => {
    expect((2 * BAR.half) / 10).toBeGreaterThanOrEqual(STRENGTHS[0].px)
    expect(BAR.px).toBeGreaterThan(STRENGTHS[2].px)
  })
})
