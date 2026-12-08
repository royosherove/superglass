import { PatternWork } from '../../model/labelPattern'
import type { ShapeFilter } from '../../model/shapeFilter'
import type { ArchDocument, StationId } from '../../model/types'
import { outOf } from '../engine/problems'
import type { FactoryGraph, Link, Station } from '../engine/types'
import { shapesApartWhere, shapesWhere } from '../shapesWhere'
import { isIntended, linksOut, listNames, stationOf } from './read'
import type { RuleRow } from './rulebook'
import { nameOf, refOf, sentence } from './rules'
import type { Sighting } from './rules'

/**
 * A rule of a drawing that is DESCRIBED: plain data that says which shapes it looks at, what a way from them
 * must reach and must not pass, and the sentence of a row. One reader, here, turns a description into a row of
 * the rulebook (rulebook.ts), which the list runs as it runs the six rules the app ships.
 *
 * Exported through no index: it comes with the first rule that is added, by its own path.
 */

/** The description of a rule, as it was read (src/extend/rule/check.ts holds every word of it). */
export interface DescribedRule {
  /** What its rows are named by: the id of the extension that added it. */
  code: string
  /** Its short name, for the plate on the stage. */
  title: string
  level: RuleRow['level']
  /** The shapes it looks at: of those that take part in a run, the ones this filter names. */
  shapes: ShapeFilter
  /** Only the shapes from which a way leads to a shape this filter names. */
  reaches?: ShapeFilter
  /** Only where such a way passes no shape this filter names, its two ends apart. */
  without?: ShapeFilter
  /** The sentence of a row, with the places of `SAY_PLACES` in braces: "{name} can write to {to} with no gate before it." */
  say: string
}

/** The places of a rule's sentence: `{name}` is the flagged shape's name, `{to}` the name of the shape its way reaches. */
export const SAY_PLACES = ['name', 'to'] as const

const PLACE = new RegExp(`\\{(${SAY_PLACES.join('|')})\\}`, 'g')

/**
 * A way from a flagged shape to a shape `reaches` names: the shapes in order, the flagged one first and the one
 * reached last, with the connectors the work travels between them. It goes along hand-offs, and its last step
 * may be a call: a connector to a store, a tool or a model hands no work on, and "writes to" is exactly that.
 * Where the way goes into a shape with a diagram inside, that shape and the shape inside it that the work goes
 * in at both stand in it, after the one connector that leads there.
 */
export interface Reach {
  stations: Station[]
  links: Link[]
}

/** A shape the rule flags, with the way that makes it so where the rule is about one. */
export interface Flagged {
  at: Station
  reach?: Reach
}

/** What a described rule sees in one document: what it flags, and what a sentence needs to say why it flags nothing. */
export interface Seen {
  /** The shapes it looks at. */
  looked: Station[]
  /** The shapes `reaches` names; null for a rule with no `reaches`. */
  ends: Station[] | null
  /** Where `reaches` names no shape a way could reach: the shapes it names that take no part in a run. */
  apart: Station[]
  /** What it flags, in the order of `looked`, without the shapes where it was marked as intended. */
  flagged: Flagged[]
  /** How many shapes it would flag were it not marked as intended there. */
  marked: number
  /** True where it flags nothing only because every way to a shape `reaches` names passes a shape `without` names. */
  barred: boolean
}

/** The rows of one rule in one drawing: a row for each of the first twelve shapes it flags, then one row for the rest. */
export const RULE_ROWS = 12
/** The names the row for the rest says before it counts. */
const NAMES = 8

/** One step of a way: the connector the work travels, the shapes with a diagram inside that it goes in through as it arrives (the outermost first), and the shape it then stands at. */
interface Step {
  link: Link
  through: readonly Station[]
  to: Station
  /** Where the step ends a way: the place of `to` among the shapes to reach, in the order they are named. */
  ends?: number
}

/** How a walk came to a shape: the shape it stood at before, and the step it took from there. */
interface Arrival {
  at: Station
  step: Step
}

function shapeAround(g: FactoryGraph, inside: Station): Station | undefined {
  return inside.parent === null ? undefined : g.stations.get(inside.parent)
}

/**
 * The hand-offs work takes on from a shape, as a run carries it (docs/design/ai-factory-core.md, 3.6): its own,
 * and those of the diagram outside that say they come out of it. Where none leads on from a shape inside a
 * diagram, the work ends there and comes out: along the hand-offs of the shape around it that say no shape
 * inside, and so on outwards.
 */
function handOffsFrom(g: FactoryGraph, at: Station): Link[] {
  const own = linksOut(g, at, 'flow')
  if (own.length > 0) return own
  for (let around = shapeAround(g, at); around; around = shapeAround(g, around)) {
    const plain = outOf(g.links, around, 'flows').flatMap((id) => g.links.get(id) ?? [])
    if (plain.length > 0) return plain
  }
  return own
}

/** The way a walk took to an arrival, from the shape it began at. */
function wayTo(came: ReadonlyMap<Station, Arrival | null>, last: Arrival): Reach {
  const steps = [last.step]
  let at = last.at
  for (let before = came.get(at); before; before = came.get(at)) {
    steps.push(before.step)
    at = before.at
  }
  steps.reverse()
  return { stations: [at, ...steps.flatMap((step) => [...step.through, step.to])], links: steps.map((step) => step.link) }
}

/**
 * For one drawing: the shortest way from a shape to one of `ends` (the shapes `reaches` names, in the order
 * they are named) that passes no shape of `barring`, its two ends apart: the shape that calls the end is on the
 * way. Of two ways as short, the one to the end named first, a hand-off before a call. Null when there is none.
 * A way ends at the first end it comes to, and no shape is reached from itself.
 *
 * A way is what a run carries (docs/design/ai-factory-core.md, 3.6). Work goes on along hand-offs
 * (`handOffsFrom`), and the last step may be a call. Work that arrives at a shape with a diagram inside goes
 * in, at the shape its connector says, else at the diagram's ways in: so a shape inside is reached, a shape
 * inside that bars stands on the way of all that goes in there, and such a shape makes no call of its own. The
 * shape the way starts at is one shape, whatever is inside it: every connector that leaves it, or a shape
 * inside it, leads on.
 *
 * ONE search from each shape, which ends at the first end: its cost never grows with how many shapes there are
 * to reach. Where the connectors of a shape lead is worked out once for a drawing, and so is what no way leads
 * on from: a rule is asked at every change of a drawing.
 */
function reachFinder(g: FactoryGraph, ends: readonly Station[], barring: ReadonlySet<Station>): (from: Station) => Reach | null {
  if (ends.length === 0) return () => null
  // A shape that several shapes share a diagram inside of stands in the graph once for each: named by its first copy.
  const named = (s: Station): Station => stationOf(g, refOf(s)) ?? s
  const places = new Map(ends.map((end, place) => [end, place]))
  const steps = new Map<Station, Step[]>()
  /** The shapes from which no way leads to an end, as far as a search has shown. */
  const dead = new Set<Station>()

  /** Where work that arrives at a shape stands: at the shape; where the way goes into its diagram, at the shapes it goes in at; nowhere where the shape bars the way. */
  const landings = (at: Station | undefined, through: readonly Station[], goesInAt?: StationId): Array<Omit<Step, 'link'>> => {
    if (!at) return []
    const ends = places.get(named(at))
    if (ends !== undefined) return [{ through, to: at, ends }]
    if (barring.has(named(at))) return []
    if (!at.inner) return [{ through, to: at }]
    const waysIn = goesInAt === undefined ? at.inner.entries : [goesInAt]
    return waysIn.flatMap((id) => landings(g.stations.get(id), [...through, at]))
  }

  const arrivals = (link: Link): Step[] => landings(g.stations.get(link.to), [], link.toInside).map((landing) => ({ link, ...landing }))

  const stepsFrom = (at: Station): Step[] => {
    let known = steps.get(at)
    if (!known) {
      const calls = linksOut(g, at, 'call').flatMap(arrivals)
      known = [...handOffsFrom(g, at).flatMap(arrivals), ...calls.filter((step) => step.ends !== undefined)]
      steps.set(at, known)
    }
    return known
  }

  /** Of two ways as short: the one to the end named first, a hand-off before a call. */
  const rankOf = (step: Step, ends: number): number => ends * 2 + (step.link.role === 'call' ? 1 : 0)

  return (from) => {
    if (dead.has(from)) return null
    const came = new Map<Station, Arrival | null>([[from, null]])
    let level = [from]
    while (level.length > 0) {
      const next: Station[] = []
      let best: { arrival: Arrival; rank: number } | null = null
      for (const at of level) {
        for (const step of stepsFrom(at)) {
          if (step.ends === undefined) {
            if (came.has(step.to) || dead.has(step.to)) continue
            came.set(step.to, { at, step })
            next.push(step.to)
          } else if (named(step.to) !== from && (best === null || rankOf(step, step.ends) < best.rank)) {
            best = { arrival: { at, step }, rank: rankOf(step, step.ends) }
          }
        }
      }
      if (best) return wayTo(came, best.arrival)
      level = next
    }
    // What the search walked leads to no end either, unless the one end it met was the shape it began at.
    if (!places.has(named(from))) for (const walked of came.keys()) dead.add(walked)
    return null
  }
}

/**
 * What a described rule sees in a document. All that it asks (its shapes, where they reach, what bars the way)
 * has one budget for its patterns: a rule that is too costly for the document throws.
 */
export function whatItSees(rule: DescribedRule, doc: ArchDocument, graph: FactoryGraph): Seen {
  const patterns = new PatternWork()
  const looked = shapesWhere(doc, graph, rule.shapes, patterns)
  const ends = rule.reaches ? shapesWhere(doc, graph, rule.reaches, patterns) : null
  const barring = new Set(rule.without ? shapesWhere(doc, graph, rule.without, patterns) : [])
  const flagsPast = (bars: ReadonlySet<Station>): Flagged[] => {
    if (!ends) return looked.map((at) => ({ at }))
    const reachOf = reachFinder(graph, ends, bars)
    return looked.flatMap((at) => {
      const reach = reachOf(at)
      return reach ? [{ at, reach }] : []
    })
  }
  const found = flagsPast(barring)
  const flagged = found.filter((flag) => !isIntended(doc, refOf(flag.at), rule.code))
  const barred = found.length === 0 && barring.size > 0 && flagsPast(new Set()).length > 0
  const apart = rule.reaches && ends?.length === 0 ? shapesApartWhere(doc, graph, rule.reaches, patterns) : []
  return { looked, ends, apart, flagged, marked: found.length - flagged.length, barred }
}

/** A shape's name as a sentence says it: on one line. */
function said(station: Station | undefined): string {
  return listNames([nameOf(station)])
}

/** The rule's sentence at one shape: the names laid into its places in one pass, so that a name is never read as a place. */
function sentenceAt(rule: DescribedRule, flag: Flagged): string {
  const names: Readonly<Record<(typeof SAY_PLACES)[number], string>> = { name: said(flag.at), to: said(flag.reach?.stations.at(-1)) }
  return sentence(rule.say.replace(PLACE, (_place, word: (typeof SAY_PLACES)[number]) => names[word]))
}

/**
 * A row at one flagged shape. Going to it lights the way to the shape reached, the call with it, as far as it
 * lies in the shape's own diagram: the shapes that stand where the flagged one stands, and the connectors that
 * leave them (another shape's copy of a diagram that several shapes share is not this one).
 */
function rowAt(rule: DescribedRule, flag: Flagged, graph: FactoryGraph): Sighting {
  const at = refOf(flag.at)
  const beside = (station: Station | undefined): boolean => station?.parent === flag.at.parent
  const involves = {
    nodes: (flag.reach?.stations ?? [flag.at]).filter(beside).map((s) => s.nodeId),
    edges: (flag.reach?.links ?? []).filter((link) => beside(graph.stations.get(link.from))).map((link) => link.edgeId),
  }
  return { level: rule.level, code: rule.code, at, say: sentenceAt(rule, flag), id: '', title: rule.title, all: [at], involves, intendedAt: at }
}

/** "And 31 more shapes: A, B, C, D, E, F, G, H and 23 more." */
function restSaid(rest: readonly Flagged[]): string {
  const names = rest.map((flag) => said(flag.at))
  const listed = names.length > NAMES ? [...names.slice(0, NAMES), `${names.length - NAMES} more`] : names
  return `And ${rest.length} more ${rest.length === 1 ? 'shape' : 'shapes'}: ${listNames(listed)}.`
}

/**
 * The one row that stands for every flagged shape after the twelfth: at the first of them, about those of them
 * that stand in its diagram. It cannot be marked as intended: a mark is one shape's.
 */
function rowForTheRest(rule: DescribedRule, rest: readonly Flagged[]): Sighting {
  const first = rest[0].at
  const here = rest.map((flag) => flag.at).filter((s) => s.diagram === first.diagram)
  return {
    level: rule.level,
    code: rule.code,
    at: refOf(first),
    say: restSaid(rest),
    id: '',
    idAt: `${rule.code}:more`,
    title: rule.title,
    all: here.map(refOf),
    involves: { nodes: here.map((s) => s.nodeId), edges: [] },
    intendedAt: null,
  }
}

/** A described rule as a row of the rulebook. */
export function describedRule(rule: DescribedRule): RuleRow {
  return {
    code: rule.code,
    level: rule.level,
    title: rule.title,
    find(doc, graph) {
      const { flagged } = whatItSees(rule, doc, graph)
      const rows = flagged.slice(0, RULE_ROWS).map((flag) => rowAt(rule, flag, graph))
      return flagged.length > RULE_ROWS ? [...rows, rowForTheRest(rule, flagged.slice(RULE_ROWS))] : rows
    },
  }
}
