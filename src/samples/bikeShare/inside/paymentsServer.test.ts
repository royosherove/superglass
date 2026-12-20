import { describe, expect, it } from 'vitest'
import { drawnAs, flowOf, kindOf, machine, NAME, nodesAndParts, openedBy } from './deployment.testkit'
import { boxes, lines, said } from './messagesAndTables.testkit'

describe('inside the payments server, where a bike share runs', () => {
  it('opens from the payments server of the sheet under the name "Inside the payments server", on one layer named Deployment', () => {
    const { drawing, diagram } = machine('n_payments_server')
    expect(openedBy(drawing, 'g_n_payments_server')).toEqual(['Payments server'])
    expect(diagram.name).toBe('Inside the payments server')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Deployment'])
  })

  it('draws the firewall, the locked network with the payments service in it and the key vault in one row from west to east, the payments service shaped and worded as on the sheet', () => {
    const { drawing, diagram } = machine('n_payments_server')
    expect(boxes(diagram)).toEqual([
      ['Firewall / [Infrastructure node]', 'c4-infrastructure-node', [-340, 0]],
      ['Locked network / [Deployment node: private subnet]', 'c4-deployment-node', [0, -20]],
      ['Payments / [Container: Java]', 'c4-container', [0, 0]],
      ['Key vault / [Infrastructure node]', 'c4-infrastructure-node', [340, 0]],
    ])
    expect(drawnAs(Object.values(diagram.nodes)[2])).toEqual(drawnAs(drawing.nodes.n_payments))
  })

  it('words the locked network and the two parts as the nodes of the sheet are worded', () => {
    for (const node of nodesAndParts(machine('n_payments_server').diagram)) expect(node.label.split('\n'), node.label).toEqual([expect.stringMatching(NAME), expect.stringMatching(kindOf(node))])
  })

  it('says on each line only how it goes, in square brackets, every line solid, from an east side to a west side: the firewall reaches the payments service, which reaches the key vault', () => {
    const { diagram } = machine('n_payments_server')
    expect(lines(diagram)).toEqual([
      ['Firewall', 'Payments', '[JSON/HTTPS]', 'e -> w'],
      ['Payments', 'Key vault', '[TLS]', 'e -> w'],
    ])
    expect(new Set(Object.values(diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it('has a data flow that starts at the firewall, ends at the key vault and strands nothing, and none of its shapes opens or says more', () => {
    const { drawing, diagram } = machine('n_payments_server')
    expect(flowOf(drawing, diagram)).toEqual({ starts: ['Firewall'], ends: ['Key vault'], takePart: 3, stranded: [] })
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 4 }, () => [undefined, '']))
  })
})
