import { describe, expect, it } from 'vitest'
import { flowShape } from '../../quality'
import { CAST } from '../cast'
import { boxes, called, container, inside, lines, said } from './messagesAndTables.testkit'

describe('the tables of the database of the bike share', () => {
  it('opens from the container "Rentals database" under the name "Tables of the rentals database", on one layer, and the database says so at the end of its explanation', () => {
    const { drawing, diagram } = inside('t_database')
    const database = container(drawing, 'Rentals database')
    expect(database.explodesTo).toBe('g_t_database')
    expect(diagram.name).toBe('Tables of the rentals database')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Tables'])
    expect(said(drawing, database)).toBe(`${CAST.database.says} Open it to see its tables.`)
  })

  it('draws the rides on the west, the riders north-east of them, the bikes east of them on their row, the docks east of the bikes and the repairs north of the docks', () => {
    expect(boxes(inside('t_database').diagram)).toEqual([
      ['Rides / [Table]', 'no concept', [-320, 160]],
      ['Riders / [Table]', 'no concept', [0, -160]],
      ['Bikes / [Table]', 'no concept', [0, 160]],
      ['Docks / [Table]', 'no concept', [320, 160]],
      ['Repairs / [Table]', 'no concept', [320, 0]],
    ])
  })

  it('says on each line which table a table names: a ride its rider, its bike and both docks, a bike its dock, a repair its bike, every line solid', () => {
    expect(lines(inside('t_database').diagram)).toEqual([
      ['Rides', 'Riders', 'Has one rider', 'n -> w'],
      ['Rides', 'Bikes', 'Has one bike', 'e -> w'],
      ['Rides', 'Docks', 'Has two docks', 's -> s'],
      ['Bikes', 'Docks', 'Has one dock', 'e -> w'],
      ['Repairs', 'Bikes', 'Has one bike', 'w -> n'],
    ])
    expect(new Set(Object.values(inside('t_database').diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it('has a data flow that starts at the rides and the repairs and ends at the riders and the docks, and none of its shapes opens or says more', () => {
    const { drawing, diagram } = inside('t_database')
    const flow = flowShape({ ...drawing, ...diagram })
    expect([flow.sources.map(called), flow.sinks.map(called), flow.reachable.size]).toEqual([['Rides', 'Repairs'], ['Riders', 'Docks'], 5])
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 5 }, () => [undefined, '']))
  })
})
