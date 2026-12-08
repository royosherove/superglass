import { runsLike } from '../../model/defaults'
import {
  AUTO_SOURCE,
  CONCEPT_DEFAULTS,
  DEFAULT_EDGE_FACTORY,
  DEFAULT_NODE_FACTORY,
  FAMILY_DEFAULTS,
  nodeFactoryDefaults,
  resolveEdgeFactory,
  resolveNodeFactory,
} from '../../model/factory'
import type { DiagramContent, Doer, EdgeFactory, EdgeItem, LinkRole, NodeFactory, NodeItem, StationId, StationRole, WorkKindId } from '../../model/types'
import { FACTORY_LIMITS, isOutcomeName } from '../../model/validate'
import { intendedFact, isStore } from '../advice/read'
import { budgetWatches, firstNo } from '../engine/problems'
import type { FactoryGraph, Link, Station } from '../engine/types'
import { formatMoney, formatShare, meantStartWords, outcomeName, standInWords } from '../words'
import { CALL_FREES_LABEL, callWaitsSentence } from '../words/callWaits'
import { doerWords, roleSentence, roleWords, START_VARIES_WORDS, VARIES_WORDS, variesWords } from './words'

/**
 * What is usual and what is the person's own, and which rows a shape or a connector has in "In a run"
 * (docs/design/ai-factory-build.md, decision 4, 3.4 and 7.5). The panel, the floating toolbar, the table of
 * shapes, and the cards of Simulate and Story all name a number through `runFields` and `moreFields`: one name
 * for a number in the whole product. Pure: no React, no store.
 */

/* ------------------------------------------------------- usual, and one's own */

const NODE_KEYS = (Object.keys(DEFAULT_NODE_FACTORY) as Array<keyof NodeFactory>).filter((key) => key !== 'facts')
const EDGE_KEYS = Object.keys(DEFAULT_EDGE_FACTORY) as Array<keyof EdgeFactory>

function isEdge(item: NodeItem | EdgeItem): item is EdgeItem {
  return 'source' in item && 'target' in item
}

/**
 * The usual numbers of the doer a person chose for a shape, or null when nothing says who does its work but
 * what it is. A change of "Done by" stores them, because a run has to read them (`doerChange`); they are usual
 * numbers all the same: the usual of that doer.
 */
function doerOf(node: NodeItem): Readonly<DoerRow> | null {
  const by: unknown = node.factory?.by
  return typeof by === 'string' && Object.hasOwn(DOER_USUAL, by) ? DOER_USUAL[by as Doer] : null
}

/**
 * What is usual for a shape: what it resolves to with nothing stored on it (its concept's numbers, or its
 * kind's), and, once a person has said who does its work, that doer's usual numbers for the six rows that
 * follow "Done by" (7.5). `by` itself stays what the shape is by itself: the usual of "Done by".
 */
export function usualOf(content: DiagramContent, node: NodeItem): NodeFactory {
  const usual = nodeFactoryDefaults(content, node)
  const doer = doerOf(node)
  return doer ? { ...usual, ...doer } : usual
}

/** What a connector resolves to with nothing stored on it: what the drawing says it is, and the defaults of that. */
export function usualOfEdge(content: DiagramContent, edge: EdgeItem): EdgeFactory {
  if (edge.factory === undefined) return resolveEdgeFactory(content, edge)
  const bare: EdgeItem = { ...edge }
  delete bare.factory
  return resolveEdgeFactory(content, bare)
}

/**
 * The run properties stored on a shape or a connector, whoever put them there, in the order of the model's
 * fields. `facts` is never one of them (it is said about a shape, not run), nor is a value a run would not
 * read: one of the wrong type, as only a file made by hand can hold.
 */
function storedKeys(item: NodeItem | EdgeItem): string[] {
  const bag = item.factory as Record<string, unknown> | undefined
  if (!bag || typeof bag !== 'object') return []
  const edge = isEdge(item)
  const keys: readonly string[] = edge ? EDGE_KEYS : NODE_KEYS
  const defaults = (edge ? DEFAULT_EDGE_FACTORY : DEFAULT_NODE_FACTORY) as unknown as Record<string, unknown>
  return keys.filter((key) => {
    if (!Object.hasOwn(bag, key)) return false
    const value = bag[key]
    return value !== undefined && value !== null && typeof value === typeof defaults[key]
  })
}

/**
 * The run properties a person set on a shape or a connector, in the order of the model's fields: what is
 * stored on it, also when it equals the usual of what it is. One exception (decision 4, and 3.4's "Done by"):
 * on a shape whose doer a person chose, a number that is the usual of that doer is not the person's own. The
 * change of "Done by" put it there, and the person set only "Done by".
 */
export function ownKeys(item: NodeItem | EdgeItem): string[] {
  const keys = storedKeys(item)
  if (isEdge(item)) return keys
  const doer = doerOf(item)
  if (!doer) return keys
  const bag = item.factory as Record<string, unknown>
  return keys.filter((key) => !(Object.hasOwn(doer, key) && bag[key] === doer[key as keyof DoerRow]))
}

/** True when a person set that run property of the shape or the connector (see `ownKeys`). */
export function isOwn(item: NodeItem | EdgeItem, key: string): boolean {
  return ownKeys(item).includes(key)
}

/* --------------------------------------------------------- the usual of a doer */

type DoerRow = Pick<NodeFactory, 'workers' | 'takes' | 'varies' | 'hours' | 'tokens' | 'cost'>
const DOER_ROWS: ReadonlyArray<keyof DoerRow> = ['workers', 'takes', 'varies', 'hours', 'tokens', 'cost']

/**
 * The usual numbers of a doer (7.5, the last table): what a step has when it is given to a person, an agent or
 * code. The design has no row for a system: it gets the numbers of a step in a system (the core's 2.4).
 */
export const DOER_USUAL: Readonly<Record<Doer, Readonly<DoerRow>>> = Object.freeze({
  person: Object.freeze({ workers: 1, takes: 20 * 60, varies: 1, hours: 'office', tokens: 0, cost: 0 } as const),
  agent: Object.freeze({ workers: 1, takes: 2 * 60, varies: 0.6, hours: 'always', tokens: 20_000, cost: 0.3 } as const),
  code: Object.freeze({ workers: 0, takes: 5, varies: 0.3, hours: 'always', tokens: 0, cost: 0 } as const),
  system: Object.freeze({ workers: 0, takes: 1, varies: 0.3, hours: 'always', tokens: 0, cost: 0 } as const),
})

/**
 * What changing "Done by" stores: `by`, and the usual numbers of the new doer for every row that was still
 * usual. A row the person set is kept. A row is still usual when nothing is stored for it, or when what is
 * stored is the number an earlier change of doer put there. Given back to the doer the shape has by itself,
 * those rows go back to the shape's own usual numbers (a field of the patch that is `undefined` is removed).
 */
export function doerChange(content: DiagramContent, node: NodeItem, by: Doer): Partial<NodeFactory> {
  const usual = usualOf(content, node)
  const now = resolveNodeFactory(content, node)
  const stored = node.factory ?? {}
  const has = storedKeys(node)
  const before = has.includes('by') && Object.hasOwn(DOER_USUAL, now.by) ? DOER_USUAL[now.by] : null
  const back = by === usual.by
  const patch: Partial<NodeFactory> = { by: back ? undefined : by }
  const next: DoerRow | null = Object.hasOwn(DOER_USUAL, by) ? DOER_USUAL[by] : null
  for (const key of DOER_ROWS) {
    const own = has.includes(key)
    if (own && !(before !== null && stored[key] === before[key])) continue
    if (back) {
      if (own) Object.assign(patch, { [key]: undefined })
    } else if (next !== null) Object.assign(patch, { [key]: next[key] })
  }
  return patch
}

/* -------------------------------------------------------------------- outcomes */

/** Shares are kept on a grid so that they add up exactly: whole percentages, or tenths of one when any share asks for it. */
function gridOf(shares: readonly number[]): number {
  return shares.every((share) => Math.abs(share * 100 - Math.round(share * 100)) < 1e-6) ? 100 : 1000
}

function sound(share: unknown): number {
  return typeof share === 'number' && Number.isFinite(share) && share > 0 ? Math.min(1, share) : 0
}

/** True for a way to end that has a share: any above nothing, however small. The reckoning and the sentences ask it here, so that neither calls a way empty that the other counts. */
export const hasShare = (share: unknown): boolean => sound(share) > 0

/**
 * The finest unit by which one share is told from another, a million-millionth: `portion` reckons with whole
 * numbers alone, so a share is weighed as a whole number of these. A share of 1 weighs 1e12 and a grid has 1,000
 * units at the most: 1e15; the weights of the eight ways that a shape may have add up to 8e12 at the most. Both
 * are whole numbers that a number holds exactly, as a sum of weights is for up to 9,007 ways.
 */
const MILLION_MILLIONTHS = 1_000_000_000_000

/**
 * Whole units for each weight that add up to `total`: each gets its part, and what rounding leaves over goes
 * to the largest remainders, the first when two are as large. All weights nothing: equal parts. With `most`,
 * what rounding leaves over goes only to a weight that is under its bound: the next remainder takes it.
 *
 * The weights and the total are whole numbers, and so is every number here: a remainder is what
 * `weight * total` leaves over the sum of the weights. So two remainders that are equal are found equal (as
 * fractions of the machine, 8.4 - 8 is larger than 1.4 - 1, and the later of the two took the unit).
 */
function portion(weights: readonly number[], total: number, most?: readonly number[]): number[] {
  if (weights.length === 0) return []
  const all = weights.reduce((a, b) => a + b, 0)
  const parts = all > 0 ? weights : weights.map(() => 1)
  const sum = all > 0 ? all : weights.length
  const rests = parts.map((weight) => (weight * total) % sum)
  const units = parts.map((weight, index) => (weight * total - rests[index]) / sum)
  const order = rests.map((rest, index) => ({ index, rest })).sort((a, b) => b.rest - a.rest || a.index - b.index)
  let left = total - units.reduce((a, b) => a + b, 0)
  while (left > 0) {
    const able = order.filter(({ index }) => most === undefined || units[index] < most[index])
    if (able.length === 0) break
    for (const { index } of able.slice(0, left)) units[index]++
    left -= Math.min(left, able.length)
  }
  return units
}

/**
 * The units with one for every way that has a weight: a way that the rounding left none (its share is finer than
 * the grid) takes one unit from the way that holds the most, the first of two that hold as much. Where the grid
 * has no unit for each of them, the proportion alone says who has none. The way at `leaves` (-1 for none) is
 * lent no unit: it is about to go, and the way that lent it one would stand a unit under a way that was its
 * equal.
 */
function eachHolds(units: number[], weights: readonly number[], grid: number, leaves: number): number[] {
  const without = units.flatMap((value, index) => (value === 0 && weights[index] > 0 && index !== leaves ? [index] : []))
  if (without.length === 0 || weights.filter((weight) => weight > 0).length > grid) return units
  for (const index of without) {
    const most = units.reduce((best, value, at) => (value > units[best] ? at : best), 0)
    units[most]--
    units[index]++
  }
  return units
}

/**
 * The outcomes in their order, each with its weight, and the grid that their shares are said on (`also`: shares
 * that will be said beside them). A way that has a share is not rounded away: it weighs one unit of the finest
 * at the least.
 */
function weighed(outcomes: Record<string, number>, also: readonly number[] = []): { names: string[]; weights: number[]; grid: number } {
  const names = Object.keys(outcomes ?? {})
  const shares = names.map((name) => sound(outcomes[name]))
  const weights = shares.map((share) => (hasShare(share) ? Math.max(1, Math.round(share * MILLION_MILLIONTHS)) : 0))
  return { names, weights, grid: gridOf([...shares, ...also]) }
}

/**
 * The outcomes as whole units of a grid, in their order. Shares that did not add up to 1 are made to. A way that
 * has a share holds one unit of the grid at the least (`eachHolds`), but for the way that `leaves` names on that
 * grid: the one that is removed, or that is given nothing.
 */
function inUnits(outcomes: Record<string, number>, also: readonly number[] = [], leaves?: (grid: number) => string | undefined): { names: string[]; units: number[]; grid: number } {
  const { names, weights, grid } = weighed(outcomes, also)
  const goes = leaves?.(grid)
  return { names, units: eachHolds(portion(weights, grid), weights, grid, goes === undefined ? -1 : names.indexOf(goes)), grid }
}

/**
 * The ways to end that are too small to show on the grid where one more way is added: each has a share that the
 * grid's rounding leaves none, and `addOutcome` gives it one unit of the grid before the new share is taken. So
 * such a way holds more after a new way than it had: the sentence about the new way says so.
 */
export function tooSmallToShow(outcomes: Record<string, number>, share = 0.1): string[] {
  const { names, weights, grid } = weighed(outcomes, [sound(share)])
  const plain = portion(weights, grid)
  const held = eachHolds([...plain], weights, grid, -1)
  return names.filter((_, index) => held[index] > plain[index])
}

/** One unit of the grid that a shape's shares are said on: a whole point, or a tenth of one where a share asks for it. */
export function gridUnit(outcomes: Record<string, number>): number {
  return 1 / weighed(outcomes).grid
}

function fromUnits(names: readonly string[], units: readonly number[], grid: number): Record<string, number> {
  const out: Record<string, number> = {}
  names.forEach((name, index) => {
    out[name] = units[index] / grid
  })
  return out
}

/**
 * What each entry gives of `amount` units: its part in proportion to what it has (`portion`). An entry that
 * has any keeps one unit wherever the entries hold the amount and a unit each: its last unit is not asked
 * for, and the next remainder gives in its place. Where they hold less, the proportion alone says who is left
 * with none.
 */
function takenFrom(units: readonly number[], amount: number): number[] {
  const holding = units.filter((value) => value > 0).length
  const kept = units.reduce((a, b) => a + b, 0) - holding >= amount ? 1 : 0
  return portion(
    units,
    amount,
    units.map((value) => Math.max(0, value - kept)),
  )
}

/**
 * The outcomes with one share changed. With two outcomes the other follows; with more, the others keep their
 * proportions. The shares always add up to 1, and the order (the first is the main one) is kept. A name the
 * shape does not have changes nothing.
 */
export function rebalance(outcomes: Record<string, number>, name: string, share: number): Record<string, number> {
  const wanted = sound(share)
  const mineOn = (grid: number): number => Math.round(wanted * grid)
  // A way that is given nothing goes, as one that is removed: it is lent no unit. One that is given a share is weighed as it stood.
  const { names, units, grid } = inUnits(outcomes, [wanted], (on) => (mineOn(on) === 0 ? name : undefined))
  const at = names.indexOf(name)
  if (at < 0) return outcomes
  if (names.length === 1) return { [name]: 1 }
  const mine = mineOn(grid)
  const others = units.filter((_, index) => index !== at)
  const shared = portion(others, grid - mine)
  let next = 0
  return fromUnits(
    names,
    names.map((_, index) => (index === at ? mine : shared[next++])),
    grid,
  )
}

/**
 * The outcomes with one more, last, its share taken from the others in proportion to what each has, by whole
 * units of their grid: a rare outcome is not emptied by a new one (`takenFrom`). A shape with no outcomes always
 * ends as done, so its first outcome takes its share from "done". The same outcomes when the name is not one
 * an outcome may have (`isOutcomeName`), is there already, or the shape has as many as a file holds.
 */
export function addOutcome(outcomes: Record<string, number>, name: string, share = 0.1): Record<string, number> {
  const said = typeof name === 'string' ? name.trim() : ''
  const have = Object.keys(outcomes ?? {})
  if (!isOutcomeName(said) || have.includes(said)) return outcomes
  const first = have.length === 0 && said !== 'done'
  if (have.length + (first ? 1 : 0) >= FACTORY_LIMITS.outcomes) return outcomes
  const wanted = sound(share)
  const { names, units, grid } = inUnits(first ? { done: 1 } : outcomes, [wanted])
  const mine = names.length === 0 ? grid : Math.round(wanted * grid)
  const taken = takenFrom(units, mine)
  return fromUnits([...names, said], [...units.map((value, index) => value - taken[index]), mine], grid)
}

/**
 * The outcomes without one, its share given to the others so that they keep their proportions (3.4, "Ends
 * as"): 85, 10 and 5 without the first are 67 and 33. Others that had nothing share it equally. Without its
 * last outcome a shape always ends as done. A name the shape does not have changes nothing.
 */
export function removeOutcome(outcomes: Record<string, number>, name: string): Record<string, number> {
  const { names, units, grid } = inUnits(outcomes, [], () => name)
  const at = names.indexOf(name)
  if (at < 0) return outcomes
  return fromUnits(
    names.filter((_, index) => index !== at),
    portion(
      units.filter((_, index) => index !== at),
      grid,
    ),
    grid,
  )
}

/* ------------------------------------------------------------------------ rows */

/** One row of "In a run": which number it is, how it reads, and what a person may put in it. */
export interface RunField {
  /** The run property the row edits. A key is in `runFields` or in `moreFields`, once; "Varies" alone may have a second row, its slider (kind 'share'), in `moreFields`. */
  key: keyof NodeFactory | keyof EdgeFactory
  /** As this kind of shape reads it: "Takes", "Ready in", "Holds each for". */
  label: string
  kind: 'count' | 'span' | 'share' | 'money' | 'tokens' | 'choice' | 'workKind' | 'outcomes' | 'switch'
  /** The word before the number: "In", of "In 100% of visits". */
  prefix?: string
  /**
   * The word after the number: "people", "agents", "a visit", "in one visit". For one of something: "person",
   * "agent". None where the row's name says what the number is of ("Tokens", "Costs an hour"); '' for "At once"
   * of a shape that is counted in no word of its own.
   */
  unit?: string
  /** What 0 reads as: "no limit", "never", "for ever". For outcomes: what no outcomes read as. */
  zero?: string
  /**
   * The least and the most a file holds (`FACTORY_LIMITS`): seconds, a count, dollars, tokens, a share from 0
   * to 1; for outcomes, how many a shape may have. 0 and 0 for a choice, a kind of work and a switch.
   */
  min: number
  max: number
  /**
   * The choices in words, in the order to show them. For a kind of work: `value` is the kind's id and `label`
   * its name ('' is "It leaves as it came", "What it was", or the usual kind of a call); "A new kind…" is the
   * interface's to add.
   */
  options?: ReadonlyArray<{ value: string | number | boolean; label: string }>
  /** A line under the row: the office hours in words, what a budget covers, what a connector means. */
  hint?: string
}

/**
 * The kinds of shape 7.5 tells apart, by what leads in "In a run". 'none' takes no part and has no rows;
 * 'inner' has a diagram inside that work travels, and "At once" alone.
 */
export type RunKind = 'none' | 'budget' | 'inner' | 'start' | 'wait' | 'agent' | 'person' | 'decision' | 'check' | 'model' | 'called' | 'used' | 'step' | 'other'

/**
 * The most a hand-off's share may be. It is a weight beside the other hand-offs for the same outcome, any number
 * from 0 to 100, where a call's share and the shares of outcomes are 0 to 1: what a file
 * holds it to.
 */
const WEIGHT_MAX: number = FACTORY_LIMITS.weight

/** What a connector that ends at a computer is: it is used, a unit at a time, whether or not one is drawn yet. */
const LENT: readonly string[] = ['computer', 'local-computer']

/** For each graph, the shapes a call ends at and the ones a `uses` connector ends at. */
const arrivals = new WeakMap<FactoryGraph, { called: Set<StationId>; used: Set<StationId> }>()

function arrivalsOf(graph: FactoryGraph): { called: Set<StationId>; used: Set<StationId> } {
  let known = arrivals.get(graph)
  if (!known) {
    known = { called: new Set(), used: new Set() }
    for (const link of graph.links.values()) {
      if (link.role === 'call') known.called.add(link.to)
      else if (link.role === 'uses') known.used.add(link.to)
    }
    arrivals.set(graph, known)
  }
  return known
}

/** The family a shape runs as: its concept's, but for the few concepts that run as another (`as` in the model's table). */
function familyOf(station: Station): string | undefined {
  const concept = station.concept
  const row = concept !== undefined && Object.hasOwn(CONCEPT_DEFAULTS, concept) ? CONCEPT_DEFAULTS[concept] : undefined
  return row?.as ?? station.family
}

/**
 * True for the shape that only stands in as the start because the diagram has none (the engine's `noSource`
 * warning names it). It is a start in a run and nothing else has changed about it, so its rows are its own.
 */
function standsIn(station: Station, graph: FactoryGraph): boolean {
  if (station.role !== 'source' || graph.entries.length !== 1 || graph.entries[0] !== station.id) return false
  return graph.problems.some(
    (problem) => problem.code === 'noSource' && 'node' in problem.at && problem.at.node === station.nodeId && (problem.at.diagram ?? null) === station.diagram,
  )
}

/** What a shape is by itself, by the model's tables: a waiting place, or something that works. */
function ownRole(station: Station): 'wait' | 'work' {
  const concept = station.concept
  const row = concept !== undefined && Object.hasOwn(CONCEPT_DEFAULTS, concept) ? CONCEPT_DEFAULTS[concept] : undefined
  return row?.role === 'wait' ? 'wait' : 'work'
}

/**
 * Which row of 7.5's table a shape is, told as its "Told by" says, the first that fits. The shape that stands
 * in as the start of a diagram with none is told by what it is itself: an agent dropped on an empty stage has
 * an agent's rows.
 */
export function runKind(station: Station, graph: FactoryGraph): RunKind {
  if (station.role === 'none') return station.concept === 'budget' || station.budget > 0 ? 'budget' : 'none'
  if (station.inner !== undefined) return 'inner'
  const role = standsIn(station, graph) ? ownRole(station) : station.role
  if (role === 'source') return 'start'
  if (role === 'wait') return 'wait'
  if (station.by === 'agent') return 'agent'
  if (station.by === 'person') return 'person'
  const family = familyOf(station)
  if (family === 'Decisions' || (station.takes === 0 && Object.keys(station.outcomes).length > 0)) return 'decision'
  if (family === 'CI/CD' || family === 'Tests') return 'check'
  if (family === 'Models') return 'model'
  const ends = arrivalsOf(graph)
  if (station.by === 'system' && ends.called.has(station.id)) return 'called'
  if (ends.used.has(station.id) || (station.concept !== undefined && LENT.includes(runsLike(station.concept)))) return 'used'
  if (family === 'Workflows' || family === 'Flow') return 'step'
  return 'other'
}

type NodeKey = Exclude<keyof NodeFactory, 'facts'>

/** A waiting place that gathers work into batches, that waits for every part, that holds each piece for a time. */
const batches = (s: Station): boolean => s.concept === 'batch' || s.gathers > 1
const joins = (s: Station): boolean => s.concept === 'join' || s.joins
const holdsEach = (s: Station): boolean => s.concept === 'wait' || s.takes > 0

/** The kinds of shape whose visits a run gives an outcome: the ones "Makes it flawed" and "Catches flawed work" can lead for. */
const WORKS: readonly RunKind[] = ['agent', 'person', 'decision', 'check', 'model', 'called', 'used', 'step', 'other']

/**
 * The rows that lead for each kind of shape (7.5, "First rows"), and after them the two that say what a gate is
 * worth (the specification's 8.4): "Makes it flawed" for a shape worked by an agent, "Catches flawed work" for
 * a check, which is a shape that can say no or that already catches something.
 */
function leading(station: Station, kind: RunKind): NodeKey[] {
  const rows = leadingOfKind(station, kind)
  if (kind === 'agent') rows.push('flaws')
  if (WORKS.includes(kind) && (firstNo(station.outcomes) !== undefined || station.catches > 0)) rows.push('catches')
  return rows
}

function leadingOfKind(station: Station, kind: RunKind): NodeKey[] {
  switch (kind) {
    case 'none':
      return []
    case 'budget':
      return ['budget']
    case 'inner':
      return ['workers']
    case 'start':
      return ['every', 'makes', 'varies', 'hours']
    case 'agent':
      return ['by', 'workers', 'takes', 'varies', 'tokens', 'cost', 'outcomes', 'laps']
    case 'person':
      return ['by', 'workers', 'takes', 'varies', 'hours', 'outcomes']
    case 'decision':
      return ['outcomes', 'by', 'takes']
    case 'check':
      return ['by', 'workers', 'takes', 'outcomes', 'laps']
    case 'model':
      return ['workers', 'takes', 'tokens', 'cost']
    case 'called':
      return ['takes', 'workers']
    case 'used':
      return ['workers', 'takes', 'costPerHour']
    case 'step':
      return ['by', 'takes']
    case 'other':
      return ['by', 'workers', 'takes']
    case 'wait': {
      const rows: NodeKey[] = []
      if (batches(station)) rows.push('gathers', 'patience')
      if (joins(station)) rows.push('joins')
      if (holdsEach(station)) rows.push('takes')
      for (const key of ['holds', 'patience'] as const) if (!rows.includes(key)) rows.push(key)
      return rows
    }
  }
}

/**
 * Every row a shape can have, in the order of "More" (7.5, last paragraph). The rows that paragraph does not
 * name stand where 3.4's table has them: "Done by", "At once" and "Takes" first, the two rows of a batch and
 * a join after "Waits at most", "May spend" before the last. "Makes it flawed" and "Catches flawed work" stand
 * where the specification's table has them (8.4): after what a visit costs, before "Crashes".
 */
const MORE_ORDER: readonly NodeKey[] = [
  'by',
  'workers',
  'takes',
  'hours',
  'varies',
  'outcomes',
  'laps',
  'holds',
  'patience',
  'gathers',
  'joins',
  'tokens',
  'cost',
  'costPerHour',
  'flaws',
  'catches',
  'fails',
  'resumes',
  'sends',
  'makes',
  'budget',
  'role',
]

/** The rows a run reads at a waiting place, and at a shape that starts work: the others would change nothing. */
const AT_A_WAIT: readonly NodeKey[] = ['takes', 'varies', 'laps', 'holds', 'patience', 'gathers', 'joins', 'sends', 'makes', 'role']
const AT_A_START: readonly NodeKey[] = ['every', 'makes', 'varies', 'hours', 'sends', 'role']

function applies(station: Station, kind: RunKind, key: NodeKey): boolean {
  if (kind === 'none' || kind === 'budget' || kind === 'inner') return false
  if (kind === 'start') return AT_A_START.includes(key)
  if (kind === 'wait') return AT_A_WAIT.includes(key)
  if (key === 'every') return false
  return key !== 'budget' || station.budget > 0
}

const unitOf = (count: number, one: string, many: string): string => (count === 1 ? one : many)

/**
 * The word after "At once" for the kinds of shape that are counted in one (7.5, the last column). '' for the
 * others: the row's name says "at once", and a word after the number would say it again.
 */
function workersUnit(kind: RunKind, count: number): string {
  switch (kind) {
    case 'agent':
      return unitOf(count, 'agent', 'agents')
    case 'person':
      return unitOf(count, 'person', 'people')
    case 'check':
      return unitOf(count, 'run', 'runs')
    case 'model':
    case 'called':
      return unitOf(count, 'call', 'calls')
    case 'used':
      return unitOf(count, 'machine', 'machines')
    default:
      return ''
  }
}

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1)

/** Choices every row of a kind shares: frozen, so that nothing done to one row's choices changes the next row's. */
function shared<T extends string | number | boolean>(list: ReadonlyArray<{ value: T; label: string }>): ReadonlyArray<{ value: T; label: string }> {
  return Object.freeze(list.map((option) => Object.freeze({ ...option })))
}

const DOER_OPTIONS = shared((['agent', 'code', 'person', 'system'] as const).map((by) => ({ value: by, label: capital(doerWords(by)) })))

const HOURS_OPTIONS = shared<NodeFactory['hours']>([
  { value: 'always', label: 'All hours' },
  { value: 'office', label: 'Office hours' },
  { value: 'closed', label: 'Closed' },
])

const ROLE_OPTIONS = shared<StationRole>([
  { value: 'source', label: 'Starts work' },
  { value: 'work', label: 'Does work' },
  { value: 'wait', label: 'Holds work' },
  { value: 'none', label: 'Takes no part' },
])

/** An hour of the day as it is said: "9", "17", "8:30". */
function hourWords(hour: number): string {
  const whole = Math.floor(hour)
  const minutes = Math.round((hour - whole) * 60)
  return minutes === 0 ? String(whole) : `${whole}:${String(minutes).padStart(2, '0')}`
}

/** The document's office hours in words: "Mon to Fri, 9 to 17". */
export function officeWords(office: FactoryGraph['office']): string {
  return `${office.weekends ? 'Every day' : 'Mon to Fri'}, ${hourWords(office.from)} to ${hourWords(office.to)}`
}

/** The kinds of work as choices, the document's own first. */
function kindOptions(graph: FactoryGraph, leave: readonly WorkKindId[] = []): Array<{ value: string; label: string }> {
  const options: Array<{ value: string; label: string }> = []
  for (const kind of graph.kinds.values()) if (!leave.includes(kind.id)) options.push({ value: kind.id, label: kind.name })
  return options
}

/** The kind of work a shape that starts work sends when nobody said: its concept's, else a task. */
function usualMakes(station: Station): WorkKindId {
  const concept = station.concept
  const row = concept !== undefined && Object.hasOwn(CONCEPT_DEFAULTS, concept) ? CONCEPT_DEFAULTS[concept] : undefined
  return row?.makes || AUTO_SOURCE.makes
}

/** How much a kind of shape varies by itself, by the model's tables: its concept's number, else its family's. */
function usualVaries(station: Station): number | undefined {
  const concept = station.concept
  const row = concept !== undefined && Object.hasOwn(CONCEPT_DEFAULTS, concept) ? CONCEPT_DEFAULTS[concept] : undefined
  if (row?.varies !== undefined) return row.varies
  const family = familyOf(station)
  return family !== undefined && Object.hasOwn(FAMILY_DEFAULTS, family) ? FAMILY_DEFAULTS[family as keyof typeof FAMILY_DEFAULTS].varies : undefined
}

const sameShare = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9

/**
 * The choices of "Varies", and whether the shape's value is none of them ("Custom"). The four words stand for
 * 0, 0.3, 0.6 and 1 (the three of a start for 0, 0.5 and 1). Where the usual value of a kind of shape is none
 * of those (a check varies 0.4, a model 0.5), the nearest word stands for that usual value on such a shape: a
 * usual value is said in a word, in grey, and only a value a person stored between the words reads "Custom"
 * (3.4, decision 4). The word keeps its own number while the shape has exactly that number stored, so that
 * what a shape has is always one of its choices.
 */
function variesChoices(station: Station, start: boolean): { options: Array<{ value: number; label: string }>; custom: boolean } {
  const options: Array<{ value: number; label: string }> = (start ? START_VARIES_WORDS : VARIES_WORDS).map((word) => ({ ...word }))
  const usual = usualVaries(station)
  if (usual !== undefined && !options.some((option) => sameShare(option.value, usual))) {
    let nearest = options[0]
    for (const option of options) if (Math.abs(option.value - usual) < Math.abs(nearest.value - usual) - 1e-9) nearest = option
    if (!sameShare(nearest.value, station.varies)) nearest.value = usual
  }
  const custom = !options.some((option) => sameShare(option.value, station.varies))
  if (custom) options.push({ value: station.varies, label: variesWords(station.varies, start) })
  return { options, custom }
}

function variesRow(station: Station, start: boolean): RunField {
  return { key: 'varies', label: 'Varies', kind: 'choice', min: 0, max: 1, options: variesChoices(station, start).options }
}

/**
 * One row of a shape, as that kind of shape reads it. `many`: the word after a number is given for several
 * ("agents", "laps") whatever the shape's own number is, for a field that is shown with another
 * value than the shape's and says "1 agent" itself (`./fields`).
 */
function shapeRow(key: NodeKey, station: Station, graph: FactoryGraph, kind: RunKind, many = false): RunField {
  const seconds = FACTORY_LIMITS.seconds
  const money = FACTORY_LIMITS.money
  const several = (count: number): number => (many ? 2 : count)
  switch (key) {
    case 'by':
      return { key, label: 'Done by', kind: 'choice', min: 0, max: 0, options: DOER_OPTIONS }
    case 'workers': {
      const row: RunField = { key, label: 'At once', kind: 'count', unit: workersUnit(kind, several(station.workers)), zero: 'no limit', min: 0, max: FACTORY_LIMITS.workers }
      if (kind === 'inner') row.hint = 'How many may be inside.'
      return row
    }
    case 'takes':
      return { key, label: kind === 'used' ? 'Ready in' : kind === 'wait' ? 'Holds each for' : 'Takes', kind: 'span', min: 0, max: seconds }
    case 'varies':
      return variesRow(station, kind === 'start')
    case 'hours': {
      const row: RunField = { key, label: 'Works', kind: 'choice', min: 0, max: 0, options: HOURS_OPTIONS }
      if (station.hours === 'office') row.hint = officeWords(graph.office)
      return row
    }
    case 'outcomes':
      return { key, label: 'Ends as', kind: 'outcomes', zero: 'Always done', min: 0, max: FACTORY_LIMITS.outcomes }
    case 'laps':
      return { key, label: 'Gives up after', kind: 'count', unit: unitOf(several(station.laps), 'lap', 'laps'), zero: 'never', min: 0, max: FACTORY_LIMITS.times }
    case 'every':
      return { key, label: 'Every', kind: 'span', zero: 'Only when asked', min: 0, max: seconds }
    case 'makes': {
      if (kind !== 'start') {
        return { key, label: 'Turns it into', kind: 'workKind', min: 0, max: 0, options: [{ value: '', label: 'It leaves as it came' }, ...kindOptions(graph)] }
      }
      const usual = usualMakes(station)
      const kinds = kindOptions(graph)
      const first = kinds.filter((option) => option.value === usual)
      return { key, label: 'Sends', kind: 'workKind', min: 0, max: 0, options: [...first, ...kinds.filter((option) => option.value !== usual)] }
    }
    case 'holds':
      return { key, label: 'Holds at most', kind: 'count', zero: 'no limit', min: 0, max: FACTORY_LIMITS.work }
    case 'patience':
      // With a batch the wait is how long it gathers; without one, how long work waits before it leaves as timed out.
      return station.gathers > 1
        ? { key, label: 'Or after', kind: 'span', zero: 'never', min: 0, max: seconds }
        : { key, label: 'Waits at most', kind: 'span', zero: 'for ever', min: 0, max: seconds }
    case 'gathers':
      return { key, label: 'Passes on in batches of', kind: 'count', zero: 'one by one', min: 0, max: FACTORY_LIMITS.work }
    case 'joins':
      return { key, label: 'Waits for every part', kind: 'switch', min: 0, max: 0 }
    case 'tokens':
      return { key, label: 'Tokens', kind: 'tokens', min: 0, max: FACTORY_LIMITS.tokens }
    case 'cost':
      return { key, label: 'Costs', kind: 'money', unit: kind === 'model' || kind === 'called' ? 'a call' : 'a visit', min: 0, max: money }
    case 'costPerHour':
      return { key, label: 'Costs an hour', kind: 'money', min: 0, max: money }
    case 'fails':
      return { key, label: 'Crashes', kind: 'share', unit: 'of visits', min: 0, max: 1 }
    case 'resumes':
      return {
        key,
        label: 'After a crash',
        kind: 'choice',
        min: 0,
        max: 0,
        options: [
          { value: true, label: 'Carries on where it was' },
          { value: false, label: 'Starts again' },
        ],
      }
    case 'sends':
      return {
        key,
        label: 'Sends to',
        kind: 'choice',
        min: 0,
        max: 0,
        options: [
          { value: 'one', label: 'One of the ways on' },
          { value: 'all', label: 'Every way on' },
        ],
      }
    case 'budget': {
      const zone = station.zone === null ? undefined : graph.stations.get(station.zone)
      const hint = zone ? `Everything in ${zone.label || 'its zone'}` : 'The whole diagram'
      return { key, label: 'May spend', kind: 'money', unit: 'in a run', zero: 'no limit', min: 0, max: money, hint }
    }
    case 'role':
      return { key, label: 'In a run it', kind: 'choice', min: 0, max: 0, options: ROLE_OPTIONS }
    // What a gate is worth (ai-factory-spec.md, 8.4 and 4.5).
    case 'flaws':
      return { key, label: 'Makes it flawed', kind: 'share', unit: 'of visits', min: 0, max: 1, hint: 'Share of visits that leave the work wrong without anyone knowing.' }
    case 'catches': {
      // What a visit ends with when flawed work is caught here, as a run has it: the first of the shape's outcomes that says no.
      const no = firstNo(station.outcomes)
      const hint =
        no === undefined ? 'Give it a way to say no first: add an outcome under Ends as.' : `The chance that wrong work is caught here and ends as ${outcomeName(no)}.`
      return { key, label: 'Catches flawed work', kind: 'share', min: 0, max: 1, hint }
    }
  }
}

/* ------------------------------------------------------------------ connectors */

type LinkKey = keyof EdgeFactory

const ROLE_OPTIONS_OF_LINK = shared((['flow', 'call', 'uses', 'link'] as const).map((role: LinkRole) => ({ value: role, label: roleWords(role) })))

/** The other hand-offs out of the same shape that the same outcome takes: the ones a share is weighed against. */
function siblings(link: Link, graph: FactoryGraph): Link[] {
  const from = graph.stations.get(link.from)
  if (!from || from.sends === 'all') return []
  const out: Link[] = []
  for (const id of from.flows) {
    const other = graph.links.get(id)
    if (other && other.id !== link.id && other.on === link.on) out.push(other)
  }
  return out
}

/** What a hand-off out of a shape can be taken for: the shape's outcomes, and the ones the rules of a run give it. */
function waysOut(link: Link, graph: FactoryGraph): string[] {
  const from = graph.stations.get(link.from)
  const names = from ? Object.keys(from.outcomes) : []
  const add = (name: string): void => {
    if (name !== '' && !names.includes(name)) names.push(name)
  }
  if (from && from.laps > 0) add('gaveUp')
  if (from && from.patience > 0 && !(from.gathers > 1)) add('timedOut')
  if (from && from.holds > 0) add('turnedAway')
  add(link.on)
  return names
}

/**
 * The name of the kind a call into a shape carries when nobody said (the core's 2.4, the last column of the
 * family table and the concepts that differ). A shape made from no concept does not say here what it is.
 */
function usualCallKind(to: Station | undefined): WorkKindId | undefined {
  const concept = to?.concept
  if (!to || concept === undefined) return undefined
  const row = Object.hasOwn(CONCEPT_DEFAULTS, concept) ? CONCEPT_DEFAULTS[concept] : undefined
  const family = familyOf(to)
  const ofFamily = family !== undefined && Object.hasOwn(FAMILY_DEFAULTS, family) ? FAMILY_DEFAULTS[family as keyof typeof FAMILY_DEFAULTS].call : undefined
  return row?.call ?? ofFamily ?? 'request'
}

/**
 * Where a call reads or writes beside the stores of the lens "Memory and context": the records of what happened,
 * the registries, a database, a cache and storage. Build's own list, as the first wave built it: it says where
 * "Reads" and "Writes" are offered, not what the lens rings.
 */
const READ_AND_WRITTEN: ReadonlySet<string> = new Set(['traces', 'audit-log', 'skill-registry', 'artifact-registry', 'database', 'cache', 'storage'])

/**
 * True for a shape a call reads or writes, so that "Reads" and "Writes" are offered first for a call into it
 * (the specification's 8.4, "Carries"): a store as the lens has one (2.7: a shape of the family Context that
 * takes part, a session, a secret, a checkpoint), or a record, a registry, a database, a cache or storage (7.6,
 * rule 4). Never a shape that takes no part in a run.
 */
export function isReadOrWritten(to: Station): boolean {
  if (to.role === 'none') return false
  return isStore(to) || (to.concept !== undefined && READ_AND_WRITTEN.has(to.concept))
}

/** A share as a weight is said: "1 in 3", "2 in 5". Null when it is no small whole ratio, or all or nothing. */
function oneIn(part: number): string | null {
  for (let all = 2; all <= 20; all++) {
    const some = Math.round(part * all)
    if (some >= 1 && some < all && Math.abs(part * all - some) < 1e-6) return `${some} in ${all}`
  }
  return null
}

function linkRow(key: LinkKey, link: Link, graph: FactoryGraph): RunField {
  switch (key) {
    case 'role':
      return { key, label: 'This is', kind: 'choice', min: 0, max: 0, options: ROLE_OPTIONS_OF_LINK, hint: roleSentence(link, graph) }
    case 'on':
      return {
        key,
        label: 'When',
        kind: 'choice',
        min: 0,
        max: 0,
        options: [
          { value: '', label: 'Any way that has no connector of its own' },
          ...waysOut(link, graph).map((name) => ({ value: name, label: `It ends as ${outcomeName(name)}` })),
        ],
      }
    case 'share': {
      if (link.role === 'call') return { key, label: 'How often', kind: 'share', prefix: 'In', unit: 'of visits', min: 0, max: 1 }
      const all = [link, ...siblings(link, graph)]
      const sum = all.reduce((total, each) => total + each.share, 0)
      const part = sum > 0 ? link.share / sum : 1 / all.length
      const work = link.on === '' ? 'the work' : `${outcomeName(link.on)} work`
      // The share is a weight among the hand-offs the same outcome takes: said as "1 in 3", and as a percentage beside it.
      const weight = oneIn(part)
      // A number from 0 to 100 and no percentage: what it comes to is said under it.
      return { key, label: 'Share', kind: 'count', min: 0, max: WEIGHT_MAX, hint: `${weight === null ? '' : `${weight}: `}${formatShare(part)} of ${work} goes this way.` }
    }
    case 'carries': {
      if (link.role !== 'call') {
        return { key, label: 'Carries', kind: 'workKind', min: 0, max: 0, options: [{ value: '', label: 'What it was' }, ...kindOptions(graph)] }
      }
      const to = graph.stations.get(link.to)
      const usualKind = usualCallKind(to)
      const usual = { value: '', label: (usualKind === undefined ? undefined : graph.kinds.get(usualKind)?.name) ?? 'The usual kind' }
      if (to === undefined || !isReadOrWritten(to)) return { key, label: 'Carries', kind: 'workKind', min: 0, max: 0, options: [usual, ...kindOptions(graph)] }
      // A record of what happened (Traces, an audit log) is written with a trace, any other store with a memory write (7.6, rule 4).
      const written = usualKind === 'trace' ? 'trace' : 'memory'
      const options = [{ value: 'context', label: 'Reads' }, { value: written, label: 'Writes' }, usual, ...kindOptions(graph, ['context', written])]
      return { key, label: 'Carries', kind: 'workKind', min: 0, max: 0, options }
    }
    case 'times':
      return { key, label: 'Times', kind: 'count', unit: 'in one visit', min: 0, max: FACTORY_LIMITS.times }
    case 'parks':
      return { key, label: CALL_FREES_LABEL, kind: 'switch', min: 0, max: 0, hint: callWaitsSentence(link.parks === true) }
    // A hand-off that takes work of one kind alone (ai-factory-spec.md, 8.4).
    case 'only':
      return { key, label: 'Takes only', kind: 'workKind', min: 0, max: 0, options: [{ value: '', label: 'Any kind of work' }, ...kindOptions(graph)] }
  }
}

/**
 * The rows of a connector by what it is (3.4, "In a run" for connectors; the specification's 8.4 for "Takes
 * only", which follows "When"): those that lead, and the rest.
 */
function linkRows(link: Link, graph: FactoryGraph): { first: LinkKey[]; more: LinkKey[] } {
  if (link.role === 'flow') return { first: siblings(link, graph).length > 0 ? ['role', 'on', 'only', 'share', 'carries'] : ['role', 'on', 'only', 'carries'], more: [] }
  if (link.role === 'call') return { first: ['role', 'times', 'carries', 'parks'], more: ['share'] }
  return { first: ['role'], more: [] }
}

function isLink(of: Station | Link): of is Link {
  return 'edgeId' in of
}

/* ------------------------------------------------------------- the two lists */

/**
 * The rows that lead "In a run" for this kind of shape (7.5, "First rows") or connector (3.4, by what it is),
 * each in the words of 3.4. A shape that takes no part has none; a shape with a diagram inside that work
 * travels has "At once" alone. `many`: see `shapeRow`.
 */
export function runFields(of: Station | Link, graph: FactoryGraph, many = false): RunField[] {
  if (isLink(of)) return linkRows(of, graph).first.map((key) => linkRow(key, of, graph))
  const kind = runKind(of, graph)
  return leading(of, kind).map((key) => shapeRow(key, of, graph, kind, many))
}

/**
 * Every other row, behind "More", in the order of 7.5's last paragraph. Where the value of "Varies" is none of
 * its words ("Custom"), its slider is here: a second row for the same key, of kind 'share', after the row of
 * words when that one is behind "More" as well.
 */
export function moreFields(of: Station | Link, graph: FactoryGraph, many = false): RunField[] {
  if (isLink(of)) return linkRows(of, graph).more.map((key) => linkRow(key, of, graph))
  const kind = runKind(of, graph)
  const first = leading(of, kind)
  const rows: RunField[] = []
  for (const key of MORE_ORDER) {
    if (!applies(of, kind, key)) continue
    if (!first.includes(key)) rows.push(shapeRow(key, of, graph, kind, many))
    // A value between the words reads "Custom", and its slider follows: after the row itself where that is behind "More" too.
    if (key === 'varies' && variesChoices(of, kind === 'start').custom) rows.push({ key, label: 'Varies', kind: 'share', min: 0, max: 1 })
  }
  return rows
}

/**
 * The row of one run property as this shape or connector reads it, whether it leads, is behind "More" or is
 * not shown for it at all: the name of a number, for a view that speaks of one (a change of a scenario, a
 * column of a table). Undefined for a property the shape or the connector does not have.
 */
export function runField(of: Station | Link, graph: FactoryGraph, key: string): RunField | undefined {
  if (isLink(of)) return (EDGE_KEYS as readonly string[]).includes(key) ? linkRow(key as LinkKey, of, graph) : undefined
  return (NODE_KEYS as readonly string[]).includes(key) ? shapeRow(key as NodeKey, of, graph, runKind(of, graph)) : undefined
}

/* ------------------------------------------------------- the three sentences */

/**
 * The budgets a shape's spending counts against, as a run counts it (the core's R15, the engine's
 * `budgetWatches`): every shape with a budget drawn on it that watches this one. A budget does not watch itself
 * here.
 */
export function budgetsOver(station: Station, graph: FactoryGraph): Station[] {
  const out: Station[] = []
  for (const holder of graph.stations.values()) {
    if (!(holder.budget > 0) || holder.id === station.id) continue
    if (budgetWatches(graph, holder, station)) out.push(holder)
  }
  return out
}

/**
 * The sentence that stands in place of a shape's rows, or over them (3.4): "Takes no part in a run." for a
 * shape that takes none (a budget apart: it has its row); "Work goes inside: 'Inside an agent' runs in its
 * place. Its own time, outcomes and cost are not used." for a shape with a diagram inside that work travels
 * (`inside`: that diagram's name); why it starts work for the shape that only stands in as the start, whose
 * rows under it are its own: one sentence while nothing was said of it,
 * another once a person marked it as meant ("Make … the start": the fact `intended.noSource`). Null for every
 * other shape.
 */
export function runSentence(station: Station, graph: FactoryGraph, inside?: string): string | null {
  const kind = runKind(station, graph)
  if (kind === 'none') return 'Takes no part in a run.'
  if (kind !== 'inner') return standsIn(station, graph) ? (station.facts[intendedFact('noSource')] === 'yes' ? meantStartWords : standInWords)(station.label || 'this shape', station.every) : null
  const name = inside?.replace(/\s+/g, ' ').trim()
  return `Work goes inside: ${name ? `'${name}'` : 'the diagram inside'} runs in its place. Its own time, outcomes and cost are not used.`
}

/**
 * The line under "More" for a shape whose spending a budget watches (3.4): "Its spending counts against
 * Budget, $500." Null for a shape no budget watches, and for one that takes no part.
 */
export function budgetLine(station: Station, graph: FactoryGraph): string | null {
  if (station.role === 'none') return null
  const budgets = budgetsOver(station, graph)
  if (budgets.length === 0) return null
  const said = budgets.map((budget) => `${budget.label || 'a budget'}, ${formatMoney(budget.budget)}`)
  return `Its spending counts against ${said.length === 1 ? said[0] : `${said.slice(0, -1).join('; ')} and ${said[said.length - 1]}`}.`
}
