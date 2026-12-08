import type { ScenarioChange, StationId } from '../../../model/types'
import { FACTORY_LIMITS } from '../../../model/validate'
import type { Station } from '../../engine'
import { THRESHOLDS } from '../../findings'
import { expand, expandPreset, offerOf, tryOneMore } from '../../simulate'
import { formatCount, formatShare, formatSpan, kindName } from '../../words'
import type { Offer, Play, PlayContext } from '../types'
import { PUT_IN_THE_CHAT } from './most'
import { bottleneckOf, inForceAt, KEEPS_UP, LATE_TIMES, lendersOf, nameOf, nobodySet, NONE_NAMED, numberAt, PACE_FIELDS, refOf, seenOf, visitsAt } from './reads'

/**
 * The things to try under "4 Add to it" (ai-factory-toc.md, T5.1 and T5.3, rows 21 to 28), in the order of T5.3's
 * table: what more of the bottleneck would get done. It costs money, so it comes after 2 and 3. Each is one
 * function that offers it for this run or says why it does not fit; its numbers are `THRESHOLDS`'; its words are
 * T5.3's. `../plays.ts` gathers the five lists into `PLAYS`.
 */

/** Simulate's own words for a shape with no limit on how many at once. */
const NO_LIMIT = 'There is no limit here on how many at once.'

/**
 * The second of the five, by its name, for a sentence that points at it by its number
 * (in a terminal, an export and the agent's text the five are not on the screen, and a bare "2" says nothing).
 * The five's one table is `THE_FIVE` of `../sentences.ts`, which a list of the playbook may not import; the test
 * beside the playbook holds this name to that one.
 */
const SECOND_OF_THE_FIVE = 'Get the most out of it'

const sameTarget = (change: ScenarioChange, station: Station): boolean =>
  'node' in change.target && change.target.node === station.nodeId && (change.target.diagram ?? null) === station.diagram

/* ---------------------------------------------------------------------------- 21 One more at once */

const oneMore: Play = {
  id: 'oneMore',
  of: 4,
  name: 'One more at once',
  offer(ctx) {
    const c = bottleneckOf(ctx)
    if (!c) return { not: NONE_NAMED }
    // Simulate's own rule, its change and its button, asked and never written again: a limit, and busy over 85% (10.5); at
    // the bottleneck itself also whenever its kind is too few at once, which is why it is handed in.
    const made = tryOneMore(c.id, seenOf(ctx, c), ctx.run, ctx.graph, { scenario: ctx.scenario, whatIf: ctx.whatIf }, ctx.constraint)
    if (!made) {
      return { not: numberAt(ctx, c, 'workers') > 0 ? `${nameOf(ctx.graph, c.id)} is not busy over ${formatShare(THRESHOLDS.busy)} of the time.` : NO_LIMIT }
    }
    const limits = ctx.constraint.limits === 'done'
    // Where the factory finishes what arrives there is no bottleneck to say it of (T4.3), and the card has said whom most of
    // the waiting is for: what is left to say is what the trial shows.
    const first = limits ? 'More at the bottleneck is the only more that gets more done.' : `See what one more at once at ${nameOf(ctx.graph, c.id)} takes off the lead time.`
    // "2" is the second of the five: its hours are asked before more is bought. One form for every reader: the heading's
    // name stands with its number, on the card as in a text.
    const hours = ctx.constraint.kind === 'hours' ? ` Its hours come first: 2, ${SECOND_OF_THE_FIVE}.` : ''
    return {
      why: `${first}${hours}`,
      watch: `${limits ? 'The bottleneck may move.' : 'The waiting may move to another shape.'} People's time rises; cost does not, unless Costs an hour is set.`,
      usual: nobodySet(ctx, [c], PACE_FIELDS),
      at: refOf(c),
      makes: 'whatIf',
      button: made.label,
      changes: made.changes,
    }
  },
}

/* -------------------------------------------------------------------- 22 Speed up the slowest part */

/** The shapes whose hand-offs lead into a join: the last shape of each part. */
function partsOf(ctx: PlayContext, join: Station): Station[] {
  const out: Station[] = []
  for (const link of ctx.graph.links.values()) {
    if (link.role !== 'flow' || link.to !== join.id) continue
    const from = ctx.graph.stations.get(link.from)
    if (from && !out.includes(from)) out.push(from)
  }
  return out
}

/** The part a join waits for longest: the shape before it where a piece of work spends most time, in line and at work. */
function slowestOf(ctx: PlayContext, join: Station): Station | null {
  let best: Station | null = null
  let most = -1
  for (const part of partsOf(ctx, join)) {
    const row = ctx.run.stations[part.id]
    if (!row || !(row.finished > 0)) continue
    const each = (row.waited + row.worked + row.held) / row.finished
    if (each > most) {
      most = each
      best = part
    }
  }
  return best
}

const slowestPart: Play = {
  id: 'slowestPart',
  of: 4,
  name: 'Speed up the slowest part',
  offer(ctx) {
    const c = bottleneckOf(ctx)
    if (!c) return { not: NONE_NAMED }
    const { graph } = ctx
    // C is a join; or C is the shape where the slowest part of a join stands.
    let join: Station | null = c.joins ? c : null
    let part: Station | null = join ? slowestOf(ctx, join) : null
    if (!join) {
      for (const id of c.flows) {
        const next = graph.stations.get(graph.links.get(id)?.to ?? '')
        if (next?.joins && slowestOf(ctx, next)?.id === c.id) {
          join = next
          part = c
          break
        }
      }
    }
    if (!join || !part) return { not: `${nameOf(graph, c.id)} waits for no parts, and no join waits for a part from it.` }
    const atOnce = numberAt(ctx, part, 'workers')
    if (!(atOnce > 0)) return { not: `${nameOf(graph, part.id)}, where the slowest part stands, has no limit on how many at once.` }
    return {
      why: `${nameOf(graph, join.id)} waits for the part from ${nameOf(graph, part.id)}. Speed in the other parts buys nothing.`,
      watch: 'Which part is slowest changes after the fix.',
      usual: nobodySet(ctx, [part], PACE_FIELDS),
      at: refOf(part),
      makes: 'whatIf',
      button: `Try: one more at once at ${nameOf(graph, part.id)}`,
      changes: [{ target: refOf(part), set: { workers: Math.min(FACTORY_LIMITS.workers, atOnce + 1) } }],
    }
  },
}

/* --------------------------------------------------------------------- 23 More machines, or warm ones */

const machines: Play = {
  id: 'machines',
  of: 4,
  name: 'More machines, or warm ones',
  offer(ctx) {
    const c = bottleneckOf(ctx)
    if (!c) return { not: NONE_NAMED }
    const { graph, scenario, whatIf } = ctx
    // C lends machines: the shape that was held for them longest says how long. Or C itself is held for them.
    let user: Station | null = null
    let lender: Station | null = null
    let most = 0
    for (const station of graph.stations.values()) {
      if (station.role === 'none' || !lendersOf(graph, station).includes(c.id)) continue
      const held = visitsAt(ctx, station.id).held
      if (user === null || held > most) {
        user = station
        most = held
      }
      lender = c
    }
    if (!lender) {
      const from = visitsAt(ctx, c.id).lender
      lender = from === null ? null : (graph.stations.get(from) ?? null)
      user = lender ? c : null
    }
    if (!lender || !user) return { not: `${nameOf(graph, c.id)} lends no machines and was never held for one.` }
    const visits = visitsAt(ctx, user.id)
    if (!(visits.held > 0)) return { not: `No work was held for a machine of ${nameOf(graph, lender.id)}.` }
    const held = visits.held / Math.max(1, visits.visits)
    const spent = visits.spent / Math.max(1, visits.visits)
    const target = refOf(lender)
    const count = numberAt(ctx, lender, 'workers')
    const start = numberAt(ctx, lender, 'takes')
    // A hold no longer than the time it takes to get a machine is the machine starting: half of that. A longer one waits for
    // a machine to come free: more of them. With no limit on the machines there is only the start to shorten.
    const each = visits.held / Math.max(1, visits.heldVisits)
    const warm = start > 0 && (count === 0 || each <= start * (1 + THRESHOLDS.differs))
    let changes: ScenarioChange[]
    if (warm) changes = [{ target, set: { takes: start / 2 } }]
    else {
      changes = expand('computer.twice', graph, [target], { scenario, whatIf })
      if (changes.length === 0 && count > 0) changes = [{ target, set: { workers: Math.min(FACTORY_LIMITS.workers, count * 2) } }]
    }
    if (changes.length === 0) return { not: `${nameOf(graph, lender.id)} has no limit on its machines and takes no time to give one.` }
    return {
      why: `Work is held ${formatSpan(held)} of its ${formatSpan(spent)} for ${nameOf(graph, lender.id)}.`,
      watch: 'What the machines cost by the hour. The line may move to the model.',
      usual: nobodySet(ctx, [lender], ['workers', 'takes', 'costPerHour']),
      at: target,
      makes: 'whatIf',
      button: warm ? 'Try: half the time to get one' : 'Try: twice the machines',
      changes,
    }
  },
}

/* ------------------------------------------------------------------ 24 A higher limit at the model */

const modelLimit: Play = {
  id: 'modelLimit',
  of: 4,
  name: 'A higher limit at the model',
  offer(ctx) {
    const c = bottleneckOf(ctx)
    if (!c) return { not: NONE_NAMED }
    const { graph } = ctx
    // What a model is, is Simulate's reading: the shape its ready-made changes for a model are for.
    if (offerOf('model.limited', graph, [refOf(c)]) === null) return { not: `${nameOf(graph, c.id)} is no model.` }
    const calls = numberAt(ctx, c, 'workers')
    if (!(calls > 0)) return { not: NO_LIMIT }
    return {
      why: `Every agent behind ${nameOf(graph, c.id)} shares its ${formatCount(calls)} calls at once. Look at the busy hour, not the average.`,
      watch: 'Cost.',
      usual: nobodySet(ctx, [c], PACE_FIELDS),
      at: refOf(c),
      makes: 'whatIf',
      button: 'Try: twice the calls at once',
      changes: [{ target: refOf(c), set: { workers: Math.min(FACTORY_LIMITS.workers, calls * 2) } }],
    }
  },
}

/* ------------------------------------------------------------------------- 25 Buy time with money */

const buyTime: Play = {
  id: 'buyTime',
  of: 4,
  name: 'Buy time with money',
  offer(ctx) {
    const c = bottleneckOf(ctx)
    // It is said of the bottleneck: where the factory finishes what arrives there is none to buy time at.
    if (ctx.constraint.none === 'keepsUp') return { not: KEEPS_UP }
    if (!c || ctx.constraint.none !== null) return { not: NONE_NAMED }
    const { graph, scenario, whatIf } = ctx
    const by = inForceAt(ctx, refOf(c), 'by')?.value ?? c.by
    if (by !== 'agent') return { not: `${nameOf(graph, c.id)} is not worked by an agent.` }
    if (ctx.constraint.kind !== 'tooFew') return { not: `${nameOf(graph, c.id)} is not too few at once.` }
    const changes = expand('agent.dearer', graph, [refOf(c)], { scenario, whatIf })
    if (changes.length === 0) return { not: 'It would change nothing here.' }
    return {
      why: 'At the bottleneck, time is worth what the whole factory gets done in it.',
      watch: 'The same at any other shape only adds cost.',
      usual: nobodySet(ctx, [c], ['workers', 'takes', 'cost']),
      at: refOf(c),
      makes: 'whatIf',
      button: 'Try: twice the price, half the time',
      changes,
    }
  },
}

/* -------------------------------------------------------------- 26 A bigger budget, or a cheaper way */

const budget: Play = {
  id: 'budget',
  of: 4,
  name: 'A bigger budget, or a cheaper way',
  offer(ctx) {
    const { graph, run, reader, scenario, whatIf } = ctx
    const c = bottleneckOf(ctx)
    if (ctx.verdict.kind !== 'mostFails' || ctx.constraint.kind !== 'budget' || !c) return { not: 'Most of the work does not fail over a budget in this run.' }
    let over = 0
    for (const work of reader.cases()) if (work.fate === 'failed' && work.outcome === 'overBudget') over++
    const may = numberAt(ctx, c, 'budget')
    let changes: ScenarioChange[] = []
    let button = 'Try: twice the budget'
    if (may > 0) changes = [{ target: refOf(c), set: { budget: Math.min(FACTORY_LIMITS.money, may * 2) } }]
    else {
      // No "May spend" is written at the shape the rule names: a cheaper way at what spends most of it.
      const inZone = new Set<StationId>(graph.zones.get(c.id) ?? [])
      let spender: Station | null = null
      for (const station of graph.stations.values()) {
        if (station.role === 'none' || (inZone.size > 0 && !inZone.has(station.id))) continue
        if ((run.stations[station.id]?.cost ?? 0) > (spender ? (run.stations[spender.id]?.cost ?? 0) : 0)) spender = station
      }
      if (spender) {
        changes = expand('agent.cheaper', graph, [refOf(spender)], { scenario, whatIf })
        button = `Try: half the price, twice the time at ${nameOf(graph, spender.id)}`
      }
    }
    if (changes.length === 0) return { not: `No budget is written at ${nameOf(graph, c.id)}, and nothing an agent does spends it.` }
    return {
      why: `${formatCount(over)} of ${formatCount(run.totals.started)} ended over the budget of ${nameOf(graph, c.id)}. Say what it stopped before raising it.`,
      watch: 'The budget may be doing its job: look at what it stopped.',
      usual: nobodySet(ctx, [c], ['budget']),
      at: changes[0].target as Offer['at'],
      makes: 'whatIf',
      button,
      changes,
    }
  },
}

/* ---------------------------------------------------------------------------- 27 Take the step out */

const takeOut: Play = {
  id: 'takeOut',
  of: 4,
  name: 'Take the step out',
  offer(ctx) {
    const c = bottleneckOf(ctx)
    if (!c) return { not: NONE_NAMED }
    const { graph, run, scenario, whatIf } = ctx
    const name = nameOf(graph, c.id)
    const row = run.stations[c.id]
    if (!(numberAt(ctx, c, 'catches') > 0) || !row) return { not: `${name} is no check: it catches no flawed work.` }
    if (!(row.finished > 0)) return { not: `${name} finished nothing in this run.` }
    if (!(row.caught < THRESHOLDS.catchesLittle * row.finished)) {
      return { not: `${name} caught ${formatCount(row.caught)} of ${formatCount(row.finished)}: ${formatShare(THRESHOLDS.catchesLittle)} or more.` }
    }
    // "Skip it" is Simulate's ready-made change, for the shapes its card offers it for.
    const changes = expandPreset('Skip it', graph, c.nodeId, { scenario, whatIf }).filter((change) => sameTarget(change, c))
    if (changes.length === 0) return { not: 'It would change nothing here.' }
    const usual = nobodySet(ctx, [c], ['catches'])
    return {
      why: `${name} caught ${formatCount(row.caught)} of ${formatCount(row.finished)}. Without it: see what escapes.`,
      watch: `Escaped, as a count and as a share: what ${name} caught ends as done without it.${usual ? ' What it catches is a usual number.' : ''}`,
      usual,
      at: refOf(c),
      makes: 'whatIf',
      button: 'Try: skip it',
      changes,
    }
  },
}

/* ------------------------------------------------------------------- 28 A fast lane for small work */

const fastLane: Play = {
  id: 'fastLane',
  of: 4,
  name: 'A fast lane for small work',
  offer(ctx) {
    const c = bottleneckOf(ctx)
    if (!c) return { not: NONE_NAMED }
    const { graph, run } = ctx
    const kinds = [...visitsAt(ctx, c.id).kinds].filter(([kind, row]) => kind !== '' && row.visits > 0)
    if (kinds.length < 2) return { not: `${nameOf(graph, c.id)} takes one kind of work.` }
    const lead = run.totals.leadTime
    if (!lead) return { not: 'Nothing was done in this run: there is no lead time to read.' }
    if (!(lead.slow >= LATE_TIMES * lead.typical)) return { not: `The slow lead time is under ${formatCount(LATE_TIMES)} times the typical one.` }
    // The small kind: the one a visit here takes least time for; of two that take as long, the one there is more of.
    kinds.sort(([, a], [, b]) => a.worked / a.visits - b.worked / b.visits || b.visits - a.visits)
    const small = kindName(graph, kinds[0][0], 2)
    return {
      why: `Small work waits behind large work at ${nameOf(graph, c.id)}.`,
      watch: 'Two shapes that share the same people must say so: the total at once stays what it was.',
      usual: nobodySet(ctx, [c], PACE_FIELDS),
      at: refOf(c),
      makes: 'idea',
      button: PUT_IN_THE_CHAT,
      ask: `Draw a second shape for ${small}, reached by a hand-off that takes only that kind`,
    }
  },
}

export const ADD: readonly Play[] = Object.freeze([oneMore, slowestPart, machines, modelLimit, buyTime, budget, takeOut, fastLane])
