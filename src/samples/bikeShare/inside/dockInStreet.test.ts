import { describe, expect, it } from 'vitest'
import { flowOf, kindOf, machine, NAME, nodesAndParts, openedBy } from './deployment.testkit'
import { boxes, lines, said } from './messagesAndTables.testkit'

describe('inside a dock, where a bike share runs', () => {
  it('opens from the dock in the street of the sheet under the name "Inside a dock", on one layer named Deployment', () => {
    const { drawing, diagram } = machine('n_street')
    expect(openedBy(drawing, 'g_n_street')).toEqual(['Dock in the street'])
    expect(diagram.name).toBe('Inside a dock')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Deployment'])
  })

  it('draws the keypad and the tag reader in a column on the west, the controller board in the middle with the dock on it, shaped and worded as on the sheet, and the lock motors and the mobile modem in a column on the east', () => {
    const { drawing, diagram } = machine('n_street')
    expect(boxes(diagram)).toEqual([
      ['Keypad / [Infrastructure node]', 'c4-infrastructure-node', [-420, -100]],
      ['Tag reader / [Infrastructure node]', 'c4-infrastructure-node', [-420, 100]],
      ['Controller board / [Deployment node: ARM, Linux]', 'c4-deployment-node', [0, -20]],
      ['Dock / [Container: C]', 'c4-container', [0, 0]],
      ['Lock motors / [Infrastructure node]', 'c4-infrastructure-node', [420, -100]],
      ['Mobile modem / [Infrastructure node]', 'c4-infrastructure-node', [420, 100]],
    ])
    const dock = ({ label, concept, size }: (typeof drawing.nodes)[string]) => [label, concept, size]
    expect(dock(Object.values(diagram.nodes)[3])).toEqual(dock(drawing.nodes.n_dock))
  })

  it('words the board and the four parts as the nodes of the sheet are worded', () => {
    for (const node of nodesAndParts(machine('n_street').diagram)) expect(node.label.split('\n'), node.label).toEqual([expect.stringMatching(NAME), expect.stringMatching(kindOf(node))])
  })

  it('says on each line only how it goes, in square brackets, every line solid, from an east side to a west side: two parts reach the dock and the dock reaches two', () => {
    const { diagram } = machine('n_street')
    expect(lines(diagram)).toEqual([
      ['Keypad', 'Dock', '[serial]', 'e -> w'],
      ['Tag reader', 'Dock', '[serial]', 'e -> w'],
      ['Dock', 'Lock motors', '[GPIO]', 'e -> w'],
      ['Dock', 'Mobile modem', '[HTTPS]', 'e -> w'],
    ])
    expect(new Set(Object.values(diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it('has a data flow that starts at the keypad and at the tag reader, ends at the lock motors and at the mobile modem and strands nothing, and none of its shapes opens or says more', () => {
    const { drawing, diagram } = machine('n_street')
    expect(flowOf(drawing, diagram)).toEqual({ starts: ['Keypad', 'Tag reader'], ends: ['Lock motors', 'Mobile modem'], takePart: 5, stranded: [] })
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 6 }, () => [undefined, '']))
  })
})
