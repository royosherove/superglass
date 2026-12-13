import { diagramOf, endsOf, GROUP_WORDS, listNames, nodeOf, nothingStarts, readingOrder, scopeOf, startsOf, takesPart } from '../../../../factory/advice'
import type { Finding, Fix } from '../../../../factory/advice'
import type { FactoryGraph, Station } from '../../../../factory/engine/types'
import { runHeadline } from '../../../../factory/words'
import { subDiagramsOf } from '../../../../model/diagrams'
import { resolveNodeFactory } from '../../../../model/factory'
import { notMeantToRun } from '../../../../model/notMeantToRun'
import type { ArchDocument, EdgeRef, FactoryRun, ID, NodeRef } from '../../../../model/types'
import { STORIES_PLAY_IN_STORY } from '../../picture/words'

/**
 * What the list "To fix" shows, as a flat list of rows (docs/design/ai-factory-spec.md, 8.6): the headings of
 * the groups, the findings, and the names under a finding that was unfolded. The screen draws these rows and
 * the keys move through them, so the two cannot disagree. Also: which fixes of a row fit beside its sentence,
 * how many of them a row shows in a window of a given width, and the words of the dock that are not a
 * finding's. Pure: no React, no store.
 */

type Level = Finding['level']

/** The groups in the order they are listed: what will not run, what is worth fixing, ideas. */
const LEVELS: readonly Level[] = ['error', 'warning', 'hint']

/** A finding that stands for more than this many things says how many and unfolds into their names. */
export const NAMES_AFTER = 4

/** The heading of a group, with how many findings it has. */
export interface GroupRow {
  type: 'group'
  key: string
  level: Level
  /** "Will not run", "Worth fixing", "Ideas". */
  words: string
  count: number
  /** Its heading folds and unfolds it: the ideas, while "Show ideas" is off. */
  folds: boolean
  folded: boolean
}

/** One finding: its mark, its sentence, its fixes. */
export interface FindingRow {
  type: 'finding'
  key: string
  finding: Finding
  /** Said after the sentence when the finding is not in plain view: "in Inside CI", "on the hidden layer Delivery". */
  where: string
  /** It stands for more than four things: it unfolds into their names. */
  unfolds: boolean
  unfolded: boolean
}

/** One of the things an unfolded finding stands for. */
export interface NameRow {
  type: 'name'
  key: string
  finding: Finding
  name: string
}

/** What the list says in place of findings when none is in view: "Nothing to fix", "Nothing to check yet". */
export interface EmptyRow {
  type: 'empty'
  key: 'empty'
}

export type DockRow = GroupRow | FindingRow | NameRow | EmptyRow

export interface ListOptions {
  /** "Show ideas" is on: the ideas are listed like the rest. */
  showIdeas: boolean
  /** What a person unfolded, by row key: the group of ideas, and findings that show their names. */
  unfolded: ReadonlySet<string>
  /** The id of the open finding: the group it is in is never folded over it. */
  open?: string | null
  /** What to say after a finding's sentence when it is not in plain view (`whereWords`). */
  where?: (finding: Finding) => string
  /** What one of the things a finding stands for is called (`nameOfRef`). */
  nameOf?: (ref: NodeRef | EdgeRef) => string
}

export function groupKey(level: Level): string {
  return `group:${level}`
}

export function findingKey(id: string): string {
  return `finding:${id}`
}

/**
 * The rows of the list, top to bottom. The findings keep the order they are given in, inside their group. A
 * group with nothing in it is not there; the ideas are a heading alone until they are unfolded. With no
 * finding in view (none at all, or only ideas that are folded) the list leads with its empty state.
 */
export function listRows(findings: readonly Finding[], options: ListOptions): DockRow[] {
  const { showIdeas, unfolded, open = null, where, nameOf } = options
  const rows: DockRow[] = []
  for (const level of LEVELS) {
    const group = findings.filter((finding) => finding.level === level)
    if (group.length === 0) continue
    const key = groupKey(level)
    const folds = level === 'hint' && !showIdeas && !group.some((finding) => finding.id === open)
    const folded = folds && !unfolded.has(key)
    rows.push({ type: 'group', key, level, words: GROUP_WORDS[level], count: group.length, folds, folded })
    if (folded) continue
    for (const finding of group) {
      const row: FindingRow = {
        type: 'finding',
        key: findingKey(finding.id),
        finding,
        where: where?.(finding) ?? '',
        unfolds: finding.all.length > NAMES_AFTER,
        unfolded: false,
      }
      row.unfolded = row.unfolds && unfolded.has(row.key)
      rows.push(row)
      if (!row.unfolded) continue
      finding.all.forEach((ref, index) => {
        rows.push({ type: 'name', key: `${row.key}/${index}`, finding, name: nameOf?.(ref) ?? '' })
      })
    }
  }
  if (!rows.some((row) => row.type === 'finding')) rows.unshift({ type: 'empty', key: 'empty' })
  return rows
}

/* ------------------------------------------------------------------- the keys */

/**
 * True for a row the arrow keys stop at: a finding, a heading that folds, and the empty state, whose action
 * Enter presses. A name is read, not acted on.
 */
export function takesKeys(row: DockRow): boolean {
  return row.type === 'finding' || row.type === 'empty' || (row.type === 'group' && row.folds)
}

/** The keys of the rows the arrow keys stop at, top to bottom. */
export function stopsOf(rows: readonly DockRow[]): string[] {
  return rows.filter(takesKeys).map((row) => row.key)
}

/**
 * The row the keyboard goes to from `from`, down (1) or up (-1). It stays where it is at either end. From
 * nowhere, or from a row that is not there, down is the first row and up the last. Null in a list with no row
 * to stop at.
 */
export function nextRow(rows: readonly DockRow[], from: string | null, by: 1 | -1): string | null {
  const stops = stopsOf(rows)
  if (stops.length === 0) return null
  const at = from === null ? -1 : stops.indexOf(from)
  if (at < 0) return by === 1 ? stops[0] : stops[stops.length - 1]
  return stops[Math.min(stops.length - 1, Math.max(0, at + by))]
}

/** The first or the last row the keyboard stops at. */
export function endRow(rows: readonly DockRow[], end: 'first' | 'last'): string | null {
  const stops = stopsOf(rows)
  return (end === 'first' ? stops[0] : stops[stops.length - 1]) ?? null
}

/**
 * Where the keyboard is after the list changed under it: on the same row while it is there; else on the row
 * that took its place (the one now where it was among `before`, the stops of the list as it was), or the last
 * one when it was at the end. With no finding left that is the list's empty state. Null when the keyboard was
 * nowhere.
 */
export function rowAfterChange(before: readonly string[], rows: readonly DockRow[], key: string | null): string | null {
  if (key === null) return null
  const stops = stopsOf(rows)
  if (stops.includes(key)) return key
  if (stops.length === 0) return null
  const was = before.indexOf(key)
  return stops[Math.min(stops.length - 1, Math.max(0, was))]
}

/**
 * The rows a row holds under it, as places in the list: for the heading of a group, its findings and their
 * names; for a finding, its names. `from` is the row itself, `to` the last row it holds (itself when it holds
 * none). Null for a row that is not there. What unfolding brings into view.
 */
export function blockOf(rows: readonly DockRow[], key: string): { from: number; to: number } | null {
  const from = rows.findIndex((row) => row.key === key)
  if (from < 0) return null
  const head = rows[from]
  let to = from
  while (to + 1 < rows.length) {
    const next = rows[to + 1]
    const held = head.type === 'group' ? next.type === 'finding' || next.type === 'name' : head.type === 'finding' && next.type === 'name'
    if (!held) break
    to += 1
  }
  return { from, to }
}

/* ------------------------------------------------------- the fixes beside a row */

/** A control at the end of a finding's row, in the order the arrow keys go through them. */
export type RowControl =
  /** A fix as a button: a menu of its choices when it has any. `lead`: the first one, the one `build.fix` applies. */
  | { type: 'fix'; fix: Fix; lead: boolean }
  /** "More": the fixes the row has no room for. */
  | { type: 'more'; fixes: readonly Fix[] }
  /** "Show them" or "Hide them": the names of what the finding stands for. */
  | { type: 'names'; unfolded: boolean }

/**
 * The controls of a finding's row when `shown` of its fixes fit: those fixes, "More" for the rest, and the
 * button that unfolds the names. The first fix is always shown.
 */
export function rowControls(row: FindingRow, shown: number): RowControl[] {
  const { fixes } = row.finding
  const count = fixes.length === 0 ? 0 : Math.min(fixes.length, Math.max(1, Number.isFinite(shown) ? Math.floor(shown) : fixes.length))
  const controls: RowControl[] = fixes.slice(0, count).map((fix, index) => ({ type: 'fix', fix, lead: index === 0 }))
  if (count < fixes.length) controls.push({ type: 'more', fixes: fixes.slice(count) })
  if (row.unfolds) controls.push({ type: 'names', unfolded: row.unfolded })
  return controls
}

/**
 * What was measured of one row, in px. The row is laid out in fractions of a px and a hair too few cuts a
 * word short, so whoever measures rounds every width but the room up to a whole px.
 */
export interface RowWidths {
  /** The room the sentence and the controls share: the row without its mark and its padding. */
  room: number
  /** The sentence at its full width, with the words about where the finding is and the space before them. */
  sentence: number
  /** Each fix as a button, in order. */
  fixes: readonly number[]
  /** The button "More". */
  more: number
  /** The button that unfolds the names; 0 when the row has none. */
  names: number
  /** The space between two controls, and between the sentence and the first. */
  gap: number
}

/**
 * How many fixes a row has room for as buttons: as many as fit beside its whole sentence, and always the
 * first. The rest go into "More", whose own width counts. A row too narrow even for the sentence and the first
 * fix keeps both: the sentence is cut short there. What a row shows in a window of 1280 px or less is
 * `fixesShown`'s to say.
 */
export function fixesThatFit(widths: RowWidths): number {
  const { fixes, gap, room } = widths
  if (fixes.length === 0) return 0
  const names = widths.names > 0 ? widths.names + gap : 0
  let used = widths.sentence + names
  let fit = 0
  for (let index = 0; index < fixes.length; index++) {
    used += gap + fixes[index]
    if (used > room) break
    // The last fix needs no "More" after it, so it may fit where the one before it, with "More", did not.
    const rest = index < fixes.length - 1 ? gap + widths.more : 0
    if (used + rest <= room) fit = index + 1
  }
  return Math.max(1, fit)
}

/**
 * The widest window that is a narrow one, in px: the smaller of the two sizes the product is drawn for
 * (1280 × 720). There every row of the list reads the same way: its sentence, its first fix, "More".
 */
export const NARROW_WINDOW = 1280

/** True for a window `width` px wide in which a row keeps to its first fix. */
export function narrowWindow(width: number): boolean {
  return width <= NARROW_WINDOW
}

/**
 * How many fixes a row shows as buttons in a window `windowWidth` px wide (docs/design/ai-factory-spec.md,
 * 8.6: "At 1280 px a row keeps its sentence and its first fix and folds the others into 'More'"). In a narrow
 * window that is the first fix alone, whatever else would fit; in a wider one as many as fit beside the whole
 * sentence (`fixesThatFit`). A row with one fix shows it in any window, and has no "More".
 */
export function fixesShown(widths: RowWidths, windowWidth: number): number {
  if (widths.fixes.length === 0) return 0
  return narrowWindow(windowWidth) ? 1 : fixesThatFit(widths)
}

/* ------------------------------------------------------------------- the words */

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** What a shape or a connector is called in the list of names under a finding. */
export function nameOfRef(doc: ArchDocument, ref: NodeRef | EdgeRef): string {
  if ('node' in ref) return oneLine(nodeOf(doc, ref)?.label ?? '') || 'A shape with no name'
  const content = diagramOf(doc, ref.diagram)
  const edge = content && Object.hasOwn(content.edges, ref.edge) ? content.edges[ref.edge] : undefined
  if (!edge) return 'A connector'
  const label = oneLine(edge.label)
  if (label) return label
  const end = (id: ID) => oneLine(nodeOf(doc, { node: id, diagram: ref.diagram })?.label ?? '') || 'a shape with no name'
  return `${end(edge.source.nodeId)} to ${end(edge.target.nodeId)}`
}

/**
 * What a row says after its sentence when the finding is not in plain view (8.5, "How the list behaves"): "in
 * Inside CI" for one in the diagram inside a shape, "on the hidden layer Delivery" for one on a layer the
 * person hid, both when both hold. Empty for a finding in view, and for one about a scenario.
 */
export function whereWords(doc: ArchDocument, finding: Finding): string {
  const { at } = finding
  if ('scenario' in at) return ''
  const parts: string[] = []
  if (at.diagram) {
    const diagrams = subDiagramsOf(doc)
    const name = Object.hasOwn(diagrams, at.diagram) ? oneLine(diagrams[at.diagram].name) : ''
    parts.push(name ? `in ${name}` : 'in the diagram inside a shape')
  }
  const content = diagramOf(doc, at.diagram)
  if (content) {
    const edge = 'edge' in at && Object.hasOwn(content.edges, at.edge) ? content.edges[at.edge] : undefined
    const nodeId = 'node' in at ? at.node : edge?.source.nodeId
    const node = nodeId !== undefined && Object.hasOwn(content.nodes, nodeId) ? content.nodes[nodeId] : undefined
    const layer = node ? content.layers.find((candidate) => candidate.id === node.layerId) : undefined
    if (layer && !layer.visible) parts.push(`on the hidden layer ${oneLine(layer.name) || 'with no name'}`)
  }
  return parts.join(', ')
}

/**
 * The line of the dock about the run on the stage: "From this run: Done in 58 min, $2.31. Work came to 21 of
 * 42 shapes." How the run ended is the strip's own headline (`runHeadline`, docs/design/ai-factory-spec.md,
 * 2.5), word for word and with its capital: one sentence for each thing said, never a second wording of it. The
 * count is of the shapes of the main diagram that take part, and of those the record says work arrived at.
 * `graph` is the graph the run was worked out on: for a run of one inner diagram alone, that diagram is its
 * main one.
 */
export function runLine(run: FactoryRun, graph: FactoryGraph): string {
  const headline = runHeadline(run, graph)
  const ended = /[.…!?]$/.test(headline) ? headline : `${headline}.`
  let part = 0
  let reached = 0
  for (const station of graph.stations.values()) {
    // Inside no other shape: a shape of the diagram the run starts in.
    if (station.parent !== null || !takesPart(station)) continue
    part += 1
    const totals = Object.hasOwn(run.stations, station.id) ? run.stations[station.id] : undefined
    if (totals && totals.arrived > 0) reached += 1
  }
  if (part === 0) return `From this run: ${ended}`
  return `From this run: ${ended} Work came to ${reached} of ${part} ${part === 1 ? 'shape' : 'shapes'}.`
}

/** What the list says when it has no row to show. */
export interface EmptyWords {
  title: string
  hint: string
  /** The one action offered: try the factory (`run.toggle`), or open the examples (`file.examples`); none on a picture, where Play starts no run. */
  action: 'try' | 'examples' | null
  /** The hint goes on with the key that tries the factory ("Press Space to try it."): work has somewhere to start. */
  invites: boolean
}

/** Up to four shapes are named, more are counted, as the lines that read the drawing do ("6 shapes"). */
function namedOrCounted(stations: readonly Station[]): string {
  if (stations.length > NAMES_AFTER) return `${stations.length} shapes`
  return listNames(stations.map((station) => oneLine(station.label) || 'a shape with no name'))
}

/**
 * The empty state of the list (8.6). On a diagram where no shape takes part in a run (none at all, or only
 * notes, zones and texts) there is nothing to check: "Nothing to check yet". Else "Nothing to fix", with where
 * work starts and where it can get to in the diagram on the stage, said as the lines above it say it
 * (`readDrawing`): in reading order, more than four counted, a comma after a list of starts, and "Nothing
 * starts work yet." for as long as those lines say so (`nothingStarts`). On a drawing marked as a picture, where
 * its stories play, and nothing to try.
 */
export function emptyWords(doc: ArchDocument, graph: FactoryGraph): EmptyWords {
  if (!Object.values(doc.nodes).some((node) => resolveNodeFactory(doc, node).role !== 'none')) {
    return { title: 'Nothing to check yet', hint: 'Draw a few parts, or open an example.', action: 'examples', invites: false }
  }
  // A picture is not tried here: the line of the mark stands in place of how the drawing runs, and this hint is of its kind.
  if (notMeantToRun(doc)) return { title: 'Nothing to fix', hint: STORIES_PLAY_IN_STORY, action: null, invites: false }
  const scope = scopeOf(doc)
  const starts = readingOrder(doc, startsOf(graph, scope))
  // A shape that only stands in as the start is not one, and the list says so as a thing to fix, until a
  // person says that it is meant to start work: then it is named here as in the lines above.
  if (starts.length === 0 || (scope === '' && nothingStarts(doc, graph))) {
    return { title: 'Nothing to fix', hint: 'Nothing starts work yet.', action: 'try', invites: false }
  }
  const ends = readingOrder(doc, endsOf(graph, scope))
  const from = namedOrCounted(starts)
  // The comma keeps the "and" of a list of starts apart from the "and" of the sentence.
  const comma = starts.length > 1 && starts.length <= NAMES_AFTER ? ',' : ''
  const hint = ends.length === 0 ? `Work starts at ${from}.` : `Work starts at ${from}${comma} and can reach ${namedOrCounted(ends)}.`
  return { title: 'Nothing to fix', hint, action: 'try', invites: true }
}

/** The words on the button that unfolds a finding into the names of what it stands for. */
export function namesWords(unfolded: boolean): string {
  return unfolded ? 'Hide them' : 'Show them'
}
