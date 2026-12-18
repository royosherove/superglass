/**
 * What the two operations of a Sankey answer and refuse with (`setSankey`, `removeSankey` of src/api/ops.ts):
 * every sentence in one place.
 *
 * A link is a stranger's text. A sentence here says a name, and a unit that is no sign of money, only as
 * `sayShape` says a label (cut, in quotes that it cannot close, a mark that is not seen written out by its
 * number), an id only of the plain alphabet of the
 * app's own ids, and of a link that is left out its place in the list and the reason that the reader of the
 * operations gave, which shows what was sent cut and in quotes.
 */
import { SANKEY_LIMITS, amountSaid, isMoneySign } from '../model/sankey'
import type { ID, NodeItem, Sankey } from '../model/types'
import { quoted, sayShape } from './labelSaid'

/** How many links that were left out a warning names; of the rest it says the count. */
export const MOST_LINKS_SAID = 5

/** How many Sankeys of a diagram a refusal lists; of the rest it says the count. */
const MOST_SANKEYS_SAID = 8

const counted = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`

/** A link as an example shows one. */
const A_LINK = '{ "from": …, "to": …, "value": … }'

/** The links that were left out: how many, and of the first few the reason, which names the place of the link in the list. */
export interface LinksLeftOut {
  count: number
  said: string[]
}

/** The bar that the second sentence of a new Sankey is about, with what comes into it and what leaves it. */
export interface BarSaid {
  bar: Pick<NodeItem, 'id' | 'label'>
  in: number
  out: number
}

/**
 * An amount with the unit of its Sankey. The unit is a stranger's text too: one sign of money stands before the
 * number, as a person reads an amount; any other unit follows it as `quoted` says a name.
 */
function amountWith(amount: number, unit: string | undefined): string {
  return unit === undefined || isMoneySign(unit) ? amountSaid(amount, unit) : `${amountSaid(amount)} ${quoted(unit)}`
}

/** What a bar takes in and sends on, with the unit of its Sankey: of a bar at the start or at the end of the flow the one amount. */
function throughSaid({ bar, in: taken, out: sent }: BarSaid, unit: string | undefined): string {
  const parts = [...(taken > 0 || sent === 0 ? [`takes in ${amountWith(taken, unit)}`] : []), ...(sent > 0 ? [`sends on ${amountWith(sent, unit)}`] : [])]
  return `${sayShape(bar)} ${parts.join(' and ')}.`
}

/** `setSankey` made one: its id, how much it holds, and the bar through which the most flows. */
export function sankeyMadeSaid(sankey: Sankey, held: { bars: number; bands: number; columns: number }, most: BarSaid | undefined): string {
  const first = `Made the Sankey ${sankey.id}: ${counted(held.bars, 'bar')}, ${counted(held.bands, 'band')}, ${counted(held.columns, 'column')}.`
  return most ? `${first} ${throughSaid(most, sankey.unit)}` : first
}

/** `setSankey` laid links onto one: what was added and how many amounts changed, or that nothing did. */
export function sankeyLinksLaid(sankey: ID, laid: { bars: number; bands: number; changed: number }): string {
  const added = [...(laid.bars > 0 ? [counted(laid.bars, 'bar')] : []), ...(laid.bands > 0 ? [counted(laid.bands, 'band')] : [])]
  const parts = [...(added.length > 0 ? [`${added.join(' and ')} added`] : []), ...(laid.changed > 0 ? [`${counted(laid.changed, 'amount')} changed`] : [])]
  return parts.length > 0 ? `Changed the Sankey ${sankey}: ${parts.join(', ')}.` : `The Sankey ${sankey} is as it was: every link says what its band carries.`
}

/** `removeSankey` that keeps the bars. */
export const sankeyRemovedBarsKept = (sankey: ID, bars: number, bands: number): string =>
  `Removed the Sankey ${sankey}: its ${counted(bars, 'bar')} stay as shapes and its ${counted(bands, 'band')} as plain connectors.`

/** `removeSankey` with its bars: `others` is how many connectors that were no bands of it went with the bars. */
export function sankeyRemoved(sankey: ID, bars: number, bands: number, others: number): string {
  const own = `Removed the Sankey ${sankey} with its ${counted(bars, 'bar')} and ${counted(bands, 'band')}`
  return others > 0 ? `${own}, and ${counted(others, 'other connector')} at its bars.` : `${own}.`
}

/** `sankey` is no text that could name one. `shown` is what was sent, as `show` says it. */
export const noSankeyRef = (field: string, shown: string): string => `"${field}" must be the id of a Sankey, or the id or the label of one of its bars, not ${shown}.`

/** `sankey` names no Sankey of the diagram: the Sankeys that are there, each with how many bars it has. */
export function noSankeyCalled(field: string, shown: string, where: string, there: readonly ID[], bars: (sankey: ID) => number): string {
  const first = `"${field}" ${shown} is not the id of a Sankey in ${where}, nor a bar or a band of one.`
  if (there.length === 0) return `${first} There is no Sankey in ${where}: make one with { "op": "setSankey", "links": [${A_LINK}] }.`
  const listed = there.slice(0, MOST_SANKEYS_SAID).map((sankey) => `${sankey} (${counted(bars(sankey), 'bar')})`)
  const more = there.length > listed.length ? ` and ${there.length - listed.length} more` : ''
  return `${first} Sankeys there: ${listed.join(', ')}${more}. Leave "sankey" out to make a new one.`
}

/** `links` is no list, or an empty one. */
export const noLinks = (shown: string): string => `"links" is required: a list of 1 to ${SANKEY_LIMITS.bands} links like { "from": "Salary", "to": "Budget", "value": 80 }, not ${shown}.`

/** More links than a Sankey holds bands: refused whole. */
export const tooManyLinks = (count: number): string => `"links" holds ${count} links; a Sankey takes ${SANKEY_LIMITS.bands} at the most.`

/** A link is no object. */
export const linkNoObject = (path: string, shown: string): string => `"${path}" must be ${A_LINK}, not ${shown}.`

/** A link says no amount. */
export const linkNoValue = (path: string): string => `"${path}" is required: the amount, a number from 0.`

/** Both ends of a link are one bar. */
export const linkToItself = (path: string): string => `"${path}" goes from a bar to itself: a band joins two bars.`

/** An end of a link is the name of several bars of the Sankey: their ids, of the plain alphabet of ids. */
export function linkFitsSeveral(path: string, shown: string, bars: readonly ID[]): string {
  const listed = bars.slice(0, MOST_SANKEYS_SAID).join(', ')
  return `"${path}" ${shown} is the name of ${bars.length} bars of this Sankey (${listed}${bars.length > MOST_SANKEYS_SAID ? '…' : ''}): use the id of one.`
}

/** The links that were left out, the first few by their reason and the rest by their count. */
function leftOutSaid(left: LinksLeftOut): string {
  return [...left.said, ...(left.count > left.said.length ? [`And ${left.count - left.said.length} more.`] : [])].join(' ')
}

/** Some links were left out and the rest was done: a warning of the batch. */
export const linksLeftOut = (left: LinksLeftOut, of: number): string => `left out ${left.count} of ${counted(of, 'link')}. ${leftOutSaid(left)}`

/** Every link was left out: refused whole. */
export const noLinkLaid = (left: LinksLeftOut): string => `none of the ${counted(left.count, 'link')} can be laid. ${leftOutSaid(left)}`

/** The links would leave the Sankey with more bands than it holds. */
export const TOO_MANY_BANDS = `with these links the Sankey would hold more than ${SANKEY_LIMITS.bands} bands. Send fewer links, or make a second Sankey.`

/** The diagram holds as many Sankeys as a diagram holds. */
export const diagramFull = (where: string): string => `${where} holds ${SANKEY_LIMITS.sankeys} Sankeys, which is the most: remove one with { "op": "removeSankey", "sankey": … } first.`

/** What a Sankey counts breaks its bound. Nothing of what was sent is shown. */
export const NO_UNIT = `"unit" must be one line of 1 to ${SANKEY_LIMITS.unit} characters that says what is counted, like "$" or "TWh".`

/** A size that says one of its two lengths. */
export const SIZE_NEEDS_BOTH = '"size" needs both "width" (along the flow) and "depth" (across it).'

/** The maker made no Sankey of links that the operation had read: the place of the link that it stopped at. */
export const linkNotTaken = (path: string): string => `"${path}" cannot be laid as a band.`

/** The maker made no Sankey, and no link is at fault. */
export const SANKEY_NOT_MADE = 'no Sankey can be made of these links.'
