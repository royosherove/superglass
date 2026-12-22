import type { ArchDocument, EdgeRef, ID, NodeRef, Scenario, StationId } from '../../model/types'
import { insideLeftOut } from '../engine/bound'
import { checkScenario } from '../engine/graph'
import type { FactoryGraph, FactoryProblem, Link, Station } from '../engine/types'
import { toldAt } from '../engine/ways'
import { aboutRunning, whileQuiet } from '../whileQuiet'
import { standsThereWords } from './callAlone'
import { fixesOfSeed, letGoFix } from './fixes'
import { findingId, isIntended, linkOf, linksOut, listNames, loopOf, lostOutcomes, readingOrder, scopeOf, stationOf, upstreamAgent } from './read'
import { onRulesChanged, rulesInForce, titleOfCode } from './rulebook'
import type { RuleRow } from './rulebook'
import {
  carriesWork,
  CODE_ORDER,
  isEntry,
  LEVELS,
  nameOf,
  notConnectedWords,
  outcomeName,
  refOf,
  scopesOf,
  sentence,
  startsNothingAt,
  startsNothingWords,
  subjectOf,
  TITLES,
  UNREACHED_TITLES,
  waitsInVain,
  wayBackOf,
  workThat,
  worksHere,
} from './rules'
import type { Sighting } from './rules'
import type { Finding, FindingCode, Fix } from './types'

/**
 * The one list of what to fix in a drawing (docs/design/ai-factory-spec.md, 8.5): the engine's problems in
 * advice's words, the rules of the rulebook (the six the app ships as ideas), what was marked as intended left out, findings that share a fix
 * joined into one row, each with its fixes. Pure: the dock, the strip, the agent and the command line all read this.
 */

/** The heading of each group of the list. */
export const GROUP_WORDS: Record<Finding['level'], string> = {
  error: 'Will not run',
  warning: 'Worth fixing',
  hint: 'Ideas',
}

/** What the strip counts: to fix are what will not run and what is worth fixing, never the ideas. */
export function countFindings(findings: readonly Finding[]): { toFix: number; ideas: number } {
  let toFix = 0
  let ideas = 0
  for (const finding of findings) {
    if (finding.level === 'hint') ideas += 1
    else toFix += 1
  }
  return { toFix, ideas }
}

const INTENDED_WORDS: Partial<Record<FindingCode, string>> = {
  // Said of the shape that stands in as the start, by "Make … the start" as by "That is intended".
  noSource: 'work starts here',
  badEndsHere: 'failed work ends here',
  unreached: 'no work gets here',
  releaseWithoutReview: 'no review on the way here',
  softOutcomeLost: 'work it sends back goes nowhere',
  storeNeverRead: 'nothing reads it',
}

/** The chip under "About it" for a rule that was marked as intended at a shape: "Intended: failed work ends here". */
export function intendedWords(code: string): string {
  const words = Object.hasOwn(INTENDED_WORDS, code) ? INTENDED_WORDS[code as FindingCode] : undefined
  if (words) return `Intended: ${words}`
  const title = titleOfCode(code)
  return title ? `Intended: ${title[0].toLowerCase()}${title.slice(1)}` : 'Intended'
}

/* ------------------------------------------------- the engine's problems, as advice says them */

/**
 * The outcome a problem of the engine is about (`badEndsHere`, `outcomeNeverGiven`): the problem's own
 * `outcome` where the engine fills it; else what the engine names in its sentence, the first thing between
 * double quotes. Read here and nowhere else.
 */
export function outcomeOfProblem(problem: Pick<FactoryProblem, 'say' | 'outcome'>): string | undefined {
  if (typeof problem.outcome === 'string' && problem.outcome !== '') return problem.outcome
  const quoted = /"([^"]*)"/.exec(problem.say)
  return quoted && quoted[1] !== '' ? quoted[1] : undefined
}

function isCode(code: string): code is FindingCode {
  return Object.hasOwn(LEVELS, code)
}

/** What can be marked as intended: a finding under "Worth fixing" or "Ideas" at a shape, or at a connector (at the shape it leaves). */
function base(code: FindingCode, at: Sighting['at'], say: string, intendedAt: NodeRef | null = null): Sighting {
  const all: Array<NodeRef | EdgeRef> = 'scenario' in at ? [] : [at]
  const level = LEVELS[code]
  return {
    level,
    code,
    at,
    say,
    id: '',
    title: TITLES[code],
    all,
    involves: { nodes: 'node' in at ? [at.node] : [], edges: 'edge' in at ? [at.edge] : [] },
    intendedAt: level === 'error' ? null : intendedAt,
  }
}

/** The two shapes a connector joins, with the connector, to light. */
function ends(link: Link, g: FactoryGraph): { nodes: ID[]; edges: ID[] } {
  const nodes: ID[] = []
  for (const id of [link.from, link.to]) {
    const station = g.stations.get(id)
    if (station && !nodes.includes(station.nodeId)) nodes.push(station.nodeId)
  }
  return { nodes, edges: [link.edgeId] }
}

const heads = new WeakMap<FactoryGraph, Map<StationId, Station[]>>()

/**
 * The shapes no work can get to, each said once: a shape that only lacks work because the shape before it does
 * is not a row of its own. By the first shape of each such chain: the shapes that hang on it, along connectors
 * that carry work. Nothing is said when nothing starts work at all (`noSource` says it), nor inside a shape
 * whose diagram has no way in (`innerWithoutEntry` says it).
 */
function unreachedHeads(g: FactoryGraph): Map<StationId, Station[]> {
  const known = heads.get(g)
  if (known) return known
  const found = new Map<StationId, Station[]>()
  heads.set(g, found)
  if (g.entries.length === 0) return found
  const lacking = new Map<StationId, Station>()
  for (const problem of g.problems) {
    if (problem.code !== 'unreached' || !('node' in problem.at)) continue
    const station = stationOf(g, problem.at)
    if (!station || !carriesWork(g, station)) continue
    const door = station.parent === null ? undefined : g.stations.get(station.parent)
    if (door && !door.inner) continue
    lacking.set(station.id, station)
  }
  const carried = (s: Station): Station[] => {
    const out: Station[] = []
    for (const id of [...s.flows, ...s.calls, ...s.uses]) {
      const to = lacking.get(g.links.get(id)?.to ?? '')
      if (to && to !== s) out.push(to)
    }
    return out
  }
  const fed = new Set<StationId>()
  for (const s of lacking.values()) for (const to of carried(s)) fed.add(to.id)
  const covered = new Set<StationId>()
  const lead = (head: Station): void => {
    const hangs: Station[] = []
    covered.add(head.id)
    // Breadth first, so that a chain is named in the order work would walk it.
    const walk = [head]
    for (let i = 0; i < walk.length; i++) {
      for (const to of carried(walk[i])) {
        if (covered.has(to.id)) continue
        covered.add(to.id)
        hangs.push(to)
        walk.push(to)
      }
    }
    found.set(head.id, hangs)
  }
  // First the shapes nothing leads to, then, of a ring that feeds itself, the one drawn first.
  for (const s of lacking.values()) if (!fed.has(s.id)) lead(s)
  for (const s of lacking.values()) if (!covered.has(s.id)) lead(s)
  return found
}

/** "Staging and Production"; more than four shapes: "Staging and 5 other shapes". */
function chainWords(names: readonly string[]): string {
  return names.length > 4 ? `${names[0]} and ${names.length - 1} other shapes` : listNames(names)
}

/**
 * Where work that ends badly inside a diagram would end for good: it comes out of the shape the diagram is
 * inside with that outcome and leaves by that shape's own hand-off for it (core 3.6, I3), so nothing is wrong
 * where every such shape has one. Where one has none, and is itself inside a diagram, the same holds one level
 * up. The shapes it would end at, each once: none when a hand-off takes it on every way out.
 */
function doorwaysWithoutWayOn(g: FactoryGraph, at: NodeRef, outcome: string): Station[] {
  const lacking: Station[] = []
  for (const copy of g.stations.values()) {
    if (copy.nodeId !== at.node || copy.diagram !== (at.diagram ?? null)) continue
    let door = copy.parent === null ? undefined : g.stations.get(copy.parent)
    while (door) {
      if (linksOut(g, door, 'flow').some((link) => link.on === outcome)) break
      if (door.parent === null) {
        if (!lacking.includes(door)) lacking.push(door)
        break
      }
      door = g.stations.get(door.parent)
    }
  }
  return lacking
}

/** "{CI pipeline} can end as failed, and failed work has no way on: it would end there, failed."; for what gave up, the second sentence of 8.5. */
function badEndWords(outcome: string): (names: readonly string[]) => string {
  if (outcome === 'gaveUp') {
    return (names) => sentence(`${subjectOf(names)} can give up, and what ${names.length > 1 ? 'they' : 'it'} gave up on has no way on.`)
  }
  const word = outcomeName(outcome)
  return (names) => sentence(`${subjectOf(names)} can end as ${word}, and ${workThat(outcome, true)} has no way on: it would end there, failed.`)
}

/** A bad outcome with no way on at a shape work stands at: one row for the shapes that share a fix. */
function badEnd(station: Station, outcome: string, g: FactoryGraph): Sighting {
  const at = refOf(station)
  const tell = badEndWords(outcome)
  const agent = upstreamAgent(station, g)
  const back = wayBackOf(station, g)
  const checks = station.family === 'CI/CD' || station.family === 'Tests'
  // One row for what shares a fix: the same outcome, the same agent to send it back to, the same way back, a CI fixer or not.
  const row = ['badEndsHere', at.diagram ?? '', outcome, agent?.id ?? '', back?.to.id ?? '', checks ? 'ci' : ''].join('|')
  return { ...base('badEndsHere', at, tell([nameOf(station)]), at), outcome, tell, row }
}

/** "Step 5", by the place of the step among the scenario's steps; -1 when the scenario is not known or has no such step. */
function stepPlace(scenario: Scenario | undefined, step: ID | undefined): number {
  return scenario && step !== undefined ? (scenario.steps ?? []).findIndex((one) => one.id === step) : -1
}

/**
 * What a scenario names that is gone, in advice's words (8.5, `namesNothing`); the engine's own sentence for a
 * form it has none for. Read from how the engine's sentence begins and ends, never from a word in between: a
 * what-if is named there by the person.
 */
function goneWords(say: string, name: string): string {
  if (/^This scenario starts work at a shape that is not/.test(say)) return `${name} starts work at a shape that is not in the drawing.`
  if (/^Expectation \d+ of /.test(say)) return `An expectation of ${name} is about a shape that is not in the drawing.`
  if (!/^Change \d+ of /.test(say)) return say
  const what = / is to a connector that is not in the diagram any more: [^:]*$/.test(say)
    ? 'a connector that is not in the drawing'
    : / is to every shape of a concept the diagram has none of: [^:]*$/.test(say)
      ? 'a kind of shape the drawing has none of'
      : 'a shape that is not in the drawing'
  return /^Change \d+ of this scenario is to /.test(say) ? `A change of ${name} is to ${what}.` : `A what-if of ${name} changes ${what}.`
}

/** A problem of a scenario on this drawing, in advice's words. */
function aboutScenario(problem: FactoryProblem, code: FindingCode, at: { scenario: ID; step?: ID }, g: FactoryGraph, scenario: Scenario | undefined): Sighting {
  const place = stepPlace(scenario, at.step)
  const step = place >= 0 && scenario ? scenario.steps[place] : undefined
  const linkAt = (hop: EdgeRef): Link | undefined => linkOf(g, hop.diagram ? { edge: hop.edge, diagram: hop.diagram } : { edge: hop.edge })
  switch (code) {
    case 'noSource':
      // A start at a shape that takes no part: nothing starts work in this scenario. The engine's sentence says which shape.
      return base(code, at, problem.say)
    case 'stepCannotHappen': {
      // Where the told work stands at the very shape the step starts at, that sentence would contradict itself: the cause is said (callAlone.ts).
      const there = scenario ? standsThereWords(g, scenario, place) : null
      if (there) return base(code, at, there)
      // "Step 5 starts at Pull request, but the work is at CI pipeline then.", once the told work can be asked where it is.
      const hop = step?.hops?.[0]
      const link = hop ? linkAt(hop) : undefined
      const from = link ? g.stations.get(hop?.back ? link.to : link.from) : undefined
      const told: Station[] = []
      if (scenario && from) {
        for (const id of toldAt(g, scenario, place)) {
          const station = g.stations.get(id)
          if (station && !told.includes(station)) told.push(station)
        }
      }
      if (!from || told.length === 0) return base(code, at, problem.say)
      return base(code, at, sentence(`Step ${place + 1} starts at ${nameOf(from)}, but the work is at ${listNames(told.map(nameOf))} then.`))
    }
    case 'stepWithoutConnector': {
      const gone = step !== undefined && (step.hops ?? []).some((hop) => !linkAt(hop))
      // A connector that is there and that nothing travels along: the engine's sentence says which kind.
      return base(code, at, gone ? `Step ${place + 1} names a connector that is not in the drawing.` : problem.say)
    }
    case 'namesNothing': {
      const name = scenario && scenario.name.trim() !== '' ? scenario.name.trim() : 'this scenario'
      const say = sentence(goneWords(problem.say, name))
      // One row for a scenario: everything it names that is gone is taken out by the same fix.
      const tell = (_names: readonly string[], count: number): string =>
        count > 1 ? sentence(`${name} names ${count} things that are not in the drawing.`) : say
      return { ...base(code, at, say), row: `namesNothing|${at.scenario}`, tell }
    }
    default:
      return base(code, at, problem.say)
  }
}

/** One problem of the engine in advice's words. None for one that another row says. */
function fromProblem(problem: FactoryProblem, g: FactoryGraph, doc: ArchDocument, scenario: Scenario | undefined): Sighting[] {
  const { at } = problem
  if (!isCode(problem.code)) {
    // A code the contract gained since: the engine's own sentence and level, until advice has words for it.
    return [{ ...base('noSource', at, problem.say), code: problem.code as FindingCode, level: problem.level, title: 'Something to look at' }]
  }
  const code = problem.code
  if ('scenario' in at) return [aboutScenario(problem, code, at, g, scenario)]
  const station = 'node' in at ? stationOf(g, at) : undefined
  const link = 'edge' in at ? linkOf(g, at) : undefined
  const from = link ? g.stations.get(link.from) : undefined
  const to = link ? g.stations.get(link.to) : undefined
  const name = nameOf(station)
  // A finding at a connector is marked as intended at the shape it leaves.
  const leaves = from ? refOf(from) : null

  switch (code) {
    case 'noSource': {
      const standsIn = station !== undefined && g.entries.includes(station.id)
      return [base(code, at, standsIn ? `Nothing starts work. ${sentence(`${name} is standing in as the start.`)}` : 'Nothing starts work.', 'node' in at ? at : null)]
    }
    case 'unreached': {
      if (!station || !('node' in at)) return []
      if (!carriesWork(g, station)) {
        // "Not connected": an idea, one row for all of one diagram, named by the diagram. A shape that starts
        // work is "Starts nothing"; work comes to a way in without a connector.
        if (station.role === 'source' || isEntry(g, station)) return []
        const diagram = at.diagram ?? ''
        const tell = (names: readonly string[]): string => notConnectedWords(names)
        return [
          {
            ...base(code, at, tell([name]), at),
            level: 'hint',
            title: UNREACHED_TITLES.none,
            row: `unreached|none|${diagram}`,
            tell,
            idAt: `${code}:${diagram === '' ? '' : `${diagram}/`}*`,
          },
        ]
      }
      // Said once, where the work is missing first: what hangs on that shape is named and lit with it.
      const hangs = unreachedHeads(g).get(station.id)
      if (!hangs) return []
      const agent = station.by === 'agent'
      const chain = [station, ...hangs]
      const say = agent ? `Nothing starts ${name}: no trigger and no hand-off leads to it.` : `No work can get to ${chainWords(chain.map(nameOf))}.`
      return [{ ...base(code, at, sentence(say), at), title: agent ? UNREACHED_TITLES.agent : UNREACHED_TITLES.other, all: chain.map(refOf), involves: { nodes: chain.map((s) => s.nodeId), edges: [] } }]
    }
    case 'sourceGoesNowhere':
      return station && 'node' in at ? [base(code, at, startsNothingWords(doc, station), at)] : []
    case 'badEndsHere': {
      const outcome = outcomeOfProblem(problem) ?? (station ? lostOutcomes(station, g, 'bad')[0] : undefined) ?? 'failed'
      if (!station || !('node' in at)) return [{ ...base(code, at, badEndWords(outcome)([name])), outcome }]
      // A shape that only answers a call, straight or through a waiting place, sends what it ends with back to
      // the caller (CORE R9): nothing ends there, and the caller's own row says it when it has no way on either.
      if (!worksHere(g, station)) return []
      // Inside a shape's diagram the work comes out with that outcome: said of the shape it is inside, and only
      // where that shape has no way on for it.
      if (station.parent !== null) return doorwaysWithoutWayOn(g, at, outcome).map((door) => badEnd(door, outcome, g))
      // The one connector for that outcome is spoken for: it says it comes out of another shape inside. The engine's
      // sentence names it ("…its connector to Coding agent comes out of Lint only."), and it is lit with the shape.
      if ((problem.involves?.edges ?? []).some((id) => linkOf(g, at.diagram ? { edge: id, diagram: at.diagram } : { edge: id })?.fromInside !== undefined)) {
        return [{ ...base(code, at, problem.say, at), outcome, involves: problem.involves ?? { nodes: [at.node], edges: [] } }]
      }
      return [badEnd(station, outcome, g)]
    }
    case 'outcomeNeverGiven': {
      const outcome = outcomeOfProblem(problem) ?? link?.on ?? ''
      // Read against the shape the hand-off comes out of: the one inside its start that it names, where it names one.
      const gives = link?.fromInside === undefined ? from : g.stations.get(link.fromInside)
      const sight = base(code, at, sentence(waitsInVain(nameOf(to), outcome, nameOf(gives))), leaves)
      return [{ ...sight, outcome, involves: link ? ends(link, g) : sight.involves }]
    }
    case 'loopWithoutLimit': {
      const loop = station ? loopOf(station, g) : null
      const names = loop ? loop.stations.map(nameOf) : [name]
      const round = names.length > 4 ? `${names[0]} and ${names.length - 1} other shapes` : listNames(names)
      const sight = base(code, at, `Work can go round ${round} for ever.`, 'node' in at ? at : null)
      // A loop that leaves this diagram and comes back into it (out of a shape inside by a connector of the diagram
      // outside, in again where one says it goes in) is none within the diagram: what the engine lit of it is lit.
      return [loop ? { ...sight, involves: { nodes: loop.stations.map((s) => s.nodeId), edges: loop.links.map((l) => l.edgeId) } } : { ...sight, involves: problem.involves ?? sight.involves }]
    }
    case 'joinWithoutSplit':
      // Of a join that no connector that carries work touches nothing more is said than "Not connected" (3.2).
      if (station && !carriesWork(g, station)) return []
      return [base(code, at, sentence(`${name} waits for every part, but nothing before it sends work down more than one way at once.`), 'node' in at ? at : null)]
    case 'callIntoNothing': {
      const why =
        to?.role === 'source'
          ? 'which only starts work: nobody would answer'
          : to?.role === 'wait'
            ? 'a waiting place nothing takes work from: nobody would answer'
            : 'which takes no part in a run'
      const sight = base(code, at, sentence(`${nameOf(from)} calls ${nameOf(to)}, ${why}.`))
      return [{ ...sight, involves: link ? ends(link, g) : sight.involves }]
    }
    case 'usesWithoutUnits': {
      const sight = base(code, at, sentence(`${nameOf(from)} uses ${nameOf(to)}, which has no limit, so it is never short.`), leaves)
      return [{ ...sight, involves: link ? ends(link, g) : sight.involves }]
    }
    case 'innerWithoutEntry':
      return [base(code, at, `Work cannot enter the diagram inside ${name}: nothing in it takes work.`)]
    default:
      // A code of the engine's that the table has no sentence for: the engine's own.
      return [base(code, at, problem.say)]
  }
}

/* ------------------------------------------------------------------- the order */

const LEVEL_ORDER: Record<Finding['level'], number> = { error: 0, warning: 1, hint: 2 }

/** The place of every shape in the order the list is read in: the open diagram first, then the main one, then the others. */
function readingPlaces(doc: ArchDocument, g: FactoryGraph): Map<StationId, number> {
  const open = scopeOf(doc)
  const all = scopesOf(g)
  const first = all.filter((scope) => scope.scope === open)
  const rest = all.filter((scope) => scope.scope !== open)
  const places = new Map<StationId, number>()
  for (const scope of [...first, ...rest]) {
    for (const station of readingOrder(doc, scope.stations)) places.set(station.id, places.size)
  }
  return places
}

/** Where a code stands among the codes: the twenty in the order of the tables, then a rule that is not of the tables in the rulebook's order, and a code with no rule last. */
function codePlace(code: string): number {
  const place = (CODE_ORDER as readonly string[]).indexOf(code)
  if (place >= 0) return place
  const rules = rulesInForce()
  const added = rules.findIndex((rule) => rule.code === code)
  return CODE_ORDER.length + (added < 0 ? rules.length : added)
}

/** What tells two sightings of one finding apart from two findings: the code, the place, the outcome. */
function sightKey(sight: Sighting): string {
  const { at } = sight
  const where = 'scenario' in at ? `s|${at.scenario}|${at.step ?? ''}` : 'node' in at ? `n|${at.diagram ?? ''}|${at.node}` : `e|${at.diagram ?? ''}|${at.edge}`
  return `${sight.code}|${where}|${sight.outcome ?? ''}`
}

/**
 * What a rule sees in a drawing, under the code, the level and the short name its row says: the row is their one
 * place, whatever `find` wrote into a sighting. Nothing where the rule throws or answers no list: a rule that
 * cannot read a drawing is left out and the list stands (it would otherwise cost a person every row and every fix).
 */
function sightingsOf(rule: RuleRow, doc: ArchDocument, graph: FactoryGraph): Sighting[] {
  try {
    return rule.find(doc, graph).map((sight) => ({ ...sight, code: rule.code, level: rule.level, title: rule.title }))
  } catch {
    return []
  }
}

/**
 * 'error' reads "Will not run", 'warning' "Worth fixing", 'hint' "Ideas". Grouped, intended ones left out.
 *
 * `graph` is the graph of the whole document (`readFactory(doc)`); with a scenario, what is wrong with it on
 * this drawing is in the list too. The order: what will not run, then what is worth fixing in reading order of
 * the shapes they are at (`readingOrder`; a row about a way where the way starts; the diagram on the stage
 * first, and what is about a scenario last), then the ideas in the order of the tables, an added rule's after them in the rulebook's order. It is stable while
 * editing: a fix takes its row away and moves no other.
 */
export function adviseFactory(doc: ArchDocument, graph: FactoryGraph, scenario?: Scenario): Finding[] {
  return whileQuiet(doc, everyFinding(doc, graph, scenario)).said
}

/** How many findings of the drawing rest while nothing in it says how work runs (src/model/saysWork.ts; src/factory/whileQuiet.ts has which rest): 0 for a drawing that says it. */
export function findingsAtRest(doc: ArchDocument, graph: FactoryGraph): number {
  return whileQuiet(doc, everyFinding(doc, graph)).resting.length
}

/**
 * How many of the findings that are listed for the drawing are about running it (src/factory/whileQuiet.ts has
 * which are). 0 where nothing in it says how work runs, since none of them is listed, and for a drawing too large
 * to run, whose one finding is not about running it. One that was marked as intended is not listed, so not counted.
 */
export function findingsListedAgain(doc: ArchDocument, graph: FactoryGraph): number {
  return aboutRunning(doc, adviseFactory(doc, graph)).length
}

/**
 * `adviseFactory` before it is asked whether the drawing says how work runs: every finding there is, in the
 * same order. What the window lists once a person has asked for the findings that rest (src/ui/factory/quietDrawing).
 */
export function everyFinding(doc: ArchDocument, graph: FactoryGraph, scenario?: Scenario): Finding[] {
  const seen: Sighting[] = []
  // Said once: several shapes inside one diagram end badly at the same shape it is inside, and the engine may say that shape itself.
  const said = new Set<string>()
  const see = (sights: readonly Sighting[]): void => {
    for (const sight of sights) {
      const key = sight.code === 'namesNothing' ? '' : sightKey(sight)
      if (key !== '' && said.has(key)) continue
      said.add(key)
      seen.push(sight)
    }
  }
  for (const problem of graph.problems) see(fromProblem(problem, graph, doc, scenario))
  // Of a drawing too large to run the one finding stands alone: its page alone is no reading of what was drawn.
  if (!insideLeftOut(graph)) {
    // "Starts nothing", for a shape the engine does not say it of: each shape once. One that is a way in (a shape
    // somebody made a source) does start work, and its sentence says where that work ends.
    for (const station of startsNothingAt(graph)) {
      const at = refOf(station)
      see([{ ...base('sourceGoesNowhere', at, startsNothingWords(doc, station, isEntry(graph, station)), at) }])
    }
    if (scenario) {
      for (const problem of checkScenario(graph, scenario)) see(fromProblem(problem, graph, doc, scenario))
    }
    for (const rule of rulesInForce()) see(sightingsOf(rule, doc, graph))
  }

  // Where each stands in the reading of the drawing: the shape it is at (for a way, the shape the way starts
  // at); for a connector, the shape it leaves.
  const places = readingPlaces(doc, graph)
  const steps = new Map<ID, number>()
  scenario?.steps.forEach((step, index) => steps.set(step.id, index))
  const placeOf = (sight: Sighting): number => {
    const at = sight.readAt ?? sight.at
    if ('scenario' in at) return places.size + 1 + (at.step === undefined ? -1 : (steps.get(at.step) ?? steps.size))
    const station = 'node' in at ? stationOf(graph, at) : graph.stations.get(linkOf(graph, at)?.from ?? '')
    return (station ? places.get(station.id) : undefined) ?? places.size
  }

  const kept = seen
    .filter((sight) => !(sight.intendedAt && isIntended(doc, sight.intendedAt, sight.code)))
    .map((sight, drawn) => ({ sight, drawn, place: placeOf(sight) }))
    .sort((a, b) => a.place - b.place || codePlace(a.sight.code) - codePlace(b.sight.code) || a.drawn - b.drawn)

  // One row for what shares a fix: the first in reading order leads, the row names them all.
  const rows = new Map<string, { sights: Sighting[]; place: number; drawn: number }>()
  for (const { sight, drawn, place } of kept) {
    const key = sight.row ?? `\u0000${drawn}`
    const row = rows.get(key)
    if (row) row.sights.push(sight)
    else rows.set(key, { sights: [sight], place, drawn })
  }
  const ordered = [...rows.values()].sort((a, b) => {
    const first = a.sights[0]
    const second = b.sights[0]
    const level = LEVEL_ORDER[first.level] - LEVEL_ORDER[second.level]
    if (level !== 0) return level
    const code = codePlace(first.code) - codePlace(second.code)
    // Ideas come in the order of the tables, an added rule's after them in the rulebook's order; the rest in the order the drawing is read.
    if (first.level === 'hint' && code !== 0) return code
    return a.place - b.place || code || a.drawn - b.drawn
  })

  const findings: Finding[] = []
  const ids = new Set<string>()
  for (const { sights } of ordered) {
    const first = sights[0]
    const all: Array<NodeRef | EdgeRef> = []
    const involves = { nodes: [] as ID[], edges: [] as ID[] }
    const names: string[] = []
    const refs = new Set<string>()
    for (const sight of sights) {
      for (const ref of sight.all) {
        const key = 'node' in ref ? `n|${ref.diagram ?? ''}|${ref.node}` : `e|${ref.diagram ?? ''}|${ref.edge}`
        if (refs.has(key)) continue
        refs.add(key)
        all.push(ref)
      }
      for (const node of sight.involves.nodes) if (!involves.nodes.includes(node)) involves.nodes.push(node)
      for (const edge of sight.involves.edges) if (!involves.edges.includes(edge)) involves.edges.push(edge)
      if ('node' in sight.at) names.push(nameOf(stationOf(graph, sight.at)))
    }
    // The id is the code, what it is at and, where the finding is about one outcome, the outcome
    // ("badEndsHere:n42:failed"): a shape can have two bad outcomes with no way on, and each row keeps its id
    // when the row beside it is fixed. A row that stands for a diagram or a scenario is named by it. A number
    // is added only to what nothing else tells apart.
    let id = first.idAt ?? findingId(first.code, first.at)
    if (first.outcome !== undefined && first.outcome !== '') id = `${id}:${first.outcome}`
    if (ids.has(id)) {
      let n = 2
      while (ids.has(`${id}:${n}`)) n += 1
      id = `${id}:${n}`
    }
    ids.add(id)
    const seed = {
      level: first.level,
      code: first.code,
      at: first.at,
      say: sights.length > 1 && first.tell ? first.tell(names, sights.length) : first.say,
      id,
      title: first.title,
      all,
      involves,
      intendedAt: first.intendedAt,
      ...(first.outcome === undefined ? {} : { outcome: first.outcome }),
    }
    const fixes = fixesOfSeed(seed, doc, graph)
    // "Null when it cannot be" (8.5): a shape that holds as many facts as a file keeps has no room for the mark,
    // so the row has no "That is intended" and names no place for one.
    const canBeMarked = fixes.some((fix) => fix.id === 'intended')
    findings.push({ ...seed, intendedAt: canBeMarked ? seed.intendedAt : null, fixes })
  }
  return findings
}

/* ------------------------------------------------------- the fixes for a code at a place */

let lists = new WeakMap<FactoryGraph, { doc: ArchDocument; findings: Finding[] }>()
// A rule that comes or goes changes the list of a graph that was read before: what is remembered is forgotten.
onRulesChanged(() => {
  lists = new WeakMap()
})

/** The list of a drawing with no scenario, remembered for its graph: a graph is read from one document and never changes. */
function listOf(doc: ArchDocument, graph: FactoryGraph): Finding[] {
  const known = lists.get(graph)
  if (known && known.doc === doc) return known.findings
  const findings = adviseFactory(doc, graph)
  lists.set(graph, { doc, findings })
  return findings
}

/**
 * The fixes for a code at a place, for a row of Simulate or Observe that says the same thing about a run
 * (docs/design/ai-factory-spec.md, 8.5 and the column "Brings" of 10.5): the fixes of the row of the list with
 * that code that is at, or names, that place; none when the list has no such row. For `'heldMachine'` at a
 * call: the one fix "Let go while it waits". The list is worked out once for a graph.
 *
 * `outcome`: a shape can have two bad outcomes with no way on, each a row of its own with
 * its own fixes ("Send failed work back to …", "Send work that timed out back to …"). With an outcome given,
 * the fixes are those of the row about that outcome, and none when the rows there are about other outcomes;
 * a code whose rows are about no outcome answers as it does without one. Absent: the first row, as before.
 */
export function fixesFor(code: string, at: NodeRef | EdgeRef, doc: ArchDocument, graph: FactoryGraph, outcome?: string): Fix[] {
  if (code === 'heldMachine') return 'edge' in at ? letGoFix(at, doc, graph) : []
  const here = (ref: NodeRef | EdgeRef): boolean =>
    ('node' in at ? 'node' in ref && ref.node === at.node : 'edge' in ref && ref.edge === at.edge) && (ref.diagram ?? null) === (at.diagram ?? null)
  const rows = listOf(doc, graph).filter((one) => one.code === code && one.all.some(here))
  if (outcome === undefined || rows.every((one) => one.outcome === undefined)) return rows[0]?.fixes ?? []
  return rows.find((one) => one.outcome === outcome)?.fixes ?? []
}
