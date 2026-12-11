import { describe, expect, it } from 'vitest'
import { flowShape } from '../../quality'
import { CAST } from '../cast'
import { boxes, called, container, inside, lines, said } from './messagesAndTables.testkit'

describe('the messages on the queue of the bike share', () => {
  it('opens from the queue "Dock events" under the name "Messages on Dock events", on one layer, and the queue says so at the end of its explanation', () => {
    const { drawing, diagram } = inside('m_dock_events')
    const queue = container(drawing, 'Dock events')
    expect(queue.explodesTo).toBe('g_m_dock_events')
    expect(diagram.name).toBe('Messages on Dock events')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Messages'])
    expect(said(drawing, queue)).toBe(`${CAST.dock_events.says} Open it to see its messages.`)
  })

  it('draws the gateway that writes west of the three messages and the rentals service that reads them east, each container worded as the cast has it', () => {
    const { diagram } = inside('m_dock_events')
    expect(boxes(diagram)).toEqual([
      ['Gateway / [Container: Go]', 'c4-container', [-400, 0]],
      ['Bike taken / [Message]', 'no concept', [0, -240]],
      ['Bike returned / [Message]', 'no concept', [0, 0]],
      ['Dock fault / [Message]', 'no concept', [0, 240]],
      ['Rentals / [Container: Java]', 'c4-container', [400, 0]],
    ])
    const [gateway, , , , rentals] = Object.values(diagram.nodes)
    expect([gateway.label, rentals.label]).toEqual([CAST.gateway.label, CAST.rentals.label])
  })

  it('says on a line from the gateway which report it publishes, and on a line to the rentals service what the message does there, every line solid, from an east side to a west side', () => {
    expect(lines(inside('m_dock_events').diagram)).toEqual([
      ['Gateway', 'Bike taken', 'Publishes each pickup', 'e -> w'],
      ['Gateway', 'Bike returned', 'Publishes each return', 'e -> w'],
      ['Gateway', 'Dock fault', 'Publishes each fault', 'e -> w'],
      ['Bike taken', 'Rentals', 'Starts the clock', 'e -> w'],
      ['Bike returned', 'Rentals', 'Ends a ride', 'e -> w'],
      ['Dock fault', 'Rentals', 'Marks a broken dock', 'e -> w'],
    ])
    expect(new Set(Object.values(inside('m_dock_events').diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it('has a data flow that starts at the gateway, passes every message and ends at the rentals service, and none of its shapes opens or says more', () => {
    const { drawing, diagram } = inside('m_dock_events')
    const flow = flowShape({ ...drawing, ...diagram })
    expect([flow.sources.map(called), flow.sinks.map(called), flow.reachable.size]).toEqual([['Gateway'], ['Rentals'], 5])
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 5 }, () => [undefined, '']))
  })
})
