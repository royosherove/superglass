import { describe, expect, it } from 'vitest'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { BACKGROUNDS } from '../../model/defaults'
import { contrast, selectionColor } from '../../model/colors'
import { wire } from '../../model/testing/drawing'
import type { EdgeItem, ID } from '../../model/types'
import { JOINS, LEADS, LIT_PX, litRoutes } from './litRoute'

const edges: Record<ID, EdgeItem> = Object.fromEntries(
  [wire('calls', 'mail', 'gateway'), wire('asks', 'lead', 'gateway'), wire('answers', 'gateway', 'bedrock'), wire('elsewhere', 'mail', 'batch')].map((edge) => [edge.id, edge]),
)
const corners = [
  { x: 0, y: 0, z: 0 },
  { x: 10, y: 0, z: 0 },
]
const route = (samples = corners): RoutedEdge => ({ points: corners, samples }) as RoutedEdge
const routes = new Map(Object.keys(edges).map((id) => [id, route()]))
const all = (): boolean => true
const peeked = { shape: 'gateway', connectors: ['calls'] }

describe('the connectors lit for the shape the small map points at', () => {
  it('lights the connector that leads there the strongest, and every other connector in or out of that shape more quietly', () => {
    const lit = litRoutes(edges, routes, peeked, all)

    expect(Object.fromEntries(lit.map((line) => [line.id, line.look]))).toEqual({ calls: LEADS, asks: JOINS, answers: JOINS })
    expect(LEADS.px).toBe(LIT_PX)
    expect(JOINS.px).toBeLessThan(LEADS.px)
    expect(JOINS.strength).toBeLessThan(LEADS.strength)
  })

  it('draws the one that leads there last, over the rest', () => {
    expect(litRoutes(edges, routes, peeked, all).at(-1)?.id).toBe('calls')
  })

  it('follows the route as it is drawn: its curve where it has one', () => {
    const curve = [corners[0], { x: 5, y: 0, z: 4 }, corners[1]]
    const lit = litRoutes(edges, new Map([['calls', route(curve)]]), peeked, all)

    expect(lit).toEqual([{ id: 'calls', look: LEADS, points: curve }])
  })

  it('lights no connector that the stage does not draw', () => {
    const lit = litRoutes(edges, routes, peeked, (edge) => edge.id !== 'asks')

    expect(lit.map((line) => line.id)).toEqual(['answers', 'calls'])
  })
})

describe('the colour of the band and the lit lines', () => {
  it.each(BACKGROUNDS.map((background) => [background.id, background.color]))('stands out from the canvas “%s” at 3 to 1 at the least', (_id, color) => {
    expect(contrast(selectionColor(color), color)).toBeGreaterThanOrEqual(3)
  })
})
