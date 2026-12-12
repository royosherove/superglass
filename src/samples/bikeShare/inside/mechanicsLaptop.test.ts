import { describe, expect, it } from 'vitest'
import { flowOf, kindOf, machine, NAME, nodesAndParts, openedBy } from './deployment.testkit'
import { boxes, lines, said } from './messagesAndTables.testkit'

describe("inside the mechanic's laptop, where a bike share runs", () => {
  it('opens from the mechanic\'s laptop of the sheet under the name "Inside the mechanic\'s laptop", on one layer named Deployment', () => {
    const { drawing, diagram } = machine('n_laptop')
    expect(openedBy(drawing, 'g_n_laptop')).toEqual(["Mechanic's laptop"])
    expect(diagram.name).toBe("Inside the mechanic's laptop")
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Deployment'])
  })

  it('draws the workshop page in its browser on the west, with the very shape and words it has on the sheet, and the staff network and the hardware key of the laptop in a column east of it', () => {
    const { drawing, diagram } = machine('n_laptop')
    expect(boxes(diagram)).toEqual([
      ['Browser / [Deployment node: web browser]', 'c4-deployment-node', [-220, -20]],
      ['Workshop page / [Container: React]', 'c4-container', [-220, 0]],
      ['Staff network / [Infrastructure node]', 'c4-infrastructure-node', [220, -100]],
      ['Hardware key / [Infrastructure node]', 'c4-infrastructure-node', [220, 100]],
    ])
    const page = ({ label, concept, size }: (typeof drawing.nodes)[string]) => [label, concept, size]
    expect(page(Object.values(diagram.nodes)[1])).toEqual(page(drawing.nodes.n_workshop_page))
  })

  it('words the browser and the two parts as the nodes of the sheet are worded', () => {
    for (const node of nodesAndParts(machine('n_laptop').diagram)) expect(node.label.split('\n'), node.label).toEqual([expect.stringMatching(NAME), expect.stringMatching(kindOf(node))])
  })

  it('says on each line only how it goes, in square brackets, every line solid, from the east side of the page to the west side of a part', () => {
    const { diagram } = machine('n_laptop')
    expect(lines(diagram)).toEqual([
      ['Workshop page', 'Staff network', '[VPN]', 'e -> w'],
      ['Workshop page', 'Hardware key', '[USB]', 'e -> w'],
    ])
    expect(new Set(Object.values(diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it('has a data flow that starts at the workshop page, ends at the staff network and at the hardware key and strands nothing, and none of its shapes opens or says more', () => {
    const { drawing, diagram } = machine('n_laptop')
    expect(flowOf(drawing, diagram)).toEqual({ starts: ['Workshop page'], ends: ['Staff network', 'Hardware key'], takePart: 3, stranded: [] })
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 4 }, () => [undefined, '']))
  })
})
