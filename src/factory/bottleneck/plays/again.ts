import type { NodeRef, ScenarioChange, ScenarioCheck, StationId } from '../../../model/types'
import type { Station } from '../../engine'
import { sayExpectation } from '../../findings'
import { whatIfName } from '../../simulate'
import { everyWords } from '../../words'
import { groundOf } from '../../waits'
import type { Kept, Play, PlayContext } from '../types'
import { alreadySo, bottleneckOf, feeding, groundRow, KEEPS_UP, nameOf, NONE_NAMED, refOf, seenOf, serving } from './reads'

/**
 * The things to try under "5 Look again" (ai-factory-toc.md, T5.1 and T5.3, rows 29 and 30), in the order of
 * T5.3's table: once the bottleneck has moved, the rules made for the old one may be what holds the factory back,
 * and a gain that was kept is worth expecting. Each is one function that offers it for this run or says why it
 * does not fit; its words are T5.3's. `../plays.ts` gathers the five lists into `PLAYS`.
 */

/* ----------------------------------------------------------------------- 29 Take back the old rules */

/**
 * The numbers a rule lowers when it holds a shape back, each with whether this value is less than what is drawn:
 * fewer at once, a shorter line, fewer laps, a smaller budget (for each, none drawn and one set is less); and a
 * source that sends less often, which counts only where a keep left it (see where it is asked).
 */
function lowers(field: string, set: unknown, drawn: unknown): boolean {
  if (typeof set !== 'number' || typeof drawn !== 'number' || !Number.isFinite(set) || !Number.isFinite(drawn)) return false
  if (field === 'workers' || field === 'holds' || field === 'laps' || field === 'budget') return set > 0 && (drawn === 0 || set < drawn)
  if (field === 'every') return drawn > 0 && (set === 0 || set > drawn)
  return false
}

/** A change of the scenario's own that holds for the whole run: what "Keep this change and look for the next bottleneck" leaves. */
const wholeRun = (change: ScenarioChange): boolean => !((change.from ?? 0) > 0) && (change.until === undefined || change.until === null)

/**
 * What the view's store knows of each of the scenario's own changes: the keep that left it (`PlayContext.kept`).
 * A keep's `ground` is the fingerprint of the own changes it left, so the keep that left the change at a place is
 * the one whose ground is the scenario's own changes from the first to some place after it, the shortest such. An
 * entry whose ground the scenario no longer stands on says nothing: what it kept was undone or taken back since
 * (the store keeps it for this browser, and an undo does not reach it). Null: the store does not know.
 */
function keepsOf(ctx: PlayContext): (index: number) => Kept | null {
  const changes = ctx.scenario.changes
  // For each entry the scenario still stands on: how many of the scenario's own changes its ground holds.
  const held = new Map<Kept, number>()
  if (ctx.kept.length > 0) {
    for (let length = 1; length <= changes.length; length++) {
      const ground = groundOf({ changes: changes.slice(0, length) })
      for (const kept of ctx.kept) if (!held.has(kept) && kept.ground === ground) held.set(kept, length)
    }
  }
  return (index) => {
    let found: Kept | null = null
    let least = Number.POSITIVE_INFINITY
    for (const [kept, length] of held) {
      if (length > index && length < least) {
        found = kept
        least = length
      }
    }
    return found
  }
}

const oldRules: Play = {
  id: 'oldRules',
  of: 5,
  name: 'Take back the old rules',
  offer(ctx) {
    const c = bottleneckOf(ctx)
    // It is said of what holds the factory back now: where the factory finishes what arrives nothing does (T4.3).
    if (ctx.constraint.none === 'keepsUp') return { not: KEEPS_UP }
    if (!c || ctx.constraint.none !== null) return { not: NONE_NAMED }
    const { graph, scenario } = ctx
    const seen = seenOf(ctx, c)
    // The bottleneck, where its line is seen, what feeds them, and what serves those (their machines, the models they ask).
    const here = new Set<StationId>([c.id, seen, ...feeding(graph, c.id), ...feeding(graph, seen), ...serving(graph, c.id), ...serving(graph, seen)])
    // The scenario's own changes that lower a number at this round's bottleneck or at a shape that feeds it, in their order,
    // each with the bottleneck it was kept for where the view's store knows (null: it does not).
    const keepOf = keepsOf(ctx)
    const found: Array<{ station: Station; target: NodeRef; field: string; set: number; drawn: number; keptFor: StationId | null }> = []
    scenario.changes.forEach((change, index) => {
      if (!wholeRun(change) || !('node' in change.target)) return
      const target = change.target
      const station = [...graph.stations.values()].find((one) => one.nodeId === target.node && one.diagram === (target.diagram ?? null) && here.has(one.id))
      if (!station) return
      const kept = keepOf(index)
      for (const [field, set] of Object.entries(change.set as Record<string, unknown>)) {
        // How often a source sends is what the scenario takes in, and a source that is silent in a scenario is its
        // situation ("Nobody writes in the conversation today"): no rule that holds a shape back, and sending more to a
        // factory that falls behind takes nothing back. It is an old rule only where a keep left it ("Take in what it
        // can finish", kept for another bottleneck).
        if (field === 'every' && kept === null) continue
        const drawn = (station as unknown as Record<string, unknown>)[field]
        if (lowers(field, set, drawn)) found.push({ station, target, field, set: set as number, drawn: drawn as number, keptFor: kept?.for ?? null })
      }
    })
    if (found.length === 0) return { not: 'No change of this scenario lowers a number where the factory is held back now.' }
    const ruleOf = (one: (typeof found)[number]): string => whatIfName([{ target: one.target, set: { [one.field]: one.set } }], graph)
    // A rule that was kept for this round's bottleneck is no old rule: it stays. What is offered is one kept for another
    // shape, or one the store knows nothing of.
    const old = found.filter((one) => one.keptFor !== c.id)
    if (old.length === 0) return { not: `${ruleOf(found[0])} was set for ${nameOf(graph, c.id)}, which still holds the factory back.` }
    // One at a time: the first that the what-if on the stage has not taken back already.
    let so: string | null = null
    for (const one of old) {
      const changes: ScenarioChange[] = [{ target: one.target, set: { [one.field]: one.drawn } }]
      const already = alreadySo(ctx, changes)
      if (already !== null) {
        so ??= already
        continue
      }
      // A source goes "back to every hour": after the button's own verb, how often alone.
      const back = one.field === 'every' ? everyWords(one.drawn) : whatIfName(changes, graph).split(/: (.*)/s)[1]
      return {
        why:
          one.keptFor !== null
            ? `${ruleOf(one)} was set for ${nameOf(graph, one.keptFor)}, which no longer holds the factory back.`
            : `${ruleOf(one)} is a change of this scenario, where the factory is held back now.`,
        watch: 'One at a time, or nobody knows which one mattered.',
        // The number was set by somebody: by whoever kept it.
        usual: false,
        at: one.target,
        makes: 'whatIf',
        button: `Try: ${nameOf(graph, one.station.id)} back to ${back ?? 'what is drawn'}`,
        changes,
      }
    }
    return { not: so ?? 'No change of this scenario lowers a number where the factory is held back now.' }
  },
}

/* ------------------------------------------------------------------------------ 30 Guard the gain */

/** Of what this run gets done, the share the expectation asks for from now on. */
const GUARDED = 0.9
/** Nothing was kept in the scenario and no what-if was written into the drawing in this session (“written” is the word every other place has for the act). */
export const NO_GAIN_YET = 'Nothing was kept or written into the drawing yet: there is no gain to guard.'
/** A what-if is on the stage, and the run it is compared with has no numbers in the trail: there is nothing of what was kept to read. */
const WITH_NO_WHAT_IF_FIRST = 'The run with no what-if has no numbers yet: what is guarded is what the scenario gets done without this what-if.'

function anchorOf(ctx: PlayContext): NodeRef | null {
  const c = bottleneckOf(ctx)
  if (c) return refOf(c)
  for (const id of ctx.graph.entries) {
    const station = ctx.graph.stations.get(id)
    if (station) return refOf(station)
  }
  for (const station of ctx.graph.stations.values()) if (station.role !== 'none') return refOf(station)
  return null
}

const guard: Play = {
  id: 'guard',
  of: 5,
  name: 'Guard the gain',
  offer(ctx) {
    const { graph, run, scenario } = ctx
    const has = scenario.expects.find((check) => check.measure === 'done' && check.at === undefined)
    if (has) return { not: `This scenario already expects ${sayExpectation(has, graph)}.` }
    // Something was kept: the view's store kept one of the scenario's own changes on this ground.
    // A change the scenario ships with is no gain of this session, and an entry of the store whose ground the scenario no
    // longer stands on is nothing kept: it was undone or taken back.
    const keepOf = keepsOf(ctx)
    const kept = scenario.changes.some((_change, index) => keepOf(index) !== null)
    if (!kept && ctx.adopted === null) return { not: NO_GAIN_YET }
    // What is guarded is what was kept: what the scenario gets done with no what-if on the stage. While a what-if is
    // looked at, this run's numbers are the what-if's, and nine tenths of them would be an expectation the scenario
    // fails the moment the what-if leaves the stage: the number is then the trail's, of the run it is compared with.
    const done = ctx.whatIf === null ? run.totals.done : (groundRow(ctx.tried)?.totals?.done ?? null)
    if (done === null) return { not: WITH_NO_WHAT_IF_FIRST }
    const value = Math.floor(done * GUARDED)
    const at = anchorOf(ctx)
    if (!(value > 0) || !at) return { not: 'Too little was done in this run to expect it from now on.' }
    const check: ScenarioCheck = { measure: 'done', is: 'over', value }
    return {
      why: 'Keep it, and expect it: this fails if the factory slips back.',
      watch: 'An expectation is asked at the end of a run only.',
      usual: false,
      at,
      makes: 'expectation',
      button: 'Expect it',
      check,
    }
  },
}

export const AGAIN: readonly Play[] = Object.freeze([oldRules, guard])
