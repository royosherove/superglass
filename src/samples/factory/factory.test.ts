import { loadavg } from 'node:os'
import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { adviseFactory } from '../../factory/advice'
import { checkScenario, readFactory, readRun, simulate, startSimulation } from '../../factory/engine'
import type { FactoryGraph } from '../../factory/engine'
import { slicesIn } from '../../factory/lucks/testkit'
import { SLICE_EVENTS } from '../../factory/lucks/work'
import { verdict, verdictText } from '../../factory/simulate'
import { captionCut } from '../../factory/story/captionFit'
import { runHeadline } from '../../factory/words'
import { conceptById } from '../../model/defaults'
import { BUILT_IN_SCENARIOS, connectDefaults, defaultLinkRole, factoryOf, hasLoad, isTour, nodeFactoryDefaults, resolveEdgeFactory, scenariosOf } from '../../model/factory'
import type { ArchDocument, DiagramContent, FactoryRun, Scenario, ScenarioCheck, ScenarioStep } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { itByTheClock, quickestOf, steadyMs } from '../../testing/time'
import { FIRST_RUN_SAMPLE, loadSample, SAMPLES } from '../index'
import { explodingProblems } from '../quality'
import { ONLY_TELL, onlyFrames, onlySays } from '../standards'
import { DAY } from './kit'

/**
 * The test every AI factory example passes (docs/design/ai-factory-spec.md: 7.4, its five rules; 4.8, test 18).
 *
 * It is asked of every listed example whose document has scenarios of its own, and of every scenario of its
 * own: the document is sound and opens as saved, it has nothing to fix, every scenario can happen, a tour sends
 * nothing, every other lead finishes and travels every hop of its steps in the order they are told, the load
 * stops with nothing gone wrong, every expectation that ships as met is met, and the example keeps up under its
 * load. And the examples made for the AI factory are drawn as the app draws.
 *
 * The built-in scenario, "A working day", is in the picker of every document after the document's own (2.4), so
 * it is played on each of these examples too: it can happen, its lead finishes and its day stops with nothing
 * gone wrong. No verdict is asked of it: the day of "Review becomes the bottleneck" falls behind, as its week does.
 * What it comes to on each of them is pinned as the examples' own scenarios are (`BUILT_IN_COMES_TO`).
 *
 * A scenario is found by its name, as 7.4 has it, never by an id: the ids are the example's own. What 7.4 says
 * of one scenario alone (a lesson: an expectation that ships as not met; the one example that falls behind) is
 * in the tables below, by name. What each example teaches beside this is in its own test (`lessons.test.ts`,
 * `agentPlatform.test.ts`, `agentPlatformScenarios.test.ts`, `lineToFinish.test.ts`).
 *
 * The figures of the runs are pinned since the second pass of 14.2 (23 November: the engine's rules are final
 * for this wave, `ENGINE_VERSION` 2). `COMES_TO` holds, by name, what every scenario of these examples comes to
 * as it ships, read from the engine and from no table: its lead as the strip says it, with the seconds and the
 * cents behind the sentence, and its load as the strip and the card say it, with how the work ended. Everything
 * else here is a sentence, an order or a relation. A row moves only when a rule of the engine, a rate or a
 * number of an example does: whoever moves one on purpose changes the row and tells the lead the old figure and
 * the new (the tables of 7.4 follow the engine: its fifth rule). That each example is tidy in every shape theme
 * is checked with the other examples, in samples.test.ts and labels.test.ts.
 *
 * A scenario with one of its what-ifs: `WITH_A_WHAT_IF` holds it for the example that has no test of its own,
 * "AI software factory" (F). The what-ifs of A to E are pinned where each example's lessons are, in the
 * sentences a person reads in Simulate: `lessons.test.ts` (B to E, its last block) and
 * `agentPlatformScenarios.test.ts` (the reference); the card's verdict of every one of them, F's too, is in
 * Simulate's own `verdict.test.ts`. Here only the four lessons of 7.4 are asked with theirs (`LESSONS`).
 *
 * At the end of the file, the two tests of 4.8 that are about the examples as they ship and what the engine
 * gives: test 10 (a told story costs what the same work costs untold) and test 19 (how much work the reference's
 * loads are to work out, counted in slices of events: the loads as they ship). Tests 14 and 15, of the drawings
 * the owner made first, are in older.test.ts, with the line that is drawn inside their agents.
 */

/** 7.4's A to E, the examples made for the AI factory, in its order: the list marks them and shows them first. */
const MADE_FOR_THE_FACTORY = ['agent-platform-2027', 'ticket-to-pull-request', 'review-bottleneck', 'emails-filtered', 'alarm-at-night']

/**
 * The lessons of 7.4: the expectations that ship as NOT met as drawn (counted from 1, in the scenario's order),
 * and the what-if of the same scenario with which they are met, where 7.4 names one (for C the example's owner
 * does: 7.4 says "not met as drawn" and no more).
 *
 * `gave` and `gaveWith`: the lesson in figures, pinned in the second pass of 14.2 as `COMES_TO` is: what the run
 * gave for each expectation of the scenario, in its order, as drawn and with that what-if (a wait in seconds, a
 * cost in dollars, the rest in pieces of work or visits).
 */
const LESSONS: Record<string, { notMet: readonly number[]; metWith?: string; gave?: string; gaveWith?: string }> = {
  // The wait is held to 2 days and no longer to 1 (with 1 day no what-if met it). As
  // drawn it is 3.6 days and 108 are done; with six reviewers 1.3 days and 318.
  'One pull request in a busy week': { notMet: [1, 2], metWith: 'Six reviewers', gave: '1. 311536.2 · 2. 108 · 3. 5', gaveWith: '1. 115111.04 · 2. 318 · 3. 12' },
  // Forty-four approvals in a day, seven in batches of twenty.
  'Every email, filtered, answered': { notMet: [1], metWith: 'In batches of twenty', gave: '1. 44 · 2. 0.48', gaveWith: '1. 7 · 2. 0.07' },
  // A computer in use from Friday at six until the answer on Monday morning, 63 hours of it ($31.52, $31.78),
  // where the work itself has it in use for 2 minutes and for 21.
  'A reply that waits over the weekend': { notMet: [1], metWith: 'Free its place while it waits', gave: '1. 31.52', gaveWith: '1. 0.02' },
  'An approval that waits over a weekend': { notMet: [1], metWith: 'Free its place while it waits', gave: '1. 31.78', gaveWith: '1. 0.17' },
}

/**
 * The examples that fall behind as drawn, and where. Of 7.4's five the one whose name is its verdict (its second
 * rule); and the drawing in three phases (docs/phases.md), whose one reviewer of today is what its last phase cures.
 */
const FALLS_BEHIND: Record<string, string> = {
  'One pull request in a busy week': 'Reviewers',
  'A ticket, from the board to production': 'Review',
  'Pilot: a reviewer agent reads it first': 'Review',
  'Scale: a pipeline deploys the change': 'Review',
}

/** Scenarios of the first wave that stay beside 7.4's and are about not keeping up. */
const NOT_ASKED_TO_KEEP_UP = ['A budget runs out']

/**
 * What every scenario of these examples comes to as it ships, by its name: the figures of the second pass of
 * 14.2, read from the engine on 23 November at 16:48, after its last change of what a run comes to (16:34).
 *
 * `lead`: the one sentence the strip says of the lead (2.5), and behind it the time to the second and the cost to
 * the cent. `load`, where the scenario has one: the strip's sentence of the load, how the work that started
 * ended, and the verdict of Simulate's card whole (10.5). A tour has no row: nothing travels.
 *
 * Three things 7.4 says in figures can be read off it. "Seven in ten stop here": 28 of 41 mails dropped on the
 * reference, 107 of 156 in D. "All 40 done in …": 3.3 days. And the week of B keeps up with a review of 9
 * minutes: 83 of 90 done and 7 open, its lead done in 32 min 16 s.
 */
const COMES_TO: Record<string, { lead: string; load?: string }> = {
  // A, agent-platform-2027: 7.4's six without the tour, then the three of the first wave that stay.
  'Month-end close': {
    lead: 'Done in 1 day, $0.79 (87909 s, 79 cents)',
    load: '40 of 40 done in 3.3 days, $0.88 each (40 started: 40 done, 0 failed, 0 dropped, 0 open). All 40 done in 3.3 days.',
  },
  'What people see, what the agents did': {
    lead: 'Done in 11 min, $1.10 (639 s, 110 cents)',
  },
  'An approval that waits over a weekend': {
    lead: 'Done in 2.6 days, $33.73 (228808 s, 3373 cents)',
  },
  'Every email, then in batches': {
    lead: 'Done in 23 min, $0.40 (1360 s, 40 cents)',
    load: '12 of 41 done, 27 min typical, $0.41 each (41 started: 12 done, 0 failed, 28 dropped, 1 open). Keeps up.',
  },
  'A thousand agents on a hundred computers': {
    lead: 'Done in 10 min, $1.01 (620 s, 101 cents)',
    load: '1,000 of 1,000 done in 2.4 h, $1.03 each (1000 started: 1000 done, 0 failed, 0 dropped, 0 open). All 1,000 done in 2.4 h.',
  },
  'A durable workflow survives a crash': {
    lead: 'Done in 1 day, $0.80 (87969 s, 80 cents)',
  },
  'A budget runs out': {
    lead: 'Done in 21 min, $2.11 (1259 s, 211 cents)',
    load: '6 of 51 done, 30 min typical, $1.12 each (51 started: 6 done, 38 failed, 6 dropped, 1 open). Most of the work fails: 38 of 51 failed, most of them at Mail stream.',
  },
  'A kill switch stops the swarm': {
    lead: 'Done in 10 min, $1.01 (620 s, 101 cents)',
    load: '40 of 40 done in 1.3 h, $1.04 each (40 started: 40 done, 0 failed, 0 dropped, 0 open). All 40 done in 1.3 h.',
  },
  // B, ticket-to-pull-request
  'A ticket becomes a merged pull request': {
    lead: 'Done in 32 min, $1.43 (1936 s, 143 cents)',
    load: '83 of 90 done, 2.1 h typical, $2.47 each (90 started: 83 done, 0 failed, 0 dropped, 7 open). Keeps up.',
  },
  '…and CI goes red once': {
    lead: 'Done in 54 min, $2.67 (3213 s, 267 cents)',
  },
  // C, review-bottleneck
  'One pull request in a busy week': {
    lead: 'Done in 1.4 h, $0.90 (5220 s, 90 cents)',
    load: '108 of 704 done, 1.9 days typical, $5.92 each (704 started: 108 done, 0 failed, 0 dropped, 596 open). Falls behind at Reviewers: 4.6 an hour arrive there, 1.2 an hour leave.',
  },
  'A routine change, three reviewer agents': {
    lead: 'Done in 1.2 h, $1.56 (4170 s, 156 cents)',
  },
  // D, emails-filtered
  'Every email, filtered, answered': {
    lead: 'Done in 4.5 min, $0.43 (271 s, 43 cents)',
    load: '43 of 156 done, 5.5 min typical, $0.48 each (156 started: 43 done, 0 failed, 107 dropped, 6 open). Keeps up.',
  },
  'A reply that waits over the weekend': {
    lead: 'Done in 2.6 days, $31.91 (226963 s, 3191 cents)',
  },
  // E, alarm-at-night
  'An alarm at 2 a.m.': {
    lead: 'Done in 16 min, $1.01 (937 s, 101 cents)',
    load: '30 of 30 done in 6.2 h, $1.02 each (30 started: 30 done, 0 failed, 0 dropped, 0 open). All 30 done in 6.2 h.',
  },
  // agentcore-on-aws (docs/live-aws.md): one request, four hops.
  'One request for an order': { lead: 'Done in 0.65 s (1 s, 0 cents)' },
  // ticket-in-three-phases (docs/phases.md): a story for each phase, each on the whole drawing, all three phases at once.
  'A ticket, from the board to production': {
    lead: 'Done in 40 min, $0.90 (2400 s, 90 cents)',
    load: '82 of 239 done, 1.5 days typical, $3.05 each (239 started: 82 done, 0 failed, 0 dropped, 157 open). Falls behind at Review: 48 a day arrive there, 16 a day leave.',
  },
  'Pilot: a reviewer agent reads it first': {
    lead: 'Done in 42 min, $1.20 (2521 s, 120 cents)',
    load: '82 of 239 done, 1.5 days typical, $3.06 each (239 started: 82 done, 0 failed, 0 dropped, 157 open). Falls behind at Review: 48 a day arrive there, 16 a day leave.',
  },
  'Scale: a pipeline deploys the change': {
    lead: 'Done in 42 min, $1.20 (2521 s, 120 cents)',
    load: '82 of 239 done, 1.5 days typical, $3.06 each (239 started: 82 done, 0 failed, 0 dropped, 157 open). Falls behind at Review: 48 a day arrive there, 16 a day leave.',
  },
  // built-the-old-way and built-the-fast-lane: the first story of each. Nothing costs anything on the two drawings.
  'Seventeen notes, one night, one landing': { lead: 'Done in 8.5 h (32220 s, 0 cents)' },
  'One note of the owner: a first part on main in 56 minutes': { lead: 'Done in 56 min (6282 s, 0 cents)' },
  // The three true stories of the fast lane: each is one piece of work on the same drawing, with the times of its day.
  'A builder finds a loss; the cure lands in 25 minutes': { lead: 'Done in 25 min (1928 s, 0 cents)' },
  'A reader says no after the landing; cured within the hour': { lead: 'Done in 59 min (3636 s, 0 cents)' },
  'The lead\'s own mistake, and its correction': { lead: 'Done in 13 min (2405 s, 0 cents)' },
  // F, ai-software-factory
  'A chat message becomes a release': {
    lead: 'Done in 52 min, $0.78 (3102 s, 78 cents)',
    load: '11 of 13 done, 1 h typical, $1.52 each (13 started: 11 done, 0 failed, 0 dropped, 2 open). Keeps up.',
  },
  'A routine files its own task': {
    lead: 'Done in 0 s (0 s, 0 cents)',
  },
  // stolen-access-key: the one story of its playbook. Six steps of ten minutes, the watch of thirty and a minute at the forks.
  'A key leaks into a public code repository': { lead: 'Done in 1.5 h (5460 s, 0 cents)' },
  // ransomware-in-a-cloud-account: the one story of its playbook, by the lengths that its steps say: the cut-off and the block inside the first hour, then hours.
  'A stolen sign-in deletes backups and data': { lead: 'Done in 7.4 h (26730 s, 0 cents)' },
  // data-leaves-through-a-staff-account: the one story of its playbook, by the lengths that its steps say: the first copy and the pause inside the first hour, then hours.
  'A staff account copies customer data': { lead: 'Done in 6.6 h (23730 s, 0 cents)' },
}

/**
 * What the built-in scenario comes to on each of these examples, by the scenario's name and the example's id,
 * written as `COMES_TO` writes a row: the picker lists it after the example's own (2.4), so a person plays it
 * on every one of them. Read from the engine on 23 November at 17:36 (`ENGINE_VERSION` 2).
 *
 * Its lead is one piece of work that finds its way by the drawing alone; its load is what every source sends
 * by itself in eight hours from a Monday morning. On D and F that is the day their own first scenario plays;
 * on the reference every source sends, 51 pieces of work where the mail's own scenario sends 41; on C the day
 * falls behind at the coding agents, where its week falls behind at the reviewers; on the old way of building
 * Superglass one piece of work takes 7.7 of the day's 8 hours, so the day is too short to tell.
 */
const BUILT_IN_COMES_TO: Record<string, Record<string, { lead: string; load?: string }>> = {
  'A working day': {
    'agent-platform-2027': {
      lead: 'Done in 21 min, $2.11 (1259 s, 211 cents)',
      load: '19 of 51 done, 30 min typical, $1.18 each (51 started: 19 done, 0 failed, 28 dropped, 4 open). Keeps up.',
    },
    'ticket-to-pull-request': {
      lead: 'Done in 32 min, $1.43 (1936 s, 143 cents)',
      load: '12 of 16 done, 53 min typical, $2.24 each (16 started: 12 done, 0 failed, 0 dropped, 4 open). Keeps up.',
    },
    'review-bottleneck': {
      lead: 'Done in 1.4 h, $0.90 (5220 s, 90 cents)',
      load: '13 of 57 done, 2.4 h typical, $3.12 each (57 started: 13 done, 0 failed, 0 dropped, 44 open). Falls behind at Coding agents: 9 an hour arrive there, 5.6 an hour leave.',
    },
    'emails-filtered': {
      lead: 'Done in 4.5 min, $0.43 (271 s, 43 cents)',
      load: '43 of 156 done, 5.5 min typical, $0.48 each (156 started: 43 done, 0 failed, 107 dropped, 6 open). Keeps up.',
    },
    'alarm-at-night': {
      lead: 'Done in 16 min, $1.01 (937 s, 101 cents)',
      load: '15 of 17 done, 24 min typical, $1.06 each (17 started: 15 done, 0 failed, 0 dropped, 2 open). Keeps up.',
    },
    'agentcore-on-aws': {
      lead: 'Done in 0.65 s (1 s, 0 cents)',
      load: '14 of 14 done, 0.63 s typical (14 started: 14 done, 0 failed, 0 dropped, 0 open). Keeps up.',
    },
    'ticket-in-three-phases': {
      lead: 'Done in 40 min, $0.90 (2400 s, 90 cents)',
      load: '12 of 18 done, 1.1 h typical, $1.18 each (18 started: 12 done, 0 failed, 0 dropped, 6 open). Falls behind at Build: 2.3 an hour arrive there, 1.8 an hour leave.',
    },
    'built-the-old-way': {
      lead: 'Done in 7.7 h (27600 s, 0 cents)',
      load: '1 of 4 done, 7.7 h typical (4 started: 1 done, 0 failed, 0 dropped, 3 open). Too short to tell: work takes about 7.7 h here and the run lasts 8 h. Change "Runs for" under Load.',
    },
    'built-the-fast-lane': {
      lead: 'Done in 57 min (3402 s, 0 cents)',
      load: '8 of 10 done, 1.1 h typical (10 started: 8 done, 0 failed, 0 dropped, 2 open). Keeps up.',
    },
    'ai-software-factory': {
      lead: 'Done in 52 min, $0.78 (3102 s, 78 cents)',
      load: '11 of 13 done, 1 h typical, $1.52 each (13 started: 11 done, 0 failed, 0 dropped, 2 open). Keeps up.',
    },
    // An alarm is rare, so a day brings two keys and nothing waits: the drawing is made to be walked, not loaded.
    'stolen-access-key': {
      lead: 'Done in 1.5 h (5460 s, 0 cents)',
      load: '2 of 2 done, 1.6 h typical (2 started: 2 done, 0 failed, 0 dropped, 0 open). Keeps up.',
    },
    // The ransomware: a response takes most of a working day, so the second alarm of the day is still open at its end.
    'ransomware-in-a-cloud-account': {
      lead: 'Done in 7.4 h (26730 s, 0 cents)',
      load: '1 of 2 done, 7.4 h typical (2 started: 1 done, 0 failed, 0 dropped, 1 open). Keeps up.',
    },
    // The same where data leaves through a staff account: a response takes most of a working day, and nothing waits for another.
    'data-leaves-through-a-staff-account': {
      lead: 'Done in 6.6 h (23730 s, 0 cents)',
      load: '1 of 2 done, 6.6 h typical (2 started: 1 done, 0 failed, 0 dropped, 1 open). Keeps up.',
    },
  },
}

/**
 * What a scenario comes to with one of its what-ifs on the stage, by the scenario's name and the what-if's, in
 * the scenario's order: the figures an example sets in a what-if (half of each rate; three times a model's
 * usual six seconds), which no row as drawn can hold. Read from the engine on 23 November at 17:36, as the app
 * plays a what-if: asked for by its id, on the luck the scenario ships with.
 *
 * `lead` and `load` as `COMES_TO` writes them, the load's verdict held against the load as drawn, as Simulate's
 * card holds it (10.5: "Still falls behind at …" where both do). `gave`: what the run Simulate plays answers
 * each expectation, in the scenario's order, with the number behind the answer.
 *
 * Every what-if of an example that has no test of its own has a row: that is "AI software factory" (7.4, F),
 * whose two keep up and meet "Nothing fails" on the luck they ship with. On other luck neither is asked to.
 */
const WITH_A_WHAT_IF: Record<string, Record<string, { lead: string; load?: string; gave?: string }>> = {
  // F, ai-software-factory
  'A chat message becomes a release': {
    // Chat message every half hour for its hour, Webhook every 45 minutes for its 90, Schedule every twelve
    // hours for its day: 22 pieces of work for 13.
    'Twice the work': {
      lead: 'Done in 52 min, $0.78 (3102 s, 78 cents)',
      load: '18 of 22 done, 1 h typical, $1.65 each (22 started: 18 done, 0 failed, 0 dropped, 4 open). Keeps up.',
      gave: '1. met (0)',
    },
    // Every model takes 18 s for its 6: the lead is 72 s longer, and the day gets as much done.
    'A slower model': {
      lead: 'Done in 53 min, $0.78 (3174 s, 78 cents)',
      load: '11 of 13 done, 1.1 h typical, $1.52 each (13 started: 11 done, 0 failed, 0 dropped, 2 open). Keeps up.',
      gave: '1. met (0)',
    },
  },
}

interface Example {
  id: string
  doc: ArchDocument
  graph: FactoryGraph
  /** The scenarios of its own, in the order of the document. */
  own: Scenario[]
}

/** Every listed example, built once in the basic shapes. One that does not build is said in a test of its own. */
const broken: string[] = []
const listed: Example[] = []
for (const sample of SAMPLES.filter((one) => !one.unlisted)) {
  try {
    const doc = loadSample(sample.id, CLASSIC_THEME)
    if (!doc) throw new Error('it did not load')
    listed.push({ id: sample.id, doc, graph: readFactory(doc), own: doc.factory?.scenarios ?? [] })
  } catch (error) {
    broken.push(`${sample.id}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** Every listed example whose document has scenarios of its own, but for those that only tell: 7.4's A to E, and F once it has its two. */
const FACTORIES = listed.filter((example) => example.own.length > 0 && !ONLY_TELL.includes(example.id))

const example = (id: string): Example => {
  const found = listed.find((one) => one.id === id)
  if (!found) throw new Error(`The example "${id}" is not in the list, or did not build`)
  return found
}

const runs = new Map<string, FactoryRun>()
/** A part of a scenario as it ships, worked out once; with `whatIf`, with that what-if's changes after the scenario's own. */
function run(at: Example, scenario: Scenario, part: 'lead' | 'load', whatIf?: string): FactoryRun {
  const key = `${at.id}|${scenario.id}|${part}|${whatIf ?? ''}`
  let known = runs.get(key)
  if (!known) {
    const tried = whatIf === undefined ? undefined : scenario.whatIfs?.find((one) => one.name === whatIf)
    if (whatIf !== undefined && !tried) throw new Error(`"${scenario.name}" of ${at.id} has no what-if "${whatIf}"`)
    // The what-if's changes are laid in here, after the scenario's own (10.6), so that the test asks the same
    // whether or not the engine lays them in by itself.
    known = simulate(at.graph, tried ? { ...scenario, changes: [...scenario.changes, ...tried.changes] } : scenario, { part })
    runs.set(key, known)
  }
  return known
}

/** A part of a scenario with one of its what-ifs as the app plays it: asked for by the what-if's id (10.6). Worked out once. */
function asked(at: Example, scenario: Scenario, part: 'lead' | 'load', whatIf: string): FactoryRun {
  const key = `${at.id}|${scenario.id}|${part}|asked for with ${whatIf}`
  let known = runs.get(key)
  if (!known) {
    const tried = scenario.whatIfs?.find((one) => one.name === whatIf)
    if (!tried) throw new Error(`"${scenario.name}" of ${at.id} has no what-if "${whatIf}"`)
    known = simulate(at.graph, scenario, { part, whatIf: tried.id })
    runs.set(key, known)
  }
  return known
}

/** What Simulate plays of a scenario: its load when it has one, else its lead (2.3). Its expectations are asked of that. */
const played = (scenario: Scenario): 'lead' | 'load' => (hasLoad(scenario) ? 'load' : 'lead')

/** A step with a hop and no caption: told with the step before it (4.6). */
const isFold = (step: ScenarioStep): boolean => step.hops.length > 0 && step.say.trim() === ''

/** Every diagram of a document: the main one, and the ones its shapes explode into. */
const diagramsOf = (doc: ArchDocument): DiagramContent[] => [doc, ...Object.values(doc.diagrams ?? {})]

/**
 * An expectation as its scenario writes it, with its place from 1 and the shape by what is written on it:
 * "3. longestWait at Reviewer under 86400". A test that fails says which expectation it is about.
 */
function ruleOf(doc: ArchDocument, check: ScenarioCheck, index: number): string {
  const content = check.at?.diagram === undefined ? doc : doc.diagrams?.[check.at.diagram]
  const shape = check.at === undefined ? '' : ` at ${content?.nodes[check.at.node]?.label.replace(/\s+/g, ' ').trim() || check.at.node}`
  return `${index + 1}. ${check.measure}${shape} ${check.is} ${check.value}`
}

/** What a run made of its scenario's expectations, a line each: "3. longestWait at Reviewer under 86400: met". */
function metIn(doc: ArchDocument, result: FactoryRun): string[] {
  return result.checks.map((entry, index) => `${ruleOf(doc, entry.check, index)}: ${entry.passed === true ? 'met' : entry.passed === false ? 'not met' : 'cannot be said'}`)
}

/** The number a run gave for each of them, for the message of a failure: "1. 8150.89 · 2. 2.47 · 3. 69302.44". */
function gaveIn(result: FactoryRun): string {
  return result.checks.map((entry, index) => `${index + 1}. ${entry.value === null ? 'nothing' : Math.round(entry.value * 100) / 100}`).join(' · ')
}

/** A lead as `COMES_TO` writes it: the strip's sentence, then the time to the second and the cost to the cent. */
function leadCameTo(graph: FactoryGraph, lead: FactoryRun): string {
  return `${runHeadline(lead, graph)} (${Math.round(lead.ended)} s, ${Math.round(lead.totals.cost * 100)} cents)`
}

/**
 * A load as `COMES_TO` writes it: the strip's sentence, how the work that started ended, and the card's verdict
 * whole. With `was`, the run the card holds it against (a what-if's run against the run as drawn: 10.5).
 */
function loadCameTo(graph: FactoryGraph, load: FactoryRun, was?: FactoryRun): string {
  const { started, done, failed, dropped, open } = load.totals
  return `${runHeadline(load, graph)} (${started} started: ${done} done, ${failed} failed, ${dropped} dropped, ${open} open). ${verdictText(verdict(load, graph, readRun(load, graph), was))}`
}

/** What a run answers each expectation of its scenario, as `WITH_A_WHAT_IF` writes it: "1. met (0) · 2. not met (87567.49)". */
function answersIn(result: FactoryRun): string {
  return result.checks
    .map((entry, index) => `${index + 1}. ${entry.passed === true ? 'met' : entry.passed === false ? 'not met' : 'cannot be said'} (${entry.value === null ? 'nothing' : Math.round(entry.value * 100) / 100})`)
    .join(' · ')
}

/** How large a run is, for the tests that time one: "518 started: 70 done, 0 failed, 367 dropped, 81 open, in 8489 spans". */
function sizeOf(result: FactoryRun): string {
  const { started, done, failed, dropped, open } = result.totals
  return `${started} started: ${done} done, ${failed} failed, ${dropped} dropped, ${open} open, in ${result.spans.length} spans`
}

/**
 * The answers of a told run that are shown too early (4.6, T3: the answer to a call comes back in the step the
 * call is told in, unless a later step moves the call on from a waiting place): a move back along a connector
 * that carries an earlier step than a move made before it by the same call or by a call made under it.
 */
function earlyAnswers(result: FactoryRun, steps: readonly ScenarioStep[]): string[] {
  const place = new Map(steps.map((step, index) => [step.id, index]))
  const parentOf = new Map(result.items.map((item) => [item.id, item.parent]))
  const under = (item: number, ancestor: number): boolean => {
    for (let one: number | null = item; one !== null; one = parentOf.get(one) ?? null) if (one === ancestor) return true
    return false
  }
  const told = result.spans.filter((span) => span.kind === 'move' && span.step !== undefined && place.has(span.step))
  const early: string[] = []
  for (const answer of told) {
    if (!answer.back) continue
    const before = told.filter((move) => move.id < answer.id && under(move.item, answer.item))
    const latest = Math.max(...before.map((move) => place.get(move.step as string) as number))
    if (latest > (place.get(answer.step as string) as number)) early.push(`${answer.at} in ${answer.step}`)
  }
  return early
}

/**
 * The letters of the longest sentence that the list of scenarios was seen to show whole on its two lines, at the
 * usual size of the window's words ("A kill switch stops the swarm" of "Agent platform 2027").
 */
const SEEN_WHOLE_IN_THE_LIST = 172

describe('the AI factory examples in the list', () => {
  it('all build: every listed example is a document', () => {
    expect(broken).toEqual([])
  })

  it('come first, in the order of 7.4, and are marked as factories', () => {
    // After 7.4's five, the example of what a shape stands for in AWS (docs/live-aws.md): it opens in AI factory, and is not one of 7.4's.
    // And the drawing in three phases (docs/phases.md): it opens in AI factory, and is not one of 7.4's either.
    // And the two drawings of how Superglass is built, the old way and the fast lane: neither is one of 7.4's.
    expect(SAMPLES.filter((sample) => sample.factory).map((sample) => sample.id)).toEqual([...MADE_FOR_THE_FACTORY, 'agentcore-on-aws', 'ticket-in-three-phases', 'built-the-old-way', 'built-the-fast-lane'])
    expect(SAMPLES.slice(0, MADE_FOR_THE_FACTORY.length).map((sample) => sample.id)).toEqual(MADE_FOR_THE_FACTORY)
    for (const sample of SAMPLES.filter((one) => one.factory)) {
      expect(sample.testing ?? false, sample.id).toBe(false)
      expect(sample.unlisted ?? false, sample.id).toBe(false)
    }
  })

  it('have scenarios of their own, each of them: they are the examples this file holds to 7.4', () => {
    const withScenarios = FACTORIES.map((one) => one.id)
    for (const id of MADE_FOR_THE_FACTORY) expect(withScenarios, id).toContain(id)
    // Beside the five, "AI software factory" has its two (7.4, F), and is held to this file with them; the
    // delivery workflows and "A line to finish" have none (G, H): they play the built-in scenario.
    // And the AWS example has its one request (docs/live-aws.md): held to this file's figures with it.
    // And the drawing in three phases has its one ticket (docs/phases.md): held to this file's figures too.
    // And the two drawings of how Superglass is built have their stories: held to this file's figures too.
    // And the stolen access key, the ransomware and the staff account have the one story of their playbooks: held to this file's figures too.
    expect(withScenarios.filter((id) => !MADE_FOR_THE_FACTORY.includes(id))).toEqual(['agentcore-on-aws', 'ticket-in-three-phases', 'built-the-old-way', 'built-the-fast-lane', 'ai-software-factory', 'stolen-access-key', 'ransomware-in-a-cloud-account', 'data-leaves-through-a-staff-account'])
    expect(example('ai-software-factory').own.length).toBe(2)
  })

  /** Every story of every example, by its example and its name, with what it is about. */
  const everyStory = (): Array<{ story: string; about: string }> =>
    SAMPLES.flatMap((sample) => {
      const doc = loadSample(sample.id, CLASSIC_THEME)
      return doc ? factoryOf(doc).scenarios.map((scenario) => ({ story: `${sample.id}, "${scenario.name}"`, about: scenario.about })) : []
    })

  it('show what every story of every example is about whole on the stage: its own wrap cuts none at its widest', () => {
    const stories = everyStory().map(({ story, about }) => ({ story, cut: captionCut(about) }))
    expect(stories.length).toBeGreaterThan(20)
    expect(stories.filter((one) => one.cut !== null).map((one) => `${one.story} is shown as far as "…${one.cut?.ends}"`)).toEqual([])
  })

  it('say what a story is about in no more letters than the longest that the list of scenarios was seen to show whole: a first fence, for the list wraps by words in a style sheet and only a look holds its two lines', () => {
    expect(everyStory().filter((one) => one.about.length > SEEN_WHOLE_IN_THE_LIST).map((one) => `${one.story}: ${one.about.length} letters`)).toEqual([])
  })

  it('say on their card no number of scenarios that is not the document\'s', () => {
    const numbers = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
    for (const sample of SAMPLES) {
      const said = new RegExp(`\\b(\\d+|${numbers.join('|')}) scenarios?\\b`, 'i').exec(sample.description)
      const document = listed.find((one) => one.id === sample.id)
      if (!said || !document) continue
      const count = /^\d+$/.test(said[1]) ? Number(said[1]) : numbers.indexOf(said[1].toLowerCase())
      expect(count, `${sample.id} says "${said[0]}" on its card`).toBe(document.own.length)
    }
  })

  it('have every scenario the tables of this file name, with the what-if and the expectations a lesson names', () => {
    const all = FACTORIES.flatMap((one) => one.own)
    const names = all.map((one) => one.name)
    // A table by name needs one scenario of a name among all these examples.
    expect(names.filter((name, index) => names.indexOf(name) !== index), 'a name that two scenarios have').toEqual([])
    for (const name of [...Object.keys(LESSONS), ...Object.keys(FALLS_BEHIND), ...NOT_ASKED_TO_KEEP_UP, ...Object.keys(COMES_TO), ...Object.keys(WITH_A_WHAT_IF)]) expect(names, `a scenario named "${name}"`).toContain(name)
    // A tour sends nothing, so it comes to nothing: it has no row of figures. Every other scenario has one.
    expect(all.filter((one) => !isTour(one)).map((one) => one.name).sort()).toEqual(Object.keys(COMES_TO).sort())
    // The built-in scenarios have a row for each of these examples, and for nothing else.
    expect(Object.keys(BUILT_IN_COMES_TO)).toEqual(BUILT_IN_SCENARIOS.map((one) => one.name))
    for (const [builtIn, rows] of Object.entries(BUILT_IN_COMES_TO)) expect(Object.keys(rows).sort(), `the rows of the built-in "${builtIn}"`).toEqual(FACTORIES.map((one) => one.id).sort())
    // A row of a what-if names a what-if of its scenario. And an example that has no test of its own (every one
    // but the five made for the AI factory) has a row here for each of its what-ifs, in the scenario's order.
    for (const [name, rows] of Object.entries(WITH_A_WHAT_IF)) {
      const whatIfs = (all.find((one) => one.name === name)?.whatIfs ?? []).map((whatIf) => whatIf.name)
      for (const whatIf of Object.keys(rows)) expect(whatIfs, `a what-if of "${name}" named "${whatIf}"`).toContain(whatIf)
    }
    for (const one of FACTORIES.filter((each) => !MADE_FOR_THE_FACTORY.includes(each.id)).flatMap((each) => each.own)) {
      expect(Object.keys(WITH_A_WHAT_IF[one.name] ?? {}), `the rows of the what-ifs of "${one.name}"`).toEqual((one.whatIfs ?? []).map((whatIf) => whatIf.name))
    }
    for (const [name, lesson] of Object.entries(LESSONS)) {
      const scenario = all.find((one) => one.name === name)
      if (!scenario) continue
      for (const number of lesson.notMet) expect(scenario.expects[number - 1], `expectation ${number} of "${name}"`).toBeDefined()
      if (lesson.metWith !== undefined) expect((scenario.whatIfs ?? []).map((whatIf) => whatIf.name), `"${name}"`).toContain(lesson.metWith)
    }
    // A scenario that falls behind does so under a load.
    for (const name of Object.keys(FALLS_BEHIND)) expect(all.filter((one) => one.name === name).every(hasLoad), `"${name}" has a load`).toBe(true)
  })

  it('start a first-time visitor on the reference, a whole agent platform, with a told scenario of its own in hand', () => {
    expect(FIRST_RUN_SAMPLE).toBe('agent-platform-2027')
    expect(FIRST_RUN_SAMPLE).toBe(MADE_FOR_THE_FACTORY[0])
    const doc = loadSample(FIRST_RUN_SAMPLE)
    expect(doc).not.toBeNull()
    // The scenario in hand when a document opens is its first one: one of the example's own, with a story to step through.
    const first = scenariosOf(doc as ArchDocument)[0]
    expect((doc as ArchDocument).factory?.scenarios[0]).toBe(first)
    expect(first.steps.length).toBeGreaterThan(5)
  })

  it('leave every example that has no scenario of its own without an AI factory part: it plays the built-in scenario', () => {
    const without = SAMPLES.filter((sample) => !listed.some((one) => one.id === sample.id && one.own.length > 0) && !broken.some((line) => line.startsWith(`${sample.id}:`)))
    expect(without.length).toBeGreaterThan(0)
    for (const sample of without) {
      const doc = loadSample(sample.id) as ArchDocument
      expect(doc.factory, sample.id).toBeUndefined()
      expect(scenariosOf(doc), sample.id).toBe(BUILT_IN_SCENARIOS)
    }
  })

  it('hold the examples that only tell to no figure: each is a listed example with a scenario of its own, no step of it has a hop, and the built-in scenario starts no work on it', () => {
    const withStory = listed.filter((one) => one.own.length > 0)
    const telling = withStory.filter((one) => ONLY_TELL.includes(one.id))
    expect(ONLY_TELL.filter((id) => !withStory.some((one) => one.id === id))).toEqual([])
    expect(FACTORIES.filter((one) => ONLY_TELL.includes(one.id)).map((one) => one.id)).toEqual([])
    expect([...FACTORIES, ...telling].map((one) => one.id).sort()).toEqual(withStory.map((one) => one.id).sort())
    for (const { id, graph, own } of telling) {
      expect(own.flatMap((scenario) => scenario.steps.flatMap((step) => step.hops)), id).toEqual([])
      for (const builtIn of BUILT_IN_SCENARIOS) expect(simulate(graph, builtIn, { part: 'lead' }).totals.started, `${id}, ${builtIn.name}`).toBe(0)
    }
  })

  it('store the key of an older file in no example', () => {
    const stores = SAMPLES.map((sample) => loadSample(sample.id) as ArchDocument).filter((doc) => doc.factory !== undefined && 'picture' in doc.factory)
    expect(stores.map((doc) => doc.name)).toEqual([])
  })
})

describe.each(FACTORIES.map((one) => one.id))('factory example %s', (id) => {
  const at = example(id)
  const { doc, graph, own } = at
  /** Made for the AI factory (A to E): drawn with the kit, on the concepts' usual numbers. F keeps what the owner drew. */
  const made = MADE_FOR_THE_FACTORY.includes(id)

  it('is a sound document that opens from a file as it was saved', () => {
    expect(explodingProblems(doc)).toEqual([])
    const parsed = parseDocument(serializeDocument(doc))
    expect(parsed.warnings).toEqual([])
    expect(parsed.repairs).toBe(0)
    expect(parsed.doc).toEqual(doc)
  })

  it('is drawn with the concepts of the catalogue: every shape is one, but for a zone that only frames shapes and a note that only says words', () => {
    for (const content of diagramsOf(doc)) for (const node of Object.values(content.nodes)) if (!onlyFrames(content, node) && !onlySays(content, node)) expect(conceptById(node.concept), node.id).toBeDefined()
  })

  it('stores a run property only where its story needs one', () => {
    for (const content of diagramsOf(doc)) {
      const nodes = Object.values(content.nodes)
      const edges = Object.values(content.edges)
      // Nothing is stored that the concept already says: every number on a shape differs from its default.
      for (const node of nodes) {
        if (!node.factory) continue
        const defaults = nodeFactoryDefaults(content, node) as unknown as Record<string, unknown>
        expect(Object.keys(node.factory).length, node.id).toBeGreaterThan(0)
        for (const [field, value] of Object.entries(node.factory)) {
          expect(JSON.stringify(value), `${node.id}.${field} is not what its concept says`).not.toBe(JSON.stringify(defaults[field]))
        }
      }
      // A connector's role is stored only where the model's own rules would read it as something else.
      const withRole = edges.filter((edge) => edge.factory?.role !== undefined)
      for (const edge of withRole) expect(defaultLinkRole(content, edge), edge.id).not.toBe(edge.factory?.role)
      for (const edge of edges) {
        for (const field of Object.keys(edge.factory ?? {})) expect(['role', 'on', 'times', 'share', 'parks', 'carries', 'only'], `${edge.id}.${field}`).toContain(field)
      }
      if (!made) continue
      // An example made for the AI factory runs on its concepts: few roles are stored, and most shapes store nothing.
      expect(withRole.length).toBeLessThanOrEqual(edges.length / 4)
      expect(nodes.filter((node) => node.factory).length).toBeLessThanOrEqual(nodes.length / 2)
    }
  })

  it('has nothing to fix: nothing under "Will not run", nothing under "Worth fixing" (ideas may stand)', () => {
    const toFix = (level: string): boolean => level === 'error' || level === 'warning'
    expect(graph.problems.filter((problem) => toFix(problem.level)).map((problem) => `${problem.level}, ${problem.code}: ${problem.say}`)).toEqual([])
    expect(adviseFactory(doc, graph).filter((row) => toFix(row.level)).map((row) => `${row.level}, ${row.code}: ${row.say}`)).toEqual([])
  })

  it('says what each scenario is, in the words 7.4 asks for', () => {
    // One scenario is enough ("An alarm at 2 a.m." has one).
    expect(own.length).toBeGreaterThanOrEqual(1)
    expect(new Set(own.map((one) => one.name)).size).toBe(own.length)
    expect(new Set(own.map((one) => one.id)).size).toBe(own.length)
    for (const one of own) {
      const of = `"${one.name}"`
      expect(one.id, of).toMatch(/^s_[a-z0-9_]+$/)
      expect(one.name.trim(), of).toBe(one.name)
      expect(one.name.length, of).toBeGreaterThan(8)
      expect(one.name.length, of).toBeLessThanOrEqual(60)
      // Not the name of a built-in scenario: the picker lists both.
      expect(BUILT_IN_SCENARIOS.map((builtIn) => builtIn.name), of).not.toContain(one.name)
      // An "About" of one to three sentences, short enough for the picker.
      expect(one.about, of).toMatch(/^[A-Z].*[.?]$/)
      expect(one.about.split(/[.?] /).length, of).toBeLessThanOrEqual(3)
      expect(one.about.length, of).toBeLessThanOrEqual(220)
      expect(new Set(one.steps.map((step) => step.id)).size, of).toBe(one.steps.length)
      one.steps.forEach((step, index) => {
        const where = `step ${index + 1} of ${of}`
        if (isFold(step)) {
          // A fold has no caption and no title of its own, and a step before it to be told with (4.6).
          expect(step.say, where).toBe('')
          expect(step.title, where).toBeUndefined()
          expect(index, where).toBeGreaterThan(0)
          return
        }
        // A caption a person could read out: a sentence or two. One that runs on ends with a comma, and the
        // next one carries on in lower case ("…through the gateway," "and tool calls.").
        const before = one.steps.slice(0, index).reverse().find((earlier) => !isFold(earlier))
        const carriesOn = before !== undefined && before.say.endsWith(',')
        expect(step.say.trim(), where).toBe(step.say)
        expect(step.say, where).toMatch(carriesOn ? /^[a-z].*[.?,]$/ : /^[A-Z].*[.?,]$/)
        expect(step.say.length, where).toBeLessThanOrEqual(220)
        if (step.say.endsWith(',')) expect(one.steps.slice(index + 1).some((later) => !isFold(later)), `${where} runs on into a next caption`).toBe(true)
        // A short name for the lists, of two characters or more ("CI"). 7.4 gives one to every stop of A to E;
        // the second story of F has none, and the lists then show the first words of its captions.
        if (made || step.title !== undefined) {
          expect(step.title?.trim(), where).toBe(step.title)
          expect(step.title?.length ?? 0, where).toBeGreaterThanOrEqual(2)
        }
        expect(step.hops.length > 0 || step.at !== undefined, `${where} moves something or points at a shape`).toBe(true)
      })
      // A change of the scenario's own, an expectation and a what-if need no sentence. One that is given is one.
      for (const change of one.changes) if (change.say !== undefined) expect(change.say.trim().length, of).toBeGreaterThan(0)
      for (const check of one.expects) if (check.say !== undefined) expect(check.say.trim().length, of).toBeGreaterThan(0)
      // A what-if: a name of 1 to 60 characters, once in its scenario, and a change that holds for the whole run.
      const whatIfs = one.whatIfs ?? []
      expect(new Set(whatIfs.map((whatIf) => whatIf.id)).size, of).toBe(whatIfs.length)
      expect(new Set(whatIfs.map((whatIf) => whatIf.name)).size, of).toBe(whatIfs.length)
      for (const whatIf of whatIfs) {
        const what = `what-if "${whatIf.name}" of ${of}`
        expect(whatIf.id, what).toMatch(/^w_[a-z0-9_]+$/)
        expect(whatIf.name.trim(), what).toBe(whatIf.name)
        expect(whatIf.name.length, what).toBeGreaterThanOrEqual(1)
        expect(whatIf.name.length, what).toBeLessThanOrEqual(60)
        expect(whatIf.changes.length, what).toBeGreaterThan(0)
        for (const change of whatIf.changes) {
          expect(change.from, what).toBeUndefined()
          expect(change.until, what).toBeUndefined()
        }
        if (whatIf.about !== undefined) expect(whatIf.about, what).toMatch(/^[A-Z].*[.?]$/)
      }
    }
  })

  it('gives the same run every time, of the lead and of the load', () => {
    const again = readFactory(loadSample(id, CLASSIC_THEME) as ArchDocument)
    for (const one of own) {
      for (const part of ['lead', 'load'] as const) expect(simulate(again, one, { part }).totals, `"${one.name}", the ${part}`).toEqual(run(at, one, part).totals)
    }
  })

  /* ------------------------------------------------------------- test 18 of 4.8, a scenario at a time */

  describe.each(own.map((one) => one.name))('"%s"', (name) => {
    const scenario = own.find((one) => one.name === name) as Scenario
    const tour = isTour(scenario)
    const told = scenario.steps.filter((step) => step.hops.length > 0)

    it('can happen: it names what is there, and no step is one that cannot happen', () => {
      expect(checkScenario(graph, scenario).map((problem) => `${problem.level}, ${problem.code}: ${problem.say}`)).toEqual([])
    })

    it('has nothing to fix with it in hand: nothing under "Will not run" or "Worth fixing"', () => {
      const rows = adviseFactory(doc, graph, scenario).filter((row) => row.level === 'error' || row.level === 'warning')
      expect(rows.map((row) => `${row.level}, ${row.code}: ${row.say}`)).toEqual([])
    })

    if (tour) {
      // A tour tells the drawing and has no lead (2.3): nothing travels, and nothing more is asked of it.
      it('is a tour: it tells the drawing, and its run of the lead is empty', () => {
        const lead = run(at, scenario, 'lead')
        expect(lead.items).toEqual([])
        expect(lead.spans).toEqual([])
        expect(lead.totals).toMatchObject({ started: 0, done: 0, failed: 0, open: 0 })
        expect(lead.marks.filter((mark) => mark.kind === 'problem')).toEqual([])
      })
      return
    }

    it('its lead finishes: one piece of work, done, with nothing gone wrong', () => {
      const lead = run(at, scenario, 'lead')
      expect(lead.stopped).toBe('finished')
      expect(lead.totals).toMatchObject({ started: 1, done: 1, failed: 0, dropped: 0, open: 0 })
      expect(lead.marks.filter((mark) => mark.kind === 'problem').map((mark) => mark.say)).toEqual([])
      // The reader marks it, and it is the only piece of work there is (2.3).
      expect(readRun(lead, graph).cases().map((one) => one.lead)).toEqual([true])
    })

    if (told.length > 0) it('its lead travels every hop of every step, in the order they are told, and no answer comes early', () => {
      const lead = run(at, scenario, 'lead')
      const moves = lead.spans.filter((span) => span.kind === 'move' && span.step !== undefined)
      const firstMove = new Map<string, number>()
      for (const span of moves) if (!firstMove.has(span.step as string)) firstMove.set(span.step as string, span.start)
      let before = -1
      for (const step of told) {
        const where = `step ${scenario.steps.indexOf(step) + 1} "${step.title ?? step.say}"`
        const when = firstMove.get(step.id)
        expect(when, `${where} happens`).toBeDefined()
        expect(when as number, `${where} comes after the step before it`).toBeGreaterThanOrEqual(before)
        before = when as number
        for (const hop of step.hops) expect(moves.some((span) => span.step === step.id && span.at === hop.edge), `${where} travels ${hop.edge}`).toBe(true)
      }
      // No answer comes back before the steps that moved its call on.
      expect(earlyAnswers(lead, scenario.steps)).toEqual([])
      // And the moves are in the record in the order of the steps: none carries an earlier step than one
      // already seen, so no stop shows what happens after the next one.
      const place = new Map(scenario.steps.map((step, index) => [step.id, index]))
      let latest = -1
      for (const move of [...moves].sort((a, b) => a.start - b.start || a.id - b.id)) {
        const index = place.get(move.step as string) as number
        expect(index, `${move.at} at ${move.start} s is told in ${move.step}, after a later step was seen`).toBeGreaterThanOrEqual(latest)
        latest = index
      }
    })

    if (hasLoad(scenario)) it('its load stops when the work is done or the time is up, with nothing gone wrong', () => {
      const load = run(at, scenario, 'load')
      expect(['finished', 'timeUp'], `it stopped as ${load.stopped}`).toContain(load.stopped)
      expect(load.totals.started).toBeGreaterThan(1)
      expect(load.totals.done).toBeGreaterThan(0)
      expect(load.marks.filter((mark) => mark.kind === 'problem').map((mark) => mark.say)).toEqual([])
    })

    if (scenario.expects.length > 0) it('meets every expectation as it ships, but the ones that are its lesson', () => {
      const lesson: (typeof LESSONS)[string] = LESSONS[name] ?? { notMet: [] }
      const part = played(scenario)
      // Each expectation in words, so that one that is not as it ships is named: its measure, where, its bound,
      // and beside it what the run gave.
      const shipsAs = scenario.expects.map((check, index) => `${ruleOf(doc, check, index)}: ${lesson.notMet.includes(index + 1) ? 'not met' : 'met'}`)
      const asDrawn = run(at, scenario, part)
      expect(metIn(doc, asDrawn), `as drawn, the ${part} gave ${gaveIn(asDrawn)}`).toEqual(shipsAs)
      if (lesson.gave !== undefined) expect(gaveIn(asDrawn), `the lesson in figures, as drawn (${shipsAs.join('; ')})`).toBe(lesson.gave)
      // The lesson: what is not met as drawn is met with the what-if 7.4 names.
      if (lesson.metWith === undefined) return
      const tried = run(at, scenario, part, lesson.metWith)
      const withIt = metIn(doc, tried)
      for (const number of lesson.notMet) {
        expect(withIt[number - 1], `with "${lesson.metWith}", the ${part} gave ${gaveIn(tried)}`).toBe(`${ruleOf(doc, scenario.expects[number - 1], number - 1)}: met`)
      }
      if (lesson.gaveWith !== undefined) expect(gaveIn(tried), `the lesson in figures, with "${lesson.metWith}"`).toBe(lesson.gaveWith)
    })

    it('comes to what it came to when the figures were pinned: its lead to the second and the cent, its load piece for piece, each in the sentence a person reads', () => {
      const now: { lead: string; load?: string } = { lead: leadCameTo(graph, run(at, scenario, 'lead')) }
      if (hasLoad(scenario)) now.load = loadCameTo(graph, run(at, scenario, 'load'))
      // A figure that moved is shown beside the one that is pinned. Moved on purpose (a rule of the engine, a rate,
      // a number of the example): the row of COMES_TO follows, and the lead hears the old figure and the new.
      expect(now, `"${name}" of ${id}, as the engine gives it now, against its row of COMES_TO`).toEqual(COMES_TO[name])
    })

    // With each of its what-ifs that has a row. A row whose what-if is gone from the scenario is said by its name.
    const withRows = Object.keys(WITH_A_WHAT_IF[name] ?? {})
    if (withRows.length > 0) it.each(withRows)('with its what-if "%s" comes to what it came to when the figures were pinned: its lead, its load beside the load as drawn, and what each expectation is answered', (whatIfName) => {
      const tried = scenario.whatIfs?.find((one) => one.name === whatIfName)
      expect(tried, `"${name}" of ${id} has the what-if "${whatIfName}" (it has ${(scenario.whatIfs ?? []).map((one) => `"${one.name}"`).join(', ') || 'none'})`).toBeDefined()
      const now: { lead: string; load?: string; gave?: string } = { lead: leadCameTo(graph, asked(at, scenario, 'lead', whatIfName)) }
      if (hasLoad(scenario)) now.load = loadCameTo(graph, asked(at, scenario, 'load', whatIfName), run(at, scenario, 'load'))
      // The expectations are asked of what Simulate plays (2.3), with the what-if as without.
      const part = played(scenario)
      const plays = asked(at, scenario, part, whatIfName)
      if (scenario.expects.length > 0) now.gave = answersIn(plays)
      expect(now, `"${name}" of ${id} with "${whatIfName}", as the engine gives it now, against its row of WITH_A_WHAT_IF`).toEqual(WITH_A_WHAT_IF[name][whatIfName])
      // Asked for by its id, the what-if is said in the record, and its changes come after the scenario's own
      // (10.6): the run is the one this file works out for a lesson, with the changes laid in by hand.
      expect(plays.whatIf).toEqual({ id: tried?.id, name: whatIfName })
      expect(plays.totals, 'asked for by its id, against its changes laid in after the scenario\'s own').toEqual(run(at, scenario, part, whatIfName).totals)
    })

    if (hasLoad(scenario) && !NOT_ASKED_TO_KEEP_UP.includes(name)) it(
      name in FALLS_BEHIND ? `falls behind at ${FALLS_BEHIND[name]} under its load, as its example means it to` : 'keeps up under its load',
      () => {
        const load = run(at, scenario, 'load')
        // The verdict of the card (10.5), as Simulate says it of this run with no what-if on the stage. Every
        // load ends on one (7.4's second rule): a verdict that says nothing is a failure here, not a way round.
        const said = verdict(load, graph, readRun(load, graph)).say
        expect(said, 'the verdict of its load is a sentence').not.toBe('')
        if (name in FALLS_BEHIND) expect(said).toMatch(new RegExp(`^Falls behind at ${FALLS_BEHIND[name]}\\b`))
        else expect(said).toMatch(/^(Keeps up|All )/)
      },
    )
  })

  /* ------------------------------------------------------------- the built-in scenario, beside its own (2.4) */

  it.each(BUILT_IN_SCENARIOS.map((one) => one.name))('plays the built-in "%s" too, which its picker lists after its own: the lead finishes, and the load stops with nothing gone wrong', (builtInName) => {
    const builtIn = BUILT_IN_SCENARIOS.find((one) => one.name === builtInName) as Scenario
    // The picker of the document: its own scenarios in their order, and after them the built-in one (2.4).
    expect(scenariosOf(doc).map((one) => one.id)).toEqual([...own, ...BUILT_IN_SCENARIOS].map((one) => one.id))
    expect(checkScenario(graph, builtIn).map((problem) => `${problem.level}, ${problem.code}: ${problem.say}`)).toEqual([])
    // Its lead is one piece of work that finds its way by the drawing alone, with no step to tell it: it goes
    // all the way, as the lead of each scenario of the example's own does.
    const lead = run(at, builtIn, 'lead')
    expect(lead.stopped, 'its lead').toBe('finished')
    expect(lead.totals, 'its lead').toMatchObject({ started: 1, done: 1, failed: 0, dropped: 0, open: 0 })
    expect(lead.marks.filter((mark) => mark.kind === 'problem').map((mark) => mark.say), 'its lead').toEqual([])
    expect(readRun(lead, graph).cases().map((one) => one.lead), 'its lead').toEqual([true])
    if (!hasLoad(builtIn)) return
    // Its load is what the sources send by themselves. No verdict is asked of it: under a plain working day
    // "Review becomes the bottleneck" falls behind at its coding agents, and that is what the example is for.
    const load = run(at, builtIn, 'load')
    expect(['finished', 'timeUp'], `its load stopped as ${load.stopped}`).toContain(load.stopped)
    expect(load.totals.started, 'its load').toBeGreaterThan(1)
    expect(load.totals.done, 'its load').toBeGreaterThan(0)
    expect(load.marks.filter((mark) => mark.kind === 'problem').map((mark) => mark.say), 'its load').toEqual([])
  })

  it.each(BUILT_IN_SCENARIOS.map((one) => one.name))('the built-in "%s" comes here to what it came to when the figures were pinned: its lead to the second and the cent, its load piece for piece', (builtInName) => {
    const builtIn = BUILT_IN_SCENARIOS.find((one) => one.name === builtInName) as Scenario
    const now: { lead: string; load?: string } = { lead: leadCameTo(graph, run(at, builtIn, 'lead')) }
    if (hasLoad(builtIn)) now.load = loadCameTo(graph, run(at, builtIn, 'load'))
    // A figure that moved is shown beside the one that is pinned, as for a scenario of the example's own.
    expect(now, `the built-in "${builtInName}" on ${id}, as the engine gives it now, against its row of BUILT_IN_COMES_TO`).toEqual(BUILT_IN_COMES_TO[builtInName]?.[id])
  })
})

/* ------------------------------------------------------------------ drawn as the app draws (7.4, third rule) */

/** A to E, and "A line to finish". F and G keep the looks the owner drew (17, row 8). */
describe.each([...MADE_FOR_THE_FACTORY, 'line-to-finish'])('%s is drawn as the app draws', (id) => {
  it('every connector has the dash, the width, the arrowheads and the data flow its role gets when it is made', () => {
    const { doc } = example(id)
    const differs: string[] = []
    for (const content of diagramsOf(doc)) {
      for (const edge of Object.values(content.edges)) {
        const role = resolveEdgeFactory(content, edge).role
        const asMade = connectDefaults(content, edge)
        for (const field of ['dash', 'width', 'arrowEnd', 'arrowStart'] as const) {
          if (asMade.style[field] !== edge.style[field]) differs.push(`${edge.id} (${role}): ${field} is ${edge.style[field]}, the app draws ${asMade.style[field]}`)
        }
        // In Basic packets travel a hand-off and a call, and never a use or a relation (2.10; 16, check 26).
        const flows = edge.flow?.enabled !== false
        if (flows !== (asMade.flow?.enabled !== false)) differs.push(`${edge.id} (${role}): its data flow is ${flows ? 'on' : 'off'}`)
        if (flows !== (role === 'flow' || role === 'call')) differs.push(`${edge.id} (${role}): a ${role === 'uses' ? 'use' : role === 'link' ? 'relation' : 'hand-off or call'} with its data flow ${flows ? 'on' : 'off'}`)
      }
    }
    expect(differs).toEqual([])
  })
})

/* ------------------------------------------------------------------ what the engine gives (4.8, tests 10 and 19) */

/*
 * The two tests of 4.8 that are about the examples as they ship and about what the engine really gives: a told
 * story costs what the same work costs untold (T3, 4.6), and the reference's loads are worked out in the time a
 * person will wait for. One is a relation, the other a length of time; since the second pass of 14.2 each also
 * says the figure it is about, as the engine gives it: what the ticket takes and costs, and how large the runs
 * are that are timed.
 */

/** A scenario of an example by its name in 7.4. */
function named(id: string, name: string): { at: Example; scenario: Scenario } {
  const at = example(id)
  const scenario = at.own.find((one) => one.name === name)
  if (!scenario) throw new Error(`${id} has no scenario "${name}" (it has ${at.own.map((one) => `"${one.name}"`).join(', ') || 'none'})`)
  return { at, scenario }
}

describe('the tests of 4.8 that are about what the engine gives', () => {
  it('test 10: the told "A ticket becomes a merged pull request" takes, to the second, and costs, to the cent, what the same ticket does untold', () => {
    const { at, scenario } = named('ticket-to-pull-request', 'A ticket becomes a merged pull request')
    expect(scenario.steps.filter((step) => step.hops.length > 0).length, 'it is a told scenario').toBeGreaterThan(5)
    const told = simulate(at.graph, scenario, { part: 'lead' })
    const untold = simulate(at.graph, { ...scenario, steps: [] }, { part: 'lead' })
    expect(told.totals).toMatchObject({ started: 1, done: 1 })
    expect(untold.totals).toMatchObject({ started: 1, done: 1 })
    expect(told.ended).toBeGreaterThan(0)
    expect(told.totals.cost).toBeGreaterThan(0)
    expect(Math.round(told.ended)).toBe(Math.round(untold.ended))
    expect(Math.round(told.totals.cost * 100)).toBe(Math.round(untold.totals.cost * 100))
    // The figure itself, pinned in the second pass of 14.2: 32 min 16 s and $1.43, told and untold, and the
    // strip says the same sentence of both.
    expect([Math.round(told.ended), Math.round(told.totals.cost * 100)]).toEqual([1936, 143])
    expect(leadCameTo(at.graph, untold)).toBe(COMES_TO[scenario.name].lead)
    expect(leadCameTo(at.graph, told)).toBe(COMES_TO[scenario.name].lead)
  })

  /** The reference's stream, "Every email, then in batches", for a working week; with `whatIf`, with that what-if's changes. */
  function weekOfMail(whatIf?: string): { at: Example; week: Scenario; day: Scenario } {
    const { at, scenario } = named('agent-platform-2027', 'Every email, then in batches')
    const tried = whatIf === undefined ? undefined : scenario.whatIfs?.find((one) => one.name === whatIf)
    if (whatIf !== undefined) expect(tried, `its what-if "${whatIf}"`).toBeDefined()
    return { at, day: scenario, week: { ...scenario, changes: [...scenario.changes, ...(tried?.changes ?? [])], clock: { ...scenario.clock, lasts: 5 * DAY } } }
  }

  /** How heavy the machine was while a time was read: printed beside the time, which nothing holds. */
  const load = (): string => `at a load of ${loadavg()[0].toFixed(0)}`

  /**
   * A load worked out as the app works one out beside the stage: in slices of `SLICE_EVENTS` events. The run, and how many
   * slices it took: the same number on every machine. How long it took is printed and held by nothing.
   */
  function inSlices(what: string, graph: FactoryGraph, scenario: Scenario): { slices: number; last: FactoryRun } {
    const from = performance.now()
    const simulation = startSimulation(graph, scenario, { part: 'load' })
    let slices = 0
    do {
      simulation.advance(Infinity, SLICE_EVENTS)
      slices++
    } while (!simulation.done)
    console.info(`${what}: ${slices} slices, ${(performance.now() - from).toFixed(0)} ms ${load()}`)
    return { slices, last: simulation.run }
  }

  it(`test 19: a working week of the reference's stream, "Every email, then in batches" as it ships, is at most the ${slicesIn(300)} slices of events that fit in 300 ms`, () => {
    const { at, week, day } = weekOfMail()
    expect(hasLoad(week) && week.load === 'stream', 'it is a stream').toBe(true)
    const { slices, last } = inSlices('the week as it ships', at.graph, week)
    expect(['finished', 'timeUp']).toContain(last.stopped)
    // A week of it, not a day: several times what the scenario sends as it ships.
    expect(last.totals.started).toBeGreaterThan(4 * run(at, day, 'load').totals.started)
    // What is counted, pinned in the second pass of 14.2: 518 mails for the day's 41, in 8,489 spans.
    expect(sizeOf(last)).toBe('518 started: 70 done, 0 failed, 367 dropped, 81 open, in 8489 spans')
    expect(slices).toBeLessThanOrEqual(slicesIn(300))
  })

  // A third reading, beside test 19 and with a bound of its own: the same week with the
  // what-if that sends most, "Ten times the mail" (a mail every 90 seconds: 4,880 mails for 518, 68,044 spans for
  // 8,489: nearly ten times the mails, eight times the spans). It promises nothing the specification does not: it
  // guards against an engine whose time grows faster than its line does. Both weeks are worked out here, on the
  // processor's clock, after every other test of this file: it read about 11 to 19 times where it was measured, and an
  // engine that grew with the square of the spans would take about 64 times as long.
  it('test 19, a third reading: the same week with "Ten times the mail" starts over five times the mail of the week as it ships, and its run is this one to the letter', () => {
    const { at, week } = weekOfMail('Ten times the mail')
    const last = simulate(at.graph, week, { part: 'load' })
    expect(['finished', 'timeUp']).toContain(last.stopped)
    expect(last.totals.started).toBeGreaterThan(5 * simulate(at.graph, weekOfMail().week, { part: 'load' }).totals.started)
    expect(sizeOf(last)).toBe('4880 started: 87 done, 0 failed, 3423 dropped, 1370 open, in 68044 spans')
  })

  itByTheClock('test 19, a third reading with a bound of its own: the same week with "Ten times the mail" takes under 40 times as long to work out as the week as it ships', () => {
    const { at, week } = weekOfMail('Ten times the mail')
    const took = quickestOf(3, () => void simulate(at.graph, week, { part: 'load' }), steadyMs)
    const asItShips = quickestOf(12, () => void simulate(at.graph, weekOfMail().week, { part: 'load' }), steadyMs)
    const times = took / asItShips
    const said = `ten times the mail: ${took.toFixed(0)} ms against ${asItShips.toFixed(1)} ms, ${times.toFixed(1)} times as long, ${load()}`
    console.info(said)
    expect(times, said).toBeLessThan(40)
  })

  it(`test 19: "A thousand agents on a hundred computers" is at most the ${slicesIn(1000)} slices of events that fit in a second`, () => {
    const { at, scenario } = named('agent-platform-2027', 'A thousand agents on a hundred computers')
    const { slices, last } = inSlices('a thousand agents', at.graph, scenario)
    expect(last.stopped).toBe('finished')
    expect(last.totals).toMatchObject({ started: 1000, done: 1000, failed: 0 })
    expect(sizeOf(last)).toBe('1000 started: 1000 done, 0 failed, 0 dropped, 0 open, in 13000 spans')
    expect(slices).toBeLessThanOrEqual(slicesIn(1000))
  })
})
