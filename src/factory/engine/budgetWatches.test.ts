import { describe, expect, it } from 'vitest'
import { budgetWatches } from './problems'
import { factory } from './testkit'
import type { FactoryGraph, Station } from './types'

/*
 * R15, which shapes a budget watches (docs/design/ai-factory-core.md), at its one place. The run, its reader,
 * Build's "Its spending counts against" and the waits all ask `budgetWatches`: their own tests hold that they
 * ask it, these hold what it answers.
 *
 * The drawing: a zone "Tenant" with a budget, an agent, a zone "Team" inside it with a reviewer, and a shape
 * "Build" whose diagram inside has a compiler and a budget of its own; outside the zone a deploy step and a
 * budget of the whole factory.
 */
const drawing = (): FactoryGraph =>
  factory(
    [
      { id: 'tenant', kind: 'zone', label: 'Tenant', x: 0, z: 0, width: 1200, depth: 800 },
      { id: 'team', kind: 'zone', label: 'Team', x: 300, z: 0, width: 300, depth: 300 },
      { id: 'cap', label: 'Tenant budget', role: 'none', budget: 500, x: -500, z: 0 },
      { id: 'agent', label: 'Agent', x: -300, z: 0 },
      { id: 'reviewer', label: 'Reviewer', x: 300, z: 0 },
      { id: 'build', label: 'Build', inside: 'steps', x: -100, z: 0 },
      { id: 'deploy', label: 'Deploy', x: 2000, z: 0 },
      { id: 'all', label: 'Factory budget', role: 'none', budget: 2000, x: 3000, z: 0 },
    ],
    [],
    {
      steps: {
        shapes: [
          { id: 'compile', label: 'Compile', x: 0, z: 0 },
          { id: 'own', label: 'Build budget', role: 'none', budget: 50, x: 200, z: 0 },
        ],
        connectors: [],
      },
    },
  )

const at = (graph: FactoryGraph, id: string): Station => {
  const station = graph.stations.get(id)
  if (!station) throw new Error(`no shape ${id}`)
  return station
}

describe('R15: which shapes a budget watches', () => {
  it('is drawn as the tests below read it: a zone inside a zone, a diagram inside a shape of the zone', () => {
    const graph = drawing()
    expect(['cap', 'agent', 'build', 'team'].map((id) => at(graph, id).zone)).toEqual(['tenant', 'tenant', 'tenant', 'tenant'])
    expect(at(graph, 'reviewer').zone).toBe('team')
    expect([at(graph, 'deploy').zone, at(graph, 'all').zone]).toEqual([null, null])
    expect([at(graph, 'build/compile').parent, at(graph, 'build/compile').zone]).toEqual(['build', null])
  })

  it('a budget in a zone watches the shapes of its zone, and none outside it', () => {
    const graph = drawing()
    expect(budgetWatches(graph, at(graph, 'cap'), at(graph, 'agent'))).toBe(true)
    expect(budgetWatches(graph, at(graph, 'cap'), at(graph, 'deploy'))).toBe(false)
  })

  it('a budget in a zone watches a shape in a zone inside its zone', () => {
    const graph = drawing()
    expect(budgetWatches(graph, at(graph, 'cap'), at(graph, 'reviewer'))).toBe(true)
  })

  it('a budget in a zone watches the diagram inside a shape of its zone', () => {
    const graph = drawing()
    expect(budgetWatches(graph, at(graph, 'cap'), at(graph, 'build/compile'))).toBe(true)
  })

  it('a budget in no zone watches every shape of its diagram and of the diagrams inside its shapes', () => {
    const graph = drawing()
    const all = at(graph, 'all')
    expect(['agent', 'reviewer', 'deploy', 'build/compile'].map((id) => budgetWatches(graph, all, at(graph, id)))).toEqual([true, true, true, true])
  })

  it('a budget inside a shape watches the diagram it stands in, and nothing of the diagram outside', () => {
    const graph = drawing()
    const own = at(graph, 'build/own')
    expect(budgetWatches(graph, own, at(graph, 'build/compile'))).toBe(true)
    expect(['build', 'agent', 'deploy'].map((id) => budgetWatches(graph, own, at(graph, id)))).toEqual([false, false, false])
  })

  it('a shape named by its id is read from the drawing, as a record names it', () => {
    const graph = drawing()
    expect(['agent', 'reviewer', 'build/compile', 'deploy'].map((id) => budgetWatches(graph, at(graph, 'cap'), id))).toEqual([true, true, true, false])
  })

  it('a shape the drawing does not have stands in no zone: a budget of the whole diagram watches it, one in a zone does not', () => {
    const graph = drawing()
    expect(budgetWatches(graph, at(graph, 'all'), 'gone')).toBe(true)
    expect(budgetWatches(graph, at(graph, 'cap'), 'gone')).toBe(false)
    expect(budgetWatches(graph, at(graph, 'build/own'), 'gone')).toBe(false)
  })
})
