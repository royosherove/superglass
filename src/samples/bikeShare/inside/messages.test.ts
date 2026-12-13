import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, shapeThemes } from '../../../art/registry'
import { conceptById, conceptLook } from '../../../model/defaults'
import type { ConceptSpec } from '../../../model/defaults'
import { resolveNodeFactory } from '../../../model/factory'
import type { DiagramContent, NodeItem } from '../../../model/types'
import { flowShape } from '../../quality'
import { CAST } from '../cast'
import { MESSAGE_SHAPE } from './messages'
import { boxes, called, container, inside, lines, said, THEMES } from './messagesAndTables.testkit'

/** The shape of a message as the catalogue has it. */
const shape = () => conceptById(MESSAGE_SHAPE) as ConceptSpec
/** The messages of a diagram: its shapes that are drawn as the shape of a message. */
const messages = (diagram: DiagramContent): NodeItem[] => Object.values(diagram.nodes).filter((node) => node.concept === MESSAGE_SHAPE)

describe('the messages on the queue of the bike share', () => {
  it('opens from the queue "Dock events" under the name "Messages on Dock events", on one layer, and the queue says so at the end of its explanation', () => {
    const { drawing, diagram } = inside('m_dock_events')
    const queue = container(drawing, 'Dock events')
    expect(queue.explodesTo).toBe('g_m_dock_events')
    expect(diagram.name).toBe('Messages on Dock events')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Messages'])
    expect(said(drawing, queue)).toBe(`${CAST.dock_events.says} Open it to see its messages.`)
  })

  it('draws the gateway that writes west of the three messages and the rentals service that reads them east, each message as the shape of a message and each container worded as the cast has it', () => {
    const { diagram } = inside('m_dock_events')
    expect(boxes(diagram)).toEqual([
      ['Gateway / [Container: Go]', 'gateway', [-400, 0]],
      ['Bike taken / [Message]', MESSAGE_SHAPE, [0, -240]],
      ['Bike returned / [Message]', MESSAGE_SHAPE, [0, 0]],
      ['Dock fault / [Message]', MESSAGE_SHAPE, [0, 240]],
      ['Rentals / [Container: Java]', 'service', [400, 0]],
    ])
    const [gateway, , , , rentals] = Object.values(diagram.nodes)
    expect([gateway.label, rentals.label]).toEqual([CAST.gateway.label, CAST.rentals.label])
  })

  it('names for a message the shape "Event or queue message" of the pack "Triggers", which the app has: no plain shape and no zone, and a picture in every icon set that has pictures', () => {
    const drawn = shape()
    expect([drawn?.name, drawn?.group, drawn?.plain ?? false, drawn?.kind === 'zone']).toEqual(['Event or queue message', 'Triggers', false, false])
    const sets = shapeThemes().map((set) => set.id).filter((set) => set !== CLASSIC_THEME)
    expect(sets.length).toBeGreaterThan(1)
    expect(sets.map((set) => [conceptLook(drawn, set).kind, conceptLook(drawn, set).art])).toEqual(sets.map((set) => ['art', `${set}/${MESSAGE_SHAPE}`]))
  })

  it.each(THEMES)('draws each message as the %s theme draws the shape of a message: its picture or its basic shape, its size and its colours', (theme) => {
    const look = conceptLook(shape(), theme)
    const drawn = messages(inside('m_dock_events', theme).diagram)
    expect(drawn.map(called)).toEqual(['Bike taken', 'Bike returned', 'Dock fault'])
    for (const node of drawn) expect([node.kind, node.art, node.size, node.style], node.label).toEqual([look.kind, look.art, look.size, look.style])
  })

  it('reads each message as a shape that passes on the work it is given, where the drawing is run as a factory: none starts work and none is left out of a run', () => {
    const { diagram } = inside('m_dock_events')
    expect(messages(diagram).map((node) => resolveNodeFactory(diagram, node).role)).toEqual(['work', 'work', 'work'])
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
