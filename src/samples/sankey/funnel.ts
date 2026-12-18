import type { ArchDocument } from '../../model/types'
import { startDiagram } from '../builder'
import { explain } from '../explain'
import type { Explained } from '../explain'
import { background, layerTint } from '../palette'
import { withConnector, withSankeyOf } from './kit'

/**
 * "A shop's funnel, from visit to order": a Sankey that does not add up, on purpose. Of the visits that look
 * at a product only some go on to a basket, fewer to the checkout and fewer still to an order: at every bar
 * between the first and the last, what comes in is more than what goes on, and the bar is as tall as what
 * comes in.
 *
 * A shape that is no bar feeds it: the newsletter stands outside the Sankey and a plain connector joins it to
 * the first bar, as any shape of a drawing can be joined to a bar. The newsletter goes out on a schedule and so
 * starts the work of the drawing; its connector runs level into the bar, north of the words beside the bar.
 */

/** A week in rows of from, to and amount: a table made up for this example. */
export const FUNNEL_TABLE = `From, To, Amount
Visits, Products, 12000
Products, Baskets, 3000
Baskets, Checkout, 1500
Checkout, Orders, 900`

/** Five columns in this length: with the newsletter beside it the drawing opens large enough for the amount beside each bar. */
const ALONG = 560

/** The middle of the Sankey, and of the newsletter west of it, north of the middle of its first bar. */
const AT = { sankey: [120, 0], newsletter: [-360, -140] } as const

const EXPLAINED: readonly Explained[] = [
  {
    shapes: ['products'],
    says: [
      'Every visit that looks at a product comes in here, and only the visits that put something in a basket go on. So what comes in is more than what goes on: the bar is as tall as what comes in, and the band that leaves it is far narrower than the bar.',
      'A funnel is a Sankey that does not add up, on purpose: what is missing after each bar is who left there.',
    ],
  },
  {
    shapes: ['newsletter'],
    links: ['newsletter_to_visits'],
    says: ['A shape outside the Sankey. The newsletter is no bar and its connector is no band, so it carries no amount: any shape of a drawing can be joined to a bar like this.'],
  },
]

/** A week of a shop: how many visits become an order, with the newsletter that sends the visits. */
export function shopFunnel(theme?: string): ArchDocument {
  const d = startDiagram("A shop's funnel, from visit to order", { background: background('blueprint'), shapeTheme: theme })
  d.layer('week', { name: 'The week', color: layerTint('green') })
  d.shape('week', 'newsletter', { concept: 'schedule', label: 'Newsletter', at: AT.newsletter })
  const funnel = withSankeyOf(d.build(), { table: FUNNEL_TABLE, layer: 'week', middle: AT.sankey, along: ALONG })
  const visits = funnel.nodes.n_visits
  // Where on the west side of the first bar the connector arrives, -1 to 1: as far north of its middle as the newsletter stands.
  const level = (AT.newsletter[1] - visits.position.z) / (visits.size.depth / 2)
  return explain(withConnector(funnel, 'newsletter', 'visits', { sourceSide: 'e', targetSide: 'w', targetOffset: level }), EXPLAINED)
}
