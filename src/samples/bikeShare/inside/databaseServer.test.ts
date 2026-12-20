import { describe, expect, it } from 'vitest'
import { drawnAs, endsOf, flowOf, kindOf, machine, NAME, nodesAndParts, openedBy } from './deployment.testkit'
import { boxes, lines, said } from './messagesAndTables.testkit'

describe('inside the database server, where a bike share runs', () => {
  it('opens from the database server of the sheet under the name "Inside the database server", on one layer named Deployment', () => {
    const { drawing, diagram } = machine('n_database_server')
    expect(openedBy(drawing, 'g_n_database_server')).toEqual(['Database server'])
    expect(diagram.name).toBe('Inside the database server')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Deployment'])
  })

  it('draws the primary, the standby and the backups in one row from west to east, each of the two machines as large as the database server of the sheet, with the rentals database on it shaped and worded as on the sheet', () => {
    const { drawing, diagram } = machine('n_database_server')
    expect(boxes(diagram)).toEqual([
      ['Primary / [Deployment node: Linux]', 'c4-deployment-node', [-340, -20]],
      ['Rentals database / [Container: MySQL]', 'c4-database', [-340, 0]],
      ['Standby / [Deployment node: Linux]', 'c4-deployment-node', [0, -20]],
      ['Rentals database / [Container: MySQL]', 'c4-database', [0, 0]],
      ['Backups / [Infrastructure node]', 'c4-infrastructure-node', [340, 0]],
    ])
    const drawn = Object.values(diagram.nodes)
    for (const machineOfTwo of [drawn[0], drawn[2]]) expect(machineOfTwo.size).toEqual(drawing.nodes.n_database_server.size)
    for (const database of [drawn[1], drawn[3]]) expect(drawnAs(database)).toEqual(drawnAs(drawing.nodes.n_database))
  })

  it('words the two machines and the backups as the nodes of the sheet are worded', () => {
    for (const node of nodesAndParts(machine('n_database_server').diagram)) expect(node.label.split('\n'), node.label).toEqual([expect.stringMatching(NAME), expect.stringMatching(kindOf(node))])
  })

  it('says on each line only how it goes, in square brackets, every line solid, from an east side to a west side: the database of the primary is copied to the one of the standby, and that one to the backups', () => {
    const { diagram } = machine('n_database_server')
    expect(lines(diagram)).toEqual([
      ['Rentals database', 'Rentals database', '[replication]', 'e -> w'],
      ['Rentals database', 'Backups', '[nightly copy]', 'e -> w'],
    ])
    expect(endsOf(diagram, 'n_database_server')).toEqual(['database_primary -> database_standby', 'database_standby -> backups'])
    expect(new Set(Object.values(diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it('has a data flow that starts at the database of the primary, ends at the backups and strands nothing, and none of its shapes opens or says more', () => {
    const { drawing, diagram } = machine('n_database_server')
    expect(flowOf(drawing, diagram)).toEqual({ starts: ['Rentals database'], ends: ['Backups'], takePart: 3, stranded: [] })
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 5 }, () => [undefined, '']))
  })
})
