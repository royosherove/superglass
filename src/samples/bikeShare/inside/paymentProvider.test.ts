import { describe, expect, it } from 'vitest'
import { flowShape } from '../../quality'
import { CAST } from '../cast'
import { boxes, called, inside, lines, said } from './messagesAndTables.testkit'
import { onContext } from './seenFromOutside.testkit'

describe('the payment provider of the bike share, seen from outside', () => {
  it('opens from the payment provider of the context under the name "The payment provider, seen from outside", on one layer, and the provider says so at the end of its explanation', () => {
    const { drawing, diagram } = inside('x_payments')
    const provider = onContext(drawing, 'Payment provider')
    expect(provider.explodesTo).toBe('g_x_payments')
    expect(diagram.name).toBe('The payment provider, seen from outside')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Seen from outside'])
    expect(said(drawing, provider)).toBe("A company outside the bike share that takes a rider's card on its own form and charges it for each ride. Open it to see the parts that the bike share uses.")
  })

  it("draws the rider's app and the payments service west of the frame, worded as the cast has them, and the four parts that they use in a column inside the frame", () => {
    const { diagram } = inside('x_payments')
    expect(boxes(diagram)).toEqual([
      ['Payment provider / [Software system]', 'c4-boundary', [320, 0]],
      ['Card form / [Container: hosted page]', 'c4-container', [320, -220]],
      ['Charges / [Container: REST API]', 'c4-container', [320, -60]],
      ['Refunds / [Container: REST API]', 'c4-container', [320, 100]],
      ['Callbacks / [Container: webhooks]', 'c4-container', [320, 260]],
      ["Rider's app / [Container: Flutter]", 'c4-container', [-340, -220]],
      ['Payments / [Container: Java]', 'c4-container', [-340, 100]],
    ])
    expect(Object.values(diagram.nodes).slice(-2).map((node) => node.label)).toEqual([CAST.riders_app.label, CAST.payments.label])
  })

  it('says on each line what the bike share does with a part, and on the line from the callbacks what comes back, every line solid, between an east side and a west side', () => {
    expect(lines(inside('x_payments').diagram)).toEqual([
      ["Rider's app", 'Card form', 'Shows the card form', 'e -> w'],
      ['Payments', 'Charges', 'Charges a ride', 'e -> w'],
      ['Payments', 'Refunds', 'Refunds a ride', 'e -> w'],
      ['Callbacks', 'Payments', 'Reports each outcome', 'w -> e'],
    ])
    expect(new Set(Object.values(inside('x_payments').diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it("has a data flow that starts at the rider's app and at the callbacks and ends at the card form, the charges and the refunds, and none of its shapes opens or says more", () => {
    const { drawing, diagram } = inside('x_payments')
    const flow = flowShape({ ...drawing, ...diagram })
    expect([flow.sources.map(called), flow.sinks.map(called), flow.reachable.size]).toEqual([['Callbacks', "Rider's app"], ['Card form', 'Charges', 'Refunds'], 6])
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 7 }, () => [undefined, '']))
  })
})
