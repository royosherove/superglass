import { nameInMarks } from '../../api/labelSaid'
import { inAll, thinBands } from '../../api/sankeyRead'
import { pickedBand, pickedBar, pickedSankey, shareSaid } from '../../commands/defs/sankeyWords'
import { canonicalChord, formatChord, keyWord, liveChord } from '../../commands/registry'
import { sameSankeyTables, sankeyLaid } from '../../geometry/sankeyLaid'
import type { SankeyLaid } from '../../geometry/sankeyLaid'
import { IN_A_SENTENCE } from '../../model/labelCut'
import { amountSaid } from '../../model/sankey'
import type { DiagramContent, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * What the status line and a screen reader say of a picked band, of a picked bar and of a whole picked Sankey:
 * the amounts that the picture shows as widths. The sentences are in src/commands/defs/sankeyWords.ts; here is
 * who is picked and what it carries.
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

function barSays(laid: SankeyLaid, id: ID): string | null {
  const bar = laid.bars.find((one) => one.id === id)
  if (!bar) return null
  let takesIn = 0
  let sendsOn = 0
  for (const band of laid.bands) {
    if (band.target.nodeId === id) takesIn += band.value
    if (band.source.nodeId === id) sendsOn += band.value
  }
  return fitted((most) => pickedBar(named(bar.label, most), takesIn, sendsOn, amountIn(laid)))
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
 * what it says of a shape and of a connector. `key`: `amountKey`. `laidOf` is asked once.
 */
export function sankeyPickSays(content: Tables, pick: Picked, key: string | undefined, laidOf: typeof sankeyLaid = sankeyLaid): string | null {
  const first = pick.nodeIds[0] ?? pick.edgeIds[0]
  if (first === undefined) return null
  const laid = laidOf(content, first)
  if (!laid) return null
  if (pick.nodeIds.length + pick.edgeIds.length === 1) return pick.edgeIds.length === 1 ? bandSays(laid, first, key) : barSays(laid, first)
  if (!isWhole(laid, pick)) return null
  return pickedSankey(laid.bars.length, laid.bands.length, amountIn(laid)(inAll(laid)), thinBands(laid).length)
}

/** The last answer of `sankeyPickNow`, with the drawing, the pick and the key that it was asked with. */
let last: { tables: Tables; selection: Picked; key: string | undefined; says: string | null } | null = null

/**
 * `sankeyPickSays` of the open diagram and the selection of the stores. Asked again with the same drawing and
 * the same selection it answers from memory; and while a hand drags, when the drawing changes at every move,
 * what was said of the pick stands until the hand lets go.
 */
export function sankeyPickNow(laidOf: typeof sankeyLaid = sankeyLaid): string | null {
  const tables: Tables = useDoc.getState().doc
  const { selection, gesture } = useUI.getState()
  const key = amountKey()
  if (last !== null && last.selection === selection) {
    const stands = sameSankeyTables(last.tables, tables) && last.key === key
    if (stands || gesture !== null) return last.says
  }
  last = { tables, selection, key, says: sankeyPickSays(tables, selection, key, laidOf) }
  return last.says
}
