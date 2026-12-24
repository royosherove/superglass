import { explanationOf, linesOf, sameWords, shownBy } from '../../model/explanation'
import { linkOf } from '../../model/explanationRead'
import { videoLink } from '../../model/explanationVideo'
import type { ArchDocument, Explanation, ExplanationBlock, ID } from '../../model/types'

/**
 * What the dialog of "Add an explanation…" asks of the drawing while it is open. An operation, a second window or
 * a file read anew may write the explanation of an item under an open dialog: a press that would write asks first
 * whether the selected items still show what the dialog showed of them, so that a person's words are never
 * dropped without a word and never laid over words they have not seen.
 */

/** What one selected item shows at a moment: its explanation, null where it shows none, undefined where the item itself is gone. */
export type Shown = Explanation | null | undefined

/** What each of these shapes and connectors of the open diagram shows now, in their order. */
export function shownNow(doc: ArchDocument, nodeIds: readonly ID[], edgeIds: readonly ID[]): Shown[] {
  const of = (items: Readonly<Record<ID, { explainedBy?: ID }>>, id: ID): Shown => (Object.hasOwn(items, id) ? (explanationOf(doc, items[id].explainedBy) ?? null) : undefined)
  return [...nodeIds.map((id) => of(doc.nodes, id)), ...edgeIds.map((id) => of(doc.edges, id))]
}

/**
 * True where every item shows what it showed: none both times, or the same explanation by its id AND its words.
 * An operation names a new id at every write, of the same words too, and a second window keeps the id and
 * changes the words: either is another's write.
 */
export function showsTheSame(was: readonly Shown[], now: readonly Shown[]): boolean {
  return was.every((one, at) => {
    const other = now[at]
    return one && other ? one.id === other.id && sameWords(one, other) : one === other
  })
}

/** What is drawn of what the items show now: each explanation once, in the items' order, and how many items show none or are gone. */
export interface StandingThere {
  explanations: Explanation[]
  none: number
  gone: number
}

export function standingThere(now: readonly Shown[]): StandingThere {
  const explanations = new Map(now.flatMap((one) => (one ? [[one.id, one] as const] : [])))
  return { explanations: [...explanations.values()], none: now.filter((one) => one === null).length, gone: now.filter((one) => one === undefined).length }
}

/** How many items show this explanation now: in all, and outside these shapes and connectors of the open diagram. */
export function showingNow(doc: ArchDocument, id: ID, nodeIds: readonly ID[], edgeIds: readonly ID[]): { all: number; others: number } {
  const all = shownBy(doc, id).length
  return { all, others: all - shownNow(doc, nodeIds, edgeIds).filter((one) => one?.id === id).length }
}

/** The addresses a block opens: of a video the link of its plate, else of every run that is a link, in the words' order. */
function linksOf(block: ExplanationBlock): string[] {
  if (block.block !== 'video') return linesOf(block).flatMap((runs) => runs.flatMap((run) => (run.link === undefined ? [] : [run.link])))
  const link = videoLink(block)
  return link ? [link.href] : []
}

/** The address of every link of these blocks, in the words' order. */
const linksIn = (blocks: readonly ExplanationBlock[]): string[] => blocks.flatMap(linksOf)

/**
 * The links these blocks hold that the opened explanation did not: how many addresses, and where they lead, each
 * host once in the words' order. The host is the one a card names beside a link's words (`linkOf`).
 */
export function newLinks(blocks: readonly ExplanationBlock[], opened: readonly ExplanationBlock[]): { links: number; hosts: string[] } {
  const had = new Set(linksIn(opened))
  const added = [...new Set(linksIn(blocks))].filter((address) => !had.has(address))
  return { links: added.length, hosts: [...new Set(added.map((address) => linkOf(address)?.host ?? address))] }
}
