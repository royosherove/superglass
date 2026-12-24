import { openedDiagrams } from './diagrams'
import { liveDiagrams } from './insideEnds'
import type { ArchDocument, DiagramContent, Explanation, ExplanationBlock, ExplanationRun, ID } from './types'

/**
 * An explanation: a person's own words about one or more items of a drawing, shown where the item is pointed
 * at. Pure: how one is kept in a file's order and compared, which items show which explanation, and how long
 * an explanation lives. How one is read from outside is `explanationRead.ts`: the one reader
 * (`readExplanation`), the one rule of a link (`linkOf`) and of a picture (`pictureOf`).
 *
 * An explanation is DATA, never markup: a list of blocks (a paragraph, a heading, a list) of runs of words,
 * each run with its marks and, at the most, one address; and pictures, each embedded in the drawing itself
 * (`pictureOf`), so that showing one asks nothing of anybody.
 *
 * It is a thing of the document (`ArchDocument.explanations`), named by the shapes and connectors that show it
 * (`explainedBy`), in any diagram: one explanation, many items. And it lives exactly as long as an item shows
 * it: `withoutUnshown` is that rule, for the store, the validator and a batch of operations.
 */

/* ------------------------------------------------------------ what is kept */

function orderedRun(run: ExplanationRun): ExplanationRun {
  const out: ExplanationRun = { text: run.text }
  if (run.strong) out.strong = true
  if (run.em) out.em = true
  if (run.code) out.code = true
  if (run.link !== undefined) out.link = run.link
  return out
}

function orderedBlock(block: ExplanationBlock): ExplanationBlock {
  if (block.block === 'list') return { block: 'list', ordered: block.ordered, items: block.items.map((runs) => runs.map(orderedRun)) }
  if (block.block === 'code') return { block: 'code', text: block.text }
  if (block.block === 'video') return block.start === undefined ? { block: 'video', id: block.id, name: block.name } : { block: 'video', id: block.id, name: block.name, start: block.start }
  if (block.block !== 'picture') return { block: block.block, runs: block.runs.map(orderedRun) }
  return block.src === undefined ? { block: 'picture', alt: block.alt } : { block: 'picture', src: block.src, alt: block.alt }
}

/** An explanation with its properties in the order a file writes them, whatever order they were set in. */
export function orderedExplanation(explanation: Explanation): Explanation {
  return { id: explanation.id, blocks: explanation.blocks.map(orderedBlock) }
}

/** The lines of words of a block: each item of a list, the one line of a paragraph or a heading, each line of code as its letters, none of a picture or a video. */
export function linesOf(block: ExplanationBlock): ExplanationRun[][] {
  if (block.block === 'list') return block.items
  if (block.block === 'code') return block.text.split('\n').map((text) => [{ text }])
  return block.block === 'picture' || block.block === 'video' ? [] : [block.runs]
}

/** The words of one line, with no mark. */
export const wordsOfRuns = (runs: readonly ExplanationRun[]): string => runs.map((run) => run.text).join('')

/** A picture or a video as words, where words alone can be shown: "(picture: what it shows)", "(video: its name)". */
const shownAsWords = (what: 'picture' | 'video', said: string): string => (said === '' ? `(${what})` : `(${what}: ${said})`)

/** The words of one block, line by line: a picture by what it shows and a video by its name. */
function saidBy(block: ExplanationBlock): string[] {
  if (block.block === 'picture') return [shownAsWords('picture', block.alt)]
  return block.block === 'video' ? [shownAsWords('video', block.name)] : linesOf(block).map(wordsOfRuns)
}

/** The words of an explanation as one line, for a list that names it: every run, block after block, a picture by what it shows and a video by its name. */
export function wordsOf(blocks: readonly ExplanationBlock[]): string {
  return blocks.flatMap(saidBy).join(' ').replace(/\n/g, ' ')
}

/** The marks that runs side by side may share: words of one address are one link, however each is marked. */
export type SharedMark = 'link' | 'strong' | 'em'

/** A line's runs in groups of neighbours that are alike in one mark: of one address, or strong alike. */
export function neighbours(runs: readonly ExplanationRun[], mark: SharedMark): ExplanationRun[][] {
  const groups: ExplanationRun[][] = []
  for (const run of runs) {
    const last = groups[groups.length - 1]
    if (last && last[0][mark] === run[mark]) last.push(run)
    else groups.push([run])
  }
  return groups
}

/* --------------------------------------------------- which item shows which */

type Explained = Pick<ArchDocument, 'explanations'>

/**
 * The explanation of this id, or undefined. THE ONE WAY the document's explanations are asked: an id may be any
 * word ("constructor", "__proto__"), and a bare index would find what every object has.
 */
export function explanationOf(doc: Explained, id: ID | undefined): Explanation | undefined {
  const all = doc.explanations
  return id !== undefined && all && Object.hasOwn(all, id) ? all[id] : undefined
}

/** One shape or connector of one diagram of a document. */
export interface ItemAt {
  /** The diagram the item is in: null for the main diagram. */
  diagram: ID | null
  type: 'shape' | 'connector'
  id: ID
}

/** Every item of the document that names an explanation, in every diagram as it stands, with the id it names. */
function explained(doc: ArchDocument): Array<ItemAt & { shows: ID }> {
  const out: Array<ItemAt & { shows: ID }> = []
  for (const { id: diagram, content } of liveDiagrams(doc)) {
    for (const node of Object.values(content.nodes)) if (node.explainedBy !== undefined) out.push({ diagram, type: 'shape', id: node.id, shows: node.explainedBy })
    for (const edge of Object.values(content.edges)) if (edge.explainedBy !== undefined) out.push({ diagram, type: 'connector', id: edge.id, shows: edge.explainedBy })
  }
  return out
}

/**
 * Every item that names an explanation in a diagram a person can reach. An item of a diagram the document
 * keeps after its shape was deleted keeps the explanation alive (`unshownExplanations`) and is not among
 * them: nobody can find it.
 */
function reachable(doc: ArchDocument): Array<ItemAt & { shows: ID }> {
  const opened = openedDiagrams(doc)
  return explained(doc).filter((item) => item.diagram === null || opened.has(item.diagram))
}

/** The shapes and connectors that show the explanation of this id, in every diagram a person can reach. */
export function shownBy(doc: ArchDocument, id: ID): ItemAt[] {
  return reachable(doc)
    .filter((item) => item.shows === id)
    .map(({ diagram, type, id: item }) => ({ diagram, type, id: item }))
}

/**
 * How many shapes and connectors a person can reach show each explanation, by its id: ONE walk of the document
 * for every count, for a list of the document's explanations (it may hold two thousand). An explanation that
 * none of them shows has no entry.
 */
export function shownCounts(doc: ArchDocument): Map<ID, number> {
  const counts = new Map<ID, number>()
  for (const { shows } of reachable(doc)) counts.set(shows, (counts.get(shows) ?? 0) + 1)
  return counts
}

/** The ids of the document's explanations that no shape or connector shows. */
export function unshownExplanations(doc: ArchDocument): ID[] {
  if (!doc.explanations) return []
  const shown = new Set(explained(doc).map((item) => item.shows))
  return Object.keys(doc.explanations).filter((id) => !shown.has(id))
}

/**
 * The document without the explanations that nothing shows: an explanation lives exactly as long as an item
 * shows it. The same object back when nothing goes; no `explanations` at all when the last one goes.
 */
export function withoutUnshown(doc: ArchDocument): ArchDocument {
  const gone = new Set(unshownExplanations(doc))
  if (gone.size === 0) return doc
  const kept = Object.entries(doc.explanations ?? {}).filter(([id]) => !gone.has(id))
  const next = { ...doc }
  if (kept.length > 0) next.explanations = Object.fromEntries(kept)
  else delete next.explanations
  return next
}

/* ------------------------------------------------------------- the changes */

type Content = Pick<DiagramContent, 'nodes' | 'edges'>

/** True for an id that may be a key of the document's explanations: no name that every object has. */
const storable = (id: ID): boolean => !(id in Object.prototype)

/**
 * Says which explanation shapes and connectors of one diagram (`content`) show, in place: an `Explanation` is
 * stored (added, or in the place of the one with its id) and named on those items; an id names one the
 * document has; null takes the name off. An explanation with no block is none, and is read as null. What is
 * shown by nothing afterwards stays for `withoutUnshown` to take.
 */
export function explainItems(doc: ArchDocument, content: Content, nodeIds: readonly ID[], edgeIds: readonly ID[], what: Explanation | ID | null): void {
  const name = nameOf(doc, what)
  if (name === undefined) return
  const items = [...nodeIds.map((id) => (Object.hasOwn(content.nodes, id) ? content.nodes[id] : undefined)), ...edgeIds.map((id) => (Object.hasOwn(content.edges, id) ? content.edges[id] : undefined))]
  for (const item of items) {
    if (!item) continue
    if (name === null) delete item.explainedBy
    else item.explainedBy = name
  }
}

/** Keeps an explanation in the document under its id, in place: added, or in the place of the one with that id. */
function keep(doc: ArchDocument, explanation: Explanation): void {
  doc.explanations = { ...doc.explanations, [explanation.id]: orderedExplanation(explanation) }
}

/** The id to name on items (null: none), with a given explanation stored; undefined where nothing can be named. */
function nameOf(doc: ArchDocument, what: Explanation | ID | null): ID | null | undefined {
  if (what === null) return null
  if (typeof what === 'string') return explanationOf(doc, what) ? what : undefined
  if (what.blocks.length === 0) return null
  if (!storable(what.id)) return undefined
  keep(doc, what)
  return what.id
}

/**
 * Keeps the explanations that arrive with items that show them (a paste), in place, each under its id. One with
 * no block, or with an id that cannot be a key, is passed over. They are kept in the same step as an item that
 * shows them: what nothing shows when the step ends goes with it (`withoutUnshown`).
 */
export function keepExplanations(doc: ArchDocument, arriving: readonly Explanation[]): void {
  for (const explanation of arriving) if (explanation.blocks.length > 0 && storable(explanation.id)) keep(doc, explanation)
}

/** True where two explanations say the same words with the same marks, whatever their ids. */
export function sameWords(a: Explanation, b: Explanation): boolean {
  return JSON.stringify(orderedExplanation(a).blocks) === JSON.stringify(orderedExplanation(b).blocks)
}

/**
 * Changes the explanation of this id for every item that shows it, in place: the new blocks in its place, or,
 * with no block, the name taken off every one of them. Nothing where the document has no such explanation.
 */
export function changeExplanation(doc: ArchDocument, explanation: Explanation): void {
  if (!explanationOf(doc, explanation.id)) return
  if (explanation.blocks.length > 0) {
    keep(doc, explanation)
    return
  }
  for (const { content } of liveDiagrams(doc)) {
    for (const item of [...Object.values(content.nodes), ...Object.values(content.edges)]) if (item.explainedBy === explanation.id) delete item.explainedBy
  }
}

/* ------------------------------------------------- what a selection shows */

/** What the selected shapes and connectors of the open diagram show, for the words a door says and the dialog asks. */
export interface ExplainedSelection {
  shapes: number
  connectors: number
  /** The explanation every selected item shows; undefined where one shows none or two show different ones. */
  shared: Explanation | undefined
  /** How many of the selected items show an explanation at all. */
  explained: number
  /** How many items outside the selection, in any diagram, show `shared`. */
  others: number
}

export function explainedSelection(doc: ArchDocument, nodeIds: readonly ID[], edgeIds: readonly ID[]): ExplainedSelection {
  const shapes = nodeIds.filter((id) => Object.hasOwn(doc.nodes, id))
  const connectors = edgeIds.filter((id) => Object.hasOwn(doc.edges, id))
  const shown = [...shapes.map((id) => doc.nodes[id].explainedBy), ...connectors.map((id) => doc.edges[id].explainedBy)].map((id) => explanationOf(doc, id))
  const shared = shown.length > 0 && shown.every((one) => one !== undefined && one === shown[0]) ? shown[0] : undefined
  const explainedItems = shown.filter((one) => one !== undefined).length
  return {
    shapes: shapes.length,
    connectors: connectors.length,
    shared,
    explained: explainedItems,
    others: shared ? shownBy(doc, shared.id).length - explainedItems : 0,
  }
}

/** The two things the door to the dialog says. */
export const EXPLAIN_TITLES = { add: 'Add an explanation…', edit: 'Edit the explanation…' } as const

/** What the door to the dialog says for this selection: it edits where every selected item shows the same explanation. */
export function explainLabel(doc: ArchDocument, nodeIds: readonly ID[], edgeIds: readonly ID[]): string {
  return explainedSelection(doc, nodeIds, edgeIds).shared ? EXPLAIN_TITLES.edit : EXPLAIN_TITLES.add
}
