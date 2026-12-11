import type { ContentBuilder } from '../../builder'
import { uses } from '../insides'
import { addOurs, addSeenFromOutside, X } from './seenFromOutside'

/**
 * What the bike share uses of the payment provider: the rider's app west of the frame on the row of the card
 * form, which it shows, and the payments service on the row of the refunds. The payments service asks for a
 * charge and for a refund, and the callbacks report to it how each ended. The two lines on one row are
 * straight. Each of the others meets the payments service beside the straight one and turns in the lane: its
 * one written bend is on the row of its part.
 */
export function addPaymentProvider(d: ContentBuilder): void {
  const [form, charges, refunds, callbacks] = addSeenFromOutside(d, 'Payment provider', [
    ['card_form', 'Card form', 'hosted page'],
    ['charges', 'Charges', 'REST API'],
    ['refunds', 'Refunds', 'REST API'],
    ['callbacks', 'Callbacks', 'webhooks'],
  ])
  addOurs(d, 'riders_app', form)
  addOurs(d, 'payments', refunds)

  d.link('riders_app', 'card_form', { ...uses, label: 'Shows the card form', from: 'e', to: 'w' })
  d.link('payments', 'charges', { ...uses, label: 'Charges a ride', from: 'e', fromOffset: -0.6, to: 'w', via: [[X.lane, charges]] })
  d.link('payments', 'refunds', { ...uses, label: 'Refunds a ride', from: 'e', to: 'w' })
  d.link('callbacks', 'payments', { ...uses, label: 'Reports each outcome', from: 'w', to: 'e', toOffset: 0.6, via: [[X.lane, callbacks]] })
}
