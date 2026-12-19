import type { ConceptGroup } from '../../model/defaults'
import type {
  EdgeFactory,
  EdgeRef,
  FactoryDoc,
  FactoryRun,
  ID,
  LinkRole,
  MeasureId,
  NodeFactory,
  NodeRef,
  RunItem,
  RunSpan,
  RunTotals,
  ScenarioChange,
  ScenarioStart,
  Seconds,
  StationId,
  LinkId,
  StationTotals,
  StepHop,
  TimeSplit,
  WorkKind,
  WorkKindId,
} from '../../model/types'

/**
 * The public types of the AI factory engine (docs/design/ai-factory-core.md, section 3.2, and its one revision,
 * docs/design/ai-factory-spec.md, section 4.2): what the playback, the stage, the four views and the automation
 * side code against. A contract: it changes only through the lead. The functions that speak these types live
 * in the files beside this one and are exported by index.ts.
 */

/** Goes up whenever a rule changes what a run comes to. Part of `FactoryGraph.basis`. */
export const ENGINE_VERSION = 2

/** What can be wrong with a factory or a scenario. Each has a sentence in problems.ts. */
export type ProblemCode =
  | 'noSource' // nothing starts work
  | 'unreached' // no work can get to this shape
  | 'badEndsHere' // a bad outcome of this shape has no way on: the work would end here, failed
  | 'outcomeNeverGiven' // a connector asks for an outcome its shape never gives
  | 'loopWithoutLimit' // work can come back here for ever: give the shape a number of laps
  | 'joinWithoutSplit'
  | 'callIntoNothing'
  | 'usesWithoutUnits' // what is used has no limit, so it is never short
  | 'stepCannotHappen' // the step starts at a shape the work has not reached
  | 'stepWithoutConnector'
  | 'innerWithoutEntry'
  | 'namesNothing' // a start, a change or an expectation of a scenario names a shape or connector that is not there
  | 'sourceGoesNowhere' // a source by default that no hand-off leaves: it sends nothing
  | 'insideNamesNothing' // an end of a connector says a shape inside that is not there or takes no part: read as if nothing were said
  | 'tooMuchInside' // the diagrams inside shapes come to more than a run takes (`EngineLimits.placed`): the page alone is read, and nothing is run

/** The sizes a run may not outgrow (`ENGINE_LIMITS` in simulate.ts has the values). */
export interface EngineLimits {
  items: number
  spans: number
  events: number
  /** How many pieces of work and calls may be under way at one moment: what bounds a run whose work piles up, which is few spans a piece. */
  alive: number
  /** How many pieces of work a run may hold in all to gather a batch or to wait for their other parts. */
  held: number
  /** How many diagrams deep work may go. */
  depth: number
  /** How many shapes and connectors a drawing may come to as a factory, every copy of a diagram inside counted. */
  placed: number
  /** The longest a run may last, in scenario seconds. */
  seconds: number
}

export interface Station extends NodeFactory {
  id: StationId
  nodeId: ID
  /** The diagram the shape is in: null for the main one. */
  diagram: ID | null
  /** The shape whose inner diagram this station is in; null in the main diagram. */
  parent: StationId | null
  label: string
  concept?: string
  family?: ConceptGroup
  /** Its outgoing connectors by role, in document order. */
  flows: readonly LinkId[]
  calls: readonly LinkId[]
  uses: readonly LinkId[]
  /** Set when the shape has a diagram inside that work can travel: where work goes in (3.6). */
  inner?: { entries: readonly StationId[] }
  /**
   * The connectors of the diagram outside that come out of this shape, in document order: each says so on the end
   * it starts from (`EdgeEnd.inside`). Absent where there is none.
   */
  outer?: { flows: readonly LinkId[]; calls: readonly LinkId[]; uses: readonly LinkId[] }
  /** The zone it stands in, if any. */
  zone: StationId | null
  /** Set for a shape that is ready the moment a visit takes a unit of it (the model's `readyWhenUsed`); any other used shape takes its `takes` to get a unit ready. */
  readyWhenUsed?: true
}

export interface Link extends EdgeFactory {
  id: LinkId
  edgeId: ID
  diagram: ID | null
  from: StationId
  to: StationId
  /** The shape inside `to` that the connector goes in at: only where its end says one that is there and takes part. */
  toInside?: StationId
  /** The shape inside `from` that the connector comes out of: only where its end says one that is there and takes part. */
  fromInside?: StationId
  label: string
}

export interface FactoryProblem {
  level: 'error' | 'warning' | 'hint'
  /**
   * One of the engine's own codes, and no other: the advice module (`src/factory/advice`), which reads a drawing
   * for what a factory usually has and this one lacks, has codes of its own on its `Finding`s (8.5), and hands
   * them to the runtime through `registerAdvice` (5.2).
   */
  code: ProblemCode
  at: NodeRef | EdgeRef | { scenario: ID; step?: ID }
  /** The engine's own plain sentence: for a log and as a fallback. People read the advice module's (8.5). */
  say: string
  /** What to light with it: a path, a loop, the group. Ids in the diagram of `at`. */
  involves?: { nodes: ID[]; edges: ID[] }
  /** The outcome it is about, where it is about one: "failed" for a bad outcome with no way on. */
  outcome?: string
}

export interface FactoryGraph {
  /** Every shape of every diagram, those that take no part included: a zone still has an id, and stations in it. */
  stations: ReadonlyMap<StationId, Station>
  links: ReadonlyMap<LinkId, Link>
  /** The stations standing in each zone, by the zone's id. */
  zones: ReadonlyMap<StationId, readonly StationId[]>
  kinds: ReadonlyMap<WorkKindId, WorkKind>
  /** Where work starts: the sources of the main diagram, in reading order (the one nearest the top left first). */
  entries: readonly StationId[]
  office: FactoryDoc['office']
  problems: readonly FactoryProblem[]
  /** Fingerprint of everything a run depends on. The same basis and scenario give the same run. */
  basis: string
}

export interface SimulateOptions {
  /** Instead of the scenario's seed. */
  seed?: number
  /** Leave the scenario's changes out: the factory as it is drawn. */
  asDrawn?: boolean
  /** The what-if to run with: its changes come after the scenario's own. Null or absent: none. */
  whatIf?: ID | null
  /** 'lead': only the scenario's lead travels. 'load' (the default): everything the scenario sends. */
  part?: 'lead' | 'load'
  /** Work sent and changes made while watching, on top of the scenario's own. */
  extra?: { starts?: ScenarioStart[]; changes?: ScenarioChange[] }
  /** 'full': every call is an item with spans of its own. 'light': a call's time, tokens and cost are added to the visit that made it. */
  detail?: 'full' | 'light'
  limits?: Partial<EngineLimits>
  /** For an asker that works the run out in slices and may not be held: how long the run may be worked on. Absent: as long as it takes. */
  workingTime?: WorkingTime
}

/** A bound on the time a run is worked on, read at the head of each slice: past it the run ends as too big and says so. */
export interface WorkingTime {
  /** The seconds the run may take. */
  most: number
  /** The seconds spent on it so far, by its asker's clock. */
  spent: () => number
}

/** The same, a piece at a time, for a run too long to work out between two frames. */
export interface Simulation {
  /** The record so far. It grows; the object stays the same. */
  readonly run: FactoryRun
  /** The scenario time up to which the record is complete. */
  readonly computedTo: Seconds
  readonly done: boolean
  /** Works on until that scenario time, or for that many events, whichever comes first. */
  advance(until: Seconds, maxEvents?: number): void
}

export type Cursor =
  /** A moment. `glide`: how much scenario time an item is still drawn on its connector after it arrived (3.5). */
  | { at: 'time'; time: Seconds; glide: Seconds }
  /** Part-way through a beat (one of `beats()`): `progress` from 0 (it begins) to 1 (everything has arrived). */
  | { at: 'beat'; beat: Beat; progress: number }

export interface MovingItem {
  item: number
  case: number
  kind: WorkKindId
  /** The connector's id in the diagram of the picture. */
  edgeId: ID
  /** 0 at the connector's start, 1 at its end, whichever way the item travels. */
  t: number
  back: boolean
  call: boolean
  count: number
  lap: number
  label?: string
  followed: boolean
}

export interface RestingItem {
  item: number
  case: number
  kind: WorkKindId
  nodeId: ID
  doing: 'waiting' | 'working' | 'held'
  /** Its place: in the line (0 next), or among those being worked on. */
  slot: number
  reason?: RunSpan['reason']
  since: Seconds
  call: boolean
  count: number
  lap: number
  followed: boolean
}

export interface StationNow {
  waiting: number
  working: number
  held: number
  /** Pieces of work somewhere in the diagram inside this shape. */
  inside: number
  /** Share of its workers that are busy, 0 to 1; 0 when it has no limit. */
  load: number
  /** idle; busy; full: every worker taken and a line; closed: outside its hours, or closed by a change; stopped: its zone is over budget. */
  state: 'idle' | 'busy' | 'full' | 'closed' | 'stopped'
  /** How long the first in line has waited. */
  oldest: Seconds
  finished: number
  /** The visit that ended here last: its outcome and when. */
  last: { outcome: string; time: Seconds } | null
  /** When something last arrived here or left. */
  stirred: Seconds | null
}

export interface LinkNow {
  carrying: number
  /** How many have travelled it so far. */
  passed: number
  /** A uses connector: units held through it now. */
  holding: number
  stirred: Seconds | null
}

/** The picture of one diagram at a playhead. */
export interface RunFrame {
  time: Seconds
  moving: readonly MovingItem[]
  /** At most 12 for each shape, the first in line first; the counts in `stations` have the rest. */
  resting: readonly RestingItem[]
  /** By node id, for every shape of the diagram that takes part. */
  stations: ReadonlyMap<ID, StationNow>
  /** By edge id. */
  links: ReadonlyMap<ID, LinkNow>
  /** So far, for the whole run. */
  counts: { started: number; done: number; failed: number; dropped: number; inside: number; cost: number; tokens: number }
}

/** One connector that leads on from where the told work is. `waysOn` and `toldAt` (ways.ts) speak it. */
export interface WayOn {
  hop: StepHop
  to: NodeRef
  role: LinkRole
  /** The outcome the connector asks for; '' for none. */
  on: string
  /** next: out of the shape the work is at. nested: out of a shape the last step called. pickUp: out of a waiting place that holds a call. newWork: out of a source no told work is at. */
  kind: 'next' | 'nested' | 'pickUp' | 'newWork'
  /** As listed: "Pull request", "Coding agent, on failed", "LLM gateway, a call". */
  label: string
}

/** One stop of stepping. */
export interface Beat {
  index: number
  /** The scenario step it shows, in a told scenario. */
  step?: ID
  /** The steps told in it: one; or one and the steps folded into it (4.6). */
  steps: readonly ID[]
  title: string
  say: string
  /** It lasts from `start` until the next beat begins. */
  start: Seconds
  end: Seconds
  /** The diagram to have on the stage for it: '' the main one, else the station whose diagram it is in. */
  scope: StationId
  /** What to light: the shapes and connectors it touches, by id in that diagram, then those its steps light beside the work. */
  nodes: readonly ID[]
  edges: readonly ID[]
  /**
   * What its steps name under `lights` in that diagram and the work does not touch (`ScenarioStep.lights`): the
   * last of `nodes` and of `edges`. `ends`: the shapes at the two ends of each of those connectors, which the
   * connector does not light: a camera keeps them in the picture. Absent where the lights of its steps add nothing.
   */
  lights?: { nodes: readonly ID[]; edges: readonly ID[]; ends: readonly (readonly [ID, ID])[] }
  /** The move spans that are seen moving in it. */
  moves: readonly number[]
}

/** One piece of work, from entering to its end. */
export interface CaseSummary {
  case: number
  /** Its place in the order of entering, from 1: "Pull request 27". */
  number: number
  /** Its label when it has one (a start's `label` names the first piece of work of that start, 3.1); else the name of the kind it ended as, and its number. */
  name: string
  /** True for the scenario's lead (2.3): one piece of work in a run, none in a tour. `follow: 'lead'` and "the lead when none is followed" mean this one. */
  lead: boolean
  /** What it entered as and where; what it ended as. */
  kind: WorkKindId
  endedAs: WorkKindId
  source: StationId
  born: Seconds
  /** Null while it is open. */
  ended: Seconds | null
  /** Work that was merged counts by what became of the piece of work it joined. */
  fate: 'done' | 'failed' | 'dropped' | 'open'
  /** Where it ended, or where it is. */
  at: StationId
  outcome: string
  time: TimeSplit
  cost: number
  tokens: number
  touches: number
  laps: number
  flawed: boolean
}

export interface RunReader {
  /**
   * The picture of one diagram. `scope`: '' the main one (the default), else the station whose inner diagram is
   * on the stage. `follow`: the piece of work whose items are marked `followed`.
   */
  frameAt(cursor: Cursor, opts?: { scope?: StationId; follow?: number }): RunFrame
  /**
   * The stops. Without a case: the steps of a told scenario, else the hops of the first piece of work.
   * With a case: its hops. `calls`: 'each' gives every call a beat, 'grouped' shows a visit's calls in the beat of the hop that led to it.
   */
  beats(opts?: { case?: number; calls?: 'each' | 'grouped' }): readonly Beat[]
  /** The beat a moment falls in; -1 before the first. */
  beatAt(time: Seconds, opts?: { case?: number }): number
  /** The nearest moment worth stopping at after (1) or before (-1) a time: a hop, an outcome, a mark. Null at the ends. */
  nextStop(time: Seconds, direction: 1 | -1, caseId?: number): Seconds | null
  /** One piece of work from start to end: its items and their spans, in order. */
  caseOf(caseId: number): { items: readonly RunItem[]; spans: readonly RunSpan[] }
  /** The items at a shape or on a connector at a moment. */
  itemsAt(where: StationId | LinkId, time: Seconds): readonly RunItem[]
  /** A measure over the run in equal slices: how many waited at a shape, how many it finished, what was spent. */
  series(measure: 'waiting' | 'working' | 'finished' | 'cost' | 'inside', at: StationId | null, slices: number): number[]
  /** The totals up to a moment (the whole run when absent). */
  totals(until?: Seconds): RunTotals
  station(id: StationId, until?: Seconds): StationTotals
  /** Every piece of work, in order of entering. Worked out once for the run. */
  cases(): readonly CaseSummary[]
}

export interface MeasureInfo {
  id: MeasureId
  /** "Lead time", "Cost for each one done". */
  name: string
  unit: 'count' | 'time' | 'money' | 'tokens' | 'share'
  better: 'more' | 'less'
}
