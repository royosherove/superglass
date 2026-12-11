import type { ContentBuilder } from '../../builder'
import { layerTint } from '../../palette'
import { boxed } from '../cast'
import { uses } from '../insides'

/**
 * The components of the gateway in one column, north to south in the order a request passes them: the check of
 * who is asking, the limit on how often, the router, and the writer that puts what a dock reports on the queue.
 * Every line runs straight south to the next. A column and not a row, because five calls come in and go out by
 * the west and the east of the gateway: the app names each of them beside the open diagram, and a row between
 * those names would be shown too small to read.
 */
export function addGatewayComponents(d: ContentBuilder): void {
  d.layer('components', { name: 'Components', color: layerTint('blue') })
  d.shape('components', 'sign_in_check', { concept: 'c4-component', label: boxed('Authentication', 'Component', 'middleware'), at: [0, -240] })
  d.shape('components', 'request_limit', { concept: 'c4-component', label: boxed('Rate limiter', 'Component', 'middleware'), at: [0, -80] })
  d.shape('components', 'router', { concept: 'c4-component', label: boxed('Router', 'Component', 'proxy'), at: [0, 80] })
  d.shape('components', 'report_writer', { concept: 'c4-component', label: boxed('Report writer', 'Component', 'publisher'), at: [0, 240] })

  d.link('sign_in_check', 'request_limit', { ...uses, label: 'Passes known callers', from: 's', to: 'n' })
  d.link('request_limit', 'router', { ...uses, label: 'Passes each request', from: 's', to: 'n' })
  d.link('router', 'report_writer', { ...uses, label: 'Hands over reports', from: 's', to: 'n' })
}
