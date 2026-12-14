import type { ArchDocument, ID, Scenario, ScenarioStep, StationId } from '../../model/types'
import { checkScenario, readFactory } from '../engine/graph'
import type { FactoryGraph, Station } from '../engine/types'
import { toldAt } from '../engine/ways'
import { linkOf } from './read'
import { nameOf, sentence } from './rules'
import type { Fix } from './types'

/**
 * A step of a story that cannot happen THOUGH THE TOLD WORK STANDS WHERE IT STARTS: what is said of it, and what
 * cures it. "Step 6 starts at Controller, but the work is at Controller then." is never said: the sentence for
 * a step that starts where the work is NOT stays main's (advice.ts), and this file has the other case.
 *
 * Most often such a step is A CALL ALONE: every hop of it from that shape is a call, and the visit there makes
 * no call of its own. The cause is read from the graph where the graph shows one (the shape has a diagram
 * inside, starts work, or is a waiting place); the engine passes such a step over for other visits too (one
 * already past its calls), and then the sentence says only what is so.
 */

/** Why the shape a call starts at makes no call of its own in a run; 'unseen' where the drawing does not show why. */
type NoCall = 'inside' | 'starts' | 'waits' | 'unseen'

export interface CallAlone {
  /** The shape the call would be made from, where the told work stands. */
  from: Station
  why: NoCall
}

/** The shape a step starts at: the start of its first hop as it is told (the end, for a hop against the arrow). */
export function startOf(graph: FactoryGraph, step: ScenarioStep): Station | undefined {
  const hop = step.hops?.[0]
  const link = hop ? linkOf(graph, hop.diagram ? { edge: hop.edge, diagram: hop.diagram } : { edge: hop.edge }) : undefined
  return link ? graph.stations.get(hop?.back ? link.to : link.from) : undefined
}

/**
 * A step that is a call and nothing else from where the told work stands: the work stands at the start of the
 * step's first hop (`standsAt`: the shapes it stands at before the step), and every hop of the step from that
 * shape is a call. Null for any other step.
 */
export function callAlone(graph: FactoryGraph, step: ScenarioStep, standsAt: readonly StationId[]): CallAlone | null {
  const from = callsOnlyFrom(graph, step)
  if (!from || !standsAt.includes(from.id)) return null
  return { from, why: from.inner ? 'inside' : from.role === 'source' ? 'starts' : from.role === 'wait' ? 'waits' : 'unseen' }
}

/** The shape a step starts at, where every hop of the step from that shape is a call; else undefined. Read from the graph alone. */
export function callsOnlyFrom(graph: FactoryGraph, step: ScenarioStep): Station | undefined {
  const from = startOf(graph, step)
  if (!from) return undefined
  const fromThere = (step.hops ?? []).flatMap((hop) => {
    const link = linkOf(graph, hop.diagram ? { edge: hop.edge, diagram: hop.diagram } : { edge: hop.edge })
    return link && (hop.back ? link.to : link.from) === from.id ? [link] : []
  })
  return fromThere.length > 0 && fromThere.every((link) => link.role === 'call') ? from : undefined
}

const WHY: Record<Exclude<NoCall, 'unseen'>, string> = {
  inside: 'it has a diagram inside, and the shapes inside do its work',
  starts: 'it starts work and hands it on at once',
  waits: 'work only waits there',
}

/**
 * What is said of step `place` (0 the first) of a scenario where it is a call alone; null for any other step.
 * Where the told work stands is asked only of a step whose hops from its start are calls: that asking tells the
 * story as far as the step, and an operation that writes four hundred steps must not pay it for each.
 */
export function callAloneWords(graph: FactoryGraph, scenario: Scenario, place: number): string | null {
  const step = scenario.steps?.[place]
  if (!step || !callsOnlyFrom(graph, step)) return null
  const alone = callAlone(graph, step, toldAt(graph, scenario, place))
  if (!alone) return null
  const name = nameOf(alone.from)
  if (alone.why === 'unseen') return sentence(`Step ${place + 1} is a call from ${name} and nothing else, and the work at ${name} makes no call at that point of the story.`)
  return sentence(`Step ${place + 1} is a call from ${name} and nothing else, and ${name} makes no call of its own in a run: ${WHY[alone.why]}.`)
}

/**
 * What is said of step `place` of a scenario that cannot happen, where the told work stands at the shape the
 * step starts at: the call alone's sentence, or the plain one; null where the work stands elsewhere, or the
 * step starts nowhere.
 */
export function standsThereWords(graph: FactoryGraph, scenario: Scenario, place: number): string | null {
  const alone = callAloneWords(graph, scenario, place)
  if (alone) return alone
  const step = scenario.steps?.[place]
  const from = step ? startOf(graph, step) : undefined
  if (!from || !toldAt(graph, scenario, place).includes(from.id)) return null
  const name = nameOf(from)
  return sentence(`Step ${place + 1} cannot happen as the drawing is, though the work is at ${name} then: the work does not take that hop from ${name} at that point of the story.`)
}

/** The scenario of a draft and where one of its steps stands in it. */
export function stepIn(draft: ArchDocument, scenario: ID, step: ID): { told: Scenario; place: number } | null {
  const told = draft.factory?.scenarios?.find((one) => one.id === scenario)
  const place = told?.steps?.findIndex((one) => one.id === step) ?? -1
  return told && place >= 0 ? { told, place } : null
}

/** The call's step joined to the step beside it (`by` 1 the next, -1 the one before): its hops go with that step's, in the story's order, and it is gone. */
function join(draft: ArchDocument, scenario: ID, step: ID, by: 1 | -1): void {
  const found = stepIn(draft, scenario, step)
  const beside = found?.told.steps[found.place + by]
  if (!found || !beside) return
  const call = found.told.steps[found.place]
  beside.hops = by === 1 ? [...call.hops, ...beside.hops] : [...beside.hops, ...call.hops]
  // A step of several hops starts no work again: where the step beside said so, the joined step does not.
  delete beside.startsAgain
  const words = (by === 1 ? [call.say, beside.say] : [beside.say, call.say]).map((say) => say.trim()).filter((say) => say !== '')
  beside.say = words.join(' ')
  found.told.steps.splice(found.place, 1)
}

/** A value as an agent writes it in an operation: `{ "step": 3, "hops": ["e6", "e7"] }`. */
function sent(value: unknown): string {
  return JSON.stringify(value, null, 1)
    .replace(/\n\s*/g, ' ')
    .replace(/\[ /g, '[')
    .replace(/ \]/g, ']')
}

/** A hop of a step as an agent sends it: the connector's id, or the stored form where the hop says more (against the arrow, a diagram inside). */
function hopSent(hop: ScenarioStep['hops'][number]): unknown {
  return Object.keys(hop).length === 1 ? hop.edge : hop
}

/** A step taken away by its number (1 the first), as an agent sends it. */
export function removeStepOps(number: number): string {
  return `"removeSteps": [${number}]`
}

/**
 * The ONE line for an agent under the fixes of a call alone: each fix that says its operations, in the fixes'
 * order, as fields of `setScenario` on that scenario. Empty where no fix says any (every other finding).
 */
export function callAloneOps(fixes: readonly Fix[], scenario: ID): string {
  const said = fixes.flatMap((fix) => (fix.ops === undefined ? [] : [fix.ops]))
  if (said.length === 0) return ''
  return `As operations, each in { "op": "setScenario", "scenario": ${JSON.stringify(scenario)}, … }: ${said.join(' · ')}. Joined, the story goes on; the call itself is not drawn.`
}

/**
 * The fixes of a call alone that CLEAR its finding, each tried on a copy of the drawing first: the step made a
 * caption at its shape, the step joined to the next one, or to the one before where no next step takes it.
 * Empty for a step that is no call alone.
 */
export function callAloneFixes(doc: ArchDocument, graph: FactoryGraph, scenario: ID, step: ID): Fix[] {
  const found = stepIn(doc, scenario, step)
  const alone = found ? callAlone(graph, found.told.steps[found.place], toldAt(graph, found.told, found.place)) : null
  if (!found || !alone) return []
  const beside = (by: 1 | -1): ID | undefined => found.told.steps[found.place + by]?.id
  const at = alone.from.diagram === null ? { node: alone.from.nodeId } : { node: alone.from.nodeId, diagram: alone.from.diagram }
  const fix = (id: string, label: string, say: string, ops: string, change: (draft: ArchDocument) => void): Fix => ({
    id,
    label,
    say,
    ops,
    apply: (draft) => {
      change(draft)
      return { nodes: [], edges: [] }
    },
  })
  const number = found.place + 1
  const call = found.told.steps[found.place]
  /** The call's step joined to the one beside it, as an agent sends it: that step given the hops of both, then the call's step taken away. */
  const joinedOps = (by: 1 | -1): string => {
    const other = found.told.steps[found.place + by]
    const hops = by === 1 ? [...call.hops, ...(other?.hops ?? [])] : [...(other?.hops ?? []), ...call.hops]
    return `"setStep": ${sent({ step: number + by, hops: hops.map(hopSent), ...(other?.startsAgain ? { startsAgain: null } : {}) })} then ${removeStepOps(number)}`
  }
  // A caption says something: where the call's step had no words, the caption says the call (a step with no hop and nothing to say is no step).
  const called = call.hops.flatMap((hop) => {
    const link = linkOf(graph, hop.diagram ? { edge: hop.edge, diagram: hop.diagram } : { edge: hop.edge })
    const to = link ? graph.stations.get(hop.back ? link.from : link.to) : undefined
    return to ? [nameOf(to)] : []
  })
  const words = call.say.trim() === '' ? { say: `${nameOf(alone.from)} calls ${called.join(' and ')}.` } : {}
  const caption = fix('captionStep', `Make it a caption at ${nameOf(alone.from)}`, `Made the step a caption at ${nameOf(alone.from)}: nothing moves in it.`, `"setStep": ${sent({ step: number, hops: [], at: 'diagram' in at ? at : at.node, ...words, ...(call.startsAgain ? { startsAgain: null } : {}) })}`, (draft) => {
    const mine = stepIn(draft, scenario, step)
    if (!mine) return
    const made = { ...mine.told.steps[mine.place], hops: [], at, ...words }
    // A caption travels nothing, so it does not say that the work starts again.
    delete made.startsAgain
    mine.told.steps[mine.place] = made
  })
  const next = fix('joinNextStep', 'Join it to the next step', 'Joined the call to the next step: the story goes on; the call itself is not drawn.', joinedOps(1), (draft) => join(draft, scenario, step, 1))
  const before = fix('joinStepBefore', 'Join it to the step before', 'Joined the call to the step before: the story goes on; the call itself is not drawn.', joinedOps(-1), (draft) => join(draft, scenario, step, -1))
  /** True when the scenario, after the fix, has no step that cannot happen at this step or at the one it was joined to. */
  const clears = (one: Fix, ...steps: Array<ID | undefined>): boolean => {
    const trial = structuredClone(doc)
    one.apply(trial)
    const told = trial.factory?.scenarios?.find((each) => each.id === scenario)
    if (!told) return false
    const left = checkScenario(readFactory(trial), told).filter((problem) => 'scenario' in problem.at && problem.at.step !== undefined && steps.includes(problem.at.step))
    return left.length === 0
  }
  const joined = beside(1) !== undefined && clears(next, step, beside(1)) ? [next] : beside(-1) !== undefined && clears(before, step, beside(-1)) ? [before] : []
  return [...(clears(caption, step) ? [caption] : []), ...joined]
}
