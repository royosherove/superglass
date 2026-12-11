import type { ContentBuilder } from '../../builder'
import { layerTint } from '../../palette'
import { boxed } from '../cast'
import { uses } from '../insides'

/**
 * The components of the payments service in one row: the two that the rentals service asks, the client that
 * speaks to the payment provider, and the one that hands the receipt back. The line from the first goes round
 * the second by the north: where the drawing is seen small the app writes the name of each component under it,
 * and no line runs there.
 */
export function addPaymentsComponents(d: ContentBuilder): void {
  d.layer('components', { name: 'Components', color: layerTint('blue') })
  d.shape('components', 'charges', { concept: 'c4-component', label: boxed('Charges', 'Component', 'controller'), at: [-540, 0] })
  d.shape('components', 'refunds', { concept: 'c4-component', label: boxed('Refunds', 'Component', 'controller'), at: [-180, 0] })
  d.shape('components', 'provider_client', { concept: 'c4-component', label: boxed('Provider client', 'Component', 'client'), at: [180, 0] })
  d.shape('components', 'receipts', { concept: 'c4-component', label: boxed('Receipts', 'Component', 'service'), at: [540, 0] })

  d.link('charges', 'provider_client', { ...uses, label: 'Sends each charge', from: 'n', to: 'n', via: [[-540, -150], [180, -150]] })
  d.link('refunds', 'provider_client', { ...uses, label: 'Sends each refund', from: 'e', to: 'w' })
  d.link('provider_client', 'receipts', { ...uses, label: 'Reports each answer', from: 'e', to: 'w' })
}
