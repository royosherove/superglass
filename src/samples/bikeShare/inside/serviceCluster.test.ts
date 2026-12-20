import { describe, expect, it } from 'vitest'
import { drawnAs, flowOf, kindOf, machine, NAME, nodesAndParts, openedBy } from './deployment.testkit'
import { boxes, lines, said } from './messagesAndTables.testkit'

describe('inside the service cluster, where a bike share runs', () => {
  it('opens from the service cluster of the sheet under the name "Inside the service cluster", on one layer named Deployment', () => {
    const { drawing, diagram } = machine('n_cluster')
    expect(openedBy(drawing, 'g_n_cluster')).toEqual(['Service cluster'])
    expect(diagram.name).toBe('Inside the service cluster')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Deployment'])
  })

  it('draws the ingress, the pods of the gateway and the pods of the rentals service in one row from west to east and the pod of the queue south of the row, between the two, each container shaped and worded as on the sheet', () => {
    const { drawing, diagram } = machine('n_cluster')
    expect(boxes(diagram)).toEqual([
      ['Ingress / [Infrastructure node]', 'c4-infrastructure-node', [-540, -100]],
      ['Gateway pods / [Deployment node: 3 copies]', 'c4-deployment-node', [-200, -120]],
      ['Gateway / [Container: Go]', 'c4-container', [-200, -100]],
      ['Queue pod / [Deployment node: 1 copy]', 'c4-deployment-node', [160, 120]],
      ['Dock events / [Container: RabbitMQ]', 'c4-queue', [160, 140]],
      ['Rentals pods / [Deployment node: 2 copies]', 'c4-deployment-node', [520, -120]],
      ['Rentals / [Container: Java]', 'c4-container', [520, -100]],
    ])
    const drawn = Object.values(diagram.nodes)
    expect([drawn[2], drawn[4], drawn[6]].map(drawnAs)).toEqual([drawing.nodes.n_gateway, drawing.nodes.n_dock_events, drawing.nodes.n_rentals].map(drawnAs))
  })

  it('words the three kinds of pod and the ingress as the nodes of the sheet are worded', () => {
    for (const node of nodesAndParts(machine('n_cluster').diagram)) expect(node.label.split('\n'), node.label).toEqual([expect.stringMatching(NAME), expect.stringMatching(kindOf(node))])
  })

  it('says on each line only how it goes, in square brackets, every line solid: along the row from east side to west side, from the south side of the gateway to the queue, and from the queue up to the south side of the rentals service', () => {
    const { diagram } = machine('n_cluster')
    expect(lines(diagram)).toEqual([
      ['Ingress', 'Gateway', '[HTTPS]', 'e -> w'],
      ['Gateway', 'Rentals', '[JSON/HTTPS]', 'e -> w'],
      ['Gateway', 'Dock events', '[AMQP]', 's -> w'],
      ['Dock events', 'Rentals', '[AMQP]', 'e -> s'],
    ])
    expect(new Set(Object.values(diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it('has a data flow that starts at the ingress, ends at the rentals service and strands nothing, and none of its shapes opens or says more', () => {
    const { drawing, diagram } = machine('n_cluster')
    expect(flowOf(drawing, diagram)).toEqual({ starts: ['Ingress'], ends: ['Rentals'], takePart: 4, stranded: [] })
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 7 }, () => [undefined, '']))
  })
})
