import { workKind } from '../../model/factory'
import type { ArchDocument, FactoryRun, ScenarioClock, Seconds, WorkKind, WorkKindId } from '../../model/types'
import type { FactoryGraph } from '../engine'

/**
 * How things are said in the AI factory interface: every time, sum of money, count of tokens, outcome and kind
 * of work on the screen goes through here, so that a duration never reads two ways on one screen
 * (docs/design/ai-factory-core.md, 4.2). Pure: no React, no stores.
 */

const MINUTE = 60
const HOUR = 3600
const DAY = 86_400

/** A number with at most `places` decimals and no zeros trailing after them: 2.5, 3, 0.05. */
function trim(value: number, places: number): string {
  const text = value.toFixed(places)
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text
}

/** 1250 as "1,250". */
function grouped(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** A whole count, its thousands grouped: "774", "1,250", "57,567". A count that is not a number reads as a dash. */
export function formatCount(value: number): string {
  return Number.isFinite(value) ? grouped(value) : '–'
}

/**
 * An average of a count, which is seldom whole: "1.2", "0.5", "2", as in "1.2 times for each one done". Under
 * ten one decimal is kept, with no zero trailing; from ten up it is whole, its thousands grouped ("12",
 * "1,250"), as a count is. Under a tenth the first digits that say something are kept, as for a sum under a
 * cent: two of them, down to four decimals ("0.043", "0.0012", "0.0001"), so that a small average does not read
 * as none; what is smaller still reads "0". An average that is not a number reads as a dash.
 */
export function formatAverage(value: number): string {
  if (!Number.isFinite(value)) return '–'
  if (value < 0) {
    // Less than nothing keeps its sign, but for what reads "0".
    const said = formatAverage(-value)
    return said === '0' ? said : `-${said}`
  }
  if (value >= 9.95) return grouped(value)
  if (value >= 0.095) return String(Math.round(value * 10) / 10)
  const small = Number(value.toPrecision(2))
  return small < 0.00005 ? '0' : trim(small, 4)
}

/**
 * A length of time: "42 s", "3 min", "2.5 h", "3 days". The unit is the largest one the time fills once it is
 * rounded, so 59 s stays seconds and 60 s is "1 min"; under ten of a unit one decimal is kept ("1.5 h"), and
 * under a second two ("0.05 s"). A time that is not a number reads as a dash.
 */
export function formatSpan(seconds: Seconds): string {
  if (!Number.isFinite(seconds)) return '–'
  if (seconds < 0) return `-${formatSpan(-seconds)}`
  if (seconds < 0.995) return `${trim(seconds, 2)} s`
  if (seconds < 9.95) return `${trim(seconds, 1)} s`
  if (Math.round(seconds) < MINUTE) return `${Math.round(seconds)} s`
  const minutes = seconds / MINUTE
  if (minutes < 9.95) return `${trim(minutes, 1)} min`
  if (Math.round(minutes) < 60) return `${Math.round(minutes)} min`
  const hours = seconds / HOUR
  if (hours < 9.95) return `${trim(hours, 1)} h`
  if (Math.round(hours) < 24) return `${Math.round(hours)} h`
  const days = seconds / DAY
  const text = days < 9.95 ? trim(days, 1) : grouped(days)
  return `${text} ${text === '1' ? 'day' : 'days'}`
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

/**
 * The day and the hour a moment of a run falls on: "Mon 09:42". The scenario's clock says which weekday and
 * hour the run starts on; `time` is seconds into the run. Also takes a scenario, or the clock itself.
 */
export function formatClock(run: Pick<FactoryRun, 'scenario'> | { clock: ScenarioClock } | ScenarioClock, time: Seconds): string {
  const clock = clockOf(run)
  const startDay = Number.isFinite(clock.day) ? clock.day : 0
  const total = Math.floor(sinceMidnight(clock, time) / MINUTE)
  const days = Math.floor(total / (24 * 60))
  const inDay = total - days * 24 * 60
  const weekday = WEEKDAYS[(((Math.floor(startDay) + days) % 7) + 7) % 7]
  const hh = String(Math.floor(inDay / 60)).padStart(2, '0')
  const mm = String(inDay % 60).padStart(2, '0')
  return `${weekday} ${hh}:${mm}`
}

/**
 * A moment of a run to the second: "Mon 09:00:35". What `formatClock` says, with the second after it, for what
 * is seconds apart: a read and a write of a store, the visits of a log that each take less than a minute. Takes
 * what `formatClock` takes.
 */
export function clockToSecond(run: Pick<FactoryRun, 'scenario'> | { clock: ScenarioClock } | ScenarioClock, time: Seconds): string {
  const second = Math.floor(((sinceMidnight(clockOf(run), time) % MINUTE) + MINUTE) % MINUTE)
  return `${formatClock(run, time)}:${String(second).padStart(2, '0')}`
}

/** The clock of a run, of a scenario, or the clock itself. */
function clockOf(run: Pick<FactoryRun, 'scenario'> | { clock: ScenarioClock } | ScenarioClock): ScenarioClock {
  return 'scenario' in run ? run.scenario.clock : 'clock' in run ? run.clock : run
}

/**
 * Seconds from the midnight the run's first day begins with to a moment `time` seconds into the run. A clock that
 * names no hour is read as the engine works such a run out: from 09:00.
 */
function sinceMidnight(clock: ScenarioClock, time: Seconds): number {
  const named = clock.hour ?? 9
  const startHour = Number.isFinite(named) ? named : 0
  return startHour * HOUR + (Number.isFinite(time) ? time : 0)
}

/**
 * A sum of money in dollars: "$1.47", "$41", "$0.06", "$1,250". Whole sums and sums from a thousand up have no
 * cents; under a cent, the first digits that say something are kept ("$0.0001").
 */
export function formatMoney(dollars: number): string {
  if (!Number.isFinite(dollars)) return '–'
  if (dollars < 0) return `-${formatMoney(-dollars)}`
  if (dollars === 0) return '$0'
  if (dollars < 0.005) {
    const small = Number(dollars.toPrecision(2))
    return small < 0.00005 ? '$0' : `$${trim(small, 4)}`
  }
  if (dollars >= 999.995) return `$${grouped(dollars)}`
  const cents = Math.round(dollars * 100)
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`
}

/**
 * A count of tokens: "850 tokens", "107,000 tokens", "1M tokens", "2.5M tokens", "1.2B tokens", "1,000B tokens".
 * `short`: for a narrow column, with no word and thousands as "k": "850", "1.5k", "16k", "107k", "1.1M", "16M",
 * "1.2B" (one decimal under ten of a unit, none from ten up).
 */
export function formatTokens(tokens: number, opts?: { short?: boolean }): string {
  if (!Number.isFinite(tokens)) return '–'
  const count = Math.max(0, Math.round(tokens))
  if (opts?.short) {
    if (count < 1000) return String(count)
    if (count < 999_500) return `${trim(count / 1e3, count < 9_950 ? 1 : 0)}k`
    if (count < 999_500_000) return `${trim(count / 1e6, count < 9_950_000 ? 1 : 0)}M`
    if (count < 9_950_000_000) return `${trim(count / 1e9, 1)}B`
    return `${grouped(count / 1e9)}B`
  }
  if (count === 1) return '1 token'
  if (count < 999_500) return `${grouped(count)} tokens`
  if (count < 999_500_000) return `${trim(count / 1e6, count < 99_950_000 ? 1 : 0)}M tokens`
  if (count < 99_950_000_000) return `${trim(count / 1e9, 1)}B tokens`
  // Billions are the largest unit: from a hundred of them on they are whole, and their thousands are grouped.
  return `${grouped(count / 1e9)}B tokens`
}

/** The outcomes that are said in other words than their name (docs/design/ai-factory-core.md, 2.4). */
const OUTCOME_SAID: Readonly<Record<string, string>> = { changed: 'sent back with changes' }

/**
 * An outcome's name, word by word, in lower case: "passed", "timed out", "over budget", "changed". For where an
 * outcome stands before a noun or after "as" ("changed work", "can end as changed"): there its name is wanted,
 * not what it is called by itself (`outcomeWords`). However its words are joined (`timedOut`, `needs_changes`,
 * `needs-changes`, `HTTPError`), they are said one by one. No name at all is "done".
 */
export function outcomeName(name: string): string {
  const words = (typeof name === 'string' ? name : '')
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
  return words || 'done'
}

/**
 * An outcome as it is said by itself, on a tag, in a row, in a list: "passed", "timed out", "over budget",
 * "needs changes", "http error". It is the outcome's name word by word (`outcomeName`), but for "changed", which
 * is said as what it means: "sent back with changes". No name at all is "done".
 */
export function outcomeWords(name: string): string {
  const words = outcomeName(name)
  return Object.hasOwn(OUTCOME_SAID, words) ? OUTCOME_SAID[words] : words
}

/** Nouns whose plural no rule gives, and nouns that are said the same for one and for many. */
const PLURALS = new Map([
  ['person', 'people'],
  ['child', 'children'],
  ['man', 'men'],
  ['woman', 'women'],
])
const UNCOUNTED = new Set(['feedback', 'data', 'evidence', 'research', 'telemetry', 'information', 'advice', 'news', 'software', 'hardware'])

/** The plural of a noun phrase, by its last word: "pull requests", "memory writes", "queries", "analyses", "people". */
function plural(name: string): string {
  const at = name.lastIndexOf(' ') + 1
  const last = name.slice(at)
  const lower = last.toLowerCase()
  if (UNCOUNTED.has(lower)) return name
  const known = PLURALS.get(lower)
  if (known !== undefined) return name.slice(0, at) + (last[0] === lower[0] ? known : known[0].toUpperCase() + known.slice(1))
  if (/sis$/.test(name)) return `${name.slice(0, -2)}es`
  if (/(s|x|z|ch|sh)$/.test(name)) return `${name}es`
  if (/[^aeiou]y$/.test(name)) return `${name.slice(0, -1)}ies`
  return `${name}s`
}

/**
 * What a kind of work is called, for that many of them: "pull request" for one, "pull requests" for any other
 * count. An id nobody knows reads as a task, as everywhere (`workKind`). Asked of a document; or, where there is
 * none (a run's findings, a tag on a connector), of a graph or of its `kinds`, which hold the document's own
 * kinds beside the built-in ones.
 */
export function kindName(of: ArchDocument | Pick<FactoryGraph, 'kinds'> | ReadonlyMap<WorkKindId, WorkKind>, id: WorkKindId, count = 1): string {
  const kinds = of instanceof Map ? (of as ReadonlyMap<WorkKindId, WorkKind>) : 'kinds' in of && of.kinds instanceof Map ? of.kinds : null
  const known = kinds === null ? workKind(of as ArchDocument, id).name : (kinds.get(id)?.name ?? 'task')
  const name = (typeof known === 'string' ? known.trim() : '') || 'task'
  return count === 1 ? name : plural(name)
}
