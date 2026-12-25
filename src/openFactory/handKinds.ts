import { FACTORY_LIMITS } from '../model/validate'
import type { YamlItem } from '../yaml'
import { AUTOMATION_SAYS, factOf, FIELDS, LEADS_TO, SCORER_SAYS } from './fields'
import type { PartEnd } from './handParts'

/**
 * The automations, the scorers and the benchmarks of a factory drawn by hand: the two facts of one line that
 * are read into a list, the triggers of an automation and the labels of a scorer, and what the spec asks of
 * each kind and its check does not say. A drawing may be a stranger's: a fact is read within the length that a
 * drawing holds, each letter once, into twenty items at the most, and nothing is worded here.
 */

/**
 * Why a shape of the three kinds is not written; `shape` is its name as the drawing has it. `factNotSaid`: the
 * file needs the fact and the shape says none. `labelsOneSide`: no label passes, or none fails. `startsNothing`, `startsMany`: no line, or more
 * than one, says what an automation starts. `notWithStage`: the fact, or the line to a runner, does not go
 * with an automation that starts a stage. `judgesNothing`, `judgesMixed`: a scorer or a benchmark says in no
 * way, or in more than one, what it judges. `judgesTwice`: two lines of a scorer reach one shape.
 * `benchmarkLinesMany`: more than one line leaves a benchmark.
 */
export type KindRefused =
  | { why: 'labelsOneSide' | 'startsNothing' | 'startsMany' | 'judgesNothing' | 'judgesMixed' | 'judgesTwice' | 'benchmarkLinesMany'; shape: string }
  | { why: 'factNotSaid' | 'notWithStage'; shape: string; fact: string }

/** One trigger of an automation; a schedule where it fires by the clock. */
export interface Trigger {
  provider: string
  event: string
  schedule?: { name?: string; cron: string }
}

/** One label of a scorer: its value, and its score as it was typed. */
export interface Label {
  value: string
  score: string
}

/** A number that may hold a point, as a file bears it: digits alone, or digits, one point and one to six digits; no sign, no exponent, and no leading nought but the one before a point. */
const POINT_NUMBER = /^(?:0|[1-9][0-9]{0,2})(?:\.[0-9]{1,6})?$/

/** Whether a text is such a number, from 0 to `most`. */
export const isNumberUpTo = (says: string, most: number): boolean => POINT_NUMBER.test(says) && Number(says) <= most

/** How many triggers and how many labels a fact holds at the most. */
const ITEMS_MOST = 20
/** How long a provider, an event and the name of a schedule are at the most. */
const WORD_MOST = 60

/**
 * The items of a fact of one line: what stands between its semicolons, without the blanks around it. Nothing
 * where the fact is longer than a drawing holds, where an item says nothing, and past twenty items. `steps`
 * counts the letters as they are read: each once.
 */
function itemsOf(says: string, steps: { count: number }): string[] | undefined {
  if (says.length > FACTORY_LIMITS.factValue) return undefined
  const items: string[] = []
  let from = 0
  for (let at = 0; at <= says.length; at += 1) {
    steps.count += 1
    if (at < says.length && says[at] !== ';') continue
    const item = says.slice(from, at).trim()
    if (item === '' || items.length === ITEMS_MOST) return undefined
    items.push(item)
    from = at + 1
  }
  return items
}

/** A provider and an event: a word of letters, digits, underscore, hyphen and dot that begins with a letter. */
const WORD = /^[A-Za-z][A-Za-z0-9_.-]*$/
/** A trigger as it is typed: its provider, one blank and its event; then, for a schedule, one blank and round brackets. */
const TRIGGER = /^([^ ()]+) ([^ ()]+)(?: \(([^()]*)\))?$/
/** The one provider and event that fire by the clock. */
const BY_THE_CLOCK = { provider: 'schedule', event: 'cron_fired' } as const
/** The name of a schedule: words with single blanks between them. */
const SCHEDULE_NAME = /^[^ :;]+(?: [^ :;]+)*$/
/** A cron of five words with single blanks between them. */
const FIVE_WORDS = /^[^ ;]+(?: [^ ;]+){4}$/
/** The words that stand for a whole cron. */
const CRON_WORDS: readonly string[] = ['@annually', '@yearly', '@monthly', '@weekly', '@daily', '@midnight', '@hourly']
/** The word of every with one length behind it. */
const EVERY = /^@every [^ ;]+$/

const isCron = (cron: string): boolean => FIVE_WORDS.test(cron) || CRON_WORDS.includes(cron) || EVERY.test(cron)

/** What stands in the brackets of a schedule: its cron, with its name and a colon before it where it is named. */
function scheduleOf(inner: string): Trigger['schedule'] {
  const colon = inner.indexOf(':')
  if (colon < 0) return isCron(inner) ? { cron: inner } : undefined
  const name = inner.slice(0, colon)
  const cron = inner.slice(colon + 2)
  return name.length <= WORD_MOST && SCHEDULE_NAME.test(name) && inner[colon + 1] === ' ' && isCron(cron) ? { name, cron } : undefined
}

/**
 * The triggers of an automation as its fact says them: one to twenty with a semicolon between them, each a
 * provider, one blank and an event, and for the schedule alone its cron in round brackets, its name and a
 * colon before the cron where it is named. Nothing where the fact does not stand in that form, and where two
 * schedules bear one name or two bear none.
 */
export function readTriggers(says: string, steps = { count: 0 }): Trigger[] | undefined {
  const items = itemsOf(says, steps)
  if (items === undefined) return undefined
  const triggers: Trigger[] = []
  const names = new Set<string | undefined>()
  for (const item of items) {
    const [, provider, event, inner] = TRIGGER.exec(item) ?? []
    if (provider === undefined || ![provider, event].every((word) => word.length <= WORD_MOST && WORD.test(word))) return undefined
    const byTheClock = provider === BY_THE_CLOCK.provider && event === BY_THE_CLOCK.event
    if (byTheClock !== (inner !== undefined)) return undefined
    const schedule = inner === undefined ? undefined : scheduleOf(inner)
    if (inner !== undefined && (schedule === undefined || names.has(schedule.name))) return undefined
    if (schedule !== undefined) names.add(schedule.name)
    triggers.push({ provider, event, ...(schedule === undefined ? {} : { schedule }) })
  }
  return triggers
}

/**
 * The labels of a scorer as its fact says them: two to twenty with a semicolon between them, each its value,
 * one blank and its score, a number from 0 to 1 that is the last word. Nothing where the fact does not stand
 * in that form, and where two labels bear one value.
 */
export function readLabels(says: string, steps = { count: 0 }): Label[] | undefined {
  const items = itemsOf(says, steps)
  if (items === undefined || items.length < 2) return undefined
  const labels: Label[] = []
  const values = new Set<string>()
  for (const item of items) {
    const cut = item.lastIndexOf(' ')
    const value = item.slice(0, Math.max(cut, 0))
    const score = item.slice(cut + 1)
    if (value === '' || value.endsWith(' ') || !isNumberUpTo(score, 1) || values.has(value)) return undefined
    values.add(value)
    labels.push({ value, score })
  }
  return labels
}

/** What a shape of a kind says in the settings of its file after its facts, in the order in which it is printed, and what stands in the way. */
export interface KindSays {
  entries: Array<[key: string, value: string | { items: YamlItem[] } | { items: string[] }]>
  refused: KindRefused[]
}

/**
 * What the lines and the facts of this road say of a shape of one kind. `says`: what the shape says under a
 * fact, where it says something. `reached`: what its lines lead to, in their order. `runner`: the runner that
 * its one line to a runner leads to.
 */
export type KindRules = (shape: string, says: (fact: string) => string | undefined, reached: readonly PartEnd[], runner: string | undefined) => KindSays

const [TRIGGERS] = AUTOMATION_SAYS
const [LABELS, RUBRIC] = SCORER_SAYS
/** The facts of the table that the rules read: the one way of judging that is no line, and the score from which work passes. */
const SCOPE_MODE = 'scopeMode'
const PASSING_SCORE = 'passingScore'
/** The facts of an automation that say what does the work: none goes with a stage, which has a worker of its own. */
const WORKS_WITH = FIELDS.automation.facts.map(factOf).flatMap(({ name, keys }) => (keys[0] === 'model' || keys[0] === 'harness' ? [name] : []))

const namesOf = (reached: readonly PartEnd[], role: PartEnd['role']): string[] => reached.flatMap((end) => (end.role === role ? [end.shape.name] : []))

const triggerItem = ({ provider, event, schedule }: Trigger): YamlItem => ({
  entries: [['provider', provider], ['event', event], ...(schedule === undefined ? [] : [['schedule', { entries: [...(schedule.name === undefined ? [] : [['name', schedule.name] as const]), ['cron', schedule.cron] as const] }] as const])],
})

/** An automation: exactly one line says what it starts, a stage takes nothing beside it, and its triggers are asked. The start is named by no key. A fact that does not read is refused where its form is asked. */
export const automationSays: KindRules = (shape, says, reached, runner) => {
  const refused: KindRefused[] = []
  const [starts, ...more] = reached
  if (starts === undefined) refused.push({ why: 'startsNothing', shape })
  if (more.length > 0) refused.push({ why: 'startsMany', shape })
  if (starts?.role === 'stage') for (const fact of [...WORKS_WITH.filter((one) => says(one) !== undefined), ...(runner === undefined ? [] : [LEADS_TO.runner])]) refused.push({ why: 'notWithStage', shape, fact })
  const entries: KindSays['entries'] = []
  if (starts !== undefined && starts.role !== 'start') entries.push([LEADS_TO.starts[starts.role], starts.shape.name])
  if (runner !== undefined) entries.push([LEADS_TO.runner, runner])
  const typed = says(TRIGGERS)
  const triggers = typed === undefined ? undefined : readTriggers(typed)
  if (typed === undefined) refused.push({ why: 'factNotSaid', shape, fact: TRIGGERS })
  if (triggers !== undefined) entries.push([TRIGGERS, { items: triggers.map(triggerItem) }])
  return { entries, refused }
}

/** A scorer: exactly one of lines to workers, lines to stages and the fact of the whole task; no shape twice; its passing score, its rubric and its labels are asked, and a label stands on each side of the passing score. */
export const scorerSays: KindRules = (shape, says, reached) => {
  const refused: KindRefused[] = []
  const workers = namesOf(reached, 'worker')
  const stages = namesOf(reached, 'stage')
  const ways = [workers.length > 0, stages.length > 0, says(SCOPE_MODE) !== undefined].filter(Boolean).length
  if (ways === 0) refused.push({ why: 'judgesNothing', shape })
  if (ways > 1) refused.push({ why: 'judgesMixed', shape })
  if (new Set(reached.map((end) => end.shape)).size < reached.length) refused.push({ why: 'judgesTwice', shape })
  const passing = says(PASSING_SCORE)
  for (const fact of [PASSING_SCORE, RUBRIC]) if (says(fact) === undefined) refused.push({ why: 'factNotSaid', shape, fact })
  const entries: KindSays['entries'] = []
  if (workers.length > 0) entries.push([LEADS_TO.judges.workers[1], { items: workers }])
  if (stages.length > 0) entries.push([LEADS_TO.judges.stages[1], { items: stages }])
  const typed = says(LABELS)
  const labels = typed === undefined ? undefined : readLabels(typed)
  if (typed === undefined) refused.push({ why: 'factNotSaid', shape, fact: LABELS })
  if (labels !== undefined) {
    const passes = (label: Label): boolean => Number(label.score) >= Number(passing)
    if (passing !== undefined && isNumberUpTo(passing, 1) && labels.every(passes) === labels.some(passes)) refused.push({ why: 'labelsOneSide', shape })
    entries.push([LABELS, { items: labels.map(({ value, score }): YamlItem => ({ entries: [['value', value], ['score', { bare: score }]] })) }])
  }
  return { entries, refused }
}

/** A benchmark: exactly one of one line to a worker, one line to a stage and the fact of the whole task. */
export const benchmarkSays: KindRules = (shape, says, reached) => {
  const refused: KindRefused[] = []
  const [judged, ...more] = reached
  const wholeTask = says(SCOPE_MODE) !== undefined
  if (more.length > 0) refused.push({ why: 'benchmarkLinesMany', shape })
  if (judged === undefined && !wholeTask) refused.push({ why: 'judgesNothing', shape })
  if (judged !== undefined && wholeTask) refused.push({ why: 'judgesMixed', shape })
  return { entries: judged === undefined ? [] : [[LEADS_TO.judges[judged.role === 'worker' ? 'workers' : 'stages'][0], judged.shape.name]], refused }
}
