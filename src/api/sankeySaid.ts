/**
 * What the operations answer and refuse with where they make or change a Sankey or a band (`setSankey`,
 * `removeSankey`, `value` and `back` of `connect` and `updateConnector`, and `bow` of `updateConnector` in src/api/ops.ts): every sentence
 * in one place.
 *
 * A link is a stranger's text. A sentence here says a name, and a unit that is no sign of money, only as
 * `sayShape` says a label (cut, in quotes that it cannot close, a mark that is not seen written out by its
 * number), an id only of the plain alphabet of the
 * app's own ids, and of a link that is left out its place in the list and the reason that the reader of the
 * operations gave, which shows what was sent cut and in quotes.
 */
import { BY_HAND, hundredth } from '../geometry/sankeyLaid'
import { LEAST_STEP } from '../geometry/sankeySettle'
import { SANKEY_LIMITS, amountSaid, isMoneySign } from '../model/sankey'
import { sankeyStyleDrawn } from '../model/sankeyStyle'
import type { ID, NodeItem, Sankey, SankeyHand, Vec2 } from '../model/types'
import { quoted, sayShape } from './labelSaid'
import { byHandSaid, MOST_BARS_NOTED } from './sankeyRead'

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

/** What a sentence needs of a shape to name it. */
type Named = Pick<NodeItem, 'id' | 'label'>

/** `setSankey` laid links onto a Sankey that stands: what was added and how many amounts changed, each as a part of the sentence of the change. */
export function linksLaidSaid(laid: { bars: number; bands: number; changed: number }): string[] {
  const added = [...(laid.bars > 0 ? [counted(laid.bars, 'bar')] : []), ...(laid.bands > 0 ? [counted(laid.bands, 'band')] : [])]
  return [...(added.length > 0 ? [`${added.join(' and ')} added`] : []), ...(laid.changed > 0 ? [`${counted(laid.changed, 'amount')} changed`] : [])]
}

/** After what is said of bars that go: the `others` that go with them, the connectors at those bars that are no bands of the Sankey. Nothing where there is none. */
export const othersAtSaid = (bars: number, others: number): string => (others > 0 ? ` with ${counted(others, 'other connector')} at ${bars === 1 ? 'it' : 'them'}` : '')

/** `replace` took away the bands that no link names, the bars that were left without a band, and the `others`: the connectors at those bars that were no bands of the Sankey. */
export function unnamedRemovedSaid(gone: { bands: number; bars: number; others: number }): string[] {
  const what = [...(gone.bands > 0 ? [counted(gone.bands, 'band')] : []), ...(gone.bars > 0 ? [counted(gone.bars, 'bar')] : [])]
  if (what.length === 0) return []
  return [`${what.join(' and ')} removed${othersAtSaid(gone.bars, gone.others)}`]
}

/** What the record of a Sankey says now that it did not say before, each value as the record holds it. A unit is a stranger's text: said as `amountWith` says one. */
export function recordSaid(was: Sankey, now: Sankey): string[] {
  const said: string[] = []
  if (now.unit !== was.unit) said.push(now.unit === undefined ? 'no unit' : `unit ${isMoneySign(now.unit) ? now.unit : quoted(now.unit)}`)
  if (now.style !== was.style) said.push(`style ${now.style}`)
  if (now.theme !== was.theme) said.push(`theme ${now.theme}`)
  if (now.fall !== was.fall) said.push(`fall ${now.fall}`)
  if (now.at.x !== was.at.x || now.at.z !== was.at.z) said.push(`at (${now.at.x}, ${now.at.z})`)
  if (now.along !== was.along || now.across !== was.across) said.push(`size ${now.along} by ${now.across}`)
  return said
}

/** The bars that were given a column, and the bars that stand in the column of their flows again. */
export function columnsSaid(given: number, freed: number): string[] {
  return [...(given > 0 ? [`${counted(given, 'bar')} given a column`] : []), ...(freed > 0 ? [`${counted(freed, 'bar')} back in the column of ${freed === 1 ? 'its' : 'their'} flows`] : [])]
}

/** How many bars stand elsewhere in their column: after a search of every column, or in the one column whose bars an order named. */
export function orderSaid(moved: number, column: number | undefined): string[] {
  if (moved === 0) return []
  const stand = `${counted(moved, 'bar')} ${moved === 1 ? 'stands' : 'stand'} elsewhere`
  return [column === undefined ? `order tidied, ${stand}` : `${stand} in column ${column}`]
}

/** The bars of which `setSankey` laid what its "hand" says, and the bars that it put back where the Sankey lays them. */
export function handLaidSaid(set: number, back: number): string[] {
  return [...(set > 0 ? [`${counted(set, 'bar')} set by hand`] : []), ...(back > 0 ? [`${counted(back, 'bar')} put back`] : [])]
}

/** The bars by hand that another column or another order moved: each stands where the Sankey lays it. */
export function placesGivenUpSaid(bars: number): string[] {
  return bars > 0 ? [`${counted(bars, 'bar')} by hand laid again`] : []
}

/** The bars whose place by hand the layout does not follow: the entry of each stays in the record. */
export function notFollowedSaid(bars: readonly Named[]): string[] {
  if (bars.length === 0) return []
  const more = bars.length - MOST_BARS_NOTED
  const names = `${bars.slice(0, MOST_BARS_NOTED).map(sayShape).join(', ')}${more > 0 ? ` and ${more} more` : ''}`
  return [`Set by hand and not followed now: ${names}. A bar stays ${BY_HAND.clear} clear of a bar that it feeds and of one that feeds it.`]
}

/** A theme replaced colours that were set by hand on bars: how many, said where the app says it after the same colours are chosen there. */
export function setByHandReplacedSaid(own: number): string[] {
  return own > 0 ? [`${counted(own, 'colour')} set by hand ${own === 1 ? 'was' : 'were'} replaced.`] : []
}

/**
 * What an operation says beside the change where the record now holds a style that this build does not draw
 * yet: it is drawn as another, and the word is kept. `was`: the record before, where the Sankey stood.
 */
export function wordsKeptSaid(was: Sankey | undefined, now: Sankey): string[] {
  const drawn = sankeyStyleDrawn(now.style)
  return now.style !== undefined && now.style !== was?.style && drawn !== now.style ? [`This build draws the style "${now.style}" as "${drawn}"; the word is kept.`] : []
}

/** `setSankey` changed a Sankey that stands: the `parts` of what changed, or that nothing did; `linksAlone` where the operation sent links and nothing else. */
export function sankeyChangedSaid(sankey: ID, parts: readonly string[], linksAlone: boolean): string {
  if (parts.length > 0) return `Changed the Sankey ${sankey}: ${parts.join(', ')}.`
  return `The Sankey ${sankey} is as it was: ${linksAlone ? 'every link says what its band carries' : 'it holds all of that already'}.`
}

/** How `sankeyChangedSaid` begins where something changed, and where nothing did. */
const CHANGED_HEAD = /^Changed the Sankey [\w.:-]+: /
const AS_IT_WAS_HEAD = /^The Sankey [\w.:-]+ is as it was: /
/** The clause of `unnamedRemovedSaid`, whole. A count has seven digits at the most: no drawing holds more. */
const UNNAMED_REMOVED = /^(?:(\d{1,7}) bands?)?(?: and )?(?:(\d{1,7}) bars?)? removed(?: with (\d{1,7}) other connectors? at (?:it|them))?$/
const COUNT = '\\d{1,7}'
const NUMBER = '-?\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?'
/**
 * Every other part of the sentence of a changed Sankey, whole, as `linksLaidSaid`, `recordSaid`, `columnsSaid`,
 * `backsOpenedSaid`, `orderSaid`, `handLaidSaid` and `placesGivenUpSaid` write them. A place and a tidied order are two parts each, and `unit ` is
 * where a unit in quotes begins.
 */
const OTHER_PART = new RegExp(
  `^(?:${[
    `(?:${COUNT} bars?(?: and ${COUNT} bands?)?|${COUNT} bands?) added`,
    `${COUNT} amounts? changed`,
    'no unit',
    'unit [^\\s",]{0,12}',
    'style [a-z]+',
    'theme [a-z]+',
    `fall ${NUMBER}`,
    `at \\(${NUMBER}`,
    `${NUMBER}\\)`,
    `size ${NUMBER} by ${NUMBER}`,
    `${COUNT} bars? given a column`,
    `${COUNT} bars? back in the column of (?:its|their) flows`,
    `${COUNT} bands? (?:goes|go) back no more`,
    'order tidied',
    `${COUNT} bars? stands? elsewhere(?: in column ${COUNT})?`,
    `${COUNT} bars? set by hand`,
    `${COUNT} bars? put back`,
    `${COUNT} bars? by hand laid again`,
  ].join('|')})$`,
)

/**
 * What the sentence of a `setSankey` on a Sankey that stands says that `replace` took away: the counts that
 * `unnamedRemovedSaid` was given, each nought where the sentence says no removal. Undefined for any other
 * sentence. A text that somebody else wrote stands in quotes after the counts: nothing from the first quote on is read.
 * The sentence is read as whole: an answer says it without its last full stop, so whoever hands one in knows that it ended.
 * Undefined too where a part of it is none that the makers of this file write: a sentence that was cut and joined to other text.
 */
export function removedBySankeySentence(sentence: string): { bands: number; bars: number; others: number } | undefined {
  const nothing = { bands: 0, bars: 0, others: 0 }
  if (AS_IT_WAS_HEAD.test(sentence)) return nothing
  const head = CHANGED_HEAD.exec(sentence)
  if (!head) return undefined
  const parts = sentence.slice(head[0].length).split('"')[0].split('. ')[0].replace(/\.$/, '').split(', ')
  const removed = parts.filter((part) => part.includes('removed'))
  if (!parts.every((part) => removed.includes(part) || OTHER_PART.test(part))) return undefined
  if (removed.length === 0) return nothing
  const counts = removed.length === 1 ? UNNAMED_REMOVED.exec(removed[0]) : null
  if (!counts || (counts[1] === undefined && counts[2] === undefined)) return undefined
  return { bands: Number(counts[1] ?? 0), bars: Number(counts[2] ?? 0), others: Number(counts[3] ?? 0) }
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

/** With `replace` a link cannot be taken: refused whole, since what no link names is removed. */
export const replaceNeedsEveryLink = (left: LinksLeftOut, of: number): string =>
  `"replace" leaves the Sankey with the links of the operation alone, and ${left.count} of ${counted(of, 'link')} cannot be laid: nothing was changed. ${leftOutSaid(left)}`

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

/** Beside `sankey` an operation sent nothing to lay. */
export const NOTHING_TO_LAY = 'beside "sankey" send "links", or what changes the Sankey: "unit", "style", "theme", "fall", "at", "size", "columns", "hand" or "order".'

/** Links sent of a Sankey of which bars are locked (`bars`: their ids as the answer lists them, `first` the first of `count`): none is laid, and the sentence names the operation that unlocks a bar. */
export function lockedBarsTakeNoLinks(sankey: ID, bars: string, first: ID, count: number): string {
  const unlock = `{ "op": "updateShape", "shape": ${JSON.stringify(first)}, "locked": false }`
  const has = count === 1 ? `a locked bar (${bars})` : `${count.toLocaleString('en')} locked bars (${bars})`
  return `the Sankey ${sankey} has ${has}: no link is laid onto it and nothing is changed. ${count === 1 ? `Unlock it first with ${unlock}.` : `Unlock each first, as ${unlock} unlocks the first.`}`
}

/** `id` beside `sankey`: an id is given to a new Sankey alone. */
export const keepsItsId = (sankey: ID): string => `"id" names a new Sankey, and the Sankey ${sankey} keeps its id: leave "id" out, or leave "sankey" out to make a new one.`

/** A field that changes a Sankey that stands, sent of a new one. */
export const onlyBesideSankey = (field: string): string => `"${field}" changes a Sankey that stands: name that Sankey in "sankey", or leave "${field}" out of a new one.`

/** `replace` without links. */
export const REPLACE_NEEDS_LINKS = '"replace" needs "links": the Sankey is then left with those links alone.'

/** The record cannot hold what an operation laid on it, each value within its own bound. */
export const RECORD_NOT_LAID = 'the Sankey cannot hold that.'

const LAST_COLUMN = SANKEY_LIMITS.columns - 1

/** `columns` is no object. Nothing of what was sent is shown. */
export const NO_COLUMNS = `"columns" must be an object like { "Rent": 2 }: a bar of this Sankey by its id or its label, and its column from 0 to ${LAST_COLUMN} or null. Null for all gives every bar back to its flows.`

/** A column that is none. `bar` and `column` are what was sent, as `show` says them. */
export const noColumn = (bar: string, column: string): string => `"columns" gives ${bar} ${column}: a column is a whole number from 0 to ${LAST_COLUMN}, or null for the column of its flows.`

/** What "hand" takes of one bar, with the bounds that the reader of a file holds. */
const A_PLACE_BY_HAND = `how far the bar stands from where the Sankey lays it, along the flow ("x") and across it ("z"), each from -${SANKEY_LIMITS.hand} to ${SANKEY_LIMITS.hand}, and its "height" from ${SANKEY_LIMITS.handHeightLeast} to ${SANKEY_LIMITS.handHeightMost}, each left out where the Sankey says it; or null, which puts the bar back`

/** `hand` is no object of bars. */
export const NO_HAND = `"hand" must be an object like { "Rent": { "x": 90, "z": 70, "height": 60 } }: a bar of this Sankey by its id or its label, and ${A_PLACE_BY_HAND}. Null for all puts every bar back.`

/** `hand` says of a bar what the record cannot keep. `bar` and `entry` are what was sent, as `show` says it. */
export const noPlaceByHand = (bar: string, entry: string): string => `"hand" gives ${bar} ${entry}: it takes ${A_PLACE_BY_HAND}.`

/**
 * Where a bar stands by hand, after the words that say that it does: what the record says of it. A bar that was
 * put exactly on its place in the even stack says the least step across the flow so that it stays there
 * (`leftByHand` of ../geometry/sankeySettle.ts): the answer names that place and not the step.
 */
function whereByHand({ x, z, height }: SankeyHand): string {
  if (x !== undefined || z !== LEAST_STEP) return `: ${byHandSaid({ x, z, height })}`
  return `, on its place in the even stack${height === undefined ? '' : `, ${byHandSaid({ height })}`}`
}

/** What `updateShape` leaves of a bar of a Sankey: by hand what the record now says of it, and the place that was asked where the bar is not held there. */
export function barHeldSaid(bar: Named, sankey: ID, held: { hand?: SankeyHand; byHandNow: boolean; notAt?: Vec2 }): string[] {
  const { hand, byHandNow, notAt } = held
  const stands = hand ? `by hand${byHandNow ? ' now' : ' as before'}${whereByHand(hand)}` : 'where the Sankey lays it'
  if (notAt) return [`${sayShape(bar)}, a bar of the Sankey ${sankey}, is not held at (${notAt.x}, ${notAt.z}): it stands ${stands}.`]
  return byHandNow ? [`${sayShape(bar)}, a bar of the Sankey ${sankey}, stands ${stands}.`] : []
}

/** `updateShape` made several bars as tall as it says. */
export const barsTallSaid = (bars: number, height: number): string => `${counted(bars, 'bar')} of a Sankey ${bars === 1 ? 'is' : 'are'} ${height} tall by hand now.`

/** What `updateShape` said of bars and their Sankey lays: each goes back when the batch ends. `what`: "width", "depth", "turn", "lift", "height". */
export function barsGoBackSaid(bars: number, what: readonly string[]): string[] {
  if (bars === 0 || what.length === 0) return []
  const listed = what.length === 1 ? `The ${what[0]}` : `The ${what.slice(0, -1).join(', the ')} and the ${what[what.length - 1]}`
  const tall = what.includes('height') ? ` A height by hand is ${SANKEY_LIMITS.handHeightLeast} to ${SANKEY_LIMITS.handHeightMost}.` : ''
  return [`${listed} of ${bars === 1 ? 'a bar' : `${bars} bars`} of a Sankey ${what.length === 1 ? 'goes' : 'go'} back: ${bars === 1 ? 'its' : 'their'} Sankey lays ${what.length === 1 ? 'it' : 'them'}.${tall}`]
}

/** Every bar of a Sankey was put one same step away: the Sankey is carried, as when a person drags all its bars. */
export const sankeyCarriedSaid = (sankey: ID): string => `Every bar of the Sankey ${sankey} stands one same step away now: the Sankey is carried there, and no bar is placed by hand.`

/** `updateShape` put a bar where the batch then left its whole Sankey carried: said of that bar as the batch ends, in place of what the operation said of it alone. */
export const barCarriedSaid = (bar: Named & { position: Vec2 }, sankey: ID): string =>
  `${sayShape(bar)}, a bar of the Sankey ${sankey}, stands at (${bar.position.x}, ${bar.position.z}): every bar of that Sankey was put one same step away, so the Sankey is carried there and this batch places no bar of it by hand.`

/** What follows where another operation of the batch places a bar of a Sankey that the batch carried: the answer then says nothing of how the batch leaves it. */
const PLACED_TOO = 'Another operation of this batch places a bar of that Sankey by hand, and says so.'

/** `updateShape` put a bar where its whole Sankey was then carried, in a batch that places a bar of that Sankey by hand otherwise too. */
export const barWentCarriedSaid = (bar: Named, sankey: ID): string => `${sayShape(bar)}, a bar of the Sankey ${sankey}, was put one same step away with every other bar of it, so the Sankey was carried there. ${PLACED_TOO}`

/** `updateShape` put the last bar of a Sankey one same step away, in a batch that places a bar of that Sankey by hand otherwise too. */
export const sankeyWentCarriedSaid = (sankey: ID): string => `Every bar of the Sankey ${sankey} was put one same step away, so the Sankey was carried there. ${PLACED_TOO}`

/** `columns` or `order` names what is no bar of the Sankey. `shown` is what was sent, as `show` says it. */
export const noBarCalled = (path: string, shown: string, sankey: ID): string => `"${path}" ${shown} is no bar of the Sankey ${sankey}.`

/** `columns` or `order` names one bar twice: its id. */
export const barNamedTwice = (field: string, bar: ID): string => `"${field}" names the bar ${bar} twice.`

/** `order` is neither the word nor a list of names. Nothing of what was sent is shown. */
export const NO_ORDER = '"order" must be "tidy", or a list of bars of one column from the top, each by its id or its label.'

/** `order` names more bars than the Sankey has. */
export const orderNamesTooMany = (count: number, sankey: ID, bars: number): string => `"order" names ${counted(count, 'bar')}, and the Sankey ${sankey} has ${bars}.`

/** `order` names bars of two columns: one bar of each, by its id. */
export function orderOfSeveralColumns(one: { bar: ID; column: number }, other: { bar: ID; column: number }): string {
  return `"order" names bars of several columns (${one.bar} stands in column ${one.column}, ${other.bar} in column ${other.column}): name bars of one column, from the top.`
}

/** Why a connector with an amount is no band: both its ends are one shape, neither end is a bar, one end is no bar of the Sankey of the other, or its ends are bars of two Sankeys. */
export type NoBand =
  | { is: 'itself'; shape: Named }
  | { is: 'neither'; from: Named; to: Named }
  | { is: 'outside'; shape: Named; sankey: ID }
  | { is: 'two'; from: Named; to: Named; of: readonly [ID, ID] }

function noBandSaid(why: NoBand): string {
  if (why.is === 'itself') return `both ends are ${sayShape(why.shape)}`
  if (why.is === 'neither') return `neither ${sayShape(why.from)} nor ${sayShape(why.to)} is a bar of one`
  if (why.is === 'outside') return `${sayShape(why.shape)} is no bar of the Sankey ${why.sankey}`
  return `${sayShape(why.from)} is a bar of ${why.of[0]} and ${sayShape(why.to)} of ${why.of[1]}`
}

/** `value` on a connector that does not join two bars of one Sankey, with the way to add a bar. */
export const valueNeedsBars = (why: NoBand): string =>
  `"value" makes a band, and a band joins two bars of one Sankey: ${noBandSaid(why)}. To add a bar, send { "op": "setSankey", "sankey": …, "links": [${A_LINK}] }.`

/** The Sankey holds as many bands as a Sankey holds. */
export const bandsFull = (sankey: ID): string => `the Sankey ${sankey} holds ${SANKEY_LIMITS.bands} bands, which is the most: no connector more can be a band of it.`

/** `back` on a new connector that carries no amount. */
export const BACK_NEEDS_VALUE = '"back" marks a band of a Sankey: send "value" with it.'

/** `back` on a connector that is no band. */
export const backNeedsBand = (connector: ID): string => `"back" marks a band of a Sankey, and ${connector} is none: send "value" with it.`

/** `bow` that would bend a connector that is no band once the operation is done. */
export const bowNeedsBand = (connector: ID): string => `"bow" bends a band of a Sankey, and ${connector} is none: leave "bow" out, or make it a band with "value".`

/** `back` on a band that closes no ring: the bar that it leaves and the bar that it reaches. */
export const closesNoRing = (from: Named, to: Named): string => `"back" marks the band that goes back in a ring, and this one closes none: no band leads from ${sayShape(to)} back to ${sayShape(from)}.`

/** `connect` made a band: the second sentence of its answer. */
export function bandMadeSaid(sankey: Sankey, amount: number, back: boolean): string {
  const carries = `carries ${amountWith(amount, sankey.unit)}`
  return back ? `It is a band of the Sankey ${sankey.id}, ${carries} and goes back.` : `It is a band of the Sankey ${sankey.id} and ${carries}.`
}

/** `updateConnector` gave a band another amount. */
export const bandCarriesSaid = (connector: ID, sankey: Sankey, now: number, was: number): string => `The band ${connector} carries ${amountWith(now, sankey.unit)} now, not ${amountWith(was, sankey.unit)}.`

/** `updateConnector` made a connector between two bars a band. */
export const connectorIsBandSaid = (connector: ID, sankey: Sankey, amount: number): string => `The connector ${connector} is a band of the Sankey ${sankey.id} now and carries ${amountWith(amount, sankey.unit)}.`

/** `updateConnector` made a band a plain connector: what it carried, and how many bands the Sankey keeps; with none it goes when the batch ends. */
export function bandIsPlainSaid(connector: ID, sankey: Sankey, amount: number, left: number): string {
  const keeps = left > 0 ? `keeps ${counted(left, 'band')}` : 'has no band left and is gone'
  return `The connector ${connector} is a plain connector now: it carried ${amountWith(amount, sankey.unit)} for the Sankey ${sankey.id}, which ${keeps}.`
}

/** Bands of a Sankey that went back and close no ring any more, since `replace` took a band of their ring away: a part of what changed. */
export function backsOpenedSaid(bands: number): string[] {
  return bands > 0 ? [`${counted(bands, 'band')} ${bands === 1 ? 'goes' : 'go'} back no more`] : []
}

/** Columns that a Sankey kept for shapes that are no bars of it any more, since their last band is a plain connector now. */
export function columnsLetGoSaid(sankey: ID, columns: number): string[] {
  return columns > 0 ? [`The Sankey ${sankey} keeps no column for ${counted(columns, 'shape')} that ${columns === 1 ? 'is no bar' : 'are no bars'} of it any more.`] : []
}

/** `updateConnector` marked a band as the one that goes back, or took the mark off. */
export const goesBackSaid = (connector: ID, back: boolean): string => `The band ${connector} goes back ${back ? 'now' : 'no more'}.`

/** `updateConnector` bent a band, or gave it another bend: each bend as the outline writes it, to a hundredth, and what it was where that is written otherwise. */
export function bandBendsSaid(connector: ID, now: number, was: number | undefined): string {
  const [bends, bent] = [hundredth(now), was === undefined ? undefined : hundredth(was)]
  return `The band ${connector} bends ${bends} now${bent === undefined || bent === bends ? '' : `, not ${bent}`}.`
}

/** `updateConnector` took the bend off a band: what it was. */
export const bandStraightSaid = (connector: ID, was: number): string => `The band ${connector} is straight again: its bend of ${hundredth(was)} is taken off.`

/** `updateConnector` took off a bend that a connector still said which no Sankey draws: what it was. */
export const bendOffConnectorSaid = (connector: ID, was: number): string => `Took the bend of ${hundredth(was)} off the connector ${connector}: no Sankey draws this connector, so the bend was not drawn.`
