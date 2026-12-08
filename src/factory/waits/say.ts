import type { Seconds, StationId, WorkKindId } from '../../model/types'
import { budgetAt, comesFrom, hoursAt, officeOpenAt, shiftsOf, workersAt } from '../engine'
import type { CaseSummary } from '../engine'
import { countOf, listWords, shapeName, stuckWords, unitWords, workWords } from '../findings/sentences'
import type { StuckReason } from '../findings/sentences'
import { formatClock, formatCount, formatMoney, formatSpan } from '../words'
import type { SayContext, Stop, Wait, WaitCard, WaitCause, WaitEnd, Waiting } from './types'
import { WAIT_WORDS } from './words'

/*
 * The sentences about what work waits for (ai-factory-toc.md, T6.3 and T9.1): the one writer of the hover's
 * card, the line more on the work's card, the legend's sentence and the text for the agent. Every time, sum of
 * money, count and name of a piece of work is said by `src/factory/words`; a shape is named as the findings name
 * it, and work that never moves on is said in the findings' own words (`stuckWords`). Pure.
 *
 * WHAT IS READ. A `Wait` and a `Stop` as the reader answers them (`waitingAt`, chain.ts), and nothing of the
 * record but names, kinds and limits: how many places a shape has at that moment, what budget it holds, which
 * shapes have a lender's units. What work waits for is never worked out here.
 *
 * THE NUMBERS are the reader's wherever it hands them on, so that one screen has one number:
 * how many pieces of work a shape holds up or has waiting is all that stand still there
 * (`Stop.standing`, `Wait.standing`), not only those whose wait is told, which stay the ones that are named; how
 * many a batch gathers and how many parts a join still waits for are `Wait.of` and `Wait.missing`.
 * Without them a sentence counts what is told, the drawing's batch and the record's parts. And "the
 * first for 1.3 h" with its three names is the first of all that are counted: where work stands under the bar,
 * the reader hands the front of all of it on (`Wait.first`).
 *
 * THE MOMENT. A sentence that says "so far" or "in about" needs the moment the wait was read at: a `Waiting` has
 * it (`time`), a `Wait` alone does not. So the card of a shape that waits (`sayWait`) takes the `Waiting` as
 * well, where its caller has it. Of the lead alone it says the whole wait, which is in the record ("2.6 days",
 * as its sign says it: a step jumps the wait, and "so far" would be untrue at the step where it begins); in a
 * load, how long so far. A wait that is over at that moment (a sign the lead left behind on the drawing) is said
 * with no tense: what held the work, and the way between.
 *
 * A DOORWAY. Where the reader answered at a doorway for work whose chain ends inside that closed shape, the wait
 * carries the shape inside (`Wait.inner`). Its card begins "Inside:", as the stage begins
 * the card of a doorway that holds work up, and the place that nothing on the stage says is named by it: "Inside:
 * CI pipeline waits for the other parts, 5 min so far" and "… 1 of 2 is being worked on at Tests." The card of a
 * doorway that holds work up says the shape inside too (`Stop.inner`): its places and its machines are the ones
 * that are counted, as the sign beside the doorway counts them, and it is named ("The one place at Tests is
 * taken", "… held at Audit, which never opened again").
 */

/** How many pieces of work, or shapes, a sentence names before it counts the rest. */
const NAMED = 3
/** What the findings call a shape the drawing has lost (`shapeName`). */
const GONE = 'a shape that is no longer in the drawing'
/** How the title of a card begins where a doorway answers for a shape inside it (`insideTitle`; the stage begins the card of a doorway that holds work up with the same word). */
const INSIDE = 'Inside: '
/** From how long on a wait is said with its length: under a second it says none ("1 waiting", never "1 waiting, 0 s", as the stage's signs have it). */
const SAID_FROM: Seconds = 1

/* ------------------------------------------------------------------------ names */

function shape(ctx: SayContext, id: StationId): string {
  return shapeName(ctx.run, ctx.graph, id)
}

/** A shape's name at the start of a sentence: as it is written on it; the words for a shape that is gone begin with a capital. */
function atStart(name: string): string {
  return name.startsWith(GONE) ? `A${name.slice(1)}` : name
}

/** A phrase of this file's own at the start of a sentence. */
function cap(text: string): string {
  return text === '' ? text : `${text.charAt(0).toUpperCase()}${text.slice(1)}`
}

/** A waiting place: an inbox, a board, a queue. Work stands "in" it, and in line "at" any other shape. */
function isPlace(ctx: SayContext, id: StationId): boolean {
  return ctx.graph.stations.get(id)?.role === 'wait'
}

/** The reader's list of work by piece of work, made once for each state of the record (`cases()` is another list when it has grown). */
const listed = new WeakMap<readonly CaseSummary[], Map<number, CaseSummary>>()

function workOf(ctx: SayContext, caseId: number): CaseSummary | undefined {
  const cases = ctx.reader.cases()
  let known = listed.get(cases)
  if (!known) {
    known = new Map(cases.map((one) => [one.case, one]))
    listed.set(cases, known)
  }
  return known.get(caseId)
}

/** A piece of work by its name, as every view has it: "Pull request 12". */
function workNamed(ctx: SayContext, caseId: number): string {
  return workOf(ctx, caseId)?.name ?? 'A piece of work'
}

/** The first three by name and the rest counted: "Pull request 12, Pull request 15, Pull request 19 and 400 more". `count`: how many there are in all. */
function namesOf(ctx: SayContext, cases: readonly number[], count = cases.length): string {
  const names = cases.slice(0, NAMED).map((id) => workNamed(ctx, id))
  const more = Math.max(count, cases.length) - names.length
  return more > 0 ? `${names.join(', ')} and ${formatCount(more)} more` : listWords(names)
}

/** Shapes by name, the first three and the rest counted: "Mail agent, Triage agent, Drafting agent and 2 more". */
function shapesOf(ctx: SayContext, ids: readonly StationId[]): string {
  const names = ids.slice(0, NAMED).map((id) => shape(ctx, id))
  return ids.length > NAMED ? `${names.join(', ')} and ${formatCount(ids.length - NAMED)} more` : listWords(names)
}

/** What a piece of work is at a moment (a ticket, then a pull request); with no moment, what it ended as. */
function kindAt(ctx: SayContext, caseId: number, time: Seconds | null): WorkKindId | undefined {
  const at = ctx.run.items[caseId]
  const kinds = at !== undefined && at.id === caseId ? at.kinds : undefined
  if (time === null || !kinds || kinds.length === 0) return workOf(ctx, caseId)?.endedAs ?? kinds?.[kinds.length - 1]?.[1]
  let kind = kinds[0][1]
  for (const [from, next] of kinds) if (from <= time) kind = next
  return kind
}

/** So many of a kind of work: "403 pull requests"; of several kinds, or where the kind cannot be told, "403 pieces of work". */
function countWork(ctx: SayContext, cases: readonly number[], count: number, time: Seconds | null): string {
  const kinds = new Set<WorkKindId>()
  for (const id of cases) {
    const kind = kindAt(ctx, id, time)
    if (kind !== undefined) kinds.add(kind)
    if (kinds.size > 1) break
  }
  return workWords(ctx.graph, kinds, count)
}

function waitVerb(count: number): string {
  return count === 1 ? 'waits' : 'wait'
}

/** How long work has stood, in words; empty for a wait of under a second, which says no length (`SAID_FROM`). */
function stoodWords(seconds: Seconds): string {
  return seconds >= SAID_FROM ? formatSpan(seconds) : ''
}

/**
 * How many pieces of work a shape is said to hold up: on its card, in the legend's sentence and in the text. The
 * one place that says which number it is (one number on one screen): all the work that
 * stands still for the shape at that moment (`Stop.standing`, what the lens Waiting counts: 403 at Reviewers on
 * the Saturday morning of the busy week), where the reader hands it on; else those whose wait is told
 * (`Stop.cases`). The bar of T2.1 decides whether a wait is told, not how many are counted.
 */
function heldUp(stop: Stop): number {
  return stop.standing ?? stop.cases
}

/* ------------------------------------------------------- why, and how it ends */

/** The row of `WAIT_WORDS` a wait is said by: a line in front of a closed shape waits for opening hours. */
function reasonOf(cause: WaitCause, line: boolean): keyof typeof WAIT_WORDS {
  if (cause === 'closed') return 'hours'
  if (cause === 'full') return 'line'
  return line && cause !== 'machine' && cause !== 'answer' && cause !== 'parts' ? 'line' : cause
}

/**
 * What the findings call work that never moves on (`stuckWords`). `own`: the shape the work stands at is itself
 * what is the matter. Work in line at a shape that never opens again is held by its hours; work in a waiting
 * place whose person never opens again stands in a line that nothing takes.
 */
function stuckOf(cause: WaitCause, line: boolean, own: boolean): StuckReason {
  if (cause === 'closed') return own ? 'hours' : 'line'
  if (line || cause === 'full') return 'line'
  return cause === 'timer' || cause === 'crash' ? null : cause
}

/** The same of a wait as the reader answers it. */
function stuckOfWait(wait: Wait): StuckReason {
  return stuckOf(wait.cause, wait.line, wait.end === wait.at)
}

/** "3 pieces of work are held at Join for parts that never came.": a wait that never ends in this run, in the findings' words. */
function neverWords(ctx: SayContext, reason: StuckReason, at: StationId, count: number): string {
  const many = Math.max(1, count)
  return `${countOf(many, 'piece of work is', 'pieces of work are')} ${stuckWords(reason, shape(ctx, at), many)}.`
}

/**
 * How a wait ends, as it follows what waits (T6.3): "until Mon 09:00, then Reviewer", also when that hour lies
 * after the end of the run; "still waiting when the run ends, Sat 09:00"; "not worked out yet". Empty for a wait
 * that never ends (its card speaks in `stuckWords`) and where the record has no hour.
 */
function endWords(ctx: SayContext, ends: WaitEnd, until: Seconds | null, then: StationId | null): string {
  if (ends === 'at') return until === null ? '' : `until ${formatClock(ctx.run, until)}${then === null ? '' : `, then ${shape(ctx, then)}`}`
  if (ends === 'open') return `still waiting when the run ends, ${formatClock(ctx.run, ctx.run.ended)}`
  return ends === 'working' ? 'not worked out yet' : ''
}

/** Where the first goes on to, when that is another shape than the one it stands at: "then Reviewer" is not said of a line at Reviewer. */
function thenOf(wait: Wait): StationId | null {
  return wait.then !== null && wait.then !== wait.at ? wait.then : null
}

/**
 * "closed until Mon 09:00"; "closed: still waiting when the run ends, Sat 09:00"; "closed: not worked out yet".
 * `inside`: the words follow a colon of their sentence already (the legend's), so an end that is no hour follows
 * a comma there: "closed, not worked out yet". One colon a sentence.
 */
function closedWords(ctx: SayContext, ends: WaitEnd, until: Seconds | null, inside = false): string {
  const how = endWords(ctx, ends, until, null)
  return how === '' ? 'closed' : ends === 'at' ? `closed ${how}` : `closed${inside ? ',' : ':'} ${how}`
}

/** How many places a shape has, or how many units it lends, at a moment: the scenario's changes counted. 0: no limit, or no such shape. */
function placesAt(ctx: SayContext, id: StationId, time: Seconds | null): number {
  const station = ctx.graph.stations.get(id)
  if (!station) return 0
  return time === null ? station.workers : workersAt(station, shiftsOf(station, ctx.run), time)
}

/** Of a shape a sentence has just named ("Reviewer, where the one place is taken"): its places are neither "its" nor named again. */
const THERE = ''

/** "all 6 places are taken"; with `where`, of another shape: "all 2 places at Reviewer are taken"; of one just named (`THERE`): "the one place is taken". */
function takenWords(places: number, where: string | null = null): string {
  const at = where === null || where === THERE ? '' : ` at ${where}`
  if (places === 1) return where === null ? 'its one place is taken' : `the one place${at} is taken`
  return places > 1 ? `all ${formatCount(places)} places${at} are taken` : `every place${at} is taken`
}

/** "all 100 machines are out"; with `where`, of another shape: "all 100 machines at Cloud computers are out"; of one just named (`THERE`): "the one machine is out". */
function outWords(units: number, where: string | null = null): string {
  const at = where === null || where === THERE ? '' : ` at ${where}`
  if (units === 1) return where === null ? 'its one machine is out' : `the one machine${at} is out`
  return units > 1 ? `all ${formatCount(units)} machines${at} are out` : `every machine${at} is out`
}

/** " The next comes free in about 20 min.": said only where the record has that moment, and the moment it is asked at is known. */
function freeWords(free: Seconds | null, now: Seconds | null): string {
  return free !== null && now !== null && free > now ? ` The next comes free in about ${formatSpan(free - now)}.` : ''
}

/** What follows a stop's cause: when the next place comes free; else when the first that waits goes on (" The first goes on Mon 09:03."), or how the wait ends (" Still waiting when the run ends, Sat 09:00."). */
function afterWords(ctx: SayContext, stop: Stop, now: Seconds | null): string {
  const free = freeWords(stop.free, now)
  if (free !== '') return free
  if (stop.ends === 'at') return stop.until === null ? '' : ` The first goes on ${formatClock(ctx.run, stop.until)}.`
  const how = endWords(ctx, stop.ends, null, null)
  return how === '' ? '' : ` ${cap(how)}.`
}

/**
 * How a wait ends, as a sentence after its cause, where the cause's own words (`state`) do not say it: a full
 * shape and a lender whose machines are out have no hour (T6.3's head: the first line is the cause AND how the
 * wait ends). When the next place comes free, where the record has that moment; else how the record leaves it:
 * " Still waiting when the run ends, Mon 17:00.", " Not worked out yet." Empty where an hour ends it, where the
 * end is said already ("closed: still waiting …") and of a wait that never ends (its card speaks in `stuckWords`).
 */
function endAfter(wait: Wait, ctx: SayContext, now: Seconds | null, stop: Stop | undefined, state: string): string {
  const free = stop && stop.cause !== 'closed' ? freeWords(stop.free, now) : ''
  if (free !== '') return free
  const how = wait.ends === 'open' || wait.ends === 'working' ? endWords(ctx, wait.ends, null, null) : ''
  return how === '' || state.includes(how) ? '' : ` ${cap(how)}.`
}

/** True when a shape is closed just before a moment and open at it: the moment is when it opens (the engine's own hours, the scenario's changes counted). */
function opensThen(ctx: SayContext, id: StationId, time: Seconds): boolean {
  const station = ctx.graph.stations.get(id)
  if (!station) return false
  const shifts = shiftsOf(station, ctx.run)
  const closed = (at: Seconds): boolean => {
    const hours = hoursAt(station, shifts, at)
    return hours === 'closed' || (hours === 'office' && !officeOpenAt(ctx.run, ctx.graph.office, at))
  }
  return closed(time - 1) && !closed(time)
}

/**
 * The shape a wait's chain ends at, as it is named and as its places are counted. Where the reader answered at a
 * doorway for work whose chain ends inside that closed shape, `end` is the doorway itself and the shape inside is
 * what holds the work up (`Wait.inner`): that shape is said, on a card that begins
 * "Inside:". Else the end itself.
 */
function endOf(wait: Wait): StationId | null {
  return wait.end !== null && wait.end === wait.at && wait.inner !== undefined ? wait.inner : wait.end
}

/**
 * Where somebody is at work on what a wait with no end waits for (the missing part of a join, the answer to an
 * ask): the last shape on the way. Where the reader answered at a doorway and that place is inside the closed
 * shape, nothing on the stage says it and the way is empty: it is the wait's shape inside (`Wait.inner`).
 */
function workedAt(wait: Wait): StationId | undefined {
  return wait.inner ?? wait.through[wait.through.length - 1]
}

/**
 * The shape a line stands at, as it is named and as its places are counted: where the reader answered at a doorway
 * for a line inside that closed shape, the shape inside (`Wait.inner`). Held work is said at the shape the reader
 * answered for.
 */
function lineAt(wait: Wait): StationId {
  return wait.line && wait.end === wait.at && wait.inner !== undefined ? wait.inner : wait.at
}

/**
 * "Inside: …": how the card of a wait begins that the reader answered at a doorway, for a chain that ends inside
 * that closed shape (`Wait.inner`; T2.4), as the stage begins the card of a doorway that
 * holds work up. One colon a title, so that the status bar's sentence has one: where the title says how long, that
 * follows a comma (`waitTitle`, `pastCard`: "Inside: CI pipeline waits for the other parts, 5 min so far"). No
 * title that comes here begins so already, and a doorway whose own name begins with the word is begun like any
 * other: "Inside: Inside sales waits for the other parts, 5 min so far".
 */
function insideTitle(wait: Wait, title: string): string {
  return wait.inner === undefined || title === '' ? title : `${INSIDE}${title}`
}

/**
 * What is the matter where a chain ends, as it follows that shape's name: ", which is closed until Mon 09:00",
 * ", where all 6 places are taken", else how the wait ends (", until Mon 09:00"). `stop`: what the reader says
 * of that shape at the moment, when it is at hand; without it work that stands in line for that shape knows the
 * cause itself, and any other is said to wait for a closed shape only when the hour its wait ends is the hour
 * that shape opens.
 */
function endState(wait: Wait, ctx: SayContext, now: Seconds | null, stop: Stop | undefined): string {
  if (wait.end === null) return ''
  const end = endOf(wait) ?? wait.end
  const own = wait.line && (wait.end === wait.at || isPlace(ctx, wait.at))
  const cause = stop?.cause ?? (own ? wait.cause : wait.ends === 'at' && wait.until !== null && opensThen(ctx, end, wait.until) ? 'closed' : null)
  const ends = stop && stop.cause === 'closed' ? stop.ends : wait.ends
  const until = stop && stop.cause === 'closed' ? stop.until : wait.until
  if (cause === 'closed') return `, which is ${closedWords(ctx, ends, until)}`
  if (cause === 'full') return `, where ${takenWords(placesAt(ctx, end, now ?? wait.since), THERE)}`
  if (cause === 'machine') return `, where ${outWords(placesAt(ctx, end, now ?? wait.since), THERE)}`
  const how = endWords(ctx, wait.ends, wait.until, null)
  return how === '' ? '' : `, ${how}`
}

/** " of $500": the budget a shape holds at a moment, the scenario's changes counted; empty where it holds none. */
function budgetWords(ctx: SayContext, id: StationId, time: Seconds | null): string {
  const station = ctx.graph.stations.get(id)
  if (!station) return ''
  const budget = time === null ? station.budget : budgetAt(station, shiftsOf(station, ctx.run), time)
  return budget > 0 ? ` of ${formatMoney(budget)}` : ''
}

/** The shape that lends the machine a wait is for: the end of its chain, else where its last connector leads (a unit that only starts). */
function lenderOf(wait: Wait, ctx: SayContext): StationId | null {
  if (wait.end !== null) return endOf(wait)
  // A unit that starts inside the closed shape the reader answered for: no connector of the stage leads to its lender.
  if (wait.inner !== undefined) return wait.inner
  const last = wait.via[wait.via.length - 1]
  return last === undefined ? null : (ctx.graph.links.get(last)?.to ?? null)
}

/** How many pieces of work are asked where they have a lender's unit, to say which shapes have them: every unit of a lender as large as the reference's (a hundred computers), and no more than a card may cost. */
const HOLDERS_ASKED = 128

/** The shapes whose work has a lender's units at a moment: read from the units in use (a span with `via`), else the shapes that wait for it. */
function holdersOf(stop: Stop, now: Seconds, ctx: SayContext): StationId[] {
  const holders: StationId[] = []
  for (const caseId of stop.has.slice(0, HOLDERS_ASKED)) {
    for (const span of ctx.reader.caseOf(caseId).spans) {
      if (span.via === undefined || span.at !== (stop.inner ?? stop.at) || span.start > now || span.end <= now) continue
      // The shape that took the unit: a shape inside, where the connector says one (`comesFrom` of the engine).
      const link = ctx.graph.links.get(span.via)
      const user = link === undefined ? undefined : comesFrom(link)
      if (user !== undefined && !holders.includes(user)) holders.push(user)
    }
  }
  return holders.length > 0 ? holders : stop.from.filter((id) => id !== stop.at)
}

/**
 * How many parts of a split piece of work a join still waits for, and of how many ("1 of 3"), for a wait the
 * reader handed on without its numbers (`partsCount`). Read from the parts that are held at the join at the
 * moment (`hold`, for the other parts) and what their split made: the piece that was split goes one way itself,
 * and a copy goes each other way. Null where the record does not say, and where the moment is not known (more
 * may be missing early in a wait than late: "a part is still at …").
 */
function partsMissing(wait: Wait, ctx: SayContext, now: Seconds | null): { missing: number; all: number } | null {
  const caseId = wait.cases[0]
  if (caseId === undefined || now === null) return null
  const { items, spans } = ctx.reader.caseOf(caseId)
  const time = now
  const here = new Set<number>()
  for (const span of spans) if (span.kind === 'hold' && span.reason === 'parts' && span.at === wait.at && span.start <= time && span.end > time) here.add(span.item)
  if (here.size === 0) return null
  let from: number | null = null
  for (const item of items) if (here.has(item.id) && item.parent !== null) from = item.parent
  if (from === null) return null
  const parts = items.filter((item) => item.id === from || (item.parent === from && !item.call))
  const missing = parts.filter((item) => !here.has(item.id)).length
  return parts.length > 1 && missing > 0 ? { missing, all: parts.length } : null
}

/**
 * How many pieces of work a shape gathers into one batch: the reader's number of that moment where a wait for the
 * rest of a batch carries it (`Wait.of`), else as the shape is drawn. 0: it gathers none.
 */
function batchOf(at: StationId, waits: readonly Wait[], ctx: SayContext): number {
  for (const wait of waits) if (wait.at === at && wait.cause === 'batch' && wait.of !== undefined && wait.of > 0) return wait.of
  return ctx.graph.stations.get(at)?.gathers ?? 0
}

/* ------------------------------------------------- a shape that holds work up */

/** The stop's first line: its cause, and how the wait ends (T6.3). `mine`: the waits that end at it. */
function stopCause(stop: Stop, mine: readonly Wait[], cases: readonly number[], now: Seconds, ctx: SayContext): string {
  const name = shape(ctx, stop.at)
  const many = heldUp(stop)
  const are = many === 1 ? 'is' : 'are'
  const first = many === 1 ? '' : 'the first '
  const until = stop.ends === 'at' && stop.until !== null ? `, ${first}until ${formatClock(ctx.run, stop.until)}` : ''
  const tail = until !== '' ? until : endWords(ctx, stop.ends, null, null) === '' ? '' : `: ${endWords(ctx, stop.ends, null, null)}`
  // Of a doorway the shape inside is what is counted, and it is named ("The one place at Tests is taken"): the doorway has no places of its own.
  const holds = stop.inner ?? stop.at
  const inside = stop.inner === undefined ? null : shape(ctx, stop.inner)
  switch (stop.cause) {
    case 'closed':
      return `${cap(closedWords(ctx, stop.ends, stop.until))}.`
    case 'full': {
      const has = stop.has.length === 0 ? '' : `: ${namesOf(ctx, stop.has)} ${stop.has.length === 1 ? 'has it' : 'have them'}`
      return `${cap(takenWords(placesAt(ctx, holds, now), inside))}${has}.${afterWords(ctx, stop, now)}`
    }
    case 'machine': {
      const units = placesAt(ctx, holds, now)
      const holders = holdersOf(stop, now, ctx)
      const have = holders.length === 0 ? '' : `; ${shapesOf(ctx, holders)} ${holders.length === 1 ? 'has' : 'have'} ${units === 1 ? 'it' : 'them'}`
      return `${cap(outWords(units, inside))}${have}.${afterWords(ctx, stop, now)}`
    }
    case 'timer':
      return `${countWork(ctx, cases, many, now)} ${are} held at ${name} on purpose${tail}.`
    case 'batch': {
      const gathers = batchOf(stop.at, mine, ctx)
      const here = gathers > 0 ? `${formatCount(many)} of ${formatCount(gathers)}` : countWork(ctx, cases, many, now)
      return `${here} ${are} held at ${name} ${WAIT_WORDS.batch}${tail}.`
    }
    case 'crash':
      return `${countWork(ctx, cases, many, now)} ${are} held at ${name} ${WAIT_WORDS.crash}${tail}.`
    default:
      return `${countWork(ctx, cases, many, now)} ${waitVerb(many)} ${WAIT_WORDS[reasonOf(stop.cause, false)]}${tail}.`
  }
}

/** The waits that end at one shape, each piece of work once (an asker and its ask are one): where it stands in line before where it is held, the oldest first. */
function groupsOf(mine: readonly Wait[]): Array<{ wait: Wait; cases: number[] }> {
  const seen = new Set<number>()
  const groups: Array<{ wait: Wait; cases: number[] }> = []
  for (const wait of [...mine].sort((a, b) => Number(b.line) - Number(a.line) || a.since - b.since)) {
    const cases = wait.cases.filter((id) => !seen.has(id))
    for (const id of cases) seen.add(id)
    if (cases.length > 0) groups.push({ wait, cases })
  }
  return groups
}

/**
 * How many pieces of work a shape that waits is said to have, in its card's title and in "and 80 more": all that
 * stand still there for the same end, the bar of T2.1 aside (`Wait.standing`: one number on one screen),
 * where the reader hands it on; else those whose wait is told. The pieces of work
 * that are named stay the ones whose wait is told (`Wait.cases`, the oldest first).
 */
function standsAt(wait: Wait): number {
  return Math.max(wait.standing ?? 0, wait.cases.length)
}

/**
 * The front of a wait: since when the first of ALL the work that stands there has stood, and that work, the
 * oldest first. `Wait.since` and `Wait.cases` are of the waits that are TOLD: the bar of T2.1 is on a wait's
 * whole length, so the front of a line, which goes on soonest, is what it leaves out, while the card counts all
 * that stand there. "9 pull requests wait in line, the first for 1.3 h" is therefore
 * the first of the nine, the one Observe's card calls "nothing ahead of it", whatever work is followed.
 * The reader hands that front on where work stands under the bar (`Wait.first`): what work
 * waits for is not worked out here, and the reader is not asked a second time. The wait's own where nothing
 * stands under the bar.
 */
function frontOf(wait: Wait): { since: Seconds; cases: readonly number[] } {
  return wait.first ?? wait
}

/**
 * The stop's second line: who waits, each piece of work once (an asker and its ask are one), where it stands in
 * line before where it is held. The three oldest by name where the first line names no work.
 */
function whoWaits(stop: Stop, mine: readonly Wait[], now: Seconds, ctx: SayContext): string {
  const groups = groupsOf(mine)
  if (groups.length === 0) return ''
  const longest = mine.reduce((a, b) => (b.since < a.since ? b : a))
  // "The first" is the first of all that the card counts, the work under the bar with it (`frontOf`).
  const oldest = mine.reduce((since, wait) => Math.min(since, frontOf(wait).since), longest.since)
  // The lead alone: the whole wait, as its sign and its own card say it (a step jumps the wait: "for 1 s" would be true and useless).
  const stood = ctx.run.part === 'lead' ? lengthWords(longest, ctx, now) : stoodWords(now - oldest)
  const total = Math.max(heldUp(stop), groups.reduce((sum, group) => sum + group.cases.length, 0))
  if (groups.length === 1) {
    const { wait, cases } = groups[0]
    const there = shape(ctx, wait.at)
    const work = countWork(ctx, cases, total, now)
    // "In line" is said of a line alone: work held inside a doorway that answers for it is held "at" it ("2 tasks at Swarm wait for one").
    const how =
      wait.at === stop.at && wait.line
        ? `${work} ${waitVerb(total)} in line`
        : wait.line
          ? `${work} ${waitVerb(total)} ${isPlace(ctx, wait.at) ? 'in' : 'in line at'} ${there}`
          : `${work} at ${there} ${waitVerb(total)} ${wait.cause === 'machine' ? 'for one' : WAIT_WORDS[reasonOf(wait.cause, false)]}`
    const first = stood === '' ? '' : total === 1 ? ` for ${stood}` : `, the first for ${stood}`
    // The three oldest of all that wait, where the whole wait is this group's.
    const oldestFirst = cases.length === wait.cases.length ? frontOf(wait).cases : cases
    const names = stop.cause === 'closed' && total > 1 ? `: ${namesOf(ctx, oldestFirst, total)}` : ''
    return `${how}${first}${names}.`
  }
  // How many stand at each place: all of them where the whole wait is this group's (`Wait.standing`), else those that are told. Said only where they add up to the stop's own number.
  const counts = groups.map(({ wait, cases }) => (cases.length === wait.cases.length ? standsAt(wait) : cases.length))
  const addUp = counts.reduce((sum, count) => sum + count, 0) === total
  const parts = groups.map(({ wait }, index) => {
    const count = addUp ? `${formatCount(counts[index])} ` : ''
    if (wait.at === stop.at) return `${count}${wait.line ? 'in line' : 'held'} here`
    if (wait.line) return `${count}${isPlace(ctx, wait.at) ? 'in' : 'in line at'} ${shape(ctx, wait.at)}`
    return `${count}at ${shape(ctx, wait.at)}`
  })
  return `${formatCount(total)} wait${addUp ? ':' : ','} ${listWords(parts)}${stood === '' ? '' : `, the first for ${stood}`}.`
}

/** The stop's last line, where the shape also waits itself (T2.2: its card says both). */
function waitsToo(stop: Stop, waiting: Waiting, ctx: SayContext): string {
  const own = waiting.waits.find((wait) => wait.at === stop.at && wait.end !== stop.at)
  if (!own) return ''
  if (own.cause === 'budget') return own.end === null ? 'It starts no more work.' : `It starts no more work: ${shape(ctx, own.end)} has spent its whole budget.`
  const many = standsAt(own)
  const work = `${countWork(ctx, own.cases, many, waiting.time)} ${many === 1 ? 'is' : 'are'}`
  if (own.line) return `It waits too: ${work} in line here${own.end === null ? '' : `, for ${shape(ctx, own.end)}`}.`
  return `It waits too: ${work} held here ${WAIT_WORDS[reasonOf(own.cause, false)]}.`
}

/**
 * The card of the shape that holds a budget which is spent (T2.3, T6.3). A budget that is the whole drawing's
 * (`Stop.whole`: its shape stands in no zone) stops every shape, and none of them is
 * named: "No more work starts anywhere." A budget that is spent inside a closed shape answers at its doorway
 * (`Stop.inner`): the doorway holds no budget, so the card names the shape inside that
 * does, with its sum, and where it is: "Inside Mail team: Monthly budget has spent its whole budget of $5".
 */
function budgetStop(stop: Stop, waiting: Waiting, ctx: SayContext): WaitCard {
  const stopped = stop.from.filter((id) => id !== stop.at)
  const lines: string[] = []
  if (stop.whole) lines.push('No more work starts anywhere.')
  else if (stopped.length > 0) lines.push(`${atStart(shapesOf(ctx, stopped))} ${stopped.length === 1 ? 'starts' : 'start'} no more work.`)
  if (stop.cases > 0) lines.push(`${countOf(stop.cases, 'piece of work', 'pieces of work')} ended over budget.`)
  const holds = stop.inner ?? stop.at
  const spent = `${atStart(shape(ctx, holds))} has spent its whole budget${budgetWords(ctx, holds, waiting.time)}`
  return { title: stop.inner === undefined ? spent : `Inside ${shape(ctx, stop.at)}: ${spent}`, lines }
}

/**
 * The card of a shape that holds work up (T6.3): "Reviewers holds up 403", then its cause and how the wait ends
 * ("Closed until Mon 09:00."), who waits ("403 pull requests wait in line, the first for 3.6 days: …") and, where
 * the shape also waits itself, that. The last line in a load with a bottleneck named is `sayPace`'s: the stage
 * adds it.
 */
export function sayStop(stop: Stop, waiting: Waiting, ctx: SayContext): WaitCard {
  if (stop.cause === 'budget') return budgetStop(stop, waiting, ctx)
  const now = waiting.time
  const name = atStart(shape(ctx, stop.at))
  const mine = waiting.waits.filter((wait) => wait.end === stop.at)
  const cases = [...new Set(mine.flatMap((wait) => wait.cases))]
  // Of a doorway whose shape inside never opens again, that shape is named: "… are held at Audit, which never opened again."
  const lines = [stop.ends === 'never' ? neverWords(ctx, stuckOf(stop.cause, false, true), stop.inner ?? stop.at, heldUp(stop)) : stopCause(stop, mine, cases, now, ctx)]
  if (stop.cause === 'closed' || stop.cause === 'full' || stop.cause === 'machine') {
    const who = whoWaits(stop, mine, now, ctx)
    if (who !== '') lines.push(who)
  }
  const too = waitsToo(stop, waiting, ctx)
  if (too !== '') lines.push(too)
  return { title: heldUp(stop) > 0 ? `${name} holds up ${formatCount(heldUp(stop))}` : `${name} holds work up`, lines: lines.slice(0, 3) }
}

/* ------------------------------------------------------------ a shape that waits */

/**
 * How long a wait is, for the title of one piece of work's wait. The lead alone: the whole wait, as its sign
 * says it ("2.6 days": a step jumps it), and "so far" only where the record ends first. In a load: how long so
 * far, where the moment is known. A wait of under a second says no length (`SAID_FROM`), so a hold that begins as
 * a run stalls is not titled "… waits for the other parts: 0 s so far".
 */
function lengthWords(wait: Wait, ctx: SayContext, now: Seconds | null): string {
  if (ctx.run.part === 'lead') {
    const whole = wait.ends === 'at' && wait.until !== null && wait.until <= ctx.run.ended
    const long = stoodWords((whole ? (wait.until ?? wait.since) : ctx.run.ended) - wait.since)
    return long === '' || whole ? long : `${long} so far`
  }
  const long = now === null ? '' : stoodWords(now - wait.since)
  return long === '' ? '' : `${long} so far`
}

function waitTitle(wait: Wait, ctx: SayContext, now: Seconds | null, many: number): string {
  const name = shape(ctx, wait.at)
  if (wait.cause === 'budget') return `${atStart(name)} starts no more work`
  if (wait.line) return `${formatCount(many)} ${waitVerb(many)} ${isPlace(ctx, wait.at) ? 'in' : 'in line at'} ${name}`
  const why = WAIT_WORDS[reasonOf(wait.cause, false)]
  if (many > 1) return `${formatCount(many)} wait at ${name} ${why}`
  const long = lengthWords(wait, ctx, now)
  // One colon a title: after "Inside:" (`insideTitle`) how long follows a comma.
  return `${atStart(name)} waits ${why}${long === '' ? '' : `${wait.inner === undefined ? ':' : ','} ${long}`}`
}

/**
 * "Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00.": where the ask of held work stands, and
 * what is the matter there. `whose`: the piece of work by name, under a title that counts more than this one wait
 * ("2 wait at Incident agent for an answer"), where "its" would be nobody's: "The ask of Signal 5 is being
 * answered at On-call: …".
 */
function askWords(wait: Wait, ctx: SayContext, now: Seconds | null, stop: Stop | undefined, many: number, whose: string | null = null): string {
  const last = wait.through[wait.through.length - 1]
  const asks = many > 1 ? 'Their asks' : whose === null ? 'Its ask' : `The ask of ${whose}`
  if (wait.end === null) {
    const answers = workedAt(wait)
    return `${asks} ${many > 1 ? 'are' : 'is'} being answered${answers === undefined ? '' : ` at ${shape(ctx, answers)}`}: nothing is in the way but time.`
  }
  const probably = wait.guess ? 'probably ' : ''
  const end = shape(ctx, endOf(wait) ?? wait.end)
  const where = last !== undefined && isPlace(ctx, last) ? `in ${shape(ctx, last)}, ${probably}for ${end}` : `${probably}in line at ${end}`
  const state = endState(wait, ctx, now, stop)
  return `${asks} ${many > 1 ? 'stand' : 'stands'} ${where}${state}.${endAfter(wait, ctx, now, stop, state)}`
}

/**
 * How many parts a join still waits for, and of how many: the reader's own numbers where it hands them on
 * (`Wait.missing` of `Wait.of`, of the oldest piece of work), else counted
 * from the record at the moment, where that is known.
 */
function partsCount(wait: Wait, ctx: SayContext, now: Seconds | null): { missing: number; all: number } | null {
  if (wait.missing !== undefined && wait.of !== undefined && wait.missing > 0 && wait.of >= wait.missing) return { missing: wait.missing, all: wait.of }
  return partsMissing(wait, ctx, now)
}

/** "1 of 3 is still at Security review": what a join still waits for; "1 of 3 is being worked on at Security review" where nothing is in its way but time. */
function partsWords(wait: Wait, ctx: SayContext, now: Seconds | null): string {
  const count = partsCount(wait, ctx, now)
  const missing = count === null ? 'a part is' : `${formatCount(count.missing)} of ${formatCount(count.all)} ${count.missing === 1 ? 'is' : 'are'}`
  if (wait.end === null) {
    const last = workedAt(wait)
    return `${missing} being worked on${last === undefined ? '' : ` at ${shape(ctx, last)}`}`
  }
  return `${missing} ${wait.guess ? 'probably ' : ''}still at ${shape(ctx, endOf(wait) ?? wait.end)}`
}

/** "A Cloud computer is starting for Task 12: about 40 s more.": a machine that is taken and only starts (T2.1). */
function startingWords(wait: Wait, ctx: SayContext, now: Seconds | null, whom: string): string {
  const lender = lenderOf(wait, ctx)
  const unit = lender === null ? 'a machine' : unitWords(shape(ctx, lender))
  const more = wait.until !== null && now !== null && wait.until > now ? `: about ${formatSpan(wait.until - now)} more` : ''
  return `${cap(unit)} is starting for ${whom}${more}.`
}

/** The first line of the card of a shape that waits: what for, and how the wait ends (T6.3). `many`: how many pieces of work the card says wait there. `named`: the card's title counts more work than this wait, so one piece of work is said by its name. */
function waitCause(wait: Wait, ctx: SayContext, now: Seconds | null, stop: Stop | undefined, many: number, named = false): string {
  const name = shape(ctx, wait.at)
  const probably = wait.guess ? 'probably ' : ''
  if (wait.line) {
    if (wait.end === null) return 'Nothing is in the way but time.'
    if (wait.end === wait.at) {
      // Of a line inside a doorway the shape inside is counted and named, as the doorway's own card has it (`stopCause`).
      const there = lineAt(wait)
      const own = wait.cause === 'closed' ? closedWords(ctx, wait.ends, wait.until) : takenWords(placesAt(ctx, there, now ?? wait.since), there === wait.at ? null : shape(ctx, there))
      return `${cap(own)}.${endAfter(wait, ctx, now, stop, own)}`
    }
    const end = shape(ctx, wait.end)
    const state = endState(wait, ctx, now, stop)
    if (!isPlace(ctx, wait.at)) return `Every place here is kept by work that ${probably}waits for ${end}${state}.${endAfter(wait, ctx, now, stop, state)}`
    const then = wait.ends === 'at' && wait.then !== null ? `, then ${shape(ctx, wait.then)} takes ${many === 1 ? 'it' : 'them'}` : ''
    return `${cap(`${probably}for ${end}`)}${state}${then}.${endAfter(wait, ctx, now, stop, state)}`
  }
  switch (wait.cause) {
    case 'machine': {
      // A machine that only starts: the work it starts for by name, as many as the card's title counts.
      if (wait.end === null) return startingWords(wait, ctx, now, namesOf(ctx, wait.cases, many))
      const lends = endOf(wait) ?? wait.end
      const lender = shape(ctx, lends)
      const closed = stop !== undefined && stop.cause === 'closed'
      // One colon a sentence: a lender that is closed with no hour to say is said after a comma.
      const state = closed ? `${lender} is ${closedWords(ctx, stop.ends, stop.until, true)}` : outWords(placesAt(ctx, lends, now ?? wait.since), THERE)
      return `${cap(`${probably}for ${unitWords(lender)}`)}: ${state}.${endAfter(wait, ctx, now, stop, state)}`
    }
    case 'answer':
      return askWords(wait, ctx, now, stop, many, named && many === 1 && wait.cases.length > 0 ? workNamed(ctx, wait.cases[0]) : null)
    case 'parts': {
      const held = many === 1 ? `${workNamed(ctx, wait.cases[0])} is` : `${countWork(ctx, wait.cases, many, now)} are`
      return `${held} held at ${name} ${WAIT_WORDS.parts}: ${partsWords(wait, ctx, now)}.`
    }
    default: {
      const how = endWords(ctx, wait.ends, wait.until, thenOf(wait))
      // A batch that fills: how many are here of how many it gathers ("12 of 20").
      const gathers = wait.cause === 'batch' ? batchOf(wait.at, [wait], ctx) : 0
      const held = `${gathers > 0 ? `${formatCount(many)} of ${formatCount(gathers)}` : countWork(ctx, wait.cases, many, now)} ${many === 1 ? 'is' : 'are'}`
      return `${held} held at ${name} ${WAIT_WORDS[reasonOf(wait.cause, false)]}${how === '' ? '' : `, ${how}`}.`
    }
  }
}

/**
 * Who waits, on the card of a shape where several pieces of work wait (T2.5: "the three oldest that wait and 37
 * more"; T12's check 5): "The first for 6.8 h: Email 12, Email 15, Email 19 and 80 more." How long is said where
 * the moment is known. Empty for one piece of work (the card is its own), and where the first line names them.
 */
function whoStands(wait: Wait, ctx: SayContext, now: Seconds | null, many: number): string {
  if (many < 2 || wait.cases.length === 0) return ''
  // A machine that only starts is said of the work it starts for, by name.
  if (!wait.line && wait.cause === 'machine' && wait.end === null) return ''
  // The first of all that the card counts, the work under the bar with it: one length whatever work is followed.
  const front = frontOf(wait)
  const stood = now === null ? '' : stoodWords(now - front.since)
  return `The first${stood === '' ? '' : ` for ${stood}`}: ${namesOf(ctx, front.cases, many)}.`
}

/** "Meanwhile it keeps its place and a Cloud computer.": what waiting work keeps (T2.5). Empty when it keeps nothing. */
function keepsWords(wait: Wait, ctx: SayContext, count: number): string {
  const many = count > 1
  const kept: string[] = []
  if (wait.keeps.includes(wait.at)) kept.push(many ? 'their places' : 'its place')
  for (const id of wait.keeps) if (id !== wait.at) kept.push(unitWords(shape(ctx, id)))
  if (kept.length === 0) return ''
  return many ? `Meanwhile they keep ${listWords(kept)}${kept.length > 1 || !wait.keeps.includes(wait.at) ? ' each' : ''}.` : `Meanwhile it keeps ${listWords(kept)}.`
}

/** "28 events ended here, over budget.": how many pieces of work ended at a shape over budget up to a moment, and of which kinds. Empty for none, and where the moment is not known. */
function overBudget(wait: Wait, ctx: SayContext, now: Seconds | null): string {
  if (now === null) return ''
  const kinds = new Set<WorkKindId>()
  let count = 0
  for (const work of ctx.reader.cases()) {
    if (work.at !== wait.at || work.outcome !== 'overBudget' || work.ended === null || work.ended > now) continue
    count++
    kinds.add(work.endedAs)
  }
  return count === 0 ? '' : `${workWords(ctx.graph, kinds, count)} ended here, over budget.`
}

/**
 * The card of a wait that is over at the moment in hand (T2.6: what held the lead stays on the drawing after it
 * has passed, with how long): what held it, in the one sentence that has no tense ("Held at Lead agent for an
 * answer: 2.6 days"), and the way between ("By way of Ask a person and Inbox. Until Mon 09:00, then Reviewer.").
 * So the card of a sign that was left behind never says "is closed until" of an hour that has passed.
 */
function pastCard(wait: Wait, ctx: SayContext): WaitCard {
  const held = sayHeld(wait, ctx).replace(/\.$/, '')
  if (wait.inner === undefined) return { title: held, lines: sayTie(wait, ctx).lines }
  // After "Inside:" this file's own first word follows in lower case, and how long (after the sentence's last colon, its own) a comma: "Inside: held at CI pipeline for the other parts, 6 min".
  const cut = held.lastIndexOf(': ')
  const said = `${held.charAt(0).toLowerCase()}${cut < 0 ? held.slice(1) : `${held.slice(1, cut)}, ${held.slice(cut + 2)}`}`
  return { title: insideTitle(wait, said), lines: sayTie(wait, ctx).lines }
}

/** The card of a shape that waits, with the reader's whole answer of that moment when it is at hand (its time, and what it says of the shape the chain ends at). `named`: as `waitCause` has it. */
function waitCard(wait: Wait, ctx: SayContext, waiting: Waiting | null, named = false): WaitCard {
  if (waiting !== null && wait.cause !== 'budget' && wait.ends === 'at' && wait.until !== null && wait.until <= waiting.time) return pastCard(wait, ctx)
  const now = waiting === null ? null : waiting.time
  const end = wait.end
  const stop = waiting === null || end === null ? undefined : waiting.stops.find((one) => one.at === end)
  const many = standsAt(wait)
  const title = insideTitle(wait, waitTitle(wait, ctx, now, many))
  if (wait.cause === 'budget') {
    const spent = end === null ? 'The budget is spent.' : `${atStart(shape(ctx, end))} has spent its whole budget${budgetWords(ctx, end, now ?? wait.since)}.`
    const over = overBudget(wait, ctx, now)
    return { title, lines: over === '' ? [spent] : [spent, over] }
  }
  const lines = [wait.ends === 'never' ? neverWords(ctx, stuckOfWait(wait), lineAt(wait), many) : waitCause(wait, ctx, now, stop, many, named)]
  const who = whoStands(wait, ctx, now, many)
  if (who !== '') lines.push(who)
  const keeps = keepsWords(wait, ctx, many)
  if (keeps !== '') lines.push(keeps)
  return { title, lines }
}

/**
 * The other waits at the shape of one, at a moment: work that stands still there for another end (a machine that
 * only starts beside those that wait for one; an ask that is being answered beside those that stand in an inbox).
 * The stage draws one sign a shape and counts all of them beside it. Never a line at the shape that holds it up
 * (that is the shape's own stop) and never a budget's (nothing is held there).
 */
function othersAt(wait: Wait, waiting: Waiting): Wait[] {
  if (wait.cause === 'budget' || wait.end === wait.at || !waiting.waits.includes(wait)) return []
  return waiting.waits.filter((one) => one !== wait && one.at === wait.at && one.end !== one.at && one.cause !== 'budget')
}

/**
 * Which of the waits at one shape leads its card (`shapeCard`): the one most work is in; of equals the one that
 * began first; of those the one whose first piece of work entered first, then by what they wait for. An order of
 * the waits themselves, so that the card is the same whichever of them is handed in.
 */
function leadsBefore(a: Wait, b: Wait): number {
  const first = (wait: Wait): number => wait.cases[0] ?? Number.MAX_SAFE_INTEGER
  return standsAt(b) - standsAt(a) || a.since - b.since || first(a) - first(b) || (a.end ?? '').localeCompare(b.end ?? '') || a.cause.localeCompare(b.cause) || Number(b.line) - Number(a.line)
}

/** One line for another wait at the same shape, with the work it is of: "A Cloud computer is starting for Task 268 and Task 269: about 1.8 s more.", "Signal 54 waits too: its ask is being answered at Reviewer." */
function alsoWaits(other: Wait, ctx: SayContext, now: Seconds): string {
  const many = standsAt(other)
  if (!other.line && other.cause === 'machine' && other.end === null) return startingWords(other, ctx, now, namesOf(ctx, other.cases, many))
  const who = other.cases.length > 0 && many <= NAMED ? namesOf(ctx, other.cases, many) : countWork(ctx, other.cases, many, now)
  const verb = `${waitVerb(many)} too`
  if (other.end === null) {
    const last = workedAt(other)
    const where = last === undefined ? '' : ` at ${shape(ctx, last)}`
    if (!other.line && other.cause === 'answer') return `${who} ${verb}: ${many === 1 ? 'its ask is' : 'their asks are'} being answered${where}.`
    return `${who} ${verb}: nothing is in the way but time.`
  }
  return `${who} ${verb}, ${other.line ? WAIT_WORDS.line : WAIT_WORDS[reasonOf(other.cause, false)]}, ${other.guess ? 'probably ' : ''}for ${shape(ctx, endOf(other) ?? other.end)}.`
}

/**
 * The card of a shape where work waits for more than one thing at a moment
 * (one number on one screen, "a waits sign and its card say it"). The sign beside the shape counts all the work
 * that stands still there, so the card's title does: "733 wait at Swarm for a machine" where 731 wait for a
 * machine and one is starting for two more. Its lines are those of the wait most work is in (the cause and how it
 * ends; who waits), then one line for the other ("A Cloud computer is starting for Task 268 and Task 269: about
 * 1.8 s more."); what is kept meanwhile only where a line is left. The same card whichever of the waits is handed
 * in: where two count the same and began together, the one whose first piece of work entered first leads
 * (`leadsBefore`). A leading wait of one piece of work says it by name, since the title counts more ("The ask of
 * Signal 5 is being answered at On-call: …" under "2 wait at Incident agent for an answer").
 */
function shapeCard(wait: Wait, others: readonly Wait[], ctx: SayContext, waiting: Waiting): WaitCard {
  const all = [wait, ...others].sort(leadsBefore)
  const main = all[0]
  const rest = all.slice(1)
  const now = waiting.time
  // Every piece of work once: those whose wait is told, and those that stand there under the bar.
  const told = new Set(all.flatMap((one) => one.cases))
  const total = told.size + all.reduce((sum, one) => sum + standsAt(one) - one.cases.length, 0)
  const named = standsAt(main) === 1 && total > 1
  const own = waitCard(main, ctx, waiting, named)
  const alike = rest.every((one) => one.line === main.line && reasonOf(one.cause, one.line) === reasonOf(main.cause, main.line))
  const title = insideTitle(main, alike ? waitTitle(main, ctx, now, total) : `${formatCount(total)} ${waitVerb(total)} at ${shape(ctx, main.at)}`)
  const also = rest.length === 1 ? alsoWaits(rest[0], ctx, now) : `${formatCount(total - standsAt(main))} more wait here, each for something else.`
  // The cause and who waits, as the wait's own card has them; what is kept meanwhile gives way to the other wait.
  const keeps = keepsWords(main, ctx, standsAt(main))
  const lines = own.lines.filter((line) => line !== keeps)
  // "Meanwhile it keeps …" is of one piece of work: not said under a title that counts more, where "it" would be nobody's.
  return { title, lines: [...lines.slice(0, 2), also, ...(keeps === '' || named ? [] : [keeps])].slice(0, 3) }
}

/**
 * The card of a shape where work waits (T6.3): "33 wait in Inbox", "For Reviewer, which is closed until Mon
 * 09:00, then Reviewer takes them." and who waits, the three oldest by name ("The first for 2.6 days: Pull
 * request 12, Pull request 13, Pull request 14 and 30 more."); "Lead agent waits for an answer: 2.6 days so
 * far", "Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00." and "Meanwhile it keeps its
 * place and a Cloud computer."; "Mail agent starts no more work" and "Monthly budget has spent its whole budget
 * of $500." Three lines at the most: the cause and how the wait ends, who waits, what is kept meanwhile.
 *
 * `waiting`: the reader's whole answer of the moment the wait was read at. With it the
 * card says what needs the moment: how long so far in a load, "about 40 s more" of a machine that starts, how
 * many parts are still to come, what ended over budget up to then; and what is the matter where the chain ends
 * is the reader's own word for that shape. Without it those are left out, and held work is said to wait for a
 * closed shape where the hour its wait ends is the hour that shape opens. A wait that is over at that moment (a
 * sign the lead left behind) is said as what held the work, with no tense: "Held at Lead agent for an answer: 2.6
 * days" and the way between. Where work waits at the shape for more than one thing at that moment, the card is
 * the shape's (`shapeCard`): its title counts all of it, as the sign beside the shape does, and one line says the
 * other wait.
 */
export function sayWait(wait: Wait, ctx: SayContext, waiting?: Waiting): WaitCard {
  const others = waiting === undefined ? [] : othersAt(wait, waiting)
  return waiting !== undefined && others.length > 0 ? shapeCard(wait, others, ctx, waiting) : waitCard(wait, ctx, waiting ?? null)
}

/**
 * The card of the way between what waits and what holds it up (T6.3): "Lead agent waits for Reviewer", and "By
 * way of Ask a person and Inbox. Until Mon 09:00, then Reviewer."
 */
export function sayTie(wait: Wait, ctx: SayContext): WaitCard {
  // A budget holds no work and nothing waits "for" it: its arc says what the stopped shape's own card says.
  if (wait.cause === 'budget') return waitCard(wait, ctx, null)
  const from = atStart(shape(ctx, wait.at))
  const title =
    wait.end === null || wait.end === wait.at
      ? `${from} waits ${WAIT_WORDS[reasonOf(wait.cause, wait.line)]}`
      : `${from} ${wait.guess ? 'probably ' : ''}waits for ${shape(ctx, wait.end)}`
  // With no end, the last shape on the way is where somebody is at work on it: no way-point, and said by the wait's own card.
  const way = wait.end === null ? wait.through.slice(0, -1) : wait.through
  const said: string[] = []
  if (way.length > 0) said.push(`By way of ${listWords(way.map((id) => shape(ctx, id)))}.`)
  if (wait.ends === 'never') said.push(neverWords(ctx, stuckOfWait(wait), lineAt(wait), standsAt(wait)))
  else {
    const how = endWords(ctx, wait.ends, wait.until, thenOf(wait))
    if (wait.end === null) said.push(`Nothing is in the way but time${how === '' ? '' : `: ${how}`}.`)
    else if (how !== '') said.push(`${cap(how)}.`)
  }
  return { title, lines: said.length > 0 ? [said.join(' ')] : [] }
}

/**
 * What held one piece of work, in one sentence: "Held at Wait for documents for a timer: 1 day.", "In line at
 * Reviewer for opening hours: 2.1 days.", "In Inbox for Reviewer: 2.6 days." How long is the whole wait; "so
 * far" where the record ends before the wait does.
 */
export function sayHeld(wait: Wait, ctx: SayContext): string {
  const name = shape(ctx, wait.at)
  const whole = wait.ends === 'at' && wait.until !== null && wait.until <= ctx.run.ended
  const long = whole ? formatSpan(Math.max(0, (wait.until ?? wait.since) - wait.since)) : `${formatSpan(Math.max(0, ctx.run.ended - wait.since))} so far`
  const reason = reasonOf(wait.cause, wait.line)
  let where: string
  if (!wait.line) where = `Held at ${name} ${WAIT_WORDS[reason]}`
  else if (isPlace(ctx, wait.at)) where = wait.end !== null && wait.end !== wait.at ? `In ${name} for ${shape(ctx, wait.end)}` : `In ${name}`
  else where = reason === 'line' ? `In line at ${name}` : `In line at ${name} ${WAIT_WORDS[reason]}`
  return `${where}: ${long}.`
}

/* ------------------------------------------------------------ one piece of work */

/** The wait a piece of work is in at a moment: where it is held itself before where its ask stands in line. */
function waitOfWork(caseId: number, waiting: Waiting): Wait | undefined {
  let found: Wait | undefined
  for (const wait of waiting.waits) {
    if (!wait.cases.includes(caseId)) continue
    if (!wait.line) return wait
    found ??= wait
  }
  return found
}

/**
 * How much work stands before a piece of work in the line at a shape, at a moment: its place in the reader's own
 * picture of the diagram that shape is in, where the work that is followed always has its true place (0: it is
 * next). The one reading Observe's card has (`aheadInLine` of its card), so that the two cards say one number on
 * one screen. It is never the work's place among `Wait.cases`: those are the waits that are TOLD (the bar of
 * T2.1 is on a wait's whole length, so the front of a line, which goes on soonest, is what is left out), and work
 * that is followed is added at their end. Null where the picture has no such place (a line inside a closed shape
 * whose doorway answers for it): the sentence then says where the work is and counts nothing.
 */
function aheadOf(caseId: number, at: StationId, time: Seconds, ctx: SayContext): number | null {
  const station = ctx.graph.stations.get(at)
  if (!station) return null
  // A card that shows asks again a few times a second: the same question of the same record is answered once.
  const key = `${caseId}|${at}|${time}|${ctx.run.spans.length}`
  const last = lastPlace.get(ctx.reader)
  if (last !== undefined && last.key === key) return last.ahead
  const frame = ctx.reader.frameAt({ at: 'time', time, glide: 0 }, { scope: station.parent ?? '', follow: caseId })
  let ahead: number | null = null
  for (const item of frame.resting) {
    if (!item.followed || item.doing !== 'waiting' || item.nodeId !== station.nodeId) continue
    // The piece of work itself, before an ask of it that stands in the same line.
    if (!item.call) {
      ahead = item.slot
      break
    }
    ahead ??= item.slot
  }
  lastPlace.set(ctx.reader, { key, ahead })
  return ahead
}

/** The last place in a line asked of each reader (`aheadOf`), with what was asked. */
const lastPlace = new WeakMap<SayContext['reader'], { key: string; ahead: number | null }>()

/** "In line at Reviewers, 86 ahead of it"; "Held at Swarm for a machine". `time`: the moment the wait was read at. */
function whereWork(wait: Wait, caseId: number, time: Seconds, ctx: SayContext): string {
  const name = shape(ctx, wait.at)
  if (wait.cause === 'budget') return `At ${name}, which starts no more work`
  if (!wait.line) return `Held at ${name} ${WAIT_WORDS[reasonOf(wait.cause, false)]}`
  const where = `${isPlace(ctx, wait.at) ? 'In' : 'In line at'} ${name}`
  const ahead = aheadOf(caseId, wait.at, time, ctx)
  return ahead === null ? where : `${where}, ${ahead < 0.5 ? 'nothing' : formatCount(ahead)} ahead of it`
}

/** "Reviewers is closed until Mon 09:00.": why a piece of work waits, as a sentence of its own. Empty where nothing more can be said. */
function whyWork(wait: Wait, waiting: Waiting, ctx: SayContext): string {
  const now = waiting.time
  const end = wait.end
  const stop = end === null ? undefined : waiting.stops.find((one) => one.at === end)
  // The shape that holds the work up, as it is named and as its places are counted: the shape inside, where a doorway answers for it (`endOf`).
  const holds = endOf(wait)
  if (wait.ends === 'never') return `It is ${stuckWords(stuckOfWait(wait), shape(ctx, lineAt(wait)), 1)}.`
  if (wait.cause === 'budget') return end === null ? 'The budget is spent.' : `${atStart(shape(ctx, end))} has spent its whole budget${budgetWords(ctx, end, now)}.`
  if (wait.line) {
    if (end === null || holds === null) return ''
    const there = atStart(shape(ctx, holds))
    if (end !== wait.at && !isPlace(ctx, wait.at)) return `Every place here is kept by work that ${wait.guess ? 'probably ' : ''}waits for ${shape(ctx, end)}${endState(wait, ctx, now, stop)}.`
    if (wait.cause === 'closed') return `${there} is ${closedWords(ctx, wait.ends, wait.until)}.`
    return `${cap(takenWords(placesAt(ctx, holds, now), holds === wait.at ? null : shape(ctx, holds)))}.${stop ? freeWords(stop.free, now) : ''}`
  }
  switch (wait.cause) {
    case 'machine': {
      if (end === null || holds === null) return startingWords(wait, ctx, now, 'it')
      if (stop && stop.cause === 'closed') return `${atStart(shape(ctx, holds))} is ${closedWords(ctx, stop.ends, stop.until)}.`
      return `${cap(outWords(placesAt(ctx, holds, now), shape(ctx, holds)))}.${stop ? freeWords(stop.free, now) : ''}`
    }
    case 'answer':
      return askWords(wait, ctx, now, stop, 1)
    case 'parts':
      return `${cap(partsWords(wait, ctx, now))}.`
    default: {
      const how = endWords(ctx, wait.ends, wait.until, thenOf(wait))
      return how === '' ? '' : `${cap(how)}.`
    }
  }
}

/**
 * The line more on the card of a piece of work that stands still (T6.3): "In line at Reviewers, 86 ahead of it.
 * Reviewers is closed until Mon 09:00." Of a wait that never ends in this run, the findings' one sentence. Null
 * when it does not wait at that moment.
 */
export function sayWorkWaits(caseId: number, waiting: Waiting, ctx: SayContext): string | null {
  const wait = waitOfWork(caseId, waiting)
  if (!wait) return null
  // A wait that never ends is one sentence, in the findings' words, which name the place themselves: "Held at Join for parts that never came."
  if (wait.ends === 'never') return `${cap(stuckWords(stuckOfWait(wait), shape(ctx, lineAt(wait)), 1))}.`
  const why = whyWork(wait, waiting, ctx)
  const where = whereWork(wait, caseId, waiting.time, ctx)
  return why === '' ? `${where}.` : `${where}. ${why}`
}

/**
 * Why a piece of work waits, alone: the second sentence of `sayWorkWaits` ("Reviewers is closed until Mon
 * 09:00."), for a card that already says where the work is and for how long (Observe's, T2.6). Null when it does
 * not wait at that moment, or nothing more can be said.
 */
export function sayWorkCause(caseId: number, waiting: Waiting, ctx: SayContext): string | null {
  const wait = waitOfWork(caseId, waiting)
  const why = wait ? whyWork(wait, waiting, ctx) : ''
  return why === '' ? null : why
}

/* --------------------------------------------------- the legend, and the text */

/** ", the first until Mon 20:05": until when work that is held at its own shape stays, where an hour says so; of one piece of work, ", until Mon 20:05". */
function untilWords(stop: Stop, ctx: SayContext): string {
  return stop.ends === 'at' && stop.until !== null ? `, ${heldUp(stop) === 1 ? '' : 'the first '}until ${formatClock(ctx.run, stop.until)}` : ''
}

/** A stop's cause in a few words, as it follows a colon: "closed until Mon 09:00", "all 100 machines are out", "held for the rest of a batch of 20, the first until Mon 10:00". `waits`: the waits of that moment. */
function shortCause(stop: Stop, waits: readonly Wait[], now: Seconds, ctx: SayContext): string {
  switch (stop.cause) {
    case 'closed':
      return closedWords(ctx, stop.ends, stop.until, true)
    // Of a doorway the shape inside is counted and named, as its card has it (`stopCause`).
    case 'full':
      return takenWords(placesAt(ctx, stop.inner ?? stop.at, now), stop.inner === undefined ? null : shape(ctx, stop.inner))
    case 'machine':
      return outWords(placesAt(ctx, stop.inner ?? stop.at, now), stop.inner === undefined ? null : shape(ctx, stop.inner))
    case 'timer':
      return `held on purpose${untilWords(stop, ctx)}`
    case 'batch': {
      // As the status bar says it (`heldOnce`): the count stands before the colon already, so it is not said again (T6).
      const gathers = batchOf(stop.at, waits, ctx)
      return `held ${WAIT_WORDS.batch}${gathers > 0 ? ` of ${formatCount(gathers)}` : ''}${untilWords(stop, ctx)}`
    }
    default:
      return WAIT_WORDS[reasonOf(stop.cause, false)]
  }
}

/**
 * The legend's sentence, in its plate alone (T2.5). `pace`: the stop is the bottleneck: "Reviewers sets the pace:
 * 403 wait, closed until Mon 09:00."; else "Cloud computers holds up 733: all 100 machines are out." A wait that
 * never ends is said in the findings' words, and a budget that is spent as its card says it: it holds no work,
 * it turns work away ("Monthly budget has spent its whole budget of $500: Mail agent starts no more work."; of
 * a budget that is the whole drawing's, "…: no more work starts anywhere."). Of a doorway whose shape inside
 * never opens again the sentence names both, the doorway that wears the sign first: "Release checks holds up 3:
 * held at Audit, which never opened again."
 */
export function sayLegend(stop: Stop, waiting: Waiting, ctx: SayContext, pace: boolean): string {
  if (stop.ends === 'never') {
    const reason = stuckOf(stop.cause, false, true)
    if (stop.inner === undefined) return neverWords(ctx, reason, stop.at, heldUp(stop))
    const stuck = Math.max(1, heldUp(stop))
    return `${atStart(shape(ctx, stop.at))} holds up ${formatCount(stuck)}: ${stuckWords(reason, shape(ctx, stop.inner), stuck)}.`
  }
  if (stop.cause === 'budget') return sayInOne(budgetStop(stop, waiting, ctx))
  const name = atStart(shape(ctx, stop.at))
  const cause = shortCause(stop, waiting.waits, waiting.time, ctx)
  const many = heldUp(stop)
  if (pace) return `${name} sets the pace: ${many > 0 ? `${formatCount(many)} ${waitVerb(many)}, ` : ''}${cause}.`
  return `${many > 0 ? `${name} holds up ${formatCount(many)}` : `${name} holds work up`}: ${cause}.`
}

/** How a first line of this file begins when it does not begin with a name or a number: only these are set in lower case after a colon. */
const OPENERS = /^(Closed|All|Its|Every|For|Probably|Nothing|Their|The|A|An|One|By|Until|Still|Not|No)[ :]/
/** The first lines of this file that begin with a shape's name, by how they end (a budget's two rows): "The ledger has spent its whole budget of $500." keeps its capital. */
const NAMED_FIRST = /( starts? no more work| has spent its whole budget( of .+)?)\.$/

/** How a first line says where the work it counts stands, before the shape's name: as `stopCause` and the findings' `stuckWords` write it ("40 tasks are held at Wait for documents on purpose, …"). */
const STANDS = ['held', 'in line', 'still'] as const
/** As `sayStop` writes its title between the shape and the count. */
const HOLDS_UP = ' holds up '
/** A title of `waitTitle` that counts the work at a shape: "3 wait in line at Audit", "33 wait in Inbox", "3 wait at Join for the other parts". */
const WAITS_AT = /^([\d,]+) waits? (?:in line at|in|at) (.+)$/

/** The count and the shape a card's title says: "Audit holds up 3", "3 wait in line at Audit", "3 wait at Join for the other parts" (`why`: the title's own why). Null for every other title. */
function titleSays(title: string): { name: string; count: string; why?: string } | null {
  if (title.includes(': ')) return null
  const cut = title.lastIndexOf(HOLDS_UP)
  if (cut > 0) return { name: title.slice(0, cut), count: title.slice(cut + HOLDS_UP.length) }
  const waits = WAITS_AT.exec(title)
  if (waits === null) return null
  // "… at Join for the other parts": the title's own why is not of the name.
  const why = Object.values(WAIT_WORDS).find((words) => waits[2].endsWith(` ${words}`))
  return why === undefined ? { name: waits[2], count: waits[1] } : { name: waits[2].slice(0, -why.length - 1), count: waits[1], why }
}

/**
 * The one sentence of a card whose first line says its title's count and its shape again. Work held by a timer,
 * for the rest of a batch or after a crash stands at the very shape that holds it ("Wait for documents holds up
 * 40" and "40 tasks are held at Wait for documents on purpose, the first until Mon 20:05."), and a wait that
 * never ends is said in the findings' words, which count and name the place themselves ("Audit holds up 3" and "3
 * pieces of work are held at Audit, which never opened again."). Nothing is said twice (T6): the title, then why
 * and until when, as the legend's sentence has it: "Wait for documents holds up 40: held on purpose, the first
 * until Mon 20:05."; of a batch with how many it gathers: "Batch holds up 2: held for the rest of a batch of 20,
 * the first until Mon 10:00."; of a run that stalled: "Audit holds up 3: it never opened again.", "3 wait at Join
 * for the other parts: held for parts that never came.", "3 wait in Inbox: nothing takes them." One colon a
 * sentence. Null for every other card.
 *
 * The card of a doorway (a title that begins "Inside:") is read past that word, and what follows the title
 * follows a comma, the sentence's one colon being the title's: "Inside: 3 wait at Release checks for the other
 * parts, held for parts that never came." Where the line names the shape inside, that is what is said after the
 * count: "Inside: Release checks holds up 3, held at Audit, which never opened again."; with no "Inside:" in
 * front (the text of a moment) "Release checks holds up 3: held at Audit, which never opened again."
 */
function heldOnce(title: string, first: string): string | null {
  const inside = title.startsWith(INSIDE)
  const says = titleSays(inside ? title.slice(INSIDE.length) : title)
  if (says === null || !first.startsWith(`${says.count} `) || !first.endsWith('.')) return null
  const join = inside ? ',' : ':'
  for (const how of STANDS) {
    const stands = ` ${how} at ${says.name}`
    const at = first.indexOf(stands)
    // "40 tasks are", "2 of 20 are", "1 piece of work is": what stands before where it stands.
    const counted = at < 0 ? '' : first.slice(0, at)
    if (!/ (is|are)$/.test(counted)) continue
    const rest = first.slice(at + stands.length)
    let said: string
    // After the comma of a doorway's sentence the line's own "which …" and "where …" stand as they are.
    if (rest.startsWith(', which ')) said = inside ? rest.slice(2) : `it ${rest.slice(', which '.length)}`
    else if (rest.startsWith(', where ')) said = inside ? rest.slice(2) : rest.slice(', where '.length)
    else if (rest === '.') said = `${how} there.`
    else if (rest.startsWith(' ') && how === 'held') {
      const why = rest.slice(1)
      // "2 of 20 are": how many the batch gathers goes with the batch.
      const of = /^[\d,]+ of ([\d,]+) (is|are)$/.exec(counted)
      said = `held ${of !== null && why.startsWith(WAIT_WORDS.batch) ? `${WAIT_WORDS.batch} of ${of[1]}${why.slice(WAIT_WORDS.batch.length)}` : why}`
      // Behind "Inside:" the title's own why is not said a second time ("… for the other parts, 1 of 2 is being worked on at Tests."): what the line says after it is.
      if (inside && says.why !== undefined && why.startsWith(says.why)) said = why.slice(says.why.length).replace(/^[:,]? ?/, '')
    } else continue
    return said === '.' ? `${title}.` : `${title}${join} ${said.replace(': ', ', ')}`
  }
  // The line names another shape than the title: the shape inside a doorway. The count once, then where the work stands and why, as the line has them.
  const elsewhere = /^[^.:]+? (?:is|are) ((?:held|in line|still) at .+)$/.exec(first)
  return elsewhere === null ? null : `${title}${join} ${elsewhere[1].replace(': ', ', ')}`
}

/**
 * A card as one sentence, as the status bar says it (T6.3): the title and the first line, "Reviewers holds up
 * 403: closed until Mon 09:00." A first line that begins with a name keeps its capital ("Mail agent starts no
 * more work: Monthly budget has spent its whole budget of $500."), also a name that begins as this file's own
 * lines do ("…: The ledger has spent its whole budget of $500."). Where the title or the line has a colon of
 * its own the title ends as a sentence, so that no sentence has two ("Lead agent waits for an answer: 2.6 days
 * so far. Its ask stands in Inbox, …", "Coding agents holds up 186. All 6 places are taken: Ticket 310, …").
 * Where the first line says the title's count and shape again (a timer, a batch, a crash, a wait that never
 * ends), each is said once (`heldOnce`), also behind the "Inside:" of a doorway's card.
 */
export function sayInOne(card: WaitCard): string {
  const first = card.lines[0]
  if (card.title === '') return first ?? ''
  if (first === undefined) return `${card.title}.`
  const once = heldOnce(card.title, first)
  if (once !== null) return once
  // One colon a sentence: where the title or the line has one of its own, the title ends as a sentence.
  if (card.title.includes(': ') || first.includes(': ')) return `${card.title}. ${first}`
  return `${card.title}: ${OPENERS.test(first) && !NAMED_FIRST.test(first) ? `${first.charAt(0).toLowerCase()}${first.slice(1)}` : first}`
}

/**
 * What waits at a moment, as text (T9.1): "Waiting at Sat 08:45 (431,100 s in):" and a line for each shape that
 * holds work up, in the hover's own sentences, then one for each wait that nothing holds up but time. For a
 * person the moment is said as a clock alone: no seconds.
 */
export function waitingText(waiting: Waiting, ctx: SayContext, opts: { for: 'agent' | 'person' }): string {
  const at = `${formatClock(ctx.run, waiting.time)}${opts.for === 'agent' ? ` (${formatCount(waiting.time)} s in)` : ''}`
  const stops = new Set(waiting.stops.map((stop) => stop.at))
  const lines: string[] = []
  for (const stop of waiting.stops) {
    const card = sayStop(stop, waiting, ctx)
    lines.push([sayInOne(card), ...card.lines.slice(1)].join(' '))
  }
  for (const wait of waiting.waits) {
    if (wait.end !== null && stops.has(wait.end)) continue
    const card = waitCard(wait, ctx, waiting)
    lines.push([sayInOne(card), ...card.lines.slice(1)].join(' '))
  }
  if (lines.length === 0) return `Nothing waits at ${at}.`
  return [`Waiting at ${at}:`, ...lines.map((line) => `  - ${line}`)].join('\n')
}
