/**
 * What the outline, the check and the list of changes say of a Sankey (./outline.ts, ./check.ts, ./diff.ts):
 * one reading of a diagram, and every sentence in one place.
 *
 * A Sankey is read as it is laid (`sankeysLaid` of ../geometry/sankeyLaid.ts, which remembers a layout while it
 * is asked with the same tables), so that a column, a band that goes back and a bar with no room for its words
 * are here what they are in the picture.
 *
 * Every name and unit is a stranger's text. A bar is named as the reader that asks names a shape; a unit that
 * is no sign of money stands in quotes that it cannot close (`quoted`), an id that is not of the plain alphabet
 * as JSON writes it (`idToCopy`), and a word of a style or of colours that this build does not know in quotes.
 */
import { BY_HAND, hundredth, sankeysLaid } from '../geometry/sankeyLaid'
import type { SankeyLaid } from '../geometry/sankeyLaid'
import { amountSaid, barAmounts, isMoneySign, SANKEY_USUAL } from '../model/sankey'
import type { Band } from '../model/sankey'
import { isSankeyStyle, isSankeyTheme, SANKEY_PICTURE, sankeyStyleDrawn, sankeyThemeDrawn } from '../model/sankeyStyle'
import type { SankeyStyleWord, SankeyThemeWord } from '../model/sankeyStyle'
import type { DiagramContent, EdgeItem, ID, NodeItem, Sankey, SankeyHand } from '../model/types'
import { idToCopy } from './fields'
import { quoted } from './labelSaid'

/** The styles and the colours by the names that a person reads. */
const STYLE_NAMES: Record<SankeyStyleWord, string> = { ribbons: 'Ribbons', paper: 'Paper', outline: 'Outline', labelled: 'Labelled' }
const THEME_NAMES: Record<SankeyThemeWord, string> = { drawing: 'Drawing colours', pastel: 'Pastel', meaning: 'By meaning', one: 'One colour' }

/** How many bars of an uneven Sankey a note names; of the rest it says the count. */
export const MOST_BARS_NOTED = 3

const counted = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`

const hundredths = (value: number): number => Math.round(value * 100) / 100

/** An amount with the unit of its Sankey: one sign of money stands before the number, any other unit follows it in quotes. */
export function amountWith(amount: number, unit: string | undefined): string {
  return unit === undefined || isMoneySign(unit) ? amountSaid(amount, unit) : `${amountSaid(amount)} ${quoted(unit)}`
}

/** A Sankey by its id, as a line names it. */
export const sankeyNamed = (sankey: ID): string => `Sankey ${idToCopy(sankey)}`

/** The style by its name, and what is drawn where this build does not draw that style. */
function styleSaid(word: string): string {
  const drawn = sankeyStyleDrawn(word)
  return `style ${isSankeyStyle(word) ? STYLE_NAMES[word] : quoted(word)}${drawn === word ? '' : ` (drawn as ${STYLE_NAMES[drawn]})`}`
}

/** The colours by their name, and what is drawn for a word that this build does not know. */
function themeSaid(word: string): string {
  return `colours ${isSankeyTheme(word) ? THEME_NAMES[word] : `${quoted(word)} (drawn as ${THEME_NAMES[sankeyThemeDrawn(word)]})`}`
}

/** How many columns a Sankey stands in. */
export const columnsOf = (laid: SankeyLaid): number => new Set([...laid.layout.bars.values()].map((place) => place.column)).size

/**
 * What enters a Sankey: over its bars, what a bar sends on beyond what it takes in. A band that goes back is
 * not counted, since what it carries came in before.
 */
export function inAll(laid: SankeyLaid): number {
  const beyond = new Map<ID, number>()
  for (const band of laid.bands) {
    if (laid.layout.bands.get(band.id)?.back) continue
    beyond.set(band.source.nodeId, (beyond.get(band.source.nodeId) ?? 0) + band.value)
    beyond.set(band.target.nodeId, (beyond.get(band.target.nodeId) ?? 0) - band.value)
  }
  let sum = 0
  for (const more of beyond.values()) sum += Math.max(0, more)
  return sum
}

/** A Sankey in one line: `Sankey sk1: 3 columns, 6 bars, 4 bands, $100 in all, style Ribbons`; its colours and its steps in 3D only where they are not the usual ones. */
export function sankeyLine(laid: SankeyLaid): string {
  const { sankey } = laid
  // A record that leaves its style or its colours out is read as a new Sankey is; one that says no step lies flat, as it is drawn.
  const { style, theme } = { ...SANKEY_USUAL, ...sankey }
  const fall = sankey.fall ?? 0
  const parts = [counted(columnsOf(laid), 'column'), counted(laid.bars.length, 'bar'), counted(laid.bands.length, 'band'), `${amountWith(inAll(laid), sankey.unit)} in all`, styleSaid(style)]
  if (theme !== SANKEY_USUAL.theme) parts.push(themeSaid(theme))
  if (fall !== SANKEY_USUAL.fall) parts.push(fall > 0 ? `steps down ${hundredths(fall)} a column in 3D` : 'lies flat in 3D')
  return `${sankeyNamed(sankey.id)}: ${parts.join(', ')}`
}


/** What the record of a Sankey says by hand of one of its bars; undefined where it says nothing of it. */
export const handOfBar = (sankey: Sankey, bar: ID): SankeyHand | undefined => (sankey.hand && Object.hasOwn(sankey.hand, bar) ? sankey.hand[bar] : undefined)

/**
 * A bar by hand as a person and an agent read it, each number as the record says it: how far the bar stands
 * from where its Sankey lays it, along the flow and across it, and how tall it is. A place that the layout does
 * not follow is said with that.
 */
export function byHandSaid({ x, z, height }: SankeyHand, followed = true): string {
  const place = [...(x === undefined ? [] : [`${x} along`]), ...(z === undefined ? [] : [`${z} across`])]
  const placed = place.length > 0 ? [`${place.join(', ')}${followed ? '' : ' (not followed now)'}`] : []
  return [...placed, ...(height === undefined ? [] : [`${height} tall`])].join(', ')
}

/** What the outline says of a bar beside its shape: its Sankey, its column, and what the record says of it by hand. */
function barNote(of: SankeyLaid, bar: ID): string {
  const note = `bar of ${idToCopy(of.sankey.id)}, column ${of.layout.bars.get(bar)?.column ?? 0}`
  const hand = handOfBar(of.sankey, bar)
  return hand ? `${note}, by hand: ${byHandSaid(hand, of.hand.get(bar)?.followed !== false)}` : note
}

/**
 * What a band says of itself among the notes of its connector: its Sankey, that it goes back, its amount, and
 * the bend that its connector says, to a hundredth, whether the band is drawn with it or not.
 */
function bandNote(laid: SankeyLaid, band: Band): string {
  const bend = band.bow === undefined ? '' : `, bend ${hundredth(band.bow)}`
  return `band of ${idToCopy(laid.sankey.id)}${laid.layout.bands.get(band.id)?.back ? ' that goes back' : ''}, ${amountWith(band.value, laid.sankey.unit)}${bend}`
}

/** The Sankeys of one diagram as its readers ask them. */
export interface SankeysSaid {
  /** Each Sankey as it is laid, in the order made. */
  laid: readonly SankeyLaid[]
  /** One line a Sankey, in the order made. */
  readonly lines: string[]
  /** What the line of a shape says where it is a bar: `bar of sk1, column 0`, the column as `setSankey` takes it. */
  bar(shape: ID): string | undefined
  /** What the line of a connector says where it is a band: `band of sk1, $80`. */
  band(edge: ID): string | undefined
  /** The Sankey that a connector is a band of. */
  sankeyOfBand(edge: ID): Sankey | undefined
  /** The Sankey that a shape is a bar of. */
  sankeyOfBar(shape: ID): Sankey | undefined
}

/** The reading of a diagram that holds no Sankey: nothing is asked of its shapes and connectors. */
const NONE: SankeysSaid = { laid: [], lines: [], bar: () => undefined, band: () => undefined, sankeyOfBand: () => undefined, sankeyOfBar: () => undefined }

/** The Sankeys of a diagram in one reading: each is laid once, and every bar and band is found by its id. */
export function sankeysSaid(content: Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>): SankeysSaid {
  const laid = sankeysLaid(content)
  if (laid.length === 0) return NONE
  const bars = new Map<ID, SankeyLaid>()
  const bands = new Map<ID, { of: SankeyLaid; band: Band }>()
  for (const one of laid) {
    for (const bar of one.bars) bars.set(bar.id, one)
    for (const band of one.bands) bands.set(band.id, { of: one, band })
  }
  return {
    laid,
    get lines() {
      return laid.map(sankeyLine)
    },
    bar: (shape) => {
      const of = bars.get(shape)
      return of && barNote(of, shape)
    },
    band: (edge) => {
      const found = bands.get(edge)
      return found && bandNote(found.of, found.band)
    },
    sankeyOfBand: (edge) => bands.get(edge)?.of.sankey,
    sankeyOfBar: (shape) => bars.get(shape)?.sankey,
  }
}

/* ------------------------------------------------------------------ the check */

/** A bar that takes in and sends on unequal amounts. */
export interface UnevenBar {
  bar: NodeItem
  in: number
  out: number
}

/** The bars of a Sankey that take in and send on unequal amounts, in the order made: a bar at the start or at the end of the flow has one amount and is none. */
export function unevenBars(content: Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>, laid: SankeyLaid): UnevenBar[] {
  const amounts = barAmounts(content, laid.sankey.id)
  return laid.bars.flatMap((bar) => {
    const amount = amounts.get(bar.id)
    return amount && amount.in > 0 && amount.out > 0 && hundredths(amount.in) !== hundredths(amount.out) ? [{ bar, in: amount.in, out: amount.out }] : []
  })
}

/** The note of a Sankey with uneven bars: the first few by name with their two amounts, the rest counted. `named` names a shape as the check does. */
export function sankeyUneven(sankey: Sankey, bars: readonly UnevenBar[], named: (bar: NodeItem) => string): string {
  const said = bars.slice(0, MOST_BARS_NOTED).map((one) => `${named(one.bar)} takes in ${amountWith(one.in, sankey.unit)} and sends on ${amountWith(one.out, sankey.unit)}`)
  const more = bars.length > MOST_BARS_NOTED ? `, and ${bars.length - MOST_BARS_NOTED} more` : ''
  return `${sankeyNamed(sankey.id)}: ${said.join('; ')}${more}. A bar may keep or add an amount; where it should not, set the amounts of its bands.`
}

/** An id as an operation that is written out names it: in quotes, and one that is not of the plain alphabet in letters alone (`idToCopy`). */
function idInJson(id: ID): string {
  const said = idToCopy(id)
  return said === id ? `"${id}"` : said
}

/** The bars of a Sankey whose place by hand its layout does not follow. */
export const barsNotFollowed = (laid: SankeyLaid): NodeItem[] => laid.bars.filter((bar) => laid.hand.get(bar.id)?.followed === false)

/** The note of a Sankey that says a place by hand for bars and does not follow it: the first few by name, the rest counted, with the way to put one back. */
export function sankeyNotFollowed(sankey: Sankey, bars: readonly NodeItem[], named: (bar: NodeItem) => string): string {
  const more = bars.length > MOST_BARS_NOTED ? `, and ${bars.length - MOST_BARS_NOTED} more` : ''
  const one = bars.length === 1
  const back = `{ "op": "setSankey", "sankey": ${idInJson(sankey.id)}, "hand": { ${idInJson(bars[0].id)}: null } }`
  return `${sankeyNamed(sankey.id)}: set by hand and not followed now: ${bars.slice(0, MOST_BARS_NOTED).map(named).join('; ')}${more}. ${one ? 'It' : 'Each'} would stand less than ${BY_HAND.clear} clear of a bar that it feeds or that feeds it: give ${one ? 'it' : 'each'} another place, or put a bar back with ${back}.`
}

/** The bands of a Sankey that carry an amount and are thinner than the thinnest band that is drawn as one. */
export function thinBands(laid: SankeyLaid): Band[] {
  return laid.bands.filter((band) => band.value > 0 && (laid.layout.bands.get(band.id)?.width ?? 0) < SANKEY_PICTURE.thinBand)
}

/**
 * How many bars one column of a Sankey has room to name: the words beside a bar take one line at the least, and
 * the lines of a column stand across the frame. A bound: a column that holds more bars leaves names undrawn
 * wherever its bars stand, and the stage then shows them only for the bar that is pointed at.
 */
export const namesRoom = (sankey: Pick<Sankey, 'across'>): number => Math.floor(sankey.across / (SANKEY_PICTURE.words.size * SANKEY_PICTURE.words.line))

/** The fullest column of a Sankey, the first of several: its number and how many bars stand in it. */
export function fullestColumn(laid: SankeyLaid): { column: number; bars: number } {
  const held = new Map<number, number>()
  for (const place of laid.layout.bars.values()) held.set(place.column, (held.get(place.column) ?? 0) + 1)
  let fullest = { column: 0, bars: 0 }
  for (const [column, bars] of [...held].sort(([one], [other]) => one - other)) if (bars > fullest.bars) fullest = { column, bars }
  return fullest
}

/** The finding of a crowded Sankey: how many bars its fullest column holds, how many it has room to name, and how many of its bands are drawn as a line. */
export function sankeyCrowded(laid: SankeyLaid, fullest: { column: number; bars: number }, thin: number): string {
  const lines = thin > 0 ? `, and ${thin} of its ${counted(laid.bands.length, 'band')} ${thin === 1 ? 'is' : 'are'} thinner than ${SANKEY_PICTURE.thinBand} and drawn as a line` : ''
  return `${sankeyNamed(laid.sankey.id)} is crowded: column ${fullest.column} holds ${counted(fullest.bars, 'bar')}, and its frame has room across the flow for the names of ${namesRoom(laid.sankey)}; the other names show only when a bar is pointed at${lines}. A larger frame gives them room ("size", when a Sankey is made); so does joining small amounts into one bar.`
}

/* ------------------------------------------------------------- what changed */

/** A band whose amount is another one now. */
export const amountChanged = (band: EdgeItem, route: string, was: number, unit: string | undefined): string =>
  `changed the amount of band ${band.id} (${route}) from ${amountWith(was, unit)} to ${amountWith(band.value ?? 0, unit)}`

/** A band that is new, or one that is gone: with its two bars, its amount and its Sankey. */
export const bandListed = (how: 'added' | 'removed', band: EdgeItem, route: string, sankey: Sankey): string =>
  how === 'added' ? `added band ${band.id} from ${route}, ${amountWith(band.value ?? 0, sankey.unit)}, to the ${sankeyNamed(sankey.id)}` : `removed band ${band.id} (${route}) of the ${sankeyNamed(sankey.id)}`

/** More bands of one sort than a list names. */
export const bandsCounted = (how: 'added' | 'removed' | 'changed the amounts of', count: number): string => `${how} ${count} bands`

/** A connector that is a band of a Sankey now, with its amount. */
export const nowBand = (band: EdgeItem, route: string, sankey: Sankey): string => `connector ${band.id} (${route}) is now a band of the ${sankeyNamed(sankey.id)}, ${amountWith(band.value ?? 0, sankey.unit)}`

/** A band that is a plain connector now. */
export const nowPlain = (edge: EdgeItem, route: string, sankey: Sankey): string => `band ${edge.id} (${route}) of the ${sankeyNamed(sankey.id)} is a plain connector now`

/** More connectors that became bands, or bands that became plain connectors, than a list names. */
export const turnedCounted = (to: 'bands' | 'plain connectors', count: number): string => (to === 'bands' ? `${count} connectors are now bands` : `${count} bands are plain connectors now`)

/** A bar that the record of its Sankey says another way by hand than it did, or says by hand no more. `bar`: the shape as the list names one. */
export const barByHandListed = (bar: string, sankey: ID, hand: SankeyHand | undefined, followed: boolean): string =>
  hand ? `set ${bar} of the ${sankeyNamed(sankey)} by hand: ${byHandSaid(hand, followed)}` : `put ${bar} of the ${sankeyNamed(sankey)} back where the Sankey lays it`

/** More bars than are worth a line each that the record says another way by hand, and that it says by hand no more. */
export const barsByHandCounted = (how: 'set' | 'put back', count: number, sankey: ID): string =>
  how === 'set' ? `set ${count} bars of the ${sankeyNamed(sankey)} by hand` : `put ${count} bars of the ${sankeyNamed(sankey)} back where the Sankey lays them`

/** A Sankey that is new, by its line (`sankeyLine`). */
export const sankeyAdded = (line: string): string => `added ${line}`

/** A Sankey that is gone, by its id. */
export const sankeyRemoved = (sankey: ID): string => `removed the ${sankeyNamed(sankey)}`

/** The layout put the bars and the bands of a Sankey somewhere else: said once, in the place of a line for each. */
export const laidAnew = (sankey: ID): string => `laid out the ${sankeyNamed(sankey)} anew: its bars and bands stand where the amounts put them`
