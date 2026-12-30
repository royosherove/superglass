import { conceptById, KINDS } from '../../model/defaults'
import { flattenToRoot, subDiagramsOf } from '../../model/diagrams'
import { AUTO_SOURCE, callKind, factoryOf, kindsOf, readyWhenUsed, resolveEdgeFactory, resolveNodeFactory, runsFrom, zoneOfNode } from '../../model/factory'
import { shortLabel } from '../../model/labelCut'
import { shapeIn } from '../../model/neighbours'
import { labelWords } from '../../model/noteDocPlain'
import { diagramIn } from '../../model/ownEntry'
import type { ArchDocument, DiagramContent, ID, LinkId, NodeItem, Scenario, ScenarioChange, ScenarioStep, StationId, WorkKind, WorkKindId } from '../../model/types'
import { insideLeftOut, shapeOfDoor, tooMuchInside } from './bound'
import { countPlaced, mayPlaceTooMuch, opensInside } from './placed'
import { graphProblems, nameOf, nodeRefOf, outOf, problemList, saysNo, scenarioRef, stepName } from './problems'
import type { InsideFault } from './problems'
import { inReadingOrder } from './readingOrder'
import { ENGINE_LIMITS, tellStory } from './simulate'
import { ENGINE_VERSION } from './types'
import type { FactoryGraph, FactoryProblem, Link, Station } from './types'

/**
 * Reads a document as a factory (docs/design/ai-factory-core.md, sections 3.2 and 3.6; docs/design/
 * ai-factory-spec.md, 3.2 and 4.8): the stations and links of every diagram work can reach, every default
 * decided, inner diagrams placed, the problems found and the fingerprint of everything a run depends on. Pure:
 * it needs no geometry beyond the order shapes are read in.
 */

type Building = { -readonly [K in keyof Station]: Station[K] } & { flows: LinkId[]; calls: LinkId[]; uses: LinkId[] }

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** What a shape is called in a run: its own words on one line, else what a run takes it for. */
function labelOf(node: NodeItem): string {
  const { concept, kind } = runsFrom(node)
  return oneLine(labelWords(node)) || conceptById(concept)?.name || KINDS[kind]?.label || ''
}

const ROLES: readonly string[] = ['source', 'work', 'wait', 'none']

/** True when somebody said what the shape is in a run: a role that is stored, not one its concept or the drawing gives it. */
function roleIsStored(node: NodeItem | undefined): boolean {
  const role: unknown = node?.factory?.role
  return typeof role === 'string' && ROLES.includes(role)
}

/**
 * The shapes of a diagram that only answer: none of them takes work of its own. A shape only answers when a call
 * or a use arrives at it (`asked`), or a hand-off out of a waiting place that itself only answers (which passes
 * the call on), and every hand-off that arrives at it (`into`) comes from a shape that only answers. `firstFree`
 * leaves them out when it chooses the way in, and so does advice when it lists who could take the work first
 * (`couldTakeFirst` of `../advice/insideEnds.ts`). Typed on what it reads, so that it takes a graph that is
 * being built and one that is whole.
 */
export function onlyAnswer(
  asked: ReadonlySet<StationId>,
  into: ReadonlyMap<StationId, ReadonlyArray<Pick<Link, 'from'>>>,
  stations: ReadonlyMap<StationId, Pick<Station, 'role' | 'flows'>>,
  links: ReadonlyMap<LinkId, Pick<Link, 'to'>>,
): Set<StationId> {
  const answers = new Set<StationId>()
  const check: StationId[] = [...asked]
  while (check.length > 0) {
    const id = check.pop() as StationId
    const station = stations.get(id)
    if (!station || answers.has(id) || station.role === 'none') continue
    let isAsked = asked.has(id)
    let handed = false
    for (const link of into.get(id) ?? []) {
      if (link.from === id) continue
      if (!answers.has(link.from)) {
        handed = true
        break
      }
      if (stations.get(link.from)?.role === 'wait') isAsked = true
    }
    if (handed || !isAsked) continue
    answers.add(id)
    // What it hands on may now be seen to come from a shape that only answers.
    for (const flow of station.flows) {
      const to = links.get(flow)?.to
      if (to !== undefined && !answers.has(to)) check.push(to)
    }
  }
  return answers
}

/**
 * The shape that takes the work first in a diagram with no source: the first in reading order that takes part
 * and that no hand-off brings work to. A shape that is only ever called never is: it answers,
 * and a hand-off that leaves it leads back to whoever asked, so that hand-off is no arrival either. So "an agent
 * and a model with a connector each way" starts at the agent. Nor is a shape that is only ever used (a computer,
 * a licence): it lends a unit to the visit that uses it and takes no work of its own, so "a computer and the
 * agent that uses it" starts at the agent too. `asked`: the shapes a call or a use arrives
 * at; which shapes only answer is `onlyAnswer`'s to say.
 *
 * A way back to the first shape does not take the way in away, nor does it hand the start to a second line that
 * stands beside the first. A way back is no arrival, whatever else is drawn: a
 * hand-off that asks for an outcome whose tone is bad or a warning (failed, changed, rejected, gave up) and leads
 * to a shape the work can have come from by going forward: the shape it leaves can be reached from the shape it
 * arrives at along hand-offs that ask for no such outcome. So a way back drawn somewhere never makes a way back
 * of another connector: a person who takes what the agent gave up on and hands it to CI is
 * not where the work came from because CI sends what failed to the agent. And so the head of a line takes the
 * work though its rework comes back to it, wherever the shapes after it stand; a shape that only takes what
 * failed, and from which nothing leads forward into the line again, does not.
 *
 * A shape that another head's work comes to is no head. Of the shapes that could stand in
 * (no hand-off arrives at them but ways back), one is passed over when another of them leads to it, by hand-offs
 * of any kind, and it does not lead back to that one: a fixer that takes what failed at CI and hands it back to
 * CI is come to by a way back, but the agent's work comes to it, so the agent takes the work though the fixer
 * stands a row above the line. (A second line with a head of its own that joins the first is the same drawing
 * under other names: failed work sent back to the first head then makes it the second line's fixer.) Where the
 * two lead to each other, the one whose rework turns back earlier on the line is passed over (a fixer's loop
 * inside the head's own): every shape that sends work back to it is, or leads forward to, a shape that sends
 * work back to the other, and not the other way round. Where both come back from the same shape nothing tells
 * them apart, and neither is passed over. A shape that no hand-off arrives at is never passed over (nothing
 * leads to it), so a drawing with no way back reads as it always did; and one of them is always left. Of those
 * left the first in reading order takes the work. Only where a hand-off that is no way back arrives at every
 * shape that could take the work first (shapes in a circle) does the first of them in reading order take it. A
 * hand-off from a shape to itself is never an arrival. So none is found only where every shape that takes part
 * only answers.
 *
 * What it costs: where the first shape that could stand in is one no hand-off arrives at, it is given at once,
 * as in every drawing with no way back. Else one walk finds every head that such a shape leads to, and each
 * other walk below is made once for a shape that could stand in, never once for a pair of them.
 */
function firstFree(
  able: readonly Building[],
  into: ReadonlyMap<StationId, Link[]>,
  asked: ReadonlySet<StationId>,
  stations: ReadonlyMap<StationId, Building>,
  links: ReadonlyMap<LinkId, Link>,
): Building | undefined {
  const answers = onlyAnswer(asked, into, stations, links)
  const could = able.filter((station) => !answers.has(station.id))
  /**
   * The shapes that hand-offs lead to from these or, with `back`, the shapes they lead to these from; with
   * `only`, along hand-offs that go forward: those that ask for no outcome that says no. One of `from` is among
   * them only where a way comes round to it.
   */
  const reach = (from: readonly StationId[], back: boolean, only: boolean): Set<StationId> => {
    const seen = new Set<StationId>()
    const walk: StationId[] = [...from]
    while (walk.length > 0) {
      const id = walk.pop() as StationId
      if (back) {
        for (const link of into.get(id) ?? []) {
          if (seen.has(link.from) || (only && saysNo(link.on))) continue
          seen.add(link.from)
          walk.push(link.from)
        }
      } else {
        for (const flow of stations.get(id)?.flows ?? []) {
          const link = links.get(flow)
          if (!link || seen.has(link.to) || (only && saysNo(link.on))) continue
          seen.add(link.to)
          walk.push(link.to)
        }
      }
    }
    return seen
  }
  /** A shape that could stand in. `back`: the shapes that send work back to it (none: no hand-off arrives at it). */
  interface Head {
    station: Building
    back: StationId[]
    /** The shapes that lead forward to one of `back`, once they are asked for. */
    near?: Set<StationId>
  }
  const heads: Head[] = []
  for (const station of could) {
    const back: StationId[] = []
    let arrival = false
    for (const link of into.get(station.id) ?? []) {
      if (link.from === station.id || answers.has(link.from)) continue
      // A hand-off that goes forward is an arrival; one that asks for an outcome that says no may be a way back.
      if (!saysNo(link.on)) {
        arrival = true
        break
      }
      back.push(link.from)
    }
    if (arrival) continue
    if (back.length === 0) {
      // Nothing leads to it, and nothing read before it could stand in.
      if (heads.length === 0) return station
    } else {
      // Each of them is a way back only when the work can have come from here by going forward.
      const ahead = reach([station.id], false, true)
      if (!back.every((id) => ahead.has(id))) continue
    }
    heads.push({ station, back })
  }
  /** True when every shape that sends work back to `one` is, or leads forward to, a shape that sends work back to `other`. */
  const within = (one: Head, other: Head): boolean => {
    const near = (other.near ??= reach(other.back, true, true))
    return one.back.every((id) => other.back.includes(id) || near.has(id))
  }
  // A shape that no hand-off arrives at is never led back to, so every head it leads to is passed over: one walk for all of them.
  const free = heads.filter((head) => head.back.length === 0).map((head) => head.station.id)
  const fromFree = free.length > 0 ? reach(free, false, false) : undefined
  /** True when another head's work comes to this one: it does not lead back to that head, or its rework turns back earlier on the line. */
  const passedOver = (head: Head): boolean => {
    if (head.back.length === 0) return false
    if (fromFree?.has(head.station.id)) return true
    const before = reach([head.station.id], true, false)
    let after: Set<StationId> | undefined
    return heads.some((other) => {
      if (other === head || !before.has(other.station.id)) return false
      after ??= reach([head.station.id], false, false)
      return !after.has(other.station.id) || (within(head, other) && !within(other, head))
    })
  }
  return heads.find((head) => !passedOver(head))?.station ?? could[0]
}

interface Placed {
  /** Where work goes in: the sources in reading order, else the shape that takes the work first (`firstFree`). */
  entries: StationId[]
  /** The sources among them. */
  sources: StationId[]
  takesPart: boolean
  first: StationId | null
}

/** The whole document as a factory. `root`: run one inner diagram alone, as if it were the main one. */
export function readFactory(doc: ArchDocument, opts?: { root?: ID | null }): FactoryGraph {
  const flat = flattenToRoot(doc)
  const diagrams = subDiagramsOf(flat)
  const rootId = opts?.root ?? null
  const main: DiagramContent | undefined = rootId === null ? flat : diagramIn(diagrams, rootId)
  // Counted before anything is placed, where its diagrams inside can bring it there: a drawing that comes to more than a run takes is read as its page alone (bound.ts).
  const count = mayPlaceTooMuch(flat, opts) ? countPlaced(flat, opts) : null
  const tooMuch = count && count.placed > ENGINE_LIMITS.placed ? count.most : null

  const stations = new Map<StationId, Building>()
  const links = new Map<LinkId, Link>()
  const zones = new Map<StationId, StationId[]>()
  const noWayIn: StationId[] = []
  const deadCalls: Array<{ link: Link; to: Station }> = []
  const nowhere: StationId[] = []
  const rank = new Map<StationId, number>()
  /** The ends that say a shape inside which does not hold (I17): read as if nothing were said, and said so. */
  const unsaid: InsideFault[] = []

  const place = (content: DiagramContent, diagram: ID | null, parent: StationId | null, path: ReadonlyArray<ID | null>): Placed => {
    const prefix = parent === null ? '' : `${parent}/`
    const nodes = Object.values(content.nodes)
    const hasZones = nodes.some((node) => node.kind === 'zone')
    for (const node of nodes) {
      const { concept: conceptId } = runsFrom(node)
      const concept = conceptById(conceptId)
      const station: Building = {
        ...resolveNodeFactory(content, node),
        id: prefix + node.id,
        nodeId: node.id,
        diagram,
        parent,
        label: labelOf(node),
        flows: [],
        calls: [],
        uses: [],
        zone: null,
      }
      if (conceptId) station.concept = conceptId
      if (concept) station.family = concept.group
      if (readyWhenUsed(node)) station.readyWhenUsed = true
      stations.set(station.id, station)
    }
    if (hasZones) {
      for (const node of nodes) {
        const zone = zoneOfNode(content, node)
        if (!zone) continue
        const station = stations.get(prefix + node.id) as Building
        station.zone = prefix + zone.id
        const members = zones.get(station.zone)
        if (members) members.push(station.id)
        else zones.set(station.zone, [station.id])
      }
    }

    /** The hand-offs that arrive at each shape of this diagram, and the shapes a call or a use arrives at. */
    const into = new Map<StationId, Link[]>()
    const asked = new Set<StationId>()
    /** The connectors of this diagram that carry something and say, on an end, a shape inside the shape at that end (I9). */
    const said: Array<{ ends: { source: unknown; target: unknown }; link: Link }> = []
    /** The shapes of this diagram whose diagram inside was placed. */
    const opened = new Set<StationId>()
    for (const edge of Object.values(content.edges)) {
      const fromNode = shapeIn(content.nodes, edge.source.nodeId)
      const toNode = shapeIn(content.nodes, edge.target.nodeId)
      if (!fromNode || !toNode) continue
      const from = stations.get(prefix + fromNode.id) as Building
      const to = stations.get(prefix + toNode.id) as Building
      const link: Link = {
        ...resolveEdgeFactory(content, edge),
        id: prefix + edge.id,
        edgeId: edge.id,
        diagram,
        from: from.id,
        to: to.id,
        label: oneLine(edge.label),
      }
      // Nothing travels to or from a shape that takes no part, whatever the connector says.
      if (link.role !== 'link' && (from.role === 'none' || to.role === 'none')) {
        if (link.role === 'call' && from.role !== 'none') deadCalls.push({ link, to })
        link.role = 'link'
      }
      // A call whose connector does not say what it carries has the usual kind for what is called (R9).
      if (link.role === 'call' && link.carries === '') link.carries = callKind(content, toNode)
      links.set(link.id, link)
      // A relation says nothing to a run, whatever its ends say: the document keeps it for Unwrap (I9).
      if (link.role !== 'link' && (edge.source.inside !== undefined || edge.target.inside !== undefined)) {
        said.push({ ends: { source: edge.source.inside, target: edge.target.inside }, link })
      }
      if (link.role === 'flow') {
        from.flows.push(link.id)
        const there = into.get(to.id)
        if (there) there.push(link)
        else into.set(to.id, [link])
      } else if (link.role === 'call') {
        from.calls.push(link.id)
        asked.add(to.id)
      } else if (link.role === 'uses') {
        from.uses.push(link.id)
        asked.add(to.id)
      }
    }

    // Diagrams inside: every doorway gets a copy of its own, at most `depth` levels down, never one it is already in.
    for (const node of nodes) {
      const target = diagramIn(diagrams, node.explodesTo)
      const station = stations.get(prefix + node.id) as Building
      if (!opensInside(station.role, target, path)) continue
      const inside = place(target, target.id, station.id, [...path, target.id])
      opened.add(station.id)
      if (!inside.takesPart) continue
      if (inside.entries.length > 0) station.inner = { entries: inside.entries }
      else noWayIn.push(station.id)
    }

    // I9: what an end says of a shape inside, read now that the diagrams inside are placed. A way said is good
    // when the shape at that end opens a diagram that was placed and that diagram has a shape of that id that
    // takes part: the connector then keeps `from` and `to` and gains where it goes in or comes out, and the shape
    // inside lists it among its outer connectors. One that is not good is read as if nothing were said (I17).
    if (said.length > 0) {
      const outers = new Map<StationId, { flows: LinkId[]; calls: LinkId[]; uses: LinkId[] }>()
      /** The shapes inside each doorway that a hand-off or a call goes in at, in document order. */
      const named = new Map<StationId, StationId[]>()
      for (const { ends, link } of said) {
        for (const end of ['target', 'source'] as const) {
          const wanted = ends[end]
          if (typeof wanted !== 'string') continue
          const door = stations.get(end === 'target' ? link.to : link.from) as Building
          const opens = content.nodes[door.nodeId]?.explodesTo
          if (!diagramIn(diagrams, opens)) {
            unsaid.push({ link, end, door, why: 'noDiagram' })
            continue
          }
          // Too deep, or a diagram the shape is already in: the connector reads as it does today at such a shape.
          if (!opened.has(door.id)) continue
          const shape = stations.get(`${door.id}/${wanted}`)
          if (!shape || shape.role === 'none') {
            unsaid.push(shape ? { link, end, door, why: 'noPart', shape } : { link, end, door, why: 'gone' })
            continue
          }
          if (end === 'target') {
            link.toInside = shape.id
            if (link.role === 'uses') continue
            const list = named.get(door.id)
            if (!list) named.set(door.id, [shape.id])
            else if (!list.includes(shape.id)) list.push(shape.id)
          } else {
            link.fromInside = shape.id
            let outer = outers.get(shape.id)
            if (!outer) {
              outer = { flows: [], calls: [], uses: [] }
              outers.set(shape.id, outer)
              shape.outer = outer
            }
            ;(link.role === 'flow' ? outer.flows : link.role === 'call' ? outer.calls : outer.uses).push(link.id)
          }
        }
      }
      // An inside with no way in of its own that a good way in leads into: its ways in are the named ones, so
      // that no reader of `inner` meets an empty list, and "No way inside" is not said of it (I18 a).
      for (const [id, entries] of named) {
        const door = stations.get(id) as Building
        if (door.inner !== undefined) continue
        door.inner = { entries }
        const listed = noWayIn.indexOf(id)
        if (listed >= 0) noWayIn.splice(listed, 1)
      }
    }

    const ordered = inReadingOrder(content).map((node) => stations.get(prefix + node.id) as Building)
    ordered.forEach((station, index) => rank.set(station.id, index))
    const taking = ordered.filter((station) => station.role !== 'none')
    // 3.2, a: a shape that starts work by default and that no hand-off leaves sends nothing. It is no way in and
    // never stands in for one; what somebody made a source stays one.
    const able = taking.filter((station) => {
      if (station.role !== 'source' || station.flows.length > 0 || roleIsStored(content.nodes[station.nodeId])) return true
      nowhere.push(station.id)
      return false
    })
    const sources = able.filter((station) => station.role === 'source').map((station) => station.id)
    const open = sources.length > 0 ? undefined : firstFree(able, into, asked, stations, links)
    return {
      sources,
      entries: sources.length > 0 ? sources : open ? [open.id] : [],
      // A diagram whose only shapes that take part start work that goes nowhere has nothing for work to do.
      takesPart: able.length > 0,
      first: taking.length > 0 ? taking[0].id : null,
    }
  }

  let entries: StationId[] = []
  let standIn: StationId | null = null
  let first: StationId | null = null
  if (main) {
    // The page alone: every shape then reads as one that stands too deep to open its diagram.
    const placed = place(main, rootId, null, tooMuch ? new Array<null>(ENGINE_LIMITS.depth + 1).fill(null) : [rootId])
    first = placed.first
    entries = placed.sources
    if (entries.length === 0 && placed.entries.length > 0) {
      // No source at all: the shape that takes the work first (`firstFree`) stands in as one. A run knows it by
      // two things, which go together: it is the one entry, and `noSource` is said of it.
      standIn = placed.entries[0]
      const station = stations.get(standIn) as Building
      station.role = AUTO_SOURCE.role
      if (!(station.every > 0)) station.every = AUTO_SOURCE.every
      if (station.makes === '') station.makes = AUTO_SOURCE.makes
      entries = [standIn]
    }
  }

  const kinds = new Map<WorkKindId, WorkKind>()
  for (const kind of kindsOf(flat)) if (!kinds.has(kind.id)) kinds.set(kind.id, kind)
  const office = factoryOf(flat).office
  const leftOut = (most: NonNullable<typeof tooMuch>, counted: NonNullable<typeof count>, page: DiagramContent): FactoryProblem => {
    const door = shapeOfDoor(page, rootId, diagrams, most.door)
    let opening = 0
    for (const node of Object.values(page.nodes)) {
      const target = node.explodesTo ? diagrams[node.explodesTo] : undefined
      if (target?.id === most.diagram && opensInside((stations.get(node.id) as Building).role, target, [rootId])) opening++
    }
    const found = { at: nodeRefOf({ nodeId: door.id, diagram: door.diagram }), name: nameOf({ label: door.node ? shortLabel(labelOf(door.node)) : '' }), copies: most.copies, fromThePage: opening === most.copies, placed: counted.placed, cut: !!counted.cut }
    return tooMuchInside(found, ENGINE_LIMITS.placed)
  }
  // Of such a drawing nothing else is said: what the page alone would answer is not what was drawn.
  const problems = tooMuch && count && main ? [leftOut(tooMuch, count, main)] : graphProblems({ stations, links, entries, standIn, first, noWayIn, deadCalls, nowhere, rank, unsaid })
  return { stations, links, zones, kinds, entries, office, problems, basis: fingerprint(stations, links, entries, office, standIn, deadCalls) }
}

/**
 * Where work ends inside a shape, the mirror of `inner.entries`: the shapes directly inside `door` that take part,
 * that work comes to (a way in, or a shape a hand-off of the inside arrives at) and that no hand-off of the
 * inside leaves, in the order the graph holds them. A shape that is only called or used is none: work never
 * stands there. Empty where every shape hands on (a loop) and where `door` has no diagram that work travels.
 */
export function innerEnds(graph: FactoryGraph, door: StationId): StationId[] {
  const inside = [...graph.stations.values()].filter((station) => station.parent === door && station.role !== 'none')
  const reached = new Set<StationId>(graph.stations.get(door)?.inner?.entries)
  for (const station of inside) {
    for (const flow of station.flows) {
      const to = graph.links.get(flow)?.to
      if (to !== undefined) reached.add(to)
    }
  }
  return inside.filter((station) => station.flows.length === 0 && reached.has(station.id)).map((station) => station.id)
}

/* ---------------------------------------------------------------- fingerprint */

function hash32(text: string, seed: number): number {
  let h = seed >>> 0
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  return h >>> 0
}

/** A short fingerprint of a text: two 32-bit hashes, as 16 hex digits. */
export function fingerprintOf(text: string): string {
  return hash32(text, 2166136261).toString(16).padStart(8, '0') + hash32(text, 0x9e3779b1).toString(16).padStart(8, '0')
}

/**
 * Everything a run depends on and nothing else (4.8): the version of the engine's rules, what every shape that
 * takes part does, what every connector that carries something is, where work starts and in which order, and
 * the office hours. A shape's concept and its diagram are in it because a scenario names shapes by them (a
 * change to "every reviewer", a start at a shape of an inner diagram). Not where shapes stand, how they look or
 * what they are called. The zones count only when something has a budget, which is all they decide.
 *
 * Two things are in it that the numbers of the shapes do not say. The shape that stands in as the start is told
 * from a shape that is a source: it works on what it starts, where a source sends it on at once,
 * so the two are two runs. And a call drawn into a shape that takes no part is told from a relation:
 * nothing travels along either, but the first is a thing that will not run (`callIntoNothing`), and what there is
 * to fix is remembered by the basis (5.5). So drawings that differ in a run, or in what the graph finds wrong
 * with them beside names and places, are not to share a basis: a test holds it on 600 variants of one drawing.
 */
function fingerprint(
  stations: ReadonlyMap<StationId, Station>,
  links: ReadonlyMap<LinkId, Link>,
  entries: readonly StationId[],
  office: FactoryGraph['office'],
  standIn: StationId | null,
  deadCalls: ReadonlyArray<{ link: Link }>,
): string {
  let budgets = false
  for (const station of stations.values()) if (station.budget > 0) budgets = true
  const shapes: unknown[] = []
  for (const s of stations.values()) {
    if (s.role === 'none' && !(s.budget > 0)) continue
    const shape: unknown[] = [
      s.id, s.role, s.by, s.workers, s.takes, s.varies, s.hours, s.holds, s.patience, s.gathers, s.joins, Object.entries(s.outcomes),
      s.sends, s.laps, s.makes, s.every, s.cost, s.costPerHour, s.tokens, s.fails, s.resumes, s.budget,
      s.inner ? s.inner.entries : 0, budgets ? s.zone : 0, s.flaws, s.catches, s.concept ?? 0, s.diagram ?? 0,
    ]
    if (s.id === standIn) shape.push('standsIn')
    shapes.push(shape)
  }
  const connectors: unknown[] = []
  for (const l of links.values()) {
    if (l.role === 'link') continue
    const connector: unknown[] = [l.id, l.role, l.carries, l.on, l.share, l.times, l.parks, l.from, l.to, l.only]
    // I8: a connector's row grows only where an end says a shape inside, so every drawing with nothing said keeps its basis.
    if (l.toInside !== undefined) connector.push(['in', l.toInside])
    if (l.fromInside !== undefined) connector.push(['out', l.fromInside])
    connectors.push(connector)
  }
  for (const { link } of deadCalls) connectors.push([link.id, 'callIntoNothing', link.from, link.to])
  return `f1-${fingerprintOf(JSON.stringify([ENGINE_VERSION, shapes, connectors, entries, [office.from, office.to, office.weekends]]))}`
}

/* ------------------------------------------------------- ways in and out (I9) */

/**
 * The three readings every reader asks from now on: `comesFrom(link)` (the shape that hands work on along a
 * connector, makes its call or takes its unit), `goesTo(link)` (the shape it leads to; for a use, the lender) and
 * `usesOf(graph, station)` (what a shape uses, as a run reads it). They are written beside `outOf` in
 * `problems.ts`, which imports nothing of the engine, so that the measures ask the same three.
 */
export { comesFrom, goesTo, usesOf } from './problems'

/** The same reading for hand-offs and calls (I11, I13): `outOf(graph.links, station, 'flows')`. */
export { outOf }

/* ------------------------------------------------------------------ scenarios */

/**
 * What is wrong with a scenario on this graph: a start, a change (the scenario's own or a what-if's) or an
 * expectation that names a shape or a connector that is not there (`namesNothing`), a start at a shape that
 * takes no part, a step that cannot happen. Each at the level its code has (`PROBLEM_LEVELS`). Nothing is said on
 * a graph whose diagrams inside were left out (`insideLeftOut`): a story may name what is inside them.
 */
export function checkScenario(graph: FactoryGraph, scenario: Scenario): FactoryProblem[] {
  if (insideLeftOut(graph)) return []
  const list = problemList()
  const at = scenarioRef(scenario.id)
  const stationAt = (node: ID, diagram: ID | undefined): Station | undefined => {
    for (const station of graph.stations.values()) {
      if (station.nodeId === node && station.diagram === (diagram ?? null)) return station
    }
    return undefined
  }
  const linksAt = (edge: ID, diagram: ID | undefined): Link[] => {
    const out: Link[] = []
    for (const link of graph.links.values()) if (link.edgeId === edge && link.diagram === (diagram ?? null)) out.push(link)
    return out
  }
  for (const start of scenario.starts ?? []) {
    const station = start.at ? stationAt(start.at.node, start.at.diagram) : undefined
    if (!station) {
      list.add('namesNothing', at, 'This scenario starts work at a shape that is not in the diagram any more: choose where the work starts.')
    } else if (station.role === 'none') {
      list.add('noSource', at, `This scenario starts work at ${nameOf(station)}, which takes no part in a run: choose a shape that does.`)
    }
  }
  /** `of`: whose changes they are, as the sentence names it. */
  const changesNameSomething = (changes: readonly ScenarioChange[] | undefined, of: string): void => {
    ;(changes ?? []).forEach((change, index) => {
      const target = change?.target
      if (!target) return
      const name = `Change ${index + 1} of ${of}`
      if ('edge' in target) {
        if (linksAt(target.edge, target.diagram).length === 0) list.add('namesNothing', at, `${name} is to a connector that is not in the diagram any more: choose its connector again, or take the change out.`)
      } else if ('node' in target) {
        if (!stationAt(target.node, target.diagram)) list.add('namesNothing', at, `${name} is to a shape that is not in the diagram any more: choose its shape again, or take the change out.`)
      } else {
        let found = false
        for (const station of graph.stations.values()) if (station.concept !== undefined && station.concept === target.concept) found = true
        if (!found) list.add('namesNothing', at, `${name} is to every shape of a concept the diagram has none of: choose a shape, or take the change out.`)
      }
    })
  }
  changesNameSomething(scenario.changes, 'this scenario')
  ;(scenario.whatIfs ?? []).forEach((whatIf, index) => {
    const name = typeof whatIf?.name === 'string' ? oneLine(whatIf.name) : ''
    changesNameSomething(whatIf?.changes, name ? `the what-if "${name}"` : `what-if ${index + 1} of this scenario`)
  })
  ;(scenario.expects ?? []).forEach((check, index) => {
    if (!check.at || stationAt(check.at.node, check.at.diagram)) return
    list.add('namesNothing', at, `Expectation ${index + 1} of this scenario is about a shape that is not in the diagram any more: choose its shape again, or take the expectation out.`)
  })

  const steps = scenario.steps ?? []
  if (steps.length === 0) return list.all
  const broken = new Set<ID>()
  steps.forEach((step, index) => {
    for (const hop of step.hops ?? []) {
      const found = linksAt(hop.edge, hop.diagram)
      if (found.length === 0) {
        broken.add(step.id)
        list.add('stepWithoutConnector', scenarioRef(scenario.id, step.id), `${stepName(index)} names a connector that is not in the diagram: choose its connector again.`)
      } else if (found[0].role === 'link' || found[0].role === 'uses') {
        broken.add(step.id)
        const out = [found[0].from, found[0].to].map((end) => graph.stations.get(end)).find((end) => end?.role === 'none')
        list.add(
          'stepWithoutConnector',
          scenarioRef(scenario.id, step.id),
          out
            ? `${stepName(index)} goes along a connector of ${nameOf(out)}, which takes no part in a run, so nothing travels along it: let ${nameOf(out)} take part, or choose another connector.`
            : `${stepName(index)} names a connector that nothing travels along (${found[0].role === 'uses' ? 'it says what is used' : 'a relation'}): choose a hand-off or a call.`,
        )
      }
    }
  })
  /** What to light with a step that cannot happen: its connectors, and the shape it would start at. */
  const involvesOf = (step: ScenarioStep, where: Station | undefined): { nodes: ID[]; edges: ID[] } => {
    const edges: ID[] = []
    for (const hop of step.hops ?? []) if (!edges.includes(hop.edge)) edges.push(hop.edge)
    let start = where
    if (!start) {
      const hop = (step.hops ?? [])[0]
      const link = hop ? linksAt(hop.edge, hop.diagram)[0] : undefined
      start = link ? graph.stations.get(hop.back ? link.to : link.from) : undefined
    }
    return { nodes: start ? [start.nodeId] : [], edges }
  }
  // The surest way to know which steps can happen is to tell the story: one piece of work, no chance.
  const told = tellStory(graph, scenario)
  steps.forEach((step, index) => {
    if ((step.hops ?? []).length === 0 || broken.has(step.id) || told.happened.has(step.id)) return
    const where = told.skipped.get(step.id)
    const station = where === undefined || where === null ? undefined : graph.stations.get(where)
    list.add(
      'stepCannotHappen',
      scenarioRef(scenario.id, step.id),
      station
        ? `${stepName(index)} cannot happen: it starts at ${nameOf(station)}, which the work has not reached at that point of the story. Move the step, add the step that brings the work there, or start the work again there.`
        : `${stepName(index)} cannot happen: the story ends before it. Move the step, or add the step that brings the work there.`,
      { involves: involvesOf(step, station) },
    )
  })
  return list.all
}
