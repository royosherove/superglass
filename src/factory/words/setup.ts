import { CONCEPT_DEFAULTS, FAMILY_DEFAULTS, lentByItself, outcomeTone } from '../../model/factory'
import type { Tone } from '../../model/factory'
import type { Doer, NodeFactory, Seconds, StationId, WorkKindId } from '../../model/types'
import type { FactoryGraph, Link, Station } from '../engine'
import { formatCount, formatMoney, formatSpan, kindName, outcomeName, outcomeWords } from './format'
import { formatShare } from './names'

/**
 * How a factory's set-up is said (docs/design/ai-factory-spec.md, 6.1 and 6.3; docs/design/ai-factory-build.md,
 * 3.10): the numbers line under a shape, the tags on a connector, who works at a shape and what a connector
 * means for the two shapes it joins. The stage, the Design tab and the tables say a number the same way because
 * they ask here. Pure: no React, no stores.
 */

const DOERS: Readonly<Record<Doer, { one: string; many: string }>> = {
  agent: { one: 'an agent', many: 'by agents' },
  code: { one: 'code', many: 'by code' },
  person: { one: 'a person', many: 'by people' },
  system: { one: 'a system', many: 'systems' },
}

/**
 * Who works at a shape: "an agent", "code", "a person", "a system". With a count, how many shapes they work
 * at, as the line about the whole factory says it: "12 by agents", "4 by code", "3 by people", "23 systems".
 */
export function doerWords(by: Doer, count?: number): string {
  const words = Object.hasOwn(DOERS, by) ? DOERS[by] : DOERS.code
  if (count === undefined) return words.one
  if (count !== 1) return `${count} ${words.many}`
  return by === 'system' ? '1 system' : `1 by ${words.one}`
}

/** The sentence under "This is": what the connector means for the two shapes it joins, by name. */
export function roleSentence(link: Link, graph: FactoryGraph): string {
  const name = (id: string): string => graph.stations.get(id)?.label || 'this shape'
  const from = name(link.from)
  const to = name(link.to)
  switch (link.role) {
    case 'call':
      return `A call: ${from} asks ${to} and waits for the answer. The work stays at ${from}.`
    case 'uses':
      return `A use: while it works, ${from} holds one of ${to}.`
    case 'link':
      // A loop that is a relation: whatever logic it says, no run goes round it.
      if (link.from === link.to) return `A connector from ${from} to itself: nothing travels round it yet.`
      return `A relation: nothing travels. It only says that ${from} has to do with ${to}.`
    default:
      if (link.from === link.to && link.on !== '') return againWhile(from, link, graph)
      return `A hand-off: the work travels on to ${to}.`
  }
}

/**
 * A loop that is a hand-off for one outcome, as a run takes it: the work comes to the shape again for as long as
 * its visit ends so, and the shape's number of laps is the bound. Every arrival is a lap, so the number is said
 * as visits in all: with 3 the fourth arrival gives up.
 *
 * One piece of work ends every visit as the first outcome its shape lists. Where that is another outcome than
 * the loop's, a clause says so: a person who plays one piece of work then sees it pass the loop by, and is told
 * where it does come round.
 */
function againWhile(name: string, loop: Link, graph: FactoryGraph): string {
  const { on } = loop
  const station = graph.stations.get(loop.from)
  const laps = station?.laps ?? 0
  const bound = laps > 0 ? `at most ${laps === 1 ? '1 visit' : `${formatCount(laps)} visits`} in all` : 'with no limit'
  const first = station === undefined ? undefined : Object.keys(station.outcomes)[0]
  const alone = first === undefined || first === on ? '' : ` One piece of work ends as ${outcomeName(first)}: it comes round only in a load, or where a step of a story says so.`
  // Another hand-off out of the shape for the same outcome takes its part of that work: the loop is one way beside it.
  const others = station?.sends === 'all' ? 0 : [...graph.links.values()].filter((other) => other.id !== loop.id && other.from === loop.from && other.role === 'flow' && other.on === on).length
  const beside = others === 0 ? '' : `, beside ${others === 1 ? '1 other way' : `${formatCount(others)} other ways`} for ${outcomeName(on)}`
  return `Again while ${name} ends as ${outcomeName(on)}${beside}, ${bound}.${alone}`
}

/* ------------------------------------------------------- how often a shape starts work */

/** A gap of exactly one of its unit, as it is said after "every": "every hour", "every day". */
const ONE_OF: Readonly<Record<string, string>> = { '1 s': 'second', '1 min': 'minute', '1 h': 'hour', '1 day': 'day' }

/**
 * How often a shape that starts work starts it, alone: "every 30 min", "every hour", and "only when asked" for a
 * shape that sends only on request. For where the words before it have said what happens: after "drawn:".
 */
export function everyWords(every: Seconds): string {
  if (!(every > 0)) return 'only when asked'
  const span = formatSpan(every)
  return `every ${Object.hasOwn(ONE_OF, span) ? ONE_OF[span] : span}`
}

/**
 * What a shape that starts work does, and how often: "starts work every 30 min", "starts work only when asked".
 * The ONE place that says it: the line under a shape, Simulate's words and the text a
 * program reads ask here, so that nobody is shown a bare "every 30 min" and left to guess what happens then.
 * `short`: under a shape's name, which is the sentence's subject, and where two shapes that start work stand
 * side by side with 100 px for each line: "starts every 30 min", "starts only when asked".
 */
export function startsWorkWords(every: Seconds, short = false): string {
  return `${short ? 'starts' : 'starts work'} ${everyWords(every)}`
}

/**
 * Where the pace of a shape that stands in gets its row "Every": the trigger that the list's first fix adds, or
 * what starts a shape of its pack (`starter`: "an automation"). Said once, for both sentences.
 */
const triggerSetsPace = (name: string, starter: string): string => `${starter} in front of ${name} to set how often.`

/**
 * Why a shape that was never made a start starts work, where a person asks:
 * nothing in the drawing starts work, so a run lets the first shape that takes work stand in as the start
 * (`AUTO_SOURCE`). It says what ends that, a connector drawn into the shape from another, and where its pace is
 * set: a trigger in front of it has the row "Every" (the shape itself has no such row while it stands in).
 * `name`: the shape's, as a sentence names it. `starter`: what starts such a shape, with its article.
 */
export function standInWords(name: string, every: Seconds, starter = 'a trigger'): string {
  return `Nothing in this drawing starts work yet, so ${name} stands in: it ${startsWorkWords(every)}. Draw a connector into ${name} from the shape that should start, or add ${triggerSetsPace(name, starter)}`
}

/**
 * The same shape once a person has said that it is meant to start ("Make … the start" marks it and changes
 * nothing of a run: it goes on working on what it starts): the pace under its name, said of it as the start.
 * Neither sentence promises a row that the shape does not have.
 */
export function meantStartWords(name: string, every: Seconds, starter = 'a trigger'): string {
  return `${name} is where work starts: it ${startsWorkWords(every)} and works on what it starts. Add ${triggerSetsPace(name, starter)}`
}

/* ------------------------------------------------------- the line under a shape */

/** The line under a shape, and the properties its numbers are: the stage tells a person's own number from a usual one by them. */
type Line = { text: string; fields: ReadonlyArray<keyof NodeFactory> }

/** A count that is a limit: a whole number above nothing. */
const limited = (count: number): boolean => Number.isFinite(count) && count > 0

/** Facts joined into a line, with the properties they are; null when there is none. At most two. */
function lineOf(facts: ReadonlyArray<readonly [text: string, field: keyof NodeFactory] | null>): Line | null {
  const said = facts.filter((fact): fact is readonly [string, keyof NodeFactory] => fact !== null).slice(0, 2)
  return said.length === 0 ? null : { text: said.map(([text]) => text).join(', '), fields: said.map(([, field]) => field) }
}

/** The first outcome of a shape and its share of all of them: "passed 80%". Null for a shape that always ends as done. */
function firstOutcome(station: Station): readonly [string, keyof NodeFactory] | null {
  const outcomes = Object.entries(station.outcomes ?? {}).filter(([, share]) => Number.isFinite(share) && share > 0)
  const total = outcomes.reduce((sum, [, share]) => sum + share, 0)
  const first = Object.keys(station.outcomes ?? {})[0]
  if (outcomes.length === 0 || !(total > 0) || first === undefined) return null
  const share = Number.isFinite(station.outcomes[first]) && station.outcomes[first] > 0 ? station.outcomes[first] / total : 0
  return [`${outcomeWords(first)} ${formatShare(share)}`, 'outcomes']
}

/** The shapes of a graph that a use ends at, read once for each graph: other shapes hold their units while they work. */
const lenders = new WeakMap<FactoryGraph, ReadonlySet<StationId>>()

function lendersOf(graph: FactoryGraph): ReadonlySet<StationId> {
  let found = lenders.get(graph)
  if (!found) {
    const ends = new Set<StationId>()
    for (const link of graph.links.values()) if (link.role === 'uses') ends.add(link.to)
    found = ends
    lenders.set(graph, found)
  }
  return found
}

/**
 * True for a shape that lends its units to others. With the graph: a shape that a use ends at, whatever it is
 * made from, and no other. Without it the connectors cannot be seen, and the shape is told by what it is: a
 * computer, or a machine with a price an hour and nothing to decide.
 */
/**
 * True for a shape that does the step of another: the worker that a blueprint's stage holds while the stage
 * works. The stage is the step; a count of steps passes its worker by.
 */
export function doesAnothersStep(station: Station, graph: FactoryGraph): boolean {
  return station.readyWhenUsed === true && lendersOf(graph).has(station.id)
}

function lends(station: Station, graph?: FactoryGraph): boolean {
  if (graph) return lendersOf(graph).has(station.id)
  if (station.concept !== undefined && lentByItself(station.concept)) return true
  return (station.by === 'code' || station.by === 'system') && station.costPerHour > 0 && Object.keys(station.outcomes ?? {}).length === 0
}

/**
 * The line under a shape (Build 3.10, its first table): at most two facts, chosen by what the shape is, and the
 * properties those numbers are. Null when there is nothing to say.
 *
 * - Takes no part: nothing.
 * - Has a diagram inside that work travels: "work goes inside".
 * - Starts work: "starts every 30 min"; "starts only when asked" when it sends only on request.
 * - Holds work, the first that applies: "in batches of 20", "waits for every part", "holds each 1 day", "up to
 *   20 waiting", "waits up to 1 day"; else nothing.
 * - Lends its units to others: "10, $0.50 an hour".
 * - Worked by a person or an agent: "2 at once, 20 min"; with no limit, "20 min".
 * - Worked by code or a system, with outcomes: its time and its first outcome, "10 min, passed 80%"; with no
 *   time, "allowed 98%".
 * - Worked by code or a system, without outcomes: "8 at once, 6 s" when it has a limit; from 1 s up its time
 *   alone; else nothing.
 *
 * `graph`: the graph the shape is of. With it a shape lends its units when a use ends at it, and only then: a
 * pool of people that agents hold is said as "3, $40 an hour", and a machine with a price an hour that work
 * visits as the step it is. Without it the connectors cannot be seen, and a shape that lends is told by what it
 * is: a computer, or a machine with a price an hour and no outcomes.
 */
export function setupLine(station: Station, graph?: FactoryGraph): Line | null {
  if (station.role === 'none') return null
  if (station.inner !== undefined) return { text: 'work goes inside', fields: [] }
  if (station.role === 'source') return { text: startsWorkWords(station.every, true), fields: ['every'] }
  if (station.role === 'wait') {
    if (station.gathers > 1) return { text: `in batches of ${formatCount(station.gathers)}`, fields: ['gathers'] }
    if (station.joins) return { text: 'waits for every part', fields: ['joins'] }
    if (station.takes > 0) return { text: `holds each ${formatSpan(station.takes)}`, fields: ['takes'] }
    if (limited(station.holds)) return { text: `up to ${formatCount(station.holds)} waiting`, fields: ['holds'] }
    if (station.patience > 0) return { text: `waits up to ${formatSpan(station.patience)}`, fields: ['patience'] }
    return null
  }
  const atOnce = limited(station.workers) ? ([`${formatCount(station.workers)} at once`, 'workers'] as const) : null
  const time = station.takes > 0 ? ([formatSpan(station.takes), 'takes'] as const) : null
  if (lends(station, graph)) {
    const price = station.costPerHour > 0 ? ([`${formatMoney(station.costPerHour)} an hour`, 'costPerHour'] as const) : null
    // With a price the count stands alone before it ("10, $0.50 an hour"); without one it is said as a limit.
    return lineOf([limited(station.workers) ? ([price ? formatCount(station.workers) : `${formatCount(station.workers)} at once`, 'workers'] as const) : null, price])
  }
  if (station.by === 'person' || station.by === 'agent') return lineOf([atOnce, time])
  const outcome = firstOutcome(station)
  if (outcome) return lineOf([time, outcome])
  if (atOnce) return lineOf([atOnce, time])
  return station.takes >= 1 ? lineOf([time]) : null
}

/* ------------------------------------------------------- the tags on a connector */

/** What a call into a shape made from no concept carries when nobody said, by the shape's kind: a tag never says one of these of such a shape. */
const PLAIN_CALLS: ReadonlySet<WorkKindId> = new Set(['request', 'question', 'task', 'context'])

/** What a call carries when it writes what it calls: a memory write, a trace, a file (2.7). */
const WRITTEN: ReadonlySet<WorkKindId> = new Set(['memory', 'trace', 'file'])

/**
 * True when a call carries another kind than a call into that shape carries when nobody said (the core's 2.4,
 * the last column of the family table and the concepts that differ): then somebody set it. Of a shape made from
 * no concept the graph does not say what it usually carries: only a kind no such shape carries by itself counts.
 */
function callKindWasSet(link: Link, graph: FactoryGraph): boolean {
  if (link.carries === '') return false
  const to = graph.stations.get(link.to)
  const concept = to?.concept
  if (!to || concept === undefined) return !PLAIN_CALLS.has(link.carries)
  const row = Object.hasOwn(CONCEPT_DEFAULTS, concept) ? CONCEPT_DEFAULTS[concept] : undefined
  const family = row?.as ?? to.family
  const ofFamily = family !== undefined && Object.hasOwn(FAMILY_DEFAULTS, family) ? FAMILY_DEFAULTS[family as keyof typeof FAMILY_DEFAULTS].call : undefined
  return link.carries !== (row?.call ?? ofFamily ?? 'request')
}

/** A text as its bare words: what is neither a letter nor a digit stands between two words and says nothing. */
function bareWords(text: string): string {
  return text.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
}

/**
 * True when the connector's own label already says the outcome: its name ("failed", "On failed", "gaveUp") or
 * what it is called by itself ("Sent back with changes"), as whole words, whatever the capitals and whatever
 * stands beside them that is no letter and no digit ("failed.", "(failed)", "failed, try again"). A label of
 * nothing says nothing.
 */
function labelSays(label: string, outcome: string): boolean {
  const written = (typeof label === 'string' ? label : '').replace(/\s+/g, ' ').trim()
  if (written === '') return false
  const lower = written.toLowerCase()
  // The label is read twice: word by word, as an outcome's name is ("gaveUp" is "gave up"), and as it is written.
  const read = [bareWords(outcomeName(written)), bareWords(lower)]
  return [outcomeName(outcome), outcomeWords(outcome)].some((words) => {
    const wanted = bareWords(words)
    // An outcome named with no letter and no digit ("?") is said only by a label that writes it as a word of its own.
    if (wanted === '') return ` ${lower} `.includes(` ${words} `)
    return read.some((said) => ` ${said} `.includes(` ${wanted} `))
  })
}

/** The share a hand-off takes of the work that leaves its shape with the outcome it asks for; null when it is alone or all of them take the same. */
function shareOfItsOwn(link: Link, graph: FactoryGraph): number | null {
  const from = graph.stations.get(link.from)
  if (!from) return null
  const beside: Link[] = []
  for (const id of from.flows) {
    const other = graph.links.get(id)
    if (other && other.role === 'flow' && other.on === link.on) beside.push(other)
  }
  if (beside.length < 2 || !beside.includes(link)) return null
  const weight = (one: Link): number => (Number.isFinite(one.share) && one.share > 0 ? one.share : 0)
  const sum = beside.reduce((total, one) => total + weight(one), 0)
  if (!(sum > 0) || beside.every((one) => weight(one) === weight(beside[0]))) return null
  return weight(link) / sum
}

/**
 * One thing a connector says of itself: what it is about, its words and their tone. An outcome comes with its
 * name, and `said` when the connector's own label already says the word; a kind of work (carried, taken alone,
 * written) with the kind's id.
 */
export type LinkSaid =
  | { about: 'outcome'; text: string; tone: Tone; outcome: string; said: boolean }
  | { about: 'carries' | 'only' | 'writes'; text: string; tone: 'plain'; kind: WorkKindId }
  | { about: 'share' | 'times' | 'parks'; text: string; tone: 'plain' }

/**
 * Everything a connector says of itself (6.3; Build 3.10, its second table), in this order, and nothing for a
 * use or a relation (the look says it). The ONE reading of a connector's set-up: its tags are the first two of
 * these words (`linkTags`), its signs are drawn from the same entries (`lineSigns`).
 *
 * 1. the outcome a hand-off asks for, in its tone: "failed", "approved", "gave up";
 * 2. the kind it was set to carry ("tax form") or to take ("only pull requests");
 * 3. a share of its own among the hand-offs for one outcome: "30%";
 * 4. "×8" on a call made more than once;
 * 5. "parks" on a call that lets go while it waits;
 * 6. "writes" on a call that was set to write what it calls.
 *
 * Only a connector where something was set says anything: a call that carries what a call into that shape
 * usually carries says nothing of it.
 */
export function linkSays(link: Link, graph: FactoryGraph): LinkSaid[] {
  const says: LinkSaid[] = []
  if (link.role === 'flow') {
    if (link.on !== '') says.push({ about: 'outcome', text: outcomeWords(link.on), tone: outcomeTone(link.on), outcome: link.on, said: labelSays(link.label, link.on) })
    if (link.carries !== '') says.push({ about: 'carries', text: kindName(graph, link.carries), tone: 'plain', kind: link.carries })
    if (link.only !== '' && link.only !== undefined) says.push({ about: 'only', text: `only ${kindName(graph, link.only, 2)}`, tone: 'plain', kind: link.only })
    const share = shareOfItsOwn(link, graph)
    if (share !== null) says.push({ about: 'share', text: formatShare(share), tone: 'plain' })
  } else if (link.role === 'call') {
    const set = callKindWasSet(link, graph)
    const writes = set && WRITTEN.has(link.carries)
    if (set && !writes) says.push({ about: 'carries', text: kindName(graph, link.carries), tone: 'plain', kind: link.carries })
    if (Number.isFinite(link.times) && link.times > 1) says.push({ about: 'times', text: `×${formatCount(link.times)}`, tone: 'plain' })
    if (link.parks) says.push({ about: 'parks', text: 'parks', tone: 'plain' })
    if (writes) says.push({ about: 'writes', text: 'writes', tone: 'plain', kind: link.carries })
  }
  return says
}

/**
 * Which of the things a connector says of itself its tags hold: the first two, in their order. An outcome is
 * left out when the connector's own label already says that word, with whatever punctuation beside it
 * ("Failed.", "(failed)").
 */
export function saidInTags(says: readonly LinkSaid[]): LinkSaid[] {
  return says.filter((say) => !(say.about === 'outcome' && say.said)).slice(0, 2)
}

/** The tags of a connector, a third of the way along (6.3): what `saidInTags` keeps of what it says of itself (`linkSays`), each as its words and their tone. */
export function linkTags(link: Link, graph: FactoryGraph): Array<{ text: string; tone: Tone }> {
  return saidInTags(linkSays(link, graph)).map(({ text, tone }) => ({ text, tone }))
}
