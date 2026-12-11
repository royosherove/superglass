import type { FactoryGraph, Link, Station } from '../../../../factory/engine/types'
import { doesAnothersStep, everyWords, formatCount, formatMoney, formatRate, formatRates, formatShare, formatSpan, formatTokens, kindName, outcomeWords, rateUnit as sharedRateUnit, startsWorkWords } from '../../../../factory/words'
import { conceptById } from '../../../../model/defaults'
import type { EdgeFactory, EdgeRef, NodeFactory, ScenarioChange, Seconds, StationId, WorkKind, WorkKindId } from '../../../../model/types'
import { FACTORY_LIMITS } from '../../../../model/validate'
import type { WhatIf } from './whatIf'
import { callAsksWords, callHoldsWords, callWaitsWords } from '../../../../factory/words/callWaits'

/**
 * The words a change is said in (docs/design/ai-factory-spec.md, 10.6 rules 5 and 6; 8.4 for the words of each
 * number, which are Build's: the product says a number one way), and what a change names on a graph. The panel,
 * the plates, the copied text and what the agent reads all say a change through `describeChange`. Every time,
 * sum and count goes through src/factory/words. Pure: no React, no store.
 */

/** The longest name a what-if may have in a file (11.1). */
const NAME_LENGTH = FACTORY_LIMITS.whatIfName

/* -------------------------------------------------------- what a change names */

/** The shapes a change's target names, as the engine matches them (R16): one shape, or every shape of a concept. */
export function stationsOf(graph: FactoryGraph, target: ScenarioChange['target']): Station[] {
  const out: Station[] = []
  if (!target || 'edge' in target) return out
  for (const station of graph.stations.values()) {
    const hit = 'node' in target ? station.nodeId === target.node && station.diagram === (target.diagram ?? null) : station.concept !== undefined && station.concept === target.concept
    if (hit) out.push(station)
  }
  return out
}

/** The connector a change names: the first the engine would match, or null when it is gone. */
export function linkOf(graph: FactoryGraph, target: EdgeRef): Link | null {
  for (const link of graph.links.values()) if (link.edgeId === target.edge && link.diagram === (target.diagram ?? null)) return link
  return null
}

const usedBy = new WeakMap<FactoryGraph, Set<StationId>>()

/** Whether a shape is a computer: one by its concept, or anything a uses connector ends at. Its numbers are "machines" and the time "to get one". */
export function isComputer(graph: FactoryGraph, station: Pick<Station, 'id' | 'concept'>): boolean {
  if (station.concept === 'computer' || station.concept === 'local-computer') return true
  let used = usedBy.get(graph)
  if (!used) {
    used = new Set()
    for (const link of graph.links.values()) if (link.role === 'uses') used.add(link.to)
    usedBy.set(graph, used)
  }
  return used.has(station.id)
}

/**
 * Whether a set of properties is "Skip it" (10.6, rule 9): the shape passes work straight through. The set
 * names `catches: 0` since the specification's revision; one kept before that has no `catches` and is one all
 * the same. A set that says the shape catches flawed work is not a skip.
 */
export function isSkipped(set: Partial<NodeFactory> | Partial<EdgeFactory>): boolean {
  const s = set as Partial<NodeFactory>
  if (s.workers !== 0 || s.takes !== 0 || s.varies !== 0 || s.by !== 'code' || s.hours !== 'always') return false
  if (s.cost !== 0 || s.costPerHour !== 0 || s.tokens !== 0 || s.fails !== 0) return false
  if (s.catches !== undefined && s.catches !== 0) return false
  const outcomes = s.outcomes
  if (!outcomes || typeof outcomes !== 'object') return false
  const names = Object.keys(outcomes)
  return names.length === 0 || (names.length === 1 && outcomes[names[0]] === 1)
}

/* ------------------------------------------------------------------- numbers */

/**
 * How many times as much, or how wide a spread, in figures: "4", "1.5", "0.45". A whole one is a count and is
 * written as every count is (`formatCount`); one that is not whole keeps two decimals at most, with no zeros
 * trailing after them. The words folder has no word for a factor: every count, time, sum and share is said there.
 */
function factorWords(value: number): string {
  if (!Number.isFinite(value) || Math.abs(value - Math.round(value)) < 1e-9) return formatCount(value)
  return value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'] as const
const ORDINALS = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'] as const

/** A small whole number in letters: "two". From thirteen up in figures, as every count is written: "13", "1,250". */
export function numberWord(n: number): string {
  return Number.isInteger(n) && n >= 0 && n < NUMBER_WORDS.length ? NUMBER_WORDS[n] : formatCount(n)
}

/** Which one in a row: "third". From the thirteenth up in figures: "13th", "21st". */
export function ordinal(n: number): string {
  if (Number.isInteger(n) && n >= 0 && n < ORDINALS.length) return ORDINALS[n]
  if (!Number.isInteger(n) || n < 0) return formatCount(n)
  const tens = n % 100
  const ones = n % 10
  const tail = tens >= 11 && tens <= 13 ? 'th' : ones === 1 ? 'st' : ones === 2 ? 'nd' : ones === 3 ? 'rd' : 'th'
  return `${n}${tail}`
}

/** How many times as much, to begin a name with: "Twice", "4 times", "Half". */
export function timesWords(factor: number): string {
  if (!Number.isFinite(factor) || factor <= 0) return '0 times'
  if (Math.abs(factor - 2) < 1e-9) return 'Twice'
  if (Math.abs(factor - 0.5) < 1e-9) return 'Half'
  return `${factorWords(factor)} times`
}

/* --------------------------------------------------------------------- rates */

/*
 * A rate is said by src/factory/words/rate.ts and nowhere else (15.3). The three names below are the ones the
 * verdict, the score and the card import: each is a call of the shared function and adds nothing to it.
 */

/** The unit a rate is said in (10.5): by the hour when the run lasts two days or less or when the rate is over 100 a day, by the day otherwise. `rateUnit` of the words folder. */
export function rateUnit(runLength: Seconds, perDay: number): 'hour' | 'day' {
  return sharedRateUnit(runLength, perDay)
}

/** So many in so long, as a rate in that unit: "54 a day", "5.8 an hour", "0.033 a day". `formatRate` of the words folder. */
export function rate(count: number, over: Seconds, unit: 'hour' | 'day'): string {
  return formatRate(count, over, unit)
}

/** Two rates of one sentence, both in the unit of the larger one: ["54 a day", "12 a day"]. `formatRates` of the words folder. */
export function ratePair(a: number, b: number, over: Seconds): [string, string] {
  return formatRates(a, b, over)
}

/* ------------------------------------------------------------ a field in words */

type Kinds = ReadonlyMap<WorkKindId, WorkKind> | undefined

const numberOf = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

function kindWords(value: unknown, kinds: Kinds): string {
  const id = typeof value === 'string' ? value : ''
  return kinds?.get(id)?.name || id.replace(/-/g, ' ')
}

/** A kind of work as several of it are called: "pull requests". The one pluraliser is the words folder's (`kindName`). */
function kindsWords(value: unknown, kinds: Kinds): string {
  const id = typeof value === 'string' ? value : ''
  return kinds?.has(id) ? kindName(kinds, id, 2) : `${kindWords(value, kinds)}s`
}

function outcomeList(value: unknown, named: boolean): string {
  const shares = value && typeof value === 'object' ? Object.entries(value as Record<string, unknown>) : []
  if (shares.length === 0) return 'always done'
  return shares.map(([name, share]) => (named ? `${outcomeWords(name)} ${formatShare(numberOf(share))}` : formatShare(numberOf(share)))).join(', ')
}

/**
 * So many pieces of work, by what they are: "7 pull requests", "1 task"; "7 pieces of work" when they are not of
 * one kind (`kind` null) or of a kind the diagram does not know.
 */
export function workWords(count: number, kind: WorkKindId | null, graph: Pick<FactoryGraph, 'kinds'>): string {
  const n = formatCount(count)
  if (kind === null || !graph.kinds.has(kind)) return count === 1 ? `${n} piece of work` : `${n} pieces of work`
  return `${n} ${count === 1 ? kindWords(kind, graph.kinds) : kindsWords(kind, graph.kinds)}`
}

const VARIES: ReadonlyArray<[number, string, string]> = [
  [0, 'always takes the same', 'always the same'],
  [0.3, 'varies a little', 'a little'],
  [0.6, 'varies a lot', 'a lot'],
  [1, 'sometimes takes much longer', 'sometimes much longer'],
]

const DOERS: Record<string, string> = { agent: 'an agent', code: 'code', person: 'a person', system: 'a system' }
const ROLES: Record<string, string> = { source: 'starts work', work: 'does work', wait: 'holds work', none: 'takes no part' }
const LINK_ROLES: Record<string, string> = { flow: 'a hand-off', call: 'a call', uses: 'a use', link: 'a relation' }
const HOURS: Record<string, [string, string]> = {
  always: ['works all hours', 'all hours'],
  office: ['works office hours', 'office hours'],
  closed: ['is closed', 'closed'],
}

/** What the thing a property is said of is, where that changes the words. */
interface Of {
  /** The shape passes work on in batches, so its patience is the "or after" of the batch. */
  batch?: boolean
  /** A computer: its numbers have the names the card gives them, "machines" and "to get one". */
  computer?: boolean
  /** The connector is a call, whose share is how often it is made ("in 10% of visits"); a hand-off's share is a weight, and is said as the share of the work it takes ("share 30%"). */
  call?: boolean
  /** The shape starts work: the kind it is given is what it sends ("sends pull requests"); any other shape turns work into it. */
  source?: boolean
}

/**
 * One property and its value, two ways: as it follows the name of a shape ("2 at once", "takes 18 s") and bare,
 * as it stands after "drawn:" ("1", "6 s"). The words of each number are the Design tab's (8.4): "waits at
 * most", "passes on in batches of", "gives up after 3 laps", "is closed", "makes 10% of visits flawed", "catches
 * 50% of flawed work", "takes only pull requests", "8 in one visit", "turns work into pull requests". A number
 * that is 0 reads the same before and after "drawn:" ("no limit", "for ever", "one by one", "never").
 */
function say(field: string, value: unknown, bare: boolean, kinds?: Kinds, of: Of = {}): string {
  const { batch = false, computer = false, call = false, source = false } = of
  const n = numberOf(value)
  switch (field) {
    case 'workers':
      if (computer && n > 0 && !bare) return n === 1 ? '1 machine' : `${formatCount(n)} machines`
      return n > 0 ? (bare ? formatCount(n) : `${formatCount(n)} at once`) : 'no limit'
    case 'takes':
      if (computer && !bare) return `${formatSpan(n)} to get one`
      return bare ? formatSpan(n) : `takes ${formatSpan(n)}`
    case 'every':
      // After a shape's name what happens is said ("starts work every 15 min"); after "drawn:" how often alone.
      return bare ? everyWords(n) : startsWorkWords(n)
    case 'varies': {
      const known = VARIES.find(([at]) => Math.abs(at - n) < 1e-9)
      return known ? known[bare ? 2 : 1] : bare ? factorWords(n) : `varies ${factorWords(n)}`
    }
    case 'hours': {
      const known = HOURS[String(value)]
      return known ? known[bare ? 1 : 0] : String(value)
    }
    case 'holds':
      // "Holds at most" (8.4): 0 reads "no limit", in the line as after "drawn:".
      return n > 0 ? (bare ? formatCount(n) : `holds at most ${formatCount(n)}`) : bare ? 'no limit' : 'no limit to what it holds'
    case 'patience':
      if (!(n > 0)) return bare ? 'for ever' : 'waits for ever'
      return bare ? formatSpan(n) : batch ? `or after ${formatSpan(n)}` : `waits at most ${formatSpan(n)}`
    case 'gathers':
      return n > 0 ? (bare ? formatCount(n) : `passes on in batches of ${formatCount(n)}`) : bare ? 'one by one' : 'passes on one by one'
    case 'joins':
      return bare ? (value ? 'yes' : 'no') : value ? 'waits for every part' : 'does not wait for every part'
    case 'outcomes':
      return outcomeList(value, true)
    case 'sends':
      return `${bare ? '' : 'sends to '}${value === 'all' ? 'every way on' : 'one of the ways on'}`
    case 'laps':
      if (!(n > 0)) return bare ? 'never' : 'never gives up'
      return bare ? formatCount(n) : `gives up after ${n === 1 ? '1 lap' : `${formatCount(n)} laps`}`
    case 'makes':
      // The rows "Sends" (a shape that starts work) and "Turns it into" (8.4), whose empty kind reads "It leaves as it came".
      if (source) return value ? `${bare ? '' : 'sends '}${kindsWords(value, kinds)}` : bare ? 'the usual kind' : 'sends the usual kind of work'
      return value ? `${bare ? '' : 'turns work into '}${kindsWords(value, kinds)}` : bare ? 'as it came' : 'leaves work as it came'
    case 'cost':
      return `${bare ? '' : 'costs '}${formatMoney(n)} a visit`
    case 'costPerHour':
      return `${bare ? '' : 'costs '}${formatMoney(n)} an hour`
    case 'tokens':
      return bare ? formatTokens(n) : `uses ${formatTokens(n)}`
    case 'fails':
      return bare ? formatShare(n) : n > 0 ? `crashes in ${formatShare(n)} of visits` : 'never crashes'
    case 'flaws':
      return bare ? formatShare(n) : n > 0 ? `makes ${formatShare(n)} of visits flawed` : 'makes no visit flawed'
    case 'catches':
      return bare ? formatShare(n) : n > 0 ? `catches ${formatShare(n)} of flawed work` : 'catches no flawed work'
    case 'only':
      return value ? `${bare ? '' : 'takes only '}${kindsWords(value, kinds)}` : bare ? 'any kind of work' : 'takes any kind of work'
    case 'resumes':
      return bare ? (value ? 'carries on' : 'starts again') : value ? 'carries on where it was after a crash' : 'starts again after a crash'
    case 'budget':
      // "May spend": 0 reads "no limit", as Build's row has it, in the line as after "drawn:".
      return n > 0 ? `${bare ? '' : 'may spend '}${formatMoney(n)} in a run` : bare ? 'no limit' : 'no limit to what it may spend'
    case 'role':
      return ROLES[String(value)] ?? LINK_ROLES[String(value)] ?? String(value)
    case 'by':
      return `${bare ? '' : 'done by '}${DOERS[String(value)] ?? String(value)}`
    case 'facts':
      return 'what is said about it'
    case 'carries':
      return value ? `${bare ? '' : 'carries '}${kindWords(value, kinds)}` : bare ? 'what comes' : 'carries what comes'
    case 'on':
      // The row "When" of a hand-off (8.4): "It ends as failed", "Any way that has no connector of its own".
      if (!value) return `${bare ? '' : 'for '}any way that has no connector of its own`
      return `${bare ? '' : 'when '}it ends as ${outcomeWords(String(value))}`
    case 'share':
      // A call's share is how often it is made (8.4, "How often": "In 100% of visits").
      if (call) return bare ? formatShare(n) : `in ${formatShare(n)} of visits`
      // A hand-off's is a weight: `said` hands over the share of the work it stands for. Over one it can only be the weight itself.
      if (n > 1) return bare ? factorWords(n) : `share ${factorWords(n)}`
      return bare ? formatShare(n) : `share ${formatShare(n)}`
    case 'times':
      // The row "Times" of a call (8.4): "8 in one visit".
      return bare ? formatCount(n) : `${formatCount(n)} in one visit`
    case 'parks':
      return bare ? callHoldsWords(Boolean(value)) : callWaitsWords(Boolean(value))
    default:
      return `${field} ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`
  }
}

/**
 * A property and its value as they follow the name of a shape: "2 at once", "takes 18 s", "starts work every
 * 15 min". `bare`: as they stand after "drawn:" ("every 15 min").
 */
export function fieldWords(field: string, value: unknown, bare = false): string {
  return say(field, value, bare)
}

/* ----------------------------------------------------------- a change in words */

/** How a change whose shape or connector is not in the diagram any more is named. */
const GONE_SHAPE = '(a shape that is gone)'
const GONE_CONNECTOR = '(a connector that is gone)'

const nameOf = (station: Station | undefined): string => (station && station.label ? station.label : 'A shape')

/**
 * Whether a shape's label names several: its last word is the last word of its concept's name with an "s"
 * ("Reviewers" for a Reviewer, "Cloud computers" for a Cloud computer). Its verb is then said in the plural.
 * Nothing else in the letters of a label is certain: "Explain the exceptions" and "Fetch ledgers" end in a plural
 * noun and are one step each, as rule 7's own example has it, so every other label keeps the singular.
 */
function namesSeveral(station: Station | undefined): boolean {
  const concept = station?.concept ? conceptById(station.concept) : undefined
  const one = concept?.name.trim().split(/\s+/).pop()?.toLowerCase()
  const last = station?.label.trim().split(/\s+/).pop()?.toLowerCase()
  return one !== undefined && one !== '' && last === `${one}s`
}

/**
 * Where a shape of a diagram inside another shape is, to tell it from one of the same name outside: " inside
 * Always-on agent", and " and 2 more" when several shapes open that diagram. Nothing in the main diagram.
 */
function inside(parents: ReadonlyArray<StationId | null | undefined>, graph: FactoryGraph): string {
  const names: string[] = []
  for (const parent of parents) {
    const label = parent ? graph.stations.get(parent)?.label : undefined
    if (label && !names.includes(label)) names.push(label)
  }
  if (names.length === 0) return ''
  return ` inside ${names[0]}${names.length > 1 ? ` and ${names.length - 1} more` : ''}`
}

/** Whether two maps of outcomes have the same names in the same order: then the drawn shares need no names. */
function sameNames(a: unknown, b: unknown): boolean {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const left = Object.keys(a)
  const right = Object.keys(b)
  return left.length === right.length && left.every((name, index) => name === right[index])
}

/** What is drawn, after "drawn:"; "mixed" when the shapes of a concept do not agree. */
function drawnWords(field: string, value: unknown, drawn: readonly unknown[], kinds: Kinds, of: Of): string {
  const first = drawn[0]
  if (drawn.some((other) => JSON.stringify(other) !== JSON.stringify(first))) return 'mixed'
  if (field === 'outcomes') return outcomeList(first, !sameNames(value, first))
  return say(field, first, true, kinds, of)
}

/** A change in its parts: what it is about, what joins the two, and what it says of it. */
interface Said {
  /** "Reviewer", "Bedrock inside Always-on agent", "Coding agent to Bedrock". */
  name: string
  /** ": " before a list of numbers, " is " before "skipped", " " before a verb. */
  joint: string
  /** "2 at once (drawn: 1)", "skipped", "every 15 min (drawn: every 30 min)". */
  words: string
}

/**
 * The fields of a change in the order they are said: as they are stored, but for one pair. How long a batch waits
 * is said right after its size, "passes on in batches of 20, or after 1 h", whoever stored the two and in which
 * order: "or after 1 h" says nothing before the batch it speaks of, and one change is said one way wherever it is
 * listed (ai-factory-toc.md, T6).
 */
function inSaidOrder(fields: string[]): string[] {
  const size = fields.indexOf('gathers')
  const wait = fields.indexOf('patience')
  if (size < 0 || wait < 0 || wait === size + 1) return fields
  const rest = fields.filter((field) => field !== 'patience')
  rest.splice(rest.indexOf('gathers') + 1, 0, 'patience')
  return rest
}

/** The list form: "Reviewer: 2 at once (drawn: 1)". */
function listed(name: string, set: Record<string, unknown>, drawn: ReadonlyArray<Record<string, unknown>>, kinds: Kinds, withDrawn: boolean, what: Of = {}): Said {
  const fields = inSaidOrder(Object.keys(set))
  const batch = numberOf(set.gathers) > 0 || (set.gathers === undefined && drawn.some((one) => numberOf(one.gathers) > 0))
  const of: Of = { ...what, batch }
  const words = fields.map((field) => say(field, set[field], false, kinds, of)).join(', ')
  if (!withDrawn || drawn.length === 0 || fields.length === 0) return { name, joint: ': ', words }
  return { name, joint: ': ', words: `${words} (drawn: ${fields.map((field) => drawnWords(field, set[field], drawn.map((one) => one[field]), kinds, of)).join(', ')})` }
}

/**
 * The share of the work a hand-off takes when it has this weight: its weight over the weights of all the
 * hand-offs that leave its shape for the same outcome (8.4, "Share": a weight, shown as a percentage). Alone, it
 * takes all of it whatever it weighs.
 */
function shareAmong(link: Link, graph: FactoryGraph, weight: unknown): number {
  const sound = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)
  let others = 0
  let beside = 0
  for (const id of graph.stations.get(link.from)?.flows ?? []) {
    const other = graph.links.get(id)
    if (!other || other.id === link.id || other.role !== 'flow' || other.on !== link.on) continue
    beside++
    others += sound(other.share)
  }
  if (beside === 0) return 1
  const mine = sound(weight)
  return mine + others > 0 ? mine / (mine + others) : 0
}

function said(change: ScenarioChange, graph: FactoryGraph, withDrawn: boolean): Said {
  const target = change.target
  const set = (change.set ?? {}) as Record<string, unknown>
  const fields = Object.keys(set)
  const kinds = graph.kinds

  if (target && 'edge' in target) {
    const link = linkOf(graph, target)
    if (!link) return listed(GONE_CONNECTOR, set, [], kinds, false)
    const from = nameOf(graph.stations.get(link.from))
    const to = nameOf(graph.stations.get(link.to))
    const openers: Array<StationId | null | undefined> = []
    for (const one of graph.links.values()) if (one.edgeId === target.edge && one.diagram === (target.diagram ?? null)) openers.push(graph.stations.get(one.from)?.parent)
    const where = inside(openers, graph)
    if (fields.length === 1 && fields[0] === 'parks' && link.role === 'call') {
      const lets = callAsksWords(Boolean(set.parks), namesSeveral(graph.stations.get(link.from)))
      return { name: `${from}${where}`, joint: ' ', words: `${lets} ${to}` }
    }
    const drawnLink = link as unknown as Record<string, unknown>
    if (link.role !== 'flow' || !('share' in set)) return listed(`${from} to ${to}${where}`, set, [drawnLink], kinds, withDrawn, { call: link.role === 'call' })
    // A hand-off's share is a weight among the ways on for one outcome: it is said as the share of the work it takes.
    return listed(`${from} to ${to}${where}`, { ...set, share: shareAmong(link, graph, set.share) }, [{ ...drawnLink, share: shareAmong(link, graph, link.share) }], kinds, withDrawn)
  }

  const stations = stationsOf(graph, target)
  if (stations.length === 0) return listed(GONE_SHAPE, set, [], kinds, false)
  const name =
    target && 'concept' in target && stations.length > 1
      ? `Every ${conceptById(target.concept)?.name ?? target.concept}`
      : `${nameOf(stations[0])}${inside(
          stations.map((station) => station.parent),
          graph,
        )}`
  const drawn = stations as unknown as ReadonlyArray<Record<string, unknown>>
  // "Reviewers are skipped": one shape whose label names several. "Every Reviewer is skipped" stays as it is.
  const several = stations.length === 1 && namesSeveral(stations[0])
  const is = several ? ' are ' : ' is '
  if (isSkipped(set as Partial<NodeFactory>)) return { name, joint: is, words: 'skipped' }
  // "Reviewer is closed", in the word Build's row "Works" has for it ("Closed").
  if (fields.length === 1 && fields[0] === 'hours' && set.hours === 'closed') return { name, joint: is, words: 'closed' }
  // A source is said like any shape: "Mail stream: starts work every minute (drawn: every 10 min)", "Mail stream: starts work only when asked".
  // A number has one name in the whole product: a computer's are "machines" and "to get one", as on the card; the
  // kind of work a shape is given is what a source sends and what any other shape turns work into (8.4).
  // A worker that a blueprint's stage holds is the agent it is, not a machine, and is ready the moment the stage
  // takes it: its time, which no run uses, is said only where a change sets nothing else.
  const held = stations.every((station) => doesAnothersStep(station, graph))
  const told = held && fields.length > 1 ? Object.fromEntries(fields.filter((field) => field !== 'takes').map((field) => [field, set[field]])) : set
  return listed(name, told, drawn, kinds, withDrawn, {
    computer: !held && stations.every((station) => isComputer(graph, station)),
    source: stations.every((station) => station.role === 'source'),
  })
}

/**
 * A change in one line (10.6, rule 6): the shape, the number, and what is drawn in brackets. "Reviewer: 2 at once
 * (drawn: 1)", "Bedrock: takes 18 s (drawn: 6 s)", "Explain the exceptions lets go while it asks Inbox",
 * "Reviewer is skipped", "CI pipeline: passed 60%, failed 40% (drawn: 80%, 20%)", "Mail stream: starts work every
 * minute (drawn: every 10 min)", "Reviewer is closed". A shape of a diagram inside
 * another shape says where it is ("Bedrock inside Always-on agent"). A computer's numbers are said as the card
 * names them ("Cloud computers: 5 machines (drawn: 10)"). A shape whose label is the plural of what it is takes
 * the plural ("Reviewers are skipped"). A change whose shape is not in the diagram any more is said of "(a shape
 * that is gone)".
 */
export function describeChange(change: ScenarioChange, graph: FactoryGraph): string {
  const { name, joint, words } = said(change, graph, true)
  return `${name}${joint}${words}`
}

/**
 * The same change read ON its shape or connector, where its name need not be said again (a plate, 10.6 "On the
 * stage"): "2 at once (drawn: 1)", "takes 18 s (drawn: 6 s)", "skipped", "closed", "starts work every
 * 15 min (drawn: every 30 min)", "starts work only when asked (drawn: every 30 min)", "5 in one visit (drawn: 3)", "lets go
 * while it asks Inbox".
 */
export function describeChangeHere(change: ScenarioChange, graph: FactoryGraph): string {
  return said(change, graph, true).words
}

/** What a what-if with no change is called until it holds one or a person names it. */
const EMPTY_NAME = 'New what-if'

/**
 * The name a what-if gets by itself (4.1, rule 6): its first change in words, "Reviewer: 2 at once", and "and 2
 * more" when there are more. Never longer than a file keeps: a long first change is cut short.
 */
export function whatIfName(changes: readonly ScenarioChange[], graph: FactoryGraph): string {
  if (changes.length === 0) return EMPTY_NAME
  const { name, joint, words } = said(changes[0], graph, false)
  const first = `${name}${joint}${words}`
  const tail = changes.length > 1 ? ` and ${changes.length - 1} more` : ''
  const room = NAME_LENGTH - tail.length
  return `${first.length > room ? `${first.slice(0, room - 1).trimEnd()}…` : first}${tail}`
}

/** What a what-if holds, a line for each change; one that holds none says "Nothing in it yet." (4.1, rule 3). */
export function whatIfLines(whatIf: Pick<WhatIf, 'changes'>, graph: FactoryGraph): string[] {
  const changes = whatIf.changes ?? []
  return changes.length === 0 ? ['Nothing in it yet.'] : changes.map((change) => describeChange(change, graph))
}
