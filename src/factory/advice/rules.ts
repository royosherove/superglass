import { outcomeTone } from '../../model/factory'
import type { ArchDocument, ID, LinkId, NodeRef, StationId } from '../../model/types'
import type { FactoryGraph, Link, Station } from '../engine/types'
import { kindName, outcomeName } from '../words'
import {
  asksPerson,
  inScope,
  isMemory,
  isReleasePoint,
  isReview,
  // "A store", what reads it and what writes it are the lenses' (docs/design/ai-factory-spec.md, 2.7), so that
  // the legend's "Never read" and the rule A6 name the same shapes.
  isStore,
  linksInto,
  linksOut,
  listNames,
  lostOutcomes,
  readingOrder,
  readsOf,
  shortestWay,
  startsOf,
  stationOf,
  takesPart,
  upstreamAgent,
  wayAvoiding,
  writesOf,
} from './read'
import { leavesAsOnePart, startsInsideHoldsNothing, wayInNotSaid } from './insideEnds'
import { SHIPPED_RULE_TITLES } from './shipped'
import type { BuildCode, Finding, FindingCode, FindingSeed, Way } from './types'

/**
 * Build's own rules of advice (docs/design/ai-factory-build.md, 7.1, the second table): what a factory usually
 * has that this drawing lacks. Each reads the engine's graph and says what it sees at one shape; the list
 * (advice.ts) joins what shares a fix into one row and asks fixes.ts for the fixes. Also here, because the
 * rules, the list and the fixes all say them: the level of every code, its short name, and how shapes are named.
 *
 * The rules are ideas, every one (docs/design/ai-factory-spec.md, 7.4 and check 8: nothing but the engine's
 * codes stands under "Worth fixing"). Two of the first wave's rules gave way to the engine, which says both
 * now: "Not connected" is its `unreached` at a shape with no connector that carries work, and "Starts nothing"
 * its `sourceGoesNowhere`.
 */

/* ------------------------------------------------------------------ the tables */

/**
 * The group each code is listed in, whatever level the engine gave its problem (docs/design/ai-factory-spec.md,
 * 3.2, "Levels"): 'error' reads "Will not run", 'warning' "Worth fixing", 'hint' "Ideas". One exception is made
 * where the finding is made: `unreached` at a shape with no connector that carries work is an idea ("Not
 * connected"). Build's own rules are ideas.
 */
export const LEVELS: Readonly<Record<FindingCode, Finding['level']>> = {
  noSource: 'warning',
  unreached: 'warning',
  badEndsHere: 'warning',
  outcomeNeverGiven: 'warning',
  loopWithoutLimit: 'warning',
  joinWithoutSplit: 'warning',
  callIntoNothing: 'error',
  usesWithoutUnits: 'warning',
  innerWithoutEntry: 'error',
  stepCannotHappen: 'warning',
  stepWithoutConnector: 'error',
  namesNothing: 'warning',
  insideNamesNothing: 'warning',
  tooMuchInside: 'error',
  sourceGoesNowhere: 'hint',
  releaseWithoutReview: 'hint',
  softOutcomeLost: 'hint',
  storeNeverRead: 'hint',
  startsInsideHoldsNothing: 'hint',
  wayInNotSaid: 'hint',
  leavesAsOnePart: 'hint',
}

/**
 * The short name of each code, for the plate on the stage: the column "Title" of the table of 8.5, word for
 * word. `unreached` has three (`UNREACHED_TITLES`); the one here is that of a shape that is not worked by an agent.
 */
export const TITLES: Readonly<Record<FindingCode, string>> = {
  noSource: 'Nothing starts work',
  unreached: 'No way in',
  badEndsHere: 'No way on',
  outcomeNeverGiven: 'Never ends that way',
  loopWithoutLimit: 'Goes round for ever',
  joinWithoutSplit: 'Nothing to wait for',
  callIntoNothing: 'Calls nothing',
  usesWithoutUnits: 'Never short',
  innerWithoutEntry: 'No way inside',
  stepCannotHappen: 'A step cannot happen',
  stepWithoutConnector: 'A step with no connector',
  namesNothing: 'Names something that is gone',
  insideNamesNothing: 'Names no shape inside',
  tooMuchInside: 'Too much inside',
  sourceGoesNowhere: 'Starts nothing',
  // Build's own six rules: their short names are said where the rules the app ships are listed.
  ...SHIPPED_RULE_TITLES,
}

/** The three short names of `unreached` (8.5): a shape worked by an agent, another shape, a shape with no connector that carries work. */
export const UNREACHED_TITLES = { agent: 'Nothing starts it', other: 'No way in', none: 'Not connected' } as const

/** The codes in the order of the table of 8.5, then Build's own rules: the order of the ideas in the list. */
export const CODE_ORDER: readonly FindingCode[] = [
  'noSource',
  'unreached',
  'sourceGoesNowhere',
  'badEndsHere',
  'loopWithoutLimit',
  'outcomeNeverGiven',
  'joinWithoutSplit',
  'usesWithoutUnits',
  'callIntoNothing',
  'innerWithoutEntry',
  'stepCannotHappen',
  'stepWithoutConnector',
  'namesNothing',
  'insideNamesNothing',
  'tooMuchInside',
  'releaseWithoutReview',
  'softOutcomeLost',
  'storeNeverRead',
  'startsInsideHoldsNothing',
  'wayInNotSaid',
  'leavesAsOnePart',
]

/* ---------------------------------------------------------------- what is seen */

/** What a rule sees at one shape, before the findings that share a fix are joined into one row. */
export interface Sighting extends FindingSeed {
  /** Sightings with the same key are one row of the list. Absent: a row of its own. */
  row?: string
  /** The sentence of a row, given the names of its shapes in the order of the row, and how many findings the row joins. */
  tell?: (names: readonly string[], count: number) => string
  /**
   * The id of the row when it is not its code and what it is at: a row that stands for a whole diagram ("Not
   * connected") is named by the diagram, so that it keeps its id when its first shape is connected.
   */
  idAt?: string
  /**
   * The shape the row stands at in the reading of the drawing, when that is not the shape it is at: a row
   * about a way is read from where the way starts, as walk 1 lists it.
   */
  readAt?: NodeRef
}

export interface Rule {
  /** As the design numbers it: "A3". */
  number: string
  code: BuildCode
  /** What the rule sees in the whole document, one sighting for each shape, every diagram once. */
  find(doc: ArchDocument, graph: FactoryGraph): Sighting[]
}

/* ------------------------------------------------------------ naming and scopes */

/** How a shape is named in a sentence: its name on one line, never an article before it. */
export function nameOf(station: Pick<Station, 'label'> | undefined): string {
  return station && station.label ? station.label : 'this shape'
}

/** A sentence starts with a capital, also when it starts with a shape that has no name. */
export function sentence(text: string): string {
  return text.startsWith('this shape') ? `T${text.slice(1)}` : text
}

/** The sentence of the row "Never ends that way": a connector waits for a way to end that the shape it leaves never ends in. The two shapes as whoever says it names them. */
export const waitsInVain = (to: string, outcome: string, gives: string): string => `The connector to ${to} waits for ${outcomeName(outcome)}, but ${gives} never ends that way.`

/**
 * An outcome as a sentence of advice names it, before "work" and after "end as": its name, word by word
 * ("failed", "changed", "timed out"). Never the longer saying the product has for one of them ("sent back with
 * changes", which is how a run tells it): "changed work", "can send work back as changed". A connector's
 * label is the product's saying (`outcomeWords`). The words module's own function, under the name the advice
 * has always exported.
 */
export { outcomeName }

/** Outcomes of two words that are said after the noun as they are; any other is "work that ends as …". */
const SAID_AFTER: Readonly<Record<string, string>> = { gaveUp: 'work that gave up', timedOut: 'work that timed out', turnedAway: 'work that was turned away' }

/**
 * "failed work", "rejected work"; an outcome of several words is said after the noun: "work that gave up".
 * `named`: the sentence has just named the outcome, so "work that ends that way".
 */
export function workThat(outcome: string, named = false): string {
  const word = outcomeName(outcome)
  if (!word.includes(' ')) return `${word} work`
  if (named) return 'work that ends that way'
  return Object.hasOwn(SAID_AFTER, outcome) ? SAID_AFTER[outcome] : `work that ends as ${word}`
}

/** The subject of a sentence about several shapes: up to four by name, more by their number ("6 shapes"). */
export function subjectOf(names: readonly string[]): string {
  return names.length > 4 ? `${names.length} shapes` : listNames(names)
}

/** The shape a station is, as a finding points at it. */
export function refOf(station: Pick<Station, 'nodeId' | 'diagram'>): NodeRef {
  return station.diagram === null ? { node: station.nodeId } : { node: station.nodeId, diagram: station.diagram }
}

/** One diagram of the document as the graph holds it: the first copy, when several shapes share it. */
export interface Scope {
  /** '' for the main diagram, else the station it is inside. */
  scope: StationId
  diagram: ID | null
  stations: Station[]
}

const scopes = new WeakMap<FactoryGraph, Scope[]>()

/** Every diagram of the graph once, the main one first. */
export function scopesOf(g: FactoryGraph): Scope[] {
  const known = scopes.get(g)
  if (known) return known
  const firstOf = new Map<ID | null, StationId>()
  for (const station of g.stations.values()) {
    if (!firstOf.has(station.diagram)) firstOf.set(station.diagram, station.parent ?? '')
  }
  const all: Scope[] = []
  for (const [diagram, scope] of firstOf) all.push({ scope, diagram, stations: inScope(g, scope) })
  scopes.set(g, all)
  return all
}

/** True for a shape work comes in at: a start of the main diagram, or a way into the diagram it is in. */
export function isEntry(g: FactoryGraph, s: Station): boolean {
  if (s.parent === null) return g.entries.includes(s.id)
  return g.stations.get(s.parent)?.inner?.entries.includes(s.id) ?? false
}

const standIns = new WeakMap<FactoryGraph, Station | null>()

/** The shape that stands in as the start because nothing in the main diagram starts work. Null when something does. */
export function standInOf(g: FactoryGraph): Station | null {
  const known = standIns.get(g)
  if (known !== undefined) return known
  let found: Station | null = null
  for (const problem of g.problems) {
    if (problem.code !== 'noSource' || !('node' in problem.at)) continue
    const station = stationOf(g, problem.at)
    if (station && g.entries.includes(station.id)) {
      found = station
      break
    }
  }
  standIns.set(g, found)
  return found
}

/** True for a shape with a hand-off, a call or a use at either end: a connector that carries work. */
export function carriesWork(g: FactoryGraph, s: Station): boolean {
  if (s.flows.length > 0 || s.calls.length > 0 || s.uses.length > 0) return true
  return linksInto(g, s).some((link) => link.role !== 'link')
}

const handed = new WeakMap<FactoryGraph, Set<StationId>>()

/**
 * The shapes a hand-off brings work to. A hand-off out of a waiting place brings what the place was given: a
 * waiting place that is only called passes the call on to whoever serves it (CORE R9), so its hand-offs bring
 * no work of their own, and the answer goes back to the caller.
 */
function handedWork(g: FactoryGraph): Set<StationId> {
  const known = handed.get(g)
  if (known) return known
  const found = new Set<StationId>()
  handed.set(g, found)
  // What hands work on: every shape that is not a waiting place, and a waiting place work stands at.
  const walk: Station[] = []
  for (const s of g.stations.values()) if (s.role !== 'wait' || isEntry(g, s)) walk.push(s)
  const passes = new Set<StationId>(walk.map((s) => s.id))
  while (walk.length > 0) {
    const from = walk.pop() as Station
    for (const id of from.flows) {
      const to = g.stations.get(g.links.get(id)?.to ?? '')
      if (!to) continue
      found.add(to.id)
      if (passes.has(to.id)) continue
      passes.add(to.id)
      walk.push(to)
    }
  }
  return found
}

/**
 * True for a shape work stands at: a start, a way in, or a shape a hand-off brings work to. A shape that is
 * only called answers, and so does one that only serves a waiting place that is only called: what it ends with
 * goes back along the call.
 */
export function worksHere(g: FactoryGraph, s: Station): boolean {
  return s.role === 'source' || isEntry(g, s) || handedWork(g).has(s.id)
}

/**
 * Where a hand-off that asks for nothing leads back to: a shape the work has already passed. Null when the
 * shape has none, or has no second hand-off that asks for nothing: taking its only way on for one outcome would
 * leave the others no way.
 */
export function wayBackOf(s: Station, g: FactoryGraph): { link: Link; to: Station } | null {
  const open: Link[] = []
  for (const id of s.flows) {
    const link = g.links.get(id)
    if (link && link.on === '') open.push(link)
  }
  if (open.length < 2) return null
  let found: { link: Link; to: Station } | null = null
  for (const link of open) {
    const to = g.stations.get(link.to)
    if (!to || to.id === s.id || !shortestWay(g, to, s)) continue
    // A way back to whoever does the work comes before a way back to a step.
    if (to.by === 'agent') return { link, to }
    if (!found) found = { link, to }
  }
  return found
}

/** The shapes a finding is about, as the graph holds them: those of `all` that are shapes and still there. */
export function shapesOf(finding: Pick<Finding, 'all'>, g: FactoryGraph): Station[] {
  const out: Station[] = []
  for (const ref of finding.all) {
    const station = 'node' in ref ? stationOf(g, ref) : undefined
    if (station) out.push(station)
  }
  return out
}

/**
 * True for a shape any new hand-off may arrive at without changing where work comes in. Work comes into a
 * diagram at its sources, and with none at the first shape no hand-off arrives at. A hand-off that asks for
 * nothing, or for a good outcome, drawn into that shape or into the shape that stands in as the start, is an
 * arrival: the way in can move to another shape. So no fix draws one there, wherever that
 * shape stands; a person who draws it sees what it does. A hand-off drawn into a shape that starts work would
 * stop it starting any.
 *
 * A way back is another matter: a hand-off that asks for a bad outcome or a warning and leads to a shape the
 * work came from is no arrival when the first shape is chosen, so "Send failed work back
 * to …" may lead into the way in. That is asked of the engine for the drawing as it would be (`keepsWayIn`,
 * fixes.ts), not answered here.
 */
export function takesHandOff(g: FactoryGraph, s: Station): boolean {
  if (s.role === 'source' || s.role === 'none') return false
  if (s.parent !== null && isEntry(g, s)) return false
  return standInOf(g) !== s
}

/** What one of Build's own rules sees at a shape: an idea, which can be marked as intended there. */
function sighting(code: BuildCode, s: Station, say: string, more: Partial<Sighting> = {}): Sighting {
  const at = refOf(s)
  return { level: LEVELS[code], code, at, say, id: '', title: TITLES[code], all: [at], involves: { nodes: [s.nodeId], edges: [] }, intendedAt: at, ...more }
}

/** Up to eight names, then how many more: a sentence that names forty shapes is not read. */
function namesUpTo(names: readonly string[], most: number): string {
  if (names.length <= most) return listNames(names)
  return listNames([...names.slice(0, most), `${names.length - most} more`])
}

/* ------------------------------------- what the engine says now (A1 and A2 gave way) */

/**
 * The sentence of "Not connected" (8.5): the engine's `unreached` at shapes with no connector that carries
 * work, one row for all of one diagram.
 */
export function notConnectedWords(names: readonly string[]): string {
  if (names.length === 1) return sentence(`${names[0]} has no connector that carries work, so nothing in a run reaches it.`)
  if (names.length <= 4) return sentence(`${listNames(names)} have no connector that carries work, so nothing in a run reaches them.`)
  return `${names.length} shapes have no connector that carries work, so nothing in a run reaches them: ${namesUpTo(names, 8)}.`
}

/**
 * The sentence of "Starts nothing" (8.5, `sourceGoesNowhere`): "Product starts requests, but no hand-off leads
 * on from it, so it sends nothing." That is so of a shape that starts work by what it is (3.2, a: it sends
 * nothing and is no way in). A shape somebody made a source is a way in whatever leaves it: a run does start
 * work there, and the sentence says what a person then sees, "…, so what it starts ends there."
 */
export function startsNothingWords(doc: ArchDocument, s: Station, starts = false): string {
  const then = starts ? 'so what it starts ends there' : 'so it sends nothing'
  return sentence(`${nameOf(s)} starts ${kindName(doc, s.makes || 'task', 2)}, but no hand-off leads on from it, ${then}.`)
}

/**
 * The shapes that start work by what they are and have no hand-off out, every diagram once: what the engine
 * says as `sourceGoesNowhere`. Read here too, so that the row is there for a graph whose engine does not say it
 * (of a shape whose role as a source is stored, for one): the list says each shape once.
 */
export function startsNothingAt(g: FactoryGraph): Station[] {
  const out: Station[] = []
  const standIn = standInOf(g)
  for (const { stations } of scopesOf(g)) {
    for (const s of stations) if (s.role === 'source' && s !== standIn && s.flows.length === 0) out.push(s)
  }
  return out
}

/* ------------------------------------------------------------------------- A3 */

/**
 * True for a shape that judges the work that passes it: a review, a shape that asks a person, or a risk router
 * that sends some of the work to one of those. What stands in the diagram inside a shape does not make the
 * shape a review (7.1 gives the inside no such part, and walk 1 expects the row on a way through CI pipeline,
 * whose inside ends at an evaluator): a pipeline worked by code is a check, and a check is not a review.
 */
function judges(s: Station, g: FactoryGraph): boolean {
  if (isReview(s) || asksPerson(s, g)) return true
  // Routing by risk is a judgement when what it singles out goes to a review: the rest goes on by that decision.
  if (s.concept === 'risk-router') {
    for (const link of linksOut(g, s, 'flow')) {
      const to = g.stations.get(link.to)
      if (to && (isReview(to) || asksPerson(to, g))) return true
    }
  }
  return false
}

const judged = new WeakMap<FactoryGraph, Map<StationId, boolean>>()

/** `judges`, asked once for each shape of a graph. */
function judgesIn(g: FactoryGraph): (s: Station) => boolean {
  let known = judged.get(g)
  if (!known) {
    known = new Map()
    judged.set(g, known)
  }
  const answers = known
  return (s) => {
    let answer = answers.get(s.id)
    if (answer === undefined) {
      answer = judges(s, g)
      answers.set(s.id, answer)
    }
    return answer
  }
}

/**
 * The shortest way along hand-offs from where work starts to a shape that passes no review and no shape that
 * asks a person, as A3 walks it; null when every way there passes one. `without`: hand-offs the way may not
 * take. A fix that puts a review in front of a shape asks with the hand-offs it leads through the review, and
 * is told what would still arrive with nobody having judged it.
 */
export function wayWithoutReview(doc: ArchDocument, g: FactoryGraph, to: Station, without?: ReadonlySet<LinkId>): Way | null {
  const way = wayAvoiding(g, readingOrder(doc, startsOf(g)), to, judgesIn(g), without)
  return way && way.links.length > 0 ? way : null
}

/** True for a release point, and for a shape with one in the diagram inside it: work that goes in there is released there. */
export function releases(s: Station, g: FactoryGraph, depth = 0): boolean {
  if (!takesPart(s)) return false
  if (isReleasePoint(s)) return true
  if (!s.inner || depth > 8) return false
  return inScope(g, s.id).some((inside) => releases(inside, g, depth + 1))
}

/**
 * A3: some way along hand-offs from a start to a release point passes no review and no shape that asks a
 * person. Said once for a way, at its last release point: a release point from which another can be reached
 * without a review leaves the saying to that one.
 *
 * Ways are walked in the main diagram, where work starts. A shape with a release point in the diagram inside
 * it is a release point; a review inside it does not make it a review (see `judges`). The diagram inside a
 * shape is not judged by itself: what reviewed the work before it went in is not in it.
 */
function releaseWithoutReview(doc: ArchDocument, g: FactoryGraph): Sighting[] {
  const out: Sighting[] = []
  const avoid = judgesIn(g)
  const main = scopesOf(g).find((scope) => scope.scope === '')
  // In the order "Work starts at …" names them: the way that is said is from the first start that has one.
  const starts = readingOrder(doc, startsOf(g))
  if (!main || starts.length === 0) return out
  const open: Array<{ at: Station; stations: Station[]; links: Link[] }> = []
  for (const s of main.stations) {
    if (starts.includes(s) || !releases(s, g)) continue
    let way = wayAvoiding(g, starts, s, avoid)
    if (!way || way.links.length === 0) continue
    // The shortest of all may begin at a later start: the first start that has a way of its own is the one named.
    for (const start of starts) {
      if (start === way.stations[0]) break
      const from = wayAvoiding(g, [start], s, avoid)
      if (from && from.links.length > 0) {
        way = from
        break
      }
    }
    open.push({ at: s, stations: way.stations, links: way.links })
  }
  open.forEach((found, place) => {
    // Not the last on its way: another release point lies beyond it, with no review between the two.
    const goesOn = open.some((other, otherPlace) => {
      if (other === found || !wayAvoiding(g, [found.at], other.at, avoid)) return false
      // Two that reach each other are one loop: the one drawn first says it.
      return !wayAvoiding(g, [other.at], found.at, avoid) || otherPlace < place
    })
    if (goesOn) return
    const from = found.stations[0]
    out.push(
      sighting(
        'releaseWithoutReview',
        found.at,
        sentence(`Work can reach ${nameOf(found.at)} without a review: nobody, agent or person, judges it on the way from ${nameOf(from)}.`),
        { involves: { nodes: found.stations.map((s) => s.nodeId), edges: found.links.map((link) => link.edgeId) }, intendedAt: refOf(found.at), readAt: refOf(from) },
      ),
    )
  })
  return out
}

/* --------------------------------------------------------------------- A5, A6 */

/** The outcome a visit that goes well ends with: the first good one the shape lists, else the first other one. */
function mainOutcome(s: Station, apart: string): string {
  const names = Object.keys(s.outcomes).filter((name) => name !== apart && s.outcomes[name] > 0)
  return names.find((name) => outcomeTone(name) === 'good') ?? names[0] ?? 'done'
}

/**
 * What becomes of a verdict at a shape that waits for every part, which leaves with what its parts agreed on
 * (CORE R10) and hands it on as any shape does (R11): 'taken' when a hand-off asks for it, or when
 * a hand-off that asks for nothing stands beside one that asks for another (it takes the rest, on purpose);
 * 'goesOn' when no hand-off there asks for anything, so every verdict that is not bad leaves by the same way;
 * 'ends' when its hand-offs ask for other outcomes only, or it has none: the work ends there, counted as done.
 */
function verdictAt(join: Station, g: FactoryGraph, outcome: string): 'taken' | 'goesOn' | 'ends' {
  const on = linksOut(g, join, 'flow')
  if (on.some((link) => link.on === outcome)) return 'taken'
  if (!on.some((link) => link.on === '')) return 'ends'
  return on.some((link) => link.on !== '') ? 'taken' : 'goesOn'
}

/**
 * The verdicts a hand-off can bring to the shape it leads to: the outcome it asks for; else every outcome of
 * the shape it leaves that is not bad and that no other hand-off of that shape asks for (R11). A shape that
 * ends with no outcome of its own, or as the diagram inside it did, brings one: done.
 */
function verdictsBrought(link: Link, g: FactoryGraph): string[] {
  if (link.on !== '') return [link.on]
  const from = g.stations.get(link.from)
  if (!from || from.role !== 'work' || from.inner) return ['done']
  const names = Object.keys(from.outcomes).filter((name) => from.outcomes[name] > 0)
  if (names.length === 0) return ['done']
  const asked = new Set(linksOut(g, from, 'flow').map((other) => other.on))
  return names.filter((name) => outcomeTone(name) !== 'bad' && !asked.has(name))
}

/**
 * True for a shape that waits for every part and leaves with what its parts agreed on: a join with no outcomes
 * of its own (CORE R10, as the engine has it). A join that has outcomes of its own ends as they say, whatever
 * its parts brought: "All green?" passes 85% of the time and fails the rest, and never leaves as mixed.
 */
function leavesAsAgreed(s: Station | undefined): boolean {
  return s !== undefined && s.joins && Object.keys(s.outcomes).length === 0
}

/** True when the parts that reach a shape that waits for every part can disagree, so that it leaves as mixed (R10). */
function partsCanDisagree(join: Station, g: FactoryGraph): boolean {
  const lanes = linksInto(g, join, 'flow')
  if (lanes.length < 2) return false
  const verdicts = new Set<string>()
  for (const link of lanes) for (const verdict of verdictsBrought(link, g)) verdicts.add(verdict)
  return verdicts.size > 1
}

/** A5: a shape has an outcome that is a warning (changed, objected, mixed) with a share, and no hand-off that asks for it. */
function softOutcomeLost(_doc: ArchDocument, g: FactoryGraph): Sighting[] {
  const out: Sighting[] = []
  for (const { diagram, stations } of scopesOf(g)) {
    // The joins a row at their lanes already speaks of.
    const said = new Set<StationId>()
    for (const s of stations) {
      if (!takesPart(s) || !worksHere(g, s)) continue
      const lost = lostOutcomes(s, g, 'warn')
      if (lost.length === 0) continue
      const open = linksOut(g, s, 'flow').filter((link) => link.on === '')
      const goesOn = open.length > 0
      // A lane whose every way on leads to a shape that waits for every part and leaves with what its parts
      // agreed on has its verdict read there. Not at a join that ends as its own outcomes say: there the lane's
      // verdict goes no further, as at any other shape.
      const joins: Station[] = []
      for (const link of open) {
        const to = g.stations.get(link.to)
        if (to && leavesAsAgreed(to) && !joins.includes(to)) joins.push(to)
      }
      const readThere = goesOn && open.every((link) => leavesAsAgreed(g.stations.get(link.to)))
      const agent = upstreamAgent(s, g)
      for (const outcome of lost) {
        const word = outcomeName(outcome)
        let then = goesOn ? `so it goes on as if ${outcomeName(mainOutcome(s, outcome))}` : 'so the work would end there as if it were done'
        if (readThere) {
          // Nothing is lost where the join hands that verdict on by a way of its own. Where it does not, the
          // verdict goes on with the approved work, or ends at the join as if it were done.
          const ending = joins.find((join) => verdictAt(join, g, outcome) === 'ends')
          if (!ending && !joins.some((join) => verdictAt(join, g, outcome) === 'goesOn')) continue
          if (ending) then = `so the work would end at ${nameOf(ending)} as if it were done`
          for (const join of joins) said.add(join.id)
        }
        const tell = (names: readonly string[]): string =>
          sentence(`${subjectOf(names)} can send work back as ${word}, but no connector takes ${word} work, ${then}.`)
        out.push(
          sighting('softOutcomeLost', s, tell([nameOf(s)]), {
            outcome,
            intendedAt: refOf(s),
            row: `softOutcomeLost|${diagram ?? ''}|${outcome}|${agent?.id ?? ''}|${then}`,
            tell,
          }),
        )
      }
    }
    // The verdict a join makes itself: mixed, when its parts disagree. Lost where the join hands work on for
    // other outcomes only, so that mixed work would end there counted as done. Not said where a row at its
    // lanes says so already, nor of a join no hand-off leaves: that is an end, for every verdict alike. Nor of
    // a join with outcomes of its own, which never leaves as mixed: an idea says what a run can do.
    for (const s of stations) {
      if (!leavesAsAgreed(s) || !takesPart(s) || said.has(s.id) || !worksHere(g, s)) continue
      if (linksOut(g, s, 'flow').length === 0 || verdictAt(s, g, 'mixed') !== 'ends' || !partsCanDisagree(s, g)) continue
      out.push(
        sighting('softOutcomeLost', s, sentence(`${nameOf(s)} can leave as mixed when its parts disagree, but no connector takes mixed work, so the work would end there as if it were done.`), {
          outcome: 'mixed',
          intendedAt: refOf(s),
        }),
      )
    }
  }
  return out
}

/**
 * A6: something writes a store, or it is a memory, and nothing reads it. An idea, for a memory as for another
 * store. A store, a read and a write are the lenses' (2.7): a shape of the family Context that takes part, an
 * agent's session, a secret or a checkpoint; a write is a connector into it that carries a memory write, a
 * trace or a file; every other connector into it reads it, and so does a hand-off or a relation out of it.
 */
function storeNeverRead(_doc: ArchDocument, g: FactoryGraph): Sighting[] {
  const out: Sighting[] = []
  for (const { stations } of scopesOf(g)) {
    for (const s of stations) {
      // A store with no connector that carries work is A1's to say.
      if (!takesPart(s) || !isStore(s) || !carriesWork(g, s) || readsOf(s, g).length > 0) continue
      const writes = writesOf(s, g)
      const memory = isMemory(s)
      if (writes.length === 0 && !memory) continue
      const say = writes.length > 0 ? `Nothing reads ${nameOf(s)}: work is written to it and never used.` : `Nothing reads ${nameOf(s)}, and nothing writes to it.`
      const nodes = [s.nodeId]
      for (const link of writes) {
        const writer = g.stations.get(link.from)
        if (writer && !nodes.includes(writer.nodeId)) nodes.push(writer.nodeId)
      }
      out.push(sighting('storeNeverRead', s, say, { involves: { nodes, edges: writes.map((link) => link.edgeId) } }))
    }
  }
  return out
}

/**
 * In the order of the design's table, which is the order of the ideas in the list. A1 and A2 are the engine's
 * now (`unreached`, `sourceGoesNowhere`); A4 and A7 to A14 are a later wave.
 */
export const RULES: readonly Rule[] = [
  { number: 'A3', code: 'releaseWithoutReview', find: releaseWithoutReview },
  { number: 'A5', code: 'softOutcomeLost', find: softOutcomeLost },
  { number: 'A6', code: 'storeNeverRead', find: storeNeverRead },
  // The ways in and out of a diagram inside a shape (insideEnds.ts).
  // Asked when a rule is run, not when this list is made: insideEnds.ts reads this file's tables.
  { number: 'A15', code: 'startsInsideHoldsNothing', find: (doc, graph) => startsInsideHoldsNothing(doc, graph) },
  { number: 'A16', code: 'wayInNotSaid', find: (doc, graph) => wayInNotSaid(doc, graph) },
  { number: 'A17', code: 'leavesAsOnePart', find: (doc, graph) => leavesAsOnePart(doc, graph) },
]
