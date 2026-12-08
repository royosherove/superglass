import type { FactoryGraph, Link, Station } from '../../../../factory/engine/types'
import { createWhatIf } from '../../../../model/factory'
import type { EdgeFactory, EdgeRef, ID, LinkId, NodeFactory, NodeRef, Scenario, ScenarioChange, Seconds, StationId, WhatIf } from '../../../../model/types'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { fieldWords, isSkipped, linkOf, stationsOf, timesWords, whatIfName } from './words'

/**
 * What a what-if is (docs/design/ai-factory-spec.md, 10.6, the nine rules; the view's own design, 4.1, 4.6 and
 * 11.1, for what the specification leaves as it was built): a name and a list of changes kept in its scenario,
 * and the rules for putting a change in and taking it out. The functions that change one take a draft of the
 * scenario (they run inside `useDoc.updateScenario(id, (draft) => …)`). A new what-if gets its id from
 * `createWhatIf` of src/model/factory, the one giver of ids (3.2). Pure: no React, no store.
 *
 * Nobody else in the view knows where the list is kept: it is read through `kept` and written through `keeping`
 * and `emptied`, and nowhere else.
 */

/** A named set of changes to try on a scenario: "A second reviewer". Each change holds for the whole run. The model's type. */
export type { WhatIf }

/** What a change made on the stage names: one shape or one connector. */
export type Target = NodeRef | EdgeRef

/** The number in force for a field (4.1, rule 8), where it comes from, and what is drawn. */
export interface InForce {
  value: unknown
  from: 'whatIf' | 'scenario' | 'drawn'
  drawn: unknown
}

/** What a file keeps of what-ifs (11.1): so many in a scenario, so many changes in each, a name this long. The validator's own numbers. */
export const WHAT_IF_LIMITS = { whatIfs: FACTORY_LIMITS.whatIfs, changes: FACTORY_LIMITS.whatIfChanges, name: FACTORY_LIMITS.whatIfName } as const

export { isSkipped, linkOf, stationsOf }

/* --------------------------------------------------------- where the list is kept */

const NONE: readonly WhatIf[] = Object.freeze([])

/** The scenario's what-ifs as they are kept (`scenario.whatIfs`), or undefined when it has none. The one place that reads them. */
function kept(scenario: Scenario): WhatIf[] | undefined {
  const list = scenario.whatIfs
  return Array.isArray(list) ? list : undefined
}

/** The list to write to, made when the scenario has none yet. The one place that makes it. */
function keeping(draft: Scenario): WhatIf[] {
  if (!Array.isArray(draft.whatIfs)) draft.whatIfs = []
  return draft.whatIfs
}

/** A scenario left with no what-if has no list, as a file keeps it. */
function emptied(draft: Scenario): void {
  if (Array.isArray(draft.whatIfs) && draft.whatIfs.length === 0) delete draft.whatIfs
}

/** The what-ifs of a scenario, in their order. The same empty list for every scenario that has none. */
export function whatIfsOf(scenario: Scenario): readonly WhatIf[] {
  return kept(scenario) ?? NONE
}

/** One what-if of a scenario; null for "No what-if" and for an id the scenario does not have. */
export function whatIfOf(scenario: Scenario, id: ID | null): WhatIf | null {
  if (id === null) return null
  return kept(scenario)?.find((whatIf) => whatIf.id === id) ?? null
}

/* ------------------------------------------------------------------ plain data */

/** A copy that shares nothing with what it was made from. What it is given may be a draft. */
function copyOf<T>(value: T): T {
  if (Array.isArray(value)) return value.map((one) => copyOf(one)) as T
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, one] of Object.entries(value)) if (one !== undefined) out[key] = copyOf(one)
    return out as T
  }
  return value
}

/** A change as a what-if holds it: for the whole run, so with no start and no end. */
function wholeRun(change: ScenarioChange): ScenarioChange {
  const out: ScenarioChange = { target: copyOf(change.target), set: copyOf(change.set ?? {}) }
  if (change.say) out.say = change.say
  return out
}

function clipName(name: string): string {
  return name.length > WHAT_IF_LIMITS.name ? name.slice(0, WHAT_IF_LIMITS.name).trimEnd() : name
}

/** Whether two values of a property are the same: numbers to a billionth, maps name by name in their order. */
function same(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    const left = Object.entries(a)
    const right = Object.entries(b)
    return left.length === right.length && left.every(([name, value], index) => name === right[index][0] && same(value, right[index][1]))
  }
  return a === b
}

/* ---------------------------------------------------------------- what is named */

/** How a change names this shape. */
export function nodeRefOf(station: Pick<Station, 'nodeId' | 'diagram'>): NodeRef {
  return station.diagram === null ? { node: station.nodeId } : { node: station.nodeId, diagram: station.diagram }
}

/** How a change names this connector. */
export function edgeRefOf(link: Pick<Link, 'edgeId' | 'diagram'>): EdgeRef {
  return link.diagram === null ? { edge: link.edgeId } : { edge: link.edgeId, diagram: link.diagram }
}

function sameTarget(a: ScenarioChange['target'] | undefined, b: ScenarioChange['target'] | undefined): boolean {
  if (!a || !b) return false
  if ('node' in a) return 'node' in b && a.node === b.node && (a.diagram ?? null) === (b.diagram ?? null)
  if ('edge' in a) return 'edge' in b && a.edge === b.edge && (a.diagram ?? null) === (b.diagram ?? null)
  return 'concept' in b && a.concept === b.concept
}

/** Whether a change that names `of` holds for the shape or connector `target`: it names it, or names its concept. */
function covers(graph: FactoryGraph, of: ScenarioChange['target'] | undefined, target: Target): boolean {
  if (!of) return false
  if (sameTarget(of, target)) return true
  if (!('concept' in of) || !('node' in target)) return false
  const station = stationsOf(graph, target)[0]
  return station !== undefined && station.concept === of.concept
}

/** What is drawn for a shape or a connector, every number resolved; null when it is not in the diagram. */
function drawnOf(graph: FactoryGraph, target: Target): Record<string, unknown> | null {
  const found = 'edge' in target ? linkOf(graph, target) : stationsOf(graph, target)[0]
  return found ? (found as unknown as Record<string, unknown>) : null
}

/** The shapes and connectors a what-if changes, each once. */
export function changedBy(whatIf: WhatIf, graph: FactoryGraph): { stations: StationId[]; links: LinkId[] } {
  const stations = new Set<StationId>()
  const links = new Set<LinkId>()
  for (const change of whatIf.changes ?? []) {
    const target = change?.target
    if (!target) continue
    if ('edge' in target) {
      for (const link of graph.links.values()) if (link.edgeId === target.edge && link.diagram === (target.diagram ?? null)) links.add(link.id)
    } else for (const station of stationsOf(graph, target)) stations.add(station.id)
  }
  return { stations: [...stations], links: [...links] }
}

/**
 * The shapes that send work of their own in a stream, in reading order: the entries of the main diagram, exactly
 * as the engine sends from them (R3; the specification's 3.2, a). The engine decides which those are, and this
 * only reads its answer: a shape that starts work by default and that no hand-off leaves is no entry and sends
 * nothing; a shape somebody made a source is one even when nothing leaves it; and where nothing starts work the
 * first shape stands in as the start. A source inside another shape's diagram is a doorway and sends nothing.
 */
export function sourcesOf(graph: FactoryGraph): Station[] {
  const out: Station[] = []
  for (const id of graph.entries) {
    const station = graph.stations.get(id)
    if (station && station.parent === null && station.role === 'source') out.push(station)
  }
  return out
}

/* --------------------------------------------------------------- what is in force */

const forWholeRun = (change: ScenarioChange): boolean => !((change.from ?? 0) > 0) && (change.until === undefined || change.until === null)

/**
 * What holds for a property with no what-if: the scenario's own change for the whole run, else what is drawn.
 * A change of the scenario's own for a while (a fault) is passed over: it is part of the situation, and what a
 * what-if is measured against is the number the run has outside it.
 */
function withoutWhatIf(graph: FactoryGraph, scenario: Scenario, target: Target, field: string, drawn: Record<string, unknown>): unknown {
  let value = drawn[field]
  for (const change of scenario.changes ?? []) {
    if (change?.set && field in change.set && forWholeRun(change) && covers(graph, change.target, target)) value = (change.set as Record<string, unknown>)[field]
  }
  return value
}

/** The share of the first outcome of a map of outcomes: what the card's "passed 80%" shows. */
function firstShare(outcomes: unknown): unknown {
  if (!outcomes || typeof outcomes !== 'object') return undefined
  return Object.values(outcomes)[0]
}

/**
 * The number in force for a property of a shape or connector (4.1, rule 8): the what-if's, else the scenario's
 * own change in force at the playhead `at` (the start when absent), else what is drawn. `field` is a property of
 * `NodeFactory` or `EdgeFactory`, or 'outcome' for the share of the first outcome. Null when the target is gone.
 */
export function inForce(graph: FactoryGraph, scenario: Scenario, whatIf: WhatIf | null, target: Target, field: string, at: Seconds = 0): InForce | null {
  const base = drawnOf(graph, target)
  if (!base) return null
  const name = field === 'outcome' ? 'outcomes' : field
  const read = (value: unknown): unknown => (field === 'outcome' ? firstShare(value) : value)
  const drawn = read(base[name])
  const held = whatIf?.changes ?? []
  for (let i = held.length - 1; i >= 0; i--) {
    const change = held[i]
    if (change?.set && name in change.set && covers(graph, change.target, target)) return { value: read((change.set as Record<string, unknown>)[name]), from: 'whatIf', drawn }
  }
  const own = scenario.changes ?? []
  for (let i = own.length - 1; i >= 0; i--) {
    const change = own[i]
    if (!change?.set || !(name in change.set) || !covers(graph, change.target, target)) continue
    if (at >= (change.from ?? 0) && at < (change.until ?? Infinity)) return { value: read((change.set as Record<string, unknown>)[name]), from: 'scenario', drawn }
  }
  return { value: drawn, from: 'drawn', drawn }
}

/* ------------------------------------------------------------ making and changing */

/**
 * Adds a what-if to the scenario and returns its id. With no name it is named by itself (rule 6). Its changes
 * hold for the whole run: a start or an end on one is left out. Returns '' and adds nothing when the scenario
 * already has as many what-ifs as a file keeps.
 */
export function addWhatIf(draft: Scenario, input: { name?: string; about?: string; changes?: ScenarioChange[]; play?: string }, graph: FactoryGraph): ID {
  if ((kept(draft)?.length ?? 0) >= WHAT_IF_LIMITS.whatIfs) return ''
  const changes = (input.changes ?? []).slice(0, WHAT_IF_LIMITS.changes).map(wholeRun)
  const about = input.about?.trim()
  const name = clipName(input.name?.trim() || whatIfName(changes, graph))
  const whatIf = createWhatIf(about ? { name, changes, about: about.slice(0, FACTORY_LIMITS.text) } : { name, changes })
  const play = playId(input.play)
  if (play !== undefined) whatIf.play = play
  keeping(draft).push(whatIf)
  return whatIf.id
}

/**
 * The thing to try a what-if was made by, as a file keeps it (`WhatIf.play`; ai-factory-toc.md, T5.4): an id
 * within the alphabet of ids that is no name every object has. Anything else is no id, and is left out.
 */
function playId(play: string | undefined): string | undefined {
  return typeof play === 'string' && /^[A-Za-z0-9_.:-]{1,80}$/.test(play) && !(play in Object.prototype) ? play : undefined
}

/**
 * Gives a what-if that was just made the name and the thing to try it was asked with (ai-factory-toc.md, T9.7):
 * a name is kept as a person's is (it no longer follows the changes), and `play` stays when a number of the
 * what-if is changed afterwards. What is absent, empty or no id leaves the what-if as it is.
 */
export function markWhatIf(draft: Scenario, id: ID, mark: { name?: string; play?: string }): void {
  const whatIf = whatIfOf(draft, id)
  if (!whatIf) return
  const name = clipName(mark.name?.replace(/\s+/g, ' ').trim() ?? '')
  if (name !== '') whatIf.name = name
  const play = playId(mark.play)
  if (play !== undefined) whatIf.play = play
}

/**
 * True when a what-if holds exactly these changes (ai-factory-toc.md, T5.4: such a what-if is used as it is by
 * the thing to try that would make them, and is that thing's): the same shapes and connectors, and for each the
 * same numbers. A change of a concept counts for every shape of it, the later change of a number over the
 * earlier, as a run reads them; a change for a while is none of a what-if's.
 */
export function holdsExactly(whatIf: WhatIf, changes: readonly ScenarioChange[], graph: FactoryGraph): boolean {
  const read = (list: readonly ScenarioChange[]): Map<string, Record<string, unknown>> | null => {
    const sets = new Map<string, Record<string, unknown>>()
    const put = (key: string, set: Record<string, unknown>): void => {
      sets.set(key, isSkipped(set) || isSkipped(sets.get(key) ?? {}) ? { ...set } : { ...sets.get(key), ...set })
    }
    for (const change of list) {
      const target = change?.target
      if (!target || !change.set) continue
      if (change.from !== undefined || change.until !== undefined) return null
      const set = change.set as Record<string, unknown>
      if (Object.keys(set).length === 0) continue
      if ('edge' in target) put(`edge ${target.diagram ?? ''}/${target.edge}`, set)
      else if ('node' in target) put(`node ${target.diagram ?? ''}/${target.node}`, set)
      else for (const station of stationsOf(graph, target)) put(`node ${station.diagram ?? ''}/${station.nodeId}`, set)
    }
    return sets
  }
  const held = read(whatIf.changes ?? [])
  const asked = read(changes)
  if (!held || !asked || held.size !== asked.size || asked.size === 0) return false
  for (const [key, set] of asked) {
    const other = held.get(key)
    if (!other || Object.keys(other).length !== Object.keys(set).length) return false
    for (const [field, value] of Object.entries(set)) if (!(field in other) || !same(other[field], value)) return false
  }
  return true
}

/**
 * The name a what-if got by itself follows its changes for as long as it still has that name (rule 6): its
 * first change in words. A load what-if may have the name of its load instead ("4 times the work", 4.6): that
 * name follows the load for as long as the what-if is nothing but a load, and goes when the what-if is emptied.
 * With more in it than a load the name stays, as the name a ready-made what-if brought does.
 */
function following(draft: Scenario, whatIf: WhatIf, graph: FactoryGraph, edit: () => void): void {
  const inWords = whatIf.name === whatIfName(whatIf.changes ?? [], graph)
  const forLoad = !inWords && namedForLoad(whatIf, draft, graph)
  edit()
  const changes = whatIf.changes ?? []
  if (inWords) whatIf.name = whatIfName(changes, graph)
  else if (forLoad) {
    const factor = loadFactor(whatIf, draft, graph)
    if (factor !== null) whatIf.name = nameOfLoad(factor, changes, graph)
    else if (changes.length === 0) whatIf.name = whatIfName(changes, graph)
  }
}

/**
 * One edit of the card (4.1, rules 1 to 3 and 6): `set` is what the shape or connector `target` should have.
 *
 * With `id` null ("No what-if" is on the stage) a what-if is made and named by itself. With an id the change
 * joins that what-if, or changes the numbers it already holds for the target. A number that is then what holds
 * without the what-if (the scenario's own change for the whole run, else what is drawn; a fault that touches
 * the number for a while does not count) leaves it; a what-if left with no change stays. "Skip it" is one
 * whole: it replaces what the what-if held for the shape, and the next number set there replaces it.
 *
 * Returns the id of the what-if the edit went into. '' when it went nowhere: the shape or connector is not in
 * the diagram, the what-if already holds as many changes as a file keeps, or none was made because the edit
 * changes nothing or the scenario can hold no more what-ifs.
 */
export function tryChange(draft: Scenario, id: ID | null, target: Target, set: Partial<NodeFactory> | Partial<EdgeFactory>, graph: FactoryGraph): ID {
  const drawn = drawnOf(graph, target)
  // Nothing can be tried on what is not in the diagram.
  if (!drawn) return ''
  const whatIf = whatIfOf(draft, id)
  const held = whatIf?.changes ?? []
  const others = held.filter((change) => !sameTarget(change?.target, target))

  // What the what-if holds for the target after the edit.
  let before: Record<string, unknown> = {}
  for (const change of held) if (sameTarget(change?.target, target)) before = { ...before, ...copyOf((change.set ?? {}) as Record<string, unknown>) }
  const incoming = copyOf(set as Record<string, unknown>)
  const skip = isSkipped(incoming)
  let next: Record<string, unknown> = skip || isSkipped(before) ? incoming : { ...before, ...incoming }

  // Rule 3: a number that holds anyway leaves the what-if.
  const holdsAnyway = (field: string): boolean => {
    for (let i = others.length - 1; i >= 0; i--) {
      const other = others[i]
      if (other?.set && field in other.set && covers(graph, other.target, target)) return same((other.set as Record<string, unknown>)[field], next[field])
    }
    return same(withoutWhatIf(graph, draft, target, field, drawn), next[field])
  }
  if (skip) {
    if (Object.keys(next).every(holdsAnyway)) next = {}
  } else for (const field of Object.keys(next)) if (holdsAnyway(field)) delete next[field]
  const holds = Object.keys(next).length > 0

  if (!whatIf) return holds ? addWhatIf(draft, { changes: [{ target, set: next }] }, graph) : ''

  const first = held.findIndex((change) => sameTarget(change?.target, target))
  // It holds as many changes as a file keeps: one more is not taken, and the caller is told so.
  if (holds && first < 0 && others.length >= WHAT_IF_LIMITS.changes) return ''
  following(draft, whatIf, graph, () => {
    if (!holds) {
      if (first >= 0) whatIf.changes = others
      return
    }
    const change: ScenarioChange = { target: copyOf(target), set: next }
    // It keeps its place in the list, unless a change on its concept comes later: then it goes last, so that it holds.
    const place = first < 0 ? others.length : held.slice(0, first).filter((one) => !sameTarget(one?.target, target)).length
    const later = others.slice(place).some((other) => covers(graph, other?.target, target))
    // The what-if holds exactly this already: nothing is written.
    if (!later && held.length === others.length + 1 && same(before, next)) return
    whatIf.changes = later ? [...others, change] : [...others.slice(0, place), change, ...others.slice(place)]
  })
  return whatIf.id
}

/** Takes what a what-if holds for these shapes and connectors out of it: they are as without the what-if again. */
export function resetTargets(draft: Scenario, id: ID, targets: readonly Target[], graph: FactoryGraph): void {
  const whatIf = whatIfOf(draft, id)
  if (!whatIf) return
  const held = whatIf.changes ?? []
  const left = held.filter((change) => !targets.some((target) => sameTarget(change?.target, target)))
  if (left.length === held.length) return
  following(draft, whatIf, graph, () => {
    whatIf.changes = left
  })
}

/** Takes one change out of a what-if, by its place in the list. */
export function removeChange(draft: Scenario, id: ID, index: number, graph: FactoryGraph): void {
  const whatIf = whatIfOf(draft, id)
  if (!whatIf || !Number.isInteger(index) || index < 0 || index >= (whatIf.changes ?? []).length) return
  following(draft, whatIf, graph, () => {
    whatIf.changes = whatIf.changes.filter((_, at) => at !== index)
  })
}

/** A name a person typed. It is never replaced after this (rule 6). An empty name changes nothing. */
export function renameWhatIf(draft: Scenario, id: ID, name: string): void {
  const whatIf = whatIfOf(draft, id)
  const text = clipName(name.trim())
  if (whatIf && text) whatIf.name = text
}

/** Rule 14: a copy with "copy" after its name, right after the one it was made from. Null when there is no such what-if, or no room for one more. */
export function duplicateWhatIf(draft: Scenario, id: ID): ID | null {
  const list = kept(draft)
  const at = list?.findIndex((whatIf) => whatIf.id === id) ?? -1
  if (!list || at < 0 || list.length >= WHAT_IF_LIMITS.whatIfs) return null
  const original = list[at]
  const tail = ' copy'
  const made = { name: `${original.name.slice(0, WHAT_IF_LIMITS.name - tail.length).trimEnd()}${tail}`, changes: (original.changes ?? []).map(wholeRun) }
  const copy = createWhatIf(original.about ? { ...made, about: original.about } : made)
  list.splice(at + 1, 0, copy)
  return copy.id
}

export function deleteWhatIf(draft: Scenario, id: ID): void {
  const list = kept(draft)
  const at = list?.findIndex((whatIf) => whatIf.id === id) ?? -1
  if (!list || at < 0) return
  list.splice(at, 1)
  emptied(draft)
}

/**
 * Rule 13, "Keep its changes in this scenario": the what-if's changes become the scenario's own, and the what-if is
 * gone. They go after the scenario's other changes for the whole run and before its changes for a while, so a
 * fault still wins while it is in force; what the scenario already said for the whole run about the same number
 * of the same shape is replaced. When the scenario would then hold more changes than a file keeps, nothing is
 * done.
 */
export function keepInScenario(draft: Scenario, id: ID): void {
  const whatIf = whatIfOf(draft, id)
  if (!whatIf) return
  let own = [...(draft.changes ?? [])]
  for (const change of whatIf.changes ?? []) {
    if (!change?.target || !change.set || Object.keys(change.set).length === 0) continue
    const set = change.set as Record<string, unknown>
    const whole = isSkipped(set)
    own = own.flatMap((one) => {
      if (!forWholeRun(one) || !sameTarget(one.target, change.target)) return [one]
      if (whole || isSkipped(one.set ?? {})) return []
      const rest = Object.fromEntries(Object.entries(one.set ?? {}).filter(([field]) => !(field in set)))
      return Object.keys(rest).length > 0 ? [{ ...one, set: rest }] : []
    })
    const firstForAWhile = own.findIndex((one) => !forWholeRun(one))
    own.splice(firstForAWhile < 0 ? own.length : firstForAWhile, 0, wholeRun(change))
  }
  if (own.length > FACTORY_LIMITS.changes) return
  draft.changes = own
  deleteWhatIf(draft, id)
}

/* ------------------------------------------------------------- into the drawing */

/**
 * "Reviewer is now 2 at once" for a change that sets how many work at once and nothing else, on a shape that
 * has a name; null for any other change, which is said in the what-if's own words.
 */
function nowAtOnce(change: ScenarioChange, graph: FactoryGraph): string | null {
  const set = change.set as Partial<NodeFactory>
  const station = stationsOf(graph, change.target)[0]
  const only = Object.keys(set)
  return only.length === 1 && only[0] === 'workers' && (set.workers ?? 0) > 0 && station.label ? `${station.label} is now ${fieldWords('workers', set.workers)}` : null
}

/**
 * Rule 12, writing a what-if into the drawing: what to write to the `factory` of each shape and connector the
 * what-if names (for a change on a concept: of every shape of that concept), and the toast: "Written into the
 * drawing: Coding agent is now 2 at once." A change whose shape or connector is gone is left out.
 */
export function adoptPatches(
  whatIf: WhatIf,
  graph: FactoryGraph,
): { nodes: Array<{ at: NodeRef; factory: Partial<NodeFactory> }>; edges: Array<{ at: EdgeRef; factory: Partial<EdgeFactory> }>; say: string } {
  const nodes = new Map<string, { at: NodeRef; factory: Record<string, unknown> }>()
  const edges = new Map<string, { at: EdgeRef; factory: Record<string, unknown> }>()
  const written: ScenarioChange[] = []
  const write = <R>(into: Map<string, { at: R; factory: Record<string, unknown> }>, key: string, at: R, set: Record<string, unknown>): void => {
    const patch = into.get(key)
    if (!patch) into.set(key, { at, factory: copyOf(set) })
    else patch.factory = isSkipped(set) || isSkipped(patch.factory) ? copyOf(set) : { ...patch.factory, ...copyOf(set) }
  }
  for (const change of whatIf.changes ?? []) {
    const target = change?.target
    const set = (change?.set ?? {}) as Record<string, unknown>
    if (!target || Object.keys(set).length === 0) continue
    if ('edge' in target) {
      const link = linkOf(graph, target)
      if (!link) continue
      write(edges, `${link.diagram ?? ''}:${link.edgeId}`, edgeRefOf(link), set)
    } else {
      const stations = stationsOf(graph, target)
      if (stations.length === 0) continue
      for (const station of stations) write(nodes, `${station.diagram ?? ''}:${station.nodeId}`, nodeRefOf(station), set)
    }
    written.push(change)
  }

  const onOneShape = written.length === 1 && nodes.size === 1 && edges.size === 0 ? nowAtOnce(written[0], graph) : null
  return {
    nodes: [...nodes.values()] as Array<{ at: NodeRef; factory: Partial<NodeFactory> }>,
    edges: [...edges.values()] as Array<{ at: EdgeRef; factory: Partial<EdgeFactory> }>,
    say: written.length === 0 ? 'Nothing was written: this what-if changes nothing that is in the drawing.' : `Written into the drawing: ${onOneShape ?? whatIfName(written, graph)}.`,
  }
}

/* ------------------------------------------------------ when the drawing changes */

/**
 * Rule 6 when the drawing changes under a what-if: a shape or connector it names is deleted (the model takes
 * the changes that name it out, rule 11) or a shape is renamed. The name a what-if got by itself then says
 * something its changes do not say any more, and only the drawing as it was can tell it from a name a person
 * typed. `before` is the scenario and `graphBefore` the graph as they were before the drawing changed: every
 * what-if of the draft that had the name its changes gave it then gets the name its changes give it now. A
 * typed name stays, and so does the name a ready-made what-if brought. Run it in the same undo step as the
 * delete or the rename. True when a name was changed.
 */
export function followDrawing(draft: Scenario, before: Scenario, graphBefore: FactoryGraph, graph: FactoryGraph): boolean {
  let renamed = false
  for (const whatIf of kept(draft) ?? []) {
    const was = whatIfOf(before, whatIf.id)
    if (!was || was.name !== whatIf.name || was.name !== whatIfName(was.changes ?? [], graphBefore)) continue
    const name = whatIfName(whatIf.changes ?? [], graph)
    if (name === whatIf.name) continue
    whatIf.name = name
    renamed = true
  }
  return renamed
}

/* --------------------------------------------------------------------- skip it */

/**
 * Rule 9, "Skip it": a ready-made set of changes, not a property. The shape passes work straight through, by the
 * way its first outcome leaves, and catches no flawed work. The connectors stay as they are. A shape with no
 * outcomes of its own goes on ending as done.
 */
export function skipSet(station: Station): Partial<NodeFactory> {
  const first = Object.keys(station.outcomes ?? {})[0]
  return {
    by: 'code',
    workers: 0,
    takes: 0,
    varies: 0,
    hours: 'always',
    outcomes: first === undefined ? {} : { [first]: 1 },
    cost: 0,
    costPerHour: 0,
    tokens: 0,
    fails: 0,
    catches: 0,
  }
}

/* -------------------------------------------------------------------- the load */

/** The most a load may be doubled to: 64 times the work the scenario sends (4.6). The one place that says the number. */
export const MOST_LOAD = 64

/**
 * The gap of a source with no what-if: the one the scenario gives it for the whole run, else the one that is
 * drawn. A storm the scenario keeps for a while leaves it as it is. Null when the source sends nothing.
 */
function gapWithout(graph: FactoryGraph, scenario: Scenario, source: Station): number | null {
  const gap = withoutWhatIf(graph, scenario, nodeRefOf(source), 'every', source as unknown as Record<string, unknown>)
  return typeof gap === 'number' && gap > 0 ? gap : null
}

/** The sources that send work in this scenario with no what-if, each with its gap. */
function sending(graph: FactoryGraph, scenario: Scenario): Array<{ source: Station; gap: number }> {
  const out: Array<{ source: Station; gap: number }> = []
  for (const source of sourcesOf(graph)) {
    const gap = gapWithout(graph, scenario, source)
    if (gap !== null) out.push({ source, gap })
  }
  return out
}

/**
 * How many times the work a what-if sends (4.6): 2, 4, 8 … when all its changes are of `every`, on every source
 * that sends, by one common factor (0.5 for "Half the work"). Null when it is not a load what-if.
 */
export function loadFactor(whatIf: WhatIf, scenario: Scenario, graph: FactoryGraph): number | null {
  const changes = whatIf.changes ?? []
  if (changes.length === 0) return null
  for (const change of changes) {
    const fields = Object.keys(change?.set ?? {})
    if (fields.length !== 1 || fields[0] !== 'every') return null
  }
  const sources = sending(graph, scenario)
  if (sources.length === 0) return null
  let factor = 0
  for (const { source, gap } of sources) {
    const now = inForce(graph, scenario, whatIf, nodeRefOf(source), 'every')
    if (!now || now.from !== 'whatIf' || typeof now.value !== 'number' || !(now.value > 0)) return null
    const one = gap / now.value
    if (factor === 0) factor = one
    else if (Math.abs(one - factor) > 1e-6 * Math.max(1, factor)) return null
  }
  // Every change is about a source that sends: one about anything else makes it more than a load what-if.
  for (const change of changes) if (!sources.some(({ source }) => covers(graph, change.target, nodeRefOf(source)))) return null
  const round = Math.round(factor)
  const value = Math.abs(factor - round) < 1e-6 ? round : Math.round(factor * 1e6) / 1e6
  return Math.abs(value - 1) < 1e-6 ? null : value
}

/** The name a load what-if gets by itself: "Twice the work", "4 times the work". */
const loadName = (factor: number): string => `${timesWords(factor)} the work`

/** Whether a load has a name of its own: a whole number of times the work, or half of it. Any other is said by its first change. */
const hasLoadName = (factor: number): boolean => (Number.isInteger(factor) && factor >= 2) || factor === 0.5

/** Whether a what-if is named for its load: "4 times the work" over one that sends four times the work, and nothing else. */
function namedForLoad(whatIf: WhatIf, scenario: Scenario, graph: FactoryGraph): boolean {
  const factor = loadFactor(whatIf, scenario, graph)
  return factor !== null && whatIf.name === loadName(factor)
}

/** The name of a load of this many times the work: its own where it has one, else its first change in words. */
const nameOfLoad = (factor: number, changes: readonly ScenarioChange[], graph: FactoryGraph): string => (hasLoadName(factor) ? loadName(factor) : whatIfName(changes, graph))

/** A source with the gap it has with no what-if and the gap that sends twice what it sends on the stage. 0: it sends nothing. */
interface Doubling {
  source: Station
  without: number
  twice: number
}

/**
 * For each source, the gap that sends twice the work it sends on the stage: half the gap the what-if there gives
 * it, else half the scenario's. A source that sends nothing on the stage goes on sending nothing.
 */
function doublings(graph: FactoryGraph, scenario: Scenario, onStage: WhatIf | null): Doubling[] {
  return sourcesOf(graph).map((source) => {
    const without = gapWithout(graph, scenario, source) ?? 0
    const held = onStage ? inForce(graph, scenario, onStage, nodeRefOf(source), 'every') : null
    const now = held?.from === 'whatIf' && typeof held.value === 'number' ? held.value : without
    return { source, without, twice: now > 0 ? now / 2 : 0 }
  })
}

/**
 * Why a press of "Double the work that arrives" changes nothing: the scenario sends only the work it lists (the
 * bursts are all that arrives, and a faster source would change nothing); no source sends work on the stage;
 * twice the work would be more than `MOST_LOAD` times what the scenario sends.
 */
export type PushRefused = 'listed' | 'silent' | 'most'

/** What a press writes: the what-if that is doubled where it stands (null: one of its own is made), with its name and its changes. */
export interface PushWrite {
  into: ID | null
  name: string
  changes: ScenarioChange[]
}

/** What a press answers: what goes on the stage as it is (`show`; null is "No what-if"), what is written first, or why nothing changes. */
export type PushAnswer = { show: ID | null } | { write: PushWrite } | { no: PushRefused }

/**
 * 4.6, "Double the work that arrives": twice the work that arrives ON THE STAGE (`onStage`), so that the command
 * does what its title says wherever it is pressed. That is, for each source, half the gap it has there; bursts
 * are left alone, they are the scenario's own.
 *
 * What already sends exactly that is the answer as it is, and nothing is written: the scenario itself (over
 * "Half the work"), or a what-if of it, whatever its name. Else a what-if on the stage that is named for its
 * load ("Twice the work": this command made it, or could have) is doubled where it stands and its name follows,
 * "4 times the work" … up to `MOST_LOAD`. Any other what-if on the stage is left as it is, with the numbers and
 * the name a person or the card gave it, and the doubled work is a what-if of its own, named by what it sends:
 * no name on the stage says less than it sends, and a press never changes what a
 * person wrote. What the what-if on the stage holds beside its load is not carried over: the answer is a load.
 */
export function pushAnswer(scenario: Scenario, graph: FactoryGraph, onStage: ID | null): PushAnswer {
  if (scenario.load !== 'stream') return { no: 'listed' }
  const whatIf = whatIfOf(scenario, onStage)
  const rows = doublings(graph, scenario, whatIf)
  if (!rows.some((row) => row.twice > 0)) return { no: 'silent' }
  if (rows.some((row) => row.twice > 0 && row.without / row.twice > MOST_LOAD + 1e-6)) return { no: 'most' }
  // A gap that holds with no what-if is no change of one (rule 3).
  const changes = rows.filter((row) => !same(row.twice, row.without)).map((row): ScenarioChange => ({ target: nodeRefOf(row.source), set: { every: row.twice } }))
  if (changes.length === 0) return { show: null }
  const there = whatIfsOf(scenario).find((one) => holdsExactly(one, changes, graph))
  if (there) return { show: there.id }
  // The load these changes are, read as a what-if that held them would be.
  const factor = loadFactor({ id: '', name: '', changes }, scenario, graph)
  const name = factor === null ? whatIfName(changes, graph) : nameOfLoad(factor, changes, graph)
  return { write: { into: whatIf && namedForLoad(whatIf, scenario, graph) ? whatIf.id : null, name, changes } }
}

/** Writes what a press answered into the scenario. Returns the what-if's id; '' when one of its own was to be made and the scenario can hold no more. */
export function writePush(draft: Scenario, write: PushWrite, graph: FactoryGraph): ID {
  const whatIf = whatIfOf(draft, write.into)
  if (!whatIf) return addWhatIf(draft, { name: write.name, changes: write.changes }, graph)
  whatIf.changes = write.changes.map(wholeRun)
  whatIf.name = write.name
  return whatIf.id
}
