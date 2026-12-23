import { DEFAULT_EDGE_STYLE } from '../../model/defaults'
import { edgeLookForRole, relookDefaults, resolveEdgeFactory, resolveNodeFactory } from '../../model/factory'
import { headFieldsSaid } from '../../model/headsSaid'
import type { DiagramContent, EdgeFactory, EdgeItem, EdgePatch, EdgeStyle, ID, LinkRole } from '../../model/types'
import { isOutcomeName } from '../../model/validate'
import type { FactoryGraph, Link } from '../engine/types'
import { outcomeWords } from '../words'
import { isReadOrWritten } from './usual'

/**
 * What changes when a person says what a connector is (docs/design/ai-factory-build.md, 7.6, rules 2 to 5).
 * Nothing is stored when a connector is drawn: its role is read from the drawing until a person chooses one,
 * and the look it is drawn with is its role's (core 11, row 9). Each function returns a patch for
 * `updateEdge`; a field of `factory` that is `undefined` is removed from the connector. Pure: no React, no store.
 *
 * `roleChange` is the patch of the one connector; `roleChanges` is that and the look of the other connectors
 * that read otherwise once it is laid, which is what "This is" writes.
 */

/** The four things a connector can be, in the order "This is" shows them and Shift+5 steps through. */
export const ROLE_ORDER: readonly LinkRole[] = Object.freeze(['flow', 'call', 'uses', 'link'] as const)

/** The role after this one: a hand-off, a call, a use, a relation, and a hand-off again. */
export function nextRole(role: LinkRole): LinkRole {
  const at = ROLE_ORDER.indexOf(role)
  return ROLE_ORDER[(at + 1) % ROLE_ORDER.length]
}

/** The parts of a connector's look that say what it is. Its colour, its opacity and its route are the person's alone. */
type RoleLook = Pick<EdgeStyle, 'dash' | 'width' | 'arrowStart' | 'arrowEnd'>
const LOOK_KEYS: ReadonlyArray<keyof RoleLook> = ['dash', 'width', 'arrowStart', 'arrowEnd']

/** The look a connector of that role is made with: the look every connector starts from, with the role's own over it. */
function lookOf(role: LinkRole): RoleLook {
  const look = { ...DEFAULT_EDGE_STYLE, ...edgeLookForRole(role) }
  return { dash: look.dash, width: look.width, arrowStart: look.arrowStart, arrowEnd: look.arrowEnd }
}

/** True when the connector has that look, but for the ends somebody chose for it (`EdgeItem.headsSaid`): those are held against nothing. */
function looksLike(edge: EdgeItem, look: RoleLook): boolean {
  const chosen: readonly string[] = headFieldsSaid(edge)
  return LOOK_KEYS.every((key) => chosen.includes(key) || edge.style[key] === look[key])
}

/**
 * The patch that makes a connector what the person chose (rule 2). The role is stored, also when it is what
 * the drawing already said: from then on the connector no longer follows the drawing. The fields of the role
 * it had are dropped: `on`, `share` and `only` (what a hand-off is taken for, how often, and by which kind of
 * work) when it stops being a hand-off; `times`, `parks` and `share` (how often the call is made) when it stops
 * being a call. It takes the look of the new role when its look was still the
 * look of the role it had, or the look every connector is made with (a drawing from before roles had looks);
 * a look the person changed is left alone. An end somebody chose is no such change: the person now chooses what
 * the connector is, so it takes the ends of the new role with the rest of the look and the choice of the end is
 * given back (`headsSaid` goes: the ends follow again). A use or a relation that becomes a hand-off or a call gets its data
 * flow in Basic back when it was still off, as a use and a relation are made (a use made a hand-off carries
 * packets in Basic again). A hand-off or a call that becomes a use or a relation keeps its data flow as it is:
 * turned off, the drawing would read the connector as a relation once the role is no longer stored (a connector
 * whose data flow is off is one), and "Use the usual" would no longer lead back to the hand-off it was. A label
 * that was only the word of the outcome it was taken for goes with that outcome, as `onChange(edge, '')` takes
 * it away: the label is how a branch is seen on the stage.
 */
export function roleChange(content: DiagramContent, edge: EdgeItem, role: LinkRole): EdgePatch {
  const had = resolveEdgeFactory(content, edge).role
  const factory: Partial<EdgeFactory> = { role }
  if (had !== role) {
    if (had === 'flow') Object.assign(factory, { on: undefined, share: undefined, only: undefined })
    if (had === 'call') Object.assign(factory, { times: undefined, parks: undefined, share: undefined })
  }
  const patch: EdgePatch = { factory }
  if (had === 'flow' && role !== 'flow' && edge.label !== '' && labelIsOutcome(edge)) patch.label = ''
  if (had !== role && (looksLike(edge, lookOf(had)) || looksLike(edge, lookOf('flow')))) {
    const look = lookOf(role)
    const style: Partial<EdgeStyle> = {}
    for (const key of LOOK_KEYS) if (edge.style[key] !== look[key]) Object.assign(style, { [key]: look[key] })
    if (Object.keys(style).length > 0) patch.style = style
    if (edge.headsSaid !== undefined) patch.headsSaid = undefined
  }
  // A use or a relation is made with its data flow in Basic off, but for a relation between two shapes that both
  // stay out of a run (`connectDefaults`). Made a hand-off or a call
  // while it still is off, it carries packets in Basic again; one a person turned on
  // is on already. The other way is left as it is: see the comment over this function.
  if (had !== role && !carriesData(had) && carriesData(role) && edge.flow?.enabled === false) patch.flow = { enabled: true }
  return patch
}

/** A connector with a patch laid over it, as the store lays one: the look and the data flow merged, a run property that is `undefined` removed. */
export function withPatch(edge: EdgeItem, patch: EdgePatch): EdgeItem {
  const { style, flow, source, target, factory, ...rest } = patch
  const next: EdgeItem = { ...edge, ...rest, style: { ...edge.style, ...style } }
  if (next.headsSaid === undefined) delete next.headsSaid
  if (flow) next.flow = { ...edge.flow, ...flow } as EdgeItem['flow']
  if (source) next.source = { ...edge.source, ...source }
  if (target) next.target = { ...edge.target, ...target }
  if (factory) {
    const bag: Record<string, unknown> = { ...edge.factory }
    for (const [key, value] of Object.entries(factory)) {
      if (value === undefined) delete bag[key]
      else bag[key] = value
    }
    if (Object.keys(bag).length > 0) next.factory = bag
    else delete next.factory
  }
  return next
}

/**
 * What ELSE changes when connectors are patched: connectors hang on one
 * another, so a role that is chosen or taken away can change what others are in a run, however far away. A
 * call into a gateway is a hand-off once the gateway hands work on, and it should not go on looking like a
 * call. `patches`: the patch of each connector that is being changed, by its id, as `roleChange` gave it.
 *
 * The answer is a patch for every OTHER connector that reads otherwise with those patches laid over the
 * diagram and still has exactly the look and the data flow it was made with: the look (and the data flow) of
 * what it is now. Which connectors, and what each gets, is the model's to say (`relookDefaults`, the one
 * implementation): a look a person changed is kept, and so is a role that is stored and stays. No role is
 * stored by it. Whoever lays the patches lays these too, in the same undo step.
 */
export function relookOthers(content: DiagramContent, patches: Readonly<Record<ID, EdgePatch>>): Record<ID, EdgePatch> {
  const edges = { ...content.edges }
  let any = false
  for (const [id, patch] of Object.entries(patches)) {
    if (!Object.hasOwn(content.edges, id)) continue
    edges[id] = withPatch(content.edges[id], patch)
    any = true
  }
  const out: Record<ID, EdgePatch> = {}
  if (!any) return out
  const looks = relookDefaults(content, { ...content, edges })
  for (const [id, look] of Object.entries(looks)) if (!Object.hasOwn(patches, id)) out[id] = look
  return out
}

/**
 * The other hand-offs that leave the same shape for the same outcome: the ones a hand-off is taken beside. None
 * for a connector that is no hand-off, and for one out of a shape that sends every way on a copy, which weighs
 * nothing against anything.
 */
export function handOffsBeside(content: DiagramContent, edge: EdgeItem): EdgeItem[] {
  const mine = resolveEdgeFactory(content, edge)
  if (mine.role !== 'flow') return []
  const source = Object.hasOwn(content.nodes, edge.source.nodeId) ? content.nodes[edge.source.nodeId] : undefined
  if (!source || resolveNodeFactory(content, source).sends === 'all') return []
  return Object.values(content.edges).filter((other) => {
    if (other.id === edge.id || other.source.nodeId !== edge.source.nodeId) return false
    const theirs = resolveEdgeFactory(content, other)
    return theirs.role === 'flow' && theirs.on === mine.on
  })
}

/**
 * Everything that changes when a person says what connectors are, by connector: for each of `edgeIds` the patch
 * of `roleChange` (each read as it was before any of them changed), and for every other connector that reads
 * otherwise for it the patch of `relookOthers`. One `updateEdge` for each entry, all in one undo step, is the
 * whole of "This is". An id the diagram does not have is skipped.
 */
export function roleChanges(content: DiagramContent, edgeIds: readonly ID[], role: LinkRole): Record<ID, EdgePatch> {
  const patches: Record<ID, EdgePatch> = {}
  for (const id of edgeIds) if (Object.hasOwn(content.edges, id)) patches[id] = roleChange(content, content.edges[id], role)
  return { ...patches, ...relookOthers(content, patches) }
}

/**
 * Whether a connector of that role is made with its data flow on (`connectDefaults` of the model): a hand-off
 * and a call carry packets in Basic; a use and a relation carry none, but for a relation between two shapes that
 * both stay out of a run.
 */
function carriesData(role: LinkRole): boolean {
  return role === 'flow' || role === 'call'
}

/** True when a connector's label is nothing, or still the word of the outcome it is taken for. */
function labelIsOutcome(edge: EdgeItem): boolean {
  const label = edge.label.replace(/\s+/g, ' ').trim().toLowerCase()
  if (label === '') return true
  const on = edge.factory?.on
  return typeof on === 'string' && on !== '' && (label === outcomeWords(on) || label === on.toLowerCase())
}

/**
 * The patch that makes a hand-off the way for one outcome; '' for any way that has no connector of its own,
 * which is the usual and so stores nothing. The connector's label follows when it was empty or still the word
 * of the outcome it had: the label is how a branch is seen on the stage. A name an outcome cannot have changes
 * nothing.
 */
export function onChange(edge: EdgeItem, on: string): EdgePatch {
  const name = typeof on === 'string' ? on.trim() : ''
  if (name !== '' && !isOutcomeName(name)) return {}
  const patch: EdgePatch = { factory: { on: name === '' ? undefined : name } }
  if (labelIsOutcome(edge)) {
    const label = name === '' ? '' : outcomeWords(name)
    if (label !== edge.label) patch.label = label
  }
  return patch
}

/**
 * True for a call into a store, a record of what happened, a registry, a database, a table, a cache or storage: the
 * connector "Reads" and "Writes" are offered for (rule 4). What such a shape is, is said once, by `isReadOrWritten`.
 */
export function isStoreCall(link: Link, graph: FactoryGraph): boolean {
  if (link.role !== 'call') return false
  const to = graph.stations.get(link.to)
  return to !== undefined && isReadOrWritten(to)
}

/**
 * The patch that makes a call into a store a write (it carries "memory write") or a read ("context read").
 * `record`: the store is a record of what happened (Traces, an audit log), which is written with a trace.
 */
export function readWriteChange(writes: boolean, record = false): EdgePatch {
  return { factory: { carries: writes ? (record ? 'trace' : 'memory') : 'context' } }
}
