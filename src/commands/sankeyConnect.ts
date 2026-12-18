/**
 * What a hand draws at a bar of a Sankey: a connector to another bar of the same Sankey is a band, and a shape
 * added from a bar is a bar with a band into it. Each wraps the step that makes the plain thing, in one undo
 * step: the Sankey settles once when that step closes, so one Undo takes the band and what its layout moved.
 *
 * A band comes with what its source bar has left over. A connector between bars of two Sankeys, from a bar to
 * a shape that is no bar, or into a Sankey that holds as many bands as it can, stays a plain connector. The
 * commands that connect shapes ask the same of each connector they make (`bandBetween`).
 */
import { SANKEY_LIMITS, amountSaid, barAmounts, readSankeys } from '../model/sankey'
import type { SankeysRead } from '../model/sankey'
import { nextHue } from '../model/sankeyStyle'
import type { DiagramContent, EdgeItem, ID, Sankey } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { currentDoc, toast, transact } from './context'

type Content = Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>

/** The amount of a new band whose source bar has nothing left over. */
const NOTHING_LEFT = 1

/** Below this share of what a bar carries, a rest is the dust of adding fractions and not an amount. */
const DUST = 1e-9

/** The amount a new band starts with, and whether that is what its source bar had left over. */
export interface OpenAmount {
  value: number
  left: boolean
}

/**
 * What a bar of a Sankey has left over for one more band: what it takes in less what it sends on. Where that
 * is nothing, as at a bar that nothing feeds, the band starts at 1, so that it can be seen.
 */
export function leftOver(content: Content, sankey: ID, bar: ID): OpenAmount {
  const amount = barAmounts(content, sankey).get(bar)
  const rest = amount ? amount.in - amount.out : 0
  const left = !!amount && rest > amount.amount * DUST
  return { value: left ? Math.min(rest, SANKEY_LIMITS.amount) : NOTHING_LEFT, left }
}

/** After a band was drawn between two bars: its amount, and where the amount comes from. */
export const bandDrawnSays = (amount: string, left: boolean): string =>
  left ? `This new band carries ${amount}: what the bar it leaves had left over.` : `This new band carries ${amount}: the bar it leaves had nothing left over.`

/** After several bands were drawn in one step: how many, and where each amount comes from. */
export const bandsDrawnSay = (count: number): string => `${count.toLocaleString('en')} new bands: each carries what the bar it leaves had left over, or 1 where that was nothing.`

/** After a bar was added from a bar: the amount of the band into it, and where the amount comes from. */
export const barAddedSays = (amount: string, left: boolean): string =>
  left ? `This new bar gets ${amount}: what the bar before it had left over.` : `This new bar gets ${amount}: the bar before it had nothing left over.`

/** The Sankey that takes one more band out of this bar: the one the shape is a bar of, while it has room. */
function takesBandFrom(read: SankeysRead, bar: ID): Sankey | undefined {
  const sankey = read.sankeyOfBar(bar)
  return sankey && read.bandsOf(sankey.id).length < SANKEY_LIMITS.bands ? sankey : undefined
}

/** A band that is about to be laid: its Sankey, and the amount it starts with. */
export interface NewBand {
  sankey: Sankey
  open: OpenAmount
}

/**
 * What a new connector from one shape to another is where both are bars of one Sankey that has room for it: a
 * band of what its source has left over. Undefined where it is a plain connector.
 */
export function bandBetween(content: Content, sourceId: ID, targetId: ID): NewBand | undefined {
  const read = readSankeys(content)
  const sankey = takesBandFrom(read, sourceId)
  if (!sankey || sourceId === targetId || read.sankeyOfBar(targetId) !== sankey) return undefined
  return { sankey, open: leftOver(content, sankey.id, sourceId) }
}

/** Makes a connector the band that it was found to be. */
export function becomeBand(edge: EdgeItem, band: NewBand): void {
  edge.value = band.open.value
  edge.sankey = band.sankey.id
}

/** Says the bands that one step drew: one with its amount, several by their count, none with nothing. */
export function sayBandsDrawn(bands: readonly NewBand[]): void {
  if (bands.length === 0) return
  const [{ sankey, open }] = bands
  toast(bands.length === 1 ? bandDrawnSays(amountSaid(open.value, sankey.unit), open.left) : bandsDrawnSay(bands.length))
}

/**
 * Connects two shapes by `connect` and, where both are bars of one Sankey, makes the connector a band of what
 * its source has left over, and says so. A second connector between two bars is a second band: drawing never
 * changes an amount that stands.
 * @returns what `connect` returns: the connector's id, or null when none was made
 */
export function connectedAsBand(sourceId: ID, targetId: ID, connect: () => ID | null): ID | null {
  const band = bandBetween(currentDoc(), sourceId, targetId)
  if (!band) return connect()
  const id = transact(() => {
    const made = connect()
    if (made) useDoc.getState().apply((draft) => becomeBand(draft.edges[made], band))
    return made
  })
  if (id) {
    sayBandsDrawn([band])
    // The amount the band was given is a guess: its field opens with the number selected, to be typed over.
    useUI.getState().setEditing({ type: 'amount', id })
  }
  return id
}

/**
 * Adds a shape joined to a shape by `add` and, where the source is a bar of a Sankey and the new shape stands
 * on the bar's layer with a connector from the bar, makes it a bar: it wears the next hue that the Sankey's
 * bars leave free, and its connector is a band of what the source has left over. Said in one sentence.
 * @returns what `add` returns: the new shape's id, or null when nothing was added
 */
export function addedAsBar(sourceId: ID, add: () => ID | null): ID | null {
  const doc = currentDoc()
  const read = readSankeys(doc)
  const sankey = takesBandFrom(read, sourceId)
  if (!sankey) return add()
  const band: NewBand = { sankey, open: leftOver(doc, sankey.id, sourceId) }
  const fill = nextHue(read.barsOf(sankey.id).map((bar) => bar.style.fill))
  let isBar = false
  const id = transact(() => {
    const made = add()
    if (!made) return made
    useDoc.getState().apply((draft) => {
      const shape = draft.nodes[made]
      const joins = Object.values(draft.edges).find((edge) => edge.source.nodeId === sourceId && edge.target.nodeId === made)
      if (!joins || shape.layerId !== draft.nodes[sourceId].layerId) return
      shape.style.fill = fill
      becomeBand(joins, band)
      isBar = true
    })
    return made
  })
  if (isBar) toast(barAddedSays(amountSaid(band.open.value, sankey.unit), band.open.left))
  return id
}
