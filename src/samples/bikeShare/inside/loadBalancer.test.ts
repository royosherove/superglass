import { describe, expect, it } from 'vitest'
import { flowOf, kindOf, machine, NAME, nodesAndParts, openedBy } from './deployment.testkit'
import { boxes, lines, said } from './messagesAndTables.testkit'

describe('inside the load balancer, where a bike share runs', () => {
  it('opens from the load balancer of the sheet under the name "Inside the load balancer", on one layer named Deployment', () => {
    const { drawing, diagram } = machine('n_balancer')
    expect(openedBy(drawing, 'g_n_balancer')).toEqual(['Load balancer'])
    expect(diagram.name).toBe('Inside the load balancer')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Deployment'])
  })

  it('draws the web firewall, the HTTPS listener and the gateway in one row from west to east, the gateway shaped and worded as on the sheet, and the health check south of the listener', () => {
    const { drawing, diagram } = machine('n_balancer')
    expect(boxes(diagram)).toEqual([
      ['Web firewall / [Infrastructure node]', 'c4-infrastructure-node', [-300, -80]],
      ['HTTPS listener / [Infrastructure node]', 'c4-infrastructure-node', [0, -80]],
      ['Health check / [Infrastructure node]', 'c4-infrastructure-node', [0, 100]],
      ['Gateway / [Container: Go]', 'c4-container', [300, -80]],
    ])
    const gateway = ({ label, concept, size }: (typeof drawing.nodes)[string]) => [label, concept, size]
    expect(gateway(Object.values(diagram.nodes)[3])).toEqual(gateway(drawing.nodes.n_gateway))
  })

  it('words the three parts as the load balancer of the sheet is worded', () => {
    for (const node of nodesAndParts(machine('n_balancer').diagram)) expect(node.label.split('\n'), node.label).toEqual([expect.stringMatching(NAME), expect.stringMatching(kindOf(node))])
  })

  it('says on each line only how it goes, in square brackets, every line solid: along the row from east side to west side, and from the health check up to the south side of the gateway', () => {
    const { diagram } = machine('n_balancer')
    expect(lines(diagram)).toEqual([
      ['Web firewall', 'HTTPS listener', '[HTTPS]', 'e -> w'],
      ['HTTPS listener', 'Gateway', '[HTTPS]', 'e -> w'],
      ['Health check', 'Gateway', '[HTTPS]', 'e -> s'],
    ])
    expect(new Set(Object.values(diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it('has a data flow that starts at the web firewall and at the health check, ends at the gateway and strands nothing, and none of its shapes opens or says more', () => {
    const { drawing, diagram } = machine('n_balancer')
    expect(flowOf(drawing, diagram)).toEqual({ starts: ['Web firewall', 'Health check'], ends: ['Gateway'], takePart: 4, stranded: [] })
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 4 }, () => [undefined, '']))
  })
})
