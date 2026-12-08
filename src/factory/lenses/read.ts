import type { ArchDocument, Color, Doer, FactoryRun, NodeRef, StationId } from '../../model/types'
import type { FactoryLens } from '../../store/uiStore'
import { asksPerson, endsOf, findingId, inScope, isIntended, listNames, readingOrder, startsOf, wayAvoiding } from '../advice/read'
import type { FactoryGraph, Link, RunReader, Station } from '../engine/types'
import { teamsLens } from '../teams/lens'
import { formatCount } from '../words'
import { remember } from './badge'
import { askedAt, asksEveryTime, asksInto, asksThem, isPerson, servedBy } from './people'
import { isRecord, isStore, leavesRecord, linksInto, otherEnd, readsOf, recordLinksOf, takesPart, writesOf } from './rules'
import type { LensGroup, LensReading } from './types'

/**
 * What a lens reads from the drawing (docs/design/ai-factory-spec.md, 2.7 and 6.1): the groups of the legend,
 * what is lit, and its sentences. Six lenses read the drawing ("Who does the work", "Memory and context", "What
 * runs by itself", "What leaves a record", "People", and "Teams", whose reading is src/factory/teams/lens.ts); the
 * others only print on shapes and have no reading.
 *
 * In every reading `nodes` and `edges` are ids in the diagram on the stage, `count` counts the whole document
 * (a diagram that several shapes open is drawn once, so its shapes are counted once), and a sentence names the
 * shapes of the diagram on the stage in reading order, five names at most, shapes of one name once. A count in
 * a group's name or in a sentence is said by the words module (15.3). Pure: no React, no store, no scene.
 */

/** The colours of 2.7's table. */
const VIOLET = '#8f7df2'
const SKY = '#45b6ff'
const PINK = '#ff7eb6'
const SLATE = '#8a94a6'
const PALE_BLUE = '#7fd6e8'
const BLUE = '#3d6dff'
const TEAL = '#1fc8b8'
const GREEN = '#2fc55e'
/** Where people are asked. Not amber `#ffb627`: that is the selection's colour on a dark diagram, and a ringed shape read as a selected one. */
const ORANGE = '#ff8a3d'

/** A sentence names five shapes at most. */
const MOST_NAMES = 5
/** "What runs by itself" speaks of two ends at most: the legend has room for two sentences. */
const MOST_ENDS = 2
/** How deep diagrams inside diagrams are looked into for a person: a run goes three deep (the core's I4), and no drawing goes round for ever. */
const INSIDE_DEEP = 8

/** What every lens says of a diagram none of whose shapes is in a run: the specification's sentence for it (10.5), as Simulate's card says it. */
const NOTHING_TAKES_PART = 'Nothing here takes part in a run.'

/** The memories: stores that are meant to be written as the factory learns. */
const MEMORY_CONCEPTS: ReadonlySet<string> = new Set(['long-term-memory', 'short-term-memory', 'memory-index'])

/** What a reading is made from: the document, its graph, the diagram on the stage, its shapes in reading order, every shape of the document, and the run on the stage (null with none). */
export interface Stage {
  doc: ArchDocument
  graph: FactoryGraph
  scope: StationId
  here: Station[]
  all: Station[]
  run: FactoryRun | null
}

type Reading = Omit<LensReading, 'lens'>

/** A shape's name on one line; '' for a shape nobody named. */
const written = (s: Station): string => s.label.replace(/\s+/g, ' ').trim()

const nameOf = (s: Station): string => written(s) || 'a shape with no name'

/**
 * What two shapes of one name share, however each is capitalised: "Long-term memory" and "Long-Term Memory" are
 * one name to a reader. A shape nobody named reads by the name of its concept (the graph says so), so two
 * memories of one concept with no name of their own share that one.
 */
const sameName = (s: Station): string => written(s).toLowerCase()

/**
 * "A, B and C", and past five names "A, B, C, D, E and 3 more". Shapes that share a name are said once, where
 * the first of them stands in reading order: "5 shapes named person" (a drawing copied from a whiteboard has
 * them), so no sentence says one name five times over.
 */
function someNames(stations: readonly Station[]): string {
  const shapesOf = new Map<string, number>()
  for (const s of stations) shapesOf.set(written(s), (shapesOf.get(written(s)) ?? 0) + 1)
  const said = [...shapesOf]
  const names = said.slice(0, MOST_NAMES).map(([name, count]) => {
    if (count === 1) return name || 'a shape with no name'
    return name ? `${formatCount(count)} shapes named ${name}` : `${formatCount(count)} shapes with no name`
  })
  let more = 0
  for (const [, count] of said.slice(MOST_NAMES)) more += count
  if (more > 0) names.push(`${formatCount(more)} more`)
  return listNames(names)
}

function refOf(s: Station): NodeRef {
  return s.diagram === null ? { node: s.nodeId } : { node: s.nodeId, diagram: s.diagram }
}

function unique<T>(list: readonly T[]): T[] {
  return [...new Set(list)]
}

/** How many shapes of the drawing: the copies of a shape of a diagram that several shapes open are one shape. */
function countShapes(stations: readonly Station[]): number {
  const drawn = new Set<string>()
  for (const s of stations) drawn.add(`${s.diagram ?? ''}\u0000${s.nodeId}`)
  return drawn.size
}

/** True for a connector of the diagram on the stage. */
function onStage(stage: Stage, link: Link): boolean {
  return (stage.graph.stations.get(link.from)?.parent ?? '') === stage.scope
}

/**
 * One group: the shapes for which `member` holds. `nodes` are those on the stage, `count` those of the whole
 * document; `edges` the given connectors that are on the stage. `name` may say the count ("Read by 6 shapes").
 */
function group(stage: Stage, id: string, name: string | ((count: number) => string), color: Color | null, member: (s: Station) => boolean, links: readonly Link[] = []): LensGroup {
  const count = countShapes(stage.all.filter(member))
  return {
    id,
    name: typeof name === 'string' ? name : name(count),
    color,
    nodes: unique(stage.here.filter(member).map((s) => s.nodeId)),
    edges: unique(links.filter((link) => onStage(stage, link)).map((link) => link.edgeId)),
    count,
  }
}

/** The one helper that makes a group, as a reading of another folder is handed it (src/factory/teams/lens.ts). */
export type MakeGroup = typeof group

/** Remembers what a rule says of each shape: a reading asks it of the stage and of the whole document. */
function known<T>(read: (s: Station) => T): (s: Station) => T {
  const cache = new Map<StationId, T>()
  return (s) => {
    if (cache.has(s.id)) return cache.get(s.id) as T
    const value = read(s)
    cache.set(s.id, value)
    return value
  }
}

/* ----------------------------------------------------------- who does the work */

function byLens(stage: Stage): Reading {
  const of = (by: Doer) => (s: Station) => takesPart(s) && s.by === by
  const people = stage.here.filter(of('person'))
  // The counts are of the diagram on the stage; a sentence about the factory must be true of the factory.
  const anywhere = stage.all.some(of('person'))
  return {
    groups: [group(stage, 'agent', 'Agents', VIOLET, of('agent')), group(stage, 'code', 'Code', SKY, of('code')), group(stage, 'person', 'People', PINK, of('person')), group(stage, 'system', 'Systems', SLATE, of('system'))],
    focus: false,
    says: [people.length > 0 ? `People stand at ${someNames(people)}.` : anywhere ? 'No person works in this diagram.' : 'No person works anywhere in this factory.'],
    found: [],
  }
}

/* ---------------------------------------------------------- memory and context */

const shapes = (n: number): string => (n === 0 ? 'nothing' : n === 1 ? '1 shape' : `${formatCount(n)} shapes`)

function isMemory(s: Station): boolean {
  return s.concept !== undefined && MEMORY_CONCEPTS.has(s.concept) && isStore(s)
}

/** True for a shape that some connector brings work to or takes work from: a relation alone carries none. */
function carriesWork(graph: FactoryGraph, s: Station): boolean {
  return s.flows.length > 0 || s.calls.length > 0 || s.uses.length > 0 || linksInto(graph, s.id).some((link) => link.role !== 'link')
}

/** True for a shape that a hand-off brings work to. */
function handedInto(graph: FactoryGraph, s: Station): boolean {
  return linksInto(graph, s.id).some((link) => link.role === 'flow')
}

function memoryLens(stage: Stage): Reading {
  const { doc, graph } = stage
  const reads = new Set<Link>()
  const writes = new Set<Link>()
  const readers = new Set<StationId>()
  const writers = new Set<StationId>()
  /** The names of the stores that something writes, anywhere in the document. */
  const writtenNames = new Set<string>()
  for (const store of stage.all) {
    if (!isStore(store)) continue
    for (const link of readsOf(store, graph)) {
      reads.add(link)
      readers.add(otherEnd(link, store))
    }
    const writing = writesOf(store, graph)
    for (const link of writing) {
      writes.add(link)
      writers.add(otherEnd(link, store))
    }
    if (writing.length > 0) writtenNames.add(sameName(store))
  }
  const stores = stage.here.filter(isStore)
  // Advice's rule for a store nobody reads (its A6), on 2.7's stores, reads and writes: written, or a memory that carries work, and read by nothing.
  const neverRead = stores.filter(
    (s) => takesPart(s) && readsOf(s, graph).length === 0 && (writesOf(s, graph).length > 0 || (isMemory(s) && carriesWork(graph, s))) && !isIntended(doc, refOf(s), 'storeNeverRead'),
  )
  // A memory that is read and that nothing writes. One that work is handed into is written by the line it stands
  // on (a hand-off into a store writes it), so the lens never says of it that it is never written. Nor of a
  // memory the document draws twice: where a store of the same name is written in any diagram (the overview has
  // "Long-term memory" on the line that feeds it, and the diagram inside an agent has it again as what the loop
  // looks up), the reader takes both for one memory, and "never written" is not true of it.
  const neverWritten = stores.filter((s) => takesPart(s) && isMemory(s) && readsOf(s, graph).length > 0 && writesOf(s, graph).length === 0 && !writtenNames.has(sameName(s)))
  const says: string[] = []
  if (stores.length === 0) says.push(stage.all.some(isStore) ? 'No store of memory or context is in this diagram.' : 'This factory has no store of memory or context.')
  if (neverWritten.length > 0) says.push(`Never written: ${someNames(neverWritten)}.`)
  return {
    groups: [
      group(stage, 'stores', 'Stores', PALE_BLUE, isStore),
      group(stage, 'reads', (count) => `Read by ${shapes(count)}`, PALE_BLUE, (s) => readers.has(s.id), [...reads]),
      group(stage, 'writes', (count) => `Written by ${shapes(count)}`, BLUE, (s) => writers.has(s.id), [...writes]),
    ],
    focus: true,
    says,
    // Advice has one finding for each store, so each store has its line: a line leads to one finding.
    found: neverRead.map((store) => ({ say: `Never read: ${nameOf(store)}.`, finding: findingId('storeNeverRead', refOf(store)) })),
  }
}

/* --------------------------------------------------------- what runs by itself */

/**
 * True for a shape with a diagram inside in which a person works, however deep. The shape stands for what is
 * in it: the inside is not walked way by way.
 */
function personInside(s: Station, graph: FactoryGraph, depth = 0): boolean {
  if (!s.inner || depth > INSIDE_DEEP) return false
  return inScope(graph, s.id).some((inside) => takesPart(inside) && (inside.by === 'person' || personInside(inside, graph, depth + 1)))
}

function unattendedLens(stage: Stage): Reading {
  const { doc, graph, scope } = stage
  const asks = known((s: Station) => asksPerson(s, graph))
  // A person works at a shape, or in the diagram inside it: work that goes in passes through that person's hands.
  const works = known((s: Station) => s.by === 'person' || personInside(s, graph))
  const person = (s: Station): boolean => takesPart(s) && works(s)
  const asker = (s: Station): boolean => takesPart(s) && !works(s) && asks(s)
  const alone = (s: Station): boolean => takesPart(s) && !works(s) && !asks(s)
  // A person is on the way where a person works, or where the work stops to ask one.
  const attended = (s: Station): boolean => takesPart(s) && (works(s) || asks(s))

  const says: string[] = []
  const starts = startsOf(graph, scope)
  if (starts.length > 0) {
    for (const end of readingOrder(doc, endsOf(graph, scope))) {
      if (says.length === MOST_ENDS) break
      // An end where a person works says nothing about what runs by itself.
      if (works(end)) continue
      if (wayAvoiding(graph, starts, end, attended)) {
        // An end that itself asks a person is ringed as one that asks: there the person is at the end of the way,
        // and "can be reached without a person" would read as the opposite of the ring beside it.
        says.push(asks(end) ? `${nameOf(end)} ${asksEveryTime(end, graph) ? 'asks' : 'can ask'} a person.` : `${nameOf(end)} can be reached without a person.`)
        continue
      }
      const way = wayAvoiding(graph, starts, end, () => false)
      if (!way) continue
      // The shape every way passes: without it, no work gets there.
      const gate = way.stations.slice(1, -1).find((s) => attended(s) && wayAvoiding(graph, starts, end, (other) => other.id === s.id) === null)
      if (!gate) says.push(`${nameOf(end)} is reached only through a person.`)
      else if (gate.by === 'person') says.push(`${nameOf(end)} is reached only through ${nameOf(gate)}.`)
      else if (works(gate)) says.push(`${nameOf(end)} is reached only through ${nameOf(gate)}, where a person works.`)
      // A call that only some visits make (a share under 1), or one made somewhere inside the shape, is not made of all the work that passes.
      else says.push(`${nameOf(end)} is reached only through ${nameOf(gate)}, which ${asksEveryTime(gate, graph) ? 'asks' : 'can ask'} a person.`)
    }
  }
  if (says.length === 0) {
    const ends = endsOf(graph, scope)
    if (!stage.here.some(takesPart)) says.push(NOTHING_TAKES_PART)
    else if (starts.length > 0 && ends.length > 0 && ends.every(works)) says.push('Every way through this diagram ends with a person.')
    else says.push('No work reaches an end in this diagram.')
  }
  return {
    groups: [group(stage, 'itself', 'Runs by itself', SKY, alone), group(stage, 'asks', 'Asks a person', TEAL, asker), group(stage, 'person', 'A person', PINK, person)],
    focus: false,
    says,
    found: [],
  }
}

/* -------------------------------------------------------- what leaves a record */

/**
 * The shortest road by which a shape comes to leave a record, by the list of commands, said wherever the legend
 * says that one leaves none : whoever reads "leaves no record" is told how to make one. Where a record
 * stands on the diagram the road goes to it by its name: typed alone, the name of a shape that is there finds
 * that shape and joins nothing. Where none stands there the road adds one after the selected shape, joined from
 * it, by the name the model gives a new "traces". No Return is counted: how many the list and its dialog ask for
 * is theirs to say.
 */
function roadToARecord(stage: Stage, shape: string): string {
  const record = stage.here.find(isRecord)
  return `select ${shape}, press /, type ${record ? `connect to ${written(record)}` : 'Traces'} and press Return.`
}

/**
 * The sentence after "… leaves no record.": what makes a shape leave one, then the road to it. The direction is
 * said because it is the rule's: a connector from a record to the shape is none, unless it is a relation
 * (`recordLinksOf`).
 */
const howToLeaveOne = (stage: Stage, a: string, the: string): string => `A connector from ${a} to a record makes it leave one: ${roadToARecord(stage, the)}`

function recordLens(stage: Stage): Reading {
  const { graph } = stage
  const leaves = known((s: Station) => leavesRecord(s, graph))
  const links = stage.here.filter(leaves).flatMap((s) => recordLinksOf(s, graph))
  const agents = stage.here.filter((s) => takesPart(s) && s.by === 'agent')
  const without = agents.filter((s) => !leaves(s))
  const withRecord = agents.length - without.length
  const says: string[] = []
  if (!stage.all.some(isRecord)) says.push('Nothing here keeps a record of what the agents do.', howToLeaveOne(stage, 'a shape', 'the shape'))
  else if (agents.length === 0) says.push('No agent works in this diagram.')
  else if (agents.length === 1 && withRecord === 1) says.push('The one agent here leaves a record.')
  else if (agents.length === 1) says.push('The one agent here leaves no record.', howToLeaveOne(stage, 'it', 'it'))
  else {
    says.push(`${formatCount(withRecord)} of ${formatCount(agents.length)} agents ${withRecord === 1 ? 'leaves' : 'leave'} a record.`)
    // The road and not the rule: the legend prints two sentences, this is the second, and the road that served
    // the first agent of a diagram ("type Traces") only goes to the record once that record stands there.
    if (without.length === 1) says.push(`${someNames(without)} leaves none: ${roadToARecord(stage, 'it')}`)
    else if (without.length > 1) says.push(`${someNames(without)} leave none: ${roadToARecord(stage, 'one')}`)
  }
  return {
    groups: [group(stage, 'leaves', 'Leaves a record', GREEN, leaves, links), group(stage, 'records', 'Records', SLATE, isRecord)],
    focus: true,
    says,
    found: [],
  }
}

/* ---------------------------------------------------------------------- people */

/** True for a channel the factory posts to: a call into it, or a hand-off from a shape that is neither where work starts nor a person. */
function postedTo(graph: FactoryGraph, channel: Station): boolean {
  return linksInto(graph, channel.id).some((link) => {
    if (link.role === 'call') return true
    const from = link.role === 'flow' ? graph.stations.get(link.from) : undefined
    return from !== undefined && from.role !== 'source' && from.by !== 'person'
  })
}

/** True for a channel work comes into the factory through: it starts work, or work is handed to it or on from it. */
function workComesThrough(graph: FactoryGraph, channel: Station): boolean {
  return channel.role === 'source' || channel.flows.length > 0 || handedInto(graph, channel)
}

/**
 * What is true of channels alone: people read the ones the factory posts to. Where it posts to none of them,
 * work comes in through those that stand on a line (people write there, and the lens does not say they read);
 * and of channels nothing travels to or from, that nothing is posted to them.
 */
function channelSentence(graph: FactoryGraph, channels: readonly Station[]): string {
  const posted = channels.filter((channel) => postedTo(graph, channel))
  if (posted.length > 0) return `People read ${someNames(posted)}.`
  const through = channels.filter((channel) => workComesThrough(graph, channel))
  if (through.length > 0) return `Work comes in through ${someNames(through)}.`
  return `Nothing is posted to ${someNames(channels)}.`
}

/**
 * "Reviewer is asked at Inbox.": the people the waiting places are served by, when the drawing says who. Else
 * where people are asked; and of channels alone what `channelSentence` reads of them.
 */
function askedSentence(stage: Stage, places: readonly Station[]): string {
  const byPerson = new Map<Station, Station[]>()
  for (const place of places) {
    const person = servedBy(place, stage.graph)
    if (!person) continue
    const at = byPerson.get(person)
    if (at) at.push(place)
    else byPerson.set(person, [place])
  }
  const asked = [...byPerson]
  if (asked.length === 1) return `${nameOf(asked[0][0])} is asked at ${someNames(asked[0][1])}.`
  if (asked.length === 2) return `${nameOf(asked[0][0])} is asked at ${someNames(asked[0][1])}, and ${nameOf(asked[1][0])} at ${someNames(asked[1][1])}.`
  if (places.every((place) => askedAt(place, stage.graph) === 'channel')) return channelSentence(stage.graph, places)
  return `People are asked at ${someNames(places)}.`
}

function peopleLens(stage: Stage): Reading {
  const { graph } = stage
  const asked = known((s: Station) => askedAt(s, graph) !== null)
  const asking = known((s: Station) => asksThem(s, graph))
  const places = stage.here.filter(asked)
  const askers = stage.here.filter(asking)
  // The people work is handed to, with no call: a person takes it from the line. One an inbox keeps work for is said with the inbox.
  const behindInbox = new Set(places.map((place) => servedBy(place, graph)))
  const handed = stage.here.filter((s) => isPerson(s) && !behindInbox.has(s) && handedInto(graph, s))
  // What the lens would count as an ask with a run (`badge.ts`), it does not deny in a sentence.
  const canBeAsked = places.some((place) => asksInto(place, graph, askedAt(place, graph) ?? 'channel').length > 0)
  // One sentence for who is asked where, one for who asks; where nothing asks by a call, who the work is handed to.
  const says: string[] = []
  if (places.length > 0) says.push(askedSentence(stage, places))
  if (askers.length > 0) says.push(`${someNames(askers)} ${askers.length === 1 ? 'asks' : 'ask'} a person.`)
  if (handed.length > 0 && says.length < 2) says.push(`Work is handed to ${someNames(handed)}.`)
  if (askers.length === 0 && handed.length === 0) {
    if (places.length === 0) says.push(stage.all.some(isPerson) || stage.all.some(asked) ? 'People are asked nowhere in this diagram.' : 'No person works anywhere in this factory.')
    if (!canBeAsked) says.push('Nothing in this diagram asks a person.')
  }
  return {
    groups: [group(stage, 'people', 'People', PINK, isPerson), group(stage, 'asked', 'Where they are asked', ORANGE, asked), group(stage, 'askers', 'Who asks them', TEAL, asking)],
    focus: true,
    says,
    found: [],
  }
}

/* --------------------------------------------------------------------- reading */

const READERS: Partial<Record<FactoryLens, (stage: Stage) => Reading>> = {
  by: byLens,
  memory: memoryLens,
  unattended: unattendedLens,
  record: recordLens,
  people: peopleLens,
  teams: (stage) => teamsLens(stage, group),
}

/**
 * What a lens reads from the drawing, for the diagram on the stage (`scope`: '' the main one, else the shapes
 * that were opened, joined by '/'). Null for the lenses that only print on shapes (none, setup, waiting, load,
 * cost, time, outcomes). The run changes no reading: it is what `lensBadge` counts, and it is remembered here
 * with the graph so that `lensBadge`, which is given a shape and a run, knows the connectors of that shape.
 * `record` is the run itself (null with none): the lens "Teams" hands it to who counts the hand-offs between
 * teams in a run.
 */
export function readLens(lens: FactoryLens, doc: ArchDocument, graph: FactoryGraph, run: RunReader | null, scope: StationId, record: FactoryRun | null = null): LensReading | null {
  const read = Object.hasOwn(READERS, lens) ? READERS[lens] : undefined
  if (!read) return null
  remember(graph, run, record)
  const stage: Stage = { doc, graph, scope, here: readingOrder(doc, inScope(graph, scope)), all: [...graph.stations.values()], run: record }
  const reading = read(stage)
  // A diagram the graph has no shape of: an empty one, one inside a shape that takes no part, or one deeper
  // inside than a run goes (the core's I4). Whatever is drawn there, one thing is true of it under every lens.
  if (stage.here.length === 0) reading.says = [NOTHING_TAKES_PART]
  return { lens, ...reading }
}
