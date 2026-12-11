import type { ContentBuilder } from '../../builder'
import { layerTint } from '../../palette'
import { CAST } from '../cast'
import { uses } from '../insides'
import { whiteBox } from './whiteBox'

/** West to east (x): the gateway, the lane where its lines turn, the messages, the lane where theirs turn, the rentals service. */
const X = { writes: -400, west: -260, messages: 0, east: 260, reads: 400 } as const
/** North to south (z): one row a message, far enough apart for the name that the app writes under a shape where the drawing is seen small. */
const Z = { taken: -240, returned: 0, fault: 240 } as const

/**
 * The messages on the queue "Dock events": the gateway, which writes them, west of them, the three messages in
 * a column, and the rentals service, which reads them, east of them. A line from the gateway says which report
 * it publishes, and a line to the rentals service what the message does there. The lines of the middle row
 * are straight. Each of the others leaves or meets its container beside the straight one and turns in a lane
 * of its own: its one written bend is on the row of its message.
 */
export function addMessages(d: ContentBuilder): void {
  d.layer('messages', { name: 'Messages', color: layerTint('blue') })
  d.shape('messages', 'gateway', { concept: CAST.gateway.concept, label: CAST.gateway.label, at: [X.writes, Z.returned] })
  d.shape('messages', 'bike_taken', whiteBox('Bike taken', 'Message', [X.messages, Z.taken]))
  d.shape('messages', 'bike_returned', whiteBox('Bike returned', 'Message', [X.messages, Z.returned]))
  d.shape('messages', 'dock_fault', whiteBox('Dock fault', 'Message', [X.messages, Z.fault]))
  d.shape('messages', 'rentals', { concept: CAST.rentals.concept, label: CAST.rentals.label, at: [X.reads, Z.returned] })

  d.link('gateway', 'bike_taken', { ...uses, label: 'Publishes each pickup', from: 'e', fromOffset: -0.6, to: 'w', via: [[X.west, Z.taken]] })
  d.link('gateway', 'bike_returned', { ...uses, label: 'Publishes each return', from: 'e', to: 'w' })
  d.link('gateway', 'dock_fault', { ...uses, label: 'Publishes each fault', from: 'e', fromOffset: 0.6, to: 'w', via: [[X.west, Z.fault]] })
  d.link('bike_taken', 'rentals', { ...uses, label: 'Starts the clock', from: 'e', to: 'w', toOffset: -0.6, via: [[X.east, Z.taken]] })
  d.link('bike_returned', 'rentals', { ...uses, label: 'Ends a ride', from: 'e', to: 'w' })
  d.link('dock_fault', 'rentals', { ...uses, label: 'Marks a broken dock', from: 'e', to: 'w', toOffset: 0.6, via: [[X.east, Z.fault]] })
}
