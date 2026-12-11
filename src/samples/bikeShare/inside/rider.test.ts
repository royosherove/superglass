import { describe, expect, it } from 'vitest'
import { flowShape } from '../../quality'
import { CAST } from '../cast'
import { boxes, called, inside, lines, said } from './messagesAndTables.testkit'
import { person } from './tasks.testkit'

describe('how a rider of the bike share takes a bike', () => {
  it('opens from the rider of the system context under the name "A rider takes a bike", on one layer, and the rider says so at the end of its explanation', () => {
    const { drawing, diagram } = inside('p_rider')
    const rider = person(drawing, 'Rider')
    expect(rider.explodesTo).toBe('g_p_rider')
    expect(diagram.name).toBe('A rider takes a bike')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Steps'])
    expect(said(drawing, rider)).toBe('Rents a bike with the app, rides it and leaves it at a dock. Open it to see how a rider takes a bike.')
  })

  it('draws the rider, the rider’s app, the gateway and the rentals service in one row in the order of the steps, and the dock north of the app, each container worded as the cast has it', () => {
    const { diagram } = inside('p_rider')
    expect(boxes(diagram)).toEqual([
      ['Rider / [Person]', 'c4-person', [-540, 120]],
      ["Rider's app / [Container: Flutter]", 'c4-container', [-180, 120]],
      ['Gateway / [Container: Go]', 'c4-container', [180, 120]],
      ['Rentals / [Container: Java]', 'c4-container', [540, 120]],
      ['Dock / [Container: C]', 'c4-container', [-180, -120]],
    ])
    const [, app, gateway, rentals, dock] = Object.values(diagram.nodes)
    expect([app.label, gateway.label, rentals.label, dock.label]).toEqual([CAST.riders_app.label, CAST.gateway.label, CAST.rentals.label, CAST.dock.label])
  })

  it('says each step on a line, every line solid: the rider gets a code in the app, the request goes to the rentals service, the rider types the code at the dock and the dock sends its report', () => {
    const { diagram } = inside('p_rider')
    expect(lines(diagram)).toEqual([
      ['Rider', "Rider's app", 'Gets a code', 'e -> w'],
      ["Rider's app", 'Gateway', 'Asks for a bike', 'e -> w'],
      ['Gateway', 'Rentals', 'Passes on each request', 'e -> w'],
      ['Rider', 'Dock', 'Types the code', 'n -> w'],
      ['Dock', 'Gateway', 'Sends each report', 'e -> n'],
    ])
    expect(new Set(Object.values(diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it('has a data flow that starts at the rider alone, passes the app, the dock and the gateway and ends at the rentals service, and none of its shapes opens or says more', () => {
    const { drawing, diagram } = inside('p_rider')
    const flow = flowShape({ ...drawing, ...diagram })
    expect([flow.sources.map(called), flow.sinks.map(called), flow.reachable.size]).toEqual([['Rider'], ['Rentals'], 5])
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 5 }, () => [undefined, '']))
  })
})
