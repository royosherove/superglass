import { nameInMarks } from '../../api/labelSaid'
import { inAll, thinBands } from '../../api/sankeyRead'
import { byHandSaid, NOT_FOLLOWED, notFollowedSaid, pickedBand, pickedBar, pickedSankey, putBeside, shareSaid, STOP_FAR, stopFeeds, stopThinner } from '../../commands/defs/sankeyWords'
import { canonicalChord, formatChord, keyWord, liveChord, shortcutLabel } from '../../commands/registry'
import { sameSankeyTables, sankeyLaid } from '../../geometry/sankeyLaid'
import type { BarStop, NotFollowed, SankeyLaid } from '../../geometry/sankeyLaid'
import { canEnter } from '../../model/diagrams'
import { IN_A_SENTENCE } from '../../model/labelCut'
import { amountSaid } from '../../model/sankey'
import type { ArchDocument, DiagramContent, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { holdsDiagram, LOCKED_SHAPE } from './hints'

/**
 * What the status line and a screen reader say of a picked band, of a picked bar and of a whole picked Sankey:
 * the amounts that the picture shows as widths. The sentences are in src/commands/defs/sankeyWords.ts; here is
 * who is picked and what it carries. After the amounts of a bar the line says what it says of every shape that
 * is locked or holds a diagram (`barStood`), and before that where a bar stands by hand, or why it does not
 * stand where its record says (`byHandSays`). What stops a bar under a hand is said here too (`stopSays`).
 *
 * A pick asks the laid Sankey once (`sankeyLaid`, which the stage has asked before): `sankeyPickNow` keeps its
 * answer for as long as the pick and the drawing stand, so the bar and the announcer read one answer, and while
 * a hand drags nothing is asked at all.
 */

/** The three tables of a diagram that say its Sankeys. */
type Tables = Partial<Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>>

/** What is picked: shapes and connectors by their ids. */
export interface Picked {
  readonly nodeIds: readonly ID[]
  readonly edgeIds: readonly ID[]
}

/** The command that changes the amount of a picked band. */
export const AMOUNT_COMMAND = 'edit.amount'

/** The command that opens the diagram inside a shape. */
const OPEN_COMMAND = 'diagram.open'

/** The most letters of a sentence of the status line. */
const LINE_MOST = 120

/**
 * The key that changes the amount of a picked band, written out as a sentence says a key (Return on a Mac's
 * keyboard): the registry says which key runs the command now. Undefined where no command changes an amount,
 * or none of its keys runs it: the sentence is then not said.
 */
export function amountKey(): string | undefined {
  const chord = liveChord(AMOUNT_COMMAND)
  if (chord === undefined) return undefined
  return canonicalChord(chord) === 'Enter' ? keyWord('Enter') : formatChord(chord)
}

/** The name of a bar in the marks of the app, cut after `most` units; null where the bar has no name. */
const named = (name: string, most: number): string | null => (name.trim() === '' ? null : nameInMarks(name, most))

/** A sentence that names bars, within the line: its names are cut shorter until it fits. */
function fitted(says: (most: number) => string): string {
  let most = IN_A_SENTENCE
  let said = says(most)
  while (said.length > LINE_MOST && most > 1) said = says((most = Math.floor(most / 2)))
  return said
}

/** The writer of an amount in the unit of a Sankey, as the plate of a picked band writes it. */
const amountIn = (laid: SankeyLaid) => (amount: number): string => amountSaid(amount, laid.sankey.unit)

const labelOf = (laid: SankeyLaid, bar: ID): string => laid.bars.find((one) => one.id === bar)?.label ?? ''

function bandSays(laid: SankeyLaid, id: ID, key: string | undefined): string | null {
  const band = laid.bands.find((one) => one.id === id)
  if (!band) return null
  let takesIn = 0
  for (const one of laid.bands) if (one.target.nodeId === band.target.nodeId) takesIn += one.value
  const [from, to] = [labelOf(laid, band.source.nodeId), labelOf(laid, band.target.nodeId)]
  const amount = amountIn(laid)(band.value)
  const share = shareSaid(band.value, takesIn)
  return fitted((most) => pickedBand(named(from, most), named(to, most), amount, share, key))
}

const NOTHING_STOOD: readonly string[] = []

/**
 * What the line says of a bar because it is a shape: that it is locked, else the way into the diagram inside
 * it, in the sentences of ./hints.ts. Nothing of any other bar. `open` is the key that opens the diagram.
 */
export function barStood(doc: ArchDocument, id: ID, open: string | undefined): readonly string[] {
  if (doc.nodes[id]?.locked === true) return LOCKED_SHAPE
  return canEnter(doc, id) ? holdsDiagram(open) : NOTHING_STOOD
}

/**
 * The amounts of a bar, and after them what stood: all of it where the line has room. Else its first sentence
 * alone, which says the state, with the name of the bar cut shorter; then the same without the last sentence
 * of the amounts; and where even that is too long, the amounts alone.
 */
function withStood(amounts: (most: number, apartSaid?: boolean) => string, stood: readonly string[]): string {
  if (stood.length === 0) return fitted(amounts)
  const tries = [
    () => `${amounts(IN_A_SENTENCE)} ${stood.join(' ')}`,
    () => fitted((most) => `${amounts(most)} ${stood[0]}`),
    () => fitted((most) => `${amounts(most, false)} ${stood[0]}`),
  ]
  for (const one of tries) {
    const said = one()
    if (said.length <= LINE_MOST) return said
  }
  return fitted(amounts)
}

/**
 * What stops a bar of a Sankey under a hand, as the line says it: the sentence of the stop with the names of
 * its bars, and for a bar that was put beside another the sentence said after the drop.
 */
export function stopSays(laid: SankeyLaid, bar: ID, stop: BarStop): string {
  const name = (id: ID, most: number): string | null => named(labelOf(laid, id), most)
  switch (stop.why) {
    case 'feeds':
      return fitted((most) => stopFeeds(name(stop.from, most), name(stop.to, most)))
    case 'thinner': {
      const band = laid.bands.find((one) => one.id === stop.band)
      if (!band) return STOP_FAR
      const leaves = band.source.nodeId === bar
      return fitted((most) => stopThinner(leaves, name(leaves ? band.target.nodeId : band.source.nodeId, most), amountIn(laid)(band.value)))
    }
    case 'beside':
      return fitted((most) => putBeside(name(bar, most), name(stop.bar, most)))
    case 'far':
      return STOP_FAR
  }
}

/** Why the drawing does not follow the place by hand of a bar, as the sentence of a picked bar ends. */
function notFollowedCause(laid: SankeyLaid, stop: NotFollowed, most: number): string {
  const name = (id: ID): string | null => named(labelOf(laid, id), most)
  if (stop.why === 'beside') return NOT_FOLLOWED.beside(name(stop.bar))
  if (stop.why === 'many') return NOT_FOLLOWED.many
  return stop.why === 'feeds' ? NOT_FOLLOWED.feeds(name(stop.from), name(stop.to)) : NOT_FOLLOWED.far
}

/**
 * What the line says of a bar whose record says a place by hand: how far it stands from its laid place, in the
 * numbers of the record, or that the place is not followed now, and why. Null for every other bar.
 */
function byHandSays(laid: SankeyLaid, id: ID): string | null {
  const says = laid.hand.get(id)
  if (!says) return null
  const { x = 0, z = 0 } = laid.sankey.hand?.[id] ?? {}
  if (says.followed) return byHandSaid(x, z)
  const { stop } = says
  return stop ? fitted((most) => notFollowedSaid(notFollowedCause(laid, stop, most))) : null
}

function barSays(laid: SankeyLaid, id: ID, stood: readonly string[]): string | null {
  const bar = laid.bars.find((one) => one.id === id)
  if (!bar) return null
  const byHand = byHandSays(laid, id)
  let takesIn = 0
  let sendsOn = 0
  for (const band of laid.bands) {
    if (band.target.nodeId === id) takesIn += band.value
    if (band.source.nodeId === id) sendsOn += band.value
  }
  return withStood((most, apartSaid) => pickedBar(named(bar.label, most), takesIn, sendsOn, amountIn(laid), apartSaid), byHand === null ? stood : [byHand, ...stood])
}

/** Whether the pick is the Sankey whole: every one of its bars, and nothing that is not a bar or a band of it. */
function isWhole(laid: SankeyLaid, { nodeIds, edgeIds }: Picked): boolean {
  const bars = new Set(laid.bars.map((bar) => bar.id))
  const bands = new Set(laid.bands.map((band) => band.id))
  return new Set(nodeIds).size === bars.size && nodeIds.every((id) => bars.has(id)) && edgeIds.every((id) => bands.has(id))
}

/**
 * The sentence of what is picked in a diagram: of one band, of one bar, or of a whole Sankey (two things or
 * more: every bar of one Sankey, with or without its bands). Null for every other pick: the line then says
 * what it says of a shape and of a connector. `key`: `amountKey`. `laidOf` is asked once. `stood` is said
 * after the amounts of one bar: `barStood`.
 */
export function sankeyPickSays(content: Tables, pick: Picked, key: string | undefined, laidOf: typeof sankeyLaid = sankeyLaid, stood: readonly string[] = NOTHING_STOOD): string | null {
  const first = pick.nodeIds[0] ?? pick.edgeIds[0]
  if (first === undefined) return null
  const laid = laidOf(content, first)
  if (!laid) return null
  if (pick.nodeIds.length + pick.edgeIds.length === 1) return pick.edgeIds.length === 1 ? bandSays(laid, first, key) : barSays(laid, first, stood)
  if (!isWhole(laid, pick)) return null
  return pickedSankey(laid.bars.length, laid.bands.length, amountIn(laid)(inAll(laid)), thinBands(laid).length)
}

/** The last answer of `sankeyPickNow`, with the drawing, the pick, the key and what stood that it was asked with. */
let last: { tables: Tables; selection: Picked; key: string | undefined; stood: string; says: string | null } | null = null

/**
 * `sankeyPickSays` of the open diagram and the selection of the stores. Asked again with the same drawing and
 * the same selection it answers from memory; and while a hand drags, when the drawing changes at every move,
 * what was said of the pick stands until the hand lets go.
 */
export function sankeyPickNow(laidOf: typeof sankeyLaid = sankeyLaid): string | null {
  const { doc } = useDoc.getState()
  const { selection, gesture } = useUI.getState()
  const key = amountKey()
  const oneShape = selection.nodeIds.length === 1 && selection.edgeIds.length === 0
  const stood = oneShape ? barStood(doc, selection.nodeIds[0], shortcutLabel(OPEN_COMMAND)) : NOTHING_STOOD
  if (last !== null && last.selection === selection) {
    const stands = sameSankeyTables(last.tables, doc) && last.key === key && last.stood === stood.join(' ')
    if (stands || gesture !== null) return last.says
  }
  last = { tables: doc, selection, key, stood: stood.join(' '), says: sankeyPickSays(doc, selection, key, laidOf, stood) }
  return last.says
}
