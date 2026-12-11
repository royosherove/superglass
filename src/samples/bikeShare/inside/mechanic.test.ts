import { describe, expect, it } from 'vitest'
import { flowShape } from '../../quality'
import { CAST } from '../cast'
import { boxes, called, inside, lines, said } from './messagesAndTables.testkit'
import { person } from './tasks.testkit'

describe('how a mechanic of the bike share finds broken bikes', () => {
  it('opens from the mechanic of the system context under the name "A mechanic finds broken bikes", on one layer, and the mechanic says so at the end of its explanation', () => {
    const { drawing, diagram } = inside('p_mechanic')
    const mechanic = person(drawing, 'Mechanic')
    expect(mechanic.explodesTo).toBe('g_p_mechanic')
    expect(diagram.name).toBe('A mechanic finds broken bikes')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Steps'])
    expect(said(drawing, mechanic)).toBe('Repairs the bikes that riders report as broken. Open it to see how a mechanic finds broken bikes.')
  })

  it('draws the mechanic, the workshop page, the gateway, the rentals service and its database in one row in the order of the steps, each container worded as the cast has it', () => {
    const { diagram } = inside('p_mechanic')
    expect(boxes(diagram)).toEqual([
      ['Mechanic / [Person]', 'c4-person', [-720, 0]],
      ['Workshop page / [Container: React]', 'c4-container', [-360, 0]],
      ['Gateway / [Container: Go]', 'c4-container', [0, 0]],
      ['Rentals / [Container: Java]', 'c4-container', [360, 0]],
      ['Rentals database / [Container: MySQL]', 'c4-database', [720, 0]],
    ])
    const [, page, gateway, rentals, database] = Object.values(diagram.nodes)
    expect([page.label, gateway.label, rentals.label, database.label]).toEqual([CAST.workshop_page.label, CAST.gateway.label, CAST.rentals.label, CAST.database.label])
  })

  it('says each step on a line, every line solid, from an east side to a west side: the mechanic opens the list, and the request for the broken bikes goes on to the rentals service and its database', () => {
    const { diagram } = inside('p_mechanic')
    expect(lines(diagram)).toEqual([
      ['Mechanic', 'Workshop page', 'Opens the list', 'e -> w'],
      ['Workshop page', 'Gateway', 'Gets broken bikes', 'e -> w'],
      ['Gateway', 'Rentals', 'Passes on each request', 'e -> w'],
      ['Rentals', 'Rentals database', 'Reads and writes', 'e -> w'],
    ])
    expect(new Set(Object.values(diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it('has a data flow that starts at the mechanic, passes every container and ends at the rentals database, and none of its shapes opens or says more', () => {
    const { drawing, diagram } = inside('p_mechanic')
    const flow = flowShape({ ...drawing, ...diagram })
    expect([flow.sources.map(called), flow.sinks.map(called), flow.reachable.size]).toEqual([['Mechanic'], ['Rentals database'], 5])
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 5 }, () => [undefined, '']))
  })
})
