import { describe, expect, it } from 'vitest'
import { CALLS } from '../cast'
import { called, inside } from './messagesAndTables.testkit'
import { person } from './tasks.testkit'

/** The first line of a container's words, by its key in the cast: what a line of a task calls the container. */
const CONTAINER_NAMES: Readonly<Record<string, string>> = {
  riders_app: "Rider's app",
  workshop_page: 'Workshop page',
  dock: 'Dock',
  gateway: 'Gateway',
  rentals: 'Rentals',
  database: 'Rentals database',
}

describe.each([
  { key: 'p_rider', who: 'Rider' },
  { key: 'p_mechanic', who: 'Mechanic' },
])('the task that the $who of the bike share opens', ({ key, who }) => {
  it('stands the person at the west end of the task, drawn and worded as on the system context', () => {
    const { drawing, diagram } = inside(key)
    const [west] = Object.values(diagram.nodes).sort((a, b) => a.position.x - b.position.x)
    expect([west.concept, west.label]).toEqual(['c4-person', person(drawing, who).label])
    expect(called(west)).toBe(who)
  })

  it('leaves the south side of every box free: where the drawing is seen small the app writes the name of a box under it', () => {
    expect(Object.values(inside(key).diagram.edges).flatMap((edge) => [edge.source.side, edge.target.side])).not.toContain('s')
  })

  it('says on every line what goes over it, a verb and one to three small words, and words a call between two containers as the cast does, without how it goes', () => {
    const { diagram } = inside(key)
    const cast = new Map(CALLS.map(({ from, to, what }) => [`${CONTAINER_NAMES[from]} > ${CONTAINER_NAMES[to]}`, what]))
    for (const edge of Object.values(diagram.edges)) {
      const [from, to] = [called(diagram.nodes[edge.source.nodeId]), called(diagram.nodes[edge.target.nodeId])]
      expect(edge.label, `${from} > ${to}`).toMatch(/^[A-Z][a-z]+s( [a-z]+){1,3}$/)
      if (from !== who) expect(edge.label, `${from} > ${to}`).toBe(cast.get(`${from} > ${to}`))
    }
  })
})
