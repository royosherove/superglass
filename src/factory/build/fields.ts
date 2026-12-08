/**
 * What the other views borrow from Build to edit a run number (docs/design/ai-factory-spec.md, 8.4): the fields
 * of a shape or a connector, so that a number has one name, one unit and one way of being typed in the whole
 * product. Pure. `RunFieldRow`, the component that draws one, is in `src/ui/factory/build/panel/fields.tsx`.
 *
 * Imported by this file's path, not through the folder's `index.ts`: that exports the `RunField` and
 * `runFields` of usual.ts, the rows Build's own panel stands on, which have another shape. The fields here ARE
 * those rows: which lead, their order, their labels, units, limits and choices are usual.ts's, said once.
 */
import { callKind } from '../../model/factory'
import type { ArchDocument, EdgeItem, NodeItem, WorkKindId } from '../../model/types'
import { diagramOf } from '../advice/read'
import type { FactoryGraph, Link, Station } from '../engine'
import { isOwn, moreFields, runFields as leadingFields, usualOf, usualOfEdge } from './usual'
import type { RunField as Row } from './usual'
import { SPAN_LADDER } from './words'

export interface RunField {
  /** A field of `NodeFactory` or `EdgeFactory`. */
  key: string
  /** "At once", "Takes". */
  label: string
  /** "people", "agents", "runs", "calls", "machines": always as for several. Whoever draws it says "1 agent". */
  unit?: string
  /**
   * 'select': one of `options`. 'kind': a kind of work, `options` holding the kinds' ids. A choice of yes or
   * no ("After a crash") is a 'select' whose options are 1 and 0, while `value` and `usual` stay the true or
   * false the model holds: `RunFieldRow` shows the one for the other and hands a true or false back.
   */
  kind: 'count' | 'span' | 'share' | 'money' | 'tokens' | 'select' | 'switch' | 'outcomes' | 'kind'
  /**
   * The value in force, the usual one for what the shape is, and whether a person set it. With nothing set the
   * two are the same thing, said the same way: a call that does not say what it carries has the kind of what is
   * called in both (the kind's id, never the '' a file keeps for it).
   */
  value: unknown
  usual: unknown
  set: boolean
  /** The least and the most a file holds: seconds, a count, dollars, tokens, a share from 0 to 1. None for a choice, a kind and a switch. */
  min?: number
  max?: number
  /** The ladder the arrow keys step along. */
  steps?: readonly number[]
  /** For a kind of work an entry also carries the kind's `color` and `glyph` (`KindOption`), for its small tile. */
  options?: ReadonlyArray<{ value: string | number; label: string }>
  /** What 0 reads as: "no limit", "never", "for ever". For outcomes: what no outcomes read as. */
  zero?: string
  /** The line under the row: the office hours in words, what a share comes to, what a connector means. */
  hint?: string
}

/** A choice of a field of kind 'kind': a kind of work with what its tile looks like. '' (the first entry, in words) has neither. */
export interface KindOption {
  value: string
  label: string
  color?: string
  glyph?: string
}

/** The shape a station was read from, in the document it was read from; undefined when that document does not have it. */
function nodeOf(doc: ArchDocument, station: Station): NodeItem | undefined {
  const nodes = diagramOf(doc, station.diagram)?.nodes
  return nodes !== undefined && Object.hasOwn(nodes, station.nodeId) ? nodes[station.nodeId] : undefined
}

function edgeOf(doc: ArchDocument, link: Link): EdgeItem | undefined {
  const edges = diagramOf(doc, link.diagram)?.edges
  return edges !== undefined && Object.hasOwn(edges, link.edgeId) ? edges[link.edgeId] : undefined
}

function isLink(target: Station | Link): target is Link {
  return 'edgeId' in target
}

const KINDS: Readonly<Record<Row['kind'], RunField['kind']>> = {
  count: 'count',
  span: 'span',
  share: 'share',
  money: 'money',
  tokens: 'tokens',
  choice: 'select',
  workKind: 'kind',
  outcomes: 'outcomes',
  switch: 'switch',
}

/** The choices of a row as a field has them: true and false as 1 and 0, a kind of work with its colour and glyph. */
function optionsOf(row: Row, graph: FactoryGraph): RunField['options'] {
  if (row.options === undefined) return undefined
  if (row.kind === 'workKind') {
    return row.options.map((option): KindOption => {
      const id = String(option.value)
      const kind = graph.kinds.get(id)
      return kind ? { value: id, label: option.label, color: kind.color, glyph: kind.glyph } : { value: id, label: option.label }
    })
  }
  return row.options.map((option) => ({ value: typeof option.value === 'boolean' ? (option.value ? 1 : 0) : option.value, label: option.label }))
}

/**
 * The kind of work a call carries when its connector does not say: the kind of what is called, as the engine
 * reads it into the link (R9). Undefined when the document does not have the shape the call ends at.
 */
function usualCallKind(link: Link, graph: FactoryGraph, doc: ArchDocument): WorkKindId | undefined {
  const to = graph.stations.get(link.to)
  if (to === undefined) return undefined
  const content = diagramOf(doc, to.diagram)
  const node = nodeOf(doc, to)
  return content && node ? callKind(content, node) : undefined
}

/**
 * The fields of a shape or a connector: those that lead for what it is, and the rest (behind "More" in the
 * Design tab), each in the order of the Design tab.
 *
 * `value` is the value in force: the station's or the link's. A station does not say what is stored on its
 * shape, so `usual` and `set` need the document the graph was read from: with `doc`, `usual` is what the shape
 * or the connector has with nothing set on it (`usualOf`, `usualOfEdge`) and `set` whether a person set it
 * (`isOwn`). Without it (or with a document that does not have the shape), `usual` is the value in force and
 * `set` is false: nothing is known to be anybody's own. Either way a field nobody set has the same thing in
 * `value` and in `usual`: for what a call carries that is the kind of what is called, by its id.
 */
export function runFields(target: Station | Link, graph: FactoryGraph, doc?: ArchDocument): { first: RunField[]; more: RunField[] } {
  const bag = target as unknown as Record<string, unknown>
  let usual: Record<string, unknown> | null = null
  let item: NodeItem | EdgeItem | undefined
  if (doc !== undefined) {
    if (isLink(target)) {
      const edge = edgeOf(doc, target)
      const content = diagramOf(doc, target.diagram)
      if (edge && content) {
        item = edge
        usual = usualOfEdge(content, edge) as unknown as Record<string, unknown>
      }
    } else {
      const node = nodeOf(doc, target)
      const content = diagramOf(doc, target.diagram)
      if (node && content) {
        item = node
        usual = usualOf(content, node) as unknown as Record<string, unknown>
      }
    }
  }
  const field = (row: Row): RunField => {
    const key: string = row.key
    const value = bag[key]
    const set = item !== undefined && isOwn(item, key)
    let usually = usual !== null && Object.hasOwn(usual, key) ? usual[key] : value
    // A file keeps '' for "the kind of what is called", and the link has that kind itself: the usual says it as the link does.
    if (key === 'carries' && usually === '' && doc !== undefined && isLink(target) && target.role === 'call') usually = usualCallKind(target, graph, doc) ?? (set ? usually : value)
    const out: RunField = { key, label: row.label, kind: KINDS[row.kind], value, usual: usually, set }
    if (row.unit !== undefined) out.unit = row.unit
    // A choice, a kind and a switch have no least and no most (usual.ts says 0 and 0 for them).
    if (row.kind !== 'choice' && row.kind !== 'workKind' && row.kind !== 'switch') {
      out.min = row.min
      out.max = row.max
    }
    if (row.kind === 'span') out.steps = SPAN_LADDER
    const options = optionsOf(row, graph)
    if (options !== undefined) out.options = options
    if (row.zero !== undefined) out.zero = row.zero
    if (row.hint !== undefined) out.hint = row.hint
    return out
  }
  return { first: leadingFields(target, graph, true).map(field), more: moreFields(target, graph, true).map(field) }
}
