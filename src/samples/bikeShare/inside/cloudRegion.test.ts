import { describe, expect, it } from 'vitest'
import { drawnAs, endsOf, flowOf, kindOf, machine, NAME, nodesAndParts, openedBy } from './deployment.testkit'
import { boxes, lines, said } from './messagesAndTables.testkit'

describe('the region, zone by zone, where a bike share runs', () => {
  it('opens from the cloud region of the sheet under the name "The region, zone by zone", on one layer named Deployment', () => {
    const { drawing, diagram } = machine('n_region')
    expect(openedBy(drawing, 'g_n_region')).toEqual(['Cloud region'])
    expect(diagram.name).toBe('The region, zone by zone')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Deployment'])
  })

  it('draws the load balancer on the west between the rows of Zone A and Zone B, in each zone a gateway on the west and a rentals database on the east, one database straight over the other, and the backups east of Zone A, each shape that the sheet has shaped and worded as there', () => {
    const { drawing, diagram } = machine('n_region')
    expect(boxes(diagram)).toEqual([
      ['Load balancer / [Infrastructure node]', 'c4-infrastructure-node', [-540, 0]],
      ['Zone A / [Deployment node: availability zone]', 'c4-deployment-node', [40, -200]],
      ['Gateway / [Container: Go]', 'c4-container', [-120, -180]],
      ['Rentals database / [Container: MySQL]', 'c4-database', [200, -180]],
      ['Zone B / [Deployment node: availability zone]', 'c4-deployment-node', [40, 160]],
      ['Gateway / [Container: Go]', 'c4-container', [-120, 180]],
      ['Rentals database / [Container: MySQL]', 'c4-database', [200, 180]],
      ['Backups / [Infrastructure node]', 'c4-infrastructure-node', [540, -180]],
    ])
    const drawn = Object.values(diagram.nodes)
    expect(drawnAs(drawn[0])).toEqual(drawnAs(drawing.nodes.n_balancer))
    for (const gateway of [drawn[2], drawn[5]]) expect(drawnAs(gateway)).toEqual(drawnAs(drawing.nodes.n_gateway))
    for (const database of [drawn[3], drawn[6]]) expect(drawnAs(database)).toEqual(drawnAs(drawing.nodes.n_database))
  })

  it('words the two zones, the load balancer and the backups as the nodes of the sheet are worded', () => {
    for (const node of nodesAndParts(machine('n_region').diagram)) expect(node.label.split('\n'), node.label).toEqual([expect.stringMatching(NAME), expect.stringMatching(kindOf(node))])
  })

  it('says on each line only how it goes, in square brackets, every line solid: the load balancer reaches the gateway of each zone from its east side, the database of Zone A is copied down to the one of Zone B and east to the backups', () => {
    const { diagram } = machine('n_region')
    expect(lines(diagram)).toEqual([
      ['Load balancer', 'Gateway', '[HTTPS]', 'e -> w'],
      ['Load balancer', 'Gateway', '[HTTPS]', 'e -> w'],
      ['Rentals database', 'Rentals database', '[replication]', 's -> n'],
      ['Rentals database', 'Backups', '[nightly copy]', 'e -> w'],
    ])
    expect(endsOf(diagram, 'n_region')).toEqual(['balancer -> gateway_a', 'balancer -> gateway_b', 'database_a -> database_b', 'database_a -> backups'])
    expect(new Set(Object.values(diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it('has a data flow that starts at the load balancer and at the database of Zone A, ends at the two gateways, at the database of Zone B and at the backups and strands nothing, and none of its shapes opens or says more', () => {
    const { drawing, diagram } = machine('n_region')
    expect(flowOf(drawing, diagram)).toEqual({ starts: ['Load balancer', 'Rentals database'], ends: ['Gateway', 'Gateway', 'Rentals database', 'Backups'], takePart: 6, stranded: [] })
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 8 }, () => [undefined, '']))
  })
})
