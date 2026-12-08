import { hasLoad, loadWords } from '../../model/factory'
import type { ArchDocument, FactoryRun, RunTotals, Scenario, ScenarioChange, Seconds, StationId, WhatIf } from '../../model/types'
import type { FactoryGraph, RunReader, Station } from '../engine'
import { findingsOf, sayExpectation } from '../findings'
import { describeChange, expandPreset, numbersNobodySet, offersFor, pushSentence, verdictText } from '../simulate'
import type { Verdict } from '../simulate'
import { cannotSay, constraintOf, heldLongest, sayConstraint, sayHeld, sayStop, waitingAt, waitingText } from '../waits'
import type { Constraint } from '../waits'
import { formatClock, formatCount, formatSpan, NOTHING_HELD, SIMULATED } from '../words'
import { playsFor } from './plays'
import { gained, shownBy } from './proof'
import { afterParts, pushFactor, saySure, saySureNamed, shapeWords, THE_FIVE } from './sentences'
import { NO_WHAT_IF, stable } from './tried'
import type { Offer, Play, PlayContext, Tried } from './types'

/*
 * The bottleneck as text (ai-factory-toc.md, T8.1, T8.2 and T9.2): the block a load's text ends with, for the
 * agent and for a person, and the export "The bottleneck". It writes little itself and puts together what the
 * one writer of each sentence says: the card's sentence (`sayConstraint`), how sure (`saySure`), each thing to
 * try with its why and its watch (`playsFor`), a change in words (`describeChange`), what waits at a moment
 * (`waitingText`), what a shape holds up (`sayStop`'s title), what this cannot say (`cannotSay`). Its own lines
 * are the second line, the worst moment, the headings of the five, "Does not fit:", "Tried so far:" and the line
 * an agent copies.
 */

/** What every line here is asked with. */
interface Asked {
  doc: ArchDocument
  scenario: Scenario
  for: 'agent' | 'person'
  plays?: boolean
  at?: Seconds | 'worst'
  trials?: readonly Tried[]
  usualSaid?: boolean
  lines?: { now: number; was: number }
}

/* ------------------------------------------------------------------ small words */

/** How the second line is named in the text: "A second line: Coding agents, 188 in line at the end." */
const SECOND_LINE = 'A second line: '

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}

/** A reason or a sentence without the full stop it ends with: for a place inside brackets. */
function unstopped(text: string): string {
  return text.trim().replace(/\.$/, '')
}

/** "Sat 08:45 (431,100 s in)" for the agent, who hands the seconds to `show_scenario`; "Sat 08:45" for a person. */
function momentWords(run: FactoryRun, time: Seconds, reader: Asked['for']): string {
  const clock = formatClock(run, time)
  return reader === 'agent' ? `${clock} (${formatCount(time)} s in)` : clock
}

/**
 * How many pieces of work stand in line at a shape at a moment, as the one reader of what work waits for counts
 * them (so the number is the one the hovers' sentences say of that moment); where it tells no line there, the
 * count the stage shows at the shape (the engine's own picture of that moment). The one count behind "403 in line
 * at Reviewers", "185 in line at the end" and the two counts `sayAfter` is handed for a line that moved.
 */
export function inLineAt(run: FactoryRun, graph: FactoryGraph, reader: RunReader, id: StationId, time: Seconds): number {
  const station = graph.stations.get(id)
  if (!station) return 0
  let told = 0
  for (const wait of waitingAt(run, graph, reader, time, station.parent === null ? {} : { scope: station.parent }).waits) if (wait.at === id && wait.line) told += wait.cases.length
  if (told > 0) return told
  return reader.frameAt({ at: 'time', time, glide: 0 }, { scope: station.parent ?? '' }).stations.get(station.nodeId)?.waiting ?? 0
}

/**
 * What a shape holds up at a moment, where no line stands in front of it then (work that is held for a timer, a
 * batch or the other parts; work that waits for a machine): the title of its hover, by that title's one writer
 * ("Cloud computers holds up 900", "Wait for documents holds up 17"). '' where the reader tells no such stop.
 */
function holdsUpAt(run: FactoryRun, graph: FactoryGraph, reader: RunReader, id: StationId, time: Seconds): string {
  const station = graph.stations.get(id)
  if (!station) return ''
  const waiting = waitingAt(run, graph, reader, time, station.parent === null ? {} : { scope: station.parent })
  const stop = waiting.stops.find((one) => one.at === id)
  return stop ? sayStop(stop, waiting, { run, graph, reader }).title.trim() : ''
}

/** A reason or a watch after a colon or inside brackets: small, but for one that begins with the name of a shape. */
function small(text: string, graph: FactoryGraph): string {
  for (const station of graph.stations.values()) {
    const label = station.label.trim()
    if (label !== '' && text.startsWith(label)) return text
  }
  return lowerFirst(text)
}

/** The heading of what a run's numbers cannot tell (T6.4): the fold at the foot of Bottleneck's tab, and the last block of the agent's text. */
export const CANNOT_TELL = 'What these numbers cannot tell you'

/**
 * What these numbers cannot tell you (T6.4), with the document in hand: first how many shapes run on
 * usual numbers, which is Simulate's count from the document, when any does; then the sentences `cannotSay`
 * reads from the record and the drawing. `usualSaid`: the text this is a part of says that count
 * itself, as a run's text does in its last line, so it is left out here: one fact once.
 */
function cannotLines(run: FactoryRun, graph: FactoryGraph, doc: ArchDocument, usualSaid = false): string[] {
  const numbers = usualSaid ? null : numbersNobodySet(doc, graph)
  return [...(numbers && numbers.unset > 0 ? [numbers.say] : []), ...cannotSay(run, graph)]
}

/** Whether nobody set the numbers of one shape in the drawing, by Simulate's own count of that shape alone. */
function usualAt(doc: ArchDocument, graph: FactoryGraph, id: StationId): boolean {
  const station = graph.stations.get(id)
  return station !== undefined && numbersNobodySet(doc, { ...graph, stations: new Map([[id, station]]) }).unset === 1
}

/** True when a change the run was made with, the scenario's own or its what-if's, names this shape: somebody set a number of it for this run. */
function setForRun(run: FactoryRun, station: Station): boolean {
  if (run.asDrawn) return false
  const asked = run.whatIf
  const whatIf = asked ? (run.scenario.whatIfs ?? []).find((one) => one.id === asked.id) : undefined
  for (const change of [...(run.scenario.changes ?? []), ...(whatIf?.changes ?? [])]) {
    const target = change.target
    if ('node' in target && target.node === station.nodeId && (target.diagram ?? null) === (station.diagram ?? null)) return true
  }
  return false
}

/**
 * Whether the bottleneck is read from usual numbers, with the document in hand (T4.1).
 * The rule's own reading stands: it reads the drawing and the changes of the run, and a change of the scenario or
 * of the what-if is somebody setting a number. The document corrects it one way only, never the other: the rule
 * may say "not usual" of a shape with no concept whose numbers nobody set, and of such a shape Simulate's count
 * of that one shape tells, unless a change of the run names it.
 */
function usualWith(c: Constraint, run: FactoryRun, graph: FactoryGraph, doc: ArchDocument): boolean {
  if (c.usual || c.at === null) return c.usual
  const station = graph.stations.get(c.at)
  if (!station || station.concept !== undefined || setForRun(run, station)) return false
  return usualAt(doc, graph, c.at)
}

/* ---------------------------------------------------------- the line an agent copies */

/** True when two lists of changes change the same things to the same, whatever is said beside them. */
function sameChanges(a: readonly ScenarioChange[], b: readonly ScenarioChange[]): boolean {
  const plain = (changes: readonly ScenarioChange[]): string => stable(changes.map((change) => ({ target: change.target, set: change.set, from: change.from, until: change.until })))
  return a.length === b.length && plain(a) === plain(b)
}

/** The shape a change names, when it names one shape. */
function stationAt(graph: FactoryGraph, change: ScenarioChange): Station | null {
  const target = change.target
  if (!('node' in target)) return null
  for (const station of graph.stations.values()) if (station.nodeId === target.node && (station.diagram ?? null) === (target.diagram ?? null)) return station
  return null
}

/** How an operation is told which shape: what is written on it when no other shape has the same, else its id. */
function shapeWord(graph: FactoryGraph, station: Station): string {
  const label = station.label.trim()
  if (label === '') return station.nodeId
  let same = 0
  for (const other of graph.stations.values()) if (other.label.trim() === label || other.nodeId === label) same++
  return same === 1 ? label : station.nodeId
}

/** One change as `set_scenario` takes it written out: the shape, the connector or the concept, and what is set. */
function changeInput(change: ScenarioChange, graph: FactoryGraph): Record<string, unknown> {
  const target = change.target
  const when = { ...(change.from === undefined ? {} : { from: change.from }), ...(change.until === undefined ? {} : { until: change.until }) }
  if ('concept' in target) return { concept: target.concept, set: change.set, ...when }
  const inside = target.diagram === undefined ? {} : { diagram: target.diagram }
  if ('edge' in target) return { connector: target.edge, set: change.set, ...when, ...inside }
  const station = stationAt(graph, change)
  return { shape: station ? shapeWord(graph, station) : target.node, set: change.set, ...when, ...inside }
}

/**
 * The ready-made change that makes exactly these changes when the server writes it out for a new what-if of
 * this scenario (T5.3: by the name the agent copies), or null when none does. For a shape: one of the rows that
 * fit it, with `at`; else one of the rows for the whole factory.
 */
function presetFor(changes: readonly ScenarioChange[], graph: FactoryGraph, scenario: Scenario): { preset: string; at?: string } | null {
  const context = { scenario, whatIf: null }
  if (changes.length === 1) {
    const station = stationAt(graph, changes[0])
    if (station) {
      const at = shapeWord(graph, station)
      const target = station.diagram === null ? { node: station.nodeId } : { node: station.nodeId, diagram: station.diagram }
      for (const offer of offersFor(graph, [target], context)) {
        if (offer.unfit === undefined && sameChanges(expandPreset(offer.preset.name, graph, at, context), changes)) return { preset: offer.preset.name, at }
      }
    }
  }
  for (const offer of offersFor(graph, [], context)) {
    if (offer.unfit === undefined && sameChanges(expandPreset(offer.preset.name, graph, undefined, context), changes)) return { preset: offer.preset.name }
  }
  return null
}

/**
 * The line an agent copies into `set_scenario { addWhatIf }` (T8.1): a ready-made change by its name where one
 * makes exactly the thing to try's changes, `{"preset":"Works all hours","at":"Reviewers","play":"allHours"}`;
 * else the change written out, with the thing to try's name, since `at` names a shape and no ready-made change
 * sets a call or a field of Build: `{"connector":…,"set":{"parks":true},"play":…,"name":…}`; several changes as
 * the what-if whole. Null for a thing to try that makes no what-if.
 */
function copyLine(play: Play, offer: Offer, graph: FactoryGraph, scenario: Scenario): string | null {
  const changes = offer.changes ?? []
  if (offer.makes !== 'whatIf' || changes.length === 0) return null
  const preset = presetFor(changes, graph, scenario)
  if (preset) return JSON.stringify({ ...preset, play: play.id })
  if (changes.length === 1) return JSON.stringify({ ...changeInput(changes[0], graph), play: play.id, name: play.name })
  return JSON.stringify({ name: play.name, play: play.id, changes: changes.map((change) => changeInput(change, graph)) })
}

/* ------------------------------------------------------------- the things to try */

/** "Watch: people's time and what it costs. …": small after the colon, but for a watch that begins with a shape's name. */
function watchLine(watch: string, graph: FactoryGraph): string {
  return `Watch: ${small(watch, graph)}`
}

/** What a thing to try makes when that is no what-if, after its name: an agent is told which need the drawing changed. */
const MAKES: Record<Offer['makes'], string> = { whatIf: '', fix: ' (a fix of the drawing)', expectation: ' (an expectation)', idea: ' (idea)' }

/** One thing to try that fits: its name and why; what to watch; what it makes, in words and, for the agent, as the line to copy; the question it leaves. */
function playLines(play: Play, offer: Offer, graph: FactoryGraph, asked: Asked): string[] {
  const lines = [`- ${play.name}${MAKES[offer.makes]}. ${offer.why}`.trimEnd()]
  if (offer.watch.trim() !== '') lines.push(`  ${watchLine(offer.watch.trim(), graph)}`)
  if (offer.makes === 'whatIf') {
    const words = (offer.changes ?? []).map((change) => describeChange(change, graph)).join(' · ')
    const copy = asked.for === 'agent' ? copyLine(play, offer, graph, asked.scenario) : null
    const made = [words, copy].filter(Boolean).join(' · ')
    if (made !== '') lines.push(`  ${made}`)
    // "Then an idea" (T5.3): the question the engine cannot try, after the what-if it can.
    if (offer.ask) lines.push(`  Then ask: ${offer.ask}`)
  } else if (offer.makes === 'expectation' && offer.check) lines.push(`  Expect it: ${sayExpectation(offer.check, graph)}`)
  else if (offer.makes === 'idea' && offer.ask) lines.push(`  Ask: ${offer.ask}`)
  else if (offer.button.trim() !== '') lines.push(`  ${offer.button.trim()}`)
  return lines
}

/**
 * The playbook as lines (T8.1, with "plays"): under each of the five that has something to try that fits, in
 * their order, "2 of 5, get the most out of it:" and its things to try in the tab's order; then, on one line,
 * what does not fit, each with its reason.
 */
function playbookLines(context: PlayContext, asked: Asked): string[] {
  const rows = playsFor(context)
  const lines: string[] = []
  for (const of of [1, 2, 3, 4, 5] as const) {
    const fitting = rows.filter((row) => row.play.of === of && row.offer !== null)
    if (fitting.length === 0) continue
    lines.push(`${of} of 5, ${lowerFirst(THE_FIVE[of].name)}:`)
    for (const row of fitting) if (row.offer) lines.push(...playLines(row.play, row.offer, context.graph, asked))
  }
  const unfit = rows.filter((row) => row.offer === null && row.not !== null && row.not.trim() !== '')
  if (unfit.length > 0) lines.push(`Does not fit: ${unfit.map((row) => `${row.play.name} (${small(unstopped(row.not ?? ''), context.graph)}).`).join(' ')}`)
  return lines
}

/* -------------------------------------------------------------------- what was tried */

/** The run with no what-if among what was tried: the one given; else, when this run was made with none, this run itself. */
function withBase(run: FactoryRun, c: Constraint, given: readonly Tried[]): readonly Tried[] {
  if (run.whatIf || given.some((row) => row.whatIf === null && !row.trial && row.before === null)) return given
  return [{ whatIf: null, name: NO_WHAT_IF, play: null, by: null, totals: run.totals, constraint: c, before: null, trial: false }, ...given]
}

/** "318 done, was 108"; where the run keeps up, by lead time: "1.2 days lead time, was 2.2 days". */
function numbersOf(totals: RunTotals, was: RunTotals | null, limits: Constraint['limits']): string {
  const now = totals.leadTime?.typical ?? null
  const before = was?.leadTime?.typical ?? null
  if (limits === 'leadTime' && now !== null) return before === null ? `${formatSpan(now)} lead time` : `${formatSpan(now)} lead time, was ${formatSpan(before)}`
  return was === null ? `${formatCount(totals.done)} done` : `${formatCount(totals.done)} done, was ${formatCount(was.done)}`
}

/**
 * "Tried so far: Six reviewers: 318 done, was 108. The bottleneck is still Reviewers.": a line for each what-if
 * and each trial that has the numbers of its run, against the run with no what-if; where the bottleneck was in
 * that run is `sayAfter`'s second half, taken. One row: on the heading's line; several: a list under it.
 *
 * Then the rounds before "Keep this change and look for the next bottleneck" (T3.5; T8.2: "what was tried"), the latest first as the rows
 * come: each under the line that names the ground its rows were run on ("Before, as drawn:"), its run with no
 * what-if first, then what was tried on it against that run. So what was kept and what it gained stands in the
 * text: "- No what-if: 108 done." · "- Open when work is waiting: 308 done, was 108. The bottleneck is still
 * Reviewers: too few at once now."
 *
 * `first`: the what-if the text's own run was made with, when the block's first line has said where the
 * bottleneck is in that run: its row then has its numbers alone, so that the sentence is not said twice.
 */
function triedLines(tried: readonly Tried[], graph: FactoryGraph, first: string | null): string[] {
  const leads = (row: Tried): boolean => row.whatIf === null && !row.trial
  /** One row against the run with no what-if of its round. `told`: where the bottleneck is in it was said already. */
  const line = (row: Tried, totals: RunTotals, ground: Tried | undefined, told: boolean): string => {
    const limits = ground?.constraint?.limits ?? 'done'
    const where = !told && ground?.totals && ground.constraint && row.constraint ? afterParts(row.constraint, ground.constraint, totals, ground.totals, graph).where : ''
    return `${row.name}: ${numbersOf(totals, ground?.totals ?? null, limits)}.${where === '' ? '' : ` ${where}`}`
  }
  const base = tried.find((row) => leads(row) && row.before === null)
  const said: string[] = []
  for (const row of tried) {
    if (row === base || row.before !== null || row.totals === null) continue
    said.push(line(row, row.totals, base, first !== null && !row.trial && row.whatIf === first))
  }
  const lines = said.length === 0 ? [] : said.length === 1 ? [`Tried so far: ${said[0]}`] : ['Tried so far:', ...said.map((one) => `- ${one}`)]

  // The rounds before: a round begins where the line over it changes, and at its own run with no what-if.
  let over: string | null = null
  let ground: Tried | undefined
  for (const row of tried) {
    if (row.before === null || row.totals === null) continue
    if (row.before !== over || leads(row)) {
      over = row.before
      ground = leads(row) ? row : undefined
      lines.push(row.before)
    }
    lines.push(`- ${row === ground ? `${row.name}: ${numbersOf(row.totals, null, row.constraint?.limits ?? 'done')}.` : line(row, row.totals, ground, false)}`)
  }
  return lines
}

/* ------------------------------------------------------------------------ the block */

/**
 * The card's sentence after its head, as a label a reader finds (T8.1: "The bottleneck: Reviewers. Its hours
 * first: …"): one colon, the label's. Where the sentence itself has a colon after the shape's name ("Coding
 * agents: too few at once. It is busy …") that one is written as a comma: "The bottleneck: Coding agents, too
 * few at once. It is busy 99% of the time and its line still grows."
 */
function labelled(rest: string): string {
  const end = rest.indexOf('. ')
  const sentence = end < 0 ? rest : rest.slice(0, end)
  const colon = sentence.indexOf(': ')
  return `The bottleneck: ${colon < 0 ? rest : `${rest.slice(0, colon)}, ${rest.slice(colon + 2)}`}`
}

/** The what-if a run was made with, as the scenario has it; null: none, or one the scenario no longer has. */
function whatIfOf(run: FactoryRun, scenario: Scenario): WhatIf | null {
  const named = run.whatIf
  return named ? ((scenario.whatIfs ?? []).find((one) => one.id === named.id) ?? null) : null
}

/**
 * The scenario with a what-if's changes after its own, for the whole run, as "Keep this change and look for the next bottleneck" would leave
 * them in force: the ground the bottleneck of a run made with that what-if would be tried on. The scenario itself
 * for no what-if.
 */
function groundWith(scenario: Scenario, whatIf: WhatIf | null): Scenario {
  return whatIf === null || whatIf.changes.length === 0 ? scenario : { ...scenario, changes: [...(scenario.changes ?? []), ...whatIf.changes] }
}

/** How what follows the verdict in Simulate's push sentence begins: its subject is the verdict's shape. */
const IT = 'It '

/**
 * What pushing the load came to, for the block's first line of a run made with the what-if of "Send more work
 * until it no longer keeps up" (`WhatIf.play` is `'push'`): Simulate's own sentence, as the
 * card says it in the place of its first sentence and a run answers it as data (`cardSentence`). The verdict
 * stands above the block, in a run's text and in the export: where the push's sentence begins with the verdict's
 * own, that half is said once, above, and what follows it stands here with the shape named in the
 * pronoun's place, as on the card: "Reviewer is the first shape to fill up." '' for any other run, and for a push
 * of which no factor can be read: such a run is said as any what-if is.
 */
function pushLine(run: FactoryRun, graph: FactoryGraph, reader: RunReader, verdict: Verdict, scenario: Scenario): string {
  const whatIf = whatIfOf(run, scenario)
  if (whatIf?.play !== 'push') return ''
  const factor = pushFactor(graph, scenario, whatIf)
  const said = factor === null ? '' : pushSentence(run, graph, factor, reader).trim()
  const end = said.indexOf('. ')
  if (end < 0) return said
  // The verdict with a what-if may begin "Still …": the same sentence either way.
  const above = verdictText(verdict).trim()
  const plain = above.startsWith('Still ') ? above.charAt(6).toUpperCase() + above.slice(7) : above
  const head = said.slice(0, end + 1)
  if (!above.startsWith(head) && !plain.startsWith(head)) return said
  const rest = said.slice(end + 1).trim()
  return verdict.at !== undefined && rest.startsWith(IT) ? `${shapeWords(graph, verdict.at)} ${rest.slice(IT.length)}` : rest
}

/**
 * The block as lines. `cannot`: with the line "Cannot say: …" (the export says it under a heading of its own).
 * Nothing where nothing is said of this run: no bottleneck sentence, and no moment asked for.
 */
function blockLines(run: FactoryRun, graph: FactoryGraph, reader: RunReader, verdict: Verdict, asked: Asked, cannot: boolean): string[] {
  const c = constraintOf(run, graph, reader, verdict)
  const tried = withBase(run, c, asked.trials ?? [])
  // What was tried is all set beside the run with no what-if, and "Prove it" is of the scenario's own ground:
  // of a run made with a what-if the trials have shown nothing, they were made on another ground.
  const said = sayConstraint(c, run, graph, run.whatIf ? {} : shownBy(c, tried)).trim()
  const lines: string[] = []

  // A run made with a what-if, with the run with no what-if beside it: where the bottleneck is now, as the card
  // says it in place of its first sentence (T3.3, part 5; T8.4: "The bottleneck is still Reviewers: too few at once now.").
  const base = run.whatIf ? tried.find((row) => row.whatIf === null && !row.trial && row.before === null) : undefined
  const was = base?.totals && base.constraint ? { totals: base.totals, constraint: base.constraint } : null
  // T6.1: "The bottleneck moved to Coding agents, was Reviewers." is left out when the verdict has just named that
  // shape: the bottleneck's own sentence then names it once, with its kind. That is where more gets done (else the
  // sentence begins with what got done), both runs name a shape, the two differ, and the verdict is about the one
  // named now; the row of the what-if under "Tried so far" says where it moved from.
  const names = (one: Constraint): boolean => one.none === null && one.at !== null
  const verdictNamedIt = was !== null && names(c) && names(was.constraint) && c.at !== was.constraint.at && verdict.at === c.at && gained(run.totals, was.totals, 'done', c) === 'more'
  // `lines`: the two counts of a line that moved, from the caller that has both records.
  const parts = was === null || verdictNamedIt ? null : afterParts(c, was.constraint, run.totals, was.totals, graph, asked.lines)
  const after = parts === null ? '' : [parts.head, parts.where].filter(Boolean).join(' ')
  // Else the card's sentence, its head written as a label a reader finds: "The bottleneck: Reviewers. Its hours first: …"
  const head = 'The bottleneck is '
  // A push says what it came to in that place, as the card and the run's data do.
  const pushed = run.part === 'lead' ? '' : pushLine(run, graph, reader, verdict, asked.scenario)
  const first = pushed !== '' ? pushed : after !== '' ? after : said.startsWith(head) ? labelled(said.slice(head.length)) : said

  if (run.part === 'lead' || c.none === 'lead') {
    // One piece of work: what holds it, never what holds the factory back (T3.3, T4.3).
    if (said !== '') lines.push(said)
    const lead = reader.cases().find((one) => one.lead)
    const held = lead ? heldLongest(run, graph, reader, lead.case, 3) : []
    for (const wait of held) lines.push(sayHeld(wait, { run, graph, reader }))
    // A lead that met no wait worth telling: the strip's own sentence of it, as on the view's card.
    // A tour has no lead: nothing travels, and nothing is said of what held it.
    if (lead && held.length === 0 && said !== '') lines.push(NOTHING_HELD)
  } else if (first !== '') {
    lines.push(first)

    // How sure. "Read from usual numbers" is of the bottleneck of this run, as the rule read it and the document
    // corrects it. What was tried is of the ground it was tried on: with no what-if,
    // this run's own. Of a run made with a what-if the rows are set beside the run with no what-if, so they are said
    // of that run's bottleneck where it is still the same shape; where it is another now, nothing was tried of it
    // on this ground, and where none is named now nothing is said.
    const usual = usualWith(c, run, graph, asked.doc)
    const ground = run.whatIf && was !== null ? was.constraint : null
    // "Here" points at the bottleneck the first line names. Where that line names another shape alone, or none
    // (the line moved; less gets done), the bottleneck is said by its name in its place (T6: read alone).
    const namesIt = ground === null || ground.at === null || !run.whatIf || first.includes(shapeWords(graph, ground.at))
    // What can be tried of this run's own bottleneck is asked on the ground it would be tried on
    // ("Not tried yet." only of what can be tried): the scenario with the run's what-if among its own changes.
    const own = groundWith(asked.scenario, whatIfOf(run, asked.scenario))
    const sure =
      ground === null
        ? saySure({ ...c, usual }, tried, graph, own)
        : ground.at !== null && ground.at === c.at
          ? (namesIt ? saySure : saySureNamed)({ ...ground, usual }, tried, graph, asked.scenario)
          : c.none === null
            ? saySure({ ...c, usual }, [], graph, own)
            : ''
    let second = ''
    if (c.none === null && c.second !== null) {
      const count = inLineAt(run, graph, reader, c.second, run.ended)
      // One count once: where the first line has just said how many stand in that line, the shape alone.
      const told = pushed === '' && asked.lines !== undefined && parts !== null && parts.line === c.second
      second = `${SECOND_LINE}${shapeWords(graph, c.second)}${count > 0 && !told ? `, ${formatCount(count)} in line at the end` : ''}.`
    }
    if (sure !== '' || second !== '') lines.push([sure, second].filter(Boolean).join(' '))

    if (c.at !== null) {
      // The line where it is seen; where no line stands there (held work, machines), what the shape holds up then.
      const seen = c.seenAt ?? c.at
      const count = inLineAt(run, graph, reader, seen, c.moment)
      const what = count > 0 ? `${formatCount(count)} in line at ${shapeWords(graph, seen)}` : holdsUpAt(run, graph, reader, c.at, c.moment)
      lines.push(`Worst moment: ${momentWords(run, c.moment, asked.for)}${what === '' ? '' : `: ${what}`}.`)
    }

    if (asked.plays) {
      lines.push(
        ...playbookLines(
          { run, graph, reader, doc: asked.doc, scenario: asked.scenario, whatIf: whatIfOf(run, asked.scenario), verdict, constraint: c, findings: findingsOf(run, graph, reader, { constraint: c }), tried, kept: [], adopted: null },
          asked,
        ),
      )
    }
    lines.push(...triedLines(tried, graph, pushed === '' && after !== '' && run.whatIf ? run.whatIf.id : null))
  }

  // What waits at a moment, and for what: the hovers' sentences, by their one writer. A moment of the run (T8.2):
  // one asked past its end is read at its end, as one before its start is read at the start.
  const time = asked.at === 'worst' ? (c.at !== null ? c.moment : null) : (asked.at ?? null)
  if (time !== null && Number.isFinite(time)) {
    const waiting = waitingText(waitingAt(run, graph, reader, Math.min(run.ended, Math.max(0, time))), { run, graph, reader }, { for: asked.for }).trim()
    // Its list stands at the margin, as the block's other lists do (T8.1): the writer steps its lines in.
    if (waiting !== '') lines.push(...waiting.split('\n').map((line) => line.replace(/^\s+(?=- )/, '')))
  }

  const out = lines.filter((line) => line.trim() !== '')
  if (cannot && out.length > 0) {
    const not = cannotLines(run, graph, asked.doc, asked.usualSaid === true)
    if (not.length > 0) out.push(`Cannot say: ${not.join(' ')}`)
  }
  return out
}

/**
 * The block of T8.1, which `describeRun` appends to the text of a load. Three lines always: the card's sentence
 * after "The bottleneck:" (of a run made with a what-if, when the run with no what-if is among `trials`: where
 * the bottleneck is now, `sayAfter`'s sentence, as on the card); how sure, and the second line; the worst moment,
 * with the line that stands there then, or, where the work is held or waits for a machine, what the shape holds
 * up then, in its hover's title. With `plays`: every thing to try that fits, under its heading, with its why, its
 * watch and its change (for the agent also as the line `set_scenario` takes), what does not fit with the reason,
 * and what was tried so far, then the rounds before "Keep this change and look for the next bottleneck", each under the line that names its
 * ground. With `at`: what waits at that moment and for what ('worst': at the worst moment; a moment past the end
 * of the run is read at its end). Last: what this cannot say, how many shapes run on
 * usual numbers first; `usualSaid`: the text it is appended to ends with that count, so it is
 * not said again.
 *
 * `lines`, for a run made with a what-if: the pieces of work in line at the end of each
 * run (this one, and the run with no what-if) at the shape work waited at for longest in this one
 * (`run.totals.bottleneck`), counted by `inLineAt` by the caller that has both records. Where the line moved
 * the first sentence then ends with them, as on the card: "… The line moved to Coding agents: 546 in line, was
 * 185." The text itself has one record, so without them the sentence ends at the shape's name.
 *
 * For the agent (`'agent'`) a moment is given with its seconds and a change with its line of JSON; for a person
 * (`'person'`: the export and the copy) the same sentences with neither. Of the lead alone: the one sentence
 * that says what one piece of work shows, and what held it, the longest first; where it met no wait worth
 * telling, the strip's own sentence of that, as on the view's card: "Nothing held this piece of work up."
 * Empty where nothing is said: a run of which no bottleneck sentence is written.
 */
export function bottleneckText(
  run: FactoryRun,
  graph: FactoryGraph,
  reader: RunReader,
  verdict: Verdict,
  opts: { doc: ArchDocument; scenario: Scenario; for: 'agent' | 'person'; plays?: boolean; at?: Seconds | 'worst'; trials?: readonly Tried[]; usualSaid?: boolean; lines?: { now: number; was: number } },
): string {
  return blockLines(run, graph, reader, verdict, opts, true).join('\n')
}

/**
 * The export "The bottleneck", whole (T8.2): what `src/export/index.ts`, `server/render.ts` and `bottleneck.copy`
 * all call. Markdown as it stands, its blocks parted by an empty line: the scenario and its load, and the
 * what-if the run was made with; the verdict, in Simulate's words; the block of T8.1 for a person, with the
 * things to try and what was tried; what is worth a look; what this cannot say; and "Simulated in Superglass,
 * run 1."
 *
 * `lines`, as `bottleneckText` takes them, for a run made with a what-if: the
 * two counts of a line that moved, from the caller that has both records, so that the exported file ends "… The
 * line moved to Coding agents: 546 in line, was 185." as the card and a run's text do.
 */
export function bottleneckDocument(
  run: FactoryRun,
  graph: FactoryGraph,
  reader: RunReader,
  verdict: Verdict,
  opts: { doc: ArchDocument; scenario: Scenario; trials?: readonly Tried[]; lines?: { now: number; was: number } },
): string {
  const { doc, scenario } = opts
  const blocks: string[] = []

  const alone = run.part === 'lead' && hasLoad(scenario)
  const head = [`Scenario: ${scenario.name}, ${alone ? 'its lead alone' : loadWords(doc, scenario)}`]
  const whatIf = whatIfOf(run, scenario)
  if (run.whatIf) {
    head.push(`What if: ${run.whatIf.name}`)
    for (const change of whatIf?.changes ?? []) head.push(`- ${describeChange(change, graph)}`)
  } else head.push(NO_WHAT_IF)
  blocks.push(head.join('\n'))

  blocks.push(verdictText(verdict))

  const block = blockLines(run, graph, reader, verdict, { doc, scenario, for: 'person', plays: true, ...(opts.trials ? { trials: opts.trials } : {}), ...(opts.lines ? { lines: opts.lines } : {}) }, false)
  if (block.length > 0) blocks.push(block.join('\n'))

  // What is worth a look: the eight and the five about the bottleneck. The second line is said once: where the
  // block above has named it, its finding is not listed (T6.2).
  const c = constraintOf(run, graph, reader, verdict)
  const named = block.some((line) => line.includes(SECOND_LINE))
  const findings = findingsOf(run, graph, reader, { constraint: c }).filter((finding) => !(named && finding.code === 'secondLine'))
  if (findings.length > 0) blocks.push(['Worth a look:', ...findings.map((finding) => `- ${finding.say}`)].join('\n'))

  const not = cannotLines(run, graph, doc)
  if (not.length > 0) blocks.push([`${CANNOT_TELL}:`, ...not.map((line) => `- ${line}`)].join('\n'))

  // A run that no work entered came to nothing: there is no result to call simulated.
  if (run.totals.started > 0) blocks.push(`${SIMULATED}, run ${run.seed}.`)
  return blocks.join('\n\n')
}
