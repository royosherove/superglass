import type { ID, ScenarioStep, StationId } from '../../model/types'
import { copiesOf, hopsIn, startOf, travels } from './toldSteps'
import type { FactoryGraph, Link, Station } from './types'

/**
 * The told path of a scenario (docs/design/ai-factory-core.md, section 3.4, as revised by
 * docs/design/ai-factory-spec.md, 4.6): the steps are forced choices along the diagram's own connectors, taken in
 * order by the lead piece of work, its parts and the calls its steps name. This file keeps the place in the story
 * and answers one question for the engine: what does told work at this shape do next?
 */

/** One hop of a step as the engine travels it. */
export interface ToldHop {
  link: Link
  /** The shape the work arrives at: the connector's end, or its start when the hop goes against the arrow. */
  to: StationId
  back: boolean
  label?: string
}

/** What told work leaves a shape by: the hops of a step, the end of its journey, a wait for its turn, or (a call) the ordinary rules. */
export type ToldFlows = { step: ScenarioStep; hops: ToldHop[] } | 'end' | 'wait' | 'free'
/**
 * The call a told visit makes next as the story's own: one a step names, none (the visit goes on with the calls
 * no step names and to its end), or a wait for its turn. T3 as the specification's 4.6 has it: a told visit makes
 * every call its connectors ask for, in the order any visit makes them; the story says which of them have a step
 * of their own, and those are made in the order of the steps (`named`).
 */
export type ToldCall = { step: ScenarioStep; hop: ToldHop } | 'none' | 'wait'

export interface StoryHost {
  /** Starts a new piece of told work at a shape of the main diagram, now: a source sends it on at once (T5), any other shape works on it first. */
  send(source: Station): void
  /** A step was passed over because it cannot happen; `at`: the shape it would have started at. */
  skipped(step: ScenarioStep, index: number, at: StationId | null): void
  /** Runs something at this same moment, once what is happening now is over. */
  soon(run: () => void): void
  /** How many pieces of told work are at this shape with a diagram inside and have not gone in yet. */
  comingIn(door: StationId): number
}

export interface Story {
  /** True when the scenario tells a path. */
  readonly told: boolean
  /** The shape the first hop of the story starts at: where the lead enters when the scenario does not say. */
  readonly opening: StationId | null
  /** The steps of which at least one hop was travelled. */
  readonly happened: Set<ID>
  /** What waits for the story to move on. */
  readonly waiters: Array<() => void>
  /** Told work is at a shape, or has left it. */
  arrive(at: StationId): void
  leave(at: StationId): void
  /**
   * What told work that leaves a shape does next, and which call a told visit makes next.
   * `waits`: the shapes whose told work cannot go on before this visit is over: the shapes with a diagram inside
   * that the work is in and, for a call, the shapes its askers are at. `serves`: the visit is a call's.
   */
  flows(at: Station, isCall: boolean, waits?: readonly StationId[], serves?: boolean): ToldFlows
  call(at: Station, waits?: readonly StationId[], serves?: boolean): ToldCall
  /**
   * The connectors of the calls out of a shape that the steps still to come name for the visit that asks: as far
   * as its next hand-off, or a step of whoever waits for it (what comes after that is for a later visit). The
   * first call along each of them waits for its step (T3); every other call of the visit keeps its place.
   */
  named(at: Station, waits?: readonly StationId[]): readonly Link[]
  /**
   * The hop by which the steps still to come take told work on from a shape, asked without moving the story on:
   * the hand-off of the first step that leaves the shape, or the call when that step names a call of the visit;
   * null when no step leaves it (the story ends there for this work), or when a step of whoever waits for the
   * visit comes first. R19 asks it at the door of a shape the work comes to once too often.
   */
  onward(at: Station, waits?: readonly StationId[]): ToldHop | null
  /**
   * T7: true when the step the story is at travels a connector of the diagram inside this shape, or of a diagram
   * further in. Then the work that goes in is told inside (I5); else the inside runs by itself. It goes by the
   * step the story is at, not by any step still to come: several shapes can share one inner diagram, and a story
   * that goes inside the fourth is not told inside the first.
   * I16 a: and true when that step travels a connector of the diagram outside that the work takes at `entry`, the
   * shape inside it goes in at: one that says it comes out of that shape (told against the arrow: that it goes in
   * there). A step along a connector that comes out of another shape of the inside is taken at the door (I16 b),
   * once the inside has run by itself.
   */
  goesInto(door: Station, entry?: StationId): boolean
  /** The hops of a step were travelled. */
  take(step: ScenarioStep, hops: number): void
  /** Nothing can move any more: passes over the step the story is stuck at. False when nothing waits for it. */
  unstick(): boolean
}

const NOBODY: readonly StationId[] = []

/** Steps of a story by their place in it, in the order of the story. `mark`: every one before it was travelled in full or passed over. */
interface Kept<Entry extends { index: number }> {
  list: Entry[]
  mark: number
}

/** True at a shape where a step can start the work again (`ScenarioStep.startsAgain`): one of the main diagram that takes part in a run. */
export const mayStartAgain = (station: Station): boolean => station.parent === null && station.role !== 'none'

/** True for a step that starts the work again: it says so and travels one connector. A step of several hops starts none, whatever it says. */
const startsAgain = (step: ScenarioStep): boolean => step.startsAgain === true && hopsIn(step).length === 1

export function createStory(graph: FactoryGraph, steps: readonly ScenarioStep[], host: StoryHost): Story {
  const taken = steps.map(() => 0)
  const place = new Map<ScenarioStep, number>()
  steps.forEach((step, index) => place.set(step, index))
  const present = new Map<StationId, number>()
  const happened = new Set<ID>()
  const waiters: Array<() => void> = []
  let at = 0
  let waking = false

  /** True when some connector says a shape inside (`Link.toInside`, `fromInside`): only then is anything below asked of one. */
  let insideSaid = false
  for (const link of graph.links.values()) if (link.toInside !== undefined || link.fromInside !== undefined) insideSaid = true

  /** The hops of a step that start at a shape, in the copy of the diagram the shape is in. */
  const hopsFrom = (step: ScenarioStep, station: Station): ToldHop[] => {
    const prefix = station.parent === null ? '' : `${station.parent}/`
    const out: ToldHop[] = []
    for (const hop of step.hops) {
      const link = graph.links.get(prefix + hop.edge)
      if (!link || !travels(link) || link.diagram !== (hop.diagram ?? null)) continue
      const back = !!hop.back && link.role === 'flow'
      if ((back ? link.to : link.from) !== station.id) continue
      const told: ToldHop = { link, to: back ? link.from : link.to, back }
      if (hop.label) told.label = hop.label
      out.push(told)
    }
    // I16 b: a step along a connector of the diagram outside that says it comes out of this shape is found here
    // too, after the shape's own (told against the arrow, one that says it goes in here: the ends the other way round).
    const door = insideSaid && station.parent !== null ? graph.stations.get(station.parent) : undefined
    if (door) {
      const outside = door.parent === null ? '' : `${door.parent}/`
      for (const hop of step.hops) {
        const link = graph.links.get(outside + hop.edge)
        if (!link || !travels(link) || link.diagram !== (hop.diagram ?? null)) continue
        const back = !!hop.back && link.role === 'flow'
        if ((back ? link.toInside : link.fromInside) !== station.id) continue
        const told: ToldHop = { link, to: back ? link.from : link.to, back }
        if (hop.label) told.label = hop.label
        out.push(told)
      }
    }
    return out
  }

  /** The shapes the hops of a step start at, in every copy. */
  const startsOf = (step: ScenarioStep): StationId[] => {
    const out: StationId[] = []
    for (const hop of step.hops) {
      for (const link of copiesOf(graph, hop)) {
        if (!travels(link)) continue
        const from = startOf(link, hop)
        if (!out.includes(from)) out.push(from)
        // I16 b: and the shape inside it that the connector comes out of, where its end says one: told work that
        // stands there takes the step there.
        const inside = hop.back && link.role === 'flow' ? link.toInside : link.fromInside
        if (inside !== undefined && !out.includes(inside)) out.push(inside)
      }
    }
    return out
  }

  const wake = (): void => {
    if (waking || waiters.length === 0) return
    waking = true
    host.soon(() => {
      waking = false
      for (const resume of waiters.splice(0)) resume()
    })
  }

  /** The step the story is at: captions and steps that were travelled in full are passed. */
  const current = (): ScenarioStep | undefined => {
    while (at < steps.length) {
      const hops = hopsIn(steps[at])
      if (hops.length > 0 && taken[at] < hops.length) return steps[at]
      at++
    }
    return undefined
  }

  const skip = (step: ScenarioStep, where: StationId | null): void => {
    const index = place.get(step) as number
    if (taken[index] === 0) host.skipped(step, index, where)
    taken[index] = Math.max(step.hops.length, 1)
    if (index === at) at++
    wake()
  }

  /**
   * The step the story is at starts at another shape. New work from a source is sent (T5), and so is new work
   * at any shape of the main diagram when a step of one hop says that the work starts again there: that shape works on
   * it first, so the asker waits for it as for work that is there. Told work that is
   * there will take it, so the asker waits; otherwise the step cannot happen and is passed over. Work that
   * waits there for its turn counts as there: it is woken whenever the story moves on, and takes the step then.
   * Work at the door of the diagram the step starts in is on its way there (I5). `held`: the only told work
   * there waits for the asker's own visit to be over (the visit that made this call, the shape this work is
   * inside), so the story goes on only when the asker ends its visit.
   */
  const elsewhere = (step: ScenarioStep, waits: readonly StationId[]): 'sent' | 'wait' | 'held' | 'skipped' => {
    const starts = startsOf(step)
    for (const id of starts) {
      const source = graph.stations.get(id)
      if (!source || source.parent !== null || (present.get(id) ?? 0) > 0) continue
      if (source.role !== 'source' && !(startsAgain(step) && mayStartAgain(source))) continue
      const index = place.get(step) as number
      const before = taken[index]
      host.send(source)
      if (taken[index] > before) return 'sent'
      // Only a step that starts the work again waits for the new work: for any other a start that works on its work first is passed over.
      if (startsAgain(step) && (present.get(id) ?? 0) > 0) return 'wait'
      skip(step, id)
      return 'skipped'
    }
    let held = false
    for (const id of starts) {
      const there = present.get(id) ?? 0
      if (there === 0) continue
      let waiting = 0
      for (const one of waits) if (one === id) waiting++
      if (there > waiting) return 'wait'
      held = true
    }
    for (const id of starts) {
      for (let door = graph.stations.get(id)?.parent ?? null; door !== null; door = graph.stations.get(door)?.parent ?? null) {
        if (host.comingIn(door) > 0) return 'wait'
      }
    }
    if (held) return 'held'
    skip(step, starts[0] ?? null)
    return 'skipped'
  }

  /** True for a step still to come: one with hops that was neither travelled in full nor passed over. */
  const toCome = (index: number): boolean => taken[index] < (steps[index].hops?.length ?? 0)

  /** The steps of a kept list that are still to come, in order. The mark moves past those at its head that are not, so no ask reads them again. */
  const comingOf = function* <Entry extends { index: number }>(kept: Kept<Entry>): Generator<Entry, void> {
    for (let i = kept.mark; i < kept.list.length; i++) {
      if (toCome(kept.list[i].index)) yield kept.list[i]
      else if (i === kept.mark) kept.mark++
    }
  }

  /** The steps that leave a shape, with the hops that leave it: kept from the first time the shape asks, from the step the story is at then. */
  const leaving = new Map<StationId, Kept<{ index: number; hops: ToldHop[] }>>()
  const leavingOf = (station: Station): Kept<{ index: number; hops: ToldHop[] }> => {
    let kept = leaving.get(station.id)
    if (!kept) {
      kept = { list: [], mark: 0 }
      for (let index = at; index < steps.length; index++) {
        const hops = toCome(index) ? hopsFrom(steps[index], station) : []
        if (hops.length > 0) kept.list.push({ index, hops })
      }
      leaving.set(station.id, kept)
    }
    return kept
  }

  /** The steps that start at each shape: kept from the first time a visit asks that somebody waits for. */
  let starting: Map<StationId, Kept<{ index: number }>> | undefined
  const startingAt = (id: StationId): Kept<{ index: number }> => {
    if (!starting) {
      starting = new Map()
      for (let index = at; index < steps.length; index++) {
        for (const from of toCome(index) ? startsOf(steps[index]) : []) {
          const kept = starting.get(from)
          if (kept) kept.list.push({ index })
          else starting.set(from, { list: [{ index }], mark: 0 })
        }
      }
    }
    return starting.get(id) ?? { list: [], mark: 0 }
  }

  /**
   * The steps still to come that leave a shape, in the order of the story: the hops of each that leave it. It
   * ends at a step that starts at a shape whose told work waits for the visit that asks, where that step comes
   * first and does not itself leave the shape: the story cannot get past that step while the visit lasts, so what
   * comes after it is for a later visit (T3: the same chain of calls told twice). The drawing and the steps do not
   * change once a story is made, so the two lists are made once; what was travelled is asked of `taken` at each
   * ask, so a step travelled in part is still to come.
   */
  const ahead = function* (station: Station, waits: readonly StationId[]): Generator<ToldHop[], void> {
    const theirs = waits.map((id) => comingOf(startingAt(id)))
    const next = theirs.map((coming) => coming.next())
    for (const mine of comingOf(leavingOf(station))) {
      if (next.some((one) => !one.done && one.value.index < mine.index)) return
      yield mine.hops
      next.forEach((one, w) => {
        if (!one.done && one.value.index === mine.index) next[w] = theirs[w].next()
      })
    }
  }

  /** The role of the first hop from a shape in the steps still to come; null when there is none for this visit. */
  const laterFrom = (station: Station, waits: readonly StationId[]): 'flow' | 'call' | null => {
    const hops = ahead(station, waits).next().value
    if (!hops) return null
    return hops.some((hop) => hop.link.role === 'call') ? 'call' : 'flow'
  }

  let opening: StationId | null = null
  for (const step of steps) {
    const starts = hopsIn(step).length > 0 ? startsOf(step) : []
    if (starts.length === 0) continue
    opening = starts[0]
    break
  }

  return {
    told: steps.some((step) => hopsIn(step).length > 0),
    opening,
    happened,
    waiters,
    arrive(id) {
      present.set(id, (present.get(id) ?? 0) + 1)
    },
    leave(id) {
      const n = (present.get(id) ?? 0) - 1
      if (n > 0) present.set(id, n)
      else present.delete(id)
      wake()
    },
    flows(station, isCall, waits = NOBODY, serves = false) {
      for (let guard = 0; guard <= steps.length * 2; guard++) {
        const step = current()
        if (!step) return isCall ? 'free' : 'end'
        const mine = hopsFrom(step, station)
        const flows = mine.filter((hop) => hop.link.role === 'flow')
        if (flows.length > 0) return { step, hops: flows }
        if (mine.length > 0) {
          // A call from here, when this visit is already past its calls.
          skip(step, station.id)
          continue
        }
        if (isCall) return 'free'
        // A call's visit with nothing more to do in the story leaves the story to whoever asked (T3).
        if (serves && laterFrom(station, waits) === null) return 'end'
        const how = elsewhere(step, waits)
        if (how === 'wait') return laterFrom(station, waits) === 'flow' ? 'wait' : 'end'
        if (how === 'held') return 'end'
      }
      return isCall ? 'free' : 'end'
    },
    call(station, waits = NOBODY, serves = false) {
      for (let guard = 0; guard <= steps.length * 2; guard++) {
        const step = current()
        if (!step) return 'none'
        const mine = hopsFrom(step, station)
        const hop = mine.find((one) => one.link.role === 'call')
        if (hop) return { step, hop }
        if (mine.length > 0) return 'none'
        // A call's visit with no later call of its own does not move the story on: the answer goes back first,
        // in the step of the call (T3), and whoever asked takes the next step.
        if (serves && laterFrom(station, waits) === null) return 'none'
        const how = elsewhere(step, waits)
        if (how === 'wait') return laterFrom(station, waits) === 'call' ? 'wait' : 'none'
        if (how === 'held') return 'none'
      }
      return 'none'
    },
    named(station, waits = NOBODY) {
      const out: Link[] = []
      for (const hops of ahead(station, waits)) {
        if (hops.some((hop) => hop.link.role === 'flow')) break
        for (const hop of hops) if (!out.includes(hop.link)) out.push(hop.link)
      }
      return out
    },
    onward(station, waits = NOBODY) {
      const hops = ahead(station, waits).next().value
      return hops ? (hops.find((hop) => hop.link.role === 'flow') ?? hops[0]) : null
    },
    goesInto(door, entry) {
      const step = current()
      if (!step) return false
      const prefix = `${door.id}/`
      for (const hop of step.hops) {
        for (const link of copiesOf(graph, hop)) {
          if (!travels(link)) continue
          if (link.id.startsWith(prefix)) return true
          // I16 a: or a connector of the diagram outside that starts at the shape the work goes in at.
          if (entry !== undefined && (hop.back && link.role === 'flow' ? link.toInside : link.fromInside) === entry) return true
        }
      }
      return false
    },
    take(step, hops) {
      const index = place.get(step) as number
      taken[index] += hops
      happened.add(step.id)
      if (index === at && taken[index] >= step.hops.length) at++
      wake()
    },
    unstick() {
      if (waiters.length === 0) return false
      const step = current()
      if (!step) {
        wake()
        return true
      }
      skip(step, startsOf(step)[0] ?? null)
      return true
    },
  }
}
