import { describe, expect, it } from 'vitest'
import { flowOf, kindOf, machine, NAME, nodesAndParts, openedBy } from './deployment.testkit'
import { boxes, lines, said } from './messagesAndTables.testkit'

describe("inside the rider's phone, where a bike share runs", () => {
  it('opens from the rider\'s phone of the sheet under the name "Inside the rider\'s phone", on one layer named Deployment', () => {
    const { drawing, diagram } = machine('n_phone')
    expect(openedBy(drawing, 'g_n_phone')).toEqual(["Rider's phone"])
    expect(diagram.name).toBe("Inside the rider's phone")
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Deployment'])
  })

  it("draws the rider's app in its sandbox on the west, with the very shape and words it has on the sheet, and the key store and the location service of the phone in a column east of it", () => {
    const { drawing, diagram } = machine('n_phone')
    expect(boxes(diagram)).toEqual([
      ['App sandbox / [Deployment node: iOS, Android]', 'c4-deployment-node', [-220, -20]],
      ["Rider's app / [Container: Flutter]", 'c4-container', [-220, 0]],
      ['Key store / [Infrastructure node]', 'c4-infrastructure-node', [220, -100]],
      ['Location service / [Infrastructure node]', 'c4-infrastructure-node', [220, 100]],
    ])
    const app = ({ label, concept, size }: (typeof drawing.nodes)[string]) => [label, concept, size]
    expect(app(Object.values(diagram.nodes)[1])).toEqual(app(drawing.nodes.n_riders_app))
  })

  it('words the sandbox and the two parts as the nodes of the sheet are worded', () => {
    for (const node of nodesAndParts(machine('n_phone').diagram)) expect(node.label.split('\n'), node.label).toEqual([expect.stringMatching(NAME), expect.stringMatching(kindOf(node))])
  })

  it('says on each line only how it goes, in square brackets, every line solid, from the east side of the app to the west side of a part', () => {
    const { diagram } = machine('n_phone')
    expect(lines(diagram)).toEqual([
      ["Rider's app", 'Key store', '[keychain]', 'e -> w'],
      ["Rider's app", 'Location service', '[GPS]', 'e -> w'],
    ])
    expect(new Set(Object.values(diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it("has a data flow that starts at the rider's app, ends at the key store and at the location service and strands nothing, and none of its shapes opens or says more", () => {
    const { drawing, diagram } = machine('n_phone')
    expect(flowOf(drawing, diagram)).toEqual({ starts: ["Rider's app"], ends: ['Key store', 'Location service'], takePart: 3, stranded: [] })
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 4 }, () => [undefined, '']))
  })
})
